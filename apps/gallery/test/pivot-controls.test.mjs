import assert from "node:assert/strict";
import test from "node:test";

test("Pivot controls schedule one clock, pause at zero size and clean up on navigation", async () => {
  class Element extends EventTarget {
    disabled = true;
    setAttribute() {}
  }
  const canvas = new Element();
  canvas.parentElement = { classList: new Set() };
  canvas.getBoundingClientRect = () => ({ width: 64, height: 64 });
  const elements = new Map([["#surface", canvas]]);
  const move = ["left", "up", "down", "right"].map((value) => Object.assign(new Element(), { value }));
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    querySelectorAll: () => move,
  });
  globalThis.window = Object.assign(new EventTarget(), { devicePixelRatio: 2 });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const frames = new Map();
  let frameId = 0;
  globalThis.requestAnimationFrame = (callback) => {
    frames.set(++frameId, callback);
    return frameId;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  let observerDisconnected = false;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() { observerDisconnected = true; }
  };

  function fire(target, type, properties) {
    const event = Object.assign(new Event(type, { cancelable: true }), properties);
    target.dispatchEvent(event);
    return event;
  }

  function frame(timestamp) {
    assert.equal(frames.size, 1);
    const [[id, draw]] = frames;
    frames.delete(id);
    draw(timestamp);
    return calls.at(-1);
  }

  const calls = [];
  const { mountSurfaceControls } = await import("../../../demos/rust/web/surface-controls.mjs");
  await mountSurfaceControls(async () => ({
    move: (...direction) => calls.push(direction),
    setPaused: (paused) => calls.push(paused),
    setTranslateFirst: (first) => calls.push(first),
    draw: (...args) => calls.push(args),
    dispose: () => calls.push("disposed"),
  }), "pivot");

  assert.deepEqual(frame(100), [128, 128, 0]);
  assert.deepEqual(frame(150), [128, 128, 0.05]);
  assert.equal(fire(canvas, "keydown", { key: "ArrowUp" }).defaultPrevented, true);
  assert.deepEqual(calls.at(-1), [0, 1]);
  assert.equal(fire(document, "keydown", { key: "ArrowUp" }).defaultPrevented, false);
  const count = calls.length;
  fire(canvas, "keydown", { key: "ArrowUp", repeat: true });
  assert.equal(calls.length, count);
  fire(move[0], "click");
  assert.deepEqual(calls.at(-1), [-1, 0]);

  const pause = elements.get("#pivot-pause");
  fire(pause, "click");
  assert.equal(calls.at(-1), true);
  assert.equal(pause.textContent, "Resume rotation");
  assert.deepEqual(frame(200), [128, 128, 0]);
  assert.equal(frames.size, 0);
  const order = elements.get("#pivot-order");
  order.value = "translate-first";
  fire(order, "change");
  assert.equal(calls.at(-1), true);
  assert.deepEqual(frame(250), [128, 128, 0]);
  fire(pause, "click");
  assert.equal(calls.at(-1), false);
  assert.deepEqual(frame(800), [128, 128, 0]);

  const extent = elements.get("#extent");
  for (const [value, pixels] of [["width", [0, 128]], ["height", [128, 0]]]) {
    extent.value = value;
    fire(extent, "change");
    assert.deepEqual(frame(850), [...pixels, 0]);
    assert.equal(frames.size, 0);
    extent.value = "canvas";
    fire(extent, "change");
    assert.deepEqual(frame(900), [128, 128, 0]);
  }
  document.hidden = true;
  fire(document, "visibilitychange");
  assert.equal(frames.size, 0);
  document.hidden = false;
  fire(document, "visibilitychange");
  assert.deepEqual(frame(5_000), [128, 128, 0]);
  fire(window, "pagehide", { persisted: true });
  assert.equal(frames.size, 0);
  fire(window, "pageshow");
  assert.deepEqual(frame(10_000), [128, 128, 0]);

  fire(window, "pagehide", { persisted: false });
  assert.equal(calls.at(-1), "disposed");
  assert.equal(observerDisconnected, true);
  assert.equal(pause.disabled, true);
  assert.equal(order.disabled, true);
  assert.ok(move.every((button) => button.disabled));
  fire(canvas, "keydown", { key: "ArrowUp" });
  fire(window, "pageshow");
  assert.equal(frames.size, 0);
  assert.equal(calls.at(-1), "disposed");
});
