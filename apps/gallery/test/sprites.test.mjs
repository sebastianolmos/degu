import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { isolateBrowserGlobals, recordWebGpu } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

// Synthetic 2 × 1 PNG, straight RGBA [255,128,8,128] and [0,255,0,0].
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP438DRwPCfgQEAES4DB2Xg3loAAAAASUVORK5CYII=",
  "base64",
);
const clear = [0, 0, 0, 1];
const pose = (x) => [[1, 0], [0, 1], [x, 0]];
const sprite = (image, x = 0) => ({
  image, transform: pose(x), tint: [1, 0, 0], flipX: false, alpha: "blend", filter: "linear",
});
const error = (code) => (cause) => cause instanceof DeguError && cause.code === code;

test("sprites share an upload and quad, keep independent parameters and preserve mixed pipeline order", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  const bytes = Uint8Array.from(png);
  const image = view.registerSpriteImage(bytes);
  bytes.fill(0);
  const a = sprite(image, -0.25);
  const b = { ...sprite(image, 0.25), tint: [0, 0.5, 1], flipX: true, alpha: "cutout", filter: "nearest" };
  const list = [a, b, a];
  view.setSprites(list);
  list.pop();
  a.transform[2][0] = 0.75;
  b.tint[0] = 1;
  assert.equal(gpu.textureUploads.length, 0);
  view.draw();

  assert.deepEqual(gpu.textureUploads, [Uint8Array.of(188, 93, 4, 128, 0, 0, 0, 0)]);
  assert.deepEqual(gpu.draws, Array(3).fill(["triangle-list", 6]));
  assert.deepEqual(gpu.drawTransforms.map((m) => m[8]), [-0.25, 0.25, -0.25]);
  const first = gpu.drawBindings.slice();
  assert.deepEqual(first.map((d) => d.sprite.slice(0, 4)), [[1, 0, 0, 0], [0, 0.5, 1, 1], [1, 0, 0, 0]]);
  // The 2 × 1 image maps the full region and clamps to both texel centers on X and the only center on Y.
  assert.deepEqual(first[0].sprite, [
    1, 0, 0, 0,
    0, 0, 1, 1,
    0.25, 0.5, 0.75, 0.5,
  ]);
  for (const key of ["vertex", "index"]) assert.equal(new Set(first.map((d) => d[key])).size, 1);
  for (const key of ["uniform", "spriteBuffer"]) assert.equal(new Set(first.map((d) => d[key])).size, 3);
  assert.deepEqual(first.map((d) => d.pipeline.entry), ["blend", "cutout", "blend"]);
  assert.ok(first.every((d) => d.pipeline.depthStencil == null));
  for (const component of ["color", "alpha"]) {
    const blend = first[0].pipeline.blend[component];
    assert.equal(blend.srcFactor, "one");
    assert.equal(blend.dstFactor, "one-minus-src-alpha");
    assert.equal(blend.operation, "add");
  }
  assert.equal(first[1].pipeline.blend, undefined);
  assert.equal(first[0].material, first[2].material);
  assert.equal(gpu.textureBindings[0][0], gpu.textureBindings[1][0]);
  assert.equal(gpu.textureBindings[0][0].format, "rgba8unorm-srgb");
  assert.deepEqual(gpu.textureBindings.map(([, sampler]) => sampler.magFilter), ["linear", "nearest", "linear"]);
  for (const [, sampler] of gpu.textureBindings) {
    assert.equal(sampler.minFilter, sampler.magFilter);
    assert.equal(sampler.addressModeU, "clamp-to-edge");
    assert.equal(sampler.addressModeV, "clamp-to-edge");
  }

  view.draw();
  assert.equal(gpu.spriteWrites.length, 3);
  assert.equal(gpu.transforms.length, 3);
  view.resize(0, 64);
  view.setSprites([b, a]);
  view.draw();
  assert.equal(gpu.draws.length, 6);
  view.resize(128, 64);
  view.draw();
  const last = gpu.drawBindings.slice(-2);
  assert.deepEqual(last.map((d) => d.sprite.slice(0, 4)), [[1, 0.5, 1, 1], [1, 0, 0, 0]]);
  assert.deepEqual(gpu.drawTransforms.slice(-2).map((m) => m[8]), [0.25, 0.75]);
  assert.equal(last[0].material, first[1].material);
  assert.equal(last[1].pipeline, first[0].pipeline);
  assert.equal(last[0].vertex, first[0].vertex);
  assert.equal(last[1].index, first[1].index);
  assert.equal(gpu.textureUploads.length, 1);
  assert.equal(gpu.pipelineFormats.length, 2);
});

