import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { isolateBrowserGlobals, recordWebGpu } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const clear = [0, 0, 0, 1];
const identity = [[1, 0], [0, 1], [0, 0]];
const error = (code) => (cause) => cause instanceof DeguError && cause.code === code;
const start = (id, position) => ({ type: "start", id, position });
const move = (id, position) => ({ type: "move", id, position });
const end = (id) => ({ type: "end", id });
const cancel = (id) => ({ type: "cancel", id });

function gamepadConfig() {
  return {
    boardSize: [480, 270],
    joystickCenter: [72, 202],
    joystickRadius: 40,
    knobRadius: 18,
    deadZone: 6,
    buttonCenter: [408, 202],
    buttonRadius: 36,
    palette: {
      base: [0.1, 0.14, 0.18, 1],
      knob: [0.75, 0.8, 0.85, 1],
      knobActive: [0.2, 0.75, 1, 1],
      button: [0.2, 0.55, 0.35, 1],
      buttonActive: [1, 0.55, 0.15, 1],
    },
  };
}

function vertices(upload) {
  const result = [];
  for (let i = 0; i < upload.length; i += 6) {
    result.push({ position: upload.slice(i, i + 2), color: upload.slice(i + 2, i + 6) });
  }
  return result;
}

function close(actual, expected, label) {
  assert.equal(actual.length, expected.length, label);
  actual.forEach((value, index) => assert.ok(
    Math.abs(value - expected[index]) < 1e-5,
    `${label}[${index}]: expected ${expected[index]}, read ${value}`,
  ));
}

function closeDirection(actual, expected, label) {
  close(actual, expected, label);
}

function logicalToPixel(config, [width, height], [x, y]) {
  const [boardWidth, boardHeight] = config.boardSize;
  const scale = Math.min(width / boardWidth, height / boardHeight);
  return [
    width / 2 + (x - boardWidth / 2) * scale,
    height / 2 + (y - boardHeight / 2) * scale,
  ];
}

function gamepadBuffers(gpu) {
  return gpu.buffers.filter((buffer) =>
    buffer.label === "Collider overlay vertices" || buffer.label === "Collider overlay indices");
}

