import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/scrolling-layers.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const ids = ["speed", "direction", "camera", "pause", "step", "reset"];
const debug = { initialZoom: 0.5, minZoom: 0.25, maxZoom: 1, zoomPerStep: 1.1 };

function createDemo() {
  const calls = [];
  const clock = { discarded: false };
  let state = {
    speed: 1,
    direction: "left",
    paused: false,
    phases: [0, 0, 0],
    pathTime: 0,
    framePosition: 0,
    camera: "scene",
    debugZoom: debug.initialZoom,
  };
  const speeds = [0.5, 1, 2];
  const layerSpeeds = [12, 36, 72];
  function positiveMod(value, period) {
    return value - Math.floor(value / period) * period;
  }
  function frameIndex() {
    return Math.min(Math.floor(state.framePosition), 5);
  }
  function activeZoom() {
    return state.camera === "debug" ? state.debugZoom : 1;
  }
  function simulate(delta) {
    const sign = state.direction === "left" ? 1 : -1;
    const scaled = delta * state.speed;
    state.phases = state.phases.map((phase, index) =>
      positiveMod(phase + sign * layerSpeeds[index] * scaled, 240));
    state.pathTime += scaled;
    state.framePosition = positiveMod(state.framePosition + delta * 6, 6);
  }
  const demo = {
    calls,
    setSpeed(value) {
      if (!Number.isFinite(value) || !speeds.includes(value) || value === state.speed) return false;
      state.speed = value;
      calls.push(["speed", value]);
      return true;
    },
    setDirection(value) {
      if ((value !== "left" && value !== "right") || value === state.direction) return false;
      state.direction = value;
      calls.push(["direction", value]);
      return true;
    },
    setPaused(value) {
      if (value === state.paused) return false;
      state.paused = value;
      if (!value) clock.discarded = true;
      calls.push(["paused", value]);
      return true;
    },
    stepFrame() {
      if (!state.paused) return false;
      simulate(1 / 60);
      calls.push("step");
      return true;
    },
    setCamera(value) {
      if ((value !== "scene" && value !== "debug") || value === state.camera) return false;
      state.camera = value;
      calls.push(["camera", value]);
      return true;
    },
    zoomBy(steps) {
      if (state.camera !== "debug" || !Number.isFinite(steps) || steps === 0) return false;
      const zoom = Math.min(debug.maxZoom, Math.max(
        debug.minZoom, state.debugZoom * debug.zoomPerStep ** steps,
      ));
      if (zoom === state.debugZoom) return false;
      state.debugZoom = zoom;
      calls.push(["zoom", zoom]);
      return true;
    },
    reset() {
      state = {
        speed: 1, direction: "left", paused: false,
        phases: [0, 0, 0], pathTime: 0, framePosition: 0,
        camera: "scene", debugZoom: debug.initialZoom,
      };
      calls.push("reset");
    },
    resetTiming() {
      clock.discarded = true;
      calls.push("resetTiming");
    },
    readout() {
      return {
        speed: state.speed,
        speedChoices: [...speeds],
        direction: state.direction,
        paused: state.paused,
        phases: [...state.phases],
        layerSpeeds: layerSpeeds.map((speed) => speed * state.speed),
        frame: frameIndex() + 1,
        frameCount: 6,
        stepSeconds: 1 / 60,
        camera: state.camera,
        zoom: activeZoom(),
        copies: [3, 3, 3],
      };
    },
    draw(width, height, elapsed) {
      calls.push(["draw", width, height, elapsed]);
      if (state.paused) return;
      if (clock.discarded) {
        clock.discarded = false;
        return;
      }
      simulate(elapsed);
    },
    dispose() {
      calls.push("dispose");
    },
  };
  return demo;
}