test("interleaved sprite images share a sampler and can be released independently", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  const a = sprite(view.registerSpriteImage(png));
  const b = sprite(view.registerSpriteImage(png));
  view.setSprites([a, b, a]);
  view.draw();
  const [first, second, repeated] = gpu.textureBindings;
  assert.notEqual(first[0], second[0]);
  assert.equal(first[0], repeated[0]);
  assert.equal(first[1], second[1]);

  view.setSprites([b]);
  view.releaseSpriteImage(a.image);
  assert.throws(() => view.setSprites([a, b]), error("INVALID_SPRITE_IMAGE_ID"));
  view.draw();
  assert.equal(gpu.textureBindings.at(-1)[0], second[0]);
  assert.equal(gpu.textureUploads.length, 2);
  assert.equal(gpu.pipelineFormats.length, 1);
});

test("sprite replacement is atomic across bad inputs, foreign views, release and disposal", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  const other = await createView(gpu.canvas, clear);
  t.after(() => { view.dispose(); other.dispose(); });
  view.resize(64, 64);
  const image = view.registerSpriteImage(png);
  const extra = view.registerSpriteImage(png);
  const foreign = other.registerSpriteImage(png);
  const original = sprite(image);
  const replacement = sprite(extra, 0.5);
  view.setSprites([original]);
  assert.throws(() => view.registerSpriteImage([1]), error("INVALID_TEXTURE"));
  assert.throws(() => view.registerSpriteImage(Uint8Array.of(0)), error("INVALID_TEXTURE"));
  assert.throws(() => view.setSprites(null), error("INVALID_SPRITE"));
  for (const invalid of [
    { tint: [-1, 0, 0] }, { tint: [0, 1.01, 0] }, { tint: [NaN, 0, 1] }, { tint: [0, 0] },
    { flipX: 0 }, { alpha: "opaque" }, { filter: "bilinear" },
  ]) {
    assert.throws(() => view.setSprites([replacement, { ...original, ...invalid }]), error("INVALID_SPRITE"));
  }
  for (const x of [NaN, Infinity, 1e40]) {
    assert.throws(() => view.setSprites([replacement, sprite(image, x)]), error("INVALID_TRANSFORM_2D"));
  }
  assert.throws(() => view.setSprites([replacement, sprite(foreign)]), error("INVALID_SPRITE_IMAGE_ID"));
  assert.throws(() => other.releaseSpriteImage(image), error("INVALID_SPRITE_IMAGE_ID"));
  assert.throws(() => view.releaseSpriteImage(image), error("SPRITE_IMAGE_IN_USE"));
  view.releaseSpriteImage(extra);
  assert.throws(() => view.setSprites([replacement]), error("INVALID_SPRITE_IMAGE_ID"));
  view.draw();
  assert.equal(gpu.draws.length, 1);
  assert.equal(gpu.drawTransforms[0][8], 0);
  assert.equal(gpu.textureUploads.length, 1);
  view.setSprites([]);
  view.releaseSpriteImage(image);
  assert.throws(() => view.releaseSpriteImage(image), error("INVALID_SPRITE_IMAGE_ID"));
  assert.notEqual(view.registerSpriteImage(png), image);
  assert.throws(() => view.setSprites([original]), error("INVALID_SPRITE_IMAGE_ID"));
  view.draw();
  assert.equal(gpu.draws.length, 1);
  view.dispose();
  view.dispose();
  assert.throws(() => view.registerSpriteImage(png), error("VIEW_DISPOSED"));
  assert.throws(() => view.setSprites([]), error("VIEW_DISPOSED"));
  assert.throws(() => view.releaseSpriteImage(image), error("VIEW_DISPOSED"));
});

