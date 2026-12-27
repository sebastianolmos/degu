import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/atlas-playback.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const sourceLabels = {
  "degu-atlas": "Degu atlas",
  "sprout-atlas": "Sprout atlas",
  "degu-separate": "Degu separate frames",
};
const cells = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]];
const initialLine = (label, side) => `${label} · Degu atlas region (0, 0, 32, 32) · Frame 1/6 · ${side === 0 ? 4 : 8} fps · Loop · Running · Completions 0`;
const initialState = `${initialLine("A", 0)}\n${initialLine("B", 1)}`;
const ids = [
  "a-source", "a-fps", "a-mode", "a-pause", "a-restart",
  "b-source", "b-fps", "b-mode", "b-pause", "b-restart", "reset",
];

function createDemo() {
  const calls = [];
  let players = [createPlayer(0), createPlayer(1)];
  function createPlayer(index) {
    return {
      source: "degu-atlas",
      fps: index === 0 ? 4 : 8,
      mode: "loop",
      paused: false,
      position: 0,
      completions: 0,
      skipNext: true,
    };
  }
  function frameIndex(player) {
    return Math.min(Math.floor(player.position), 5);
  }
  function status(player) {
    if (player.mode === "once" && player.position >= 6) return "completed";
    return player.paused ? "paused" : "running";
  }
  function resetRun(player) {
    player.position = 0;
    player.completions = 0;
    player.skipNext = true;
  }
  function advance(elapsed) {
    for (const player of players) {
      const skip = player.skipNext;
      player.skipNext = false;
      if (skip || player.paused) continue;
      const delta = elapsed * player.fps;
      if (!Number.isFinite(delta) || delta <= 0) continue;
      if (player.mode === "loop") {
        const wrapped = (player.position + delta) % 6;
        player.position = wrapped < 0 ? wrapped + 6 : wrapped;
      } else if (player.completions === 0 && player.position < 6) {
        const remaining = 6 - player.position;
        if (delta + 1e-12 >= remaining) {
          player.position = 6;
          player.completions = 1;
        } else {
          player.position += delta;
        }
      }
    }
  }
  const demo = {
    calls,
    setSource(sprite, source) {
      const player = players[sprite];
      if (!player || !(source in sourceLabels) || player.source === source) return false;
      player.source = source;
      resetRun(player);
      calls.push(["source", sprite, source]);
      return true;
    },
    setFps(sprite, fps) {
      const player = players[sprite];
      if (!player || !Number.isInteger(fps) || fps < 1 || fps > 12) return false;
      player.fps = fps;
      calls.push(["fps", sprite, fps]);
      return true;
    },
    setMode(sprite, mode) {
      const player = players[sprite];
      if (!player || (mode !== "loop" && mode !== "once") || player.mode === mode) return false;
      player.mode = mode;
      resetRun(player);
      calls.push(["mode", sprite, mode]);
      return true;
    },
    setPaused(sprite, paused) {
      const player = players[sprite];
      if (!player || player.paused === paused) return false;
      player.paused = paused;
      if (!paused) player.skipNext = true;
      calls.push(["paused", sprite, paused]);
      return true;
    },
    restart(sprite) {
      const player = players[sprite];
      if (!player) return false;
      resetRun(player);
      calls.push(["restart", sprite]);
      return true;
    },
    reset() {
      players = [createPlayer(0), createPlayer(1)];
      calls.push("reset");
    },
    resetTiming() {
      for (const player of players) player.skipNext = true;
      calls.push("resetTiming");
    },
    readout() {
      return {
        sprites: players.map((player) => {
          const index = frameIndex(player);
          const [column, row] = cells[index];
          return {
            source: player.source,
            sourceLabel: sourceLabels[player.source],
            region: player.source === "degu-separate" ? null : [column * 32, row * 32, 32, 32],
            frame: index + 1,
            frameCount: 6,
            fps: player.fps,
            mode: player.mode,
            paused: player.paused,
            status: status(player),
            completions: player.completions,
          };
        }),
        fpsMin: 1,
        fpsMax: 12,
        fpsStep: 1,
      };
    },
    draw(width, height, elapsed) {
      calls.push(["draw", width, height, elapsed]);
      advance(elapsed);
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
    control: (id) => after.querySelector(`#atlas-playback-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("the atlas panel shows both sprites, mirrors controls and announces only completions", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const change = (id, value, type = "change") => {
    control(id).value = value;
    control(id).dispatchEvent(new Event(type));
  };
  const state = () => control("state").textContent;
  const announcement = () => control("announcement").textContent;

  assert.match(lesson.canvas.attributes.get("aria-label"), /degus.*atlas/i);
  for (const key of ["a", "b"]) {
    assert.deepEqual(
      [control(`${key}-fps`).min, control(`${key}-fps`).max, control(`${key}-fps`).step],
      ["1", "12", "1"],
    );
    assert.equal(control(`${key}-source`).value, "degu-atlas");
    assert.equal(control(`${key}-mode`).value, "loop");
    assert.equal(control(`${key}-pause`).textContent, "Pause");
  }
  assert.equal(control("a-fps").value, "4");
  assert.equal(control("b-fps").value, "8");
  assert.equal(control("a-fps-value").textContent, "4 fps");
  assert.equal(control("b-fps-value").textContent, "8 fps");
  assert.equal(state(), initialState);
  assert.equal(announcement(), "");
  for (const id of ids) assert.equal(control(id).disabled, false);

  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  lesson.frame(150);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0.05]);

  change("a-source", "sprout-atlas");
  assert.equal(control("a-source").value, "sprout-atlas");
  assert.match(state(), /^A · Sprout atlas region \(0, 0, 32, 32\) · Frame 1\/6 · 4 fps · Loop · Running/);
  assert.match(state(), /\nB · Degu atlas region/);
  change("b-source", "degu-separate");
  assert.match(state(), /\nB · Degu separate frames full PNG · Frame 1\/6 · 8 fps · Loop · Running/);

  change("a-fps", "7", "input");
  assert.equal(control("a-fps").value, "7");
  assert.equal(control("a-fps-value").textContent, "7 fps");
  assert.match(state(), /Frame 1\/6 · 7 fps/);
  change("a-fps", "13", "input");
  assert.equal(control("a-fps").value, "7");
  assert.equal(control("a-fps-value").textContent, "7 fps");
  assert.deepEqual(lesson.calls.filter((call) => call[0] === "fps").at(-1), ["fps", 0, 7]);

  change("a-mode", "once");
  assert.equal(control("a-mode").value, "once");
  assert.match(state(), /Loop · Running/);
  assert.match(state(), /A .* · Once · Running · Completions 0/);

  control("a-pause").dispatchEvent(new Event("click"));
  assert.equal(control("a-pause").textContent, "Resume");
  assert.match(state(), /A .* · Once · Paused · Completions 0/);
  assert.match(state(), /\nB .* · Loop · Running/);
  control("b-pause").dispatchEvent(new Event("click"));
  assert.equal(control("b-pause").textContent, "Resume");
  assert.match(state(), /\nB .* · Loop · Paused/);
  lesson.frame(200);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  assert.equal(lesson.frames.size, 0);

  change("a-source", "degu-separate");
  assert.equal(control("a-source").value, "degu-separate");
  assert.match(state(), /^A · Degu separate frames full PNG · Frame 1\/6 · 7 fps · Once · Paused/);
  lesson.frame(300);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  assert.equal(lesson.frames.size, 0);

  control("a-pause").dispatchEvent(new Event("click"));
  control("b-pause").dispatchEvent(new Event("click"));
  assert.equal(control("a-pause").textContent, "Pause");
  assert.equal(control("b-pause").textContent, "Pause");
  lesson.frame(400);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128, 0]);
  assert.equal(lesson.frames.size, 1);

  change("a-fps", "10", "input");
  assert.match(state(), /^A .* · 10 fps · Once · Running · Completions 0/);
  change("b-mode", "once");
  control("b-pause").dispatchEvent(new Event("click"));
  assert.match(state(), /\nB .* · Once · Paused · Completions 0/);
  // A resumes from its skipped delta; B stays paused at its first frame.
  for (const time of [500, 600, 700, 800, 900, 1000]) lesson.frame(time);
  assert.match(state(), /^A .* · Frame 6\/6 · 10 fps · Once · Completed · Completions 1/);
  assert.match(state(), /\nB .* · Frame 1\/6 · 8 fps · Once · Paused · Completions 0/);
  assert.equal(announcement(), "A completed.");
  lesson.frame(1100);
  assert.match(state(), /^A .* · Frame 6\/6 .* · Completions 1/);
  assert.equal(announcement(), "A completed.");
  assert.equal(lesson.frames.size, 0);

  control("a-restart").dispatchEvent(new Event("click"));
  assert.match(state(), /^A .* · Frame 1\/6 .* · Completions 0/);
  assert.equal(announcement(), "");
  lesson.frame(1200);
  // Running A continues after the restart's skipped delta.
  for (const time of [1300, 1400, 1500, 1600, 1700, 1800]) lesson.frame(time);
  assert.match(state(), /^A .* · Frame 6\/6 .* · Completions 1/);
  assert.equal(announcement(), "A completed.");

  control("reset").dispatchEvent(new Event("click"));
  assert.equal(state(), initialState);
  assert.equal(control("a-fps").value, "4");
  assert.equal(control("b-fps").value, "8");
  assert.equal(control("a-source").value, "degu-atlas");
  assert.equal(control("b-source").value, "degu-atlas");
  assert.equal(control("a-mode").value, "loop");
  assert.equal(control("b-mode").value, "loop");
  assert.equal(control("a-pause").textContent, "Pause");
  assert.equal(announcement(), "");
  assert.ok(lesson.calls.includes("resetTiming"));
  lesson.frame(2000);
  assert.equal(lesson.frames.size, 1);

  lesson.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 128 });
  window.dispatchEvent(new Event("resize"));
  lesson.frame(2100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 256, 128, 0.1]);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.at(-1), "dispose");
  for (const id of ids) assert.equal(control(id).disabled, true);
});

test("the atlas panel keeps controls disabled while loading and ignores late completion", async () => {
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
  assert.equal(control("announcement").textContent, "Loading images…");
  for (const id of ids) assert.equal(control(id).disabled, true);
  lesson.frame(50);
  assert.deepEqual(lesson.calls, []);
  assert.equal(lesson.frames.size, 0);

  load.resolve();
  await load.promise;
  await new Promise(setImmediate);
  assert.equal(control("state").textContent, initialState);
  assert.equal(control("announcement").textContent, "");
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

test("a failed atlas image download disposes the view and leaves a retry instruction", async () => {
  const load = Promise.withResolvers();
  const lesson = await setup({ load: () => load.promise });
  load.reject(new Error("Could not load the atlas images."));
  await load.promise.catch(() => {});
  await new Promise(setImmediate);
  assert.match(lesson.control("state").textContent, /reopen/i);
  assert.equal(lesson.control("announcement").textContent, "");
  assert.match(lesson.status.textContent, /atlas images/);
  assert.deepEqual(lesson.calls, ["resetTiming", "dispose"]);
  for (const id of ids) assert.equal(lesson.control(id).disabled, true);
  assert.equal(lesson.frames.size, 0);
});
