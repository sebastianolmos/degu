import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/two-samplers.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const defaults = {
  mode: "split",
  blendWeight: 0.5,
  filterA: "nearest",
  filterB: "linear",
  splitFraction: 0.5,
};

async function setup({ load } = {}) {
  const { canvas, after, frames, status } = lessonDom({});
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const calls = [];
  let state = { ...defaults, quadWidth: 96 };
  const demo = {
    ...(load ? { load } : {}),
    setMode(mode) {
      if (mode !== "split" && mode !== "blend") return false;
      state.mode = mode;
      calls.push(["mode", mode]);
      return true;
    },
    setSplitColumn(column) {
      if (!Number.isInteger(column) || column < 0 || column > state.quadWidth) return false;
      state.splitFraction = column / state.quadWidth;
      calls.push(["split", column]);
      return true;
    },
    setBlendWeight(weight) {
      if (!Number.isFinite(weight) || weight < 0 || weight > 1) return false;
      state.blendWeight = weight === 0 ? 0 : weight;
      calls.push(["blend", weight]);
      return true;
    },
    setFilterA(linear) {
      state.filterA = linear ? "linear" : "nearest";
      calls.push(["filterA", linear]);
    },
    setFilterB(linear) {
      state.filterB = linear ? "linear" : "nearest";
      calls.push(["filterB", linear]);
    },
    reset() {
      const { quadWidth } = state;
      state = { ...defaults, quadWidth };
      calls.push("reset");
    },
    readout() {
      return {
        mode: state.mode,
        splitColumn: Math.round(state.splitFraction * state.quadWidth),
        quadWidth: state.quadWidth,
        blendWeight: state.blendWeight,
        filterA: state.filterA,
        filterB: state.filterB,
      };
    },
    draw(width, height) {
      calls.push(["draw", width, height]);
      state.quadWidth = Math.round(0.75 * Math.min(width, height));
    },
    dispose: () => calls.push("dispose"),
  };
  await mountPanel(async () => demo);
  return {
    canvas, after, status, calls, frames,
    control: (id) => after.querySelector(`#two-samplers-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("the two-sampler panel mirrors controls, preserves mode values and updates after resize", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const change = (id, value, type = "change") => {
    control(id).value = value;
    control(id).dispatchEvent(new Event(type));
  };
  const state = () => control("state").textContent;

  assert.match(lesson.canvas.attributes.get("aria-label"), /patterns/i);
  assert.equal(control("split").max, "96");
  assert.equal(control("split").value, "48");
  assert.equal(control("split-value").textContent, "48 / 96");
  assert.equal(control("blend-controls").hidden, true);
  assert.equal(control("split-controls").hidden, false);
  assert.equal(state(), "Split · Column 48 / 96 · Filter A Nearest · Filter B Linear");
  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);

  change("split", "60", "input");
  assert.equal(state(), "Split · Column 60 / 96 · Filter A Nearest · Filter B Linear");
  lesson.frame(120);

  change("mode", "blend");
  assert.equal(control("split-controls").hidden, true);
  assert.equal(control("blend-controls").hidden, false);
  assert.equal(control("blend").value, "50.0");
  assert.equal(state(), "Blend · 50.0% · Filter A Nearest · Filter B Linear");
  lesson.frame(140);

  change("blend", "25", "input");
  assert.equal(control("blend-value").textContent, "25.0%");
  assert.equal(state(), "Blend · 25.0% · Filter A Nearest · Filter B Linear");
  lesson.frame(160);

  change("filter-a", "linear");
  change("filter-b", "nearest");
  assert.equal(control("filter-a").value, "linear");
  assert.equal(control("filter-b").value, "nearest");
  assert.equal(state(), "Blend · 25.0% · Filter A Linear · Filter B Nearest");
  lesson.frame(180);

  change("mode", "split");
  assert.equal(control("split").value, "60");
  assert.equal(state(), "Split · Column 60 / 96 · Filter A Linear · Filter B Nearest");
  lesson.frame(200);

  change("split", "97", "input");
  assert.equal(control("split").value, "60");
  assert.equal(state(), "Split · Column 60 / 96 · Filter A Linear · Filter B Nearest");
  lesson.frame(220);

  change("mode", "blend");
  change("blend", "150", "input");
  assert.equal(control("blend").value, "25.0");
  assert.equal(state(), "Blend · 25.0% · Filter A Linear · Filter B Nearest");
  lesson.frame(240);

  lesson.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 256 });
  window.dispatchEvent(new Event("resize"));
  lesson.frame(260);
  assert.equal(control("split").max, "192");
  assert.equal(control("split").value, "120");
  assert.equal(control("split-value").textContent, "120 / 192");

  lesson.control("reset").dispatchEvent(new Event("click"));
  assert.equal(control("mode").value, "split");
  assert.equal(control("split-controls").hidden, false);
  assert.equal(control("blend-controls").hidden, true);
  assert.equal(control("split").value, "96");
  assert.equal(control("split").max, "192");
  assert.equal(control("blend").value, "50.0");
  assert.equal(control("filter-a").value, "nearest");
  assert.equal(control("filter-b").value, "linear");
  assert.equal(state(), "Split · Column 96 / 192 · Filter A Nearest · Filter B Linear");
  lesson.frame(280);
  assert.equal(lesson.frames.size, 0, "a static lesson does not schedule continuous frames");

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.at(-1), "dispose");
  for (const id of ["mode", "split", "blend", "filter-a", "filter-b", "reset"]) {
    assert.equal(control(id).disabled, true);
  }
  change("filter-a", "linear");
  assert.equal(lesson.frames.size, 0);
});

test("the panel reports loading, enables controls after the pair, and ignores late completion", async () => {
  const load = Promise.withResolvers();
  let signal;
  const lesson = await setup({
    load(value) {
      signal = value;
      return load.promise;
    },
  });
  const control = lesson.control;
  const ids = ["mode", "split", "blend", "filter-a", "filter-b", "reset"];
  assert.equal(control("state").textContent, "Loading textures…");
  for (const id of ids) assert.equal(control(id).disabled, true);
  lesson.frame(50);
  assert.deepEqual(lesson.calls, []);
  assert.equal(lesson.frames.size, 0);

  load.resolve();
  await load.promise;
  await new Promise(setImmediate);
  assert.equal(control("state").textContent, "Split · Column 48 / 96 · Filter A Nearest · Filter B Linear");
  for (const id of ids) assert.equal(control(id).disabled, false);
  assert.equal(lesson.frames.size, 1);
  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(signal.aborted, true);
  assert.equal(lesson.calls.at(-1), "dispose");
  assert.equal(lesson.frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
});

test("a failed pair download disposes the view and leaves a retry instruction", async () => {
  const load = Promise.withResolvers();
  const lesson = await setup({ load: () => load.promise });
  load.reject(new Error("Could not load the two-sampler textures."));
  await load.promise.catch(() => {});
  await new Promise(setImmediate);
  assert.match(lesson.control("state").textContent, /reopen/i);
  assert.match(lesson.status.textContent, /two-sampler textures/);
  assert.deepEqual(lesson.calls, ["dispose"]);
  for (const id of ["mode", "split", "blend", "filter-a", "filter-b", "reset"]) {
    assert.equal(lesson.control(id).disabled, true);
  }
  assert.equal(lesson.frames.size, 0);
});
