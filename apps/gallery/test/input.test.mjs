import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createInput } from "@degu-gfx/core";
import { mountCanvasDemo } from "../../../demos/rust/web/canvas-host.mjs";

globalThis.fetch = async (url) => new Response(await readFile(url), {
  headers: { "Content-Type": "application/wasm" },
});

function emit(target, type, fields) {
  target.dispatchEvent(Object.assign(new Event(type), fields));
}

const pressShift = { type: "key", code: "ShiftLeft", down: true, repeat: false };
const focus = { type: "focus", focused: true };

test("public input drains ordered changes per view without a GPU", async (t) => {
  const input = await createInput();
  const other = await createInput();
  t.after(() => { input.dispose(); other.dispose(); });
  const down = { type: "primary", down: true, position: [15.25, 28.5] };
  const up = { ...down, down: false };
  assert.equal(input.push(pressShift), false);
  assert.equal(input.push(focus), true);
  assert.equal(input.push(pressShift), true);
  assert.equal(input.push({ ...pressShift, repeat: true }), false);
  assert.equal(input.push(down), true);
  assert.equal(input.push(up), true);
  assert.deepEqual(input.read(), {
    focused: true, heldKeys: ["ShiftLeft"], position: up.position, primaryDown: false,
    changes: [focus, pressShift, down, up],
  });
  assert.deepEqual(input.read().changes, []);
  assert.deepEqual(other.read(), {
    focused: false, heldKeys: [], position: undefined, primaryDown: false, changes: [],
  });
  assert.equal(input.canvasPosition([80.5, 40], {
    origin: [30, -10], cssSize: [101, 100], drawableSize: [152, 149],
  })[0], 76);
  assert.equal(input.canvasPosition([0, 0], {
    origin: [0, 0], cssSize: [100, 100], drawableSize: [0, 100],
  }), undefined);
  input.dispose();
  assert.throws(() => input.read(), /disposed/);
});

test("touch contacts keep an independent channel with isolated cancellation and ordered drain", async (t) => {
  const input = await createInput();
  const other = await createInput();
  t.after(() => { input.dispose(); other.dispose(); });
  const keyA = { type: "key", code: "KeyA", down: true, repeat: false };
  const keyB = { type: "key", code: "KeyB", down: true, repeat: false };
  const startA = { type: "start", id: 1, position: [72.25, 202.5] };
  const startB = { type: "start", id: 2, position: [408, 202] };
  const moveA = { type: "move", id: 1, position: [76, 198] };
  const cancelA = { type: "cancel", id: 1 };
  const cancelB = { type: "cancel", id: 2 };
  const endB = { type: "end", id: 2 };

  input.push(focus);
  input.push(keyA);
  assert.equal(input.pushTouch(startA), true);
  assert.equal(input.pushTouch(startB), true);
  assert.equal(input.pushTouch(moveA), true);
  assert.deepEqual(input.readTouches(), {
    contacts: [{ id: 1, position: [76, 198] }, { id: 2, position: [408, 202] }],
    changes: [startA, startB, moveA],
  });
  assert.deepEqual(input.readTouches(), {
    contacts: [{ id: 1, position: [76, 198] }, { id: 2, position: [408, 202] }],
    changes: [],
  });
  assert.equal(input.pushTouch(cancelA), true);
  assert.equal(input.pushTouch(endB), true);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [cancelA, endB],
  });
  assert.deepEqual(input.read().heldKeys, ["KeyA"]);
  assert.deepEqual(input.readTouches().changes, []);

  const startOne = { type: "start", id: 1, position: [10, 20] };
  const moveOne = { type: "move", id: 1, position: [12, 24] };
  const endOne = { type: "end", id: 1 };
  input.pushTouch(startOne);
  input.pushTouch(moveOne);
  input.pushTouch(endOne);
  assert.deepEqual(input.readTouches().changes, [startOne, moveOne, endOne]);
  assert.deepEqual(input.readTouches().changes, []);

  other.push(focus);
  other.push(keyB);
  other.pushTouch(startA);
  other.pushTouch(startB);
  other.readTouches();
  assert.equal(other.pushTouch(cancelB), true);
  assert.deepEqual(other.readTouches(), {
    contacts: [{ id: 1, position: [72.25, 202.5] }],
    changes: [cancelB],
  });
  assert.deepEqual(other.read().heldKeys, ["KeyB"]);
});

