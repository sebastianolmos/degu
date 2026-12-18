// Move and turn a rectangle to compare its local axes with the fixed world XY grid.
import { createRectangle, createView, type Transform2d, type VertexColor } from "@degu-gfx/core";
import data from "../../../shared/local-world-axes.json";

export async function mountLocalWorldAxes(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  const { axesControls } = data;
  let [x, y] = data.initialPosition;
  let angle = data.initialAngle;
  let { local, world } = axesControls;
  let length = axesControls.length[1];
  let spacing = axesControls.spacing[1];

  try {
    const [width, height] = data.rectangle;
    const [red, green, blue] = data.fill;
    const fill: VertexColor = [red, green, blue];
    view.setIndexedMesh(await createRectangle({
      width, height, colors: [fill, fill, fill, fill], diagonal: "top-left-to-bottom-right",
    }));
  } catch (error) {
    view.dispose();
    throw error;
  }

  function moveCoordinate(position: number, direction: number) {
    const next = position + Math.sign(direction) * data.moveStep;
    return Math.max(-data.moveLimit, Math.min(data.moveLimit, next));
  }

  function accepts(value: number, [min, , max, step]: readonly number[]) {
    return value >= min && value <= max && (value - min) % step === 0;
  }

  return {
    axesControls,
    move(dx: number, dy: number) {
      x = moveCoordinate(x, dx);
      y = moveCoordinate(y, dy);
    },
    turn(direction: number) {
      angle = (angle + Math.sign(direction) * data.turnStep + 360) % 360;
    },
    setAxesSettings(nextLocal: boolean, nextWorld: boolean, nextLength: number, nextSpacing: number) {
      if (!accepts(nextLength, axesControls.length) || !accepts(nextSpacing, axesControls.spacing)) {
        throw new RangeError("Axis length or grid spacing out of range");
      }
      local = nextLocal;
      world = nextWorld;
      length = nextLength;
      spacing = nextSpacing;
    },
    draw(width: number, height: number) {
      view.resize(width, height);
      const side = Math.min(width, height);
      if (side > 0) {
        const sx = side / width;
        const sy = side / height;
        const radians = angle * Math.PI / 180;
        const cos = Math.cos(radians);
        const sin = Math.sin(radians);
        const worldToClip: Transform2d = [[sx, 0], [0, sy], [0, 0]];
        view.setInspection2d({
          localAxes: local, worldAxes: world, axisLength: length / 100,
          grid: { halfExtent: data.gridHalfExtent, spacing: spacing / 100 },
          worldToClip,
        });
        // Apply the fixed fit after the local rotation and translation.
        view.setTransform2d([[sx * cos, sy * sin], [-sx * sin, sy * cos], [sx * x, sy * y]]);
      }
      view.draw();
    },
    dispose() {
      view.dispose();
    },
  };
}
