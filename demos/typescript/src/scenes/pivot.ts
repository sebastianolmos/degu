// Rotate about a movable pivot. Shift the quad away from that pivot first
// to turn a spin in place into an orbit.
import { createCircle, createView, type TriangleVertex, type Transform2d } from "@degu-gfx/core";
import quad from "../../../shared/indexed-quad.json";
import data from "../../../shared/pivot.json";

const vertices: TriangleVertex[] = quad.positions.map(([x, y], index) => {
  const [r, g, b] = quad.colors[index];
  return {
    position: [x * data.quadScale, y * data.quadScale],
    color: [r, g, b],
  };
});
export async function mountPivot(canvas: HTMLCanvasElement) {
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  let [x, y] = data.initialOffset;
  let angle = data.initialAngle;
  let paused = false;
  let translateFirst = false;
  let updateGuides: () => void;

  function transform(): Transform2d {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const distance = translateFirst ? data.orbitDistance : 0;
    const origin: [number, number] = [x + cos * distance, y + sin * distance];
    return [[cos, sin], [-sin, cos], origin];
  }

  try {
    const { gray, ...circle } = data.origin;
    const ring = await createCircle({ ...circle, color: [gray, gray, gray] });
    const guideIndices = [...ring.indices, ...data.markerIndices.map((index) => index + ring.vertices.length)];
    updateGuides = () => {
      const cross = data.markerPositions.map(([dx, dy]): TriangleVertex => ({
        position: [x + dx, y + dy],
        color: [1, 1, 1],
      }));
      view.setGuideMesh({ vertices: [...ring.vertices, ...cross], indices: guideIndices });
    };
    view.setIndexedMesh({ vertices, indices: quad.indices[0] });
    updateGuides();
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
      const nextX = shift(x, dx);
      const nextY = shift(y, dy);
      if (nextX !== x || nextY !== y) {
        x = nextX;
        y = nextY;
        updateGuides();
      }
    },
    setPaused(value: boolean) {
      paused = value;
    },
    setTranslateFirst(value: boolean) {
      translateFirst = value;
    },
    setLines(lines: boolean) {
      view.setTriangleDisplayOverride(lines ? "lines" : null);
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
