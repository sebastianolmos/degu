// Hold a virtual joystick and action button together and compare them with the keyboard.
import {
  createCamera2d, createCircle, createInput, createRectangle, createView,
  type CanvasMetrics, type InputEvent, type InputPoint, type TouchInputEvent,
  type Transform2d, type VertexColor, type VirtualGamepadConfig, type VirtualGamepadState,
} from "@degu-gfx/core";
import data from "../../../shared/concurrent-touches.json";

type Rgba = readonly [number, number, number, number];
type Rgb = readonly [number, number, number];

const logicalSize: [number, number] = [data.logicalSize[0], data.logicalSize[1]];
const colors = data.colors;
const marker = data.marker;
const neutral = data.initial.gamepadVisible;
const ZERO_TRANSFORM: Transform2d = [[0, 0], [0, 0], [0, 0]];
const IDENTITY: Transform2d = [[1, 0], [0, 1], [0, 0]];

function rgb(value: readonly number[]): Rgb {
  return [value[0], value[1], value[2]];
}

function rgba(value: readonly number[]): Rgba {
  return [value[0], value[1], value[2], value[3]];
}

function translation([x, y]: readonly [number, number]): Transform2d {
  return [[1, 0], [0, 1], [x, y]];
}

function compose(first: Transform2d, second: Transform2d): Transform2d {
  const [[a1, b1], [c1, d1], [tx1, ty1]] = first;
  const [[a2, b2], [c2, d2], [tx2, ty2]] = second;
  return [
    [a2 * a1 + c2 * b1, b2 * a1 + d2 * b1],
    [a2 * c1 + c2 * d1, b2 * c1 + d2 * d1],
    [a2 * tx1 + c2 * ty1 + tx2, b2 * tx1 + d2 * ty1 + ty2],
  ];
}

function gamepadConfig(): VirtualGamepadConfig {
  const pad = data.gamepad;
  return {
    boardSize: [pad.boardSize[0], pad.boardSize[1]],
    joystickCenter: [pad.joystickCenter[0], pad.joystickCenter[1]],
    joystickRadius: pad.joystickRadius,
    knobRadius: pad.knobRadius,
    deadZone: pad.deadZone,
    buttonCenter: [pad.buttonCenter[0], pad.buttonCenter[1]],
    buttonRadius: pad.buttonRadius,
    palette: {
      base: rgba(pad.palette.base),
      knob: rgba(pad.palette.knob),
      knobActive: rgba(pad.palette.knobActive),
      button: rgba(pad.palette.button),
      buttonActive: rgba(pad.palette.buttonActive),
    },
  };
}

interface Readout {
  readonly gamepadVisible: boolean;
  readonly joystickHeld: boolean;
  readonly buttonHeld: boolean;
  readonly keyboardMove: boolean;
  readonly keyboardAction: boolean;
  readonly direction: readonly [number, number];
  readonly action: boolean;
}

function combine(keys: readonly string[], gamepad: VirtualGamepadState, visible: boolean): Readout {
  const held = (code: string) => keys.includes(code);
  const left = held("ArrowLeft");
  const right = held("ArrowRight");
  const up = held("ArrowUp");
  const down = held("ArrowDown");
  const keyboardMove = left || right || up || down;
  const keyboardAction = held("Space");
  const pad = visible ? gamepad : { direction: [0, 0] as const, buttonDown: false };
  let direction: [number, number];
  if (keyboardMove) {
    const x = (right ? 1 : 0) - (left ? 1 : 0);
    const y = (up ? 1 : 0) - (down ? 1 : 0);
    const length = Math.hypot(x, y);
    direction = length > 0 ? [x / length, y / length] : [0, 0];
  } else {
    direction = [pad.direction[0], pad.direction[1]];
  }
  return {
    gamepadVisible: visible,
    joystickHeld: pad.direction[0] !== 0 || pad.direction[1] !== 0,
    buttonHeld: pad.buttonDown,
    keyboardMove,
    keyboardAction,
    direction,
    action: pad.buttonDown || keyboardAction,
  };
}

