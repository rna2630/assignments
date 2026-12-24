// Small GitHub REST API client. Each save is one commit holding both the files
// and the JSON that points at them, so the site is never half updated.
const API = "https://api.github.com";
const EMPTY = { "assignments.json": [], "timetables.json": {} };

export class GitHubError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

function explain(status, headers, body) {
  const detail = body?.message ? ` GitHub said: "${body.message}"` : "";
  if (status === 401) return "GitHub didn't accept this token. It may be mistyped, expired or deleted.";
  if (status === 429 || (status === 403 && headers("x-ratelimit-remaining") === "0")) {
    return "GitHub's request limit has been reached. Wait a while and try again.";
  }
  if (status === 403) return `This token isn't allowed to do that.${detail}`;
  if (status === 404) return "GitHub couldn't find that. Check the repository name and the token's repository access.";
  if (status === 413) return "GitHub says this file is too large.";
  if (status >= 500) return "GitHub is having trouble right now. Try again in a few minutes.";
  return `GitHub returned an error (${status}).${detail}`;
}

const OFFLINE = "Couldn't reach GitHub. Check your internet connection and try again.";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class GitHub {
  constructor({ owner, repo, branch }, token) {
    this.base = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    this.branch = branch;
    this.token = token;
  }

  headers(accept = "application/vnd.github+json") {
    return { Accept: accept, Authorization: `Bearer ${this.token}`, "X-GitHub-Api-Version": "2022-11-28" };
  }

  async request(path, { method = "GET", body } = {}) {
    let response;
    try {
      response = await fetch(this.base + path, {
        method,
        headers: this.headers(),
        body: body && JSON.stringify(body),
        cache: "no-store", // GitHub lets browsers reuse replies for a minute, which would hide new commits
      });
    } catch {
      throw new GitHubError(OFFLINE);
    }
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      throw new GitHubError(explain(response.status, (name) => response.headers.get(name), json), response.status);
    }
    return json;
  }

  async readBlob(sha) {
    let response;
    try {
      response = await fetch(`${this.base}/git/blobs/${sha}`, { headers: this.headers("application/vnd.github.raw+json") });
    } catch {
      throw new GitHubError(OFFLINE);
    }
    if (!response.ok) {
      throw new GitHubError(explain(response.status, (name) => response.headers.get(name), null), response.status);
    }
    return response.blob();
  }

  // The repo's "permissions" field describes the person, not the token, so a
  // read-only token would pass. The real test is a tiny write: this stores a
  // loose object that belongs to no commit and changes nothing in the repo.
  async verifyWriteAccess() {
    const repo = await this.request("");
    if (repo.archived) throw new GitHubError("This repository is archived, so it can't be changed.");
    this.branch = this.branch || repo.default_branch;
    try {
      await this.request("/git/blobs", { method: "POST", body: { content: "write access check", encoding: "utf-8" } });
    } catch (error) {
      if (error.status === 403 || error.status === 404) {
        throw new GitHubError("This token can't write to the repository. Give it access to this repo with Contents set to \"Read and write\".", error.status);
      }
      throw error;
    }
  }

  get refPath() {
    return `heads/${this.branch.split("/").map(encodeURIComponent).join("/")}`;
  }

  // The site's data exactly as it is in the newest commit.
  async snapshot() {
    const ref = await this.request(`/git/ref/${this.refPath}`);
    const commit = await this.request(`/git/commits/${ref.object.sha}`);
    const tree = await this.request(`/git/trees/${commit.tree.sha}?recursive=1`);
    if (tree.truncated) throw new GitHubError("This repository has too many files to manage safely from here.");

    const files = new Map(tree.tree.filter((entry) => entry.type === "blob").map((entry) => [entry.path, entry.sha]));
    const data = {};
    for (const [name, empty] of Object.entries(EMPTY)) {
      if (!files.has(name)) {
        data[name] = structuredClone(empty);
        continue;
      }
      try {
        data[name] = JSON.parse(await (await this.readBlob(files.get(name))).text());
      } catch (error) {
        if (error instanceof GitHubError) throw error;
        throw new GitHubError(`${name} in the repository isn't valid JSON. Fix it on GitHub first; nothing was changed.`);
      }
    }
    return { commit: ref.object.sha, tree: commit.tree.sha, files, data };
  }

  // Uses XMLHttpRequest because fetch can't report upload progress.
  uploadBlob(base64, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${this.base}/git/blobs`);
      for (const [name, value] of Object.entries(this.headers())) xhr.setRequestHeader(name, value);
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
      xhr.onerror = () => reject(new GitHubError("The upload was interrupted. Check your connection and try again."));
      xhr.onload = () => {
        let body = null;
        try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
        if (xhr.status === 201 && body?.sha) resolve(body.sha);
        else reject(new GitHubError(explain(xhr.status, (name) => xhr.getResponseHeader(name), body), xhr.status));
      };
      xhr.send(JSON.stringify({ content: base64, encoding: "base64" }));
    });
  }

  // change(data) edits a fresh copy of the data and returns paths to remove.
  // If someone else saved in the meantime, GitHub refuses the update and the
  // same change is applied again on top of theirs.
  async save(message, change, uploads = []) {
    for (let attempt = 1; ; attempt++) {
      const { commit, tree, files, data } = await this.snapshot();
      const next = structuredClone(data);
      const removed = change(next) ?? [];

      const entries = uploads.map(({ path, sha }) => ({ path, mode: "100644", type: "blob", sha }));
      for (const name of Object.keys(EMPTY)) {
        if (JSON.stringify(next[name]) !== JSON.stringify(data[name])) {
          entries.push({ path: name, mode: "100644", type: "blob", content: `${JSON.stringify(next[name], null, 2)}\n` });
        }
      }
      for (const path of removed) {
        if (files.has(path) && /^(files|timetables)\//.test(path)) {
          entries.push({ path, mode: "100644", type: "blob", sha: null });
        }
      }
      if (!entries.length) return next;

      const newTree = await this.request("/git/trees", { method: "POST", body: { base_tree: tree, tree: entries } });
      const newCommit = await this.request("/git/commits", {
        method: "POST",
        body: { message, tree: newTree.sha, parents: [commit] },
      });
      try {
        await this.request(`/git/refs/${this.refPath}`, { method: "PATCH", body: { sha: newCommit.sha } });
        return next;
      } catch (error) {
        if (![409, 422].includes(error.status) || attempt === 4) throw error;
        await wait(attempt * 1000);
      }
    }
  }
}
