import type { BrowserInput, canvas_position } from "#degu-web";
import type { InputEvent, InputPoint, TouchInput, TouchInputEvent } from "./input.js";

type BridgeChange =
  | ["focus", boolean]
  | ["key", string, boolean, boolean]
  | ["pointer-moved", InputPoint]
  | ["primary", boolean, InputPoint]
  | ["pointer-left" | "cancel"];

type BridgeTouchChange =
  | ["start" | "move", number, InputPoint]
  | ["end" | "cancel", number];

function decode(change: BridgeChange): InputEvent {
  switch (change[0]) {
    case "focus": return { type: change[0], focused: change[1] };
    case "key": return { type: change[0], code: change[1], down: change[2], repeat: change[3] };
    case "pointer-moved": return { type: change[0], position: change[1] };
    case "primary": return { type: change[0], down: change[1], position: change[2] };
    default: return { type: change[0] };
  }
}

function decodeTouch(change: BridgeTouchChange): TouchInputEvent {
  switch (change[0]) {
    case "start":
    case "move": return { type: change[0], id: change[1], position: change[2] };
    default: return { type: change[0], id: change[1] };
  }
}

function isTouchId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) &&
    value >= -0x80000000 && value <= 0x7fffffff;
}

function isTouchPosition(value: unknown): value is InputPoint {
  return Array.isArray(value) && value.length === 2 &&
    typeof value[0] === "number" && Number.isFinite(value[0]) &&
    typeof value[1] === "number" && Number.isFinite(value[1]);
}

export function wrapInput(
  bridge: BrowserInput,
  canvasPosition: typeof canvas_position,
): TouchInput {
  let input: BrowserInput | undefined = bridge;
  function mounted(): BrowserInput {
    if (!input) throw new Error("The input state was disposed.");
    return input;
  }

  return {
    push(event) {
      const state = mounted();
      switch (event.type) {
        case "focus": return state.focus(event.focused);
        case "key": return state.key(event.code, event.down, event.repeat);
        case "pointer-moved": return state.pointer_moved(...event.position);
        case "primary": return state.primary(event.down, ...event.position);
        case "pointer-left": return state.pointer_left();
        case "cancel": return state.cancel();
      }
    },
    resetPointer() {
      return mounted().reset_pointer();
    },
    read() {
      const [focused, heldKeys, position, primaryDown, changes] = mounted().read() as
        [boolean, string[], InputPoint | undefined, boolean, BridgeChange[]];
      return { focused, heldKeys, position, primaryDown, changes: changes.map(decode) };
    },
    pushTouch(event) {
      const state = mounted();
      if (!event || typeof event !== "object" || !isTouchId(event.id)) return false;
      switch (event.type) {
        case "start":
        case "move":
          if (!isTouchPosition(event.position)) return false;
          return event.type === "start"
            ? state.touch_start(event.id, ...event.position)
            : state.touch_move(event.id, ...event.position);
        case "end": return state.touch_end(event.id);
        case "cancel": return state.touch_cancel(event.id);
        default: return false;
      }
    },
    readTouches() {
      const [contacts, changes] = mounted().read_touches() as
        [[number, InputPoint][], BridgeTouchChange[]];
      return {
        contacts: contacts.map(([id, position]) => ({ id, position })),
        changes: changes.map(decodeTouch),
      };
    },
    resetTouches() {
      return mounted().reset_touches();
    },
    canvasPosition(client, { origin, cssSize, drawableSize: [width, height] }) {
      mounted();
      if (![width, height].every((size) => Number.isInteger(size) && size > 0 && size <= 0xffffffff)) {
        return undefined;
      }
      return canvasPosition(Float64Array.from(client), Float64Array.from(origin),
        Float64Array.from(cssSize), width, height) as InputPoint | undefined;
    },
    dispose() {
      const state = input;
      input = undefined;
      state?.free();
    },
  };
}
