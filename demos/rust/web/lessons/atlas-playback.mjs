import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const prefix = "atlas-playback";
const sprites = [
  { key: "a", index: 0, label: "A", fps: 4 },
  { key: "b", index: 1, label: "B", fps: 8 },
];

function spriteMarkup({ key, label, fps }) {
  return `<div class="atlas-playback-sprite" role="group" aria-label="Sprite ${label}">
    <strong>Sprite ${label}</strong>
    <label for="${prefix}-${key}-source">Source</label>
    <select id="${prefix}-${key}-source" disabled>
      <option value="degu-atlas">Degu atlas</option>
      <option value="sprout-atlas">Sprout atlas</option>
      <option value="degu-separate">Degu separate frames</option>
    </select>
    <label for="${prefix}-${key}-fps">Frames per second</label>
    <input id="${prefix}-${key}-fps" type="range" min="1" max="12" step="1" value="${fps}" disabled>
    <output id="${prefix}-${key}-fps-value" for="${prefix}-${key}-fps">${fps} fps</output>
    <label for="${prefix}-${key}-mode">Mode</label>
    <select id="${prefix}-${key}-mode" disabled>
      <option value="loop">Loop</option>
      <option value="once">Once</option>
    </select>
    <button id="${prefix}-${key}-pause" type="button" disabled>Pause</button>
    <button id="${prefix}-${key}-restart" type="button" disabled>Restart</button>
  </div>`;
}

export function adaptRustDemo(demo) {
  return {
    setSource: (sprite, source) => demo.set_source(sprite, source),
    setFps: (sprite, fps) => demo.set_fps(sprite, fps),
    setMode: (sprite, mode) => demo.set_mode(sprite, mode),
    setPaused: (sprite, paused) => demo.set_paused(sprite, paused),
    restart: (sprite) => demo.restart(sprite),
    reset: () => demo.reset(),
    resetTiming: () => demo.reset_timing(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height, elapsed) => demo.draw(width, height, elapsed),
    dispose: () => demo.free(),
  };
}

