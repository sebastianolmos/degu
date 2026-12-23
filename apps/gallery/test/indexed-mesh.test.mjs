import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createCamera2d, createCircle, createRectangle, createView, DeguError } from "@degu-gfx/core";
import { build } from "vite";
import catalog from "../../../demos/shared/catalog.json" with { type: "json" };
import { mountRustDemo } from "../../../demos/rust/web/rust-demo.mjs";
import { lessonDom } from "./lesson-dom.mjs";

function recordWebGpu(canvasFormat = "rgba8unorm") {
  const uploads = [];
  const edgeUploads = [];
  const draws = [];
  const vertexUploads = [];
  const inspectionUploads = [];
  const transforms = [];
  const drawTransforms = [];
  const drawBindings = [];
  const configurations = [];
  const attachmentFormats = [];
  const clearColors = [];
  const pipelineFormats = [];
  const scissors = [];
  const overlays = [];
  const textureUploads = [];
  const textureBindings = [];
  const uvScales = [];
  let topology;
  let boundVertex;
  let boundIndex;
  let boundTransform;
  const queue = {
    writeBuffer(buffer, _offset, bytes) {
      if (buffer.label === "Triangle indices" || buffer.label === "Triangle edge indices") {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const indices = Array.from({ length: bytes.byteLength / 4 }, (_, i) => payload.getUint32(i * 4, true));
        (buffer.label === "Triangle indices" ? uploads : edgeUploads).push(indices);
      }
      if (buffer.label === "Vertex colors and positions" || buffer.label === "2D transform") {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const values = Array.from({ length: bytes.byteLength / 4 }, (_, i) => payload.getFloat32(i * 4, true));
        (buffer.label === "2D transform" ? transforms : vertexUploads).push(values);
        if (buffer.label === "2D transform") buffer.transform = values;
        else buffer.vertices = values;
      }
      if (buffer.label === "Inspection vertices") {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        inspectionUploads.push(Array.from({ length: bytes.byteLength / 4 },
          (_, i) => payload.getFloat32(i * 4, true)));
      }
      if (buffer.label === "Texture UV scale") {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        uvScales.push([payload.getFloat32(0, true), payload.getFloat32(4, true)]);
      }
    },
    writeTexture({ texture }, bytes) {
      if (texture.label === "Texture image") textureUploads.push(Uint8Array.from(bytes));
    },
    submit() {},
  };
  const pass = {
    setScissorRect(...rect) {
      scissors.push(rect);
    },
    setPipeline(pipeline) {
      topology = pipeline.topology;
    },
    setVertexBuffer(_slot, buffer) {
      boundVertex = buffer;
    },
    setBindGroup(slot, group) {
      if (slot === 1) {
        if (group) textureBindings.push(group.entries.map((entry) => entry.resource));
        return;
      }
      assert.equal(slot, 0);
      assert.equal(group.entries[0].resource.buffer.label, "2D transform");
      boundTransform = group.entries[0].resource.buffer;
    },
    setIndexBuffer(buffer, format) {
      assert.equal(format, "uint32");
      if (boundVertex.label === "Textured vertices") {
        assert.equal(buffer.label, "Textured triangle indices");
      } else {
        assert.equal(buffer.label, topology === "line-list" ? "Triangle edge indices" : "Triangle indices");
      }
      boundIndex = buffer;
    },
    drawIndexed(count) {
      draws.push([topology, count]);
      drawTransforms.push(boundTransform.transform);
      drawBindings.push({ vertex: boundVertex, index: boundIndex, uniform: boundTransform });
    },
    draw(count) {
      draws.push([topology, count]);
      drawTransforms.push(boundTransform.transform);
    },
    end() {},
  };
  const device = {
    queue,
    limits: { maxTextureDimension2D: 8192, maxBufferSize: 268435456 },
    lost: new Promise(() => {}),
    createBuffer: ({ label, size, usage, mappedAtCreation }) => ({
      label, size, usage, destroy() {},
      ...(mappedAtCreation ? { getMappedRange: () => new ArrayBuffer(size), unmap() {} } : {}),
    }),
    createTexture: ({ label }) => ({ label, createView: (descriptor) => descriptor ?? {}, destroy() {} }),
    createSampler: (descriptor) => descriptor,
    createBindGroupLayout: (descriptor) => descriptor,
    createBindGroup: (descriptor) => descriptor,
    createPipelineLayout: (descriptor) => descriptor,
    createShaderModule: () => ({}),
    createRenderPipeline: ({ primitive, fragment }) => {
      pipelineFormats.push(fragment.targets[0].format);
      return { topology: primitive.topology };
    },
    createCommandEncoder: () => ({
      label: "",
      beginRenderPass({ label, colorAttachments: [attachment] }) {
        if (label === "Controls") {
          assert.equal(attachment.loadOp, "load");
          assert.match(attachment.view.format, /srgb$/);
          return {
            setViewport() {}, setPipeline() {}, setBindGroup() {}, setScissorRect() {},
            setVertexBuffer() {}, setIndexBuffer() {}, end() {},
            drawIndexed(count) { overlays.push(count); },
          };
        }
        attachmentFormats.push(attachment.view.format);
        clearColors.push(attachment.clearValue);
        return pass;
      },
      finish: () => ({}),
    }),
  };
  const context = {
    configure(config) { configurations.push(config); },
    getCurrentTexture: () => ({ createView: ({ format }) => ({ format }) }),
  };
  const canvas = { getContext: () => context };
  globalThis.Window = class Window {};
  globalThis.document = {};
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => canvasFormat,
      },
    },
  });
  globalThis.fetch = async (url) => new Response(await readFile(url), {
    headers: { "Content-Type": "application/wasm" },
  });
  return { canvas, uploads, edgeUploads, draws, vertexUploads, inspectionUploads, transforms, drawTransforms, drawBindings,
    configurations, attachmentFormats, pipelineFormats, clearColors, scissors, overlays,
    textureUploads, textureBindings, uvScales };
}

test("the public texture view preserves the latest image, sampling and RGB replacement", async (t) => {
  const { canvas, draws, drawBindings, textureUploads, textureBindings, uvScales } = recordWebGpu();
  const view = await createView(canvas, [0, 0, 0, 1]);
  t.after(() => view.dispose());
  view.resize(64, 64);
  const mesh = {
    vertices: [
      { position: [-1, 1], uv: [0, 0] },
      { position: [-1, -1], uv: [0, 1] },
      { position: [1, -1], uv: [1, 1] },
      { position: [1, 1], uv: [1, 0] },
    ],
    indices: [0, 1, 2, 0, 2, 3],
  };
  const rgb = {
    colors: [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]],
    diagonal: "top-left-to-bottom-right",
  };
  const asset = (ext) => readFile(new URL(`../../../demos/shared/textures/texture-sampling.${ext}`, import.meta.url));
  const png = await asset("png");
  const jpg = await asset("jpg");
  const getPixel = (bytes, x, y) => Array.from(bytes.subarray((y * 32 + x) * 4, (y * 32 + x + 1) * 4));
  view.setIndexedMesh(rgb);
  const slow = Promise.withResolvers();
  const old = view.loadTexture(mesh, () => slow.promise);
  view.draw();
  assert.equal(drawBindings.at(-1).vertex.label, "Vertex colors and positions");
  assert.equal(await view.loadTexture(mesh, () => Promise.resolve(png)), true);
  slow.resolve(jpg);
  assert.equal(await old, false);
  view.draw();
  assert.deepEqual(draws.at(-1), ["triangle-list", 6]);
  assert.equal(drawBindings.at(-1).vertex.label, "Textured vertices");
  assert.deepEqual(getPixel(textureUploads[0], 3, 3), [247, 72, 78, 255]);
  assert.deepEqual(getPixel(textureUploads[0], 25, 25), [255, 217, 64, 255]);
  assert.equal(textureUploads.length, 1);
  assert.equal(textureBindings.at(-1)[0].format, "rgba8unorm-srgb");
  assert.deepEqual(uvScales.at(-1), [1, 1]);
  view.setTextureSampling({ address: "repeat", filter: "linear" });
  view.setTextureColorSpace("linear");
  view.setTextureUvScale([2, 0.5]);
  assert.throws(() => view.setTextureUvScale(["2", 1]), { code: "INVALID_TEXTURE_UV_SCALE" });
  view.draw();
  const [image, sampler] = textureBindings.at(-1);
  assert.equal(image.format, undefined);
  assert.equal(sampler.addressModeU, "repeat");
  assert.equal(sampler.addressModeV, "repeat");
  assert.equal(sampler.magFilter, "linear");
  assert.equal(sampler.minFilter, "linear");
  assert.deepEqual(uvScales.at(-1), [2, 0.5]);
  assert.equal(textureUploads.length, 1);

  assert.equal(await view.loadTexture(mesh, jpg), true);
  assert.equal(getPixel(textureUploads[1], 15, 15)[3], 255);
  assert.ok(getPixel(textureUploads[1], 3, 3)[0] > 210);
  await assert.rejects(view.loadTexture(mesh, new Uint8Array([0])), { code: "INVALID_TEXTURE" });
  await assert.rejects(view.loadTexture({ ...mesh, indices: [0, -1, 2] }, png), { code: "INVALID_INDEXED_MESH" });
  await assert.rejects(view.loadTexture(mesh, async () => { throw new Error("missing"); }),
    { code: "TEXTURE_LOAD_FAILED" });
  view.draw();
  assert.equal(drawBindings.at(-1).vertex.label, "Textured vertices");
  assert.equal(textureUploads.length, 2);
  const replaced = Promise.withResolvers();
  const superseded = view.loadTexture(mesh, () => replaced.promise);
  view.setIndexedMesh(rgb);
  replaced.reject(new Error("stale source"));
  assert.equal(await superseded, false);
  view.draw();
  assert.equal(drawBindings.at(-1).vertex.label, "Vertex colors and positions");

  const closing = Promise.withResolvers();
  const afterClose = view.loadTexture(mesh, () => closing.promise);
  view.dispose();
  closing.resolve(png);
  assert.equal(await afterClose, false);
  await assert.rejects(view.loadTexture(mesh, png), { code: "VIEW_DISPOSED" });
  assert.equal(textureUploads.length, 2);
});

