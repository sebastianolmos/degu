import assert from "node:assert/strict";
import test from "node:test";

test("Planar primitives routes controls and keeps the latest readout across resize and navigation", async () => {
  class Element extends EventTarget {
    disabled = true;
    setAttribute() {}
    removeAttribute() {}
  }
  const canvas = new Element();
  canvas.parentElement = { classList: { add() {} } };
  let size = { width: 320, height: 320 };
  canvas.getBoundingClientRect = () => size;
  const elements = new Map([["#surface", canvas]]);
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  globalThis.document = { querySelector: element };
  const slot = element("#lesson-controls-after");
  slot.querySelector = element;
  globalThis.window = Object.assign(new EventTarget(), { devicePixelRatio: 2 });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const frames = new Map();
  let nextFrame = 0;
  globalThis.requestAnimationFrame = (draw) => {
    frames.set(++nextFrame, draw);
    return nextFrame;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  const changes = [];
  const draws = [];
  let disposed = false;
  const { mountDemoPage } = await import("../../../demos/rust/web/demo-page.mjs");
  await mountDemoPage(async () => ({
    planarControls: { size: [50, 100, 125, 5], segments: [3, 12, 64] },
    setPlanar: (...settings) => new Promise((resolve) => changes.push({ settings, resolve })),
    draw: (width, height) => draws.push([width, height]),
    dispose: () => { disposed = true; },
  }), "planar-primitives");

  const send = (id, value, type = "change") => {
    const target = element(id);
    target.value = value;
    target.dispatchEvent(new Event(type));
  };
  const frame = (width, height) => {
    assert.equal(frames.size, 1);
    const [[id, draw]] = frames;
    frames.delete(id);
    draw(0);
    assert.deepEqual(draws.at(-1), [width, height]);
    assert.equal(frames.size, 0);
  };

  assert.match(slot.innerHTML, /id="planar-controls"/);
  assert.doesNotMatch(slot.innerHTML, /id="extent"/);
  assert.equal(element("#extent").disabled, true);
  assert.equal(element("#planar-size-value").value, "100%");
  assert.equal(element("#planar-segments-value").value, "12");
  frame(640, 640);
  send("#extent", "height");
  assert.equal(frames.size, 0);
  window.dispatchEvent(new Event("resize"));
  frame(640, 640);
  size = { width: 320, height: 0 };
  window.dispatchEvent(new Event("resize"));
  frame(640, 0);
  send("#planar-shape", "rectangle");
  assert.equal(element("#planar-segments").disabled, true);
  assert.deepEqual(changes[0].settings, ["rectangle", 12, 100, false, "fill"]);
  send("#planar-shape", "ring");
  assert.equal(element("#planar-segments").disabled, false);
  send("#planar-segments", "3", "input");
  send("#planar-size", "75", "input");
  send("#planar-color", "vertex");
  send("#planar-display", "lines");
  assert.deepEqual(changes.at(-1).settings, ["ring", 3, 75, true, "lines"]);
  changes.at(-1).resolve("6/6 triangles counterclockwise");
  await Promise.resolve();
  for (const change of changes.slice(0, -1)) change.resolve("stale");
  await Promise.resolve();
  assert.equal(element("#planar-winding").value, "6/6 triangles counterclockwise");
  assert.equal(element("#planar-size-value").value, "75%");
  frame(640, 0);
  size = { width: 240, height: 240 };
  window.dispatchEvent(new Event("resize"));
  frame(480, 480);

  send("#planar-shape", "circle");
  window.dispatchEvent(new Event("pagehide"));
  changes.at(-1).resolve("late");
  await Promise.resolve();
  assert.equal(disposed, true);
  assert.equal(frames.size, 0);
  assert.equal(element("#planar-segments").disabled, true);
  assert.equal(element("#planar-winding").value, "6/6 triangles counterclockwise");
});
