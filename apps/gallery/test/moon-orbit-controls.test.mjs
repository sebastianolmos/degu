import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/moon-orbit.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

test("the moon orbit panel mirrors accepted values, rebaselines time and cleans up", async () => {
  const { canvas, after, frames } = lessonDom({});
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const defaults = { rotation: 0, scale: 1, paused: false };
  let state = { ...defaults };
  const calls = [];
  const ranges = {
    rotationMin: -180, rotationMax: 180, rotationStep: 15,
    scaleMin: 0.5, scaleMax: 1.5, scaleStep: 0.1,
  };
  const valid = {
    rotation: [0, 15],
    scale: [0.5, 0.1],
  };
  function aligned(value, [min, step]) {
    if (!Number.isFinite(value) || value < min || value > (min === 0 ? 180 : 1.5)) return false;
    return Math.abs(Math.round((value - min) / step) * step + min - value) < 1e-9;
  }
  await mountPanel(async () => ({
    setRotation: (rotation) => {
      if (!aligned(rotation, valid.rotation)) return false;
      state.rotation = rotation;
      return true;
    },
    setScale: (scale) => {
      if (!aligned(scale, valid.scale)) return false;
      state.scale = scale;
      return true;
    },
    setPaused: (paused) => { state.paused = paused; },
    reset: () => { state = { ...defaults }; },
    readout: () => ({
      ...ranges, ...state,
      distance: 0.75,
    }),
    draw: (...args) => calls.push(args),
    dispose: () => calls.push("dispose"),
  }));

  const control = (name) => after.querySelector(`#moon-orbit-${name}`);
  const click = (name) => control(name).dispatchEvent(new Event("click"));
  const input = (name, value) => {
    control(name).value = value;
    control(name).dispatchEvent(new Event("input"));
  };
  function frame(time, seconds) {
    assert.equal(frames.size, 1);
    const [[id, draw]] = frames;
    frames.delete(id);
    draw(time);
    assert.deepEqual(calls.at(-1), [128, 128, seconds]);
  }
  const stateText = () => control("state").textContent;

  assert.match(canvas.attributes.get("aria-label"), /planet/);
  assert.deepEqual(
    [control("rotation").min, control("rotation").max, control("rotation").step],
    ["-180", "180", "15"],
  );
  assert.deepEqual(
    [control("scale").min, control("scale").max, control("scale").step],
    ["0.5", "1.5", "0.1"],
  );
  assert.equal(stateText(),
    "Planet rotation 0° · Planet scale 1.00× · Center distance 0.75 · Running");
  frame(100, 0);
  frame(150, 0.05);

  input("rotation", "90");
  assert.equal(stateText(),
    "Planet rotation 90° · Planet scale 1.00× · Center distance 0.75 · Running");
  input("scale", "1.5");
  assert.equal(stateText(),
    "Planet rotation 90° · Planet scale 1.50× · Center distance 0.75 · Running");
  frame(200, 0.05);

  input("scale", "0.55");
  assert.equal(control("scale").value, "1.5");
  input("rotation", "7");
  assert.equal(control("rotation").value, "90");
  input("scale", "NaN");
  assert.equal(control("scale").value, "1.5");
  assert.equal(stateText(),
    "Planet rotation 90° · Planet scale 1.50× · Center distance 0.75 · Running");
  frame(250, 0.05);

  click("pause");
  assert.equal(control("pause").textContent, "Resume orbit");
  assert.equal(stateText(),
    "Planet rotation 90° · Planet scale 1.50× · Center distance 0.75 · Paused");
  frame(300, 0);
  assert.equal(frames.size, 0);
  input("scale", "0.5");
  assert.equal(stateText(),
    "Planet rotation 90° · Planet scale 0.50× · Center distance 0.75 · Paused");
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
  assert.equal(control("rotation").value, "0");
  assert.equal(control("scale").value, "1");
  assert.equal(control("pause").textContent, "Pause orbit");
  assert.equal(stateText(),
    "Planet rotation 0° · Planet scale 1.00× · Center distance 0.75 · Running");
  frame(10_000, 0);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  assert.equal(control("rotation").disabled, true);
  assert.equal(calls.at(-1), "dispose");
  input("rotation", "15");
  assert.equal(state.rotation, 0);
  assert.equal(frames.size, 0);
});
