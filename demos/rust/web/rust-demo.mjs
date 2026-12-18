export async function mountRustDemo(canvas, triangle = false) {
  const { default: init, BrowserDemo } = await import("./pkg/degu_demo.js");
  await init();
  const demo = await (triangle ? BrowserDemo.mount_triangle(canvas) : BrowserDemo.mount(canvas));
  return {
    toggleColor: () => demo.toggle_color(),
    toggleVertex: (index) => demo.toggle_vertex(index),
    setExplicit: (explicit) => demo.set_explicit(explicit),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}
