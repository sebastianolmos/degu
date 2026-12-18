export async function mountRustDemo(canvas, scene = "surface-clear") {
  const { default: init, BrowserDemo } = await import("./pkg/degu_demo.js");
  await init();
  let mount = BrowserDemo.mount;
  if (scene === "rgb-triangle") mount = BrowserDemo.mount_triangle;
  if (scene === "indexed-quad") mount = BrowserDemo.mount_indexed_quad;
  if (scene === "triangle-edges") mount = BrowserDemo.mount_triangle_edges;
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
