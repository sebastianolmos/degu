import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { isolateBrowserGlobals, recordWebGpu } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const clear = [0, 0, 0, 1];
const identity = [[1, 0], [0, 1], [0, 0]];
const error = (code) => (cause) => cause instanceof DeguError && cause.code === code;
const bounds = (center = [0, 0], size = [1, 0.5], color = [0, 1, 0, 1]) => ({
  shape: "bounds", center, size, color,
});
const circle = (center = [0, 0], radius = 0.25, color = [1, 0, 0, 0.5]) => ({
  shape: "circle", center, radius, color,
});

function vertices(upload) {
  const result = [];
  for (let i = 0; i < upload.length; i += 6) {
    result.push({ position: upload.slice(i, i + 2), color: upload.slice(i + 2, i + 6) });
  }
  return result;
}

test("collider overlays copy the list, preserve order and reuse geometry across camera updates", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);

  const first = bounds([2, 3], [4, 2], [0, 1, 0, 1]);
  const second = circle([-1, 4], 3, [0, 0, 1, 0.5]);
  const list = [first, second];
  view.setColliderOverlays2d(identity, list);
  // Mutating or extending the caller's objects after the call has no effect.
  first.center[0] = 99;
  first.color[3] = 0;
  list.push(circle([8, 8], 1, [1, 1, 1, 1]));

  assert.equal(gpu.pipelines.length, 0);
  view.draw();

  assert.deepEqual(gpu.draws, [["line-list", 8], ["triangle-list", 192]]);
  assert.equal(gpu.colliderVertexUploads.length, 1);
  const circleIndices = [];
  for (let side = 0; side < 64; side++) {
    circleIndices.push(0, side + 1, (side + 1) % 64 + 1);
  }
  assert.deepEqual(gpu.colliderIndexUploads, [[0, 1, 1, 2, 2, 3, 3, 0, ...circleIndices]]);
  const uploaded = vertices(gpu.colliderVertexUploads.at(-1));
  assert.equal(uploaded.length, 4 + 65);
  assert.deepEqual(uploaded.slice(0, 4).map((vertex) => vertex.position), [
    [0, 4], [0, 2], [4, 2], [4, 4],
  ]);
  assert.deepEqual(uploaded[0].color, [0, 1, 0, 1]);
  assert.deepEqual(uploaded[4], { position: [-1, 4], color: [0, 0, 1, 0.5] });
  assert.deepEqual(uploaded.at(-1).color, [0, 0, 1, 0.5]);

  const [edges, disks] = gpu.pipelines;
  assert.equal(edges.label, "Collider overlay edges");
  assert.equal(edges.topology, "line-list");
  assert.equal(disks.label, "Collider overlay disks");
  assert.equal(disks.topology, "triangle-list");
  for (const pipeline of [edges, disks]) {
    assert.equal(pipeline.entry, "fragment_main");
    assert.equal(pipeline.format, "rgba8unorm-srgb");
    assert.equal(pipeline.depthStencil, undefined);
    assert.equal(pipeline.vertex.buffers[0].arrayStride, 24);
    assert.deepEqual(Array.from(pipeline.vertex.buffers[0].attributes, (attribute) => [
      attribute.shaderLocation, attribute.offset, attribute.format,
    ]), [[0, 0, "float32x2"], [1, 8, "float32x4"]]);
    for (const component of ["color", "alpha"]) {
      const blend = pipeline.blend[component];
      assert.equal(blend.srcFactor, "one");
      assert.equal(blend.dstFactor, "one-minus-src-alpha");
      assert.equal(blend.operation, "add");
    }
  }
  assert.equal(gpu.shaderModules.length, 1);
  assert.match(gpu.shaderModules[0].code, /input\.color\.rgb \* input\.color\.a/);
  assert.equal(gpu.colliderIndexUploads.length, 1);

  // Reversing the list changes draw order and vertex contents without new pipelines or buffers.
  view.setColliderOverlays2d(identity, [second, first]);
  view.draw();
  assert.deepEqual(gpu.draws.slice(-2), [["triangle-list", 192], ["line-list", 8]]);
  assert.equal(gpu.pipelines.length, 2);
  assert.equal(gpu.colliderIndexUploads.length, 1);
  assert.equal(gpu.buffers.filter((buffer) => buffer.label === "Collider overlay vertices").length, 1);
  assert.equal(gpu.colliderVertexUploads.length, 2);
  assert.deepEqual(vertices(gpu.colliderVertexUploads.at(-1))[0], {
    position: [-1, 4], color: [0, 0, 1, 0.5],
  });

  // Reversing two same-topology disks also changes geometry order.
  const red = circle([-0.25, 0], 0.3, [1, 0, 0, 0.5]);
  const blue = circle([0.25, 0], 0.3, [0, 0, 1, 0.5]);
  view.setColliderOverlays2d(identity, [red, blue]);
  view.draw();
  assert.deepEqual(vertices(gpu.colliderVertexUploads.at(-1))[0].color, [1, 0, 0, 0.5]);
  view.setColliderOverlays2d(identity, [blue, red]);
  view.draw();
  assert.deepEqual(vertices(gpu.colliderVertexUploads.at(-1))[0].color, [0, 0, 1, 0.5]);
  assert.deepEqual(gpu.draws.slice(-2), [["triangle-list", 192], ["triangle-list", 192]]);

  // A camera-only update rewrites the transform uniform, not the prepared geometry.
  const vertexWrites = gpu.colliderVertexUploads.length;
  const indexWrites = gpu.colliderIndexUploads.length;
  const pipelineCount = gpu.pipelines.length;
  view.setColliderOverlays2d([[1, 0], [0, 1], [0.25, -0.5]], [blue, red]);
  view.draw();
  assert.equal(gpu.colliderVertexUploads.length, vertexWrites);
  assert.equal(gpu.colliderIndexUploads.length, indexWrites);
  assert.equal(gpu.pipelines.length, pipelineCount);
  assert.deepEqual(gpu.transforms.at(-1).slice(8, 10), [0.25, -0.5]);

  // Zero-size suspension keeps the state and draws the last valid update after restore.
  view.setSceneClip({ origin: [8, 8], size: [48, 48] });
  view.draw();
  assert.deepEqual(gpu.scissors.at(-1), [8, 8, 48, 48]);
  view.resize(0, 64);
  const suspendedDraws = gpu.draws.length;
  view.setColliderOverlays2d(identity, [bounds()]);
  view.draw();
  assert.equal(gpu.draws.length, suspendedDraws);
  view.resize(128, 64);
  view.draw();
  assert.equal(gpu.draws.length, suspendedDraws + 1);
  assert.deepEqual(gpu.draws.at(-1), ["line-list", 8]);
  assert.equal(gpu.colliderIndexUploads.length, indexWrites);
});

