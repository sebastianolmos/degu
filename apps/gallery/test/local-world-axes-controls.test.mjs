import assert from "node:assert/strict";
import test from "node:test";

test("Local and world axes routes focused keys and controls, redraws on demand and disposes on navigation", async () => {
  class Element extends EventTarget {
    disabled = true;
    attributes = new Map();
    setAttribute(name, value) { this.attributes.set(name, value); }
  }
  const canvas = new Element();
  canvas.parentElement = {};
  let size = { width: 320, height: 240 };
  canvas.getBoundingClientRect = () => size;
  const elements = new Map([["#surface", canvas]]);
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const buttons = (values) => values.map((value) => Object.assign(new Element(), { value }));
  const move = buttons(["left", "up", "down", "right"]);
  const turn = buttons(["1", "-1"]);
  const lesson = Object.assign(element("#lesson-controls"), {
    querySelector: element,
    querySelectorAll: (selector) => selector === "[data-axes-move]" ? move : turn,
  });
  globalThis.document = { querySelector: element };
  globalThis.window = Object.assign(new EventTarget(), { devicePixelRatio: 2 });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const frames = new Map();
  let nextId = 0;
  globalThis.requestAnimationFrame = (draw) => {
    frames.set(++nextId, draw);
    return nextId;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  let disconnected = false;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() { disconnected = true; }
  };
  const actions = [];
  const draws = [];
  let disposals = 0;
  const { mountDemoPage } = await import("../../../demos/rust/web/demo-page.mjs");
  await mountDemoPage(async () => ({
    axesControls: { local: true, world: true, length: [20, 45, 70, 5], spacing: [10, 25, 50, 5] },
    move: (...direction) => actions.push(direction),
    turn: (direction) => actions.push(["turn", direction]),
    setAxesSettings: (...settings) => actions.push(settings),
    draw: (width, height) => draws.push([width, height]),
    dispose: () => disposals++,
  }), "local-world-axes");

  const frame = (width, height) => {
    assert.equal(frames.size, 1);
    const [[id, draw]] = frames;
    frames.delete(id);
    draw(0);
    assert.deepEqual(draws.at(-1), [width, height]);
    assert.equal(frames.size, 0);
  };
  const arrow = (target, fields = {}) => {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key: "ArrowUp", ...fields });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const change = (id, fields, type) => {
    const input = Object.assign(element(id), fields);
    input.dispatchEvent(new Event(type));
  };

  assert.equal(canvas.attributes.get("tabindex"), "0");
  assert.match(lesson.innerHTML, /id="axes-controls"/);
  assert.doesNotMatch(lesson.innerHTML, /id="extent"/);
  assert.equal(element("#axes-local").checked, true);
  assert.equal(element("#axes-world").checked, true);
  assert.equal(element("#axes-length-value").value, "0.45");
  assert.equal(element("#axes-spacing-value").value, "0.25");
  frame(640, 480);
  assert.equal(arrow(window), false);
  assert.equal(arrow(canvas, { ctrlKey: true }), false);
  assert.equal(arrow(canvas, { repeat: true }), true);
  assert.deepEqual(actions, []);
  assert.equal(arrow(canvas), true);
  move[0].dispatchEvent(new Event("click"));
  turn[1].dispatchEvent(new Event("click"));
  assert.deepEqual(actions, [[0, 1], [-1, 0], ["turn", -1]]);
  frame(640, 480);

  size = { width: 0, height: 240 };
  window.dispatchEvent(new Event("resize"));
  frame(0, 480);
  change("#axes-local", { checked: false }, "change");
  change("#axes-world", { checked: false }, "change");
  change("#axes-length", { value: "65" }, "input");
  change("#axes-spacing", { value: "35" }, "input");
  assert.deepEqual(actions.slice(-4), [
    [false, true, 45, 25], [false, false, 45, 25], [false, false, 65, 25], [false, false, 65, 35],
  ]);
  assert.equal(element("#axes-length-value").value, "0.65");
  assert.equal(element("#axes-spacing").attributes.get("aria-valuetext"), "0.35");
  frame(0, 480);
  size = { width: 240, height: 320 };
  window.dispatchEvent(new Event("resize"));
  frame(480, 640);

  arrow(canvas);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(disconnected, true);
  assert.equal(disposals, 1);
  assert.equal(frames.size, 0);
  assert.equal(element("#axes-local").disabled, true);
  assert.equal(turn[0].disabled, true);
  assert.equal(arrow(canvas), false);
});