test("the public camera and clip keep cursor zoom and world draws aligned", async (t) => {
  const { canvas, draws, scissors } = recordWebGpu();
  const camera = await createCamera2d([600, 900]);
  const pose = { center: [75, -40], zoom: 1 };
  const view = await createView(canvas, [0, 0, 0, 1]);
  t.after(() => view.dispose());
  view.resize(961, 600);
  assert.equal(camera.frame([0, 600], pose), undefined);
  const frame = camera.frame(view.drawableSize(), pose);
  t.after(() => frame.dispose());
  assert.deepEqual(frame.clipRect, { origin: [280, 0], size: [400, 600] });
  const anchor = [600.5, 150];
  const world = frame.pixelToWorld(anchor);
  assert.deepEqual(world, [255, 185]);
  const next = camera.frame(view.drawableSize(), frame.zoomAt(anchor, 2));
  t.after(() => next.dispose());
  assert.deepEqual(next.worldToPixel(world), anchor);
  assert.deepEqual(next.clipRect, frame.clipRect);

  const invalidCamera = (error) => error instanceof DeguError && error.code === "INVALID_CAMERA_2D";
  assert.throws(() => next.pixelToWorld([NaN, 2]), invalidCamera);
  assert.throws(() => next.zoomAt(anchor, Number.MIN_VALUE), invalidCamera);
  assert.throws(() => camera.frame([-1, 600], pose), invalidCamera);
  assert.throws(() => camera.frame([961, 600], { center: [1e100, 0], zoom: 1 }), invalidCamera);
  next.dispose();
  assert.throws(() => next.worldToPixel(world), { code: "CAMERA_FRAME_DISPOSED" });

  view.setTriangle({ colors: [[1, 0, 0], [1, 0, 0], [1, 0, 0]] });
  view.setTransform2d(frame.worldToClip);
  view.draw();
  assert.deepEqual(scissors, []);
  view.setSceneClip(frame.clipRect);
  view.draw();
  assert.deepEqual(scissors.at(-1), [280, 0, 400, 600]);
  for (const invalid of [
    { origin: [0, 0], size: [0, 1] },
    { origin: [0xffffffff, 0], size: [1, 1] },
    { origin: [0.5, 0], size: [1, 1] },
  ]) {
    assert.throws(() => view.setSceneClip(invalid), { code: "INVALID_SCENE_CLIP" });
  }
  view.resize(320, 100);
  view.draw();
  assert.deepEqual(scissors.at(-1), [280, 0, 40, 100]);
  view.resize(256, 100);
  const before = draws.length;
  view.draw();
  assert.equal(draws.length, before);
  view.setSceneClip(null);
  view.draw();
  assert.equal(draws.length, before + 1);

  view.setGuideMesh({
    vertices: [[-1, -1], [1, -1], [0, 1]].map((position) => ({ position, color: [1, 1, 1] })),
    indices: [0, 1, 2],
  });
  view.resize(961, 600);
  view.setSceneClip(frame.clipRect);
  view.draw();
  assert.deepEqual(scissors.slice(-2), [[280, 0, 400, 600], [0, 0, 961, 600]]);
  view.resize(256, 100);
  const beforeGuideOnly = draws.length;
  view.draw();
  assert.equal(draws.length, beforeGuideOnly + 1);
});

test("2D inspection keeps world lines fixed while local axes share the main pose", async (t) => {
  const { canvas, draws, drawTransforms, inspectionUploads } = recordWebGpu();
  const view = await createView(canvas, [0, 0, 0, 1]);
  t.after(() => view.dispose());
  const worldToClip = [[0.5, 0], [0, 1], [0, 0]];
  const options = {
    localAxes: true, worldAxes: true, axisLength: 0.5,
    grid: { halfExtent: 1, spacing: 0.5 }, worldToClip,
  };
  const worldUniform = [0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];
  view.resize(0xffffffff, 0);
  assert.deepEqual(view.drawableSize(), [8192, 0]);
  view.resize(128, 64);
  view.draw();
  assert.deepEqual(draws, []);
  assert.deepEqual(inspectionUploads, []);

  view.setInspection2d(options);
  view.draw();
  assert.deepEqual(draws, [["line-list", 20], ["line-list", 4]]);
  assert.deepEqual(drawTransforms, [worldUniform, worldUniform]);
  assert.deepEqual(inspectionUploads[0].slice(0, 10), [-1, -1, 1, 1, 1, -1, 1, 1, 1, 1]);
  assert.deepEqual(inspectionUploads[1], [
    0, 0, 1, 0, 0, 0.5, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0.5, 0, 1, 0,
  ]);

  view.setTriangle({ colors: [[0, 0, 1], [0, 0, 1], [0, 0, 1]] });
  view.setTransform2d([[0.5, 0], [0, 1], [0.25, -0.25]]);
  view.draw();
  assert.deepEqual(draws.slice(-4), [
    ["line-list", 20], ["triangle-list", 3], ["line-list", 4], ["line-list", 4],
  ]);
  const movedUniform = [0, 1, 0, 0, -0.5, 0, 0, 0, 0.5, 0.25, 0, 1];
  view.setTransform2d([[0, 1], [-0.5, 0], [0.5, 0.25]]);
  view.draw();
  assert.deepEqual(drawTransforms.slice(-4), [worldUniform, movedUniform, worldUniform, movedUniform]);
  assert.equal(inspectionUploads.length, 2);

  for (const invalid of [
    { ...options, axisLength: Number.MIN_VALUE },
    { ...options, grid: { halfExtent: 1, spacing: 0.000001 } },
    { ...options, grid: { halfExtent: 1 } },
    { ...options, worldToClip: [[1, 0], [0, 1], [Infinity, 0]] },
    { ...options, localAxes: "false" },
  ]) {
    assert.throws(() => view.setInspection2d(invalid),
      (error) => error instanceof DeguError && error.code === "INVALID_INSPECTION_2D");
  }
  view.draw();
  assert.deepEqual(drawTransforms.slice(-4), [worldUniform, movedUniform, worldUniform, movedUniform]);
  assert.equal(inspectionUploads.length, 2);

  view.resize(0, 64);
  const drawCount = draws.length;
  view.setInspection2d({ ...options, localAxes: false, axisLength: 0.75,
    grid: { halfExtent: 1, spacing: 0.25 } });
  view.draw();
  assert.equal(draws.length, drawCount);
  assert.equal(inspectionUploads.length, 2);
  view.resize(128, 64);
  view.draw();
  assert.deepEqual(draws.slice(drawCount), [["line-list", 36], ["triangle-list", 3], ["line-list", 4]]);
  assert.deepEqual(drawTransforms.slice(-3), [worldUniform, movedUniform, worldUniform]);
  assert.equal(inspectionUploads[3][5], 0.75);

  view.setInspection2d({ localAxes: true });
  view.setTriangleDisplayOverride("lines");
  view.draw();
  assert.deepEqual(draws.slice(-2), [["line-list", 6], ["line-list", 4]]);
  assert.deepEqual(drawTransforms.slice(-2), [movedUniform, movedUniform]);
  view.setInspection2d(null);
  const clearedAt = draws.length;
  const uploadedBefore = inspectionUploads.length;
  view.draw();
  assert.deepEqual(draws.slice(clearedAt), [["line-list", 6]]);
  assert.equal(inspectionUploads.length, uploadedBefore);
});

