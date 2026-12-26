import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const prefix = "water-on-a-quad";

export function adaptRustDemo(demo) {
  return {
    setXStrength: (value) => demo.set_x_strength(value),
    setYStrength: (value) => demo.set_y_strength(value),
    setXSpeed: (value) => demo.set_x_speed(value),
    setYSpeed: (value) => demo.set_y_speed(value),
    setNoiseEnabled: (enabled) => demo.set_noise_enabled(enabled),
    setPaused: (paused) => demo.set_paused(paused),
    reset: () => demo.reset(),
    resetTiming: () => demo.reset_timing(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height, elapsed) => demo.draw(width, height, elapsed),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Water on a quad",
    label: "A centered opaque square with animated blue-green veins",
    description: `${prefix}-instructions`,
    surfaceClass: "square-surface",
    before: `<p id="${prefix}-instructions">The fragment shader uses interpolated UVs to look up color.
      Each axis shifts the lookup with its own strength and phase. Pause to compare regular waves with
      noise-perturbed waves at the same phases, then isolate an axis by lowering the other strength to zero.</p>`,
    after: `<div class="controls" id="${prefix}-controls">
      <label for="${prefix}-x-strength">X strength</label>
      <input id="${prefix}-x-strength" type="range" min="0" max="12" step="1" value="4" disabled>
      <output id="${prefix}-x-strength-value" for="${prefix}-x-strength">4%</output>
      <label for="${prefix}-y-strength">Y strength</label>
      <input id="${prefix}-y-strength" type="range" min="0" max="12" step="1" value="3" disabled>
      <output id="${prefix}-y-strength-value" for="${prefix}-y-strength">3%</output>
      <label for="${prefix}-x-speed">X speed</label>
      <input id="${prefix}-x-speed" type="range" min="0" max="2" step="0.05" value="0.30" disabled>
      <output id="${prefix}-x-speed-value" for="${prefix}-x-speed">0.30 cycles/s</output>
      <label for="${prefix}-y-speed">Y speed</label>
      <input id="${prefix}-y-speed" type="range" min="0" max="2" step="0.05" value="0.20" disabled>
      <output id="${prefix}-y-speed-value" for="${prefix}-y-speed">0.20 cycles/s</output>
      <label for="${prefix}-noise">Noise</label>
      <input id="${prefix}-noise" type="checkbox" checked disabled>
      <button id="${prefix}-pause" type="button" disabled>Pause</button>
      <button id="${prefix}-reset" type="button" disabled>Reset</button>
    </div>
    <p id="${prefix}-state" role="status">Loading textures…</p>`,
  });
  const control = (name) => below.querySelector(`#${prefix}-${name}`);
  const xStrength = control("x-strength");
  const yStrength = control("y-strength");
  const xSpeed = control("x-speed");
  const ySpeed = control("y-speed");
  const xStrengthValue = control("x-strength-value");
  const yStrengthValue = control("y-strength-value");
  const xSpeedValue = control("x-speed-value");
  const ySpeedValue = control("y-speed-value");
  const noise = control("noise");
  const pause = control("pause");
  const reset = control("reset");
  const feedback = control("state");
  const controls = [xStrength, yStrength, xSpeed, ySpeed, noise, pause, reset];

  const strengthPercent = (value) => Math.round(value * 100);
  const speedText = (value) => value.toFixed(2);

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw, resetClock, fail }) {
      let ready = !demo.load;
      let readout = demo.readout();
      noise.checked = readout.noiseEnabled;

      function showControls() {
        const strengthMin = strengthPercent(readout.strengthMin);
        const strengthMax = strengthPercent(readout.strengthMax);
        const strengthStep = Math.max(1, strengthPercent(readout.strengthStep));
        xStrength.min = yStrength.min = String(strengthMin);
        xStrength.max = yStrength.max = String(strengthMax);
        xStrength.step = yStrength.step = String(strengthStep);
        xStrength.value = String(strengthPercent(readout.xStrength));
        yStrength.value = String(strengthPercent(readout.yStrength));
        xStrengthValue.textContent = `${strengthPercent(readout.xStrength)}%`;
        yStrengthValue.textContent = `${strengthPercent(readout.yStrength)}%`;

        xSpeed.min = ySpeed.min = String(readout.speedMin);
        xSpeed.max = ySpeed.max = String(readout.speedMax);
        xSpeed.step = ySpeed.step = String(readout.speedStep);
        xSpeed.value = speedText(readout.xSpeed);
        ySpeed.value = speedText(readout.ySpeed);
        xSpeedValue.textContent = `${speedText(readout.xSpeed)} cycles/s`;
        ySpeedValue.textContent = `${speedText(readout.ySpeed)} cycles/s`;

        noise.checked = readout.noiseEnabled;
        pause.textContent = readout.paused ? "Resume" : "Pause";
        const noiseLabel = readout.noiseEnabled ? "Noise on" : "Noise off";
        const motion = readout.paused ? "Paused" : "Running";
        feedback.textContent = `X strength ${strengthPercent(readout.xStrength)}% · X speed ${speedText(readout.xSpeed)} cycles/s · Y strength ${strengthPercent(readout.yStrength)}% · Y speed ${speedText(readout.ySpeed)} cycles/s · ${noiseLabel} · ${motion}`;
      }

      function apply(action) {
        if (!ready) return;
        update(() => {
          action();
          readout = demo.readout();
          showControls();
        });
      }

      xStrength.addEventListener("input", () =>
        apply(() => demo.setXStrength(Number(xStrength.value) / 100)), options);
      yStrength.addEventListener("input", () =>
        apply(() => demo.setYStrength(Number(yStrength.value) / 100)), options);
      xSpeed.addEventListener("input", () =>
        apply(() => demo.setXSpeed(Number(xSpeed.value))), options);
      ySpeed.addEventListener("input", () =>
        apply(() => demo.setYSpeed(Number(ySpeed.value))), options);
      noise.addEventListener("change", () =>
        apply(() => demo.setNoiseEnabled(noise.checked)), options);
      pause.addEventListener("click", () => apply(() => {
        demo.setPaused(!readout.paused);
        resetClock();
      }), options);
      reset.addEventListener("click", () => apply(() => {
        demo.reset();
        resetClock();
      }), options);

      if (ready) {
        showControls();
      } else {
        const enabled = [];
        feedback.textContent = "Loading textures…";
        options.signal.addEventListener("abort", () => {
          for (const item of controls) item.disabled = true;
        }, { once: true });
        void demo.load(options.signal).then(() => {
          if (options.signal.aborted) return;
          ready = true;
          readout = demo.readout();
          enabled.push(...controls);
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
      return panel(controls);

      function panel(activeControls) {
        return {
          controls: activeControls,
          isAnimating: () => ready && !readout.paused,
          resetTiming: () => demo.resetTiming?.(),
          tick(width, height, seconds) {
            if (!ready) return;
            demo.draw(width, height, seconds);
          },
        };
      }
    },
  });
}
