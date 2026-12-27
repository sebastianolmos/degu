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
