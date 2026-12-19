// Both pages provide the same slots. Each lesson supplies their contents.
export function prepareLessonPanel({
  title, label, description, before, after = "", surfaceClass = "", keyboard = false,
}) {
  const root = document.querySelector("#lesson-controls");
  const below = document.querySelector("#lesson-controls-after");
  const canvas = document.querySelector("#surface");
  root.innerHTML = before;
  below.innerHTML = after;
  document.title = `DEGU | ${title}`;
  document.querySelector("#lesson-title").textContent = title;
  canvas.parentElement.className = ["surface", surfaceClass].filter(Boolean).join(" ");
  canvas.setAttribute("aria-label", label);
  canvas.setAttribute("aria-describedby", description);
  if (keyboard) canvas.setAttribute("tabindex", "0");
  else canvas.removeAttribute("tabindex");
  return { root, below, canvas, status: document.querySelector("#status") };
}
