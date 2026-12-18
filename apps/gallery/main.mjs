import "../../demos/rust/web/surface.css";
import { mountSurfaceControls } from "../../demos/rust/web/surface-controls.mjs";
import { configureNavigation } from "./navigation.mjs";
import { typescriptScenes } from "./typescript-scenes.mjs";

const { mode, scene } = configureNavigation(document, window.location.search);

if (mode === "rust") {
  await mountSurfaceControls(async (canvas) => {
    const { mountRustDemo } = await import("../../demos/rust/web/rust-demo.mjs");
    return mountRustDemo(canvas, scene);
  }, scene);
} else if (mode === "typescript") {
  await mountSurfaceControls(async (canvas) => {
    const mount = await typescriptScenes[scene]();
    return mount(canvas);
  }, scene);
} else {
  document.querySelector("#status").textContent = "Choose Rust/Wasm or TypeScript to start the demo.";
}