test("sprites coexist with a pending main texture, RGB placements, clipping and a guide", async (t) => {
  const gpu = recordWebGpu("bgra8unorm");
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  const points = [[-1, 1], [-1, -1], [1, -1]];
  const mesh = { vertices: points.map((position) => ({ position, uv: [0, 0] })), indices: [0, 1, 2] };
  const rgb = { vertices: points.map((position) => ({ position, color: [0, 1, 0] })), indices: [0, 1, 2] };
  const slow = Promise.withResolvers();
  const pending = view.loadTexture(mesh, () => slow.promise);
  const image = view.registerSpriteImage(png);
  view.setSprites([sprite(image)]);
  view.draw();
  assert.equal(gpu.draws.length, 1);
  view.setTextureSampling({ address: "repeat", filter: "nearest" });
  view.setTextureUvScale([8, 8]);
  view.setTextureColorSpace("linear");
  view.addPlacement(view.registerMesh(rgb), pose(0.5));
  view.setGuideMesh(rgb);
  view.setSceneClip({ origin: [8, 8], size: [32, 32] });
  slow.resolve(png);
  assert.equal(await pending, true);
  view.draw();
  assert.deepEqual(gpu.drawBindings.slice(-4).map((d) => d.vertex.label),
    ["Textured vertices", "Vertex colors and positions", "Textured vertices", "Vertex colors and positions"]);
  const [main, placement, overlay, guide] = gpu.drawBindings.slice(-4);
  assert.equal(main.pipeline.blend, undefined);
  assert.equal(main.material.entries[1].resource.addressModeU, "repeat");
  assert.equal(placement.material, undefined);
  assert.equal(overlay.pipeline.entry, "blend");
  assert.equal(overlay.material.entries[1].resource.magFilter, "linear");
  assert.equal(overlay.material.entries[1].resource.addressModeU, "clamp-to-edge");
  assert.equal(guide.spriteBuffer, undefined);
  assert.equal(guide.material, undefined);
  assert.deepEqual(gpu.scissors.slice(-2), [[8, 8, 32, 32], [0, 0, 64, 64]]);
  assert.deepEqual(gpu.textureUploads[1], Uint8Array.of(255, 128, 8, 128, 0, 255, 0, 0));
  assert.deepEqual(gpu.uvScales, [[8, 8]]);
  assert.ok(gpu.pipelineFormats.every((f) => f === "bgra8unorm-srgb"));
  view.setSprites([]);
  view.releaseSpriteImage(image);
  const before = gpu.draws.length;
  view.draw();
  assert.equal(gpu.draws.length, before + 3);
  assert.equal(gpu.textureUploads.length, 2);
});

test("sprite regions share one upload and update only parameters when a region changes", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  const image = view.registerSpriteImage(png);
  const left = { ...sprite(image, -0.25), region: { origin: [0, 0], size: [1, 1] } };
  const right = { ...sprite(image, 0.25), filter: "nearest", region: { origin: [1, 0], size: [1, 1] } };
  const whole = { ...sprite(image, 0), filter: "nearest" };
  view.setSprites([left, right, whole]);
  view.draw();

  assert.equal(gpu.textureUploads.length, 1);
  assert.deepEqual(gpu.drawBindings.map((d) => d.sprite.slice(4)), [
    [0, 0, 0.5, 1, 0.25, 0.5, 0.25, 0.5],
    [0.5, 0, 0.5, 1, 0.75, 0.5, 0.75, 0.5],
    [0, 0, 1, 1, 0.25, 0.5, 0.75, 0.5],
  ]);
  const uploads = gpu.textureUploads.length;
  const pipelines = gpu.pipelines.length;
  const quad = gpu.buffers.filter((buffer) =>
    buffer.label === "Textured vertices" || buffer.label === "Textured triangle indices");
  const writes = gpu.spriteWrites.length;
  const before = gpu.draws.length;

  view.setSprites([{ ...left, region: { origin: [1, 0], size: [1, 1] } }, right, whole]);
  view.draw();
  assert.equal(gpu.draws.length, before + 3);
  assert.equal(gpu.textureUploads.length, uploads);
  assert.equal(gpu.pipelines.length, pipelines);
  assert.deepEqual(gpu.buffers.filter((buffer) =>
    buffer.label === "Textured vertices" || buffer.label === "Textured triangle indices"), quad);
  assert.equal(gpu.spriteWrites.length, writes + 1);
  assert.deepEqual(gpu.drawBindings.slice(-3).map((d) => d.sprite.slice(4)), [
    [0.5, 0, 0.5, 1, 0.75, 0.5, 0.75, 0.5],
    [0.5, 0, 0.5, 1, 0.75, 0.5, 0.75, 0.5],
    [0, 0, 1, 1, 0.25, 0.5, 0.75, 0.5],
  ]);
});

