import { loadLessonPanel } from "./demo-page.mjs";

export async function mountRustDemo(canvas, scene = "surface-clear", lesson) {
  const panel = lesson ?? await loadLessonPanel(scene);
  const { default: init, mount_lesson } = await import("./pkg/degu_demo.js");
  await init();
  const demo = await mount_lesson(canvas, scene);
  try {
    return panel.adaptRustDemo(demo);
  } catch (error) {
    demo.free();
    throw error;
  }
}
