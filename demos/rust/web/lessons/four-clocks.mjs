import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    setPaused: (index, paused) => demo.set_clock_paused(index, paused),
    setLines: (lines) => demo.set_clock_lines(lines),
    draw: (width, height, seconds = 0) => demo.draw(width, height, seconds),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Four clocks",
    label: "Four animated analog clocks in two rows",
    description: "four-clocks-lesson",
    surfaceClass: "square-surface four-clocks-surface",
    before: `
    <p id="four-clocks-lesson">Each row shares one clock face. Freeze a clock and watch its neighbor keep moving. The controls follow reading order, starting at the top left.</p>
    `,
    after: `
    <div id="four-clocks-controls" class="controls">
      <button data-clock-pause disabled>Freeze clock 1</button>
      <button data-clock-pause disabled>Freeze clock 2</button>
      <button data-clock-pause disabled>Freeze clock 3</button>
      <button data-clock-pause disabled>Freeze clock 4</button>
      <label>Display
        <select id="clock-display" disabled>
          <option value="fill">Fill</option>
          <option value="lines">Lines</option>
        </select>
      </label>
    </div>
    `,
  });
  const pause = [...below.querySelectorAll("[data-clock-pause]")];
  const display = below.querySelector("#clock-display");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, resetClock }) {
      const pausedClocks = new Set();
      display.value = "fill";
      display.addEventListener("change", () => update(() => {
        demo.setLines(display.value === "lines");
      }), options);
      pause.forEach((button, index) => {
        button.textContent = `Freeze clock ${index + 1}`;
        button.addEventListener("click", () => update(() => {
          const frozen = !pausedClocks.has(index);
          demo.setPaused(index, frozen);
          if (frozen) pausedClocks.add(index);
          else pausedClocks.delete(index);
          button.textContent = `${frozen ? "Resume" : "Freeze"} clock ${index + 1}`;
          if (pausedClocks.size === pause.length) resetClock();
        }), options);
      });
      return {
        controls: [...pause, display],
        isAnimating: () => pausedClocks.size < pause.length,
        zeroSizeMessage: "",
      };
    },
  });
}