test("touch validation, resets, focus loss and global cancel preserve independent state", async (t) => {
  const input = await createInput();
  t.after(() => input.dispose());
  const keyA = { type: "key", code: "KeyA", down: true, repeat: false };
  assert.equal(input.pushTouch({ type: "start", id: 1, position: [0, 0] }), false);
  assert.deepEqual(input.readTouches(), { contacts: [], changes: [] });

  input.push(focus);
  input.push(keyA);
  assert.equal(input.pushTouch(null), false);
  assert.equal(input.pushTouch({ type: "start", id: 1.5, position: [0, 0] }), false);
  assert.equal(input.pushTouch({ type: "start", id: 2147483648, position: [0, 0] }), false);
  assert.equal(input.pushTouch({ type: "start", id: -2147483649, position: [0, 0] }), false);
  assert.equal(input.pushTouch({ type: "start", id: Number.NaN, position: [0, 0] }), false);
  assert.equal(input.pushTouch({ type: "start", id: 1, position: [Number.NaN, 0] }), false);
  assert.equal(input.pushTouch({ type: "start", id: 1, position: [0, Number.POSITIVE_INFINITY] }), false);
  assert.equal(input.pushTouch({ type: "move", id: 1, position: [0, 0, 0] }), false);
  assert.equal(input.pushTouch({ type: "unknown", id: 1, position: [0, 0] }), false);
  assert.deepEqual(input.readTouches(), { contacts: [], changes: [] });
  assert.deepEqual(input.read().heldKeys, ["KeyA"]);

  const startTen = { type: "start", id: 10, position: [5, 6] };
  assert.equal(input.pushTouch(startTen), true);
  input.readTouches();
  assert.equal(input.pushTouch({ type: "start", id: 10, position: [9, 9] }), false);
  assert.equal(input.pushTouch({ type: "move", id: 10, position: [5, 6] }), false);
  assert.equal(input.pushTouch({ type: "move", id: 11, position: [1, 1] }), false);
  assert.equal(input.pushTouch({ type: "end", id: 11 }), false);
  assert.equal(input.pushTouch({ type: "cancel", id: 11 }), false);
  assert.deepEqual(input.readTouches(), {
    contacts: [{ id: 10, position: [5, 6] }], changes: [],
  });
  assert.equal(input.pushTouch({ type: "start", id: -2147483648, position: [0, 0] }), true);
  assert.equal(input.pushTouch({ type: "cancel", id: -2147483648 }), true);
  assert.equal(input.pushTouch({ type: "cancel", id: 10 }), true);
  assert.deepEqual(input.readTouches().changes, [
    { type: "start", id: -2147483648, position: [0, 0] },
    { type: "cancel", id: -2147483648 },
    { type: "cancel", id: 10 },
  ]);

  assert.equal(input.pushTouch({ type: "start", id: 1, position: [1, 2] }), true);
  assert.equal(input.pushTouch({ type: "start", id: 2, position: [3, 4] }), true);
  input.readTouches();
  assert.equal(input.pushTouch({ type: "move", id: 1, position: [5, 6] }), true);
  assert.equal(input.pushTouch({ type: "end", id: 2 }), true);
  assert.equal(input.resetTouches(), true);
  assert.deepEqual(input.readTouches(), {
    contacts: [],
    changes: [{ type: "end", id: 2 }, { type: "cancel", id: 1 }],
  });
  assert.equal(input.resetTouches(), false);
  assert.deepEqual(input.read().heldKeys, ["KeyA"]);

  assert.equal(input.pushTouch({ type: "start", id: 3, position: [7, 8] }), true);
  input.readTouches();
  assert.equal(input.pushTouch({ type: "move", id: 3, position: [8, 9] }), true);
  assert.equal(input.resetPointer(), true);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 3 }],
  });
  assert.deepEqual(input.read().heldKeys, ["KeyA"]);

  assert.equal(input.pushTouch({ type: "start", id: 4, position: [1, 1] }), true);
  assert.equal(input.pushTouch({ type: "start", id: 5, position: [2, 2] }), true);
  input.readTouches();
  input.read();
  assert.equal(input.push({ type: "focus", focused: false }), true);
  assert.deepEqual(input.read(), {
    focused: false, heldKeys: [], position: undefined, primaryDown: false,
    changes: [{ type: "focus", focused: false }],
  });
  assert.deepEqual(input.readTouches(), {
    contacts: [],
    changes: [{ type: "cancel", id: 4 }, { type: "cancel", id: 5 }],
  });
  assert.equal(input.pushTouch({ type: "end", id: 4 }), false);
  assert.deepEqual(input.readTouches(), { contacts: [], changes: [] });

  assert.equal(input.push(focus), true);
  assert.equal(input.push(keyA), true);
  assert.equal(input.pushTouch({ type: "start", id: 6, position: [9, 9] }), true);
  input.readTouches();
  input.read();
  assert.equal(input.push({ type: "cancel" }), true);
  assert.deepEqual(input.read(), {
    focused: true, heldKeys: [], position: undefined, primaryDown: false,
    changes: [{ type: "cancel" }],
  });
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 6 }],
  });

  assert.equal(input.pushTouch({ type: "start", id: 7, position: [9, 9] }), true);
  input.readTouches();
  assert.equal(input.push({ type: "cancel" }), true);
  assert.deepEqual(input.read().changes, [{ type: "cancel" }]);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 7 }],
  });
  assert.equal(input.push({ type: "cancel" }), false);
});