test("the public view shares two mesh uploads across four independent placements", async (t) => {
  const { canvas, draws, uploads, edgeUploads, vertexUploads, transforms, drawTransforms, drawBindings } = recordWebGpu();
  const view = await createView(canvas, [0, 0, 0, 1]);
  const other = await createView(canvas, [0, 0, 0, 1]);
  t.after(() => {
    view.dispose();
    other.dispose();
  });
  const square = await createCircle({ radius: 0.2, sides: 4, color: [1, 0, 0] });
  const hexagon = await createCircle({ radius: 0.2, sides: 6, color: [0, 1, 0] });
  const first = view.registerMesh(square);
  const second = view.registerMesh(hexagon);
  const pose = (x, y, a = 1, b = 0, c = 0, d = 1) => [[a, b], [c, d], [x, y]];
  assert.throws(() => view.registerMesh({ ...square, indices: [0, 1, 1.5] }), { code: "INVALID_INDEXED_MESH" });
  assert.throws(() => other.addPlacement(first, pose(0, 0)), { code: "INVALID_MESH_ID" });
  const left = view.addPlacement(first, pose(-0.5, 0.5));
  const right = view.addPlacement(first, pose(0.5, 0.5));
  const lowerLeft = view.addPlacement(second, pose(-0.5, -0.5));
  const lowerRight = view.addPlacement(second, pose(0.5, -0.5));
  assert.throws(() => other.removePlacement(left), { code: "INVALID_PLACEMENT_ID" });
  assert.throws(() => view.releaseMesh(first), { code: "MESH_IN_USE" });
  assert.throws(() => view.setPlacementTransform2d(left, pose(0, 0, 1e40)), { code: "INVALID_TRANSFORM_2D" });

  view.resize(64, 64);
  view.draw();
  assert.deepEqual(draws, [["triangle-list", 12], ["triangle-list", 12], ["triangle-list", 18], ["triangle-list", 18]]);
  assert.equal(vertexUploads.length, 2);
  assert.deepEqual(uploads, [square.indices, hexagon.indices]);
  const firstFrame = drawBindings.slice();
  for (const key of ["vertex", "index"]) {
    assert.equal(firstFrame[0][key], firstFrame[1][key]);
    assert.equal(firstFrame[2][key], firstFrame[3][key]);
    assert.notEqual(firstFrame[0][key], firstFrame[2][key]);
  }
  assert.equal(new Set(firstFrame.map(({ uniform }) => uniform)).size, 4);
  assert.deepEqual(drawTransforms.map((columns) => columns.slice(8, 10)),
    [[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]]);

  view.resize(0, 64);
  view.setPlacementTransform2d(right, pose(0.5, 0.5, 0.5, 0, 0, 0.75));
  view.setPlacementTransform2d(lowerLeft, pose(-0.5, -0.5, 0, 1, -1, 0));
  view.setPlacementTransform2d(lowerRight, pose(0.5, -0.5, 1, 0, 0.25, 1));
  view.draw();
  assert.equal(draws.length, 4);
  view.resize(64, 64);
  view.draw();
  assert.equal(vertexUploads.length, 2);
  assert.equal(uploads.length, 2);
  assert.equal(transforms.length, 7);
  for (const [i, bindings] of drawBindings.slice(4).entries()) {
    assert.equal(bindings.vertex, firstFrame[i].vertex);
    assert.equal(bindings.index, firstFrame[i].index);
    assert.equal(bindings.uniform, firstFrame[i].uniform);
  }
  assert.equal(drawTransforms[0], drawTransforms[4]);
  assert.deepEqual(drawTransforms.slice(5).map((columns) => [columns[0], columns[1], columns[4], columns[5]]),
    [[0.5, 0, 0, 0.75], [0, 1, -1, 0], [1, 0, 0.25, 1]]);

  view.setTriangleDisplayOverride("lines");
  view.draw();
  assert.deepEqual(draws.slice(-4), [["line-list", 24], ["line-list", 24], ["line-list", 36], ["line-list", 36]]);
  assert.equal(edgeUploads.length, 2);
  view.setTriangleDisplayOverride(null);
  view.setIndexedMesh(square);
  view.setTransform2d(pose(0.25, 0));
  view.setGuideMesh(hexagon);
  view.draw();
  assert.deepEqual(drawTransforms.slice(-6).map((columns) => columns.slice(8, 10)),
    [[0.25, 0], [-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5], [0, 0]]);
  assert.ok(draws.slice(-6).every(([topology]) => topology === "triangle-list"));

  view.removePlacement(left);
  assert.throws(() => view.setPlacementTransform2d(left, pose(0, 0)), { code: "INVALID_PLACEMENT_ID" });
  assert.throws(() => view.releaseMesh(first), { code: "MESH_IN_USE" });
  view.removePlacement(right);
  const reused = view.addPlacement(first, pose(0, 0));
  assert.notEqual(reused, left);
  view.removePlacement(reused);
  view.releaseMesh(first);
  assert.throws(() => view.addPlacement(first, pose(0, 0)), { code: "INVALID_MESH_ID" });
  view.dispose();
  assert.throws(() => view.removePlacement(lowerLeft), { code: "VIEW_DISPOSED" });
});

test("both web clients submit indexed fills and edges and preserve them after rejection", async () => {
  const { canvas, uploads, edgeUploads, draws, transforms } = recordWebGpu();
  const view = await createView(canvas, [0, 0, 0, 1]);
  const data = JSON.parse(await readFile(new URL("../../../demos/shared/indexed-quad.json", import.meta.url)));
  const vertices = data.positions.map((position, i) => ({ position, color: data.colors[i] }));
  const [first, alternate] = data.indices;
  view.resize(64, 64);
  view.setIndexedMesh({ colors: data.colors, diagonal: "top-left-to-bottom-right" });
  view.draw();
  view.setIndexedMesh({ vertices, indices: alternate });
  view.draw();

  // Uint32Array would silently turn some of these into valid vertex references.
  for (const index of [4, 0x100000000, -1, 0.5, NaN]) {
    assert.throws(() => view.setIndexedMesh({ vertices, indices: [0, 1, index] }),
      (error) => error instanceof DeguError && error.code === "INVALID_INDEXED_MESH");
  }
  view.draw();
  view.dispose();

  const demo = await mountRustDemo(canvas, "indexed-quad");
  demo.draw(64, 64);
  demo.setQuadGeometry(true, true);
  demo.draw(64, 64);
  assert.match(demo.tryInvalidIndex(), /Index 4 at offset 5 is outside the range 0\.\.4/);
  demo.draw(64, 64);
  demo.dispose();

  assert.deepEqual(uploads, [first, alternate, first, alternate]);
  const fill = ["triangle-list", 6];
  const lines = ["line-list", 12];
  assert.deepEqual(draws, Array(6).fill(fill));
  assert.deepEqual(edgeUploads, []);
  assert.deepEqual(transforms, Array(2).fill([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]));

  const edgesView = await createView(canvas, [0, 0, 0, 1]);
  const rustEdges = await mountRustDemo(canvas, "triangle-edges");
  const typeScriptEdges = {
    setQuadGeometry(explicit, swap) {
      edgesView.setIndexedMesh(explicit
        ? { vertices, indices: swap ? alternate : first }
        : { colors: data.colors, diagonal: "top-left-to-bottom-right" });
    },
    setTriangleDisplay: (mode) => edgesView.setTriangleDisplay(mode),
    tryInvalidIndex() {
      assert.throws(() => edgesView.setIndexedMesh({ vertices, indices: [0, 1, 4] }),
        (error) => error instanceof DeguError && error.code === "INVALID_INDEXED_MESH");
    },
    draw(width, height) {
      edgesView.resize(width, height);
      edgesView.draw();
    },
    dispose: () => edgesView.dispose(),
  };
  for (const client of [typeScriptEdges, rustEdges]) {
    draws.length = 0;
    edgeUploads.length = 0;
    client.setQuadGeometry(false, false);
    client.draw(64, 64);
    client.setTriangleDisplay("lines");
    client.draw(64, 64);
    client.draw(0, 64);
    client.setQuadGeometry(true, true);
    client.setTriangleDisplay("overlay");
    client.draw(0, 64);
    assert.deepEqual(draws, [fill, lines]);
    client.draw(64, 64);
    if (client === rustEdges) {
      assert.match(client.tryInvalidIndex(), /Index 4 at offset 5/);
      assert.throws(() => client.setTriangleDisplay("invalid"), /Expected fill, lines or overlay/);
    } else {
      client.tryInvalidIndex();
      assert.throws(() => client.setTriangleDisplay("invalid"),
        (error) => error instanceof DeguError && error.code === "INVALID_TRIANGLE_DISPLAY");
    }
    client.draw(64, 64);
    client.setTriangleDisplay("fill");
    client.draw(64, 64);
    client.dispose();

    assert.deepEqual(draws, [fill, lines, fill, lines, fill, lines, fill]);
    assert.deepEqual(edgeUploads, [
      [0, 1, 1, 2, 2, 0, 0, 2, 2, 3, 3, 0],
      [0, 1, 1, 3, 3, 0, 1, 2, 2, 3, 3, 1],
    ]);
  }
});

async function loadTypeScriptScene(key) {
  // Compile the real TypeScript entry even on supported Node versions without type stripping.
  const [{ output }] = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(import.meta.resolve(key ? `@degu-gfx/demo-typescript/${key}` : "@degu-gfx/demo-typescript")),
        formats: ["es"],
      },
      rollupOptions: {
        external: ["@degu-gfx/core"],
        output: { paths: { "@degu-gfx/core": import.meta.resolve("@degu-gfx/core") } },
      },
    },
  });
  return import(`data:text/javascript,${encodeURIComponent(output[0].code)}`);
}

