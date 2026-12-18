import { mountRustDemo } from "./rust-demo.mjs";
import { mountSurfaceControls } from "./surface-controls.mjs";

const scene = new URLSearchParams(window.location.search).get("scene") ?? "surface-clear";
await mountSurfaceControls((canvas) => mountRustDemo(canvas, scene), scene);
