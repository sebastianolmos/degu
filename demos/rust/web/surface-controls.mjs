// Temporary panels for lessons still using the shared markup.
import { mountCanvasDemo } from "./canvas-host.mjs";
import { bindMovement, extentControlMarkup, setupRange } from "./lesson-input.mjs";

export async function mountSurfaceControls(mountDemo, scene) {
  const triangle = scene === "rgb-triangle";
  const edges = scene === "triangle-edges";
  const quad = scene === "indexed-quad" || edges;
  const hasExtentOverride = triangle || quad;
  if (!(triangle || quad || ["pivot", "four-clocks", "planar-primitives"].includes(scene))) {
    const { mountPanel } = await import("./lessons/surface-clear.mjs");
    return mountPanel(mountDemo);
  }
  const canvas = document.querySelector("#surface");
  if (hasExtentOverride) document.querySelector("#legacy-extent").innerHTML = extentControlMarkup;
  const extent = hasExtentOverride ? document.querySelector("#extent") : null;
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
    canvas.parentElement.classList.add("square-surface", "four-clocks-surface");
    canvas.setAttribute("aria-label", "Four animated analog clocks in two rows");
    canvas.setAttribute("aria-describedby", "four-clocks-lesson");
  }
  if (planar) {
    document.title = "DEGU | Planar primitives";
    document.querySelector("h1").textContent = "Planar primitives";
    document.querySelector("#planar-controls").hidden = false;
    document.querySelector("#planar-lesson").hidden = false;
    canvas.parentElement.classList.add("square-surface");
    canvas.setAttribute("aria-label", "Planar primitive mesh");
    canvas.setAttribute("aria-describedby", "planar-lesson");
  }
  const elements = { canvas, geometry, vertices, quad: quadControls, pivot, clocks, planar,
    extent };
  return mountCanvasDemo({
    canvas, status: document.querySelector("#status"), mount: mountDemo,
    connect: (demo, session) => connectLegacyControls(demo, elements, session),
  });
}

function connectLegacyControls(demo, { canvas, geometry, vertices, quad, pivot, clocks, planar, extent }, session) {
  const { options, update, scheduleDraw, resetClock, fail } = session;
  const controls = extent ? [extent] : [];
  const pausedClocks = new Set();
  let paused = false;

  if (planar) {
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
        if (request !== revision || options.signal.aborted) return;
        winding.value = readout;
        scheduleDraw();
      } catch (error) {
        if (request === revision && !options.signal.aborted) fail(error);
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
    bindMovement(canvas, pivot.move, (x, y) => demo.move(x, y), session);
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
  }
  extent?.addEventListener("change", scheduleDraw, options);
  return {
    controls,
    extent: extent ? () => extent.value : undefined,
    isAnimating: pivot ? () => !paused : clocks ? () => pausedClocks.size < clocks.pause.length : undefined,
    zeroSizeMessage: clocks ? "" : undefined,
  };
}
