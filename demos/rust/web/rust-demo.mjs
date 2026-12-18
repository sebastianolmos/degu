export async function mountRustDemo(canvas, scene = "surface-clear") {
  const { default: init, BrowserDemo } = await import("./pkg/degu_demo.js");
  await init();
  let mount = BrowserDemo.mount;
  if (scene === "rgb-triangle") mount = BrowserDemo.mount_triangle;
  if (scene === "indexed-quad") mount = BrowserDemo.mount_indexed_quad;
  if (scene === "triangle-edges") mount = BrowserDemo.mount_triangle_edges;
  if (scene === "local-world-axes") {
    const { axesControls } = JSON.parse(BrowserDemo.local_world_axes_data());
    const demo = await BrowserDemo.mount_local_world_axes(canvas);
    return {
      axesControls,
      move: (x, y) => demo.move_axes_figure(x, y),
      turn: (direction) => demo.turn_axes_figure(direction),
      setAxesSettings: (...settings) => demo.set_axes_settings(...settings),
      draw: (width, height) => demo.draw(width, height),
      dispose: () => demo.free(),
    };
  }
  if (scene === "planar-primitives") {
    const planarControls = JSON.parse(BrowserDemo.planar_controls());
    const demo = await BrowserDemo.mount_planar_primitives(canvas);
    return {
      planarControls,
      setPlanar: (...settings) => demo.set_planar(...settings),
      draw: (width, height) => demo.draw(width, height),
      dispose: () => demo.free(),
    };
  }
  if (scene === "four-clocks") {
    const demo = await BrowserDemo.mount_four_clocks(canvas);
    return {
      setPaused: (index, paused) => demo.set_clock_paused(index, paused),
      setLines: (lines) => demo.set_clock_lines(lines),
      draw: (width, height, seconds = 0) => demo.draw_four_clocks(width, height, seconds),
      dispose: () => demo.free(),
    };
  }
  if (scene === "pivot") {
    const demo = await BrowserDemo.mount_pivot(canvas);
    return {
      move: (x, y) => demo.move_pivot(x, y),
      setPaused: (paused) => demo.set_pivot_paused(paused),
      setTranslateFirst: (translateFirst) => demo.set_pivot_translate_first(translateFirst),
      setLines: (lines) => demo.set_pivot_lines(lines),
      draw: (width, height, seconds = 0) => demo.draw_pivot(width, height, seconds),
      dispose: () => demo.free(),
    };
  }
  const demo = await mount(canvas);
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
