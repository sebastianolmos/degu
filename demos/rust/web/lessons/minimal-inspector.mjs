import { mountCanvasDemo } from "../canvas-host.mjs";
import { adaptRustInput } from "../canvas-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    input: adaptRustInput(demo),
    resetObject: () => demo.reset_object(),
    draw: (_width, _height, scale) => demo.draw(scale),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { root, canvas, status } = prepareLessonPanel({
    title: "Minimal inspector",
    label: "Rectangle and XY grid with a position, tint, and wireframe inspector",
    description: "inspector-lesson",
    keyboard: true,
    before: `
      <p id="inspector-lesson">Use the inspector to move or recolor the rectangle and show its triangle edges. Drag the grid to pan the camera.</p>
      <button type="button" id="inspector-reset" disabled>Reset object</button>
    `,
  });
  const reset = root.querySelector("#inspector-reset");
  return mountCanvasDemo({
    canvas, status,
    async mount(surface) {
      const demo = await mount(surface);
      return {
        ...demo,
        draw(width, height) {
          const cssWidth = surface.getBoundingClientRect().width;
          const scale = width > 0 && cssWidth > 0 ? width / cssWidth : window.devicePixelRatio;
          demo.draw(width, height, scale);
        },
      };
    },
    connect(demo, { options, update }) {
      reset.addEventListener("click", () => update(demo.resetObject), options);
      return { controls: [reset], input: demo.input };
    },
  });
}