test("every browser lesson draws through its direct links and reopens with its initial state", async (t) => {
  const rustDemo = new URL("../../../demos/rust/web/rust-demo.mjs", import.meta.url);
  const [{ output }] = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: { entry: fileURLToPath(new URL("../main.mjs", import.meta.url)), formats: ["es"] },
      rollupOptions: {
        external: (id) => id === "@degu-gfx/core" || id.endsWith("/rust-demo.mjs"),
        makeAbsoluteExternalsRelative: false,
        output: {
          entryFileNames: "gallery.mjs",
          chunkFileNames: "[name]-[hash].mjs",
          paths: (id) => id === "@degu-gfx/core" ? import.meta.resolve(id) : rustDemo.href,
        },
      },
    },
  });
  const directory = await mkdtemp(join(tmpdir(), "degu-gallery-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await Promise.all(output.filter(({ type }) => type === "chunk")
    .map(({ fileName, code }) => writeFile(join(directory, fileName), code)));
  const gallery = pathToFileURL(join(directory, "gallery.mjs")).href;
  const standalone = new URL("../../../demos/rust/web/main.mjs", import.meta.url).href;
  const gpu = recordWebGpu();
  const fetchModule = globalThis.fetch;
  const textureRequests = [];
  const serveTexture = ({ source }) => new Response(source);
  let fetchTexture = serveTexture;
  globalThis.fetch = async (url, options) => {
    const path = new URL(url, "https://example.test/degu/gallery/").pathname;
    const name = path.split("/").at(-1);
    if (/^texture-sampling(?:-[\w-]+)?\.(png|jpg)$/.test(name)) {
      const asset = output.find(({ fileName }) => fileName.split("/").at(-1) === name);
      assert.equal(asset?.type, "asset", path);
      textureRequests.push({ name, signal: options.signal });
      return fetchTexture(asset);
    }
    return fetchModule(url);
  };
  for (const { key, title, clients } of catalog) {
    for (const [mode, client, entry] of [
      ["rust", "rust-wasm", gallery],
      ["typescript", "typescript", gallery],
      [null, "rust-wasm", standalone],
    ]) {
      if (!clients.includes(client)) continue;
      const { canvas, before, after, status, frames } = lessonDom(gpu.canvas);
      const search = new URLSearchParams({ scene: key });
      if (mode) search.set("mode", mode);
      window.location = { search: `?${search}` };
      const open = (visit) => import(`${entry}#${search}&visit=${visit}`);
      const frame = (time, message = "") => {
        assert.equal(frames.size, 1, `${search}: ${status.textContent}`);
        const [[id, draw]] = frames;
        frames.delete(id);
        draw(time);
        assert.equal(status.textContent, message, String(search));
      };

      const rect = { left: 16, top: 80, width: 160, height: 128 };
      if (key === "orthographic-view") Object.assign(rect, { width: 960, height: 600 });
      if (key === "minimal-inspector") Object.assign(rect, { width: 640, height: 480 });
      if (["input-recovery", "orthographic-view", "minimal-inspector", "independent-clocks"].includes(key)) {
        canvas.getBoundingClientRect = () => rect;
      }
      await open(1);
      assert.equal(document.title, `DEGU | ${title}`);
      const firstPass = gpu.clearColors.length;
      const firstDraw = gpu.drawTransforms.length;
      const firstOverlay = gpu.overlays.length;
      frame(100);
      assert.equal(gpu.clearColors.length, firstPass + 1, String(search));
      const animated = ["pivot", "four-clocks", "independent-clocks"].includes(key);
      assert.equal(frames.size, animated ? 1 : 0);
      const hasExtent = ["surface-clear", "rgb-triangle", "indexed-quad", "triangle-edges"].includes(key);
      const extent = before.querySelector("#extent");
      assert.equal(Boolean(extent), hasExtent);
      assert.equal(Boolean(before.querySelector("#triangle-display")), key === "triangle-edges");

      if (extent) {
        if (key === "rgb-triangle") {
          const original = gpu.vertexUploads.at(-1);
          before.querySelectorAll("[data-vertex]")[0].dispatchEvent(new Event("click"));
          frame(120);
          assert.notDeepEqual(gpu.vertexUploads.at(-1), original, String(search));
        }
        const passes = gpu.clearColors.length;
        extent.value = "width";
        extent.dispatchEvent(new Event("change"));
        frame(150, "Rendering paused at zero size.");
        assert.equal(gpu.clearColors.length, passes, String(search));
        window.dispatchEvent(new Event("pagehide"));
        await open(2);
        assert.equal(before.querySelector("#extent").value, "canvas");
        frame(10_000);
        assert.equal(gpu.clearColors.length, passes + 1, String(search));
      } else if (key === "input-recovery") {
        const feedback = () => before.querySelector("#input-recovery-state").textContent;
        const emit = (target, type, props) =>
          target.dispatchEvent(Object.assign(new Event(type), props));
        const pointer = (type, x, y) =>
          emit(canvas, type, {
            isPrimary: true, pointerType: "mouse", pointerId: 7, button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: rect.left + x, clientY: rect.top + y,
          });
        const keyEvent = (type, repeat = false) => emit(canvas, type, { code: "ShiftLeft", repeat });
        function center(x, y, message) {
          const [actualX, actualY] = gpu.drawTransforms.at(-1).slice(8, 10);
          assert.ok(Math.abs(actualX - x) < 1e-6, `${search}: x = ${actualX}`);
          assert.ok(Math.abs(actualY - y) < 1e-6, `${search}: y = ${actualY}`);
          assert.equal(feedback(), message, String(search));
        }

        assert.deepEqual(gpu.draws.slice(-2), [["triangle-list", 108], ["triangle-list", 6]]);
        assert.deepEqual(gpu.vertexUploads.slice(-2).map((vertices) => vertices.slice(2, 5)),
          [[0.07, 0.08, 0.09], [0.055, 0.66, 0.55]].map((color) => color.map(Math.fround)));
        center(0, 0, "Waiting · Shift off");
        canvas.focus();
        keyEvent("keydown");
        pointer("pointerdown", 88, 60);
        pointer("pointermove", 104, 44);
        frame(120);
        center(0.2, 0, "Dragging · Shift on");

        emit(window, "blur");
        pointer("pointerup", -30, 40);
        emit(window, "focus");
        keyEvent("keydown", true);
        keyEvent("keyup");
        pointer("pointermove", 115, 30);
        frame(140);
        center(0.2, 0, "Drag cancelled · Shift off");

        pointer("pointerdown", 100, 68);
        pointer("pointermove", 108, 52);
        frame(160);
        center(0.3, 0.25, "Dragging · Shift off");

        rect.top -= 100;
        window.devicePixelRatio = 1.5;
        emit(document, "scroll");
        frame(180);
        center(0.3, 0.25, "Drag cancelled · Shift off");
        pointer("pointerup", -10, 30);
        pointer("pointerdown", 104, 48);
        pointer("pointerup", -10, 30);
        frame(200);
        center(0.3, 0.25, "Drag cancelled · Shift off");

        Object.assign(rect, { width: 128, height: 160 });
        emit(window, "resize");
        pointer("pointerdown", 88, 64);
        pointer("pointermove", 88, 56);
        pointer("pointerup", 88, 56);
        frame(220);
        center(0.375, 0.3, "Waiting · Shift off");
        assert.equal(canvas.attributes.get("tabindex"), "0");
        emit(window, "pagehide");
        await open(2);
        frame(240);
        center(0, 0, "Waiting · Shift off");
      } else if (key === "orthographic-view") {
        await verifyOrthographicLesson(gpu, { canvas, before, rect, frame, open });
      } else if (key === "minimal-inspector") {
        assert.ok(gpu.overlays.length > firstOverlay, "the scene is followed by the egui overlay");
        await verifyInspectorLesson(gpu, { canvas, before, rect, frame, open, firstDraw });
      } else if (key === "independent-clocks") {
        await verifyIndependentClocks(gpu, { after, rect, frame, open, frames });
      } else if (key === "texture-sampling") {
        await verifyTextureSampling(gpu, {
          after, canvas, frame, frames, open, mode, textureRequests,
          interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
        });
      } else if (animated) {
        const initialPose = structuredClone(gpu.drawTransforms.slice(firstDraw));
        frame(150);
        const pause = before.querySelector("#pivot-pause") ?? after.querySelectorAll("[data-clock-pause]")[0];
        pause.dispatchEvent(new Event("click"));
        assert.match(pause.textContent, /^Resume/);
        window.dispatchEvent(new Event("pagehide"));
        assert.equal(frames.size, 0);
        assert.equal(pause.disabled, true);
        await open(2);
        const freshPause = before.querySelector("#pivot-pause") ?? after.querySelectorAll("[data-clock-pause]")[0];
        assert.match(freshPause.textContent, /^(Pause|Freeze)/);
        const reopenedDraw = gpu.drawTransforms.length;
        frame(10_000);
        assert.deepEqual(gpu.drawTransforms.slice(reopenedDraw), initialPose);
        assert.equal(frames.size, 1);
      }
      window.dispatchEvent(new Event("pagehide"));
      assert.equal(frames.size, 0);
    }
  }
});

