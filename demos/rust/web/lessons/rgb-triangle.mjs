import { mountCanvasDemo } from "../canvas-host.mjs";
import { extentControlMarkup } from "../lesson-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    toggleVertex: (index) => demo.toggle_vertex(index),
    setExplicit: (explicit) => demo.set_explicit(explicit),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { root, canvas, status } = prepareLessonPanel({
    title: "RGB triangle",
    label: "WebGPU RGB triangle with interpolated vertex colors",
    description: "triangle-lesson",
    surfaceClass: "square-surface",
    before: `
    <p id="triangle-lesson">Change a corner color and watch it blend across the triangle. Choose Explicit vertices to draw the same triangle from its vertex positions and colors.</p>
    <div class="controls" id="triangle-controls">
      <button data-vertex disabled>Change top color</button>
      <button data-vertex disabled>Change bottom-left color</button>
      <button data-vertex disabled>Change bottom-right color</button>
      <label>Geometry
        <select id="geometry" disabled>
          <option value="primitive">Primitive</option>
          <option value="vertices">Explicit vertices</option>
        </select>
      </label>
      ${extentControlMarkup}
    </div>
    `,
  });
  const geometry = root.querySelector("#geometry");
  const vertices = [...root.querySelectorAll("[data-vertex]")];
  const extent = root.querySelector("#extent");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw }) {
      geometry.value = "primitive";
      geometry.addEventListener("change", () => update(() => {
        demo.setExplicit(geometry.value === "vertices");
      }), options);
      vertices.forEach((button, index) => {
        button.addEventListener("click", () => update(() => demo.toggleVertex(index)), options);
      });
      extent.addEventListener("change", scheduleDraw, options);
      return { controls: [geometry, ...vertices, extent], extent: () => extent.value };
    },
  });
}
