import { mountCanvasDemo } from "../canvas-host.mjs";
import { adaptRustInput } from "../canvas-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    input: adaptRustInput(demo),
    draw: () => demo.draw(),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { root, canvas, status } = prepareLessonPanel({
    title: "Input recovery",
    label: "Draggable turquoise square on a fixed grid",
    description: "input-recovery-lesson",
    surfaceClass: "input-recovery-surface",
    keyboard: true,
    before: `
      <p id="input-recovery-lesson">Focus the canvas, then drag the square with the primary button. Hold <kbd>Shift</kbd> to move horizontally. Switch windows during a drag and release outside the canvas. Return and drag again with both axes available.</p>
      <output id="input-recovery-state" aria-live="polite"></output>
    `,
  });
  const feedback = root.querySelector("#input-recovery-state");
  return mountCanvasDemo({
    canvas, status,
    async mount(canvas) {
      const demo = await mount(canvas);
      return {
        input: demo.input,
        draw() {
          const text = demo.draw();
          if (feedback.textContent !== text) feedback.textContent = text;
        },
        dispose: () => demo.dispose(),
      };
    },
    connect: (demo) => ({ controls: [], input: demo.input }),
  });
}