async function setup({ load } = {}) {
  const { canvas, after, frames, status } = lessonDom({});
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const demo = createDemo();
  const calls = demo.calls;
  if (load) demo.load = load;
  await mountPanel(async () => demo);
  return {
    canvas, after, status, calls, frames,
    control: (id) => after.querySelector(`#scrolling-layers-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("the scrolling panel mirrors controls and keeps readouts in sync", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const state = () => control("state").textContent;
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "change") => {
    control(id).value = value;
    control(id).dispatchEvent(new Event(type));
  };
  const initial = "Speed 1× · Direction Left · Running · Camera Scene · Frame 1/6\n" +
    "Speeds 12 / 36 / 72 units/s · Phases 0.00 / 0.00 / 0.00";

  assert.match(lesson.canvas.attributes.get("aria-label"), /layers.*degus/i);
  assert.equal(state(), initial);
  assert.equal(control("speed").value, "1");
  assert.equal(control("direction").textContent, "Direction: Left");
  assert.equal(control("camera").textContent, "Camera: Scene");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("step").disabled, true);
  for (const id of ["speed", "direction", "camera", "pause", "reset"]) {
    assert.equal(control(id).disabled, false);
  }

  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  lesson.frame(150);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0.05]);
  assert.equal(state(), "Speed 1× · Direction Left · Running · Camera Scene · Frame 1/6\n" +
    "Speeds 12 / 36 / 72 units/s · Phases 0.60 / 1.80 / 3.60");

  change("speed", "2");
  assert.equal(control("speed").value, "2");
  assert.match(state(), /^Speed 2× · Direction Left · Running/);
  assert.match(state(), /Speeds 24 \/ 72 \/ 144 units\/s · Phases 0\.60 \/ 1\.80 \/ 3\.60/);
  change("speed", "3");
  assert.equal(control("speed").value, "2");
  assert.deepEqual(lesson.calls.filter((call) => call[0] === "speed").at(-1), ["speed", 2]);

  click("direction");
  assert.equal(control("direction").textContent, "Direction: Right");
  assert.match(state(), /Direction Right/);
  click("direction");
  assert.equal(control("direction").textContent, "Direction: Left");

  click("pause");
  assert.equal(control("pause").textContent, "Resume");
  assert.equal(control("step").disabled, false);
  assert.match(state(), /Paused/);
  lesson.frame(200);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  assert.equal(lesson.frames.size, 0);
  const pausedState = state();
  for (let index = 0; index < 3; index++) {
    click("step");
    lesson.frame(300 + index);
  }
  assert.equal(control("step").disabled, false);
  assert.equal(state(), "Speed 2× · Direction Left · Paused · Camera Scene · Frame 1/6\n" +
    "Speeds 24 / 72 / 144 units/s · Phases 1.80 / 5.40 / 10.80");
  assert.notEqual(state(), pausedState);

  change("speed", "0.5");
  click("direction");
  const beforeStep = state();
  click("step");
  lesson.frame(400);
  assert.equal(control("step").disabled, false);
  assert.equal(state(), "Speed 0.5× · Direction Right · Paused · Camera Scene · Frame 1/6\n" +
    "Speeds 6 / 18 / 36 units/s · Phases 1.70 / 5.10 / 10.20");
  assert.notEqual(state(), beforeStep);

  click("camera");
  assert.equal(control("camera").textContent, "Camera: Debug");
  assert.match(state(), /Camera Debug/);
  assert.match(state(), /\nZoom 0\.50× · Copies 3 \/ 3 \/ 3$/);
  lesson.frame(450);
  assert.deepEqual(lesson.calls.filter((call) => Array.isArray(call) && call[0] === "camera").at(-1),
    ["camera", "debug"]);
  click("camera");
  assert.equal(control("camera").textContent, "Camera: Scene");
  assert.doesNotMatch(state(), /Zoom/);
  lesson.frame(460);

  click("pause");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("step").disabled, true);
  lesson.frame(500);
  assert.match(state(), /Running/);
  const resumedState = state();
  lesson.frame(600);
  assert.notEqual(state(), resumedState);
  assert.match(state(), /Speed 0\.5× · Direction Right · Running/);

  click("reset");
  assert.equal(state(), initial);
  assert.equal(control("speed").value, "1");
  assert.equal(control("direction").textContent, "Direction: Left");
  assert.equal(control("camera").textContent, "Camera: Scene");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("step").disabled, true);
  assert.ok(lesson.calls.includes("reset"));
  lesson.frame(700);
  assert.equal(state(), initial);
  lesson.frame(800);
  assert.notEqual(state(), initial);

  lesson.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 128 });
  window.dispatchEvent(new Event("resize"));
  lesson.frame(900);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 256, 128, 0.1]);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.at(-1), "dispose");
  for (const id of ids) assert.equal(control(id).disabled, true);
});

test("the scrolling panel keeps controls disabled while loading and ignores late completion", async () => {
  const load = Promise.withResolvers();
  let signal;
  const lesson = await setup({
    load(value) {
      signal = value;
      return load.promise;
    },
  });
  const control = lesson.control;
  assert.equal(control("state").textContent, "Loading images…");
  for (const id of ids) assert.equal(control(id).disabled, true);
  lesson.frame(50);
  assert.equal(lesson.frames.size, 0);
  assert.deepEqual(lesson.calls, []);

  load.resolve();
  await load.promise;
  await new Promise(setImmediate);
  assert.match(control("state").textContent, /^Speed 1× · Direction Left · Running · Camera Scene/);
  for (const id of ["speed", "direction", "camera", "pause", "reset"]) {
    assert.equal(control(id).disabled, false);
  }
  assert.equal(control("step").disabled, true);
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

test("a failed scrolling image download disposes the view and leaves a retry instruction", async () => {
  const load = Promise.withResolvers();
  const lesson = await setup({ load: () => load.promise });
  load.reject(new Error("Could not load the scrolling-layer images."));
  await load.promise.catch(() => {});
  await new Promise(setImmediate);
  assert.match(lesson.control("state").textContent, /reopen/i);
  assert.match(lesson.status.textContent, /scrolling-layer images/);
  assert.deepEqual(lesson.calls, ["resetTiming", "dispose"]);
  for (const id of ids) assert.equal(lesson.control(id).disabled, true);
  assert.equal(lesson.frames.size, 0);
});