async function verifyTextureSampling(gpu, {
  after, canvas, frame, frames, open, mode, textureRequests, interceptTexture,
}) {
  const control = (id) => after.querySelector(`#texture-${id}`);
  const status = () => control("load-status").textContent;
  const event = (id, value, type = "change") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const settle = () => new Promise(setImmediate);
  const pixel = (x, y) => {
    const start = (y * 32 + x) * 4;
    return Array.from(gpu.textureUploads.at(-1).subarray(start, start + 4));
  };

  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Vertex colors and positions", "draw the neutral placeholder first");
  await settle();
  assert.equal(status(), "Showing PNG.");
  frame(200);
  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Textured vertices");
  assert.deepEqual(pixel(3, 3), [247, 72, 78, 255]);
  assert.deepEqual(pixel(15, 15), [128, 128, 128, 255]);
  assert.deepEqual(gpu.uvScales.at(-1), [1, 1]);
  const uploadCount = gpu.textureUploads.length;

  event("uv", "0", "input");
  frame(220);
  assert.deepEqual(gpu.uvScales.at(-1), [0, 0]);
  event("uv", "2", "input");
  event("address", "repeat");
  event("filter", "linear");
  event("color", "linear");
  frame(240);
  assert.equal(control("uv-value").textContent, "2.0");
  assert.deepEqual(gpu.uvScales.at(-1), [2, 2]);
  const [image, sampler] = gpu.textureBindings.at(-1);
  assert.equal(image.format, undefined);
  assert.equal(sampler.addressModeU, "repeat");
  assert.equal(sampler.magFilter, "linear");
  assert.equal(gpu.textureUploads.length, uploadCount);

  let size = [256, 128];
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] });
  window.dispatchEvent(new Event("resize"));
  frame(260);
  assert.equal(gpu.drawTransforms.at(-1)[0], 0.5);
  assert.equal(gpu.drawTransforms.at(-1)[5], 1);
  size = [0, 128];
  window.dispatchEvent(new Event("resize"));
  const passes = gpu.clearColors.length;
  frame(280, "Rendering paused at zero size.");
  assert.equal(gpu.clearColors.length, passes);
  size = [128, 256];
  window.dispatchEvent(new Event("resize"));
  frame(300);
  assert.equal(gpu.drawTransforms.at(-1)[0], 1);
  assert.equal(gpu.drawTransforms.at(-1)[5], 0.5);

  if (mode === "typescript") {
    interceptTexture(() => new Response(null, { status: 404 }));
    event("image", "jpeg");
    frame(320);
    await settle();
    assert.equal(status(), "Could not load JPEG. Showing PNG.");
    assert.equal(control("image").value, "png");
    assert.equal(gpu.textureUploads.length, uploadCount);
    interceptTexture();
  }
  event("image", "jpeg");
  frame(340);
  await settle();
  frame(360);
  assert.equal(status(), "Showing JPEG.");
  assert.equal(gpu.textureUploads.length, uploadCount + 1);
  assert.ok(pixel(3, 3)[0] > 210);
  assert.equal(pixel(3, 3)[3], 255);

  if (mode === "typescript") {
    const late = Promise.withResolvers();
    let delayedAsset;
    interceptTexture((asset) => {
      delayedAsset = asset;
      return late.promise;
    });
    event("image", "png");
    frame(380);
    const { signal } = textureRequests.at(-1);
    interceptTexture();
    event("image", "jpeg");
    assert.equal(signal.aborted, true);
    frame(400);
    await settle();
    frame(420);
    const latest = gpu.textureUploads.length;
    late.resolve(new Response(delayedAsset.source));
    await settle();
    assert.equal(gpu.textureUploads.length, latest);
    assert.equal(status(), "Showing JPEG.");
    assert.equal(frames.size, 0);
  }

  control("reset").dispatchEvent(new Event("click"));
  frame(440);
  await settle();
  frame(460);
  assert.equal(status(), "Showing PNG.");
  assert.deepEqual(gpu.uvScales.at(-1), [1, 1]);
  assert.equal(gpu.textureBindings.at(-1)[0].format, "rgba8unorm-srgb");
  assert.equal(gpu.textureBindings.at(-1)[1].addressModeU, "clamp-to-edge");
  assert.equal(gpu.textureBindings.at(-1)[1].magFilter, "nearest");
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(control("image").disabled, true);
  await open(2);
  frame(480);
  await settle();
  frame(500);
  assert.equal(status(), "Showing PNG.");
  assert.equal(control("uv-value").textContent, "1.0");
}

async function verifyIndependentClocks(gpu, { after, rect, frame, open, frames }) {
  const mode = after.querySelector("#clock-step-mode");
  const rate = after.querySelector("#clock-draw-rate");
  const pause = after.querySelector("#clock-pause");
  const metrics = () => after.querySelector("#clock-metrics").textContent;
  const hand = () => gpu.drawTransforms.at(-1);
  const initial = hand();
  function select(control, value) {
    control.value = value;
    control.dispatchEvent(new Event("change"));
  }
  function visibility(hidden) {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  }
  select(mode, "fixed");
  select(rate, "15");
  visibility(true);
  assert.equal(frames.size, 0);
  visibility(false);
  frame(200);
  assert.deepEqual(hand(), initial);
  const passes = gpu.clearColors.length;
  for (let tick = 1; tick <= 120; tick++) frame(200 + tick * 1000 / 120);
  assert.equal(gpu.clearColors.length - passes, 15);
  assert.equal(metrics(), "60.0 steps/s · 15.0 FPS · 66.7 ms/draw · 4 steps last draw");
  assert.ok(Math.abs(hand()[0]) < 1e-6, "the hand has turned a quarter revolution");
  assert.ok(hand()[1] < -2.49);

  const moving = hand();
  pause.dispatchEvent(new Event("click"));
  assert.equal(pause.textContent, "Resume simulation");
  select(mode, "delta");
  select(rate, "30");
  frame(1200);
  for (let tick = 1; tick <= 120; tick++) frame(1200 + tick * 1000 / 120);
  assert.deepEqual(hand(), moving);
  assert.match(metrics(), /^0\.0 steps\/s · 30\.0 FPS · 33\.3 ms\/draw · 0 steps last draw$/);

  pause.dispatchEvent(new Event("click"));
  visibility(true);
  assert.equal(frames.size, 0);
  visibility(false);
  frame(15_000);
  assert.deepEqual(hand(), moving, "hidden time is discarded");
  frame(15_040);
  assert.notDeepEqual(hand(), moving, "simulation resumes from the held pose");
  const resumed = hand();

  const beforeZero = gpu.clearColors.length;
  rect.height = 0;
  window.dispatchEvent(new Event("resize"));
  frame(15_050, "Rendering paused at zero size.");
  assert.equal(gpu.clearColors.length, beforeZero);
  assert.equal(frames.size, 0);
  rect.height = 128;
  window.dispatchEvent(new Event("resize"));
  frame(30_000);
  assert.deepEqual(hand(), resumed, "zero-size time is discarded");

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  assert.ok([mode, rate, pause].every((control) => control.disabled));
  await open(2);
  assert.equal(after.querySelector("#clock-step-mode").value, "delta");
  assert.equal(after.querySelector("#clock-draw-rate").value, "0");
  frame(31_000);
  assert.deepEqual(hand(), initial);
}

async function verifyInspectorLesson(gpu, { canvas, before, rect, frame, open, firstDraw }) {
  const emit = (target, type, props) =>
    target.dispatchEvent(Object.assign(new Event(type), props));
  const pointer = (type, x, y) => emit(canvas, type, {
    isPrimary: true, pointerType: "mouse", pointerId: 7, button: 0,
    buttons: type === "pointerup" ? 0 : 1, clientX: rect.left + x, clientY: rect.top + y,
  });
  const click = (x, y) => {
    pointer("pointerdown", x, y);
    pointer("pointerup", x, y);
  };
  let first = firstDraw;
  function pose() {
    return gpu.drawTransforms.slice(first).map((matrix) => matrix.slice(8, 10).map((value) => value + 0));
  }
  function next(time, message) {
    first = gpu.drawTransforms.length;
    frame(time, message);
    return pose();
  }
  const initial = pose();
  assert.deepEqual(initial, [[0, 0], [0, 0]]);
  const initialTint = gpu.vertexUploads.at(-1).slice(2, 5);

  pointer("pointerdown", 55, 48);
  pointer("pointermove", 330, 220);
  pointer("pointerup", 330, 220);
  const [grid, moved] = next(120);
  assert.deepEqual(grid, initial[0], "a drag beginning in the inspector never moves the camera");
  assert.ok(moved[0] > 0, "the slider updates the object");

  click(60, 64);
  next(125);
  click(130, 170);
  assert.deepEqual(next(130), [grid, moved], "the color picker keeps the camera and position fixed");
  assert.notDeepEqual(gpu.vertexUploads.at(-1).slice(2, 5), initialTint, "the picker recolors the object");
  click(400, 220);
  next(135);

  click(24, 87);
  const beforeWireframe = gpu.draws.length;
  next(140);
  assert.deepEqual(gpu.draws.slice(beforeWireframe), [
    ["line-list", 148], ["triangle-list", 6], ["line-list", 12],
  ]);

  pointer("pointerdown", 350, 215);
  pointer("pointermove", 390, 230);
  pointer("pointerup", 390, 230);
  const [panned] = next(160);
  assert.notDeepEqual(panned, grid, "a fresh scene drag pans the camera");

  const reset = before.querySelector("#inspector-reset");
  reset.dispatchEvent(new Event("click"));
  assert.deepEqual(next(180), [panned, panned]);
  assert.deepEqual(gpu.vertexUploads.at(-1).slice(2, 5), initialTint);
  assert.deepEqual(gpu.draws.at(-1), ["triangle-list", 6], "external reset hides wireframe");

  pointer("pointerdown", 55, 48);
  next(200);
  emit(canvas, "lostpointercapture", { pointerId: 7 });
  pointer("pointermove", 345, 210);
  pointer("pointerup", 345, 210);
  assert.deepEqual(next(220)[0], panned);
  click(60, 123);
  assert.deepEqual(next(230), [panned, panned], "the in-canvas reset preserves the panned camera");

  rect.height = 0;
  emit(window, "resize");
  assert.deepEqual(next(240, "Rendering paused at zero size."), []);
  rect.height = 480;
  emit(window, "resize");
  assert.deepEqual(next(260)[0], panned);

  emit(window, "pagehide");
  assert.equal(reset.disabled, true);
  await open(2);
  assert.deepEqual(next(280), initial);
}

