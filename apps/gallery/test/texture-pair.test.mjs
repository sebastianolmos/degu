import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { isolateBrowserGlobals, recordWebGpu } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const png = (value) => Uint8Array.from(Buffer.from(value, "base64"));
const red = png("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==");
const blue = png("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==");
const green = png("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M/wHwAEAQH/cetH5QAAAABJRU5ErkJggg==");
const mesh = {
  vertices: [
    { position: [-1, 1], uv: [0, 0] },
    { position: [-1, -1], uv: [0, 1] },
    { position: [1, -1], uv: [1, 1] },
    { position: [1, 1], uv: [1, 0] },
  ],
  indices: [0, 1, 2, 0, 2, 3],
};
const clear = [0, 0, 0, 1];
const error = (code) => (cause) => cause instanceof DeguError && cause.code === code;

test("texture pairs upload both sRGB slots once and update parameters and samplers in place", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  view.setTexturePairMesh(mesh, red, blue);
  assert.deepEqual(gpu.textureUploads, [Uint8Array.of(255, 0, 0, 255), Uint8Array.of(0, 0, 255, 255)]);
  assert.equal(gpu.pipelineFormats.length, 0);

  view.draw();
  assert.deepEqual(gpu.draws, [["triangle-list", 6]]);
  assert.equal(gpu.pipelineFormats.length, 1);
  assert.ok(gpu.pipelineFormats.every((format) => format === "rgba8unorm-srgb"));
  assert.deepEqual(gpu.pairParameterWrites, [[0, 0, 1, 0]]);
  const first = gpu.drawBindings.at(-1);
  assert.equal(first.pipeline.blend, undefined);
  assert.equal(first.pipeline.depthStencil, undefined);
  assert.equal(first.material.entries.length, 5);
  assert.equal(first.material.entries[0].resource.format, "rgba8unorm-srgb");
  assert.equal(first.material.entries[2].resource.format, "rgba8unorm-srgb");
  assert.notEqual(first.material.entries[0].resource, first.material.entries[2].resource);
  const parameterResource = first.material.entries[4].resource.buffer ?? first.material.entries[4].resource;
  assert.equal(parameterResource.label, "Texture pair parameters");
  assert.equal(parameterResource.size, 16);
  for (const index of [1, 3]) {
    assert.equal(first.material.entries[index].resource.magFilter, "nearest");
    assert.equal(first.material.entries[index].resource.minFilter, "nearest");
    assert.equal(first.material.entries[index].resource.addressModeU, "clamp-to-edge");
    assert.equal(first.material.entries[index].resource.addressModeV, "clamp-to-edge");
  }

  view.setTexturePairSampling("a", { address: "clamp", filter: "linear" });
  view.draw();
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.pipelineFormats.length, 1);
  assert.equal(gpu.pairParameterWrites.length, 1);
  const sampling = gpu.drawBindings.at(-1).material;
  assert.notEqual(sampling, first.material);
  assert.equal(sampling.entries[1].resource.magFilter, "linear");
  assert.equal(sampling.entries[3].resource.magFilter, "nearest");

  view.setTexturePairParameters({ mode: "split", x: 32 });
  view.draw();
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [32, 0, 0, 0]);
  assert.equal(gpu.drawBindings.at(-1).material, sampling);
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.pipelineFormats.length, 1);

  view.setTexturePairParameters({ mode: "blend", weight: 0.25 });
  view.draw();
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [0, 0.25, 1, 0]);
  assert.equal(gpu.drawBindings.at(-1).material, sampling);
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.pipelineFormats.length, 1);

  view.setTexturePairSampling("b", { address: "repeat", filter: "linear" });
  view.draw();
  const both = gpu.drawBindings.at(-1).material;
  assert.equal(both.entries[1].resource.magFilter, "linear");
  assert.equal(both.entries[1].resource.addressModeU, "clamp-to-edge");
  assert.equal(both.entries[3].resource.magFilter, "linear");
  assert.equal(both.entries[3].resource.addressModeU, "repeat");
  assert.equal(gpu.pipelineFormats.length, 1);
  assert.equal(gpu.textureUploads.length, 2);
});