test("sprite regions reject invalid rectangles atomically and share image ownership", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  const other = await createView(gpu.canvas, clear);
  t.after(() => { view.dispose(); other.dispose(); });
  view.resize(64, 64);
  const image = view.registerSpriteImage(png);
  const extra = view.registerSpriteImage(png);
  const foreign = other.registerSpriteImage(png);
  const original = { ...sprite(image), region: { origin: [0, 0], size: [1, 1] } };
  view.setSprites([original]);

  for (const region of [
    { origin: [0, 0], size: [0, 1] },
    { origin: [0, 0], size: [1, 0] },
    { origin: [2, 0], size: [1, 1] },
    { origin: [1, 0], size: [2, 1] },
    { origin: [0, 1], size: [1, 1] },
    { origin: [0xffffffff, 0], size: [1, 1] },
    { origin: [0, 0xffffffff], size: [1, 1] },
    { origin: [-1, 0], size: [1, 1] },
    { origin: [0.5, 0], size: [1, 1] },
    { origin: [NaN, 0], size: [1, 1] },
    { origin: [Infinity, 0], size: [1, 1] },
    { origin: [0, 0], size: [Infinity, 1] },
    { origin: [0, 0], size: [0x100000000, 1] },
    { origin: [0], size: [1, 1] },
    { origin: [0, 0], size: [1] },
    { origin: ["0", 0], size: [1, 1] },
    {},
    null,
  ]) {
    assert.throws(
      () => view.setSprites([sprite(extra, 0.5), { ...original, region }]),
      error("INVALID_SPRITE_REGION"),
      JSON.stringify(region),
    );
  }
  assert.throws(() => view.setSprites([
    sprite(extra, 0.5),
    { ...original, image: foreign },
  ]), error("INVALID_SPRITE_IMAGE_ID"));

  view.draw();
  assert.equal(gpu.draws.length, 1);
  assert.equal(gpu.textureUploads.length, 1);
  assert.equal(gpu.drawTransforms.at(-1)[8], 0);
  assert.deepEqual(gpu.drawBindings[0].sprite.slice(4), [0, 0, 0.5, 1, 0.25, 0.5, 0.25, 0.5]);

  assert.throws(() => view.releaseSpriteImage(image), error("SPRITE_IMAGE_IN_USE"));
  view.releaseSpriteImage(extra);
  assert.throws(() => view.setSprites([{ ...original, image: extra }]),
    error("INVALID_SPRITE_IMAGE_ID"));
  view.draw();
  assert.equal(gpu.draws.length, 2);
  assert.equal(gpu.textureUploads.length, 1);
  view.setSprites([]);
  view.releaseSpriteImage(image);
  assert.throws(() => view.setSprites([original]), error("INVALID_SPRITE_IMAGE_ID"));
});