async function verifyOrthographicLesson(gpu, { canvas, before, rect, frame, open }) {
  const emit = (target, type, props) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  const pointer = (type, x, y) => emit(canvas, type, {
    isPrimary: true, pointerType: "mouse", pointerId: 7, button: 0,
    buttons: type === "pointerup" ? 0 : 1, clientX: rect.left + x, clientY: rect.top + y,
  });
  const zoom = (x, y, props = {}) => emit(canvas, "wheel", {
    clientX: rect.left + x, clientY: rect.top + y, deltaY: -1, deltaMode: 1, ...props,
  });
  const grid = () => gpu.drawTransforms.at(-5);
  const gridVertices = () => gpu.drawBindings.at(-5).vertex.vertices;
  const project = ([x, y]) => {
    const transform = grid();
    return [
      (1 + transform[8] + transform[0] * x) * rect.width / 2,
      (1 - transform[9] - transform[5] * y) * rect.height / 2,
    ];
  };
  const assertPoint = (actual, expected) => actual.forEach((value, axis) => {
    assert.ok(Math.abs(value - expected[axis]) < 1e-4, `${actual} should equal ${expected}`);
  });

  assert.deepEqual(gpu.draws.slice(-5), [300, 192, 192, 6, 24].map((count) => ["triangle-list", count]));
  assert.deepEqual(gpu.scissors.slice(-2), [[280, 0, 400, 600], [0, 0, 960, 600]]);
  const initial = grid();
  assert.equal(zoom(540, 270), true, "an unfocused canvas leaves wheel input to the page");
  canvas.focus();
  assert.equal(zoom(100, 300), true, "a margin leaves wheel input to the page");
  assert.equal(zoom(540, 270, { ctrlKey: true }), true, "browser zoom stays available");
  pointer("pointerdown", 100, 300);
  pointer("pointermove", 500, 300);
  pointer("pointerup", 500, 300);
  frame(120);
  assert.deepEqual(grid(), initial);

  pointer("pointerdown", 500, 300);
  pointer("pointermove", 540, 270);
  assert.equal(zoom(540, 270), false, "the focused frame consumes the wheel");
  pointer("pointermove", 560, 260);
  pointer("pointerup", 560, 260);
  frame(140);
  assertPoint(project([30, 0]), [560, 260]);
  assert.ok(Math.abs(grid()[0] / initial[0] - 1.15) < 1e-6);

  pointer("pointerdown", 500, 300);
  emit(window, "blur");
  const moved = grid();
  emit(window, "focus");
  pointer("pointermove", 570, 280);
  pointer("pointerup", -20, 280);
  frame(160);
  assert.deepEqual(grid(), moved);

  pointer("pointerdown", 500, 300);
  frame(170);
  Object.assign(rect, { width: 600, height: 1000, top: -50 });
  window.devicePixelRatio = 1.5;
  emit(document, "scroll");
  emit(window, "resize");
  pointer("pointermove", 530, 320);
  pointer("pointerup", 530, 320);
  frame(180);
  assert.deepEqual(gpu.scissors.slice(-2), [[0, 75, 900, 1350], [0, 0, 900, 1500]]);
  const anchor = project([30, 0]);
  assertPoint(anchor, [420, 440]);
  assert.equal(zoom(...anchor, { deltaY: -40, deltaMode: 0 }), false);
  frame(200);
  assertPoint(project([30, 0]), anchor);
  assert.equal(zoom(300, 25), true, "top margin leaves wheel input to the page");
  const reset = before.querySelector("#orthographic-reset");
  emit(reset, "click");
  frame(220);
  assertPoint(project([0, 0]), [300, 500]);
  assert.ok(Math.abs(grid()[0] - 1 / 300) < 1e-8);

  assert.equal(zoom(330, 400), false);
  emit(canvas, "keydown", { code: "KeyR" });
  emit(canvas, "keyup", { code: "KeyR" });
  frame(240);
  assertPoint(project([0, 0]), [300, 500]);
  assert.ok(Math.abs(grid()[0] - 1 / 300) < 1e-8);

  assert.equal(zoom(330, 400), false);
  frame(260);
  const zoomed = grid();
  Object.assign(rect, { height: 0 });
  emit(window, "resize");
  const passes = gpu.clearColors.length;
  frame(280, "Rendering paused at zero size.");
  assert.equal(gpu.clearColors.length, passes);
  Object.assign(rect, { height: 1000 });
  emit(window, "resize");
  frame(300);
  assert.deepEqual(grid(), zoomed);

  emit(window, "pagehide");
  assert.equal(reset.disabled, true);
  await open(2);
  frame(320);
  assertPoint(project([0, 0]), [300, 500]);
  assert.ok(Math.abs(grid()[0] - 1 / 300) < 1e-8);

  Object.assign(rect, { width: 640, height: 384 });
  window.devicePixelRatio = 1;
  emit(window, "resize");
  canvas.focus();
  assert.equal(zoom(320, 192, { deltaY: 100 }), false);
  frame(340);
  const vertices = gridVertices();
  const xWidth = vertices[30] - vertices[20];
  const yWidth = vertices[1] - vertices[6];
  assertPoint([xWidth * grid()[0] * rect.width / 2, yWidth * grid()[5] * rect.height / 2],
    [1.25, 1.25]);
  assertPoint([(vertices[20] + vertices[30]) / 2, (vertices[1] + vertices[6]) / 2],
    [-1200, -1200]);
  assertPoint([vertices[60] - vertices[20], vertices[41] - vertices[1]], [100, 100]);

  pointer("pointerdown", 320, 192);
  pointer("pointermove", 333, 199);
  pointer("pointerup", 333, 199);
  frame(360);
  assert.equal(gridVertices(), vertices, "panning does not upload the grid again");

  assert.equal(zoom(320, 192, { deltaY: -100 }), false);
  frame(380);
  const zoomedIn = gridVertices();
  assertPoint([zoomedIn[30] - zoomedIn[20], zoomedIn[1] - zoomedIn[6]], [1.25, 1.25]);
}

test("Surface clear submits the same colors after zero-size suspension in both clients", async () => {
  const { mountSurfaceClear } = await loadTypeScriptScene();
  const expected = [{ r: 0, g: 0, b: 1, a: 1 }, { r: 1, g: 0.52, b: 0, a: 1 }];
  for (const mount of [mountSurfaceClear, (canvas) => mountRustDemo(canvas, "surface-clear")]) {
    const { canvas, clearColors, draws } = recordWebGpu();
    const demo = await mount(canvas);
    try {
      demo.draw(64, 64);
      demo.draw(0, 64);
      demo.toggleColor();
      demo.draw(0, 64);
      assert.equal(clearColors.length, 1);
      demo.draw(64, 64);
      assert.deepEqual(clearColors, expected);
      assert.deepEqual(draws, []);
    } finally {
      demo.dispose();
    }
  }
});

test("both web clients render clear and geometry through an sRGB canvas view", async () => {
  const { mountPlanarPrimitives } = await loadTypeScriptScene("planar-primitives");
  for (const base of ["rgba8unorm", "bgra8unorm"]) {
    const srgb = `${base}-srgb`;
    for (const [mount, geometry] of [
      [(canvas) => mountRustDemo(canvas), false],
      [(canvas) => mountRustDemo(canvas, "planar-primitives"), true],
      [(canvas) => createView(canvas, [0.25, 0.25, 0.25, 1]), false],
      [mountPlanarPrimitives, true],
    ]) {
      const { canvas, configurations, attachmentFormats, pipelineFormats } = recordWebGpu(base);
      const demo = await mount(canvas);
      const draw = (width, height) => {
        if ("resize" in demo) demo.resize(width, height);
        demo.draw(width, height);
      };
      try {
        draw(64, 64);
        draw(0, 64);
        draw(96, 64);
        assert.deepEqual(configurations.map(({ format, viewFormats }) => [format, [...viewFormats]]),
          [[base, [srgb]], [base, [srgb]]]);
        assert.deepEqual(attachmentFormats, [srgb, srgb]);
        assert.deepEqual(pipelineFormats, geometry ? [srgb] : []);
      } finally {
        demo.dispose();
      }
    }
  }
});

test("Planar primitives submits matching figures, colors and closed edges in both clients", async () => {
  const { mountPlanarPrimitives } = await loadTypeScriptScene("planar-primitives");
  const captures = [];
  for (const mount of [mountPlanarPrimitives, (canvas) => mountRustDemo(canvas, "planar-primitives")]) {
    const { canvas, draws, uploads, edgeUploads, vertexUploads, drawTransforms } = recordWebGpu();
    const demo = await mount(canvas);
    try {
      demo.draw(64, 64);
      assert.deepEqual(draws.at(-1), ["triangle-list", 36]);
      assert.deepEqual(uploads.at(-1).slice(-3), [0, 12, 1]);
      const initialVertices = vertexUploads.at(-1);
      assert.deepEqual(initialVertices.slice(2, 5), [0.08, 0.72, 0.66].map(Math.fround));
      assert.deepEqual(initialVertices.slice(-3), initialVertices.slice(2, 5));
      await demo.setPlanar("circle", 12, 75, false, "fill");
      demo.draw(128, 64);
      assert.equal(vertexUploads.length, 1);
      assert.deepEqual([drawTransforms.at(-1)[0], drawTransforms.at(-1)[5]], [0.375, 0.75]);

      demo.draw(0, 64);
      const previousDraws = draws.length;
      const reading = await demo.setPlanar("ring", 3, 75, true, "lines");
      assert.equal(reading, "6/6 triangles counterclockwise · Closing sector: 4 → 0 → 5, 0 → 1 → 5");
      demo.draw(0, 64);
      assert.equal(draws.length, previousDraws);
      demo.draw(128, 64);
      assert.deepEqual(draws.at(-1), ["line-list", 36]);
      assert.deepEqual(edgeUploads.at(-1).slice(-12), [4, 0, 0, 5, 5, 4, 0, 1, 1, 5, 5, 0]);
      const ring = vertexUploads.at(-1);
      assert.equal(ring.length, 6 * 5);
      assert.notDeepEqual(ring.slice(2, 5), ring.slice(7, 10));
      await assert.rejects(async () => demo.setPlanar("ring", 2, 75, true, "lines"), /out of range/);
      demo.draw(128, 64);
      assert.deepEqual(draws.at(-1), ["line-list", 36]);

      await demo.setPlanar("triangle", 3, 75, true, "fill");
      demo.draw(128, 64);
      assert.deepEqual(draws.at(-1), ["triangle-list", 3]);
      assert.equal(vertexUploads.at(-1).length, 3 * 5);
      await demo.setPlanar("rectangle", 3, 75, true, "overlay");
      demo.draw(128, 64);
      assert.deepEqual(draws.slice(-2), [["triangle-list", 6], ["line-list", 12]]);
      assert.deepEqual(uploads.at(-1), [0, 1, 2, 0, 2, 3]);
      assert.deepEqual(vertexUploads.at(-1).slice(0, 2), [-0.7, 0.4].map(Math.fround));
      captures.push({ vertexUploads, draws, uploads, edgeUploads, drawTransforms });

      const slow = demo.setPlanar("ring", 64, 125, true, "overlay");
      const latest = demo.setPlanar("circle", 5, 50, false, "fill");
      await Promise.all([latest, slow]);
      demo.draw(64, 64);
      assert.deepEqual(draws.at(-1), ["triangle-list", 15]);
      assert.deepEqual(uploads.at(-1).slice(-3), [0, 5, 1]);
      assert.deepEqual([drawTransforms.at(-1)[0], drawTransforms.at(-1)[5]], [0.5, 0.5]);
    } finally {
      demo.dispose();
    }
  }
  assert.deepEqual(captures[0], captures[1]);
});

