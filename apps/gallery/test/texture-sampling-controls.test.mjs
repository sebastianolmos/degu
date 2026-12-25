import assert from "node:assert/strict";
import test from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/texture-sampling.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";

test("texture controls redraw on demand, retain the accepted chart and discard late loads", async () => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const { after, frames } = lessonDom({});
  const events = [];
  const loads = [];
  const mount = () => ({
    loadImage(kind, signal) {
      const load = { kind, signal, ...Promise.withResolvers() };
      loads.push(load);
      return load.promise;
    },
    setUvScale(value) { events.push(["uv", value]); },
    setSampling(address, filter) { events.push(["sampling", address, filter]); },
    setColorSpace(space) { events.push(["color", space]); },
    draw(width, height) { events.push(["draw", width, height]); },
    dispose() { events.push(["dispose"]); },
  });
  const element = (id) => after.querySelector(`#texture-${id}`);
  const change = (id, value, type = "change") => {
    const control = element(id);
    control.value = value;
    control.dispatchEvent(new Event(type));
  };
  const draw = () => {
    assert.equal(frames.size, 1);
    const [[id, frame]] = frames;
    frames.delete(id);
    frame(0);
    assert.equal(frames.size, 0);
  };
  const status = () => element("load-status").textContent;

  await mountPanel(mount);
  assert.equal(element("load-status").attributes.get("role"), "status");
  assert.equal(element("uv-value").attributes.get("for"), "texture-uv");
  assert.equal(status(), "Loading PNG…");
  assert.equal(element("uv-value").textContent, "1.0");
  assert.equal(loads.length, 0);
  draw();
  assert.deepEqual(events.at(-1), ["draw", 128, 128]);
  loads[0].resolve(true);
  await loads[0].promise;
  assert.equal(status(), "Showing PNG.");
  draw();

  change("uv", "2", "input");
  change("address", "repeat");
  change("filter", "linear");
  change("color", "linear");
  assert.equal(element("uv-value").textContent, "2.0");
  assert.deepEqual(events.slice(-4), [
    ["uv", 2], ["sampling", "repeat", "nearest"], ["sampling", "repeat", "linear"], ["color", "linear"],
  ]);
  change("image", "jpeg");
  assert.equal(status(), "Loading JPEG… Showing PNG.");
  draw();
  loads[1].reject(new Error("unavailable"));
  await loads[1].promise.catch(() => {});
  assert.equal(status(), "Could not load JPEG. Showing PNG.");
  assert.equal(element("image").value, "png");
  assert.equal(frames.size, 0);

  change("image", "jpeg");
  draw();
  element("reset").dispatchEvent(new Event("click"));
  assert.equal(loads[2].signal.aborted, true);
  assert.equal(element("uv-value").textContent, "1.0");
  assert.deepEqual(events.slice(-3), [["uv", 1], ["sampling", "clamp", "nearest"], ["color", "srgb"]]);
  draw();
  assert.deepEqual(loads.map(({ kind }) => kind), ["png", "jpeg", "jpeg", "png"]);
  loads[3].resolve(true);
  await loads[3].promise;
  draw();
  loads[2].resolve(true);
  await loads[2].promise;
  assert.equal(status(), "Showing PNG.");
  assert.equal(frames.size, 0);

  change("image", "jpeg");
  draw();
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(loads[4].signal.aborted, true);
  assert.equal(element("image").disabled, true);
  assert.deepEqual(events.at(-1), ["dispose"]);
  loads[4].resolve(true);
  await loads[4].promise;
  assert.equal(status(), "Loading JPEG… Showing PNG.");
  assert.equal(frames.size, 0);
});
