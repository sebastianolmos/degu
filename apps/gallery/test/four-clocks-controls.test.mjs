import assert from "node:assert/strict";
import test from "node:test";

test("Four clocks keeps one frame loop and routes independent pause and display controls", async () => {
  class Element extends EventTarget {
    disabled = true;
    setAttribute() {}
  }

  const canvas = new Element();
  const classes = new Set();
  canvas.parentElement = { classList: { add: (...names) => names.forEach((name) => classes.add(name)) } };
  let size = { width: 720, height: 720 };
  canvas.getBoundingClientRect = () => size;
  const elements = new Map([["#surface", canvas]]);
  const buttons = Array.from({ length: 4 }, () => new Element());
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    querySelectorAll(selector) {
      assert.equal(selector, "[data-clock-pause]");
      return buttons;
    },
  });
  globalThis.window = Object.assign(new EventTarget(), { devicePixelRatio: 2 });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });

  const frames = new Map();
  let nextFrame = 0;
  globalThis.requestAnimationFrame = (callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  let observerDisconnected = false;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() { observerDisconnected = true; }
  };
  const calls = [];
  const { mountSurfaceControls } = await import("../../../demos/rust/web/surface-controls.mjs");
  await mountSurfaceControls(async () => ({
    setPaused: (...args) => calls.push(["paused", ...args]),
    setLines: (value) => calls.push(["lines", value]),
    draw: (...args) => calls.push(["draw", ...args]),
    dispose: () => calls.push(["disposed"]),
  }), "four-clocks");

  function draw(timestamp, width, height, delta) {
    assert.equal(frames.size, 1);
    const [[id, render]] = frames;
    frames.delete(id);
    render(timestamp);
    assert.deepEqual(calls.at(-1), ["draw", width, height, delta]);
  }

  const click = (button) => button.dispatchEvent(new Event("click"));
  const display = elements.get("#clock-display");
  assert.equal(elements.get("#extent-control").hidden, true);
  assert.equal(elements.get("#extent").disabled, true);
  assert.ok(classes.has("square-surface"));
  assert.ok(classes.has("four-clocks-surface"));
  assert.ok(buttons.every((button) => !button.disabled));
  draw(100, 1440, 1440, 0);
  draw(150, 1440, 1440, 0.05);

  click(buttons[0]);
  assert.deepEqual(calls.at(-1), ["paused", 0, true]);
  assert.equal(buttons[0].textContent, "Resume clock 1");
  assert.equal(buttons[1].textContent, "Freeze clock 2");
  draw(200, 1440, 1440, 0.05);
  buttons.slice(1).forEach(click);
  draw(250, 1440, 1440, 0);
  assert.equal(frames.size, 0);

  display.value = "lines";
  display.dispatchEvent(new Event("change"));
  assert.deepEqual(calls.at(-1), ["lines", true]);
  draw(300, 1440, 1440, 0);
  assert.equal(frames.size, 0);
  click(buttons[2]);
  assert.deepEqual(calls.at(-1), ["paused", 2, false]);
  draw(800, 1440, 1440, 0);
  draw(850, 1440, 1440, 0.05);

  size = { width: 0, height: 0 };
  window.dispatchEvent(new Event("resize"));
  draw(900, 0, 0, 0);
  assert.equal(frames.size, 0);
  size = { width: 480, height: 480 };
  window.dispatchEvent(new Event("resize"));
  draw(1000, 960, 960, 0);

  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  draw(3000, 960, 960, 0);
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
  assert.equal(frames.size, 0);
  window.dispatchEvent(new Event("pageshow"));
  draw(5000, 960, 960, 0);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  assert.deepEqual(calls.at(-1), ["disposed"]);
  assert.equal(observerDisconnected, true);
  assert.equal(display.disabled, true);
  assert.ok(buttons.every((button) => button.disabled));
  click(buttons[0]);
  assert.deepEqual(calls.at(-1), ["disposed"]);
});
