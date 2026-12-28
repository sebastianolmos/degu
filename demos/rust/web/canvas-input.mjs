// The input sink owns normalized state. Its resize returns the actual drawable
// extent, so input and draw agree even when the graphics device clamps it.
export function bindCanvasInput(canvas, sink, measure, { options, update, touch = false }) {
  let capture;
  const touches = new Set();
  let focused = false;
  let previous;

  function release() {
    const pointer = capture;
    capture = undefined;
    if (pointer !== undefined && canvas.hasPointerCapture(pointer)) {
      canvas.releasePointerCapture(pointer);
    }
  }

  function releaseTouchCaptures() {
    for (const pointerId of [...touches]) {
      touches.delete(pointerId);
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    }
  }

  function releaseTouches() {
    const hadTouches = touches.size > 0;
    releaseTouchCaptures();
    const reset = touch && sink.resetTouches ? sink.resetTouches() : false;
    return hadTouches || reset;
  }

  function finishTouch(pointerId, kind, releaseCapture = true) {
    if (!touches.has(pointerId)) return;
    touches.delete(pointerId);
    if (releaseCapture && canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
    sink.pushTouch({ type: kind, id: pointerId });
  }

  function cancel() {
    release();
    releaseTouchCaptures();
    sink.push({ type: "cancel" });
  }

  function blur() {
    release();
    releaseTouchCaptures();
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
      releaseTouchCaptures();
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

  function isContactPointer(event) {
    return event.pointerType === "touch" || (touch && event.pointerType === "mouse");
  }

  function touchPointer(event, action) {
    const pointerId = event.pointerId;
    if (action === "down") {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const metrics = sync();
      if (touches.has(pointerId)) return;
      const point = position(event, metrics);
      if (!point) return;
      canvas.focus({ preventScroll: true });
      syncFocus();
      if (!focused) return;
      try {
        canvas.setPointerCapture(pointerId);
      } catch (error) {
        if (error?.name === "NotFoundError") return;
        throw error;
      }
      touches.add(pointerId);
      sink.pushTouch({ type: "start", id: pointerId, position: point });
    } else if (action === "move") {
      const metrics = sync();
      if (!touches.has(pointerId)) return;
      const point = position(event, metrics);
      if (!point) {
        finishTouch(pointerId, "cancel");
        return;
      }
      sink.pushTouch({ type: "move", id: pointerId, position: point });
    } else if (action === "up") {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      finishTouch(pointerId, "end");
    }
  }

  function pointer(event, action) {
    if (isContactPointer(event)) {
      if (!touch) return;
      update(() => touchPointer(event, action));
      return;
    }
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
      if (isContactPointer(event)) {
        if (touch) finishTouch(event.pointerId, "cancel", name !== "lostpointercapture");
        return;
      }
      if (event.pointerId === capture) cancel();
    });
  }
  listen(canvas, "pointerleave", (event) => {
    if (isContactPointer(event)) {
      if (touch && touches.has(event.pointerId)) finishTouch(event.pointerId, "cancel");
      return;
    }
    if (!event.isPrimary || event.pointerType !== "mouse") return;
    if (capture === undefined) sink.push({ type: "pointer-left" });
    else if (event.pointerId === capture && !canvas.hasPointerCapture(capture)) cancel();
  });
  listen(canvas, "pointerout", (event) => {
    if (isContactPointer(event) && touch && touches.has(event.pointerId)) {
      finishTouch(event.pointerId, "cancel");
    }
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
  return { blur, sync, syncFocus, releaseTouches };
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
    pushTouch(event) {
      switch (event.type) {
        case "start": demo.touch_start(event.id, ...event.position); break;
        case "move": demo.touch_move(event.id, ...event.position); break;
        case "end": demo.touch_end(event.id); break;
        case "cancel": demo.touch_cancel(event.id); break;
      }
    },
    resetTouches: () => demo.reset_touches(),
    canvasPosition: (client, { origin, cssSize }) => demo.canvas_position(
      Float64Array.from(client), Float64Array.from(origin), Float64Array.from(cssSize),
    ),
    resize: (width, height) => demo.resize(width, height),
  };
}
