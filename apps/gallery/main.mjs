import "../../demos/rust/web/surface.css";
import { mountSurfaceControls } from "../../demos/rust/web/surface-controls.mjs";

const params = new URLSearchParams(window.location.search);
const mode = params.get("mode") ?? "rust";
const scenes = ["surface-clear", "rgb-triangle", "indexed-quad", "triangle-edges", "pivot", "four-clocks", "planar-primitives", "local-world-axes"];
const requestedScene = params.get("scene");
const scene = scenes.includes(requestedScene) ? requestedScene : "surface-clear";
const sceneQuery = (key) => key === "surface-clear" ? "" : `&scene=${key}`;

for (const client of ["rust", "typescript"]) {
  document.querySelector(`#${client}-mode`).href = `?mode=${client}${sceneQuery(scene)}`;
}
const sceneMode = mode === "typescript" ? "typescript" : "rust";
for (const key of scenes) {
  const link = document.querySelector(`#${key}-scene`);
  link.href = `?mode=${sceneMode}${sceneQuery(key)}`;
  if (key === scene) link.setAttribute("aria-current", "page");
}

if (mode === "rust") {
  document.querySelector("#rust-mode").setAttribute("aria-current", "page");
  await mountSurfaceControls(async (canvas) => {
    const { mountRustDemo } = await import("../../demos/rust/web/rust-demo.mjs");
    return mountRustDemo(canvas, scene);
  }, scene);
} else if (mode === "typescript") {
  document.querySelector("#typescript-mode").setAttribute("aria-current", "page");
  await mountSurfaceControls(async (canvas) => {
    if (scene === "local-world-axes") {
      const { mountLocalWorldAxes } = await import("@degu-gfx/demo-typescript/local-world-axes");
      return mountLocalWorldAxes(canvas);
    }
    if (scene === "planar-primitives") {
      const { mountPlanarPrimitives } = await import("@degu-gfx/demo-typescript/planar-primitives");
      return mountPlanarPrimitives(canvas);
    }
    if (scene === "four-clocks") {
      const { mountFourClocks } = await import("@degu-gfx/demo-typescript/four-clocks");
      return mountFourClocks(canvas);
    }
    if (scene === "pivot") {
      const { mountPivot } = await import("@degu-gfx/demo-typescript/pivot");
      return mountPivot(canvas);
    }
    if (scene === "rgb-triangle") {
      const { mountRgbTriangle } = await import("@degu-gfx/demo-typescript/rgb-triangle");
      return mountRgbTriangle(canvas);
    }
    if (scene === "indexed-quad" || scene === "triangle-edges") {
      const { mountIndexedQuad } = await import("@degu-gfx/demo-typescript/indexed-quad");
      return mountIndexedQuad(canvas);
    }
    const { mountSurfaceClear } = await import("@degu-gfx/demo-typescript");
    return mountSurfaceClear(canvas);
  }, scene);
} else {
  document.querySelector("#status").textContent = "Choose Rust/Wasm or TypeScript to start the demo.";
}