test("sprite groups bind one aligned uniform range per active group and update only changed grayscale", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  const image = view.registerSpriteImage(png);
  const other = view.registerSpriteImage(png);
  const a = sprite(image, -0.5);
  const b = { ...sprite(image, 0), tint: [0.25, 0.75, 1], alpha: "cutout", filter: "nearest" };
  const banner = { ...sprite(other, 0.5), tint: [0.1, 0.8, 0.9] };
  view.setSpriteGroups([
    { draws: [a, b], grayscale: 1 },
    { draws: [], grayscale: 0.25 },
    { draws: [banner], grayscale: 0 },
  ]);
  view.draw();

  assert.equal(gpu.draws.length, 3);
  const first = gpu.drawBindings.slice();
  assert.deepEqual(gpu.drawTransforms.map((m) => m[8]), [-0.5, 0, 0.5]);
  assert.equal(new Set(first.map((d) => d.spriteGroup)).size, 1);
  const groupBinding = first[0].spriteGroup;
  assert.equal(groupBinding.entries[0].resource.buffer.label, "Sprite group parameters");
  assert.equal(first[0].spriteGroupBuffer, groupBinding.entries[0].resource.buffer);
  assert.equal(first[0].spriteGroupOffset, first[1].spriteGroupOffset);
  assert.notEqual(first[0].spriteGroupOffset, first[2].spriteGroupOffset);
  const stride = groupBinding.entries[0].resource.buffer.ranges;
  assert.equal(stride.get(first[0].spriteGroupOffset)[0], 1);
  assert.equal(stride.get(first[2].spriteGroupOffset)[0], 0);
  assert.deepEqual(gpu.spriteGroupWrites.map(({ offset }) => offset),
    [first[0].spriteGroupOffset, first[2].spriteGroupOffset]);
  assert.equal(first[2].spriteGroupOffset % 256, 0);
  assert.equal(first[2].spriteGroupOffset, first[0].spriteGroupOffset + 256);

  const before = {
    buffers: gpu.buffers.length,
    shaderModules: gpu.shaderModules.length,
    pipelines: gpu.pipelines.length,
    bindGroups: gpu.bindGroups.length,
    bindGroupLayouts: gpu.bindGroupLayouts.length,
    pipelineLayouts: gpu.pipelineLayouts.length,
    textures: gpu.textures.length,
    samplers: gpu.samplers.length,
    textureUploads: gpu.textureUploads.length,
    spriteWrites: gpu.spriteWrites.length,
    transforms: gpu.transforms.length,
    groupWrites: gpu.spriteGroupWrites.length,
    draws: gpu.draws.length,
  };
  view.setSpriteGroups([
    { draws: [a, b], grayscale: 0.5 },
    { draws: [], grayscale: 0.25 },
    { draws: [banner], grayscale: 0 },
  ]);
  view.draw();
  assert.equal(gpu.draws.length, before.draws + 3);
  for (const key of ["buffers", "shaderModules", "pipelines", "bindGroups", "bindGroupLayouts",
    "pipelineLayouts", "textures", "samplers", "textureUploads", "spriteWrites", "transforms"]) {
    assert.equal(gpu[key].length, before[key], key);
  }
  assert.equal(gpu.spriteGroupWrites.length, before.groupWrites + 1);
  const updated = gpu.spriteGroupWrites.at(-1);
  assert.equal(updated.offset, first[0].spriteGroupOffset);
  assert.deepEqual(updated.values, [0.5, 0, 0, 0]);
  const second = gpu.drawBindings.slice(-3);
  assert.deepEqual(second.map((d) => d.spriteGroupOffset),
    [first[0].spriteGroupOffset, first[0].spriteGroupOffset, first[2].spriteGroupOffset]);
  assert.equal(second[0].spriteGroupBuffer, first[0].spriteGroupBuffer);
  assert.equal(second[0].spriteGroupBuffer.ranges.get(second[0].spriteGroupOffset)[0], 0.5);
  assert.equal(second[2].spriteGroupBuffer.ranges.get(second[2].spriteGroupOffset)[0], 0);
  assert.equal(second[1].pipeline.entry, "cutout");
  assert.equal(second[0].pipeline.entry, "blend");

  view.setSprites([a, b, banner]);
  view.draw();
  const old = gpu.drawBindings.slice(-3);
  assert.ok(old.every((d) => d.spriteGroupOffset === 0));
  assert.equal(old[0].spriteGroupBuffer.ranges.get(0)[0], 0);
  assert.equal(gpu.draws.length, before.draws + 6);
  assert.equal(gpu.spriteGroupWrites.length, before.groupWrites + 2);
});

