export async function mountRustDemo(canvas, scene = "surface-clear") {
  const { default: init, BrowserDemo } = await import("./pkg/degu_demo.js");
  await init();
  const demo = await (scene === "indexed-quad"
    ? BrowserDemo.mount_indexed_quad(canvas)
    : scene === "rgb-triangle" ? BrowserDemo.mount_triangle(canvas) : BrowserDemo.mount(canvas));
  return {
    toggleColor: () => demo.toggle_color(),
    toggleVertex: (index) => demo.toggle_vertex(index),
    setExplicit: (explicit) => demo.set_explicit(explicit),
    setQuadGeometry: (explicit, alternate) => demo.set_quad_geometry(explicit, alternate),
    tryInvalidIndex: () => demo.try_invalid_index(),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}