async function mountInputHost(t, { touch = false } = {}) {
  const input = await createInput();
  let rect = { left: 20, top: 90, width: 100.5, height: 50.5 };
  const captures = new Set();
  let failCapture;
  let contextReleaseTouches;
  let windowFocused = true;
  let resizeCanvas;
  let densityQuery;
  let disposed = 0;
  let nextFrame;
  const draws = [];
  const canvas = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => rect,
    focus() {
      document.activeElement = canvas;
      emit(canvas, "focus");
    },
    setPointerCapture(pointer) {
      if (failCapture?.(pointer)) {
        const error = new Error("No active pointer");
        error.name = "NotFoundError";
        throw error;
      }
      captures.add(pointer);
    },
    releasePointerCapture(pointer) { captures.delete(pointer); },
    hasPointerCapture: (pointer) => captures.has(pointer),
  });
  globalThis.document = Object.assign(new EventTarget(), {
    activeElement: null, hidden: false, hasFocus: () => windowFocused,
  });
  globalThis.window = Object.assign(new EventTarget(), {
    devicePixelRatio: 1.5,
    matchMedia: () => (densityQuery = new EventTarget()),
  });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  globalThis.requestAnimationFrame = (callback) => { nextFrame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => { nextFrame = undefined; };
  globalThis.ResizeObserver = class {
    constructor(resize) { resizeCanvas = resize; }
    observe() {}
    disconnect() {}
  };
  const status = {};
  await mountCanvasDemo({
    canvas, status,
    mount: async () => ({
      draw: (width, height) => draws.push([width, height]),
      dispose: () => { disposed++; },
    }),
    connect: (_demo, context) => {
      contextReleaseTouches = context.releaseTouches;
      return {
        controls: [],
        input: { ...input, resize: (width, height) => [Math.min(width, 180), height] },
        touch,
      };
    },
  });
  t.after(() => { emit(window, "pagehide"); input.dispose(); });
  return {
    canvas, input, draws, status,
    captured: () => captures.size === 0 ? undefined : [...captures][0],
    capturedPointers: () => [...captures],
    failCapture: (handler) => { failCapture = handler; },
    releaseTouches: () => contextReleaseTouches(),
    loseCapture: () => {
      const pointerId = captures.size === 0 ? undefined : [...captures][0];
      captures.delete(pointerId);
      emit(canvas, "lostpointercapture", { pointerId });
    },
    loseTouchCapture: (pointerId) => {
      captures.delete(pointerId);
      emit(canvas, "lostpointercapture", { pointerId, pointerType: "touch" });
    },
    disposed: () => disposed,
    setRect: (values) => { rect = { ...rect, ...values }; },
    setDensity: (density) => {
      window.devicePixelRatio = density;
      emit(densityQuery, "change");
    },
    setWindowFocus: (value) => { windowFocused = value; emit(window, value ? "focus" : "blur"); },
    pointer(type, fields) {
      emit(canvas, type, {
        isPrimary: true, pointerType: "mouse", pointerId: 7,
        button: 0, buttons: type === "pointerup" ? 0 : 1,
        clientX: 70.25, clientY: rect.top + rect.height / 2, ...fields,
      });
    },
    touch(type, pointerId, x = 50.25, y = 25.25, fields = {}) {
      emit(canvas, type, {
        isPrimary: pointerId === 11, pointerType: "touch", pointerId,
        button: 0, buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
        clientX: rect.left + x, clientY: rect.top + y, ...fields,
      });
    },
    resize: () => resizeCanvas(),
    draw() {
      assert.equal(typeof nextFrame, "function");
      const render = nextFrame;
      nextFrame = undefined;
      render(0);
    },
  };
}

