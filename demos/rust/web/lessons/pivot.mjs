import { mountCanvasDemo } from "../canvas-host.mjs";
import { bindMovement } from "../lesson-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    move: (x, y) => demo.move_pivot(x, y),
    setPaused: (paused) => demo.set_pivot_paused(paused),
    setTranslateFirst: (first) => demo.set_pivot_translate_first(first),
    setLines: (lines) => demo.set_pivot_lines(lines),
    draw: (width, height, seconds = 0) => demo.draw(width, height, seconds),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { root, canvas, status } = prepareLessonPanel({
    title: "Pivot",
    label: "Rotating quad and its marked local origin",
    description: "pivot-lesson",
    surfaceClass: "square-surface",
    keyboard: true,
    before: `
    <p id="pivot-lesson">The ring marks the fixed origin and the cross marks the movable pivot. Focus the canvas to use the arrow keys. Pause and change the order to compare spinning in place and orbiting.</p>
    <div class="controls" id="pivot-controls">
      <button data-pivot-move value="left" aria-label="Move left" disabled>←</button>
      <button data-pivot-move value="up" aria-label="Move up" disabled>↑</button>
      <button data-pivot-move value="down" aria-label="Move down" disabled>↓</button>
      <button data-pivot-move value="right" aria-label="Move right" disabled>→</button>
      <button id="pivot-pause" disabled>Pause rotation</button>
      <label>Operation order
        <select id="pivot-order" disabled>
          <option value="rotate-first">Rotate → Shift</option>
          <option value="translate-first">Shift → Rotate</option>
        </select>
      </label>
      <label>Display
        <select id="pivot-display" disabled>
          <option value="fill">Fill</option>
          <option value="lines">Lines</option>
        </select>
      </label>
    </div>
    `,
  });
  const move = [...root.querySelectorAll("[data-pivot-move]")];
  const pause = root.querySelector("#pivot-pause");
  const order = root.querySelector("#pivot-order");
  const display = root.querySelector("#pivot-display");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, resetClock }) {
      let paused = false;
      order.value = "rotate-first";
      display.value = "fill";
      pause.textContent = "Pause rotation";
      bindMovement(canvas, move, (x, y) => demo.move(x, y), { options, update });
      pause.addEventListener("click", () => update(() => {
        paused = !paused;
        demo.setPaused(paused);
        pause.textContent = paused ? "Resume rotation" : "Pause rotation";
        resetClock();
      }), options);
      order.addEventListener("change", () => update(() => {
        demo.setTranslateFirst(order.value === "translate-first");
      }), options);
      display.addEventListener("change", () => update(() => {
        demo.setLines(display.value === "lines");
      }), options);
      return { controls: [...move, pause, order, display], isAnimating: () => !paused };
    },
  });
}
