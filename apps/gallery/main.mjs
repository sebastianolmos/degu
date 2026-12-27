import "../../demos/rust/web/surface.css";
import "../../demos/rust/web/wgsl-theme.css";
import "./gallery.css";
import logoUrl from "../../assets/branding/degu-transparente.svg?url&no-inline";
import faviconUrl from "../../demos/rust/web/degu-favicon.svg?url&no-inline";
import fallbackIconUrl from "../../demos/rust/web/degu.ico?url&no-inline";
import { mountDemoPage } from "../../demos/rust/web/demo-page.mjs";
import { mountIndex } from "./lesson-index.mjs";
import { configureNavigation } from "./navigation.mjs";
import { setupPanelResize } from "./panel-resize.mjs";
import { typescriptScenes } from "./typescript-scenes.mjs";

document.querySelector("#catalog-logo").src = logoUrl;
document.querySelector("#lesson-logo").src = logoUrl;
document.querySelector("#favicon").href = faviconUrl;
document.querySelector("#fallback-icon").href = fallbackIconUrl;

const route = configureNavigation(document, window.location.search);
if (route.view === "index") {
  mountIndex(document, window.history, route);
} else {
  setupPanelResize(document);
  const { mode, scene } = route;
  const status = document.querySelector("#status");
  const mounts = {
    rust: async (canvas, key, lesson) => {
      const { mountRustDemo } = await import("../../demos/rust/web/rust-demo.mjs");
      return mountRustDemo(canvas, key, lesson);
    },
    typescript: async (canvas, key) => {
      const mount = await typescriptScenes[key]();
      return mount(canvas);
    },
  };
  if (Object.hasOwn(mounts, mode)) {
    try {
      await mountDemoPage(mounts[mode], scene);
    } catch (error) {
      status.textContent = `Could not load the lesson. ${error?.message ?? error}`;
    }
  } else {
    status.textContent = "Choose Rust/Wasm or TypeScript to start the demo.";
  }
}