export async function mountConcurrentTouches(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = colors.background;
  const view = await createView(canvas, [r, g, b, a]);
  let state: Awaited<ReturnType<typeof createInput>> | undefined;
  let disposed = false;
  try {
    state = await createInput();
    const camera = await createCamera2d(logicalSize);
    const boardColor = rgb(colors.board);
    view.setIndexedMesh(await createRectangle({
      width: logicalSize[0],
      height: logicalSize[1],
      colors: [boardColor, boardColor, boardColor, boardColor],
      diagonal: "top-left-to-bottom-right",
    }));
    const markerMesh = view.registerMesh(await createCircle({
      radius: marker.radius,
      sides: marker.sides,
      color: rgb(colors.marker) as VertexColor,
    }));
    const ringMesh = view.registerMesh(await createCircle({
      radius: marker.ringOuterRadius,
      innerRadius: marker.ringInnerRadius,
      sides: marker.sides,
      color: rgb(colors.ring) as VertexColor,
    }));
    const markerPlacement = view.addPlacement(markerMesh, IDENTITY);
    const ringPlacement = view.addPlacement(ringMesh, IDENTITY);
    view.setVirtualGamepad(gamepadConfig());
    let visible = neutral;
    view.setVirtualGamepadVisible(visible);
    let readout: Readout = combine([], { direction: [0, 0], buttonDown: false }, visible);
    const input = state;

    function markerWorld(direction: readonly [number, number]): [number, number] {
      return [
        marker.neutral[0] - logicalSize[0] * 0.5 + direction[0] * marker.maxOffset,
        logicalSize[1] * 0.5 - marker.neutral[1] + direction[1] * marker.maxOffset,
      ];
    }

    return {
      input: {
        push: (event: InputEvent) => input.push(event),
        pushTouch: (event: TouchInputEvent) => input.pushTouch(event),
        resetPointer: () => input.resetPointer(),
        resetTouches: () => input.resetTouches(),
        canvasPosition: (client: InputPoint, metrics: CanvasMetrics) =>
          input.canvasPosition(client, metrics),
        resize(width: number, height: number) {
          view.resize(width, height);
          return view.drawableSize();
        },
      },
      setGamepadVisible(next: boolean): boolean {
        if (disposed || typeof next !== "boolean" || next === visible) return false;
        visible = next;
        view.setVirtualGamepadVisible(visible);
        if (!visible) input.resetTouches();
        readout = {
          ...readout,
          gamepadVisible: visible,
          joystickHeld: visible && readout.joystickHeld,
          buttonHeld: visible && readout.buttonHeld,
          direction: visible || readout.keyboardMove ? readout.direction : [0, 0],
          action: visible ? readout.action : readout.keyboardAction,
        };
        return true;
      },
      readout(): Readout {
        return readout;
      },
      draw(width: number, height: number) {
        if (disposed) return;
        view.resize(width, height);
        const frameState = input.read();
        let toggled = false;
        for (const event of frameState.changes) {
          if (event.type === "key" && event.code === "KeyM" && event.down && !event.repeat) {
            visible = !visible;
            toggled = true;
          }
        }
        if (toggled) {
          view.setVirtualGamepadVisible(visible);
          if (!visible) input.resetTouches();
        }
        const touches = input.readTouches().changes;
        const gamepad = view.updateVirtualGamepad(touches);
        readout = combine(frameState.heldKeys, gamepad, visible);
        const [w, h] = view.drawableSize();
        if (w === 0 || h === 0) return;
        const frame = camera.frame([w, h], { center: [0, 0], zoom: 1 });
        if (!frame) return;
        try {
          const world = frame.worldToClip;
          view.setSceneClip(frame.clipRect);
          view.setTransform2d(world);
          const pose = compose(translation(markerWorld(readout.direction)), world);
          view.setPlacementTransform2d(markerPlacement, pose);
          view.setPlacementTransform2d(ringPlacement, readout.action ? pose : ZERO_TRANSFORM);
          view.draw();
        } finally {
          frame.dispose();
        }
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        input.dispose();
        view.dispose();
      },
    };
  } catch (error) {
    if (!disposed) {
      disposed = true;
      state?.dispose();
      view.dispose();
    }
    throw error;
  }
}
