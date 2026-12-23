// The input sink owns normalized state. Its resize returns the actual drawable
// extent, so input and draw agree even when the graphics device clamps it.
export function bindCanvasInput(canvas, sink, measure, { options, update }) {
  let capture;
  let focused = false;
  let previous;

  function release() {
    const pointer = capture;
    capture = undefined;
    if (pointer !== undefined && canvas.hasPointerCapture(pointer)) {
      canvas.releasePointerCapture(pointer);
    }
  }

  function cancel() {
    release();
    sink.push({ type: "cancel" });
  }

  function blur() {
    release();
    focused = false;
    sink.push({ type: "focus", focused: false });
  }

  function syncFocus() {
    if (document.hidden || !document.hasFocus() || document.activeElement !== canvas) {
      blur();
    } else {
      focused = true;
      sink.push({ type: "focus", focused: true });
    }
  }

  function sync() {
    const { origin, cssSize, scale, requested } = measure();
    const sameExtent = previous && requested.every((size, index) => size === previous.requested[index]);
    if (previous && (!sameExtent || scale !== previous.scale ||
        cssSize.some((size, index) => size !== previous.cssSize[index]) ||
        origin.some((value, index) => value !== previous.origin[index]))) {
      release();
      sink.resetPointer();
    }
    const drawableSize = sameExtent ? previous.drawableSize : sink.resize(...requested);
    previous = { origin, cssSize, drawableSize, scale, requested };
    return previous;
  }

  function position(event, metrics) {
    const point = sink.canvasPosition([event.clientX, event.clientY], metrics);
    return point?.every((value, axis) => value >= 0 && value < metrics.drawableSize[axis])
      ? point : undefined;
  }

  function pointer(event, action) {
    if (!event.isPrimary || event.pointerType !== "mouse" ||
        (capture !== undefined && event.pointerId !== capture)) return;
    update(() => {
      const point = position(event, sync());
      if (action === "down") {
        if (event.button !== 0 || capture !== undefined || !point) return;
        canvas.focus({ preventScroll: true });
        syncFocus();
        if (!focused) return;
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch (error) {
          if (error?.name === "NotFoundError") return;
          throw error;
        }
        capture = event.pointerId;
        sink.push({ type: "primary", down: true, position: point });
      } else if (capture !== undefined && (action === "up" || !(event.buttons & 1))) {
        if (!point) cancel();
        else {
          release();
          sink.push({ type: "primary", down: false, position: point });
        }
      } else if (action === "move") {
        if (point) sink.push({ type: "pointer-moved", position: point });
        else if (capture === undefined) sink.push({ type: "pointer-left" });
      }
    });
  }

  function listen(target, name, action, listenerOptions = options) {
    target.addEventListener(name, (event) => update(() => action(event)), listenerOptions);
  }

  listen(canvas, "focus", syncFocus);
  listen(canvas, "blur", blur);
  listen(window, "focus", syncFocus);
  listen(window, "blur", blur);
  listen(document, "visibilitychange", syncFocus);
  listen(document, "scroll", sync, { ...options, capture: true });
  for (const [name, down] of [["keydown", true], ["keyup", false]]) {
    listen(canvas, name, (event) => {
      if (focused && !event.isComposing && event.code !== "Unidentified") {
        sink.push({ type: "key", code: event.code, down, repeat: event.repeat });
      }
    });
  }
  canvas.addEventListener("pointerdown", (event) => pointer(event, "down"), options);
  canvas.addEventListener("pointermove", (event) => pointer(event, "move"), options);
  canvas.addEventListener("pointerup", (event) => pointer(event, "up"), options);
  for (const name of ["pointercancel", "lostpointercapture"]) {
    listen(canvas, name, (event) => {
      if (event.pointerId === capture) cancel();
    });
  }
  listen(canvas, "pointerleave", (event) => {
    if (!event.isPrimary || event.pointerType !== "mouse") return;
    if (capture === undefined) sink.push({ type: "pointer-left" });
    else if (event.pointerId === capture && !canvas.hasPointerCapture(capture)) cancel();
  });

  if (sink.wheel) {
    listen(canvas, "wheel", (event) => {
      if (!focused || event.ctrlKey || event.metaKey || !Number.isFinite(event.deltaY) ||
          event.deltaY === 0) return;
      const metrics = sync();
      const point = position(event, metrics);
      if (!point) return;
      const steps = event.deltaMode === 1 ? -event.deltaY
        : -event.deltaY * (event.deltaMode === 2 ? metrics.cssSize[1] : 1) / 40;
      if (sink.wheel(point, steps)) event.preventDefault();
    }, { ...options, passive: false });
  }

  function watchDensity() {
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    listen(query, "change", () => {
      sync();
      watchDensity();
    }, { ...options, once: true });
  }
  if (window.matchMedia) watchDensity();
  return { blur, sync, syncFocus };
}

export function adaptRustInput(demo) {
  return {
    push(event) {
      switch (event.type) {
        case "focus": demo.focus(event.focused); break;
        case "key": demo.key(event.code, event.down, event.repeat); break;
        case "pointer-moved": demo.move_pointer(...event.position); break;
        case "primary": demo.primary(event.down, ...event.position); break;
        case "pointer-left": demo.pointer_left(); break;
        case "cancel": demo.cancel(); break;
      }
    },
    resetPointer: () => demo.reset_pointer(),
    canvasPosition: (client, { origin, cssSize }) => demo.canvas_position(
      Float64Array.from(client), Float64Array.from(origin), Float64Array.from(cssSize),
    ),
    resize: (width, height) => demo.resize(width, height),
  };
}
