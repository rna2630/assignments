// Site settings. This file is public: never put a token or password in it.
export const SITE = {
  // Shown at the top of the student page.
  className: "Robotics and Automation 26-30 (SEM - II)",

  // Leave these blank on a normal https://NAME.github.io/REPO/ address: they
  // are worked out from the web address. Fill in owner and repo only if you
  // use a custom domain. Branch defaults to the repo's default branch.
  owner: "",
  repo: "",
  branch: "",

  batches: ["A1", "A2", "A3"],
};

export function findRepo() {
  let { owner, repo } = SITE;
  const { branch } = SITE;
  const host = location.hostname.toLowerCase();
  if (host.endsWith(".github.io")) {
    const parts = location.pathname.split("/").slice(1);
    owner = owner || host.replace(".github.io", "");
    // /REPO/admin.html is a project site; /admin.html is the NAME.github.io repo.
    repo = repo || (parts.length > 1 ? decodeURIComponent(parts[0]) : host);
  }
  return owner && repo ? { owner, repo, branch } : null;
}
