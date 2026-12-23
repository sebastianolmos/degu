import {
  createCamera2d, createCircle, createInput, createRectangle, createView,
  type CameraFrame2d, type CameraPose2d, type IndexedMeshData, type InputEvent,
  type InputPoint, type PixelRect, type TriangleVertex, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/orthographic-view.json";

type Bounds = readonly [left: number, bottom: number, right: number, top: number];
const xy = ([x, y]: readonly number[]): InputPoint => [x, y];
const rgb = ([r, g, b]: readonly number[]): VertexColor => [r, g, b];
const initialPose: CameraPose2d = { center: [0, 0], zoom: 1 };

function rectangles(strips: Bounds[], color: VertexColor): IndexedMeshData {
  const vertices: TriangleVertex[] = [];
  const indices: number[] = [];
  for (const [left, bottom, right, top] of strips) {
    const base = vertices.length;
    vertices.push(
      { position: [left, top], color }, { position: [left, bottom], color },
      { position: [right, bottom], color }, { position: [right, top], color },
    );
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { vertices, indices };
}

function gridMesh(width: number): IndexedMeshData {
  const { extent, spacing, color } = data.grid;
  const half = width / 2;
  const strips: Bounds[] = [];
  for (let at = -extent; at <= extent; at += spacing) {
    strips.push(
      [-extent, at - half, extent, at + half],
      [at - half, -extent, at + half, extent],
    );
  }
  return rectangles(strips, rgb(color));
}

function border({ origin: [x, y], size: [rw, rh] }: PixelRect, [w, h]: InputPoint): IndexedMeshData {
  const left = 2 * x / w - 1;
  const right = 2 * (x + rw) / w - 1;
  const bottom = 1 - 2 * (y + rh) / h;
  const top = 1 - 2 * y / h;
  const dx = 2 / w;
  const dy = 2 / h;
  return rectangles([
    [left, bottom, left + dx, top],
    [right - dx, bottom, right, top],
    [left, bottom, right, bottom + dy],
    [left, top - dy, right, top],
  ], rgb(data.borderColor));
}

function contains({ origin: [x, y], size: [w, h] }: PixelRect, [px, py]: InputPoint): boolean {
  return x <= px && px < x + w && y <= py && py < y + h;
}

export async function mountOrthographicView(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let input;
  try {
    const camera = await createCamera2d(xy(data.logicalSize));
    input = await createInput();
    const state = input;
    const meshes = await Promise.all([
      ...data.disks.map((disk) => createCircle({
        radius: data.diskRadius, sides: data.diskSides, color: rgb(disk.color),
      })),
      createRectangle({
        width: data.square.size, height: data.square.size,
        colors: [rgb(data.square.color), rgb(data.square.color), rgb(data.square.color), rgb(data.square.color)],
        diagonal: "top-left-to-bottom-right",
      }),
    ]);
    const shapes = [...data.disks, data.square].map((shape, index) => ({
      center: xy(shape.center),
      placement: view.addPlacement(view.registerMesh(meshes[index]), [[1, 0], [0, 1], [0, 0]]),
    }));
    let pose = initialPose;
    let grip: InputPoint | undefined;
    let lastSize: InputPoint | undefined;
    let drawnGridWidth: number | undefined;

    function reset() {
      pose = initialPose;
      grip = undefined;
    }

    function withFrame<Result>(size: InputPoint, apply: (frame: CameraFrame2d | undefined) => Result): Result {
      const frame = camera.frame(size, pose);
      try {
        return apply(frame);
      } finally {
        frame?.dispose();
      }
    }

    function pan(position: InputPoint, size: InputPoint, picked: InputPoint) {
      withFrame(size, (frame) => {
        if (!frame || !contains(frame.clipRect, position)) return;
        const [x, y] = frame.pixelToWorld(position);
        const [cx, cy] = pose.center;
        pose = { center: [cx + (picked[0] - x), cy + (picked[1] - y)], zoom: pose.zoom };
      });
    }

    function apply(event: InputEvent, size: InputPoint) {
      switch (event.type) {
        case "focus":
          if (event.focused) break;
          // Losing focus and pointer capture both end the current gesture.
        case "cancel":
        case "pointer-left":
          grip = undefined;
          break;
        case "key":
          if (event.down && event.code === "KeyR") reset();
          break;
        case "primary":
          if (event.down) {
            grip = withFrame(size, (frame) => frame && contains(frame.clipRect, event.position)
              ? frame.pixelToWorld(event.position) : undefined);
          } else {
            if (grip) pan(event.position, size, grip);
            grip = undefined;
          }
          break;
        case "pointer-moved":
          if (grip) pan(event.position, size, grip);
          break;
      }
    }

    function drainInput(size: InputPoint): boolean {
      const { changes, focused } = state.read();
      for (const event of changes) apply(event, size);
      return focused;
    }

    return {
      input: {
        push: state.push,
        resetPointer: state.resetPointer,
        canvasPosition: state.canvasPosition,
        resize(width: number, height: number) {
          view.resize(width, height);
          return view.drawableSize();
        },
        wheel(position: InputPoint, steps: number): boolean {
          const size = view.drawableSize();
          if (!Number.isFinite(steps) || steps === 0 || !drainInput(size)) return false;
          return withFrame(size, (frame) => {
            if (!frame || !contains(frame.clipRect, position)) return false;
            const { min, max, perStep } = data.zoom;
            const zoom = Math.min(max, Math.max(min, pose.zoom * perStep ** steps));
            if (zoom !== pose.zoom) {
              pose = frame.zoomAt(position, zoom);
              if (grip) grip = frame.pixelToWorld(position);
            }
            return true;
          });
        },
      },
      resetView() {
        drainInput(view.drawableSize());
        reset();
      },
      draw() {
        const size = view.drawableSize();
        drainInput(size);
        withFrame(size, (frame) => {
          if (lastSize?.[0] !== size[0] || lastSize[1] !== size[1]) {
            view.setSceneClip(frame?.clipRect ?? { origin: size, size: [1, 1] });
            view.setGuideMesh(frame ? border(frame.clipRect, size) : null);
            lastSize = size;
          }
          if (frame) {
            const [axisX, axisY, [tx, ty]] = frame.worldToClip;
            const pixelsPerUnit = Math.min(axisX[0] * size[0], axisY[1] * size[1]) / 2;
            // Keep gridline centers in world space and their strokes at least one pixel wide.
            const width = Math.max(data.grid.lineWidth, data.grid.minPixelWidth / pixelsPerUnit);
            if (width !== drawnGridWidth) {
              view.setIndexedMesh(gridMesh(width));
              drawnGridWidth = width;
            }
            view.setTransform2d(frame.worldToClip);
            for (const { placement, center: [x, y] } of shapes) {
              view.setPlacementTransform2d(placement, [
                axisX, axisY, [tx + axisX[0] * x, ty + axisY[1] * y],
              ]);
            }
          }
        });
        view.draw();
      },
      dispose() {
        state.dispose();
        view.dispose();
      },
    };
  } catch (error) {
    input?.dispose();
    view.dispose();
    throw error;
  }
}
