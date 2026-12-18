// Both web clients start blue. Toggle to amber and drag the bottom-right corner
// to check that the color fills the resized canvas. In Render size, try Zero width
// and Zero height separately. The status should show a pause and the last frame may
// remain visible. Toggle while paused, then select Canvas size to see the new color.

const canvas = document.querySelector("#surface");
const toggle = document.querySelector("#toggle");
const extent = document.querySelector("#extent");
const status = document.querySelector("#status");

export async function mountSurfaceControls(mountDemo, triangle = false) {
  const geometry = triangle ? document.querySelector("#geometry") : null;
  const vertices = triangle ? [...document.querySelectorAll("[data-vertex]")] : [];
  if (triangle) {
    document.title = "DEGU | RGB triangle";
    document.querySelector("h1").textContent = "RGB triangle";
    document.querySelector("#triangle-controls").hidden = false;
    canvas.parentElement.classList.add("square-surface");
    canvas.setAttribute("aria-label", "WebGPU triangle with interpolated vertex colors");
    toggle.hidden = true;
  }
  try {
    if (!navigator.gpu) {
      throw new Error("Use a WebGPU-capable browser on localhost or HTTPS.");
    }
    const demo = await mountDemo(canvas);
    run(demo, geometry, vertices);
  } catch (error) {
    status.textContent = `Could not start the demo. ${error?.message ?? error}`;
  }
}

function run(demo, geometry, vertices) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const observer = new ResizeObserver(scheduleDraw);
  const controls = [extent, ...(geometry ? [geometry, ...vertices] : [toggle])];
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
    for (const control of controls) control.disabled = true;
    demo.dispose();
  }

  function fail(error) {
    stop();
    status.textContent = `Could not render the canvas. ${error?.message ?? error}`;
  }

  function update(action) {
    try {
      action();
      scheduleDraw();
    } catch (error) {
      fail(error);
    }
  }

  if (geometry) {
    geometry.value = "primitive";
    geometry.addEventListener("change", () => update(() => {
      demo.setExplicit(geometry.value === "vertices");
    }), options);
    vertices.forEach((button, index) => {
      button.addEventListener("click", () => update(() => demo.toggleVertex(index)), options);
    });
  } else {
    toggle.addEventListener("click", () => update(() => demo.toggleColor()), options);
  }
  extent.addEventListener("change", scheduleDraw, options);
  window.addEventListener("resize", scheduleDraw, options);
  window.addEventListener("pageshow", scheduleDraw, options);
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) stop();
  }, options);
  observer.observe(canvas);
  for (const control of controls) control.disabled = false;
  scheduleDraw();
}
