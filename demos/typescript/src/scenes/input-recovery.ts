import {
  createInput, createRectangle, createView, type IndexedMeshData, type InputEvent, type InputPoint,
  type Transform2d, type TriangleVertex, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/input-recovery.json";

function gridMesh(): IndexedMeshData {
  const vertices: TriangleVertex[] = [];
  const indices: number[] = [];
  const [r, g, b] = data.gridColor;
  const color: VertexColor = [r, g, b];
  const extent = data.gridHalfExtent;
  const halfLine = data.lineWidth / 2;

  function strip(left: number, bottom: number, right: number, top: number) {
    const base = vertices.length;
    vertices.push(
      { position: [left, top], color }, { position: [left, bottom], color },
      { position: [right, bottom], color }, { position: [right, top], color },
    );
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  for (let line = 0; line < data.gridLines; line++) {
    const at = -extent + 2 * extent * line / (data.gridLines - 1);
    strip(-extent, at - halfLine, extent, at + halfLine);
    strip(at - halfLine, -extent, at + halfLine, extent);
  }
  return { vertices, indices };
}

function worldPosition([x, y]: InputPoint, [width, height]: InputPoint): InputPoint | undefined {
  const side = Math.min(width, height);
  if (side > 0) return [(2 * x - width) / side, (height - 2 * y) / side];
}

export async function mountInputRecovery(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let input;
  try {
    input = await createInput();
    view.setIndexedMesh(gridMesh());
    const [red, green, blue] = data.squareColor;
    const color: VertexColor = [red, green, blue];
    const half = data.squareHalfExtent;
    const limit = data.gridHalfExtent - half;
    const mesh = view.registerMesh(await createRectangle({
      width: 2 * half, height: 2 * half, colors: [color, color, color, color],
      diagonal: "top-left-to-bottom-right",
    }));
    const square = view.addPlacement(mesh, [[1, 0], [0, 1], [0, 0]]);
    const state = input;
    const shift = new Set<string>();
    let x = 0;
    let y = 0;
    let grip: { offsetX: number; offsetY: number; pointerY: number } | undefined;
    let status = "Waiting";

    const clamp = (value: number) => Math.min(limit, Math.max(-limit, value));

    function moveGrip([pointerX, pointerY]: InputPoint) {
      if (!grip) return;
      x = clamp(pointerX - grip.offsetX);
      if (shift.size === 0) y = clamp(pointerY - grip.offsetY);
      grip.pointerY = pointerY;
    }

    function apply(event: InputEvent, size: InputPoint) {
      switch (event.type) {
        case "focus":
          if (event.focused) return;
          // Fall through to end any incomplete gesture.
        case "cancel":
          shift.clear();
          if (grip) status = "Drag cancelled";
          grip = undefined;
          break;
        case "key": {
          if (event.code !== "ShiftLeft" && event.code !== "ShiftRight") return;
          if (event.down) shift.add(event.code);
          else if (shift.delete(event.code) && shift.size === 0 && grip) {
            grip.offsetY = grip.pointerY - y;
          }
          break;
        }
        case "primary": {
          const point = worldPosition(event.position, size);
          if (!point) return;
          if (event.down) {
            const [offsetX, offsetY] = [point[0] - x, point[1] - y];
            if (Math.abs(offsetX) <= half && Math.abs(offsetY) <= half) {
              grip = { offsetX, offsetY, pointerY: point[1] };
              status = "Dragging";
            }
          } else if (grip) {
            moveGrip(point);
            grip = undefined;
            status = "Waiting";
          }
          break;
        }
        case "pointer-moved": {
          const point = worldPosition(event.position, size);
          if (point) moveGrip(point);
          break;
        }
      }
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
      },
      draw() {
        const size = view.drawableSize();
        for (const event of state.read().changes) apply(event, size);
        const [width, height] = size;
        const side = Math.min(width, height);
        if (side > 0) {
          const sx = side / width;
          const sy = side / height;
          const fit: Transform2d = [[sx, 0], [0, sy], [0, 0]];
          view.setTransform2d(fit);
          view.setPlacementTransform2d(square, [fit[0], fit[1], [x * sx, y * sy]]);
        }
        view.draw();
        return `${status} · Shift ${shift.size > 0 ? "on" : "off"}`;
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
