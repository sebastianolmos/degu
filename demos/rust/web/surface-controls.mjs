// Both web clients start blue. Toggle to amber and drag the bottom-right corner
// to check that the color fills the resized canvas. In Render size, try Zero width
// and Zero height separately. The status should show a pause and the last frame may
// remain visible. Toggle while paused, then select Canvas size to see the new color.

const canvas = document.querySelector("#surface");
const toggle = document.querySelector("#toggle");
const extent = document.querySelector("#extent");
const status = document.querySelector("#status");
const directions = new Map([
  ["left", [-1, 0]], ["up", [0, 1]], ["down", [0, -1]], ["right", [1, 0]],
]);

function setupRange(input, [min, value, max, step = 1]) {
  Object.assign(input, { min: String(min), max: String(max), step: String(step), value: String(value) });
}

export async function mountSurfaceControls(mountDemo, scene = "surface-clear") {
  const triangle = scene === "rgb-triangle";
  const edges = scene === "triangle-edges";
  const quad = scene === "indexed-quad" || edges;
  const hasExtentOverride = scene === "surface-clear" || triangle || quad;
  document.querySelector("#extent-control").hidden = !hasExtentOverride;
  const pivot = scene === "pivot" ? {
    move: [...document.querySelectorAll("[data-pivot-move]")],
    pause: document.querySelector("#pivot-pause"),
    order: document.querySelector("#pivot-order"),
    display: document.querySelector("#pivot-display"),
  } : null;
  const clocks = scene === "four-clocks" ? {
    pause: [...document.querySelectorAll("[data-clock-pause]")],
    display: document.querySelector("#clock-display"),
  } : null;
  const geometry = triangle ? document.querySelector("#geometry") : null;
  const planar = scene === "planar-primitives" ? {
    shape: document.querySelector("#planar-shape"),
    size: document.querySelector("#planar-size"),
    sizeValue: document.querySelector("#planar-size-value"),
    segments: document.querySelector("#planar-segments"),
    segmentsValue: document.querySelector("#planar-segments-value"),
    color: document.querySelector("#planar-color"),
    display: document.querySelector("#planar-display"),
    winding: document.querySelector("#planar-winding"),
  } : null;
  const axes = scene === "local-world-axes" ? {
    move: [...document.querySelectorAll("[data-axes-move]")],
    turn: [...document.querySelectorAll("[data-axes-turn]")],
    local: document.querySelector("#axes-local"),
    world: document.querySelector("#axes-world"),
    length: document.querySelector("#axes-length"),
    spacing: document.querySelector("#axes-spacing"),
    lengthValue: document.querySelector("#axes-length-value"),
    spacingValue: document.querySelector("#axes-spacing-value"),
  } : null;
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
    document.querySelector("#pivot-lesson").hidden = false;
    canvas.setAttribute("tabindex", "0");
    canvas.setAttribute("aria-describedby", "pivot-lesson");
  }
  if (clocks) {
    document.title = "DEGU | Four clocks";
    document.querySelector("h1").textContent = "Four clocks";
    document.querySelector("#four-clocks-lesson").hidden = false;
    document.querySelector("#four-clocks-controls").hidden = false;
    toggle.hidden = true;
    canvas.parentElement.classList.add("square-surface", "four-clocks-surface");
    canvas.setAttribute("aria-label", "Four animated analog clocks in two rows");
    canvas.setAttribute("aria-describedby", "four-clocks-lesson");
  }
  if (planar) {
    document.title = "DEGU | Planar primitives";
    document.querySelector("h1").textContent = "Planar primitives";
    document.querySelector("#planar-controls").hidden = false;
    document.querySelector("#planar-lesson").hidden = false;
    toggle.hidden = true;
    canvas.parentElement.classList.add("square-surface");
    canvas.setAttribute("aria-label", "Planar primitive mesh");
    canvas.setAttribute("aria-describedby", "planar-lesson");
  }
  if (axes) {
    document.title = "DEGU | Local and world axes";
    document.querySelector("h1").textContent = "Local and world axes";
    document.querySelector("#axes-controls").hidden = false;
    document.querySelector("#axes-lesson").hidden = false;
    toggle.hidden = true;
    canvas.setAttribute("tabindex", "0");
    canvas.setAttribute("aria-label", "Movable rectangle with local and world axes on an XY grid");
    canvas.setAttribute("aria-describedby", "axes-lesson");
  }
  try {
    if (!navigator.gpu) {
      throw new Error("Use a WebGPU-capable browser on localhost or HTTPS.");
    }
    const demo = await mountDemo(canvas);
    run(demo, { geometry, vertices, quad: quadControls, pivot, clocks, planar, axes, hasExtentOverride });
  } catch (error) {
    status.textContent = `Could not start the demo. ${error?.message ?? error}`;
  }
}

