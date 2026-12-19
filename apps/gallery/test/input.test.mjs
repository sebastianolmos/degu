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

async function mountInputHost(t) {
  const input = await createInput();
  let rect = { left: 20, top: 90, width: 100.5, height: 50.5 };
  let capture;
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
    setPointerCapture(pointer) { capture = pointer; },
    releasePointerCapture() { capture = undefined; },
    hasPointerCapture: (pointer) => capture === pointer,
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
    connect: () => ({
      controls: [],
      input: { ...input, resize: (width, height) => [Math.min(width, 180), height] },
    }),
  });
  t.after(() => { emit(window, "pagehide"); input.dispose(); });
  return {
    canvas, input, draws, status,
    captured: () => capture,
    loseCapture: () => {
      const pointerId = capture;
      capture = undefined;
      emit(canvas, "lostpointercapture", { pointerId });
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
