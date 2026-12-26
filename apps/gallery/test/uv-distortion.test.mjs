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
const acceptedParameters = {
  strength: [0.04, 0.03],
  phase: [0.25, 0.5],
  noiseEnabled: true,
};
const error = (code) => (cause) => cause instanceof DeguError && cause.code === code;

test("UV distortion uploads sRGB color and linear noise once and updates parameters in place", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  view.setUvDistortionMesh(mesh, red, green);
  assert.deepEqual(gpu.textureUploads, [Uint8Array.of(255, 0, 0, 255), Uint8Array.of(0, 255, 0, 255)]);
  assert.equal(gpu.pipelineFormats.length, 0);

  view.draw();
  assert.deepEqual(gpu.draws, [["triangle-list", 6]]);
  assert.equal(gpu.pipelineFormats.length, 1);
  assert.ok(gpu.pipelineFormats.every((format) => format === "rgba8unorm-srgb"));
  assert.deepEqual(gpu.uvDistortionParameterWrites, [[0, 0, 0, 0, 0, 0]]);
  const first = gpu.drawBindings.at(-1);
  assert.equal(first.pipeline.blend, undefined);
  assert.equal(first.pipeline.depthStencil, undefined);
  assert.equal(first.vertex.label, "Textured vertices");
  assert.equal(first.material.entries.length, 5);
  assert.equal(first.material.entries[0].resource.format, "rgba8unorm-srgb");
  assert.equal(first.material.entries[2].resource.format, "rgba8unorm");
  assert.notEqual(first.material.entries[0].resource, first.material.entries[2].resource);
  const parameterResource = first.material.entries[4].resource.buffer ?? first.material.entries[4].resource;
  assert.equal(parameterResource.label, "UV distortion parameters");
  assert.equal(parameterResource.size, 24);
  for (const index of [1, 3]) {
    assert.equal(first.material.entries[index].resource.magFilter, "linear");
    assert.equal(first.material.entries[index].resource.minFilter, "linear");
    assert.equal(first.material.entries[index].resource.addressModeU, "repeat");
    assert.equal(first.material.entries[index].resource.addressModeV, "repeat");
  }

  view.setUvDistortionParameters(acceptedParameters);
  view.draw();
  assert.deepEqual(gpu.uvDistortionParameterWrites.at(-1),
    [Math.fround(0.04), Math.fround(0.03), Math.fround(0.25), Math.fround(0.5), 1, 0]);
  assert.equal(gpu.drawBindings.at(-1).material, first.material);
  assert.deepEqual(parameterResource.parameters, gpu.uvDistortionParameterWrites.at(-1));
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.pipelineFormats.length, 1);

  const writes = gpu.uvDistortionParameterWrites.length;
  view.setUvDistortionParameters(acceptedParameters);
  view.draw();
  assert.equal(gpu.uvDistortionParameterWrites.length, writes);
  assert.equal(gpu.drawBindings.at(-1).material, first.material);

  view.setUvDistortionParameters({ ...acceptedParameters, noiseEnabled: false });
  view.draw();
  assert.deepEqual(gpu.uvDistortionParameterWrites.at(-1),
    [Math.fround(0.04), Math.fround(0.03), Math.fround(0.25), Math.fround(0.5), 0, 0]);
  assert.equal(gpu.drawBindings.at(-1).material, first.material);
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.pipelineFormats.length, 1);
});

