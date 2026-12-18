import { mountRustDemo } from "./rust-demo.mjs";
import { mountSurfaceControls } from "./surface-controls.mjs";

const triangle = new URLSearchParams(window.location.search).get("scene") === "rgb-triangle";
await mountSurfaceControls((canvas) => mountRustDemo(canvas, triangle), triangle);
