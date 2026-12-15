import "../../demos/rust/web/surface.css";
import { mountSurfaceControls } from "../../demos/rust/web/surface-controls.mjs";

const mode = new URLSearchParams(window.location.search).get("mode") ?? "rust";

if (mode === "rust") {
  document.querySelector("#rust-mode").setAttribute("aria-current", "page");
  await mountSurfaceControls(async (canvas) => {
    const { mountRustDemo } = await import("../../demos/rust/web/rust-demo.mjs");
    return mountRustDemo(canvas);
  });
} else if (mode === "typescript") {
  document.querySelector("#typescript-mode").setAttribute("aria-current", "page");
  await mountSurfaceControls(async (canvas) => {
    const { mountSurfaceClear } = await import("@degu-gfx/demo-typescript");
    return mountSurfaceClear(canvas);
  });
} else {
  document.querySelector("#status").textContent = "Choose Rust/Wasm or TypeScript to start the demo.";
}
