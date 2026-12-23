import { createTimeStepper, createView, type TimeStepper as SimulationClock } from "@degu-gfx/core";
import data from "../../../shared/four-clocks.json";
import { clockFace, clockMeshBuilder } from "./four-clocks";

const tau = 2 * Math.PI;
const identity = [[1, 0], [0, 1], [0, 0]] as const;
const emptyMetrics = () => ({
  seconds: 0, steps: 0, draws: 0, pendingSteps: 0, stepsLastDraw: 0, stepsPerSecond: 0, fps: 0,
});

export async function mountIndependentClocks(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let clock: SimulationClock | undefined;
  try {
    const time = clock = await createTimeStepper();
    const [red, green, blue] = data.rims[0];
    const rim = [red, green, blue] as const;
    const face = view.addPlacement(view.registerMesh((await clockFace(rim)).mesh), identity);
    const handMesh = clockMeshBuilder();
    handMesh.polygon(data.minute.outline, 0, rim);
    const hand = view.addPlacement(view.registerMesh(handMesh.mesh), identity);
    let fixed = false;
    let paused = false;
    let restartUpdate = false;
    let rate = 0;
    let untilDraw = 0;
    let phase = 0;
    let metrics = emptyMetrics();

    function resetTiming() {
      time.reset();
      restartUpdate = true;
      untilDraw = 0;
      metrics = emptyMetrics();
    }

    function drawClock(width: number, height: number) {
      const side = 2.5 * Math.min(width, height);
      const x = side / width;
      const y = side / height;
      const cos = Math.cos(phase);
      const sin = Math.sin(phase);
      view.setPlacementTransform2d(face, [[x, 0], [0, y], [0, 0]]);
      view.setPlacementTransform2d(hand, [[cos * x, sin * y], [-sin * x, cos * y], [0, 0]]);
      view.draw();
    }

    function drawIsDue(elapsed: number) {
      if (rate === 0) return true;
      if (untilDraw !== 0) untilDraw -= elapsed;
      if (untilDraw > 1e-9) return false;
      const period = 1 / rate;
      untilDraw = period - Math.max(-untilDraw, 0) % period;
      return true;
    }

    function record(elapsed: number, steps: number, draw: boolean) {
      metrics.seconds += elapsed;
      metrics.steps += steps;
      metrics.pendingSteps += steps;
      if (draw) {
        if (elapsed > 0) metrics.draws++;
        metrics.stepsLastDraw = metrics.pendingSteps;
        metrics.pendingSteps = 0;
      }
      if (metrics.seconds >= 1 - 1e-9) {
        metrics.stepsPerSecond = metrics.steps / metrics.seconds;
        metrics.fps = metrics.draws / metrics.seconds;
        metrics.seconds = 0;
        metrics.steps = 0;
        metrics.draws = 0;
      }
    }

    return {
      setFixed(value: boolean) {
        if (fixed === value) return;
        fixed = value;
        time.setMode(fixed ? "fixed" : "delta");
        restartUpdate = true;
      },
      setPaused(value: boolean) {
        if (paused === value) return;
        paused = value;
        time.setPaused(paused);
        restartUpdate = true;
        metrics.pendingSteps = 0;
        metrics.steps = 0;
        metrics.stepsPerSecond = 0;
      },
      setDrawRate(value: number) {
        if (rate === value) return;
        rate = value;
        untilDraw = 0;
      },
      resetTiming,
      tick(width: number, height: number, elapsed: number) {
        view.resize(width, height);
        const [w, h] = view.drawableSize();
        if (w === 0 || h === 0) {
          resetTiming();
        } else {
          const { count, seconds } = time.advance(restartUpdate ? 0 : elapsed);
          restartUpdate = false;
          for (let i = 0; i < count; i++) phase = (phase - seconds * tau / 4 + tau) % tau;
          const draw = drawIsDue(elapsed);
          record(elapsed, count, draw);
          if (draw) drawClock(w, h);
        }
        const interval = metrics.fps > 0 ? (1000 / metrics.fps).toFixed(1) : "—";
        return `${metrics.stepsPerSecond.toFixed(1)} steps/s · ${metrics.fps.toFixed(1)} FPS · ${interval} ms/draw · ${metrics.stepsLastDraw} steps last draw`;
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
