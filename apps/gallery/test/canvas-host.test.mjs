import assert from "node:assert/strict";
import test from "node:test";
import { mountCanvasDemo } from "../../../demos/rust/web/canvas-host.mjs";
import { mountDemoPage } from "../../../demos/rust/web/demo-page.mjs";

function browserFixture(gpu = {}) {
  class Element extends EventTarget {
    disabled = true;
    setAttribute() {}
    removeAttribute() {}
  }
  const elements = new Map();
  const element = (selector) => {
    if (!elements.has(selector)) elements.set(selector, new Element());
    return elements.get(selector);
  };
  const canvas = element("#surface");
  canvas.parentElement = {};
  canvas.getBoundingClientRect = () => ({ width: 320, height: 240 });
  Object.assign(element("#lesson-controls"), { querySelector: element, querySelectorAll: () => [] });
  const status = element("#status");
  globalThis.document = { querySelector: element };
  globalThis.window = Object.assign(new EventTarget(), { devicePixelRatio: 2 });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu } });
  const frames = new Map();
  let frameId = 0;
  globalThis.requestAnimationFrame = (draw) => {
    frames.set(++frameId, draw);
    return frameId;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  let disconnects = 0;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() { disconnects++; }
  };
  return { canvas, status, element, frames, disconnects: () => disconnects };
}

test("Surface clear coalesces controls and redraws the new color after restoring size", async () => {
  const { element, frames, status, disconnects } = browserFixture();
  const extent = Object.assign(element("#extent"), { value: "canvas" });
  const toggle = element("#toggle");
  let color = "blue";
  let disposals = 0;
  const draws = [];
  await mountDemoPage(async () => ({
    toggleColor: () => { color = "amber"; },
    draw: (width, height) => draws.push([width, height, color]),
    dispose: () => disposals++,
  }));

  function draw(expected) {
    assert.equal(frames.size, 1);
    const [[id, render]] = frames;
    frames.delete(id);
    render(0);
    assert.deepEqual(draws.at(-1), expected);
    assert.equal(frames.size, 0);
  }
  const resize = (value) => {
    extent.value = value;
    extent.dispatchEvent(new Event("change"));
  };

  assert.equal(toggle.disabled, false);
  assert.equal(extent.disabled, false);
  draw([640, 480, "blue"]);
  resize("width");
  draw([0, 480, "blue"]);
  assert.equal(status.textContent, "Rendering paused at zero size.");
  toggle.dispatchEvent(new Event("click"));
  resize("height");
  draw([640, 0, "amber"]);
  resize("canvas");
  draw([640, 480, "amber"]);
  assert.equal(status.textContent, "");

  window.dispatchEvent(new Event("resize"));
  window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
  assert.equal(disposals, 0);
  assert.equal(frames.size, 0);
  window.dispatchEvent(new Event("pageshow"));
  draw([640, 480, "amber"]);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(disposals, 1);
  assert.equal(disconnects(), 1);
  assert.equal(toggle.disabled, true);
  assert.equal(extent.disabled, true);
  toggle.dispatchEvent(new Event("click"));
  assert.equal(frames.size, 0);
});

test("a mount that finishes after navigation disposes without binding controls", async () => {
  const { canvas, status, frames, disconnects } = browserFixture();
  let finishMount;
  let disposals = 0;
  const pending = mountCanvasDemo({
    canvas, status,
    mount: () => new Promise((resolve) => { finishMount = resolve; }),
    connect: () => assert.fail("A departed page must not bind lesson controls"),
  });
  window.dispatchEvent(new Event("pagehide"));
  finishMount({ dispose: () => disposals++ });
  await pending;
  assert.equal(disposals, 1);
  assert.equal(frames.size, 0);
  assert.equal(disconnects(), 0);
});

test("standalone direct links select the pilot panels even when WebGPU is missing", async () => {
  for (const [search, panel] of [
    ["", /id="clear-lesson"/],
    ["?scene=surface-clear", /id="clear-lesson"/],
    ["?scene=local-world-axes", /id="axes-controls"/],
  ]) {
    const { element, status, frames } = browserFixture(null);
    window.location = { search };
    const entry = new URL("../../../demos/rust/web/main.mjs", import.meta.url);
    entry.search = new URLSearchParams({ case: search });
    await import(entry);
    assert.match(element("#lesson-controls").innerHTML, panel);
    assert.match(status.textContent, /Could not start the demo.*WebGPU-capable browser/);
    assert.equal(frames.size, 0);
  }
});
