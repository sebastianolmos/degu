import "../../demos/rust/web/surface.css";
import { mountSurfaceControls } from "../../demos/rust/web/surface-controls.mjs";

const params = new URLSearchParams(window.location.search);
const mode = params.get("mode") ?? "rust";
const triangle = params.get("scene") === "rgb-triangle";

for (const client of ["rust", "typescript"]) {
  if (triangle) document.querySelector(`#${client}-mode`).href = `?mode=${client}&scene=rgb-triangle`;
}
const sceneMode = mode === "typescript" ? "typescript" : "rust";
document.querySelector("#clear-scene").href = `?mode=${sceneMode}`;
document.querySelector("#triangle-scene").href = `?mode=${sceneMode}&scene=rgb-triangle`;
document.querySelector(triangle ? "#triangle-scene" : "#clear-scene").setAttribute("aria-current", "page");

if (mode === "rust") {
  document.querySelector("#rust-mode").setAttribute("aria-current", "page");
  await mountSurfaceControls(async (canvas) => {
    const { mountRustDemo } = await import("../../demos/rust/web/rust-demo.mjs");
    return mountRustDemo(canvas, triangle);
  }, triangle);
} else if (mode === "typescript") {
  document.querySelector("#typescript-mode").setAttribute("aria-current", "page");
  await mountSurfaceControls(async (canvas) => {
    if (triangle) {
      const { mountRgbTriangle } = await import("@degu-gfx/demo-typescript/rgb-triangle");
      return mountRgbTriangle(canvas);
    }
    const { mountSurfaceClear } = await import("@degu-gfx/demo-typescript");
    return mountSurfaceClear(canvas);
  }, triangle);
} else {
  document.querySelector("#status").textContent = "Choose Rust/Wasm or TypeScript to start the demo.";
}
