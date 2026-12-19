import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    input: {
      push(event) {
        switch (event.type) {
          case "focus": demo.focus(event.focused); break;
          case "key": demo.key(event.code, event.down, event.repeat); break;
          case "pointer-moved": demo.move_pointer(...event.position); break;
          case "primary": demo.primary(event.down, ...event.position); break;
          case "pointer-left": demo.pointer_left(); break;
          case "cancel": demo.cancel(); break;
        }
      },
      resetPointer: () => demo.reset_pointer(),
      canvasPosition: (client, { origin, cssSize }) => demo.canvas_position(
        Float64Array.from(client), Float64Array.from(origin), Float64Array.from(cssSize),
      ),
      resize: (width, height) => demo.resize(width, height),
    },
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
