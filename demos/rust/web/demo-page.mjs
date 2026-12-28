const defaultScene = "surface-clear";
const loadIndexedQuad = () => import("./lessons/indexed-quad.mjs");
export const lessonPanels = new Map([
  [defaultScene, () => import("./lessons/surface-clear.mjs")],
  ["rgb-triangle", () => import("./lessons/rgb-triangle.mjs")],
  ["indexed-quad", loadIndexedQuad],
  ["triangle-edges", loadIndexedQuad],
  ["pivot", () => import("./lessons/pivot.mjs")],
  ["four-clocks", () => import("./lessons/four-clocks.mjs")],
  ["planar-primitives", () => import("./lessons/planar-primitives.mjs")],
  ["local-world-axes", () => import("./lessons/local-world-axes.mjs")],
  ["input-recovery", () => import("./lessons/input-recovery.mjs")],
  ["orthographic-view", () => import("./lessons/orthographic-view.mjs")],
  ["minimal-inspector", () => import("./lessons/minimal-inspector.mjs")],
  ["independent-clocks", () => import("./lessons/independent-clocks.mjs")],
  ["sprites-and-alpha", () => import("./lessons/sprites-and-alpha.mjs")],
  ["scene-tree", () => import("./lessons/scene-tree.mjs")],
  ["moon-orbit", () => import("./lessons/moon-orbit.mjs")],
  ["texture-sampling", () => import("./lessons/texture-sampling.mjs")],
  ["two-samplers", () => import("./lessons/two-samplers.mjs")],
  ["water-on-a-quad", () => import("./lessons/water-on-a-quad.mjs")],
  ["fragment-lab", () => import("./lessons/fragment-lab.mjs")],
  ["atlas-playback", () => import("./lessons/atlas-playback.mjs")],
  ["scrolling-layers", () => import("./lessons/scrolling-layers.mjs")],
  ["collision-circles", () => import("./lessons/collision-circles.mjs")],
  ["grayscale-transition", () => import("./lessons/grayscale-transition.mjs")],
  ["concurrent-touches", () => import("./lessons/concurrent-touches.mjs")],
]);

export function loadLessonPanel(scene) {
  return (lessonPanels.get(scene) ?? lessonPanels.get(defaultScene))();
}

export async function mountDemoPage(mount, scene = defaultScene) {
  const key = lessonPanels.has(scene) ? scene : defaultScene;
  const lesson = await loadLessonPanel(key);
  return lesson.mountPanel((canvas) => mount(canvas, key, lesson), key);
}
