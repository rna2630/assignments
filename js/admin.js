import { SITE, findRepo } from "./config.js";
import { $, el, daysLeft, daysPill, dateTile, formatDate, formatSize, extension } from "./common.js";
import { GitHub, GitHubError } from "./github.js";

const TOKEN_KEY = "github-token";
const MAX_BYTES = 25 * 1024 * 1024;
const IMAGE_TYPES = ["png", "jpg", "jpeg", "webp"];
// Web pages and scripts are left out on purpose: opened from this site, they
// would run with the same access as the site itself.
const FILE_TYPES = ["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "odt", "odp", "ods", "txt", "csv", "zip", ...IMAGE_TYPES, "gif"];
const SOON = "Students will see it in a minute or so.";

const repo = findRepo();
let github = null;
let assignments = [];
let timetables = {};
let editing = null;
let busy = false;
let confirmListeners = null;

// ---------- Status bar ----------

function showStatus(text, tone = "") {
  $("status").className = `status ${tone}`;
  $("status").hidden = false;
  $("status-text").textContent = text;
  $("status-close").hidden = tone === "";
  $("status-progress").hidden = true;
}

function showProgress(name, fraction) {
  showStatus(fraction < 1 ? `Uploading ${name}: ${Math.round(fraction * 100)}%` : `Uploaded ${name}. GitHub is storing it…`);
  $("status-progress").hidden = false;
  if (fraction < 1) $("status-progress").value = fraction;
  else $("status-progress").removeAttribute("value");
}

// Runs one change at a time and always ends with a clear result.
async function run(task, done) {
  if (busy) return false;
  busy = true;
  $("tools").inert = true;
  try {
    await task();
    showStatus(`${done} ${SOON}`, "good");
    return true;
  } catch (error) {
    if (error.status === 401) {
      logOut("GitHub no longer accepts this token. It may have expired. Log in with a new one.");
    } else {
      console.error(error);
      showStatus(error instanceof GitHubError ? error.message : `Something went wrong: ${error.message}`, "bad");
    }
    return false;
  } finally {
    busy = false;
    $("tools").inert = false;
  }
}

// ---------- Files ----------

function checkFile(file, types) {
  if (!types.includes(extension(file.name))) return `That file type isn't supported. Use: ${types.join(", ")}.`;
  if (file.size > MAX_BYTES) return `This file is too large (${formatSize(file.size)}). The limit is 25 MB.`;
  if (file.size === 0) return "This file is empty.";
  return "";
}

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => reject(new GitHubError("Your browser couldn't read that file. Choose it again."));
    reader.readAsDataURL(file);
  });
}

async function upload(file, path) {
  showStatus(`Reading ${file.name}…`);
  const base64 = await toBase64(file);
  showProgress(file.name, 0);
  const sha = await github.uploadBlob(base64, (fraction) => showProgress(file.name, fraction));
  return { path, sha };
}

const uniqueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Every upload gets a new name, so browsers never show an old cached copy.
function filePath(file) {
  const type = extension(file.name);
  const name = file.name.slice(0, -type.length - 1).normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).toLowerCase() || "file";
  return `files/${uniqueId()}-${name}.${type}`;
}

function apply(data) {
  assignments = data["assignments.json"];
  timetables = data["timetables.json"];
  renderList();
}

// ---------- Timetables ----------

function imageSize(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("not an image"));
    image.src = url;
  });
}

function setPreview(card, url) {
  if (card.url) URL.revokeObjectURL(card.url);
  card.url = url;
  card.preview.replaceChildren(el("img", { src: url, alt: `${card.batch} timetable` }));
}

async function chooseTimetable(card) {
  const file = card.input.files[0];
  card.input.value = "";
  if (!file) return;
  card.note.textContent = checkFile(file, IMAGE_TYPES);
  if (card.note.textContent) return;

  const url = URL.createObjectURL(file);
  let size;
  try {
    size = await imageSize(url);
  } catch {
    URL.revokeObjectURL(url);
    card.note.textContent = "This file couldn't be opened as an image.";
    return;
  }

  const { batch } = card;
  const type = extension(file.name);
  const saved = await run(async () => {
    const path = `timetables/${batch.toLowerCase()}-${uniqueId()}.${type}`;
    const uploaded = await upload(file, path);
    showStatus("Saving…");
    apply(await github.save(`Update ${batch} timetable`, (data) => {
      const old = data["timetables.json"][batch]?.file;
      data["timetables.json"][batch] = { file: path };
      return old ? [old] : [];
    }, [uploaded]));
  }, `${batch} timetable saved.`);

  if (!saved) {
    URL.revokeObjectURL(url);
    return;
  }
  setPreview(card, url);
  card.button.textContent = "Replace image";
  if (Math.abs(size.width / size.height - 16 / 9) > 0.03) {
    card.note.textContent = `Saved, but this image is ${size.width}×${size.height}, so it will have empty space at the edges. 1920×1080 fits exactly.`;
  }
}

