export async function mountRustDemo(canvas) {
  const { default: init, BrowserDemo } = await import("./pkg/degu_demo.js");
  await init();
  const demo = await BrowserDemo.mount(canvas);
  return {
    toggleColor: () => demo.toggle_color(),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}
