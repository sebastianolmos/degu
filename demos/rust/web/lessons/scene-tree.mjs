import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    select: (vehicle, wheel) => demo.select(vehicle, wheel),
    setOffset: (offset) => demo.set_offset(offset),
    setPaused: (paused) => demo.set_paused(paused),
    reset: () => demo.reset(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height, elapsed) => demo.draw(width, height, elapsed),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Scene tree",
    label: "Two vehicles with synchronized wheels and a ring around the selected wheel",
    description: "scene-tree-instructions",
    surfaceClass: "square-surface",
    before: `<p id="scene-tree-instructions">The vehicles share geometry. Move one parent
      and compare the selected wheel's local and world positions.</p>`,
    after: `<div class="controls">
      <label for="scene-tree-vehicle">Vehicle</label>
      <select id="scene-tree-vehicle" disabled>
        <option value="0">A</option><option value="1">B</option>
      </select>
      <label for="scene-tree-offset">Parent offset X</label>
      <input id="scene-tree-offset" type="range" disabled>
      <label for="scene-tree-wheel">Wheel</label>
      <select id="scene-tree-wheel" disabled>
        <option value="0">Front</option><option value="1">Rear</option>
      </select>
      <button id="scene-tree-pause" type="button" disabled>Pause wheels</button>
      <button id="scene-tree-reset" type="button" disabled>Reset scene</button>
    </div>
    <p id="scene-tree-state"></p>`,
  });
  const vehicle = below.querySelector("#scene-tree-vehicle");
  const offset = below.querySelector("#scene-tree-offset");
  const wheel = below.querySelector("#scene-tree-wheel");
  const pause = below.querySelector("#scene-tree-pause");
  const reset = below.querySelector("#scene-tree-reset");
  const feedback = below.querySelector("#scene-tree-state");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, resetClock }) {
      let readout = demo.readout();
      let sinceReadout = 0;
      offset.min = String(-readout.offsetLimit);
      offset.max = String(readout.offsetLimit);
      offset.step = String(readout.offsetStep);

      function showPose() {
        const { local, world, degrees } = readout;
        const point = ([x, y]) => `(${x.toFixed(2)}, ${y.toFixed(2)})`;
        feedback.textContent = `${["A", "B"][readout.vehicle]} ${["Front", "Rear"][readout.wheel]} · Local ${point(local)} · World ${point(world)} · Wheel angle ${degrees.toFixed(1)}°`;
      }

      function showControls() {
        vehicle.value = String(readout.vehicle);
        wheel.value = String(readout.wheel);
        offset.value = String(readout.offset);
        pause.textContent = readout.paused ? "Resume wheels" : "Pause wheels";
        showPose();
      }

      function apply(action) {
        update(() => {
          action();
          readout = demo.readout();
          sinceReadout = 0;
          showControls();
        });
      }

      const select = () => apply(() => demo.select(Number(vehicle.value), Number(wheel.value)));
      vehicle.addEventListener("change", select, options);
      wheel.addEventListener("change", select, options);
      offset.addEventListener("input", () => apply(() => demo.setOffset(Number(offset.value))), options);
      pause.addEventListener("click", () => apply(() => {
        demo.setPaused(!readout.paused);
        resetClock();
      }), options);
      reset.addEventListener("click", () => apply(() => {
        demo.reset();
        resetClock();
      }), options);
      showControls();

      return {
        controls: [vehicle, offset, wheel, pause, reset],
        isAnimating: () => !readout.paused,
        tick(width, height, seconds) {
          demo.draw(width, height, seconds);
          sinceReadout += seconds;
          if (sinceReadout >= 0.1) {
            readout = demo.readout();
            showPose();
            sinceReadout = 0;
          }
        },
      };
    },
  });
}