function buildTimetables(files) {
  $("timetable-grid").replaceChildren(...SITE.batches.map((batch) => {
    const entry = timetables[batch];
    const card = {
      batch,
      preview: el("div", { class: "timetable" }, el("p", { class: "muted" }, entry ? "Loading…" : "No image yet")),
      input: el("input", { type: "file", accept: IMAGE_TYPES.map((type) => `.${type}`).join(","), hidden: true }),
      button: el("button", { class: "button plain", type: "button", "aria-label": `Choose ${batch} timetable image` }, entry ? "Replace image" : "Upload image"),
      note: el("p", { class: "hint", role: "status" }),
    };
    card.input.addEventListener("change", () => chooseTimetable(card));
    card.button.addEventListener("click", () => card.input.click());

    const sha = entry && files.get(entry.file);
    if (sha) {
      github.readBlob(sha)
        .then((blob) => { if (!card.url) setPreview(card, URL.createObjectURL(blob)); })
        .catch(() => { card.preview.textContent = "Preview unavailable"; });
    } else if (entry) {
      card.preview.textContent = "Image missing. Upload it again.";
    }
    return el("div", {}, el("h3", {}, batch), card.preview, el("div", { class: "actions" }, card.button), card.input, card.note);
  }));
}

// ---------- Assignments ----------

const batchBoxes = () => [...$("batches").querySelectorAll("input")];

function renderList() {
  const sorted = [...assignments].sort((a, b) => b.due.localeCompare(a.due));
  $("list").replaceChildren(...sorted.map((item) => el("li", { class: "assignment" },
    dateTile(item.due),
    el("div", { class: "assignment-body" },
      el("p", { class: "subject" }, `${item.subject}, ${item.batches.join(" + ")}`),
      el("h3", {}, item.title),
      el("div", { class: "due" }, el("span", {}, formatDate(item.due)), daysPill(item.due)),
      el("p", { class: "hint" }, item.file ? `${item.file.name} (${formatSize(item.file.size)})` : "No file attached")),
    el("div", { class: "actions" },
      el("button", { class: "button plain", type: "button", "aria-label": `Edit ${item.title}`, onclick: () => startEdit(item) }, "Edit"),
      el("button", { class: "button danger", type: "button", "aria-label": `Delete ${item.title}`, onclick: () => remove(item) }, "Delete")))));
  if (!sorted.length) $("list").append(el("li", { class: "empty muted" }, "No assignments yet. Add the first one above."));
  $("subjects").replaceChildren(...[...new Set(assignments.map((item) => item.subject))].sort().map((value) => el("option", { value })));
}

function resetForm() {
  editing = null;
  $("assignment-form").reset();
  $("form-title").textContent = "Add an assignment";
  $("save").textContent = "Add assignment";
  $("cancel-edit").hidden = true;
  $("remove-file-row").hidden = true;
  $("form-error").textContent = "";
  $("due-hint").textContent = "";
}

function startEdit(item) {
  resetForm();
  editing = item;
  $("subject").value = item.subject;
  $("title").value = item.title;
  $("due").value = item.due;
  for (const box of batchBoxes()) box.checked = item.batches.includes(box.value);
  $("form-title").textContent = "Edit assignment";
  $("save").textContent = "Save changes";
  $("cancel-edit").hidden = false;
  if (item.file) {
    $("remove-file-row").hidden = false;
    $("remove-file-label").textContent = `Remove ${item.file.name}`;
  }
  showDueHint();
  $("editor").scrollIntoView();
  $("subject").focus({ preventScroll: true });
}

function showDueHint() {
  const due = $("due").value;
  $("due-hint").textContent = due && daysLeft(due) < 0 ? "This date has passed, so it will show under past assignments." : "";
}

async function submitAssignment(event) {
  event.preventDefault();
  const file = $("file").files[0];
  const fields = {
    subject: $("subject").value.trim(),
    title: $("title").value.trim(),
    due: $("due").value,
    batches: batchBoxes().filter((box) => box.checked).map((box) => box.value),
  };
  const problem = !fields.subject || !fields.title ? "Fill in the subject and title."
    : !fields.batches.length ? "Choose at least one batch."
    : file ? checkFile(file, FILE_TYPES) : "";
  $("form-error").textContent = problem;
  $("status").hidden = true;
  if (problem) return;

  const id = editing?.id;
  const removeFile = Boolean(id) && $("remove-file").checked;
  const saved = await run(async () => {
    let newFile = null;
    const uploads = [];
    if (file) {
      newFile = { path: filePath(file), name: file.name, size: file.size };
      uploads.push(await upload(file, newFile.path));
    }
    showStatus("Saving…");
    apply(await github.save(`${id ? "Update" : "Add"} assignment: ${fields.title}`, (data) => {
      const list = data["assignments.json"];
      if (!id) {
        list.push({ id: uniqueId(), ...fields, file: newFile });
        return [];
      }
      const item = list.find((entry) => entry.id === id);
      if (!item) throw new GitHubError("This assignment was deleted somewhere else, so it can't be edited.");
      const old = item.file;
      Object.assign(item, fields);
      if (newFile || removeFile) item.file = newFile;
      return old && item.file !== old ? [old.path] : [];
    }, uploads));
  }, id ? "Changes saved." : "Assignment added.");
  if (saved) resetForm();
}

