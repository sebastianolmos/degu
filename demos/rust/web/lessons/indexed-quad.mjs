import { mountCanvasDemo } from "../canvas-host.mjs";
import { extentControlMarkup } from "../lesson-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    setQuadGeometry: (explicit, alternate) => demo.set_quad_geometry(explicit, alternate),
    setTriangleDisplay: (display) => demo.set_triangle_display(display),
    tryInvalidIndex: () => demo.try_invalid_index(),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount, scene) {
  const edges = scene === "triangle-edges";
  const title = edges ? "Triangle edges" : "Indexed quad";
  const label = edges ? "WebGPU quad with triangle edge inspection"
    : "WebGPU indexed quad with interpolated vertex colors";
  const description = edges ? "edges-lesson" : "quad-lesson";
  const { root, below, canvas, status } = prepareLessonPanel({
    title, label, description,
    surfaceClass: "square-surface",
    before: `
    ${edges
      ? `<p id="edges-lesson">Each triangle contributes three line segments. Switch to Lines or Overlay, then change the diagonal to see which corners the indices connect.</p>`
      : `<p id="quad-lesson">Six indices form two triangles from four shared corners. Change the diagonal to see how the center color changes.</p>`}
    <div class="controls" id="quad-controls">
      ${edges ? `<label id="display-control">Display
        <select id="triangle-display" disabled>
          <option value="fill">Fill</option>
          <option value="lines">Lines</option>
          <option value="overlay">Overlay</option>
        </select>
      </label>` : ""}
      <label>Geometry
        <select id="quad-geometry" disabled>
          <option value="primitive">Primitive</option>
          <option value="vertices">Explicit mesh</option>
        </select>
      </label>
      <label>Diagonal
        <select id="diagonal" disabled>
          <option value="tl-br">Top-left to bottom-right</option>
          <option value="bl-tr">Bottom-left to top-right</option>
        </select>
      </label>
      <button id="invalid-index" disabled>Try invalid index</button>
      ${extentControlMarkup}
    </div>
    `,
    after: '<output id="index-feedback"></output>',
  });
  const geometry = root.querySelector("#quad-geometry");
  const diagonal = root.querySelector("#diagonal");
  const display = root.querySelector("#triangle-display");
  const invalid = root.querySelector("#invalid-index");
  const extent = root.querySelector("#extent");
  const feedback = below.querySelector("#index-feedback");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw }) {
      const controls = [geometry, diagonal, invalid, extent];
      geometry.value = "primitive";
      diagonal.value = "tl-br";
      const setGeometry = () => update(() => {
        demo.setQuadGeometry(geometry.value === "vertices", diagonal.value === "bl-tr");
        feedback.textContent = "";
      });
      geometry.addEventListener("change", setGeometry, options);
      diagonal.addEventListener("change", setGeometry, options);
      if (display) {
        controls.push(display);
        display.value = "fill";
        display.addEventListener("change", () => update(() => {
          demo.setTriangleDisplay(display.value);
        }), options);
      }
      invalid.addEventListener("click", () => update(() => {
        feedback.textContent = demo.tryInvalidIndex();
      }), options);
      feedback.textContent = "";
      extent.addEventListener("change", scheduleDraw, options);
      return { controls, extent: () => extent.value };
    },
  });
}
