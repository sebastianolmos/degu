// Edit an opaque WGSL fragment stage and move its split uniform without recompiling.
import {
  createView,
  type FragmentMaterialDiagnostic,
  type FragmentMaterialResult,
  type TexturedMesh,
  type Transform2d,
} from "@degu-gfx/core";
import data from "../../../shared/fragment-lab.json";
import exampleMetadata from "../../../shared/fragment-lab-examples.json";
import starterSource from "../../../shared/shaders/fragment-lab-v1.wgsl?raw";
import concentricWaves from "../../../shared/shaders/fragment-lab-examples/concentric-waves.wgsl?raw";
import checkerDivider from "../../../shared/shaders/fragment-lab-examples/checker-divider.wgsl?raw";
import dualPlasma from "../../../shared/shaders/fragment-lab-examples/dual-plasma.wgsl?raw";
import radialMandala from "../../../shared/shaders/fragment-lab-examples/radial-mandala.wgsl?raw";
import tunnel from "../../../shared/shaders/fragment-lab-examples/tunnel.wgsl?raw";
import uvMap from "../../../shared/shaders/fragment-lab-examples/uv-map.wgsl?raw";

const exampleSources: Readonly<Record<string, string>> = {
  "concentric-waves": concentricWaves,
  "checker-divider": checkerDivider,
  "dual-plasma": dualPlasma,
  "radial-mandala": radialMandala,
  tunnel,
  "uv-map": uvMap,
};

type State = "applied" | "pending" | "rejected";

interface ControlRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

interface ReadoutDiagnostic {
  readonly code: string;
  readonly phase: string;
  readonly message: string;
  readonly location: { readonly line: number; readonly column: number } | null;
}

const mesh: TexturedMesh = {
  vertices: [
    { position: [-1, 1], uv: [0, 0] },
    { position: [-1, -1], uv: [0, 1] },
    { position: [1, -1], uv: [1, 1] },
    { position: [1, 1], uv: [1, 0] },
  ],
  indices: [0, 1, 2, 0, 2, 3],
};

function snap(value: number, range: ControlRange): number | undefined {
  if (!Number.isFinite(value) || value < range.min || value > range.max) return undefined;
  const snapped = Math.round(value / range.step) * range.step;
  if (Math.abs(snapped - value) > 1e-9) return undefined;
  const clean = Math.round(snapped * 1e9) / 1e9;
  return clean === 0 ? 0 : clean;
}

function frameTransform(width: number, height: number, factor: number): Transform2d {
  const shortest = Math.min(width, height);
  const side = Math.min(shortest, Math.max(1, Math.round(shortest * factor)));
  const left = Math.floor((width - side) / 2);
  const top = Math.floor((height - side) / 2);
  return [
    [side / width, 0],
    [0, side / height],
    [
      (2 * left + side - width) / width,
      (height - 2 * top - side) / height,
    ],
  ];
}

function diagnosticReadout(diagnostic: FragmentMaterialDiagnostic): ReadoutDiagnostic {
  return {
    code: diagnostic.code,
    phase: diagnostic.phase,
    message: diagnostic.message,
    location: diagnostic.location
      ? { line: diagnostic.location.line, column: diagnostic.location.column }
      : null,
  };
}

export async function mountFragmentLab(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let disposed = false;
  let requestRevision = 0;
  let split = data.initial.split;
  let appliedSource = starterSource;
  let state: State = "applied";
  let diagnostic: FragmentMaterialDiagnostic | undefined;

  try {
    view.setFragmentMaterialParameters({ split });
    const initial = await view.applyFragmentMaterial(mesh, starterSource);
    if (initial.status === "rejected") {
      throw new Error(`Could not install the starter shader: ${initial.diagnostic.message}`);
    }
    if (initial.status === "superseded") {
      throw new Error("Could not install the starter shader.");
    }
  } catch (error) {
    view.dispose();
    throw error;
  }

  function readout() {
    return {
      split,
      splitMin: data.split.min,
      splitMax: data.split.max,
      splitStep: data.split.step,
      state,
      starterSource,
      appliedSource,
      diagnostic: diagnostic ? diagnosticReadout(diagnostic) : null,
    };
  }

  function examples() {
    return exampleMetadata.map((example) => ({
      ...example,
      source: exampleSources[example.id],
    }));
  }

  return {
    examples,
    setSplit(value: number) {
      if (disposed) return false;
      const accepted = snap(value, data.split);
      if (accepted === undefined) return false;
      split = accepted;
      view.setFragmentMaterialParameters({ split });
      return true;
    },
    async applyFragmentSource(source: string): Promise<FragmentMaterialResult> {
      if (disposed) return { status: "superseded" };
      const request = ++requestRevision;
      state = "pending";
      diagnostic = undefined;
      let result: FragmentMaterialResult;
      try {
        result = await view.applyFragmentMaterial(mesh, source);
      } catch (error) {
        if (!disposed && request === requestRevision) state = "applied";
        throw error;
      }
      if (disposed || request !== requestRevision) return { status: "superseded" };
      if (result.status === "installed") {
        appliedSource = source;
        state = "applied";
        diagnostic = undefined;
      } else if (result.status === "rejected") {
        state = "rejected";
        diagnostic = result.diagnostic;
      } else {
        state = "applied";
        diagnostic = undefined;
      }
      return result;
    },
    readout,
    draw(width: number, height: number) {
      if (disposed) return;
      view.resize(width, height);
      const [w, h] = view.drawableSize();
      if (w === 0 || h === 0) return;
      view.setTransform2d(frameTransform(w, h, data.frameFactor));
      view.setFragmentMaterialParameters({ split });
      view.draw();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      requestRevision++;
      view.dispose();
    },
  };
}
