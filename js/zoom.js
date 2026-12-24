import { $ } from "./common.js";

const MAX = 6;
const stage = $("zoom-stage");
const picture = $("zoom-image");
let ratio = 16 / 9;
let zoom = 1;
let pinch = null;

const fitWidth = () => Math.min(stage.clientWidth, stage.clientHeight * ratio);

// Resizes the picture while keeping the point under the finger where it is.
function setZoom(next, x = innerWidth / 2, y = innerHeight / 2) {
  const before = picture.getBoundingClientRect();
  const across = before.width ? (x - before.left) / before.width : 0.5;
  const down = before.height ? (y - before.top) / before.height : 0.5;

  zoom = Math.min(MAX, Math.max(1, next));
  // Scrollbars would shrink the fitted size, so measure it without them.
  stage.style.overflow = "hidden";
  const width = fitWidth() * zoom;
  stage.style.overflow = "";
  picture.style.width = `${width}px`;
  picture.style.height = `${width / ratio}px`;
  stage.classList.toggle("zoomed", zoom > 1);

  const after = picture.getBoundingClientRect();
  stage.scrollTo({
    left: stage.scrollLeft + after.left + across * after.width - x,
    top: stage.scrollTop + after.top + down * after.height - y,
    behavior: "instant",
  });
}

export function openZoom(image) {
  picture.src = image.src;
  picture.alt = image.alt;
  ratio = image.naturalWidth / image.naturalHeight || 16 / 9;
  $("zoom").showModal();
  setZoom(1);
}

const spread = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

stage.addEventListener("touchstart", (event) => {
  if (event.touches.length === 2) pinch = { distance: spread(event.touches), zoom };
}, { passive: true });
stage.addEventListener("touchmove", (event) => {
  if (!pinch || event.touches.length !== 2) return;
  event.preventDefault();
  const [a, b] = event.touches;
  setZoom(pinch.zoom * spread(event.touches) / pinch.distance, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
}, { passive: false });
stage.addEventListener("touchend", (event) => { if (event.touches.length < 2) pinch = null; });

picture.addEventListener("click", (event) => setZoom(zoom > 1 ? 1 : 2.5, event.clientX, event.clientY));
$("zoom-in").addEventListener("click", () => setZoom(zoom * 1.5));
$("zoom-out").addEventListener("click", () => setZoom(zoom / 1.5));
$("zoom-close").addEventListener("click", () => $("zoom").close());
addEventListener("resize", () => { if ($("zoom").open) setZoom(zoom); });
