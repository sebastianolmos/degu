import {
  createCircle, createRectangle, createView, type IndexedMeshData,
  type TriangleDisplay, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/planar-primitives.json";

type Shape = "triangle" | "rectangle" | "circle" | "ring";
type Geometry = { shape: Shape; segments: number; vertexColors: boolean };
const rgb = ([r, g, b]: readonly number[]): VertexColor => [r, g, b];
const solid = rgb(data.solid);
const palette = data.corners.map(rgb);
const center = rgb(data.center);
const inner = rgb(data.innerEdge);

async function indexedMesh({ shape, segments, vertexColors }: Geometry): Promise<IndexedMeshData> {
  if (shape === "rectangle") {
    const [width, height] = data.rectangle;
    return createRectangle({
      width, height, diagonal: "top-left-to-bottom-right",
      colors: vertexColors ? [palette[0], palette[1], palette[2], palette[3]] : [solid, solid, solid, solid],
    });
  }

  const ring = shape === "ring";
  const mesh = await createCircle({
    radius: data.radius, innerRadius: ring ? data.innerRadius : 0, sides: segments, color: solid,
  });
  if (!vertexColors) return mesh;
  return {
    // A disk starts with its center. A ring alternates outer and inner vertices.
    vertices: mesh.vertices.map(({ position }, index) => ({
      position,
      color: ring
        ? (index % 2 === 0 ? palette[Math.floor((index / 2) * 3 / segments)] : inner)
        : (index === 0 ? center : palette[Math.floor((index - 1) * 3 / segments)]),
    })),
    indices: mesh.indices,
  };
}

function winding({ vertices, indices }: IndexedMeshData, shape: Shape): string {
  let counterclockwise = 0;
  for (let index = 0; index < indices.length; index += 3) {
    const [a, b, c] = indices.slice(index, index + 3).map((vertex) => vertices[vertex].position);
    if ((b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0])) counterclockwise++;
  }
  const readout = `${counterclockwise}/${indices.length / 3} triangles counterclockwise`;
  if (shape === "circle") return `${readout} · Closing sector: ${indices.slice(-3).join(" → ")}`;
  if (shape === "ring") {
    return `${readout} · Closing sector: ${indices.slice(-6, -3).join(" → ")}, ${indices.slice(-3).join(" → ")}`;
  }
  return readout;
}

export async function mountPlanarPrimitives(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  const [minSegments, initialSegments, maxSegments] = data.segments;
  const [minSize, initialSize, maxSize] = data.size;
  let geometry: Geometry | undefined;
  let readout = "";
  let size = initialSize;
  let revision = 0;

  async function setPlanar(shape: Shape, segments: number, nextSize: number, vertexColors: boolean,
    display: TriangleDisplay) {
    if (shape !== "triangle" && shape !== "rectangle" && shape !== "circle" && shape !== "ring") {
      throw new RangeError("Expected triangle, rectangle, circle or ring");
    }
    if (display !== "fill" && display !== "lines" && display !== "overlay") {
      throw new RangeError("Expected fill, lines or overlay");
    }
    if (!Number.isInteger(segments) || segments < minSegments || segments > maxSegments ||
        !Number.isInteger(nextSize) || nextSize < minSize || nextSize > maxSize) {
      throw new RangeError("Segments or size out of range");
    }
    const request = ++revision;
    const next = { shape, segments, vertexColors };
    if (geometry?.shape !== shape || geometry.vertexColors !== vertexColors ||
        ((shape === "circle" || shape === "ring") && geometry.segments !== segments)) {
      if (shape === "triangle") {
        view.setTriangle({ colors: vertexColors ? [palette[0], palette[1], palette[2]] : [solid, solid, solid] });
        readout = "";
      } else {
        const mesh = await indexedMesh(next);
        if (request !== revision) return "";
        view.setIndexedMesh(mesh);
        readout = winding(mesh, shape);
      }
    }
    geometry = next;
    size = nextSize;
    view.setTriangleDisplay(display);
    return display === "fill" ? "" : readout;
  }

  try {
    await setPlanar("circle", initialSegments, initialSize, false, "fill");
    return {
      planarControls: { segments: data.segments, size: data.size },
      setPlanar,
      draw(width: number, height: number) {
        view.resize(width, height);
        const side = Math.min(width, height);
        if (side > 0) {
          const scale = size / 100;
          view.setTransform2d([[scale * (side / width), 0], [0, scale * (side / height)], [0, 0]]);
        }
        view.draw();
      },
      dispose() {
        revision++;
        view.dispose();
      },
    };
  } catch (error) {
    view.dispose();
    throw error;
  }
}
