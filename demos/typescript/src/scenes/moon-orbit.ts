import {
  createCircle, createSceneTree2d, createView,
  type IndexedMeshData, type SceneTree2d, type Transform2d, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/moon-orbit.json";

const tau = 2 * Math.PI;
const identity: Transform2d = [[1, 0], [0, 1], [0, 0]];
const rgb = ([r, g, b]: readonly number[]): VertexColor => [r, g, b];
const translation = ([x, y]: readonly number[]): Transform2d => [[1, 0], [0, 1], [x, y]];

function snap(value: number, range: typeof data.rotation) {
  if (!Number.isFinite(value) || value < range.min || value > range.max) return undefined;
  const snapped = Math.round(value / range.step) * range.step;
  if (Math.abs(snapped - value) > 1e-9) return undefined;
  const clean = Math.round(snapped * 1e9) / 1e9;
  return clean === 0 ? 0 : clean;
}

async function meshes(): Promise<readonly [IndexedMeshData, IndexedMeshData, IndexedMeshData, IndexedMeshData]> {
  const halfThickness = data.guideThickness / 2;
  const guide = await createCircle({
    radius: data.orbitRadius + halfThickness, innerRadius: data.orbitRadius - halfThickness,
    sides: data.segments, color: rgb(data.colors.guide),
  });
  const planet = await createCircle({
    radius: data.planetRadius, sides: data.segments, color: rgb(data.colors.planet),
  });
  const marker = await createCircle({
    radius: data.markerRadius, sides: data.segments, color: rgb(data.colors.marker),
  });
  const moon = await createCircle({
    radius: data.moonRadius, sides: data.segments, color: rgb(data.colors.moon),
  });
  return [guide, planet, marker, moon];
}

export async function mountMoonOrbit(canvas: HTMLCanvasElement) {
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
    const [guide, planet, marker, moon] = (await meshes()).map((mesh) => view.registerMesh(mesh));
    const centerNode = tree.addNode(identity);
    const planetNode = tree.addNode(identity, centerNode);
    const markerNode = tree.addNode(translation(data.markerOffset), planetNode);
    const orbitNode = tree.addNode(identity, centerNode);
    const moonNode = tree.addNode(translation([data.orbitRadius, 0]), orbitNode);
    const placements = [guide, planet, marker, moon].map((mesh) => view.addPlacement(mesh, identity));
    const nodes = [centerNode, planetNode, markerNode, moonNode];
    let rotation = data.rotation.initial;
    let scale = data.scale.initial;
    let phase = 0;
    let paused = false;
    let restart = true;

    function updatePlanet() {
      const radians = rotation * Math.PI / 180;
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      tree.setLocalTransform(planetNode, [[cos * scale, sin * scale], [-sin * scale, cos * scale], [0, 0]]);
    }

    function updateOrbit() {
      const cos = Math.cos(phase);
      const sin = Math.sin(phase);
      tree.setLocalTransform(orbitNode, [[cos, sin], [-sin, cos], [0, 0]]);
    }

    function distance() {
      const planet = tree.worldTransform(planetNode)[2];
      const moon = tree.worldTransform(moonNode)[2];
      return Math.hypot(moon[0] - planet[0], moon[1] - planet[1]);
    }

    updatePlanet();
    updateOrbit();

    return {
      setRotation(value: number) {
        const accepted = snap(value, data.rotation);
        if (accepted === undefined) return false;
        rotation = accepted;
        updatePlanet();
        return true;
      },
      setScale(value: number) {
        const accepted = snap(value, data.scale);
        if (accepted === undefined) return false;
        scale = accepted;
        updatePlanet();
        return true;
      },
      setPaused(next: boolean) {
        restart ||= paused !== next;
        paused = next;
      },
      reset() {
        rotation = data.rotation.initial;
        scale = data.scale.initial;
        phase = 0;
        paused = false;
        restart = true;
        updatePlanet();
        updateOrbit();
      },
      readout() {
        return {
          rotation, scale, paused,
          distance: distance(),
          rotationMin: data.rotation.min,
          rotationMax: data.rotation.max,
          rotationStep: data.rotation.step,
          scaleMin: data.scale.min,
          scaleMax: data.scale.max,
          scaleStep: data.scale.step,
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
          updateOrbit();
        }
        restart = false;

        const fitScale = Math.min(w, h) / data.halfExtent;
        const sx = fitScale / w;
        const sy = fitScale / h;
        const fit = ([[a, b], [c, d], [x, y]]: Transform2d): Transform2d =>
          [[a * sx, b * sy], [c * sx, d * sy], [x * sx, y * sy]];
        nodes.forEach((node, index) => {
          view.setPlacementTransform2d(placements[index], fit(tree.worldTransform(node)));
        });
        view.draw();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