test("UV distortion validation preserves the accepted frame, pending loads and pair settings", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  view.setUvDistortionMesh(mesh, red, green);
  view.setUvDistortionParameters(acceptedParameters);
  view.draw();
  const accepted = gpu.drawBindings.at(-1);
  const writes = gpu.uvDistortionParameterWrites.length;
  const formats = gpu.pipelineFormats.length;

  assert.throws(() => view.setUvDistortionMesh({ ...mesh, indices: [0, 1] }, red, green),
    error("INVALID_INDEXED_MESH"));
  assert.throws(() => view.setUvDistortionMesh({
    vertices: [{ position: [NaN, 0], uv: [0, 0] }], indices: [0, 0, 0],
  }, red, green), error("INVALID_INDEXED_MESH"));
  assert.throws(() => view.setUvDistortionMesh(mesh, Uint8Array.of(0), green),
    error("INVALID_TEXTURE"));
  assert.throws(() => view.setUvDistortionMesh(mesh, red, Uint8Array.of(0)),
    error("INVALID_TEXTURE"));
  assert.throws(() => view.setUvDistortionMesh(mesh, null, green),
    error("INVALID_TEXTURE"));
  assert.throws(() => view.setUvDistortionMesh(mesh, red, null),
    error("INVALID_TEXTURE"));
  for (const parameters of [
    { ...acceptedParameters, strength: [-0.01, 0] },
    { ...acceptedParameters, strength: [1.01, 0] },
    { ...acceptedParameters, strength: [NaN, 0] },
    { ...acceptedParameters, strength: [0, Infinity] },
    { ...acceptedParameters, strength: ["0.04", 0] },
    { ...acceptedParameters, phase: [-0.01, 0] },
    { ...acceptedParameters, phase: [1, 0] },
    { ...acceptedParameters, phase: [0.99999999, 0] },
    { ...acceptedParameters, phase: [0, NaN] },
    { ...acceptedParameters, phase: [0, Infinity] },
    { ...acceptedParameters, phase: [0] },
    { ...acceptedParameters, noiseEnabled: "true" },
    { strength: [0, 0], phase: [0, 0] },
    null,
    [],
  ]) {
    assert.throws(() => view.setUvDistortionParameters(parameters),
      error("INVALID_UV_DISTORTION_PARAMETERS"));
  }
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.uvDistortionParameterWrites.length, writes);
  assert.equal(gpu.pipelineFormats.length, formats);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material, accepted.material);
  assert.equal(gpu.uvDistortionParameterWrites.length, writes);

  const slow = Promise.withResolvers();
  const pending = view.loadTexture(mesh, () => slow.promise);
  assert.throws(() => view.setUvDistortionMesh(mesh, red, Uint8Array.of(0)),
    error("INVALID_TEXTURE"));
  slow.resolve(green);
  assert.equal(await pending, true);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 3);

  view.setUvDistortionMesh(mesh, red, green);
  view.setUvDistortionParameters(acceptedParameters);
  view.draw();
  const distortion = gpu.drawBindings.at(-1);
  assert.equal(distortion.material.entries.length, 5);
  const slowDistortion = Promise.withResolvers();
  const superseded = view.loadTexture(mesh, () => slowDistortion.promise);
  view.setUvDistortionMesh(mesh, red, green);
  slowDistortion.resolve(green);
  assert.equal(await superseded, false);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 5);
  assert.deepEqual(gpu.uvDistortionParameterWrites.at(-1),
    [Math.fround(0.04), Math.fround(0.03), Math.fround(0.25), Math.fround(0.5), 1, 0]);

  view.setTexturePairSampling("a", { address: "clamp", filter: "linear" });
  view.setTexturePairSampling("b", { address: "repeat", filter: "nearest" });
  view.setTexturePairMesh(mesh, red, blue);
  view.setTexturePairParameters({ mode: "split", x: 32 });
  view.draw();
  const pair = gpu.drawBindings.at(-1);
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [32, 0, 0, 0]);
  assert.equal(pair.material.entries.length, 5);
  assert.equal(pair.material.entries[0].resource.format, "rgba8unorm-srgb");
  assert.equal(pair.material.entries[2].resource.format, "rgba8unorm-srgb");
  assert.equal(pair.material.entries[1].resource.magFilter, "linear");
  assert.equal(pair.material.entries[1].resource.addressModeU, "clamp-to-edge");
  assert.equal(pair.material.entries[3].resource.magFilter, "nearest");
  assert.equal(pair.material.entries[3].resource.addressModeU, "repeat");
  view.setTexturePairParameters({ mode: "blend", weight: 0.25 });
  view.draw();
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [0, 0.25, 1, 0]);
  assert.equal(gpu.drawBindings.at(-1).material, pair.material);

  view.setUvDistortionMesh(mesh, red, green);
  view.draw();
  assert.deepEqual(gpu.uvDistortionParameterWrites.at(-1),
    [Math.fround(0.04), Math.fround(0.03), Math.fround(0.25), Math.fround(0.5), 1, 0]);
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 5);

  view.setIndexedMesh({
    colors: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]],
    diagonal: "top-left-to-bottom-right",
  });
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Vertex colors and positions");
  assert.equal(gpu.drawBindings.at(-1).material, undefined);
});

test("UV distortion draws before sprites and releases its material binding", async (t) => {
  const gpu = recordWebGpu("bgra8unorm");
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  view.setUvDistortionMesh(mesh, red, green);
  view.setUvDistortionParameters(acceptedParameters);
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
