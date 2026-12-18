// The final column of an affine transform is the image of the local origin.
// The cross moves with that column, so the two orders can be compared in pause.
import { createView, type TriangleVertex, type Transform2d } from "@degu-gfx/core";
import quad from "../../../shared/indexed-quad.json";
import data from "../../../shared/pivot.json";

const vertices: TriangleVertex[] = quad.positions.map(([x, y], index) => {
  const [r, g, b] = quad.colors[index];
  return {
    position: [x * data.quadScale + data.quadOffset, y * data.quadScale],
    color: [r, g, b],
  };
});
const markerStart = vertices.length;
vertices.push(...data.markerPositions.map(([x, y]): TriangleVertex => ({
  position: [x, y],
  color: [1, 1, 1],
})));
const indices = [...quad.indices[0], ...data.markerIndices.map((index) => index + markerStart)];

export async function mountPivot(canvas: HTMLCanvasElement) {
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  let [x, y] = data.initialOffset;
  let angle = data.initialAngle;
  let paused = false;
  let translateFirst = false;

  function transform(): Transform2d {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const origin: [number, number] = translateFirst ? [cos * x - sin * y, sin * x + cos * y] : [x, y];
    return [[cos, sin], [-sin, cos], origin];
  }

  try {
    view.setIndexedMesh({ vertices, indices });
    view.setTransform2d(transform());
  } catch (error) {
    view.dispose();
    throw error;
  }

  function shift(position: number, direction: number) {
    return Math.max(-data.moveLimit, Math.min(data.moveLimit, position + Math.sign(direction) * data.moveStep));
  }

  return {
    move(dx: number, dy: number) {
      x = shift(x, dx);
      y = shift(y, dy);
    },
    setPaused(value: boolean) {
      paused = value;
    },
    setTranslateFirst(value: boolean) {
      translateFirst = value;
    },
    draw(width: number, height: number, seconds = 0) {
      if (!paused && width && height && Number.isFinite(seconds) && seconds > 0) {
        angle = (angle + Math.min(seconds, 0.1) * data.radiansPerSecond) % (2 * Math.PI);
      }
      view.setTransform2d(transform());
      view.resize(width, height);
      view.draw();
    },
    dispose() {
      view.dispose();
    },
  };
}
