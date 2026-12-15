const canvas = document.querySelector("#surface");
const toggle = document.querySelector("#toggle");
const extent = document.querySelector("#extent");
const status = document.querySelector("#status");

try {
  if (!navigator.gpu) {
    throw new Error("Use a WebGPU-capable browser on localhost or HTTPS.");
  }
  const { default: init, BrowserDemo } = await import("./pkg/degu_demo.js");
  await init();
  const demo = await BrowserDemo.mount(canvas);
  run(demo);
} catch (error) {
  status.textContent = `Could not start the demo. ${error.message ?? error}`;
}

function run(demo) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const observer = new ResizeObserver(scheduleDraw);
  let frame = null;

  function scheduleDraw() {
    if (frame === null) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = null;
    const { width, height } = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio;
    const pixelWidth = extent.value === "width" ? 0 : Math.round(width * scale);
    const pixelHeight = extent.value === "height" ? 0 : Math.round(height * scale);
    try {
      demo.draw(pixelWidth, pixelHeight);
      status.textContent = pixelWidth && pixelHeight ? "" : "Rendering paused at zero size.";
    } catch (error) {
      stop();
      status.textContent = `Could not render the canvas. ${error.message ?? error}`;
    }
  }

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    observer.disconnect();
    listeners.abort();
    toggle.disabled = true;
    extent.disabled = true;
    demo.free();
  }

  toggle.addEventListener("click", () => {
    demo.toggle_color();
    scheduleDraw();
  }, options);
  extent.addEventListener("change", scheduleDraw, options);
  window.addEventListener("resize", scheduleDraw, options);
  window.addEventListener("pageshow", scheduleDraw, options);
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) stop();
  }, options);
  observer.observe(canvas);
  toggle.disabled = false;
  extent.disabled = false;
  scheduleDraw();
}
