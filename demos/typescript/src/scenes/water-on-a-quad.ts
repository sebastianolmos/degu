// Two clocked UV waves shift a color lookup, optionally perturbed by a linear noise map.
import {
  createTimeStepper, createView,
  type TexturedMesh, type TimeStepper as SimulationClock, type Transform2d,
} from "@degu-gfx/core";
import data from "../../../shared/water-on-a-quad.json";
import colorUrl from "../../../shared/textures/water-on-a-quad-color.png?url&no-inline";
import noiseUrl from "../../../shared/textures/water-on-a-quad-noise.png?url&no-inline";

interface ControlRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

const mesh: TexturedMesh = {
  vertices: data.positions.map(([x, y], index) => ({
    position: [x, y],
    uv: [data.uv[index][0], data.uv[index][1]],
  })),
  indices: data.indices,
};

function snap(value: number, range: ControlRange): number | undefined {
  if (!Number.isFinite(value) || value < range.min || value > range.max) return undefined;
  const snapped = Math.round(value / range.step) * range.step;
  if (Math.abs(snapped - value) > 1e-9) return undefined;
  const clean = Math.round(snapped * 1e9) / 1e9;
  return clean === 0 ? 0 : clean;
}

function wrapPhase(value: number): number {
  let wrapped = value % 1;
  if (wrapped < 0) wrapped += 1;
  return wrapped >= 1 || wrapped === 0 ? 0 : wrapped;
}

function phaseForUniform(phase: number): number {
  const rounded = Math.fround(phase);
  return rounded >= 1 ? 0 : rounded;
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

async function fetchImage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  return bytes;
}

async function fetchPair(signal: AbortSignal): Promise<readonly [Uint8Array, Uint8Array]> {
  const linked = new AbortController();
  const abort = () => linked.abort();
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  try {
    const [color, noise] = await Promise.all([
      fetchImage(colorUrl, linked.signal),
      fetchImage(noiseUrl, linked.signal),
    ]);
    linked.signal.throwIfAborted();
    return [color, noise];
  } catch (cause) {
    linked.abort();
    throw cause;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

export async function mountWaterOnAQuad(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let clock: SimulationClock | undefined;
  try {
    const time = clock = await createTimeStepper();
    time.setMode("delta");
    let xStrength = data.initial.xStrength;
    let yStrength = data.initial.yStrength;
    let xSpeed = data.initial.xSpeed;
    let ySpeed = data.initial.ySpeed;
    let noiseEnabled = data.initial.noiseEnabled;
    let paused = false;
    let xPhase = 0;
    let yPhase = 0;
    let restart = true;
    let ready = false;

    function setPaused(next: boolean) {
      if (paused === next) return;
      paused = next;
      time.setPaused(paused);
      restart = true;
    }

    function advance(elapsed: number) {
      const restarted = restart;
      restart = false;
      const steps = time.advance(restarted ? 0 : elapsed);
      for (let index = 0; index < steps.count; index++) {
        xPhase = wrapPhase(xPhase + steps.seconds * xSpeed);
        yPhase = wrapPhase(yPhase + steps.seconds * ySpeed);
      }
    }

    return {
      async load(signal: AbortSignal) {
        if (signal.aborted) signal.throwIfAborted();
        let pair: readonly [Uint8Array, Uint8Array];
        try {
          pair = await fetchPair(signal);
        } catch (cause) {
          if (signal.aborted) throw cause;
          throw new Error("Could not load the water textures.", { cause });
        }
        if (signal.aborted) signal.throwIfAborted();
        try {
          view.setUvDistortionMesh(mesh, pair[0], pair[1]);
          ready = true;
        } catch (cause) {
          throw new Error("Could not apply the water textures.", { cause });
        }
      },
      setXStrength(value: number) {
        const accepted = snap(value, data.strength);
        if (accepted === undefined) return false;
        xStrength = accepted;
        return true;
      },
      setYStrength(value: number) {
        const accepted = snap(value, data.strength);
        if (accepted === undefined) return false;
        yStrength = accepted;
        return true;
      },
      setXSpeed(value: number) {
        const accepted = snap(value, data.speed);
        if (accepted === undefined) return false;
        xSpeed = accepted;
        return true;
      },
      setYSpeed(value: number) {
        const accepted = snap(value, data.speed);
        if (accepted === undefined) return false;
        ySpeed = accepted;
        return true;
      },
      setNoiseEnabled(enabled: boolean) {
        noiseEnabled = enabled === true;
      },
      setPaused,
      resetTiming() {
        time.reset();
        restart = true;
      },
      reset() {
        xStrength = data.initial.xStrength;
        yStrength = data.initial.yStrength;
        xSpeed = data.initial.xSpeed;
        ySpeed = data.initial.ySpeed;
        noiseEnabled = data.initial.noiseEnabled;
        paused = false;
        time.setPaused(false);
        time.reset();
        xPhase = 0;
        yPhase = 0;
        restart = true;
      },
      readout() {
        return {
          xStrength,
          yStrength,
          xSpeed,
          ySpeed,
          strengthMin: data.strength.min,
          strengthMax: data.strength.max,
          strengthStep: data.strength.step,
          speedMin: data.speed.min,
          speedMax: data.speed.max,
          speedStep: data.speed.step,
          noiseEnabled,
          paused,
        };
      },
      draw(width: number, height: number, elapsed = 0) {
        view.resize(width, height);
        const [w, h] = view.drawableSize();
        if (w === 0 || h === 0) {
          restart = true;
          return;
        }
        if (!ready) return;
        advance(elapsed);
        view.setTransform2d(frameTransform(w, h, data.frameFactor));
        view.setUvDistortionParameters({
          strength: [xStrength, yStrength],
          phase: [phaseForUniform(xPhase), phaseForUniform(yPhase)],
          noiseEnabled,
        });
        view.draw();
      },
      dispose() {
        time.dispose();
        view.dispose();
      },
    };
  } catch (error) {
    clock?.dispose();
    view.dispose();
    throw error;
  }
}