test("canvas input clears focus and capture, ignores late releases and cancels outside", async (t) => {
  const host = await mountInputHost(t);
  const { canvas, input, pointer } = host;
  host.draw();
  canvas.focus();
  emit(canvas, "keydown", { code: "ShiftLeft", repeat: false });
  pointer("pointerdown");
  assert.equal(host.captured(), 7);
  assert.deepEqual(input.read().changes, [
    focus, pressShift, { type: "primary", down: true, position: [75.5, 38] },
  ]);

  host.setWindowFocus(false);
  pointer("pointerup", { clientX: -20 });
  host.setWindowFocus(true);
  emit(canvas, "keydown", { code: "ShiftLeft", repeat: true });
  emit(canvas, "keyup", { code: "ShiftLeft", repeat: false });
  pointer("pointerup");
  assert.equal(host.captured(), undefined);
  assert.deepEqual(input.read(), {
    focused: true, heldKeys: [], position: undefined, primaryDown: false,
    changes: [{ type: "focus", focused: false }, focus],
  });

  pointer("pointerdown");
  pointer("pointerup", { pointerId: 8 });
  assert.equal(input.read().primaryDown, true);
  pointer("pointerup", { clientX: 450 });
  emit(canvas, "lostpointercapture", { pointerId: 7 });
  assert.deepEqual(input.read().changes, [{ type: "cancel" }]);
  assert.equal(host.captured(), undefined);
  pointer("pointerdown");
  pointer("pointerup");
  assert.deepEqual(input.read().changes.map(({ type, down }) => [type, down]), [
    ["primary", true], ["primary", false],
  ]);

  pointer("pointerdown");
  input.read();
  host.loseCapture();
  assert.deepEqual(input.read().changes, [{ type: "cancel" }]);
  assert.equal(input.read().primaryDown, false);

  pointer("pointerdown");
  input.read();
  document.hidden = true;
  emit(document, "visibilitychange");
  assert.equal(host.captured(), undefined);
  assert.deepEqual(input.read().changes, [{ type: "focus", focused: false }]);
  document.hidden = false;
  emit(document, "visibilitychange");
  pointer("pointerdown");
  emit(window, "pagehide", { persisted: true });
  pointer("pointerdown");
  assert.equal(input.read().primaryDown, false);
  assert.equal(host.disposed(), 0);
  emit(window, "pageshow");
  pointer("pointerdown");
  emit(window, "pagehide", { persisted: false });
  assert.equal(host.disposed(), 1);
  assert.equal(host.captured(), undefined);
  pointer("pointerdown");
  assert.equal(input.read().focused, false);
});

