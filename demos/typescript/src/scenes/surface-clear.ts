// Use the same palette as Rust. The public facade delegates rendering to its private Wasm bridge.
import { createView, type ClearColor } from "@degu-gfx/core";
import palette from "../../../shared/surface-colors.json";

function colorAt(index: number): ClearColor {
  const [red, green, blue, alpha] = palette[index];
  return [red, green, blue, alpha];
}

export async function mountSurfaceClear(canvas: HTMLCanvasElement) {
  const view = await createView(canvas, colorAt(0));
  let colorIndex = 0;

  return {
    toggleColor() {
      colorIndex = 1 - colorIndex;
      view.setClearColor(colorAt(colorIndex));
    },
    draw(width: number, height: number) {
      view.resize(width, height);
      view.draw();
    },
    dispose() {
      view.dispose();
    },
  };
}
