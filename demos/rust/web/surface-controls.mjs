// Both web clients start blue. Toggle to amber and drag the bottom-right corner
// to check that the color fills the resized canvas. In Render size, try Zero width
// and Zero height separately. The status should show a pause and the last frame may
// remain visible. Toggle while paused, then select Canvas size to see the new color.

const canvas = document.querySelector("#surface");
const toggle = document.querySelector("#toggle");
const extent = document.querySelector("#extent");
const status = document.querySelector("#status");

export async function mountSurfaceControls(mountDemo, scene = "surface-clear") {
  const triangle = scene === "rgb-triangle";
  const edges = scene === "triangle-edges";
  const quad = scene === "indexed-quad" || edges;
  const geometry = triangle ? document.querySelector("#geometry") : null;
  const vertices = triangle ? [...document.querySelectorAll("[data-vertex]")] : [];
  const quadControls = quad ? {
    geometry: document.querySelector("#quad-geometry"),
    diagonal: document.querySelector("#diagonal"),
    display: edges ? document.querySelector("#triangle-display") : null,
    invalid: document.querySelector("#invalid-index"),
    feedback: document.querySelector("#index-feedback"),
  } : null;
  if (quad) document.querySelector(edges ? "#edges-lesson" : "#quad-lesson").hidden = false;
  if (edges) document.querySelector("#display-control").hidden = false;
  if (triangle || quad) {
    const title = edges ? "Triangle edges" : triangle ? "RGB triangle" : "Indexed quad";
    document.title = `DEGU | ${title}`;
    document.querySelector("h1").textContent = title;
    document.querySelector(triangle ? "#triangle-controls" : "#quad-controls").hidden = false;
    canvas.parentElement.classList.add("square-surface");
    canvas.setAttribute("aria-label", edges ? "WebGPU quad with triangle edge inspection" :
      `WebGPU ${title.toLowerCase()} with interpolated vertex colors`);
    toggle.hidden = true;
  }
  try {
    if (!navigator.gpu) {
      throw new Error("Use a WebGPU-capable browser on localhost or HTTPS.");
    }
    const demo = await mountDemo(canvas);
    run(demo, geometry, vertices, quadControls);
  } catch (error) {
    status.textContent = `Could not start the demo. ${error?.message ?? error}`;
  }
}

function run(demo, geometry, vertices, quad) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const observer = new ResizeObserver(scheduleDraw);
  const controls = [extent];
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

  if (quad) {
    controls.push(quad.geometry, quad.diagonal, quad.invalid);
    quad.geometry.value = "primitive";
    quad.diagonal.value = "tl-br";
    const setGeometry = () => update(() => {
      demo.setQuadGeometry(quad.geometry.value === "vertices", quad.diagonal.value === "bl-tr");
      quad.feedback.textContent = "";
    });
    quad.geometry.addEventListener("change", setGeometry, options);
    quad.diagonal.addEventListener("change", setGeometry, options);
    if (quad.display) {
      controls.push(quad.display);
      quad.display.value = "fill";
      quad.display.addEventListener("change", () => update(() => {
        demo.setTriangleDisplay(quad.display.value);
      }), options);
    }
    quad.invalid.addEventListener("click", () => update(() => {
      quad.feedback.textContent = demo.tryInvalidIndex();
    }), options);
  } else if (geometry) {
    controls.push(geometry, ...vertices);
    geometry.value = "primitive";
    geometry.addEventListener("change", () => update(() => {
      demo.setExplicit(geometry.value === "vertices");
    }), options);
    vertices.forEach((button, index) => {
      button.addEventListener("click", () => update(() => demo.toggleVertex(index)), options);
    });
  } else {
    controls.push(toggle);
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