test("Local and world axes matches in both scenes through movement, rotation and resize", async () => {
  const { mountLocalWorldAxes } = await loadTypeScriptScene("local-world-axes");
  const wideWorld = [0.75, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];
  const tallWorld = [1, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 1];
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6,
    `received ${actual}, expected ${expected}`);

  for (const mount of [mountLocalWorldAxes, (canvas) => mountRustDemo(canvas, "local-world-axes")]) {
    const { canvas, draws, vertexUploads, inspectionUploads, drawTransforms } = recordWebGpu();
    const demo = await mount(canvas);
    try {
      demo.draw(640, 480);
      assert.deepEqual(draws, [["line-list", 36], ["triangle-list", 6], ["line-list", 4], ["line-list", 4]]);
      assert.deepEqual(drawTransforms[0], wideWorld);
      assert.deepEqual(drawTransforms[2], wideWorld);
      assert.deepEqual(drawTransforms[1], drawTransforms[3]);
      near(drawTransforms[1][0], 0.75 * Math.sqrt(3) / 2);
      near(drawTransforms[1][1], 0.5);
      assert.deepEqual(drawTransforms[1].slice(8, 10), [0.234375, -0.25]);
      near(inspectionUploads[1][5], 0.45);

      demo.move(-1, 1);
      demo.turn(1);
      demo.draw(640, 480);
      const moved = drawTransforms.at(-3);
      assert.deepEqual(drawTransforms.slice(-4), [wideWorld, moved, wideWorld, moved]);
      near(moved[0], 0.75 * Math.SQRT1_2);
      near(moved[1], Math.SQRT1_2);
      assert.deepEqual(moved.slice(8, 10), [0.1875, -0.1875]);
      assert.equal(inspectionUploads.length, 2);

      demo.setAxesSettings(false, true, 65, 50);
      demo.draw(640, 480);
      assert.deepEqual(draws.slice(-3), [["line-list", 20], ["triangle-list", 6], ["line-list", 4]]);
      assert.deepEqual(drawTransforms.slice(-3), [wideWorld, moved, wideWorld]);
      near(inspectionUploads.at(-1)[5], 0.65);

      demo.draw(640, 0);
      const pausedAt = draws.length;
      demo.setAxesSettings(true, false, 65, 50);
      demo.turn(-1);
      assert.throws(() => demo.setAxesSettings(false, true, 42, 5), /out of range/);
      demo.draw(640, 0);
      assert.equal(draws.length, pausedAt);
      demo.draw(320, 640);
      assert.deepEqual(draws.slice(pausedAt), [["line-list", 20], ["triangle-list", 6], ["line-list", 4]]);
      const restored = drawTransforms.at(-2);
      assert.deepEqual(drawTransforms.slice(-3), [tallWorld, restored, restored]);
      near(restored[0], Math.sqrt(3) / 2);
      near(restored[1], 0.25);
      assert.deepEqual(restored.slice(8, 10), [0.25, -0.09375]);

      demo.setAxesSettings(false, false, 65, 50);
      demo.draw(320, 640);
      assert.deepEqual(draws.slice(-2), [["line-list", 20], ["triangle-list", 6]]);
      assert.equal(vertexUploads.length, 1);
      assert.equal(inspectionUploads.length, 4);
    } finally {
      demo.dispose();
    }
  }
});

test("Pivot spins or orbits while the guides stay upright and the entire view switches to lines", async () => {
  const { mountPivot } = await loadTypeScriptScene("pivot");
  const { canvas, uploads, vertexUploads, draws, transforms, drawTransforms } = recordWebGpu();
  function near(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-6, `received ${actual}, expected ${expected}`);
  }

  for (const mount of [mountPivot, (canvas) => mountRustDemo(canvas, "pivot")]) {
    const firstUpload = uploads.length;
    const firstVertices = vertexUploads.length;
    const firstDraw = draws.length;
    const client = await mount(canvas);
    client.draw(64, 64);
    const initial = drawTransforms.at(-2);
    near(initial[0], Math.sqrt(3) / 2);
    near(initial[1], 0.5);
    near(initial[8], 0.25);
    near(initial[9], 0);
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];
    assert.deepEqual(drawTransforms.at(-1), identity);
    assert.equal(uploads[firstUpload].length, 6);
    assert.equal(vertexUploads[firstVertices].length, 4 * 5);
    const guides = vertexUploads[firstVertices + 1];
    assert.equal(guides.length, (64 + 8) * 5);
    near(guides[0], 0.055);
    near(guides[5], 0.043);
    const cross = 64 * 5;
    near(guides[cross], 0.25 - 0.045);
    near(guides[cross + 1], 0.012);
    const beforePause = transforms.length;
    client.setPaused(true);
    client.draw(64, 64, 0.1);
    assert.equal(transforms.length, beforePause);

    client.setTranslateFirst(true);
    client.draw(64, 0, 0.1);
    assert.equal(transforms.length, beforePause);
    assert.equal(draws.length, firstDraw + 4);
    client.draw(64, 64);
    const reversed = drawTransforms.at(-2);
    assert.deepEqual(reversed.slice(0, 8), initial.slice(0, 8));
    near(reversed[8], 0.25 + 0.2 * Math.sqrt(3) / 2);
    near(reversed[9], 0.1);
    assert.equal(vertexUploads.length, firstVertices + 2);
    assert.deepEqual(drawTransforms.at(-1), identity);

    client.move(0, 1);
    client.draw(64, 64);
    near(drawTransforms.at(-2)[8], reversed[8]);
    near(drawTransforms.at(-2)[9], reversed[9] + 0.05);
    const movedGuides = vertexUploads.at(-1);
    assert.deepEqual(movedGuides.slice(0, cross), guides.slice(0, cross));
    for (let index = cross; index < guides.length; index += 5) {
      near(movedGuides[index], guides[index]);
      near(movedGuides[index + 1], guides[index + 1] + 0.05);
    }
    client.setLines(true);
    client.draw(64, 64);
    assert.deepEqual(draws.slice(-2), [["line-list", 12], ["line-list", 408]]);
    client.setLines(false);
    client.draw(64, 64);
    assert.deepEqual(draws.slice(-2), [["triangle-list", 6], ["triangle-list", 204]]);
    client.setPaused(false);
    client.draw(0, 64, 90);
    client.draw(64, 64, 0.1);
    near(drawTransforms.at(-2)[0], Math.cos(Math.PI / 6 + 0.075));
    assert.deepEqual(drawTransforms.at(-1), identity);
    assert.equal(uploads.length, firstUpload + 3);
    assert.equal(vertexUploads.length, firstVertices + 3);
    client.dispose();
  }
});