function run(demo, { geometry, vertices, quad, pivot, clocks, planar, axes, hasExtentOverride }) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const observer = new ResizeObserver(scheduleDraw);
  const animatedScene = Boolean(pivot || clocks);
  const controls = hasExtentOverride ? [extent] : [];
  const pausedClocks = new Set();
  let frame = null;
  let previousTime = null;
  let paused = false;
  let pageHidden = false;

  function scheduleDraw() {
    if (frame === null && !listeners.signal.aborted && !(animatedScene && (pageHidden || document.hidden))) {
      frame = requestAnimationFrame(draw);
    }
  }

  function draw(timestamp) {
    frame = null;
    const { width, height } = canvas.getBoundingClientRect();
    // Pass physical pixel dimensions to the demo while keeping the canvas layout.
    const scale = window.devicePixelRatio;
    const pixelWidth = hasExtentOverride && extent.value === "width" ? 0 : Math.round(width * scale);
    const pixelHeight = hasExtentOverride && extent.value === "height" ? 0 : Math.round(height * scale);
    const hasArea = pixelWidth > 0 && pixelHeight > 0;
    const animate = hasArea && (pivot ? !paused : clocks && pausedClocks.size < clocks.pause.length);
    try {
      const seconds = animate && previousTime !== null ? (timestamp - previousTime) / 1000 : 0;
      demo.draw(pixelWidth, pixelHeight, seconds);
      previousTime = animate ? timestamp : null;
      const message = hasArea || clocks ? "" : "Rendering paused at zero size.";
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

  function bindMovement(buttons) {
    for (const button of buttons) {
      button.addEventListener("click", () => update(() => demo.move(...directions.get(button.value))), options);
    }
    canvas.addEventListener("keydown", (event) => {
      if (!event.key.startsWith("Arrow") || event.altKey || event.ctrlKey || event.metaKey) return;
      const direction = directions.get(event.key.slice(5).toLowerCase());
      if (!direction) return;
      event.preventDefault();
      if (!event.repeat) update(() => demo.move(...direction));
    }, options);
  }

  if (animatedScene) {
    document.addEventListener("visibilitychange", () => {
      resetClock();
      scheduleDraw();
    }, options);
  }
  if (axes) {
    const { local, world, length, spacing, lengthValue, spacingValue } = axes;
    controls.push(...axes.move, ...axes.turn, local, world, length, spacing);
    bindMovement(axes.move);
    for (const button of axes.turn) {
      button.addEventListener("click", () => update(() => demo.turn(Number(button.value))), options);
    }
    local.checked = demo.axesControls.local;
    world.checked = demo.axesControls.world;
    setupRange(length, demo.axesControls.length);
    setupRange(spacing, demo.axesControls.spacing);
    const showValues = () => {
      lengthValue.value = (Number(length.value) / 100).toFixed(2);
      spacingValue.value = (Number(spacing.value) / 100).toFixed(2);
      length.setAttribute("aria-valuetext", lengthValue.value);
      spacing.setAttribute("aria-valuetext", spacingValue.value);
    };
    showValues();
    const changeAxes = () => update(() => {
      demo.setAxesSettings(local.checked, world.checked, Number(length.value), Number(spacing.value));
      showValues();
    });
    for (const input of [local, world]) input.addEventListener("change", changeAxes, options);
    for (const input of [length, spacing]) input.addEventListener("input", changeAxes, options);
  } else if (planar) {
    const { shape, size, sizeValue, segments, segmentsValue, color, display, winding } = planar;
    controls.push(shape, size, segments, color, display);
    setupRange(size, demo.planarControls.size);
    setupRange(segments, demo.planarControls.segments);
    shape.value = "circle";
    color.value = "solid";
    display.value = "fill";
    sizeValue.value = `${size.value}%`;
    segmentsValue.value = segments.value;
    winding.value = "";
    let revision = 0;
    const changePlanar = async () => {
      const request = ++revision;
      const selection = shape.value;
      segments.disabled = selection !== "circle" && selection !== "ring";
      sizeValue.value = `${size.value}%`;
      segmentsValue.value = segments.value;
      try {
        const readout = await demo.setPlanar(selection, Number(segments.value), Number(size.value),
          color.value === "vertex", display.value);
        if (request !== revision || listeners.signal.aborted) return;
        winding.value = readout;
        scheduleDraw();
      } catch (error) {
        if (request === revision && !listeners.signal.aborted) fail(error);
      }
    };
    for (const input of [shape, color, display]) input.addEventListener("change", changePlanar, options);
    for (const input of [size, segments]) input.addEventListener("input", changePlanar, options);
  } else if (clocks) {
    controls.push(...clocks.pause, clocks.display);
    clocks.display.value = "fill";
    clocks.display.addEventListener("change", () => update(() => {
      demo.setLines(clocks.display.value === "lines");
    }), options);
    clocks.pause.forEach((button, index) => {
      button.textContent = `Freeze clock ${index + 1}`;
      button.addEventListener("click", () => update(() => {
        const frozen = !pausedClocks.has(index);
        demo.setPaused(index, frozen);
        if (frozen) pausedClocks.add(index);
        else pausedClocks.delete(index);
        button.textContent = `${frozen ? "Resume" : "Freeze"} clock ${index + 1}`;
        if (pausedClocks.size === clocks.pause.length) resetClock();
      }), options);
    });
  } else if (pivot) {
    controls.push(...pivot.move, pivot.pause, pivot.order, pivot.display);
    pivot.order.value = "rotate-first";
    pivot.display.value = "fill";
    pivot.pause.textContent = "Pause rotation";
    bindMovement(pivot.move);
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
  if (hasExtentOverride) extent.addEventListener("change", scheduleDraw, options);
  window.addEventListener("resize", scheduleDraw, options);
  window.addEventListener("pageshow", () => {
    pageHidden = false;
    scheduleDraw();
  }, options);
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) stop();
    else if (animatedScene) {
      pageHidden = true;
      resetClock();
    }
  }, options);
  observer.observe(canvas);
  for (const control of controls) control.disabled = false;
  scheduleDraw();
}
