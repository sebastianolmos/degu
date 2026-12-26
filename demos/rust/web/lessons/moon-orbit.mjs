import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    setRotation: (rotation) => demo.set_rotation(rotation),
    setScale: (scale) => demo.set_scale(scale),
    setPaused: (paused) => demo.set_paused(paused),
    reset: () => demo.reset(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height, elapsed) => demo.draw(width, height, elapsed),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Moon orbit",
    label: "Turquoise planet with a light marker, a faint orbit guide and a moon",
    description: "moon-orbit-instructions",
    surfaceClass: "square-surface",
    before: `<p id="moon-orbit-instructions">The planet and its marker share one local
      transform. The moon follows a separate branch around the shared center.</p>`,
    after: `<div class="controls">
      <label for="moon-orbit-rotation">Planet rotation</label>
      <input id="moon-orbit-rotation" type="range" disabled>
      <label for="moon-orbit-scale">Planet scale</label>
      <input id="moon-orbit-scale" type="range" disabled>
      <button id="moon-orbit-pause" type="button" disabled>Pause orbit</button>
      <button id="moon-orbit-reset" type="button" disabled>Reset scene</button>
    </div>
    <p id="moon-orbit-state" role="status"></p>`,
  });
  const rotation = below.querySelector("#moon-orbit-rotation");
  const scale = below.querySelector("#moon-orbit-scale");
  const pause = below.querySelector("#moon-orbit-pause");
  const reset = below.querySelector("#moon-orbit-reset");
  const feedback = below.querySelector("#moon-orbit-state");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, resetClock }) {
      let readout = demo.readout();
      let sinceReadout = 0;
      rotation.min = String(readout.rotationMin);
      rotation.max = String(readout.rotationMax);
      rotation.step = String(readout.rotationStep);
      scale.min = String(readout.scaleMin);
      scale.max = String(readout.scaleMax);
      scale.step = String(readout.scaleStep);

      function showPose() {
        const motion = readout.paused ? "Paused" : "Running";
        feedback.textContent = `Planet rotation ${readout.rotation.toFixed(0)}° · Planet scale ${readout.scale.toFixed(2)}× · Center distance ${readout.distance.toFixed(2)} · ${motion}`;
      }

      function showControls() {
        rotation.value = String(readout.rotation);
        scale.value = String(readout.scale);
        pause.textContent = readout.paused ? "Resume orbit" : "Pause orbit";
        showPose();
      }

      function apply(action) {
        update(() => {
          action();
          readout = demo.readout();
          sinceReadout = 0;
          showControls();
        });
      }

      rotation.addEventListener("input", () => apply(() => demo.setRotation(Number(rotation.value))), options);
      scale.addEventListener("input", () => apply(() => demo.setScale(Number(scale.value))), options);
      pause.addEventListener("click", () => apply(() => {
        demo.setPaused(!readout.paused);
        resetClock();
      }), options);
      reset.addEventListener("click", () => apply(() => {
        demo.reset();
        resetClock();
      }), options);
      showControls();

      return {
        controls: [rotation, scale, pause, reset],
        isAnimating: () => !readout.paused,
        tick(width, height, seconds) {
          demo.draw(width, height, seconds);
          sinceReadout += seconds;
          if (sinceReadout >= 0.1) {
            readout = demo.readout();
            showPose();
            sinceReadout = 0;
          }
        },
      };
    },
  });
}
