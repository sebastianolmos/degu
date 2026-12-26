import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/scene-tree.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

test("the scene tree panel mirrors the lesson state, rebaselines time and cleans up", async () => {
  const { canvas, after, frames } = lessonDom({});
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const defaults = { vehicle: 0, wheel: 0, offset: 0, paused: false, degrees: 0 };
  let state = { ...defaults };
  const calls = [];
  await mountPanel(async () => ({
    select: (vehicle, wheel) => Object.assign(state, { vehicle, wheel }),
    setOffset: (offset) => { state.offset = offset; },
    setPaused: (paused) => { state.paused = paused; },
    reset: () => { state = { ...defaults }; },
    readout: () => ({
      offsetLimit: 0.2, offsetStep: 0.05, local: [0.18, -0.13], world: [-0.37, -0.13], ...state,
    }),
    draw: (...args) => calls.push(args),
    dispose: () => calls.push("dispose"),
  }));

  const control = (name) => after.querySelector(`#scene-tree-${name}`);
  const click = (name) => control(name).dispatchEvent(new Event("click"));
  function frame(time, seconds) {
    assert.equal(frames.size, 1);
    const [[id, draw]] = frames;
    frames.delete(id);
    draw(time);
    assert.deepEqual(calls.at(-1), [128, 128, seconds]);
  }
  assert.match(canvas.attributes.get("aria-label"), /selected wheel/);
  assert.deepEqual([control("offset").min, control("offset").max, control("offset").step],
    ["-0.2", "0.2", "0.05"]);
  frame(100, 0);
  frame(150, 0.05);
  click("pause");
  assert.equal(control("pause").textContent, "Resume wheels");
  frame(200, 0);
  assert.equal(frames.size, 0);
  control("vehicle").value = "1";
  control("vehicle").dispatchEvent(new Event("change"));
  assert.match(control("state").textContent, /^B Front/);
  frame(1000, 0);
  click("pause");
  frame(3000, 0);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  frame(9000, 0);
  click("reset");
  assert.equal(control("vehicle").value, "0");
  frame(10_000, 0);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  assert.equal(control("vehicle").disabled, true);
  assert.equal(calls.at(-1), "dispose");
  control("vehicle").value = "1";
  control("vehicle").dispatchEvent(new Event("change"));
  assert.equal(state.vehicle, 0);
  assert.equal(frames.size, 0);
});
