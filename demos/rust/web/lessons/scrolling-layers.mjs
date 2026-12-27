import { mountCanvasDemo } from "../canvas-host.mjs";
import { adaptRustInput } from "../canvas-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const prefix = "scrolling-layers";

export function adaptRustDemo(demo) {
  return {
    input: {
      ...adaptRustInput(demo),
      wheel: (point, steps) => demo.wheel(...point, steps),
    },
    setSpeed: (speed) => demo.set_speed(speed),
    setDirection: (direction) => demo.set_direction(direction),
    setPaused: (paused) => demo.set_paused(paused),
    stepFrame: () => demo.step_frame(),
    setCamera: (camera) => demo.set_camera(camera),
    reset: () => demo.reset(),
    resetTiming: () => demo.reset_timing(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height, elapsed) => demo.draw(width, height, elapsed),
    dispose: () => demo.free(),
  };
}

function formatSpeed(speed) {
  return `${speed}×`;
}

function formatState(readout) {
  const direction = readout.direction === "right" ? "Right" : "Left";
  const status = readout.paused ? "Paused" : "Running";
  const camera = readout.camera === "debug" ? "Debug" : "Scene";
  const speeds = readout.layerSpeeds.join(" / ");
  const phases = readout.phases.map((phase) => Number(phase).toFixed(2)).join(" / ");
  const lines = [
    `Speed ${formatSpeed(readout.speed)} · Direction ${direction} · ${status} · Camera ${camera} · Frame ${readout.frame}/${readout.frameCount}`,
    `Speeds ${speeds} units/s · Phases ${phases}`,
  ];
  if (readout.camera === "debug") {
    lines.push(
      `Zoom ${Number(readout.zoom).toFixed(2)}× · Copies ${readout.copies.join(" / ")}`,
    );
  }
  return lines.join("\n");
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Scrolling layers",
    label: "Three recycled pixel-art landscape layers with two animated degus and fixed color indicators",
    description: `${prefix}-instructions`,
    keyboard: true,
    before: `<p id="${prefix}-instructions">A landscape scrolls left at three speeds. Use Speed to
      select 0.5×, 1× or 2×, Direction to reverse the scroll, and Pause to hold every layer, path and
      atlas frame. While paused, Step frame advances exactly 1/60 s. Camera toggles a debug view that
      shows the world outside the 480 × 270 frame with its border and the indicators anchored to that
      frame. Focus the canvas and use the mouse wheel in Debug to zoom between 0.25× and 1×. Reset
      restores the initial phase, positions, first frame, running state and Scene camera. The three
      color indicators in the upper left identify the far, middle and near layers.</p>`,
    after: `<div class="controls" id="${prefix}-controls">
      <label for="${prefix}-speed">Speed</label>
      <select id="${prefix}-speed" disabled>
        <option value="0.5">0.5×</option>
        <option value="1" selected>1×</option>
        <option value="2">2×</option>
      </select>
      <button id="${prefix}-direction" type="button" disabled>Direction: Left</button>
      <button id="${prefix}-camera" type="button" disabled>Camera: Scene</button>
      <button id="${prefix}-pause" type="button" disabled>Pause</button>
      <button id="${prefix}-step" type="button" disabled>Step frame</button>
      <button id="${prefix}-reset" type="button" disabled>Reset</button>
    </div>
    <p id="${prefix}-state">Loading images…</p>`,
  });
  const control = (id) => below.querySelector(`#${prefix}-${id}`);
  const speed = control("speed");
  const direction = control("direction");
  const cameraButton = control("camera");
  const pause = control("pause");
  const step = control("step");
  const reset = control("reset");
  const feedback = control("state");
  const controls = [speed, direction, cameraButton, pause, step, reset];
  const hostControls = [speed, direction, cameraButton, pause, reset];

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw, resetClock, fail }) {
      let ready = !demo.load;
      let readout = demo.readout();
      options.signal.addEventListener("abort", () => {
        for (const item of controls) item.disabled = true;
      }, { once: true });

      function showControls() {
        speed.value = String(readout.speed);
        direction.textContent = readout.direction === "right" ? "Direction: Right" : "Direction: Left";
        cameraButton.textContent = readout.camera === "debug" ? "Camera: Debug" : "Camera: Scene";
        pause.textContent = readout.paused ? "Resume" : "Pause";
        step.disabled = !ready || !readout.paused;
        feedback.textContent = formatState(readout);
      }

      function apply(action) {
        if (!ready) return;
        update(() => {
          action();
          readout = demo.readout();
          showControls();
        });
      }

      speed.addEventListener("change", () =>
        apply(() => demo.setSpeed(Number(speed.value))), options);
      direction.addEventListener("click", () =>
        apply(() => demo.setDirection(readout.direction === "left" ? "right" : "left")), options);
      cameraButton.addEventListener("click", () =>
        apply(() => demo.setCamera(readout.camera === "debug" ? "scene" : "debug")), options);
      pause.addEventListener("click", () =>
        apply(() => demo.setPaused(!readout.paused)), options);
      step.addEventListener("click", () =>
        apply(() => demo.stepFrame()), options);
      reset.addEventListener("click", () => {
        if (!ready) return;
        update(() => {
          demo.reset();
          resetClock();
          readout = demo.readout();
          showControls();
        });
      }, options);

      if (ready) {
        showControls();
      } else {
        const enabled = [];
        feedback.textContent = "Loading images…";
        void demo.load(options.signal).then(() => {
          if (options.signal.aborted) return;
          ready = true;
          readout = demo.readout();
          enabled.push(...hostControls);
          for (const item of enabled) item.disabled = false;
          showControls();
          scheduleDraw();
        }).catch((error) => {
          if (options.signal.aborted) return;
          feedback.textContent = "Reopen this lesson to retry.";
          fail(error);
        });
        return panel(enabled);
      }
      return panel(hostControls);

      function panel(activeControls) {
        return {
          controls: activeControls,
          input: demo.input,
          isAnimating: () => ready && !readout.paused,
          resetTiming: () => demo.resetTiming?.(),
          tick(width, height, elapsed) {
            if (!ready) return;
            demo.draw(width, height, elapsed);
            readout = demo.readout();
            feedback.textContent = formatState(readout);
          },
        };
      }
    },
  });
}