test("texture pair validation preserves the accepted frame and pending texture loads", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  view.setTexturePairMesh(mesh, red, blue);
  view.setTexturePairParameters({ mode: "split", x: 32 });
  view.draw();
  const accepted = gpu.drawBindings.at(-1);
  const writes = gpu.pairParameterWrites.length;

  assert.throws(() => view.setTexturePairMesh({ ...mesh, indices: [0, 1] }, red, blue),
    error("INVALID_INDEXED_MESH"));
  assert.throws(() => view.setTexturePairMesh({
    vertices: [{ position: [NaN, 0], uv: [0, 0] }], indices: [0, 0, 0],
  }, red, blue), error("INVALID_INDEXED_MESH"));
  assert.throws(() => view.setTexturePairMesh(mesh, Uint8Array.of(0), blue),
    error("INVALID_TEXTURE"));
  assert.throws(() => view.setTexturePairMesh(mesh, red, Uint8Array.of(0)),
    error("INVALID_TEXTURE"));
  assert.throws(() => view.setTexturePairMesh(mesh, null, blue),
    error("INVALID_TEXTURE"));
  for (const [slot, sampling] of [
    ["c", { address: "clamp", filter: "nearest" }],
    ["a", { address: "mirror", filter: "nearest" }],
    ["a", { address: "clamp", filter: "bilinear" }],
    ["a", null],
  ]) {
    assert.throws(() => view.setTexturePairSampling(slot, sampling), error("INVALID_TEXTURE"));
  }
  for (const parameters of [
    { mode: "split", x: -1 },
    { mode: "split", x: 1.5 },
    { mode: "split", x: NaN },
    { mode: "split", x: Infinity },
    { mode: "split", x: 2 ** 32 },
    { mode: "split", x: "32" },
    { mode: "blend", weight: -0.01 },
    { mode: "blend", weight: 1.01 },
    { mode: "blend", weight: NaN },
    { mode: "blend", weight: Infinity },
    { mode: "blend", weight: "0.5" },
    { mode: "mix", weight: 0.5 },
    null,
    [],
  ]) {
    assert.throws(() => view.setTexturePairParameters(parameters),
      error("INVALID_TEXTURE_PAIR_PARAMETERS"));
  }
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.pairParameterWrites.length, writes);
  assert.equal(gpu.pipelineFormats.length, 1);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material, accepted.material);
  assert.equal(gpu.pairParameterWrites.length, writes);

  const slow = Promise.withResolvers();
  const pending = view.loadTexture(mesh, () => slow.promise);
  assert.throws(() => view.setTexturePairMesh(mesh, red, Uint8Array.of(0)),
    error("INVALID_TEXTURE"));
  slow.resolve(green);
  assert.equal(await pending, true);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 3);

  view.setTexturePairMesh(mesh, red, blue);
  view.setTexturePairParameters({ mode: "split", x: 32 });
  view.draw();
  const pair = gpu.drawBindings.at(-1);
  assert.equal(pair.material.entries.length, 5);
  const slowPair = Promise.withResolvers();
  const superseded = view.loadTexture(mesh, () => slowPair.promise);
  view.setTexturePairMesh(mesh, red, blue);
  slowPair.resolve(green);
  assert.equal(await superseded, false);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 5);

  view.setIndexedMesh({
    colors: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]],
    diagonal: "top-left-to-bottom-right",
  });
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Vertex colors and positions");
  assert.equal(gpu.drawBindings.at(-1).material, undefined);

  assert.equal(await view.loadTexture(mesh, red), true);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 3);
  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Textured vertices");
});

test("texture pair draws before sprites and keeps its material settings", async (t) => {
  const gpu = recordWebGpu("bgra8unorm");
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  view.setTexturePairMesh(mesh, red, blue);
  view.setTexturePairParameters({ mode: "split", x: 32 });
  const image = view.registerSpriteImage(green);
  view.setSprites([{
    image,
    transform: [[1, 0], [0, 2], [-0.5, 0]],
    tint: [1, 1, 1],
    flipX: false,
    alpha: "blend",
    filter: "nearest",
  }]);
  view.draw();
  assert.deepEqual(gpu.draws.slice(-2), [["triangle-list", 6], ["triangle-list", 6]]);
  const [main, sprite] = gpu.drawBindings.slice(-2);
  assert.equal(main.material.entries.length, 5);
  assert.equal(main.spriteBuffer, undefined);
  assert.equal(sprite.material.entries.length, 2);
  assert.equal(sprite.spriteBuffer.label, "Sprite parameters");
  assert.ok(gpu.pipelineFormats.every((format) => format === "bgra8unorm-srgb"));
  assert.equal(gpu.textureUploads.length, 3);
});
