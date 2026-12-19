import "../../demos/rust/web/surface.css";
import "./gallery.css";
import { mountDemoPage } from "../../demos/rust/web/demo-page.mjs";
import { mountIndex } from "./lesson-index.mjs";
import { configureNavigation } from "./navigation.mjs";
import { typescriptScenes } from "./typescript-scenes.mjs";

const route = configureNavigation(document, window.location.search);
if (route.view === "index") {
  mountIndex(document, window.history, route);
} else {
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
