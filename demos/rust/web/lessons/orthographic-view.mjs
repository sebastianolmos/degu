import { mountCanvasDemo } from "../canvas-host.mjs";
import { adaptRustInput } from "../canvas-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    input: {
      ...adaptRustInput(demo),
      wheel: (point, steps) => demo.wheel(...point, steps),
    },
    resetView: () => demo.reset_view(),
    draw: () => demo.draw(),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { root, canvas, status } = prepareLessonPanel({
    title: "Orthographic view",
    label: "Two disks and a square on a grid inside a portrait frame",
    description: "orthographic-view-lesson",
    surfaceClass: "orthographic-view-surface",
    keyboard: true,
    before: `
      <p id="orthographic-view-lesson">Drag inside the frame to pan. Focus the canvas and scroll over a figure to zoom around the pointer. Press <kbd>R</kbd> to reset. Resize the canvas to compare the margins and check that the disks stay round.</p>
      <button type="button" id="orthographic-reset" disabled>Reset view</button>
    `,
  });
  const reset = root.querySelector("#orthographic-reset");
  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update }) {
      reset.addEventListener("click", () => update(demo.resetView), options);
      return { controls: [reset], input: demo.input };
    },
  });
}
