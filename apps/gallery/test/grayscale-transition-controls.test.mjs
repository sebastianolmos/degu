import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/grayscale-transition.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const ids = ["play", "pause", "grayscale", "reset"];

function createDemo() {
  const calls = [];
  let discard = false;
  let state = {
    active: false,
    transitionTime: 0,
    completionAnnounced: false,
    completions: 0,
    paused: false,
  };
  const percent = () => Math.round(Math.min(1, Math.max(0, state.transitionTime)) * 100);
  const stateName = () => {
    if (state.paused) return "paused";
    if (!state.active) return "ready";
    return state.transitionTime + 1e-9 >= 1 ? "complete" : "running";
  };
  const demo = {
    calls,
    playTransition() {
      const wasPaused = state.paused;
      state.active = true;
      state.transitionTime = 0;
      state.completionAnnounced = false;
      if (wasPaused) {
        state.paused = false;
        discard = true;
      }
      calls.push("play");
      return true;
    },
    setPaused(value) {
      if (value === state.paused) return false;
      state.paused = value;
      if (!value) discard = true;
      calls.push(["paused", value]);
      return true;
    },
    setGrayscale(value) {
      if (!Number.isInteger(value) || value < 0 || value > 100) return false;
      state.active = true;
      state.paused = true;
      state.transitionTime = value / 100;
      state.completionAnnounced = value >= 100;
      calls.push(["grayscale", value]);
      return true;
    },
    reset() {
      state = {
        active: false,
        transitionTime: 0,
        completionAnnounced: false,
        completions: 0,
        paused: false,
      };
      calls.push("reset");
    },
    resetTiming() {
      discard = true;
      calls.push("resetTiming");
    },
    readout() {
      return {
        grayscale: percent(),
        state: stateName(),
        paused: state.paused,
        completions: state.completions,
        durationSeconds: 1,
        grayscaleMin: 0,
        grayscaleMax: 100,
        grayscaleStep: 1,
      };
    },
    draw(width, height, elapsed) {
      calls.push(["draw", width, height, elapsed]);
      if (state.paused) return;
      if (discard) {
        discard = false;
        return;
      }
      if (!Number.isFinite(elapsed) || elapsed <= 0) return;
      const delta = Math.min(elapsed, 0.1);
      if (state.active) {
        state.transitionTime += delta;
        if (!state.completionAnnounced && state.transitionTime + 1e-9 >= 1) {
          state.completions += 1;
          state.completionAnnounced = true;
        }
      }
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
  if (load) demo.load = load;
  await mountPanel(async () => demo);
  return {
    canvas, after, status, demo, frames,
    calls: demo.calls,
    control: (id) => after.querySelector(`#grayscale-transition-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("grayscale panel mirrors controls, keyboard, readout and one completion per playback", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const state = () => control("state").textContent;
  const announcement = () => control("announcement").textContent;
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const changeSlider = (value) => {
    control("grayscale").value = String(value);
    control("grayscale").dispatchEvent(new Event("input"));
  };
  const key = (keyName, options = {}) => {
    lesson.canvas.focus();
    const event = Object.assign(new Event("keydown", { cancelable: true }), {
      key: keyName, ...options,
    });
    lesson.canvas.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
    return event;
  };

  assert.match(lesson.canvas.attributes.get("aria-label"), /480 by 270.*banner/i);
  assert.equal(control("play").textContent, "Play transition");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("reset").textContent, "Reset");
  assert.equal(control("grayscale").min, "0");
  assert.equal(control("grayscale").max, "100");
  assert.equal(control("grayscale").step, "1");
  assert.equal(control("grayscale").value, "0");
  assert.equal(control("grayscale-value").textContent, "0%");
  assert.equal(control("grayscale-value").attributes.get("for"), "grayscale-transition-grayscale");
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(announcement(), "");
  for (const id of ids) assert.equal(control(id).disabled, false);

  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  lesson.frame(150);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0.05]);
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(lesson.frames.size, 1);

  click("play");
  assert.equal(state(), "Grayscale 0% \u00b7 Running");
  let time = 150;
  while (!state().endsWith("Complete")) {
    time += 100;
    lesson.frame(time);
    assert.ok(time < 2000, "transition completes within its duration");
  }
  assert.equal(state(), "Grayscale 100% \u00b7 Complete");
  assert.equal(control("grayscale").value, "100");
  assert.equal(control("grayscale-value").textContent, "100%");
  assert.equal(announcement(), "Transition complete.");
  assert.equal(lesson.demo.readout().completions, 1);
  for (let index = 0; index < 5; index++) {
    time += 100;
    lesson.frame(time);
  }
  assert.equal(announcement(), "Transition complete.");
  assert.equal(lesson.demo.readout().completions, 1);

  click("play");
  assert.equal(state(), "Grayscale 0% \u00b7 Running", "repeat starts from zero");
  assert.equal(announcement(), "", "repeat clears the previous announcement");
  assert.equal(control("grayscale").value, "0");
  click("pause");
  assert.equal(control("pause").textContent, "Resume");
  assert.equal(state(), "Grayscale 0% \u00b7 Paused");
  lesson.frame(time += 100);
  assert.equal(lesson.frames.size, 0);
  assert.equal(state(), "Grayscale 0% \u00b7 Paused");
  click("pause");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(state(), "Grayscale 0% \u00b7 Running");
  lesson.frame(time += 100);
  assert.equal(lesson.frames.size, 1);
  assert.equal(state(), "Grayscale 0% \u00b7 Running", "resume discards the first sample");
  lesson.frame(time += 100);
  assert.equal(state(), "Grayscale 10% \u00b7 Running");

  changeSlider(50);
  assert.equal(control("grayscale").value, "50");
  assert.equal(control("grayscale-value").textContent, "50%");
  assert.equal(control("pause").textContent, "Resume");
  assert.equal(state(), "Grayscale 50% \u00b7 Paused");
  assert.equal(announcement(), "");
  lesson.frame(time += 100);
  assert.equal(lesson.frames.size, 0);
  assert.equal(state(), "Grayscale 50% \u00b7 Paused");
  assert.deepEqual(lesson.calls.filter((call) => Array.isArray(call) && call[0] === "grayscale").at(-1),
    ["grayscale", 50]);

  click("pause");
  assert.equal(state(), "Grayscale 50% \u00b7 Running");
  lesson.frame(time += 100);
  assert.equal(state(), "Grayscale 50% \u00b7 Running", "resume after edit discards one sample");
  lesson.frame(time += 100);
  assert.equal(state(), "Grayscale 60% \u00b7 Running");

  key("ArrowRight");
  assert.equal(state(), "Grayscale 61% \u00b7 Paused");
  key("ArrowLeft");
  assert.equal(state(), "Grayscale 60% \u00b7 Paused");
  const repeated = key("ArrowRight", { repeat: true });
  assert.equal(repeated.defaultPrevented, true);
  assert.equal(state(), "Grayscale 61% \u00b7 Paused");
  key("Home");
  assert.equal(state(), "Grayscale 0% \u00b7 Paused");
  key("End");
  assert.equal(state(), "Grayscale 100% \u00b7 Paused");
  assert.equal(announcement(), "", "editing to 100% is not a playback completion");
  key(" ");
  assert.equal(state(), "Grayscale 100% \u00b7 Complete");
  key(" ");
  assert.equal(state(), "Grayscale 100% \u00b7 Paused");
  key("g");
  assert.equal(state(), "Grayscale 0% \u00b7 Running");
  assert.equal(announcement(), "");
  key("r");
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(control("grayscale").value, "0");
  assert.equal(control("grayscale-value").textContent, "0%");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(announcement(), "");
  assert.ok(lesson.calls.includes("reset"));
  assert.ok(lesson.calls.includes("resetTiming"));

  click("reset");
  lesson.frame(time += 100);
  assert.equal(lesson.frames.size, 1);
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  lesson.frame(time += 100);
  assert.equal(state(), "Grayscale 0% \u00b7 Ready", "Reset leaves the transition ready");

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.at(-1), "dispose");
  for (const id of ids) assert.equal(control(id).disabled, true);
  changeSlider(50);
  assert.equal(lesson.frames.size, 0);
});

test("grayscale panel disables controls while images load and ignores late completion", async () => {
  const load = Promise.withResolvers();
  let signal;
  const lesson = await setup({
    load(value) {
      signal = value;
      return load.promise;
    },
  });
  const control = lesson.control;
  assert.equal(control("state").textContent, "Loading images\u2026");
  assert.equal(control("announcement").textContent, "");
  for (const id of ids) assert.equal(control(id).disabled, true);
  lesson.frame(50);
  assert.equal(lesson.frames.size, 0);
  assert.deepEqual(lesson.calls, []);

  load.resolve();
  await load.promise;
  await new Promise(setImmediate);
  assert.equal(control("state").textContent, "Grayscale 0% \u00b7 Ready");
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

test("a failed grayscale image download disables controls and requests a reopen", async () => {
  const load = Promise.withResolvers();
  const lesson = await setup({ load: () => load.promise });
  load.reject(new Error("Could not load the grayscale-transition images."));
  await load.promise.catch(() => {});
  await new Promise(setImmediate);
  assert.match(lesson.control("state").textContent, /reopen/i);
  assert.match(lesson.status.textContent, /grayscale-transition images/);
  assert.equal(lesson.control("announcement").textContent, "");
  assert.deepEqual(lesson.calls, ["resetTiming", "dispose"]);
  for (const id of ids) assert.equal(lesson.control(id).disabled, true);
  assert.equal(lesson.frames.size, 0);
});
