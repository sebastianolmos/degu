// Four independently animated placements share two clock-face meshes.
import {
  createCircle, createView, type ClearColor, type IndexedMeshData,
  type Transform2d, type TriangleVertex, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/four-clocks.json";

const tau = 2 * Math.PI;
const rgb = ([r, g, b]: readonly number[]): VertexColor => [r, g, b];

export function clockMeshBuilder() {
  const vertices: TriangleVertex[] = [];
  const indices: number[] = [];

  function append(mesh: IndexedMeshData) {
    const start = vertices.length;
    vertices.push(...mesh.vertices);
    indices.push(...mesh.indices.map((index) => start + index));
  }

  function polygon(points: number[][], angle: number, color: VertexColor) {
    const start = vertices.length;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const [x, y] of points) {
      vertices.push({ position: [x * cos - y * sin, x * sin + y * cos], color });
    }
    for (let i = 1; i < points.length - 1; i++) {
      indices.push(start, start + i, start + i + 1);
    }
  }

  return { append, polygon, mesh: { vertices, indices } };
}

export async function clockFace(rim: VertexColor) {
  const builder = clockMeshBuilder();
  const { append, polygon } = builder;
  const { radius, faceRadius, sides, ticks } = data;
  const ink = rgb(data.ink);
  append(await createCircle({ radius, innerRadius: faceRadius, sides, color: rim }));
  append(await createCircle({ radius: faceRadius, sides, color: rgb(data.face) }));
  for (let tick = 0; tick < ticks.count; tick++) {
    polygon(ticks.quad, tick * tau / ticks.count, ink);
  }
  return builder;
}

async function clockMesh(rim: VertexColor): Promise<IndexedMeshData> {
  const { append, polygon, mesh } = await clockFace(rim);
  const { hour, minute } = data;
  const ink = rgb(data.ink);
  polygon(hour.outline, hour.angle, ink);
  polygon(minute.outline, minute.angle, rim);
  append(await createCircle({ radius: data.hubRadius, sides: data.hubSides, color: ink }));
  return mesh;
}

function pose(clock: (typeof data.clocks)[number], phase: number, width: number, height: number): Transform2d {
  const wave = Math.sin(phase);
  const [scaleX, scaleY] = clock.scale;
  const sx = 1 + scaleX * wave;
  const sy = 1 + scaleY * wave;
  const shear = clock.shear * wave;
  const cos = Math.cos(phase * clock.spin);
  const sin = Math.sin(phase * clock.spin);
  // Scale and shear locally, rotate, translate, then fit a square inside the drawable.
  const side = Math.min(width, height);
  const xFit = side / width;
  const yFit = side / height;
  const [x, y] = clock.center;
  return [
    [xFit * cos * sx, yFit * sin * sx],
    [xFit * (cos * shear - sin * sy), yFit * (sin * shear + cos * sy)],
    [x * xFit, y * yFit],
  ];
}

export async function mountFourClocks(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const background: ClearColor = [r, g, b, a];
  const view = await createView(canvas, background);

  try {
    const meshes = (await Promise.all(data.rims.map((rim) => clockMesh(rgb(rim)))))
      .map((mesh) => view.registerMesh(mesh));
    const clocks = data.clocks.map((clock) => ({
      clock,
      phase: clock.phase,
      paused: false,
      placement: view.addPlacement(meshes[clock.mesh], pose(clock, clock.phase, 1, 1)),
    }));

    return {
      setPaused(index: number, paused: boolean) {
        const clock = clocks[index];
        if (!clock) throw new RangeError("Expected a clock index from 0 to 3");
        clock.paused = paused;
      },
      setLines(lines: boolean) {
        view.setTriangleDisplayOverride(lines ? "lines" : null);
      },
      draw(width: number, height: number, seconds = 0) {
        view.resize(width, height);
        if (width > 0 && height > 0) {
          for (const entry of clocks) {
            if (!entry.paused && Number.isFinite(seconds) && seconds > 0) {
              entry.phase = (entry.phase + Math.min(seconds, 0.1) * entry.clock.speed) % tau;
            }
            view.setPlacementTransform2d(entry.placement, pose(entry.clock, entry.phase, width, height));
          }
        }
        view.draw();
      },
      dispose() {
        view.dispose();
      },
    };
  } catch (error) {
    view.dispose();
    throw error;
  }
}