test("touch host captures each pointer independently and releases it on every terminal path", async (t) => {
  const host = await mountInputHost(t, { touch: true });
  const { canvas, input } = host;
  host.draw();
  host.touch("pointerdown", 11);
  assert.deepEqual(host.capturedPointers(), [11]);
  assert.deepEqual(input.readTouches().changes, [
    { type: "start", id: 11, position: [75.5, 38] },
  ]);
  assert.equal(input.read().focused, true);
  host.touch("pointerdown", 12, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [11, 12]);
  assert.deepEqual(input.readTouches().changes, [
    { type: "start", id: 12, position: [75.5, 38] },
  ]);
  host.touch("pointermove", 11, 60, 25);
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["move", 11],
  ]);
  host.touch("pointerdown", 13, 80, 30, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [11, 12, 13]);
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["start", 13],
  ]);
  const moved = [60 / 100.5 * 151, 25 / 50.5 * 76];
  const third = [80 / 100.5 * 151, 30 / 50.5 * 76];
  host.touch("pointerup", 12, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [11, 13]);
  assert.deepEqual(input.readTouches(), {
    contacts: [
      { id: 11, position: moved },
      { id: 13, position: third },
    ],
    changes: [{ type: "end", id: 12 }],
  });
  host.touch("pointercancel", 13, 80, 30, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [11]);
  assert.deepEqual(input.readTouches(), {
    contacts: [{ id: 11, position: moved }],
    changes: [{ type: "cancel", id: 13 }],
  });
  host.loseTouchCapture(11);
  assert.deepEqual(host.capturedPointers(), []);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 11 }],
  });

  host.touch("pointerdown", 14, 50.25, 25.25, { isPrimary: false });
  input.readTouches();
  host.touch("pointermove", 14, -10, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), []);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 14 }],
  });
  host.touch("pointerdown", 15, 50.25, 25.25, { isPrimary: false });
  input.readTouches();
  host.touch("pointerleave", 15, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), []);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 15 }],
  });

  host.touch("pointerdown", 16, 50.25, 25.25, { isPrimary: false });
  input.readTouches();
  host.failCapture((pointerId) => pointerId === 17);
  host.touch("pointerdown", 17, 60, 25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [16]);
  assert.deepEqual(input.readTouches().changes, []);
  host.touch("pointermove", 16, 60, 25, { isPrimary: false });
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["move", 16],
  ]);
  host.touch("pointerup", 16, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), []);
  input.readTouches();
  host.failCapture(undefined);
  host.touch("pointerdown", 17, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [17]);
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["start", 17],
  ]);
  host.touch("pointerup", 17, 50.25, 25.25, { isPrimary: false });
  input.readTouches();

  // Hiding releases every contact capture and resets only the touch channel.
  canvas.focus();
  emit(canvas, "keydown", { code: "ShiftLeft", repeat: false });
  host.pointer("pointerdown");
  host.touch("pointerdown", 18, 50.25, 25.25, { isPrimary: false });
  host.touch("pointerdown", 19, 60, 25, { isPrimary: false });
  input.read();
  input.readTouches();
  assert.equal(host.releaseTouches(), true);
  assert.deepEqual(host.capturedPointers(), []);
  assert.deepEqual(input.readTouches(), {
    contacts: [],
    changes: [
      { type: "cancel", id: 7 },
      { type: "cancel", id: 18 },
      { type: "cancel", id: 19 },
    ],
  });
  assert.ok(input.read().heldKeys.includes("ShiftLeft"));
  assert.equal(input.read().primaryDown, false);
  host.touch("pointerup", 18, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(input.readTouches().changes, []);
  host.touch("pointerdown", 20, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [20]);
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["start", 20],
  ]);
  host.touch("pointerup", 20, 50.25, 25.25, { isPrimary: false });
  host.pointer("pointerup");
  emit(canvas, "keyup", { code: "ShiftLeft", repeat: false });
  input.read();
  input.readTouches();
});

test("touch-enabled host maps mouse as one contact without cancelling held keys", async (t) => {
  const host = await mountInputHost(t, { touch: true });
  const { canvas, input, pointer } = host;
  host.draw();
  canvas.focus();
  emit(canvas, "keydown", { code: "ArrowRight", repeat: false });
  input.read();

  pointer("pointerdown", { button: 2 });
  assert.equal(host.captured(), undefined);
  assert.deepEqual(input.readTouches().changes, []);
  pointer("pointerdown");
  assert.equal(host.captured(), 7);
  assert.deepEqual(input.readTouches(), {
    contacts: [{ id: 7, position: [75.5, 38] }],
    changes: [{ type: "start", id: 7, position: [75.5, 38] }],
  });
  assert.deepEqual(input.read(), {
    focused: true, heldKeys: ["ArrowRight"], position: undefined, primaryDown: false,
    changes: [],
  });
  pointer("pointermove", { clientX: 71 });
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["move", 7],
  ]);
  assert.ok(input.read().heldKeys.includes("ArrowRight"));
  pointer("pointerleave");
  assert.equal(host.captured(), undefined);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 7 }],
  });
  assert.ok(input.read().heldKeys.includes("ArrowRight"));

  pointer("pointerdown");
  input.readTouches();
  pointer("pointermove", { clientX: -20 });
  assert.equal(host.captured(), undefined);
  assert.deepEqual(input.readTouches(), {
    contacts: [], changes: [{ type: "cancel", id: 7 }],
  });
  assert.ok(input.read().heldKeys.includes("ArrowRight"));

  pointer("pointerdown");
  pointer("pointerup");
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["start", 7], ["end", 7],
  ]);
  assert.ok(input.read().heldKeys.includes("ArrowRight"));
  emit(canvas, "keyup", { code: "ArrowRight", repeat: false });
  input.read();
});

