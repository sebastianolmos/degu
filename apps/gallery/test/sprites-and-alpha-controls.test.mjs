import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/sprites-and-alpha.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

async function setup(load) {
  const { after, canvas, frames, status } = lessonDom({});
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const calls = [];
  await mountPanel(async () => ({
    load,
    configure: (settings) => calls.push(settings),
    draw: (...args) => calls.push(args),
    reset: () => calls.push("reset"),
    dispose: () => calls.push("dispose"),
  }));
  return {
    canvas, frames, status, calls,
    control: (id) => after.querySelector(`#sprite-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("the panel preserves a paused pose and rebaselines resume, visibility and reset", async () => {
  const lesson = await setup();
  const key = (key, repeat = false) => {
    lesson.canvas.focus();
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key, repeat });
    lesson.canvas.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  };
  lesson.frame(1000);
  assert.deepEqual(lesson.calls.at(-1), [128, 128, 0]);
  lesson.frame(1050);
  assert.deepEqual(lesson.calls.at(-1), [128, 128, 0.05]);
  key(" ");
  key(" ", true);
  key("o");
  key("f");
  key("m");
  key("n");
  assert.deepEqual(lesson.calls.at(-1), { paused: true, swapped: true, flipped: true, cutout: true, nearest: true });
  assert.match(lesson.control("state").textContent, /B → A.*left.*Cutout.*Nearest.*Paused/);
  lesson.frame(1100);
  assert.equal(lesson.frames.size, 0);
  lesson.control("pause").dispatchEvent(new Event("click"));
  lesson.frame(6000);
  assert.deepEqual(lesson.calls.at(-1), [128, 128, 0]);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(lesson.frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  lesson.frame(10_000);
  assert.deepEqual(lesson.calls.at(-1), [128, 128, 0]);
  key("r");
  assert.equal(lesson.calls.at(-1), "reset");
  lesson.frame(11_000);
  assert.match(lesson.control("state").textContent, /A → B.*right.*Blend.*Linear.*Running/);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.at(-1), "dispose");
});

test("the panel waits for both textures and ignores late completion after exit", async () => {
  const load = Promise.withResolvers();
  let signal;
  const lesson = await setup((value) => { signal = value; return load.promise; });
  assert.equal(lesson.control("pause").disabled, true);
  lesson.frame(50);
  assert.deepEqual(lesson.calls, []);
  assert.equal(lesson.frames.size, 0);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(signal.aborted, true);
  load.resolve();
  await load.promise;
  assert.deepEqual(lesson.calls, ["dispose"]);
  assert.equal(lesson.control("pause").disabled, true);
  assert.equal(lesson.frames.size, 0);
});

test("a texture failure disposes the view and leaves a retry instruction", async () => {
  const load = Promise.withResolvers();
  const lesson = await setup(() => load.promise);
  load.reject(new Error("Could not load the fish texture."));
  await new Promise(setImmediate);
  assert.match(lesson.status.textContent, /fish texture/);
  assert.match(lesson.control("state").textContent, /reopen/i);
  assert.deepEqual(lesson.calls, ["dispose"]);
  assert.equal(lesson.control("pause").disabled, true);
  assert.equal(lesson.frames.size, 0);
});
