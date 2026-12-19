// A lesson supplies its controls and frame policy. The host owns the canvas lifecycle.
export async function mountCanvasDemo({ canvas, status, mount, connect }) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const options = { signal };
  let demo;
  let panel;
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
      const { width, height } = canvas.getBoundingClientRect();
      const scale = window.devicePixelRatio;
      const extent = panel.extent?.();
      const pixelWidth = extent === "width" ? 0 : Math.round(width * scale);
      const pixelHeight = extent === "height" ? 0 : Math.round(height * scale);
      const hasArea = pixelWidth > 0 && pixelHeight > 0;
      const animate = hasArea && panel.isAnimating?.();
      const seconds = animate && previousTime !== null ? (timestamp - previousTime) / 1000 : 0;
      demo.draw(pixelWidth, pixelHeight, seconds);
      previousTime = animate ? timestamp : null;
      const message = hasArea ? "" : (panel.zeroSizeMessage ?? "Rendering paused at zero size.");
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
    if (signal.aborted) return;
    listeners.abort();
    resetClock();
    observer?.disconnect();
    for (const control of panel?.controls ?? []) control.disabled = true;
    demo?.dispose();
  }

  function fail(error) {
    stop();
    status.textContent = `Could not render the canvas. ${error?.message ?? error}`;
  }

  function update(action) {
    if (signal.aborted) return;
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
      pageHidden = true;
      resetClock();
    }
  }, options);
  window.addEventListener("pageshow", () => {
    pageHidden = false;
    scheduleDraw();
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
    panel = connect(demo, { options, update, scheduleDraw, resetClock, fail });
    if (panel.isAnimating) {
      document.addEventListener("visibilitychange", () => {
        resetClock();
        scheduleDraw();
      }, options);
    }
    window.addEventListener("resize", scheduleDraw, options);
    observer = new ResizeObserver(scheduleDraw);
    observer.observe(canvas);
    for (const control of panel.controls) control.disabled = false;
    scheduleDraw();
  } catch (error) {
    if (signal.aborted) return;
    stop();
    status.textContent = `Could not start the demo. ${error?.message ?? error}`;
  }
}
