import { SITE } from "./config.js";
import { $, el, daysLeft, daysLabel, daysPill, dateTile, formatDate, formatSize, pathToUrl, extension } from "./common.js";
import { openZoom } from "./zoom.js";

// Types a browser can show by itself. Others (Word, PowerPoint...) only get Download.
const VIEWABLE = ["pdf", "png", "jpg", "jpeg", "webp", "gif", "txt"];
const REFRESH_AFTER = 5 * 60 * 1000;

let batch = readBatch();
let data = null;
let loadedAt = 0;

function readBatch() {
  try {
    const saved = localStorage.getItem("batch");
    return SITE.batches.includes(saved) ? saved : null;
  } catch { return null; }
}

function chooseBatch(name) {
  batch = name;
  try { localStorage.setItem("batch", name); } catch { /* storage blocked: lasts for this visit */ }
  render();
  scrollTo({ top: 0 });
}

async function getJSON(name) {
  const response = await fetch(`${name}?t=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
}

async function load() {
  try {
    const [assignments, timetables] = await Promise.all([getJSON("assignments.json"), getJSON("timetables.json")]);
    data = { assignments, timetables };
    loadedAt = Date.now();
    $("load-error").hidden = true;
  } catch (error) {
    console.error(error);
    $("load-error").hidden = false;
  }
  render();
}

function render() {
  $("welcome").hidden = Boolean(batch);
  $("content").hidden = !batch;
  $("batch-switch").hidden = !batch;
  if (!batch) return;

  document.documentElement.dataset.batch = batch;
  for (const button of $("batch-switch").children) {
    button.setAttribute("aria-pressed", String(button.textContent === batch));
  }
  renderTimetable();
  renderAssignments();
}

function renderTimetable() {
  const box = $("timetable");
  const message = (text) => box.replaceChildren(el("div", { class: "timetable" }, el("p", { class: "muted" }, text)));

  if (!data) {
    message($("load-error").hidden ? "Loading your timetable…" : "The timetable couldn't be loaded.");
    return;
  }
  const entry = data.timetables[batch];
  if (!entry) {
    message(`The ${batch} timetable hasn't been added yet.`);
    return;
  }
  const src = pathToUrl(entry.file);
  if (box.querySelector("img")?.getAttribute("src") === src) return;

  const image = el("img", { src, alt: `Timetable for batch ${batch}`, width: 1920, height: 1080 });
  image.addEventListener("error", () => message("The timetable image couldn't be loaded. Refresh the page in a minute."));
  box.replaceChildren(
    el("button", { class: "timetable reveal", type: "button", onclick: () => openZoom(image) }, image),
    el("p", { class: "zoom-hint muted" }, "Tap the timetable to zoom in"));
}

function assignmentRow(item) {
  const file = item.file;
  let actions = null;
  if (file) {
    const href = pathToUrl(file.path);
    actions = el("div", { class: "actions" },
      VIEWABLE.includes(extension(file.name))
        ? el("a", { class: "button", href, target: "_blank", rel: "noopener", "aria-label": `View ${item.title}` }, "View")
        : null,
      el("a", { class: "button plain", href, download: file.name, "aria-label": `Download ${item.title}, ${formatSize(file.size)}` }, "Download"));
  }
  return el("li", { class: "assignment reveal" },
    dateTile(item.due),
    el("div", { class: "assignment-body" },
      el("p", { class: "subject" }, item.subject),
      el("h3", {}, item.title),
      el("div", { class: "due" }, el("span", {}, formatDate(item.due)), daysPill(item.due))),
    actions);
}

function renderAssignments() {
  if (!data) {
    $("pending").replaceChildren(el("p", { class: "empty muted" },
      $("load-error").hidden ? "Loading assignments…" : "Assignments couldn't be loaded."));
    $("past").hidden = true;
    return;
  }
  const mine = data.assignments
    .filter((item) => item.batches.includes(batch))
    .sort((a, b) => a.due.localeCompare(b.due));
  const pending = mine.filter((item) => daysLeft(item.due) >= 0);
  const past = mine.filter((item) => daysLeft(item.due) < 0).reverse();

  $("pending").replaceChildren(pending.length
    ? el("ul", { class: "assignments" }, ...pending.map(assignmentRow))
    : el("p", { class: "empty muted" }, `Nothing pending for ${batch}. Enjoy the break!`));
  $("summary").textContent = pending.length
    ? `${pending.length} pending, next: ${daysLabel(daysLeft(pending[0].due)).toLowerCase()} ↓`
    : "Nothing pending right now";

  $("past").hidden = past.length === 0;
  $("past-label").textContent = `Past assignments (${past.length})`;
  $("past-list").replaceChildren(...past.map(assignmentRow));
}

$("class-name").textContent = SITE.className;
for (const name of SITE.batches) {
  $("batch-choices").append(el("button", { type: "button", onclick: () => chooseBatch(name) }, name));
  $("batch-switch").append(el("button", { type: "button", onclick: () => chooseBatch(name) }, name));
}
$("retry").addEventListener("click", load);
// A page left open overnight should not keep yesterday's days-left counts.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - loadedAt > REFRESH_AFTER) load();
});

render();
load();
