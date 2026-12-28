import { mountCanvasDemo } from "../canvas-host.mjs";
import { adaptRustInput } from "../canvas-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const prefix = "concurrent-touches";

export function adaptRustDemo(demo) {
  return {
    input: adaptRustInput(demo),
    setGamepadVisible: (visible) => demo.set_gamepad_visible(visible),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

function formatState(readout) {
  const component = (value) => (Math.abs(value) < 0.005 ? 0 : value).toFixed(2);
  const visibility = readout.gamepadVisible ? "shown" : "hidden";
  const joystick = readout.joystickHeld ? "held" : "idle";
  const button = readout.buttonHeld ? "held" : "idle";
  const action = readout.action ? "on" : "off";
  const direction = readout.direction.map(component).join(", ");
  return `Gamepad ${visibility} \u00b7 Joystick ${joystick} \u00b7 Button ${button} \u00b7 Direction ${direction} \u00b7 Action ${action}`;
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Concurrent touches",
    label: "A 480 by 270 board with a virtual gamepad: joystick, action button, movable marker and action ring",
    description: `${prefix}-instructions`,
    surfaceClass: "concurrent-touches-surface",
    keyboard: true,
    before: `<p id="${prefix}-instructions">Drag the joystick with one finger and hold Action with another.
      Each contact keeps its control until that finger ends or is cancelled. Arrow keys move the marker with
      normalized diagonals and cancel opposite keys per axis; Space holds the same Action ring. Focus the canvas
      with a click, touch or Tab. Hide the gamepad to remove it and neutralize its contacts; showing it again
      requires fresh presses.</p>`,
    after: `<div class="controls" id="${prefix}-controls">
      <label for="${prefix}-visible"><input id="${prefix}-visible" type="checkbox" checked disabled> Show virtual gamepad</label>
      <button id="${prefix}-focus" type="button" disabled>Focus canvas</button>
    </div>
    <p id="${prefix}-state">Gamepad shown \u00b7 Joystick idle \u00b7 Button idle \u00b7 Direction 0.00, 0.00 \u00b7 Action off</p>
    <p id="${prefix}-announcement" role="status" class="visually-hidden"></p>`,
  });
  const control = (id) => below.querySelector(`#${prefix}-${id}`);
  const visible = control("visible");
  const focus = control("focus");
  const feedback = control("state");
  const announcement = control("announcement");
  focus.textContent = "Focus canvas";

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, releaseTouches }) {
      let readout = demo.readout();
      let previousVisible = readout.gamepadVisible;

      function showControls() {
        visible.checked = readout.gamepadVisible;
        if (readout.gamepadVisible) canvas.setAttribute("data-gamepad-visible", "");
        else canvas.removeAttribute("data-gamepad-visible");
        feedback.textContent = formatState(readout);
      }

      function updateReadout() {
        readout = demo.readout();
        if (readout.gamepadVisible !== previousVisible) {
          const shown = readout.gamepadVisible;
          previousVisible = shown;
          if (!shown) releaseTouches?.();
          announcement.textContent = shown ? "Virtual gamepad shown." : "Virtual gamepad hidden.";
        }
        showControls();
      }

      function apply(action) {
        update(() => {
          action();
          updateReadout();
        });
      }

      visible.addEventListener("change", () =>
        apply(() => demo.setGamepadVisible(visible.checked)), options);
      focus.addEventListener("click", () => canvas.focus({ preventScroll: true }), options);
      canvas.addEventListener("keydown", (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const code = event.code || event.key;
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyM"].includes(code) ||
            ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "m", "M"].includes(event.key)) {
          event.preventDefault();
        }
      }, options);

      showControls();
      return {
        controls: [visible, focus],
        input: demo.input,
        touch: true,
        isAnimating: () => false,
        tick(width, height) {
          demo.draw(width, height);
          updateReadout();
        },
      };
    },
  });
}