test("Four clocks draws matching clock meshes and independent poses in both web clients", async () => {
  const { mountFourClocks } = await loadTypeScriptScene("four-clocks");
  const captures = [];
  const near = (actual, expected) =>
    assert.ok(Math.abs(actual - expected) < 1e-6, `received ${actual}, expected ${expected}`);

  for (const mount of [mountFourClocks, (canvas) => mountRustDemo(canvas, "four-clocks")]) {
    const { canvas, draws, uploads, vertexUploads, transforms, drawTransforms, drawBindings, edgeUploads } = recordWebGpu();
    const client = await mount(canvas);
    try {
      client.draw(720, 720);
      const initial = drawTransforms.slice();
      assert.equal(initial.length, 4);
      assert.deepEqual(draws, Array.from({ length: 4 }, () => ["triangle-list", 450]));
      assert.equal(vertexUploads.length, 2);
      assert.equal(uploads.length, 2);
      assert.deepEqual(uploads[0], uploads[1]);
      assert.notDeepEqual(vertexUploads[0], vertexUploads[1]);
      assert.equal(vertexUploads[0].length, 180 * 5);
      assert.equal(new Set(drawBindings.map(({ uniform }) => uniform)).size, 4);
      for (const key of ["vertex", "index"]) {
        assert.equal(drawBindings[0][key], drawBindings[1][key]);
        assert.equal(drawBindings[2][key], drawBindings[3][key]);
        assert.notEqual(drawBindings[0][key], drawBindings[2][key]);
      }
      const centers = [[-0.48, 0.48], [0.48, 0.48], [-0.48, -0.48], [0.48, -0.48]];
      for (const [i, [x, y]] of centers.entries()) {
        near(initial[i][8], x);
        near(initial[i][9], y);
      }

      assert.throws(() => client.setPaused(4, true), /clock index from 0 to 3/);
      client.setPaused(0, true);
      client.draw(720, 720, 0.05);
      const advanced = drawTransforms.slice(-4);
      assert.deepEqual(advanced[0], initial[0]);
      for (let index = 1; index < 4; index++) assert.notDeepEqual(advanced[index], initial[index]);
      assert.equal(transforms.length, 7);

      client.setPaused(0, false);
      client.draw(720, 720);
      assert.deepEqual(drawTransforms.slice(-4), advanced);
      client.draw(720, 720, 0.05);
      const resumed = drawTransforms.slice(-4);
      near(resumed[0][0], Math.cos(0.32 + 0.85 * 0.05));
      near(resumed[0][1], Math.sin(0.32 + 0.85 * 0.05));
      near(resumed[1][4], 0.26 * Math.sin(0.83 + 1.4 * 0.1));

      client.setLines(true);
      client.draw(720, 720);
      assert.deepEqual(draws.slice(-4), Array.from({ length: 4 }, () => ["line-list", 900]));
      assert.equal(edgeUploads.length, 2);
      assert.deepEqual(drawTransforms.slice(-4), resumed);
      client.setLines(false);
      client.draw(1440, 720);
      assert.deepEqual(draws.slice(-4), Array.from({ length: 4 }, () => ["triangle-list", 450]));
      for (const [i, transform] of drawTransforms.slice(-4).entries()) {
        near(transform[8], resumed[i][8] / 2);
        near(transform[9], resumed[i][9]);
      }
      assert.equal(vertexUploads.length, 2);
      assert.equal(uploads.length, 2);
      captures.push([...vertexUploads.flat(), ...initial.flat(), ...resumed.flat()]);
    } finally {
      client.dispose();
    }
  }
  assert.equal(captures[0].length, captures[1].length);
  for (const [i, value] of captures[0].entries()) near(value, captures[1][i]);
});

test("the global display takes priority and clearing it restores individual modes", async () => {
  const { canvas, draws } = recordWebGpu();
  const view = await createView(canvas, [0, 0, 0, 1]);
  const guide = await createCircle({ radius: 0.1, sides: 3, color: [1, 1, 1] });
  view.resize(64, 64);
  view.setIndexedMesh({
    colors: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]],
    diagonal: "top-left-to-bottom-right",
  });
  view.setGuideMesh(guide);
  view.setTriangleDisplay("lines");
  view.draw();
  assert.deepEqual(draws.slice(-2), [["line-list", 12], ["triangle-list", 9]]);

  view.setGuideDisplay("lines");
  view.setTriangleDisplay("fill");
  view.draw();
  assert.deepEqual(draws.slice(-2), [["triangle-list", 6], ["line-list", 18]]);

  view.setTriangleDisplayOverride("lines");
  view.resize(0, 64);
  view.setGuideMesh(null);
  view.setGuideMesh(guide);
  view.setGuideDisplay("fill");
  const beforeRestore = draws.length;
  view.draw();
  assert.equal(draws.length, beforeRestore);
  view.resize(64, 64);
  view.draw();
  assert.deepEqual(draws.slice(-2), [["line-list", 12], ["line-list", 18]]);

  for (const apply of [view.setGuideDisplay, view.setTriangleDisplayOverride]) {
    assert.throws(() => apply("unknown"),
      (error) => error instanceof DeguError && error.code === "INVALID_TRIANGLE_DISPLAY");
  }
  view.draw();
  assert.deepEqual(draws.slice(-2), [["line-list", 12], ["line-list", 18]]);

  view.setGuideDisplay("overlay");
  view.setTriangleDisplayOverride(null);
  view.draw();
  assert.deepEqual(draws.slice(-3), [["triangle-list", 6], ["triangle-list", 9], ["line-list", 18]]);
  view.dispose();
});

test("the public circle primitive honors side count and rejects invalid descriptors", async () => {
  recordWebGpu();
  const settings = { radius: 0.5, sides: 3, color: [1, 0, 0] };
  const filled = await createCircle(settings);
  assert.equal(filled.vertices.length, 4);
  assert.deepEqual(filled.indices, [0, 1, 2, 0, 2, 3, 0, 3, 1]);
  const ring = await createCircle({ ...settings, innerRadius: 0.25, sides: 8 });
  assert.equal(ring.vertices.length, 16);
  assert.equal(ring.indices.length, 48);
  assert.deepEqual(ring.vertices[1], { position: [0.25, 0], color: settings.color });
  for (const invalid of [null, { ...settings, sides: 2 }, { ...settings, sides: 4.5 },
    { ...settings, innerRadius: 0.5 }, { ...settings, radius: Infinity }]) {
    await assert.rejects(createCircle(invalid),
      (error) => error instanceof DeguError && error.code === "INVALID_CIRCLE");
  }
  await assert.rejects(createCircle({ ...settings, sides: 0xffffffff }),
    (error) => error instanceof DeguError && error.code === "INVALID_INDEXED_MESH");
});

test("the public rectangle primitive generates indexed mesh data without a GPU", async () => {
  const { canvas, draws, uploads, vertexUploads } = recordWebGpu();
  const { gpu } = navigator;
  delete navigator.gpu;
  const colors = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]];
  const options = { width: 1.5, height: 0.5, colors, diagonal: "top-left-to-bottom-right" };
  const positions = [[-0.75, 0.25], [-0.75, -0.25], [0.75, -0.25], [0.75, 0.25]];
  const mesh = await createRectangle(options);
  assert.deepEqual(mesh.vertices, positions.map((position, index) => ({ position, color: colors[index] })));
  assert.deepEqual(mesh.indices, [0, 1, 2, 0, 2, 3]);
  assert.deepEqual(await createRectangle({ ...options, diagonal: "bottom-left-to-top-right" }), {
    vertices: mesh.vertices,
    indices: [0, 1, 3, 1, 2, 3],
  });
  for (const invalid of [null, { ...options, width: 0 }, { ...options, width: "1.5" },
    { ...options, height: 1e-45 }, { ...options, width: 1e40 }, { ...options, height: NaN },
    { ...options, colors: [...colors.slice(0, 3), [2, 0, 0]] }, { ...options, diagonal: "invalid" }]) {
    await assert.rejects(createRectangle(invalid),
      (error) => error instanceof DeguError && error.code === "INVALID_INDEXED_MESH");
  }

  navigator.gpu = gpu;
  const view = await createView(canvas, [0, 0, 0, 1]);
  try {
    view.setIndexedMesh(mesh);
    view.resize(64, 64);
    view.draw();
    assert.deepEqual(uploads, [mesh.indices]);
    assert.deepEqual(vertexUploads, [positions.flatMap((position, index) => [...position, ...colors[index]])]);
    assert.deepEqual(draws, [["triangle-list", 6]]);
  } finally {
    view.dispose();
  }
});

test("the guide mesh can be removed and a rejected mesh leaves both draws intact", async () => {
  const { canvas, draws } = recordWebGpu();
  const view = await createView(canvas, [0, 0, 0, 1]);
  const guide = await createCircle({ radius: 0.1, sides: 3, color: [1, 1, 1] });
  view.setIndexedMesh({
    colors: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]],
    diagonal: "top-left-to-bottom-right",
  });
  view.setGuideMesh(guide);
  view.resize(64, 64);
  view.draw();
  assert.throws(() => view.setGuideMesh({ ...guide, indices: [0, 1, 4] }),
    (error) => error instanceof DeguError && error.code === "INVALID_INDEXED_MESH");
  view.draw();
  view.setGuideMesh(null);
  view.draw();
  assert.deepEqual(draws, [
    ["triangle-list", 6], ["triangle-list", 9],
    ["triangle-list", 6], ["triangle-list", 9],
    ["triangle-list", 6],
  ]);
  view.dispose();
});

test("the public transform setter validates float32 columns and preserves the submitted transform", async () => {
  const { canvas, transforms } = recordWebGpu();
  const view = await createView(canvas, [0, 0, 0, 1]);
  view.resize(64, 64);
  view.setIndexedMesh({
    colors: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]],
    diagonal: "top-left-to-bottom-right",
  });
  view.setTransform2d([[1, 0], [0, 1], [0.25, -0.5]]);
  view.draw();
  for (const transform of [
    [[1, 0], [0, 1]],
    [[1, 0], [0, 1], [0]],
    [[1, 0], [0, 1], ["0", 0]],
    [[1, 0], [0, 1], [, 0]],
    ...[NaN, Infinity, Number.MAX_VALUE].map((value) => [[1, 0], [0, 1], [value, 0]]),
  ]) {
    assert.throws(() => view.setTransform2d(transform),
      (error) => error instanceof DeguError && error.code === "INVALID_TRANSFORM_2D");
  }
  view.draw();
  assert.deepEqual(transforms, [[1, 0, 0, 0, 0, 1, 0, 0, 0.25, -0.5, 0, 1]]);
  view.dispose();
  assert.throws(() => view.setTransform2d([[1, 0], [0, 1], [0, 0]]),
    (error) => error instanceof DeguError && error.code === "VIEW_DISPOSED");
});
