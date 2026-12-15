// Both web clients start blue. Toggle to amber and drag the bottom-right corner
// to check that the color fills the resized canvas. In Render size, try Zero width
// and Zero height separately. The status should show a pause and the last frame may
// remain visible. Toggle while paused, then select Canvas size to see the new color.

const canvas = document.querySelector("#surface");
const toggle = document.querySelector("#toggle");
const extent = document.querySelector("#extent");
const status = document.querySelector("#status");

export async function mountSurfaceControls(mountDemo) {
  try {
    if (!navigator.gpu) {
      throw new Error("Use a WebGPU-capable browser on localhost or HTTPS.");
    }
    const demo = await mountDemo(canvas);
    run(demo);
  } catch (error) {
    status.textContent = `Could not start the demo. ${error?.message ?? error}`;
  }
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
    // Pass physical pixel dimensions to the demo while keeping the canvas layout.
    const scale = window.devicePixelRatio;
    const pixelWidth = extent.value === "width" ? 0 : Math.round(width * scale);
    const pixelHeight = extent.value === "height" ? 0 : Math.round(height * scale);
    try {
      demo.draw(pixelWidth, pixelHeight);
      status.textContent = pixelWidth && pixelHeight ? "" : "Rendering paused at zero size.";
    } catch (error) {
      fail(error);
    }
  }

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    observer.disconnect();
    listeners.abort();
    toggle.disabled = true;
    extent.disabled = true;
    demo.dispose();
  }

  function fail(error) {
    stop();
    status.textContent = `Could not render the canvas. ${error?.message ?? error}`;
  }

  toggle.addEventListener("click", () => {
    try {
      demo.toggleColor();
      scheduleDraw();
    } catch (error) {
      fail(error);
    }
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
