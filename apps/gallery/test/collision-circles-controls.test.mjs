import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/collision-circles.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const ids = [
  "distance", "bounds", "circles", "bounds-overlap", "tangent", "circle-overlap", "reset",
];

function createDemo() {
  const calls = [];
  let state = { distance: 112, spriteBounds: true, collisionCircles: true };
  const contact = () => {
    const squared = state.distance * state.distance;
    const threshold = 44 * 44;
    return squared > threshold ? "separated" : squared < threshold ? "overlapping" : "tangent";
  };
  return {
    calls,
    state: () => ({ ...state }),
    setDistance(value) {
      if (!Number.isInteger(value) || value < 0 || value > 160 || value === state.distance) return false;
      state.distance = value;
      calls.push(["distance", value]);
      return true;
    },
    setSpriteBounds(visible) {
      if (visible === state.spriteBounds) return false;
      state.spriteBounds = visible;
      calls.push(["bounds", visible]);
      return true;
    },
    setCollisionCircles(visible) {
      if (visible === state.collisionCircles) return false;
      state.collisionCircles = visible;
      calls.push(["circles", visible]);
      return true;
    },
    reset() {
      state = { distance: 112, spriteBounds: true, collisionCircles: true };
      calls.push("reset");
    },
    readout() {
      return {
        ...state,
        radiusSum: 44,
        contact: contact(),
        distanceMin: 0,
        distanceMax: 160,
        distanceStep: 1,
      };
    },
    draw(width, height) {
      calls.push(["draw", width, height]);
    },
    dispose() {
      calls.push("dispose");
    },
  };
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
    control: (id) => after.querySelector(`#collision-circles-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("collision panel mirrors controls, contact readings and announcements", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const state = () => control("state").textContent;
  const announcement = () => control("announcement").textContent;
  const changeDistance = (value) => {
    control("distance").value = String(value);
    control("distance").dispatchEvent(new Event("input"));
  };
  const key = (keyName) => {
    lesson.canvas.focus();
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key: keyName });
    lesson.canvas.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  };

  assert.match(lesson.canvas.attributes.get("aria-label"), /480 by 270.*bounds.*circles/i);
  assert.equal(control("distance").min, "0");
  assert.equal(control("distance").max, "160");
  assert.equal(control("distance").step, "1");
  assert.equal(control("distance").value, "112");
  assert.equal(control("distance-value").textContent, "112");
  assert.equal(control("distance-value").attributes.get("for"), "collision-circles-distance");
  assert.equal(control("bounds").checked, true);
  assert.equal(control("circles").checked, true);
  assert.equal(control("bounds-overlap").textContent, "Bounds overlap");
  assert.equal(control("tangent").textContent, "Tangent");
  assert.equal(control("circle-overlap").textContent, "Circle overlap");
  assert.equal(control("reset").textContent, "Reset");
  assert.equal(state(), "Distance 112 \u00b7 Sum of radii 44 \u00b7 Separated");
  assert.equal(announcement(), "");
  for (const id of ids) assert.equal(control(id).disabled, false);

  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);
  assert.equal(lesson.frames.size, 0, "the static panel does not schedule continuous frames");

  changeDistance(70);
  assert.equal(control("distance").value, "70");
  assert.equal(control("distance-value").textContent, "70");
  assert.equal(state(), "Distance 70 \u00b7 Sum of radii 44 \u00b7 Separated");
  assert.equal(announcement(), "", "same contact state does not announce");
  lesson.frame(110);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);

  control("bounds-overlap").dispatchEvent(new Event("click"));
  assert.equal(control("distance").value, "70");
  lesson.frame(120);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);

  changeDistance(45);
  assert.equal(state(), "Distance 45 \u00b7 Sum of radii 44 \u00b7 Separated");
  changeDistance(44);
  assert.equal(state(), "Distance 44 \u00b7 Sum of radii 44 \u00b7 Tangent");
  assert.equal(announcement(), "Tangent.");
  changeDistance(43);
  assert.equal(state(), "Distance 43 \u00b7 Sum of radii 44 \u00b7 Overlapping");
  assert.equal(announcement(), "Overlapping.");
  control("tangent").dispatchEvent(new Event("click"));
  assert.equal(control("distance").value, "44");
  assert.equal(state(), "Distance 44 \u00b7 Sum of radii 44 \u00b7 Tangent");
  assert.equal(announcement(), "Tangent.");
  control("circle-overlap").dispatchEvent(new Event("click"));
  assert.equal(control("distance").value, "32");
  assert.equal(state(), "Distance 32 \u00b7 Sum of radii 44 \u00b7 Overlapping");
  assert.equal(announcement(), "Overlapping.");

  changeDistance(161);
  assert.equal(control("distance").value, "32", "invalid distance snaps the slider back");
  assert.equal(state(), "Distance 32 \u00b7 Sum of radii 44 \u00b7 Overlapping");
  changeDistance(-1);
  changeDistance(44.5);
  assert.equal(control("distance").value, "32");
  assert.equal(state(), "Distance 32 \u00b7 Sum of radii 44 \u00b7 Overlapping");
  assert.equal(lesson.demo.state().distance, 32);

  control("bounds").checked = false;
  control("bounds").dispatchEvent(new Event("change"));
  assert.equal(lesson.demo.state().spriteBounds, false);
  assert.equal(state(), "Distance 32 \u00b7 Sum of radii 44 \u00b7 Overlapping");
  control("circles").checked = false;
  control("circles").dispatchEvent(new Event("change"));
  assert.equal(lesson.demo.state().collisionCircles, false);
  assert.equal(state(), "Distance 32 \u00b7 Sum of radii 44 \u00b7 Overlapping");
  assert.equal(announcement(), "Overlapping.");

  key("ArrowLeft");
  assert.equal(control("distance").value, "31");
  assert.equal(state(), "Distance 31 \u00b7 Sum of radii 44 \u00b7 Overlapping");
  key("ArrowRight");
  key("ArrowRight");
  assert.equal(control("distance").value, "33");
  key("b");
  assert.equal(control("bounds").checked, true);
  key("c");
  assert.equal(control("circles").checked, true);
  key("1");
  assert.equal(control("distance").value, "70");
  key("2");
  assert.equal(control("distance").value, "44");
  assert.equal(announcement(), "Tangent.");
  key("3");
  assert.equal(control("distance").value, "32");
  assert.equal(announcement(), "Overlapping.");
  key("r");
  assert.equal(control("distance").value, "112");
  assert.equal(control("distance-value").textContent, "112");
  assert.equal(control("bounds").checked, true);
  assert.equal(control("circles").checked, true);
  assert.equal(state(), "Distance 112 \u00b7 Sum of radii 44 \u00b7 Separated");
  assert.equal(announcement(), "Separated.");
  assert.equal(lesson.calls.at(-1), "reset");

  control("reset").dispatchEvent(new Event("click"));
  assert.equal(state(), "Distance 112 \u00b7 Sum of radii 44 \u00b7 Separated");
  lesson.frame(120);
  assert.equal(lesson.frames.size, 0);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.calls.at(-1), "dispose");
  for (const id of ids) assert.equal(control(id).disabled, true);
  changeDistance(70);
  assert.equal(lesson.frames.size, 0);
});

test("collision panel waits for the fish image and ignores late completion after exit", async () => {
  const load = Promise.withResolvers();
  let signal;
  const lesson = await setup({
    load(value) {
      signal = value;
      return load.promise;
    },
  });
  const control = lesson.control;
  assert.equal(control("state").textContent, "Loading fish\u2026");
  for (const id of ids) assert.equal(control(id).disabled, true);
  lesson.frame(50);
  assert.deepEqual(lesson.calls, []);
  assert.equal(lesson.frames.size, 0);

  load.resolve();
  await load.promise;
  await new Promise(setImmediate);
  assert.equal(control("state").textContent, "Distance 112 \u00b7 Sum of radii 44 \u00b7 Separated");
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

test("a failed fish download disposes the view and leaves a retry instruction", async () => {
  const load = Promise.withResolvers();
  const lesson = await setup({ load: () => load.promise });
  load.reject(new Error("Could not load the fish image."));
  await load.promise.catch(() => {});
  await new Promise(setImmediate);
  assert.match(lesson.status.textContent, /fish image/);
  assert.match(lesson.control("state").textContent, /reopen/i);
  assert.deepEqual(lesson.calls, ["dispose"]);
  for (const id of ids) assert.equal(lesson.control(id).disabled, true);
  assert.equal(lesson.frames.size, 0);
});