function formatSprite(label, sprite) {
  const mode = sprite.mode === "once" ? "Once" : "Loop";
  const status = sprite.status === "completed" ? "Completed" :
    sprite.paused ? "Paused" : "Running";
  const source = sprite.region
    ? `${sprite.sourceLabel} region (${sprite.region.join(", ")})`
    : `${sprite.sourceLabel} full PNG`;
  return `${label} · ${source} · Frame ${sprite.frame}/${sprite.frameCount} · ${sprite.fps} fps · ${mode} · ${status} · Completions ${sprite.completions}`;
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Atlas playback",
    label: "Two pixel-art degus playing six-frame clips from atlas regions or separate PNGs",
    description: `${prefix}-instructions`,
    before: `<p id="${prefix}-instructions">Two degus play six-frame clips side by side. Choose an
      atlas region or separate PNG frames for each sprite. Compare Loop with Once, change each
      frame rate and pause one sprite while the other keeps moving. To compare sources, pause both,
      choose Degu atlas for A and Degu separate frames for B, then press Restart on each.</p>`,
    after: `<div class="controls" id="${prefix}-controls">
      ${sprites.map(spriteMarkup).join("")}
      <button id="${prefix}-reset" type="button" disabled>Reset all</button>
    </div>
    <p id="${prefix}-state">Loading images…</p>
    <p id="${prefix}-announcement" role="status" class="visually-hidden"></p>`,
  });
  const control = (id) => below.querySelector(`#${prefix}-${id}`);
  const rows = sprites.map(({ key, index }) => ({
    key, index,
    source: control(`${key}-source`),
    fps: control(`${key}-fps`),
    fpsValue: control(`${key}-fps-value`),
    mode: control(`${key}-mode`),
    pause: control(`${key}-pause`),
    restart: control(`${key}-restart`),
  }));
  const reset = control("reset");
  const feedback = control("state");
  const announcement = control("announcement");
  const controls = [...rows.flatMap((row) => [
    row.source, row.fps, row.mode, row.pause, row.restart,
  ]), reset];

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw, resetClock, fail }) {
      let ready = !demo.load;
      let readout = demo.readout();
      let previousCompletions = readout.sprites.map((sprite) => sprite.completions);

      function showState() {
        feedback.textContent = readout.sprites
          .map((sprite, index) => formatSprite(sprites[index].label, sprite))
          .join("\n");
      }

      function announceCompletions(next) {
        const completed = [];
        let resetCount = false;
        next.sprites.forEach((sprite, index) => {
          if (sprite.completions > previousCompletions[index]) completed.push(sprites[index].label);
          if (sprite.completions < previousCompletions[index]) resetCount = true;
        });
        previousCompletions = next.sprites.map((sprite) => sprite.completions);
        if (completed.length) {
          announcement.textContent = completed.length === 1
            ? `${completed[0]} completed.`
            : `${completed[0]} and ${completed[1]} completed.`;
        } else if (resetCount) {
          announcement.textContent = "";
        }
      }

      function showControls() {
        for (const row of rows) {
          const sprite = readout.sprites[row.index];
          row.source.value = sprite.source;
          row.fps.min = String(readout.fpsMin);
          row.fps.max = String(readout.fpsMax);
          row.fps.step = String(readout.fpsStep);
          row.fps.value = String(sprite.fps);
          row.fpsValue.textContent = `${sprite.fps} fps`;
          row.mode.value = sprite.mode;
          row.pause.textContent = sprite.paused ? "Resume" : "Pause";
        }
        showState();
      }

      function apply(action) {
        if (!ready) return;
        update(() => {
          action();
          readout = demo.readout();
          announceCompletions(readout);
          showControls();
        });
      }

      for (const row of rows) {
        row.source.addEventListener("change", () =>
          apply(() => demo.setSource(row.index, row.source.value)), options);
        row.fps.addEventListener("input", () =>
          apply(() => demo.setFps(row.index, Number(row.fps.value))), options);
        row.mode.addEventListener("change", () =>
          apply(() => demo.setMode(row.index, row.mode.value)), options);
        row.pause.addEventListener("click", () => {
          const paused = readout.sprites[row.index].paused;
          apply(() => demo.setPaused(row.index, !paused));
        }, options);
        row.restart.addEventListener("click", () =>
          apply(() => demo.restart(row.index)), options);
      }
      reset.addEventListener("click", () => {
        if (!ready) return;
        update(() => {
          demo.reset();
          resetClock();
          readout = demo.readout();
          announceCompletions(readout);
          showControls();
        });
      }, options);

      if (ready) {
        showControls();
      } else {
        const enabled = [];
        feedback.textContent = "Loading images…";
        announcement.textContent = "Loading images…";
        options.signal.addEventListener("abort", () => {
          for (const item of controls) item.disabled = true;
        }, { once: true });
        void demo.load(options.signal).then(() => {
          if (options.signal.aborted) return;
          ready = true;
          readout = demo.readout();
          previousCompletions = readout.sprites.map((sprite) => sprite.completions);
          enabled.push(...controls);
          for (const item of enabled) item.disabled = false;
          announcement.textContent = "";
          showControls();
          scheduleDraw();
        }).catch((error) => {
          if (options.signal.aborted) return;
          feedback.textContent = "Reopen this lesson to retry.";
          announcement.textContent = "";
          fail(error);
        });
        return panel(enabled);
      }
      return panel(controls);

      function panel(activeControls) {
        return {
          controls: activeControls,
          isAnimating: () => ready && readout.sprites.some((sprite) =>
            !sprite.paused && sprite.status !== "completed"),
          resetTiming: () => demo.resetTiming?.(),
          tick(width, height, elapsed) {
            if (!ready) return;
            demo.draw(width, height, elapsed);
            readout = demo.readout();
            announceCompletions(readout);
            showState();
          },
        };
      }
    },
  });
}
