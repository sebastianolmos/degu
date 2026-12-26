import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/water-on-a-quad.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const defaults = {
  xStrength: 0.04,
  yStrength: 0.03,
  xSpeed: 0.30,
  ySpeed: 0.20,
  noiseEnabled: true,
  paused: false,
};
const ranges = {
  strengthMin: 0,
  strengthMax: 0.12,
  strengthStep: 0.01,
  speedMin: 0,
  speedMax: 2,
  speedStep: 0.05,
};
const initial = "X strength 4% · X speed 0.30 cycles/s · Y strength 3% · Y speed 0.20 cycles/s · Noise on · Running";
const ids = ["x-strength", "y-strength", "x-speed", "y-speed", "noise", "pause", "reset"];

function accepted(value, { min, max, step }) {
  if (!Number.isFinite(value) || value < min || value > max) return undefined;
  const snapped = Math.round(value / step) * step;
  if (Math.abs(snapped - value) > 1e-9) return undefined;
  const clean = Math.round(snapped * 1e9) / 1e9;
  return clean === 0 ? 0 : clean;
}

async function setup({ load } = {}) {
  const { canvas, after, frames, status } = lessonDom({});
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const calls = [];
  let state = { ...defaults };
  const strength = { min: ranges.strengthMin, max: ranges.strengthMax, step: ranges.strengthStep };
  const speed = { min: ranges.speedMin, max: ranges.speedMax, step: ranges.speedStep };
  const demo = {
    ...(load ? { load } : {}),
    setXStrength(value) {
      const next = accepted(value, strength);
      if (next === undefined) return false;
      state.xStrength = next;
      calls.push(["xStrength", next]);
      return true;
    },
    setYStrength(value) {
      const next = accepted(value, strength);
      if (next === undefined) return false;
      state.yStrength = next;
      calls.push(["yStrength", next]);
      return true;
    },
    setXSpeed(value) {
      const next = accepted(value, speed);
      if (next === undefined) return false;
      state.xSpeed = next;
      calls.push(["xSpeed", next]);
      return true;
    },
    setYSpeed(value) {
      const next = accepted(value, speed);
      if (next === undefined) return false;
      state.ySpeed = next;
      calls.push(["ySpeed", next]);
      return true;
    },
    setNoiseEnabled(enabled) {
      state.noiseEnabled = enabled;
      calls.push(["noise", enabled]);
    },
    setPaused(paused) {
      state.paused = paused;
      calls.push(["paused", paused]);
    },
    resetTiming() {
      calls.push("resetTiming");
    },
    reset() {
      state = { ...defaults };
      calls.push("reset");
    },
    readout() {
      return { ...ranges, ...state };
    },
    draw: (...args) => calls.push(["draw", ...args]),
    dispose: () => calls.push("dispose"),
  };
  await mountPanel(async () => demo);
  return {
    canvas, after, status, calls, frames,
    control: (id) => after.querySelector(`#water-on-a-quad-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("the water panel mirrors values, units, noise, pause and reset with continuous frames", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const change = (id, value, type = "input") => {
    control(id).value = value;
    control(id).dispatchEvent(new Event(type));
  };
  const state = () => control("state").textContent;

  assert.match(lesson.canvas.attributes.get("aria-label"), /blue-green veins/i);
  assert.deepEqual(
    [control("x-strength").min, control("x-strength").max, control("x-strength").step],
    ["0", "12", "1"],
  );
  assert.deepEqual(
    [control("y-strength").min, control("y-strength").max, control("y-strength").step],
    ["0", "12", "1"],
  );
  assert.deepEqual(
    [control("x-speed").min, control("x-speed").max, control("x-speed").step],
    ["0", "2", "0.05"],
  );
  assert.equal(control("x-strength").value, "4");
  assert.equal(control("y-strength").value, "3");
  assert.equal(control("x-speed").value, "0.30");
  assert.equal(control("y-speed").value, "0.20");
  assert.equal(control("x-strength-value").textContent, "4%");
  assert.equal(control("y-strength-value").textContent, "3%");
  assert.equal(control("x-speed-value").textContent, "0.30 cycles/s");
  assert.equal(control("y-speed-value").textContent, "0.20 cycles/s");
  assert.equal(control("noise").checked, true);
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(state(), initial);

  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  lesson.frame(150);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0.05]);

  change("x-strength", "12");
  assert.equal(control("x-strength-value").textContent, "12%");
  assert.match(state(), /^X strength 12% · X speed 0\.30 cycles\/s · Y strength 3%/);
  change("y-strength", "0");
  change("x-speed", "2");
  change("y-speed", "0");
  assert.equal(
    state(),
    "X strength 12% · X speed 2.00 cycles/s · Y strength 0% · Y speed 0.00 cycles/s · Noise on · Running",
  );
  lesson.frame(200);

  control("noise").checked = false;
  control("noise").dispatchEvent(new Event("change"));
  assert.equal(control("noise").checked, false);
  assert.match(state(), /Noise off · Running$/);
  lesson.frame(250);

  control("pause").dispatchEvent(new Event("click"));
  assert.equal(control("pause").textContent, "Resume");
  assert.match(state(), /Noise off · Paused$/);
  assert.ok(lesson.calls.includes("resetTiming"));
  lesson.frame(300);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  assert.equal(lesson.frames.size, 0);

  change("x-strength", "5");
  assert.match(state(), /^X strength 5%/);
  lesson.frame(350);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  assert.equal(lesson.frames.size, 0);

  change("x-strength", "13");
  assert.equal(control("x-strength").value, "5");
  assert.match(state(), /^X strength 5%/);

  control("pause").dispatchEvent(new Event("click"));
  assert.equal(control("pause").textContent, "Pause");
  assert.match(state(), /Running$/);
  lesson.frame(400);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  lesson.frame(450);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0.05]);
  assert.equal(lesson.frames.size, 1);

  control("reset").dispatchEvent(new Event("click"));
  assert.equal(control("x-strength").value, "4");
  assert.equal(control("y-strength").value, "3");
  assert.equal(control("x-speed").value, "0.30");
  assert.equal(control("y-speed").value, "0.20");
  assert.equal(control("x-speed-value").textContent, "0.30 cycles/s");
  assert.equal(control("noise").checked, true);
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(state(), initial);
  lesson.frame(500);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);

  lesson.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 256 });
  window.dispatchEvent(new Event("resize"));
  lesson.frame(550);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 256, 256, 0.05]);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.at(-1), "dispose");
  for (const id of ids) assert.equal(control(id).disabled, true);
  change("x-strength", "8");
  assert.equal(lesson.frames.size, 0);
});

test("the water panel keeps controls disabled while loading and ignores late completion", async () => {
  const load = Promise.withResolvers();
  let signal;
  const lesson = await setup({
    load(value) {
      signal = value;
      return load.promise;
    },
  });
  const control = lesson.control;
  assert.equal(control("state").textContent, "Loading textures…");
  for (const id of ids) assert.equal(control(id).disabled, true);
  lesson.frame(50);
  assert.deepEqual(lesson.calls, []);
  assert.equal(lesson.frames.size, 0);

  load.resolve();
  await load.promise;
  await new Promise(setImmediate);
  assert.equal(control("state").textContent, initial);
  for (const id of ids) assert.equal(control(id).disabled, false);
  assert.equal(lesson.frames.size, 1);
  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  assert.equal(lesson.frames.size, 1);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(signal.aborted, true);
  assert.equal(lesson.calls.at(-1), "dispose");
  assert.equal(lesson.frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
});

test("a failed water texture download disposes the view and leaves a retry instruction", async () => {
  const load = Promise.withResolvers();
  const lesson = await setup({ load: () => load.promise });
  load.reject(new Error("Could not load the water textures."));
  await load.promise.catch(() => {});
  await new Promise(setImmediate);
  assert.match(lesson.control("state").textContent, /reopen/i);
  assert.match(lesson.status.textContent, /water textures/);
  assert.deepEqual(lesson.calls, ["resetTiming", "dispose"]);
  for (const id of ids) assert.equal(lesson.control(id).disabled, true);
  assert.equal(lesson.frames.size, 0);
});
