// Both paths submit the same non-indexed data. The shared WGSL passes vertex
// colors to the fragment stage, where they vary smoothly across the triangle.
import { createView, type VertexColor } from "@degu-gfx/core";
import palette from "../../../shared/triangle-colors.json";

export async function mountRgbTriangle(canvas: HTMLCanvasElement) {
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  const alternate = [false, false, false];
  let explicit = false;

  function colorAt(index: number): VertexColor {
    const [red, green, blue] = palette[Number(alternate[index])][index];
    return [red, green, blue];
  }

  function update() {
    const top = colorAt(0);
    const left = colorAt(1);
    const right = colorAt(2);
    if (explicit) {
      view.setTriangle({ vertices: [
        { position: [0, 0.75], color: top },
        { position: [-0.75, -0.65], color: left },
        { position: [0.75, -0.65], color: right },
      ] });
    } else {
      view.setTriangle({ colors: [top, left, right] });
    }
  }

  try {
    update();
  } catch (error) {
    view.dispose();
    throw error;
  }

  return {
    toggleVertex(index: number) {
      alternate[index] = !alternate[index];
      update();
    },
    setExplicit(value: boolean) {
      explicit = value;
      update();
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
