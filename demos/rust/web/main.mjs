import { mountRustDemo } from "./rust-demo.mjs";
import { mountDemoPage } from "./demo-page.mjs";

const scene = new URLSearchParams(window.location.search).get("scene") ?? "surface-clear";
await mountDemoPage(mountRustDemo, scene);
