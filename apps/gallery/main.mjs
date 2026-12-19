import "../../demos/rust/web/surface.css";
import { mountDemoPage } from "../../demos/rust/web/demo-page.mjs";
import { configureNavigation } from "./navigation.mjs";
import { typescriptScenes } from "./typescript-scenes.mjs";

const { mode, scene } = configureNavigation(document, window.location.search);

if (mode === "rust") {
  await mountDemoPage(async (canvas, key, lesson) => {
    const { mountRustDemo } = await import("../../demos/rust/web/rust-demo.mjs");
    return mountRustDemo(canvas, key, lesson);
  }, scene);
} else if (mode === "typescript") {
  await mountDemoPage(async (canvas, key) => {
    const mount = await typescriptScenes[key]();
    return mount(canvas);
  }, scene);
} else {
  document.querySelector("#status").textContent = "Choose Rust/Wasm or TypeScript to start the demo.";
}