test("collider overlays reject malformed JS and float32 values atomically", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  const valid = bounds([0, 0], [4, 4], [0, 1, 0, 0.5]);
  view.setColliderOverlays2d(identity, [valid, circle([2, 0], 0.5, [1, 0, 0, 1])]);
  view.draw();
  const vertexWrites = gpu.colliderVertexUploads.length;
  const drawCount = gpu.draws.length;
  const pipelines = gpu.pipelines.length;

  const invalidTransform = [[1, 0], [0, 1], [0, NaN]];
  const invalidLists = [
    null,
    {},
    [null],
    [valid, { shape: "box", center: [0, 0], size: [1, 1], color: [1, 1, 1, 1] }],
    [valid, { ...valid, center: [0, Infinity] }],
    [valid, { ...valid, center: [1e40, 0] }],
    [valid, { ...valid, size: [0, 1] }],
    [valid, { ...valid, size: [1, -1] }],
    [valid, { ...valid, size: [1e-50, 1] }],
    [valid, { ...valid, color: [1, 0, 0] }],
    [valid, { ...valid, color: [1, 0, 0, 1.1] }],
    [valid, { ...valid, color: [1, NaN, 0, 1] }],
    [valid, { ...valid, color: [1, 0, 0, 1e40] }],
    [valid, circle([0, 0], 0, [1, 0, 0, 1])],
    [valid, circle([0, 0], -1, [1, 0, 0, 1])],
    [valid, circle([0, 0], 1e40, [1, 0, 0, 1])],
    [valid, circle([0, 0], NaN, [1, 0, 0, 1])],
    [valid, circle([1.7e38, 0], 3e38, [1, 0, 0, 1])],
    Array.from({ length: 257 }, () => circle()),
  ];
  for (const overlays of invalidLists) {
    assert.throws(() => view.setColliderOverlays2d(identity, overlays),
      error("INVALID_COLLIDER_OVERLAY_2D"));
  }
  assert.throws(() => view.setColliderOverlays2d(invalidTransform, [valid]),
    error("INVALID_COLLIDER_OVERLAY_2D"));
  assert.throws(() => view.setColliderOverlays2d(invalidTransform, []),
    error("INVALID_COLLIDER_OVERLAY_2D"));
  // A finite float32 transform whose extreme overflows in Rust rejects through the real Wasm.
  assert.throws(() => view.setColliderOverlays2d([[3e38, 0], [0, 1], [0, 0]], [valid]),
    error("INVALID_COLLIDER_OVERLAY_2D"));
  view.draw();
  assert.equal(gpu.colliderVertexUploads.length, vertexWrites);
  assert.equal(gpu.draws.length, drawCount + 2);
  assert.equal(gpu.pipelines.length, pipelines);

  // A valid empty list clears the overlays while retaining prepared buffers and pipelines.
  const buffers = gpu.buffers.filter((buffer) =>
    buffer.label === "Collider overlay vertices" || buffer.label === "Collider overlay indices");
  view.setColliderOverlays2d(identity, []);
  view.draw();
  assert.equal(gpu.draws.length, drawCount + 2);
  assert.equal(gpu.colliderVertexUploads.length, vertexWrites);
  assert.equal(gpu.pipelines.length, pipelines);
  view.setColliderOverlays2d(identity, [circle()]);
  view.draw();
  assert.equal(gpu.draws.length, drawCount + 3);
  assert.deepEqual(gpu.draws.at(-1), ["triangle-list", 192]);
  assert.equal(gpu.pipelines.length, pipelines);
  assert.deepEqual(gpu.buffers.filter((buffer) =>
    buffer.label === "Collider overlay vertices" || buffer.label === "Collider overlay indices"), buffers);

  view.dispose();
  assert.throws(() => view.setColliderOverlays2d(identity, []), error("VIEW_DISPOSED"));
});
