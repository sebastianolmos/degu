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
  const pivot = scene === "pivot" ? {
    move: [...document.querySelectorAll("[data-pivot-move]")],
    pause: document.querySelector("#pivot-pause"),
    order: document.querySelector("#pivot-order"),
    display: document.querySelector("#pivot-display"),
  } : null;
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
  if (triangle || quad || pivot) {
    const title = pivot ? "Pivot" : edges ? "Triangle edges" : triangle ? "RGB triangle" : "Indexed quad";
    document.title = `DEGU | ${title}`;
    document.querySelector("h1").textContent = title;
    document.querySelector(pivot ? "#pivot-controls" : triangle ? "#triangle-controls" : "#quad-controls").hidden = false;
    canvas.parentElement.classList.add("square-surface");
    canvas.setAttribute("aria-label", pivot ? "Rotating quad and its marked local origin" :
      edges ? "WebGPU quad with triangle edge inspection" :
      `WebGPU ${title.toLowerCase()} with interpolated vertex colors`);
    toggle.hidden = true;
  }
  if (pivot) {
    document.querySelector("#extent-control").hidden = true;
    document.querySelector("#pivot-lesson").hidden = false;
    canvas.setAttribute("tabindex", "0");
    canvas.setAttribute("aria-describedby", "pivot-lesson");
  }
  try {
    if (!navigator.gpu) {
      throw new Error("Use a WebGPU-capable browser on localhost or HTTPS.");
    }
    const demo = await mountDemo(canvas);
    run(demo, geometry, vertices, quadControls, pivot);
  } catch (error) {
    status.textContent = `Could not start the demo. ${error?.message ?? error}`;
  }
}

function run(demo, geometry, vertices, quad, pivot) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const observer = new ResizeObserver(scheduleDraw);
  const controls = pivot ? [] : [extent];
  let frame = null;
  let previousTime = null;
  let paused = false;
  let pageHidden = false;

  function scheduleDraw() {
    if (frame === null && !listeners.signal.aborted && !(pivot && (pageHidden || document.hidden))) {
      frame = requestAnimationFrame(draw);
    }
  }

  function draw(timestamp) {
    frame = null;
    const { width, height } = canvas.getBoundingClientRect();
    // Pass physical pixel dimensions to the demo while keeping the canvas layout.
    const scale = window.devicePixelRatio;
    const pixelWidth = !pivot && extent.value === "width" ? 0 : Math.round(width * scale);
    const pixelHeight = !pivot && extent.value === "height" ? 0 : Math.round(height * scale);
    const hasArea = pixelWidth > 0 && pixelHeight > 0;
    const animate = pivot && hasArea && !paused;
    try {
      const seconds = animate && previousTime !== null ? (timestamp - previousTime) / 1000 : 0;
      demo.draw(pixelWidth, pixelHeight, seconds);
      previousTime = animate ? timestamp : null;
      const message = hasArea ? "" : "Rendering paused at zero size.";
      if (status.textContent !== message) status.textContent = message;
      if (animate) scheduleDraw();
    } catch (error) {
      fail(error);
    }
  }

  function resetClock() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    previousTime = null;
  }

  function stop() {
    resetClock();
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

  if (pivot) {
    const directions = new Map([
      ["left", [-1, 0]], ["up", [0, 1]], ["down", [0, -1]], ["right", [1, 0]],
    ]);
    controls.push(...pivot.move, pivot.pause, pivot.order, pivot.display);
    pivot.order.value = "rotate-first";
    pivot.display.value = "fill";
    pivot.pause.textContent = "Pause rotation";
    for (const button of pivot.move) {
      button.addEventListener("click", () => update(() => demo.move(...directions.get(button.value))), options);
    }
    canvas.addEventListener("keydown", (event) => {
      if (!event.key.startsWith("Arrow") || event.altKey || event.ctrlKey || event.metaKey) return;
      const direction = directions.get(event.key.slice(5).toLowerCase());
      if (!direction) return;
      event.preventDefault();
      if (!event.repeat) update(() => demo.move(...direction));
    }, options);
    pivot.pause.addEventListener("click", () => update(() => {
      paused = !paused;
      demo.setPaused(paused);
      pivot.pause.textContent = paused ? "Resume rotation" : "Pause rotation";
      resetClock();
    }), options);
    pivot.order.addEventListener("change", () => update(() => {
      demo.setTranslateFirst(pivot.order.value === "translate-first");
    }), options);
    pivot.display.addEventListener("change", () => update(() => {
      demo.setLines(pivot.display.value === "lines");
    }), options);
    document.addEventListener("visibilitychange", () => {
      resetClock();
      scheduleDraw();
    }, options);
  } else if (quad) {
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
  if (!pivot) extent.addEventListener("change", scheduleDraw, options);
  window.addEventListener("resize", scheduleDraw, options);
  window.addEventListener("pageshow", () => {
    pageHidden = false;
    scheduleDraw();
  }, options);
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) stop();
    else if (pivot) {
      pageHidden = true;
      resetClock();
    }
  }, options);
  observer.observe(canvas);
  for (const control of controls) control.disabled = false;
  scheduleDraw();
}