test("sprite groups reject invalid values atomically and preserve image ownership and disposal", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  const other = await createView(gpu.canvas, clear);
  t.after(() => { view.dispose(); other.dispose(); });
  view.resize(64, 64);
  const image = view.registerSpriteImage(png);
  const extra = view.registerSpriteImage(png);
  const foreign = other.registerSpriteImage(png);
  const original = sprite(image, -0.25);
  const replacement = sprite(extra, 0.5);
  view.setSpriteGroups([{ draws: [original], grayscale: 0.75 }]);
  view.draw();
  const accepted = gpu.drawBindings.at(-1);
  assert.equal(accepted.spriteGroupBuffer.ranges.get(accepted.spriteGroupOffset)[0], 0.75);

  for (const group of [
    null, {}, [], { draws: [replacement] }, { draws: null, grayscale: 0 },
    { draws: [replacement], grayscale: "0.5" },
  ]) {
    assert.throws(() => view.setSpriteGroups([{ draws: [original], grayscale: 0 }, group]),
      error("INVALID_SPRITE_GROUP"));
  }
  for (const grayscale of [-0.1, 1.1, NaN, Infinity, -Infinity]) {
    assert.throws(() => view.setSpriteGroups([
      { draws: [original], grayscale: 0.25 },
      { draws: [replacement], grayscale },
    ]), error("INVALID_SPRITE_GROUP"));
  }
  assert.throws(() => view.setSpriteGroups(null), error("INVALID_SPRITE_GROUP"));
  for (const invalid of [
    { tint: [-1, 0, 0] }, { tint: [0, 1.01, 0] }, { tint: [NaN, 0, 1] },
    { flipX: 0 }, { alpha: "opaque" }, { filter: "bilinear" },
  ]) {
    assert.throws(() => view.setSpriteGroups([
      { draws: [original], grayscale: 0.25 },
      { draws: [{ ...replacement, ...invalid }], grayscale: 0.5 },
    ]), error("INVALID_SPRITE"));
  }
  for (const x of [NaN, Infinity, 1e40]) {
    assert.throws(() => view.setSpriteGroups([
      { draws: [original], grayscale: 0.25 },
      { draws: [sprite(extra, x)], grayscale: 0.5 },
    ]), error("INVALID_TRANSFORM_2D"));
  }
  assert.throws(() => view.setSpriteGroups([
    { draws: [original], grayscale: 0.25 },
    { draws: [{ ...replacement, region: { origin: [2, 0], size: [1, 1] } }], grayscale: 0.5 },
  ]), error("INVALID_SPRITE_REGION"));
  assert.throws(() => view.setSpriteGroups([
    { draws: [original], grayscale: 0.25 },
    { draws: [{ ...replacement, image: foreign }], grayscale: 0.5 },
  ]), error("INVALID_SPRITE_IMAGE_ID"));
  assert.throws(() => view.releaseSpriteImage(image), error("SPRITE_IMAGE_IN_USE"));
  assert.throws(() => other.releaseSpriteImage(image), error("INVALID_SPRITE_IMAGE_ID"));

  view.draw();
  const preserved = gpu.drawBindings.at(-1);
  assert.equal(preserved.spriteGroupOffset, accepted.spriteGroupOffset);
  assert.equal(preserved.spriteGroupBuffer.ranges.get(preserved.spriteGroupOffset)[0], 0.75);
  assert.equal(gpu.drawTransforms.at(-1)[8], -0.25);
  assert.equal(gpu.textureUploads.length, 1);

  view.releaseSpriteImage(extra);
  assert.throws(() => view.setSpriteGroups([
    { draws: [replacement], grayscale: 0.5 },
  ]), error("INVALID_SPRITE_IMAGE_ID"));

  view.setSpriteGroups([{ draws: [], grayscale: 1 }]);
  const emptyDraws = gpu.draws.length;
  view.draw();
  assert.equal(gpu.draws.length, emptyDraws);
  view.setSpriteGroups([{ draws: [original], grayscale: 1e-50 }]);
  view.draw();
  assert.deepEqual(gpu.spriteGroupWrites.at(-1).values, [0, 0, 0, 0]);
  view.setSpriteGroups([]);
  const clearedDraws = gpu.draws.length;
  view.draw();
  assert.equal(gpu.draws.length, clearedDraws);
  view.releaseSpriteImage(image);
  assert.throws(() => view.setSpriteGroups([{ draws: [original], grayscale: 0 }]),
    error("INVALID_SPRITE_IMAGE_ID"));
  view.dispose();
  assert.throws(() => view.setSpriteGroups([]), error("VIEW_DISPOSED"));
});
