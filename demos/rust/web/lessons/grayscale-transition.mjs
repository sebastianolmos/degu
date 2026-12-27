import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const prefix = "grayscale-transition";
const stateLabels = { ready: "Ready", running: "Running", paused: "Paused", complete: "Complete" };

export function adaptRustDemo(demo) {
  return {
    playTransition: () => demo.play_transition(),
    setPaused: (paused) => demo.set_paused(paused),
    setGrayscale: (value) => demo.set_grayscale(value),
    reset: () => demo.reset(),
    resetTiming: () => demo.reset_timing(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height, elapsed) => demo.draw(width, height, elapsed),
    dispose: () => demo.free(),
  };
}

function formatState(readout) {
  const state = stateLabels[readout.state] ?? readout.state;
  return `Grayscale ${readout.grayscale}% \u00b7 ${state}`;
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Grayscale transition",
    label: "A scrolling 480 by 270 landscape, animated degu and fixed HUD that desaturate while a color banner enters and oscillates",
    description: `${prefix}-instructions`,
    keyboard: true,
    before: `<p id="${prefix}-instructions">The landscape, degu and HUD share one grayscale factor in the first
      sprite group while the cyan and magenta banner uses a second group at zero. Play transition resets the one-second
      grayscale ramp and banner entry without resetting the moving landscape or atlas. Pause freezes everything.
      Grayscale pauses the scene, sets the transition point and matching banner pose from 0 to 100 percent, and
      resumes from that point. Focus the canvas for shortcuts: G plays, Space pauses, Left and Right adjust by 1
      percent, Home and End select the extremes and R resets.</p>`,
    after: `<div class="controls" id="${prefix}-controls">
      <button id="${prefix}-play" type="button" disabled>Play transition</button>
      <button id="${prefix}-pause" type="button" disabled>Pause</button>
      <label for="${prefix}-grayscale">Grayscale</label>
      <input id="${prefix}-grayscale" type="range" min="0" max="100" step="1" value="0" disabled>
      <output id="${prefix}-grayscale-value" for="${prefix}-grayscale">0%</output>
      <button id="${prefix}-reset" type="button" disabled>Reset</button>
    </div>
    <p id="${prefix}-state">Loading images\u2026</p>
    <p id="${prefix}-announcement" role="status" class="visually-hidden"></p>`,
  });
  const control = (id) => below.querySelector(`#${prefix}-${id}`);
  const play = control("play");
  const pause = control("pause");
  const slider = control("grayscale");
  const grayscaleValue = control("grayscale-value");
  const reset = control("reset");
  const feedback = control("state");
  const announcement = control("announcement");
  play.textContent = "Play transition";
  pause.textContent = "Pause";
  reset.textContent = "Reset";
  const controls = [play, pause, slider, reset];

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw, resetClock, fail }) {
      let ready = !demo.load;
      let readout = demo.readout();
      let previousCompletions = readout.completions;

      function showControls() {
        slider.min = String(readout.grayscaleMin);
        slider.max = String(readout.grayscaleMax);
        slider.step = String(readout.grayscaleStep);
        slider.value = String(readout.grayscale);
        grayscaleValue.textContent = `${readout.grayscale}%`;
        pause.textContent = readout.paused ? "Resume" : "Pause";
        feedback.textContent = formatState(readout);
      }

      function syncCompletions() {
        if (readout.completions > previousCompletions) {
          previousCompletions = readout.completions;
          announcement.textContent = "Transition complete.";
        } else if (readout.completions < previousCompletions) {
          previousCompletions = readout.completions;
          announcement.textContent = "";
        }
      }

      function apply(action, { clearAnnouncement = false } = {}) {
        if (!ready) return;
        update(() => {
          if (clearAnnouncement) announcement.textContent = "";
          action();
          readout = demo.readout();
          syncCompletions();
          showControls();
        });
      }

      function resetScene() {
        if (!ready) return;
        update(() => {
          announcement.textContent = "";
          demo.reset();
          resetClock();
          readout = demo.readout();
          previousCompletions = readout.completions;
          showControls();
        });
      }

      play.addEventListener("click", () =>
        apply(() => demo.playTransition(), { clearAnnouncement: true }), options);
      pause.addEventListener("click", () =>
        apply(() => demo.setPaused(!readout.paused)), options);
      slider.addEventListener("input", () =>
        apply(() => demo.setGrayscale(Number(slider.value)), { clearAnnouncement: true }), options);
      reset.addEventListener("click", resetScene, options);

      canvas.addEventListener("keydown", (event) => {
        if (!ready || event.altKey || event.ctrlKey || event.metaKey) return;
        let action;
        let repeatable = false;
        let clearAnnouncement = true;
        switch (event.key) {
          case "g":
          case "G":
            action = () => demo.playTransition();
            break;
          case " ":
            action = () => demo.setPaused(!readout.paused);
            clearAnnouncement = false;
            break;
          case "ArrowLeft":
            action = () => demo.setGrayscale(readout.grayscale - readout.grayscaleStep);
            repeatable = true;
            break;
          case "ArrowRight":
            action = () => demo.setGrayscale(readout.grayscale + readout.grayscaleStep);
            repeatable = true;
            break;
          case "Home":
            action = () => demo.setGrayscale(readout.grayscaleMin);
            break;
          case "End":
            action = () => demo.setGrayscale(readout.grayscaleMax);
            break;
          case "r":
          case "R":
            event.preventDefault();
            if (!event.repeat) resetScene();
            return;
          default:
            return;
        }
        event.preventDefault();
        if (event.repeat && !repeatable) return;
        apply(action, { clearAnnouncement });
      }, options);

      if (ready) {
        showControls();
      } else {
        const enabled = [];
        feedback.textContent = "Loading images\u2026";
        announcement.textContent = "";
        options.signal.addEventListener("abort", () => {
          for (const item of controls) item.disabled = true;
        }, { once: true });
        void demo.load(options.signal).then(() => {
          if (options.signal.aborted) return;
          ready = true;
          readout = demo.readout();
          previousCompletions = readout.completions;
          enabled.push(...controls);
          for (const item of enabled) item.disabled = false;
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
          isAnimating: () => ready && !readout.paused,
          resetTiming: () => demo.resetTiming?.(),
          tick(width, height, elapsed) {
            if (!ready) return;
            demo.draw(width, height, elapsed);
            readout = demo.readout();
            syncCompletions();
            showControls();
          },
        };
      }
    },
  });
}