function confirmDelete(item) {
  const dialog = $("confirm");
  $("confirm-text").textContent = `“${item.title}” (${item.subject})${item.file ? " and its file" : ""} will be removed from the site.`;
  // Listens for the button itself, not the dialog's "close" event: browsers may
  // fire that late, when the dialog is already asking about something else.
  confirmListeners?.abort();
  const listeners = confirmListeners = new AbortController();
  dialog.showModal();
  return new Promise((resolve) => {
    const answer = (yes) => { listeners.abort(); resolve(yes); };
    dialog.addEventListener("submit", (event) => answer(event.submitter?.value === "delete"), { signal: listeners.signal });
    dialog.addEventListener("cancel", () => answer(false), { signal: listeners.signal });
  });
}

async function remove(item) {
  if (!(await confirmDelete(item))) return;
  const deleted = await run(async () => {
    showStatus("Deleting…");
    apply(await github.save(`Delete assignment: ${item.title}`, (data) => {
      const list = data["assignments.json"];
      const index = list.findIndex((entry) => entry.id === item.id);
      if (index < 0) return [];
      const [gone] = list.splice(index, 1);
      return gone.file ? [gone.file.path] : [];
    }));
  }, "Assignment deleted.");
  if (deleted && editing?.id === item.id) resetForm();
}

// ---------- Log in and out ----------

function showLogin(message = "") {
  $("tools").hidden = true;
  $("logout").hidden = true;
  $("login").hidden = false;
  $("login-error").textContent = message;
  $("repo-name").textContent = repo ? `This page manages ${repo.owner}/${repo.repo}.` : "";
}

function logOut(message = "") {
  sessionStorage.removeItem(TOKEN_KEY);
  github = null;
  assignments = [];
  timetables = {};
  resetForm();
  $("list").replaceChildren();
  $("timetable-grid").replaceChildren();
  $("status").hidden = true;
  showLogin(message);
}

async function logIn(token) {
  $("login-button").disabled = true;
  $("login-button").textContent = "Checking access…";
  $("login-error").textContent = "";
  try {
    const client = new GitHub(repo, token);
    await client.verifyWriteAccess();
    const { data, files } = await client.snapshot();
    github = client;
    sessionStorage.setItem(TOKEN_KEY, token);
    $("token").value = "";
    apply(data);
    buildTimetables(files);
    $("login").hidden = true;
    $("tools").hidden = false;
    $("logout").hidden = false;
  } catch (error) {
    if (error.status === 401 || error.status === 403 || error.status === 404) sessionStorage.removeItem(TOKEN_KEY);
    showLogin(error.message);
  } finally {
    $("login-button").disabled = false;
    $("login-button").textContent = "Log in";
  }
}

$("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const token = $("token").value.trim();
  if (!/^github_pat_\w+$/.test(token)) {
    $("login-error").textContent = "That isn't a fine-grained token. Fine-grained tokens start with github_pat_.";
    return;
  }
  logIn(token);
});
$("logout").addEventListener("click", () => {
  // A reload also stops any upload in progress and clears the token from memory.
  sessionStorage.removeItem(TOKEN_KEY);
  location.reload();
});
$("assignment-form").addEventListener("submit", submitAssignment);
$("cancel-edit").addEventListener("click", resetForm);
$("due").addEventListener("change", showDueHint);
$("status-close").addEventListener("click", () => { $("status").hidden = true; });
addEventListener("beforeunload", (event) => { if (busy) event.preventDefault(); });

$("file").accept = FILE_TYPES.map((type) => `.${type}`).join(",");
$("batches").append(...SITE.batches.map((batch) =>
  el("label", { class: "check" }, el("input", { type: "checkbox", value: batch }), batch)));

showLogin();
if (!repo) {
  $("login-error").textContent = "This page doesn't know which repository to manage. Open it from your github.io address, or fill in owner and repo in js/config.js.";
  $("login-button").disabled = true;
} else if (sessionStorage.getItem(TOKEN_KEY)) {
  $("token").value = "";
  logIn(sessionStorage.getItem(TOKEN_KEY));
}
