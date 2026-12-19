import { mountCanvasDemo } from "../canvas-host.mjs";
import { bindMovement, setupRange } from "../lesson-input.mjs";

export function adaptRustDemo(demo) {
  return {
    axesControls: JSON.parse(demo.controls()),
    move: (x, y) => demo.move_figure(x, y),
    turn: (direction) => demo.turn_figure(direction),
    setAxesSettings: (...settings) => demo.set_settings(...settings),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const root = document.querySelector("#lesson-controls");
  root.innerHTML = `
    <p id="axes-lesson">X is red and Y is green. Move or turn the rectangle to see which axes follow it. Focus the canvas to use the arrow keys.</p>
    <div id="axes-controls" class="controls">
      <span class="controls" role="group" aria-label="Move figure">
        <button data-axes-move value="left" aria-label="Move left" disabled>←</button>
        <button data-axes-move value="up" aria-label="Move up" disabled>↑</button>
        <button data-axes-move value="down" aria-label="Move down" disabled>↓</button>
        <button data-axes-move value="right" aria-label="Move right" disabled>→</button>
      </span>
      <span class="controls" role="group" aria-label="Turn figure">
        <button data-axes-turn value="1" disabled>Turn left</button>
        <button data-axes-turn value="-1" disabled>Turn right</button>
      </span>
      <label><input id="axes-local" type="checkbox" disabled> Local axes</label>
      <label><input id="axes-world" type="checkbox" disabled> World axes</label>
      <span>
        <label for="axes-length">Axis length</label>
        <output id="axes-length-value" for="axes-length"></output>
        <input id="axes-length" type="range" disabled>
      </span>
      <span>
        <label for="axes-spacing">Grid spacing</label>
        <output id="axes-spacing-value" for="axes-spacing"></output>
        <input id="axes-spacing" type="range" disabled>
      </span>
    </div>
  `;
  const canvas = document.querySelector("#surface");
  document.title = "DEGU | Local and world axes";
  document.querySelector("h1").textContent = "Local and world axes";
  canvas.setAttribute("tabindex", "0");
  canvas.setAttribute("aria-label", "Movable rectangle with local and world axes on an XY grid");
  canvas.setAttribute("aria-describedby", "axes-lesson");

  const move = [...root.querySelectorAll("[data-axes-move]")];
  const turn = [...root.querySelectorAll("[data-axes-turn]")];
  const local = root.querySelector("#axes-local");
  const world = root.querySelector("#axes-world");
  const length = root.querySelector("#axes-length");
  const spacing = root.querySelector("#axes-spacing");
  const lengthValue = root.querySelector("#axes-length-value");
  const spacingValue = root.querySelector("#axes-spacing-value");

  return mountCanvasDemo({
    canvas, status: document.querySelector("#status"), mount,
    connect(demo, { options, update }) {
      bindMovement(canvas, move, (x, y) => demo.move(x, y), { options, update });
      for (const button of turn) {
        button.addEventListener("click", () => update(() => demo.turn(Number(button.value))), options);
      }
      local.checked = demo.axesControls.local;
      world.checked = demo.axesControls.world;
      setupRange(length, demo.axesControls.length);
      setupRange(spacing, demo.axesControls.spacing);
      const showValues = () => {
        lengthValue.value = (Number(length.value) / 100).toFixed(2);
        spacingValue.value = (Number(spacing.value) / 100).toFixed(2);
        length.setAttribute("aria-valuetext", lengthValue.value);
        spacing.setAttribute("aria-valuetext", spacingValue.value);
      };
      showValues();
      const changeAxes = () => update(() => {
        demo.setAxesSettings(local.checked, world.checked, Number(length.value), Number(spacing.value));
        showValues();
      });
      for (const input of [local, world]) input.addEventListener("change", changeAxes, options);
      for (const input of [length, spacing]) input.addEventListener("input", changeAxes, options);
      return { controls: [...move, ...turn, local, world, length, spacing] };
    },
  });
}
