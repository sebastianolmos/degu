import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    setFixed: (fixed) => demo.set_fixed(fixed),
    setPaused: (paused) => demo.set_paused(paused),
    setDrawRate: (rate) => demo.set_draw_rate(rate),
    resetTiming: () => demo.reset_timing(),
    tick: (width, height, seconds) => demo.tick(width, height, seconds),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Independent clocks",
    label: "An analog clock with a moving hand",
    description: "independent-clocks-lesson",
    surfaceClass: "square-surface",
    before: `
    <p id="independent-clocks-lesson">Choose Fixed and 15 FPS. The hand moves in larger jumps, but the simulation still takes about 60 steps per second. Pause it and change the draw rate.</p>
    `,
    after: `
    <div class="controls">
      <label>Simulation
        <select id="clock-step-mode" disabled>
          <option value="delta">Delta</option>
          <option value="fixed">Fixed (60 steps/s)</option>
        </select>
      </label>
      <button id="clock-pause" type="button" disabled>Pause simulation</button>
      <label>Draw rate
        <select id="clock-draw-rate" disabled>
          <option value="0">Available</option>
          <option value="30">30 FPS</option>
          <option value="15">15 FPS</option>
        </select>
      </label>
    </div>
    <p id="clock-metrics">0.0 steps/s · 0.0 FPS · — ms/draw · 0 steps last draw</p>
    `,
  });
  const mode = below.querySelector("#clock-step-mode");
  const pause = below.querySelector("#clock-pause");
  const rate = below.querySelector("#clock-draw-rate");
  const metrics = below.querySelector("#clock-metrics");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update }) {
      let paused = false;
      mode.value = "delta";
      rate.value = "0";
      mode.addEventListener("change", () => update(() => demo.setFixed(mode.value === "fixed")), options);
      rate.addEventListener("change", () => update(() => demo.setDrawRate(Number(rate.value))), options);
      pause.addEventListener("click", () => update(() => {
        paused = !paused;
        demo.setPaused(paused);
        pause.textContent = paused ? "Resume simulation" : "Pause simulation";
      }), options);
      return {
        controls: [mode, pause, rate],
        isAnimating: () => true,
        resetTiming: () => demo.resetTiming(),
        tick(width, height, seconds) {
          const feedback = demo.tick(width, height, seconds);
          if (metrics.textContent !== feedback) metrics.textContent = feedback;
        },
      };
    },
  });
}
