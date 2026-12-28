import { bindCanvasInput } from "./canvas-input.mjs";

// A lesson supplies its controls and frame policy. The host owns the canvas lifecycle.
export async function mountCanvasDemo({ canvas, status, mount, connect }) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const options = { signal };
  let demo;
  let panel;
  let input;
  let observer;
  let frame = null;
  let previousTime = null;
  let pageHidden = false;

  function scheduleDraw() {
    if (panel && frame === null && !signal.aborted && !pageHidden &&
        !(panel.isAnimating && document.hidden)) {
      frame = requestAnimationFrame(draw);
    }
  }

  function draw(timestamp) {
    frame = null;
    if (signal.aborted || pageHidden) return;
    try {
      const [pixelWidth, pixelHeight] = input ? input.sync().drawableSize : measure().requested;
      const hasArea = pixelWidth > 0 && pixelHeight > 0;
      const animate = hasArea && panel.isAnimating?.();
      const seconds = animate && previousTime !== null ? (timestamp - previousTime) / 1000 : 0;
      if (panel.tick) {
        panel.tick(pixelWidth, pixelHeight, seconds);
      } else {
        demo.draw(pixelWidth, pixelHeight, seconds);
      }
      previousTime = animate ? timestamp : null;
      const message = hasArea ? "" : (panel.zeroSizeMessage ?? "Rendering paused at zero size.");
      if (status.textContent !== message) status.textContent = message;
      if (animate) scheduleDraw();
    } catch (error) {
      fail(error);
    }
  }

  function measure() {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio;
    const extent = panel.extent?.();
    return {
      origin: [left, top], cssSize: [width, height], scale,
      requested: [
        extent === "width" ? 0 : Math.round(width * scale),
        extent === "height" ? 0 : Math.round(height * scale),
      ],
    };
  }

  function resetClock() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    previousTime = null;
    panel?.resetTiming?.();
  }

  function stop() {
    if (signal.aborted) return;
    listeners.abort();
    resetClock();
    observer?.disconnect();
    for (const control of panel?.controls ?? []) control.disabled = true;
    try {
      input?.blur();
    } finally {
      demo?.dispose();
    }
  }

  function fail(error) {
    stop();
    status.textContent = `Could not render the canvas. ${error?.message ?? error}`;
  }

  function update(action) {
    if (signal.aborted || pageHidden) return;
    try {
      action();
      scheduleDraw();
    } catch (error) {
      fail(error);
    }
  }

  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) stop();
    else {
      update(() => input?.blur());
      pageHidden = true;
      resetClock();
    }
  }, options);
  window.addEventListener("pageshow", () => {
    pageHidden = false;
    update(() => input?.syncFocus());
  }, options);

  if (!navigator.gpu) {
    stop();
    status.textContent = "WebGPU unavailable. Use a WebGPU-capable browser on localhost or HTTPS.";
    return;
  }

  try {
    const mounted = await mount(canvas);
    if (signal.aborted) {
      mounted.dispose();
      return;
    }
    demo = mounted;
    panel = connect(demo, {
      options, update, scheduleDraw, resetClock, fail,
      releaseTouches: () => input?.releaseTouches?.() ?? false,
    });
    if (panel.input) {
      input = bindCanvasInput(canvas, panel.input, measure, {
        options, update, touch: panel.touch === true,
      });
      input.syncFocus();
    }
    if (panel.isAnimating) {
      document.addEventListener("visibilitychange", () => {
        resetClock();
        scheduleDraw();
      }, options);
    }
    const resize = input ? () => update(() => input.sync()) : scheduleDraw;
    window.addEventListener("resize", resize, options);
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    for (const control of panel.controls) control.disabled = false;
    scheduleDraw();
  } catch (error) {
    if (signal.aborted) return;
    stop();
    status.textContent = `Could not start the demo. ${error?.message ?? error}`;
  }
}