test("touch host requires fresh touches after focus, geometry, density, resize and suspension changes", async (t) => {
  const host = await mountInputHost(t, { touch: true });
  const { canvas, input } = host;
  canvas.focus();
  input.read();
  const assertReleased = (pointerId) => {
    assert.deepEqual(host.capturedPointers(), []);
    assert.deepEqual(input.readTouches(), {
      contacts: [], changes: [{ type: "cancel", id: pointerId }],
    });
  };

  host.touch("pointerdown", 30, 50.25, 25.25, { isPrimary: false });
  input.readTouches();
  host.setWindowFocus(false);
  assertReleased(30);
  host.setWindowFocus(true);
  host.touch("pointermove", 30, 60, 25, { isPrimary: false });
  assert.deepEqual(input.readTouches().changes, []);
  host.touch("pointerdown", 30, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(input.readTouches().changes.map((event) => [event.type, event.id]), [
    ["start", 30],
  ]);
  input.readTouches();

  host.setRect({ top: -50 });
  emit(document, "scroll");
  assertReleased(30);
  host.touch("pointerup", 30, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(input.readTouches().changes, []);
  host.touch("pointerdown", 31, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [31]);
  input.readTouches();

  host.setDensity(2);
  assertReleased(31);
  host.touch("pointerup", 31, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(input.readTouches().changes, []);
  host.touch("pointerdown", 32, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [32]);
  input.readTouches();

  host.setRect({ width: 64.5, height: 80 });
  host.resize();
  assertReleased(32);
  host.touch("pointerup", 32, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(input.readTouches().changes, []);
  host.touch("pointerdown", 33, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [33]);
  input.readTouches();

  emit(window, "pagehide", { persisted: true });
  assertReleased(33);
  assert.equal(host.disposed(), 0);
  emit(window, "pageshow");
  host.touch("pointermove", 33, 60, 25, { isPrimary: false });
  host.touch("pointerdown", 34, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), [34]);
  assert.equal(input.readTouches().changes.length, 1);
  input.readTouches();

  emit(window, "pagehide", { persisted: false });
  assert.deepEqual(host.capturedPointers(), []);
  assert.equal(host.disposed(), 1);
  host.touch("pointerdown", 35, 50.25, 25.25, { isPrimary: false });
  assert.deepEqual(host.capturedPointers(), []);
});

test("canvas input uses fresh CSS bounds and the next actual drawable across resize and DPR changes", async (t) => {
  const host = await mountInputHost(t);
  const { input, pointer } = host;
  host.draw();
  assert.deepEqual(host.draws.at(-1), [151, 76]);

  host.setRect({ top: -50 });
  emit(document, "scroll");
  pointer("pointerdown");
  assert.deepEqual(input.read().position, [75.5, 38]);
  pointer("pointermove", { clientX: 71 });
  host.setDensity(2);
  assert.deepEqual(input.read().changes, [{ type: "cancel" }]);
  assert.equal(host.captured(), undefined);
  pointer("pointerup");
  pointer("pointerdown");
  assert.deepEqual(input.read().position, [90, 50.5]);
  host.draw();
  assert.deepEqual(host.draws.at(-1), [180, 101]);

  host.setRect({ width: 0 });
  host.resize();
  assert.deepEqual(input.read().changes, [{ type: "cancel" }]);
  pointer("pointerdown");
  host.draw();
  assert.equal(input.read().position, undefined);
  assert.equal(host.status.textContent, "Rendering paused at zero size.");

  host.setRect({ left: 10, width: 64.5, height: 80 });
  pointer("pointerdown", { clientX: 42.25 });
  assert.deepEqual(input.read().position, [64.5, 80]);
  host.draw();
  assert.deepEqual(host.draws.at(-1), [129, 160]);
  assert.equal(host.status.textContent, "");
});
