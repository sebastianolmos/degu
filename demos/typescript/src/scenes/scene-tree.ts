import {
  createCircle, createSceneTree2d, createView,
  type IndexedMeshData, type SceneTree2d, type Transform2d, type TriangleVertex, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/scene-tree.json";

const tau = 2 * Math.PI;
const identity: Transform2d = [[1, 0], [0, 1], [0, 0]];
const rgb = ([r, g, b]: readonly number[]): VertexColor => [r, g, b];
const translation = ([x, y]: readonly number[]): Transform2d => [[1, 0], [0, 1], [x, y]];

function appendPolygon(vertices: TriangleVertex[], indices: number[], polygon: typeof data.body) {
  const first = vertices.length;
  const color = rgb(polygon.color);
  vertices.push(...polygon.points.map(([x, y]): TriangleVertex => ({ position: [x, y], color })));
  for (let corner = 1; corner < polygon.points.length - 1; corner++) {
    indices.push(first, first + corner, first + corner + 1);
  }
}

async function meshes(): Promise<readonly [IndexedMeshData, IndexedMeshData, IndexedMeshData]> {
  const body: { vertices: TriangleVertex[]; indices: number[] } = { vertices: [], indices: [] };
  appendPolygon(body.vertices, body.indices, data.body);
  const disc = await createCircle({ radius: data.wheel.radius, sides: data.segments, color: rgb(data.wheel.color) });
  const wheel = { vertices: [...disc.vertices], indices: [...disc.indices] };
  appendPolygon(wheel.vertices, wheel.indices, data.wheel.spoke);
  const ring = await createCircle({
    radius: data.marker.radius, innerRadius: data.marker.innerRadius,
    sides: data.segments, color: rgb(data.marker.color),
  });
  return [body, wheel, ring];
}

function createVehicle(tree: SceneTree2d, center: readonly number[]) {
  const root = tree.addNode(translation(center));
  const wheels = data.wheelCenters.map((point) => tree.addNode(translation(point), root));
  return { root, wheels, offset: 0 };
}

export async function mountSceneTree(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  const tree = await createSceneTree2d().catch((error: unknown) => {
    view.dispose();
    throw error;
  });

  function dispose() {
    tree.dispose();
    view.dispose();
  }

  try {
    const [body, tire, ring] = (await meshes()).map((mesh) => view.registerMesh(mesh));
    const vehicles = data.centers.map((center) => createVehicle(tree, center));
    const placements = vehicles.map(() => [body, tire, tire].map((mesh) => view.addPlacement(mesh, identity)));
    const marker = view.addPlacement(ring, identity);
    let vehicle = 0;
    let wheel = 0;
    let phase = 0;
    let paused = false;
    let restart = true;

    function moveVehicle(index: number, offset: number) {
      const target = vehicles[index];
      const [x, y] = data.centers[index];
      tree.setLocalTransform(target.root, translation([x + offset, y]));
      target.offset = offset;
    }

    function updateWheels() {
      const cos = Math.cos(phase);
      const sin = Math.sin(phase);
      for (const target of vehicles) {
        target.wheels.forEach((node, index) => {
          const [x, y] = data.wheelCenters[index];
          tree.setLocalTransform(node, [[cos, sin], [-sin, cos], [x, y]]);
        });
      }
    }

    function selectedOrigin() {
      return tree.worldTransform(vehicles[vehicle].wheels[wheel])[2];
    }

    return {
      select(nextVehicle: number, nextWheel: number) {
        if ((nextVehicle !== 0 && nextVehicle !== 1) || (nextWheel !== 0 && nextWheel !== 1)) {
          return false;
        }
        vehicle = nextVehicle;
        wheel = nextWheel;
        return true;
      },
      setOffset(offset: number) {
        const snapped = Math.round(offset / data.offsetStep) * data.offsetStep;
        if (!Number.isFinite(offset) || Math.abs(offset) > data.offsetLimit || Math.abs(snapped - offset) > 1e-9) {
          return false;
        }
        moveVehicle(vehicle, snapped);
        return true;
      },
      setPaused(next: boolean) {
        restart ||= paused !== next;
        paused = next;
      },
      reset() {
        vehicles.forEach((_, index) => moveVehicle(index, 0));
        vehicle = 0;
        wheel = 0;
        phase = 0;
        paused = false;
        restart = true;
        updateWheels();
      },
      readout() {
        return {
          vehicle, wheel, paused,
          offset: vehicles[vehicle].offset,
          offsetLimit: data.offsetLimit,
          offsetStep: data.offsetStep,
          local: [...data.wheelCenters[wheel]],
          world: selectedOrigin(),
          degrees: phase * 180 / Math.PI,
        };
      },
      draw(width: number, height: number, elapsed = 0) {
        view.resize(width, height);
        const [w, h] = view.drawableSize();
        if (w === 0 || h === 0) {
          restart = true;
          return;
        }
        if (!restart && !paused && Number.isFinite(elapsed) && elapsed > 0) {
          phase = (phase + Math.min(elapsed, data.maxDelta) * data.angularSpeed) % tau;
          updateWheels();
        }
        restart = false;

        const scale = Math.min(w, h) / data.halfExtent;
        const sx = scale / w;
        const sy = scale / h;
        // Apply the diagonal world-to-clip transform to all three world columns.
        const fit = ([[a, b], [c, d], [x, y]]: Transform2d): Transform2d =>
          [[a * sx, b * sy], [c * sx, d * sy], [x * sx, y * sy]];
        vehicles.forEach(({ root, wheels }, index) => {
          [root, ...wheels].forEach((node, part) => {
            view.setPlacementTransform2d(placements[index][part], fit(tree.worldTransform(node)));
          });
        });
        view.setPlacementTransform2d(marker, fit(translation(selectedOrigin())));
        view.draw();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