test("virtual gamepad draws disks, maps contacts and reuses resources across state changes", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  const config = gamepadConfig();
  const joystick = [112, 202];
  const button = [408, 202];
  view.resize(480, 270);
  view.setVirtualGamepad(config);

  assert.deepEqual(view.updateVirtualGamepad([]), {
    direction: [0, 0], buttonDown: false,
  });
  assert.equal(gpu.pipelines.length, 0);
  view.draw();

  assert.deepEqual(gpu.draws, [
    ["triangle-list", 192], ["triangle-list", 192], ["triangle-list", 192],
  ]);
  assert.equal(gpu.pipelines.length, 2);
  assert.equal(gpu.colliderIndexUploads.length, 1);
  assert.equal(gpu.colliderVertexUploads.length, 1);
  assert.equal(gpu.transforms.length, 1);
  close(gpu.transforms.at(-1), [
    2 / 480, 0, 0, 0, 0, 2 / 270, 0, 0, -1, -1, 0, 1,
  ], "board projection");
  assert.deepEqual(gpu.scissors.at(-1), [0, 0, 480, 270]);

  let uploaded = vertices(gpu.colliderVertexUploads.at(-1));
  assert.equal(uploaded.length, 195);
  close(uploaded[0].position, [72, 68], "base center");
  close(uploaded[1].position, [112, 68], "base east rim");
  close(uploaded[0].color, config.palette.base, "base color");
  close(uploaded[65].position, [72, 68], "idle knob center");
  close(uploaded[66].position, [90, 68], "idle knob east rim");
  close(uploaded[65].color, config.palette.knob, "idle knob color");
  close(uploaded[130].position, [408, 68], "button center");
  close(uploaded[131].position, [444, 68], "button east rim");
  close(uploaded[130].color, config.palette.button, "idle button color");

  const state = view.updateVirtualGamepad([
    start(1, joystick), start(2, button),
  ]);
  closeDirection(state.direction, [1, 0], "both controls direction");
  assert.equal(state.buttonDown, true);
  const vertexWrites = gpu.colliderVertexUploads.length;
  const indexWrites = gpu.colliderIndexUploads.length;
  const transformWrites = gpu.transforms.length;
  const buffers = gamepadBuffers(gpu).map((buffer) => [buffer.label, buffer]);
  view.draw();

  assert.equal(gpu.pipelines.length, 2);
  assert.equal(gpu.colliderVertexUploads.length, vertexWrites + 1);
  assert.equal(gpu.colliderIndexUploads.length, indexWrites);
  assert.equal(gpu.transforms.length, transformWrites);
  assert.deepEqual(gamepadBuffers(gpu).map((buffer) => [buffer.label, buffer]), buffers);
  uploaded = vertices(gpu.colliderVertexUploads.at(-1));
  close(uploaded[65].position, [94, 68], "active knob center");
  close(uploaded[65].color, config.palette.knobActive, "active knob color");
  close(uploaded[130].position, [408, 68], "active button center");
  close(uploaded[130].color, config.palette.buttonActive, "active button color");

  const cancelledButton = view.updateVirtualGamepad([cancel(2)]);
  closeDirection(cancelledButton.direction, [1, 0], "cancel button keeps joystick");
  assert.equal(cancelledButton.buttonDown, false);
  const pressedAgain = view.updateVirtualGamepad([start(2, button)]);
  assert.equal(pressedAgain.buttonDown, true);
  assert.equal((view.updateVirtualGamepad([cancel(1)])).buttonDown, true);
  assert.deepEqual(view.updateVirtualGamepad([end(2)]), {
    direction: [0, 0], buttonDown: false,
  });

  // Hide during a press: no drawing, neutral state and no stale ownership.
  view.updateVirtualGamepad([start(3, joystick), start(4, button)]);
  const drawsBeforeHide = gpu.draws.length;
  const writesBeforeHide = gpu.colliderVertexUploads.length;
  view.setVirtualGamepadVisible(false);
  assert.deepEqual(view.updateVirtualGamepad([move(3, joystick)]), {
    direction: [0, 0], buttonDown: false,
  });
  view.draw();
  assert.equal(gpu.draws.length, drawsBeforeHide);
  assert.equal(gpu.colliderVertexUploads.length, writesBeforeHide);
  assert.equal(gpu.pipelines.length, 2);
  view.setVirtualGamepadVisible(true);
  assert.deepEqual(view.updateVirtualGamepad([move(3, joystick), end(4)]), {
    direction: [0, 0], buttonDown: false,
  });
  view.draw();
  assert.equal(gpu.draws.length, drawsBeforeHide + 3);
  assert.equal(gpu.pipelines.length, 2);
  assert.equal(gpu.colliderIndexUploads.length, indexWrites);
  assert.deepEqual(gamepadBuffers(gpu).map((buffer) => [buffer.label, buffer]), buffers);
  uploaded = vertices(gpu.colliderVertexUploads.at(-1));
  close(uploaded[65].position, [72, 68], "shown knob returns to rest");
  close(uploaded[130].color, config.palette.button, "shown button returns to rest");
  closeDirection(view.updateVirtualGamepad([move(3, joystick)]).direction, [0, 0], "stale move");
  closeDirection(view.updateVirtualGamepad([start(5, joystick)]).direction, [1, 0], "fresh start");

  // Application colliders coexist and draw before the gamepad channel.
  view.setColliderOverlays2d(identity, [{
    shape: "circle", center: [0, 0], radius: 0.5, color: [0, 1, 0, 1],
  }]);
  const drawsBeforeCollider = gpu.draws.length;
  view.draw();
  assert.deepEqual(gpu.draws.slice(drawsBeforeCollider), [
    ["triangle-list", 192], ["triangle-list", 192], ["triangle-list", 192],
    ["triangle-list", 192],
  ]);
  assert.equal(gpu.pipelines.length, 4);
  assert.equal(gamepadBuffers(gpu).length, 4);
  view.setColliderOverlays2d(identity, []);
});

test("virtual gamepad fits wide, tall, odd and empty drawables with one fixed board mapping", async (t) => {
  const config = gamepadConfig();
  const joystick = [112, 202];
  const button = [408, 202];
  for (const [width, height, clip] of [
    [960, 270, [240, 0, 480, 270]],
    [480, 540, [0, 135, 480, 270]],
    [481, 271, [0, 0, 481, 271]],
  ]) {
    const gpu = recordWebGpu();
    const view = await createView(gpu.canvas, clear);
    t.after(() => view.dispose());
    view.resize(width, height);
    view.setVirtualGamepad(config);
    view.draw();
    assert.deepEqual(gpu.scissors.at(-1), clip);
    const joystickPixel = logicalToPixel(config, [width, height], joystick);
    const buttonPixel = logicalToPixel(config, [width, height], button);
    if (width === 960) {
      assert.deepEqual(view.updateVirtualGamepad([start(9, [72, 202])]), {
        direction: [0, 0], buttonDown: false,
      });
    }
    const both = view.updateVirtualGamepad([
      start(1, joystickPixel), start(2, buttonPixel),
    ]);
    closeDirection(both.direction, [1, 0], `${width}x${height} direction`);
    assert.equal(both.buttonDown, true);
    view.draw();
    assert.deepEqual(gpu.scissors.at(-1), clip);
    assert.equal(gpu.draws.length, 6);

    view.resize(0, height);
    assert.deepEqual(view.updateVirtualGamepad([move(1, joystickPixel)]), {
      direction: [0, 0], buttonDown: false,
    });
    const suspendedDraws = gpu.draws.length;
    view.draw();
    assert.equal(gpu.draws.length, suspendedDraws);
    view.resize(width, height);
    assert.deepEqual(view.updateVirtualGamepad([move(1, joystickPixel)]), {
      direction: [0, 0], buttonDown: false,
    });
    closeDirection(view.updateVirtualGamepad([start(3, joystickPixel)]).direction,
      [1, 0], `${width}x${height} fresh start`);
  }
});

