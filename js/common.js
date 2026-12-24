export const $ = (id) => document.getElementById(id);

// Builds elements with textContent, so typed-in titles can never run as HTML.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value !== false && value != null) node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.filter((child) => child != null));
  return node;
}

// Due dates are plain YYYY-MM-DD calendar days. Doing the sums in UTC keeps
// them free of time zone and daylight saving surprises.
function toUTC(due) {
  const [year, month, day] = due.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function daysLeft(due) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((toUTC(due) - today) / 86400000);
}

export function daysLabel(days) {
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days > 1) return `${days} days left`;
  return days === -1 ? "Was due yesterday" : `Was due ${-days} days ago`;
}

export function formatDate(due, options = { weekday: "short", day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(toUTC(due));
}

export function formatSize(bytes) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const pathToUrl = (path) => path.split("/").map(encodeURIComponent).join("/");

export const extension = (name) => (name.includes(".") ? name.split(".").pop().toLowerCase() : "");

export function dateTile(due) {
  return el("div", { class: "date-tile", "aria-hidden": "true" },
    el("span", {}, formatDate(due, { month: "short" })),
    el("strong", {}, formatDate(due, { day: "numeric" })));
}

export function daysPill(due) {
  const days = daysLeft(due);
  const tone = days < 0 ? "past" : days <= 2 ? "soon" : "";
  return el("span", { class: `pill ${tone}` }, daysLabel(days));
}
