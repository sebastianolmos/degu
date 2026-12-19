import { mountCanvasDemo } from "../canvas-host.mjs";
import { extentControlMarkup } from "../lesson-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    toggleColor: () => demo.toggle_color(),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { root, canvas, status } = prepareLessonPanel({
    title: "Surface clear",
    label: "WebGPU clear color",
    description: "clear-lesson",
    before: `
    <p id="clear-lesson">Change the color while drawing is paused, then select Canvas size to show the new color.</p>
    <div class="controls">
      <button id="toggle" disabled>Toggle color</button>
      ${extentControlMarkup}
    </div>
    `,
  });
  const toggle = root.querySelector("#toggle");
  const extent = root.querySelector("#extent");
  return mountCanvasDemo({
    canvas,
    status,
    mount,
    connect(demo, { options, update, scheduleDraw }) {
      toggle.addEventListener("click", () => update(() => demo.toggleColor()), options);
      extent.addEventListener("change", scheduleDraw, options);
      return { controls: [toggle, extent], extent: () => extent.value };
    },
  });
}