test("virtual gamepad rejects invalid configuration atomically and ignores invalid updates", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  const config = gamepadConfig();
  const joystick = [112, 202];
  const button = [408, 202];
  view.resize(480, 270);
  view.setVirtualGamepad(config);
  const active = view.updateVirtualGamepad([start(1, joystick), start(2, button)]);
  view.draw();
  const draws = gpu.draws.length;
  const vertexWrites = gpu.colliderVertexUploads.length;
  const indexWrites = gpu.colliderIndexUploads.length;
  const pipelines = gpu.pipelines.length;
  const buffers = gamepadBuffers(gpu).map((buffer) => [buffer.label, buffer]);

  const invalidConfigs = [
    undefined,
    {},
    [],
    { ...config, boardSize: [0, 270] },
    { ...config, boardSize: [-480, 270] },
    { ...config, boardSize: [NaN, 270] },
    { ...config, boardSize: [Infinity, 270] },
    { ...config, boardSize: [1e40, 270] },
    { ...config, joystickCenter: [NaN, 202] },
    { ...config, buttonCenter: [408, Infinity] },
    { ...config, joystickRadius: 0 },
    { ...config, joystickRadius: -40 },
    { ...config, joystickRadius: NaN },
    { ...config, knobRadius: 0 },
    { ...config, knobRadius: 40 },
    { ...config, knobRadius: 41 },
    { ...config, deadZone: -1 },
    { ...config, deadZone: 40 },
    { ...config, deadZone: NaN },
    { ...config, buttonRadius: -36 },
    { ...config, joystickCenter: [30, 202] },
    { ...config, buttonCenter: [450, 202] },
    { ...config, buttonCenter: [148, 202] },
    { ...config, buttonCenter: [147, 202] },
    { ...config, palette: null },
    { ...config, palette: { ...config.palette, base: [1, 0, 0] } },
    { ...config, palette: { ...config.palette, knob: [1, 0, 0, 1.1] } },
    { ...config, palette: { ...config.palette, knobActive: [1, 0, NaN, 1] } },
    { ...config, palette: { ...config.palette, button: [1, 0, 0, 1e40] } },
    { ...config, palette: { ...config.palette, buttonActive: undefined } },
  ];
  for (const invalid of invalidConfigs) {
    assert.throws(() => view.setVirtualGamepad(invalid), error("INVALID_VIRTUAL_GAMEPAD_CONFIG"));
  }
  assert.deepEqual(view.updateVirtualGamepad([]), active);
  assert.deepEqual(view.updateVirtualGamepad([
    move(1, [NaN, 0]),
    start(1, [72, 202]),
    start(99.5, joystick),
    { type: "move", id: 1, position: [0, Infinity] },
    end(99),
    null,
  ]), active);
  view.draw();
  assert.equal(gpu.draws.length, draws + 3);
  assert.equal(gpu.colliderVertexUploads.length, vertexWrites);
  assert.equal(gpu.colliderIndexUploads.length, indexWrites);
  assert.equal(gpu.pipelines.length, pipelines);
  assert.deepEqual(gamepadBuffers(gpu).map((buffer) => [buffer.label, buffer]), buffers);

  // Hiding survives a rejected replacement and showing starts from rest.
  view.setVirtualGamepadVisible(false);
  assert.throws(() => view.setVirtualGamepad({ ...config, boardSize: [0, 0] }),
    error("INVALID_VIRTUAL_GAMEPAD_CONFIG"));
  const hiddenDraws = gpu.draws.length;
  view.draw();
  assert.equal(gpu.draws.length, hiddenDraws);
  view.setVirtualGamepadVisible(true);
  assert.deepEqual(view.updateVirtualGamepad([move(1, joystick), end(2)]), {
    direction: [0, 0], buttonDown: false,
  });
  closeDirection(view.updateVirtualGamepad([start(3, joystick)]).direction, [1, 0], "new start");

  // Removing the gamepad clears it and a later configuration starts visible.
  view.setVirtualGamepad(null);
  assert.deepEqual(view.updateVirtualGamepad([start(4, button)]), {
    direction: [0, 0], buttonDown: false,
  });
  const nullDraws = gpu.draws.length;
  view.draw();
  assert.equal(gpu.draws.length, nullDraws);
  view.setVirtualGamepad(config);
  assert.deepEqual(view.updateVirtualGamepad([start(4, button)]), {
    direction: [0, 0], buttonDown: true,
  });
});
