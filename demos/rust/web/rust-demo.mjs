import { loadPilotPanel } from "./demo-page.mjs";

export async function mountRustDemo(canvas, scene = "surface-clear") {
  const pilot = await loadPilotPanel(scene);
  const { default: init, BrowserDemo, mount_lesson } = await import("./pkg/degu_demo.js");
  await init();
  const demo = await mount_lesson(canvas, scene);
  if (pilot) {
    try {
      return pilot.adaptRustDemo(demo);
    } catch (error) {
      demo.free();
      throw error;
    }
  }
  if (scene === "planar-primitives") {
    const planarControls = JSON.parse(BrowserDemo.planar_controls());
    return {
      planarControls,
      setPlanar: (...settings) => demo.set_planar(...settings),
      draw: (width, height) => demo.draw(width, height),
      dispose: () => demo.free(),
    };
  }
  if (scene === "four-clocks") {
    return {
      setPaused: (index, paused) => demo.set_clock_paused(index, paused),
      setLines: (lines) => demo.set_clock_lines(lines),
      draw: (width, height, seconds = 0) => demo.draw_four_clocks(width, height, seconds),
      dispose: () => demo.free(),
    };
  }
  if (scene === "pivot") {
    return {
      move: (x, y) => demo.move_pivot(x, y),
      setPaused: (paused) => demo.set_pivot_paused(paused),
      setTranslateFirst: (translateFirst) => demo.set_pivot_translate_first(translateFirst),
      setLines: (lines) => demo.set_pivot_lines(lines),
      draw: (width, height, seconds = 0) => demo.draw_pivot(width, height, seconds),
      dispose: () => demo.free(),
    };
  }
  return {
    toggleColor: () => demo.toggle_color(),
    toggleVertex: (index) => demo.toggle_vertex(index),
    setExplicit: (explicit) => demo.set_explicit(explicit),
    setQuadGeometry: (explicit, alternate) => demo.set_quad_geometry(explicit, alternate),
    setTriangleDisplay: (display) => demo.set_triangle_display(display),
    tryInvalidIndex: () => demo.try_invalid_index(),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}
