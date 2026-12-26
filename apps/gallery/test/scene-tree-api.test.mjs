import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { beforeEach } from "node:test";
import { createSceneTree2d, DeguError } from "@degu-gfx/core";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach((t) => {
  isolateBrowserGlobals(t);
  globalThis.fetch = async (url) => new Response(await readFile(url), {
    headers: { "Content-Type": "application/wasm" },
  });
});

const translate = (x, y) => [[1, 0], [0, 1], [x, y]];
const error = (code) => (cause) => cause instanceof DeguError && cause.code === code;

test("a scene tree composes affine poses and updates only the affected descendants", async (t) => {
  const tree = await createSceneTree2d();
  t.after(() => tree.dispose());
  const rotation = [[0, 1], [-1, 0], [3, 4]];
  const root = tree.addNode(rotation);
  const child = tree.addNode(translate(2, 0), root);
  const shear = [[1, 0], [2, 1], [0, 1]];
  const leaf = tree.addNode(shear, child);
  const otherRoot = tree.addNode(translate(-3, 0));
  const otherLeaf = tree.addNode(shear, otherRoot);

  rotation[2][0] = 90;
  assert.deepEqual(tree.worldTransform(child)[2], [3, 6]);
  assert.deepEqual(tree.worldTransform(leaf), [[0, 1], [-1, 2], [2, 6]]);
  const before = tree.worldTransform(otherLeaf);
  tree.setLocalTransform(root, translate(4, 5));
  assert.deepEqual(tree.worldTransform(leaf), [[1, 0], [2, 1], [6, 6]]);
  assert.deepEqual(tree.worldTransform(otherLeaf), before);
});

test("a scene tree rejects invalid input and invalidates its tokens on disposal", async (t) => {
  const tree = await createSceneTree2d();
  const other = await createSceneTree2d();
  t.after(() => { tree.dispose(); other.dispose(); });
  const root = tree.addNode(translate(2, 3));
  const child = tree.addNode(translate(4, 5), root);
  const foreign = other.addNode(translate(0, 0));
  const invalidNode = error("INVALID_SCENE_NODE_ID");
  const invalidTransform = error("INVALID_TRANSFORM_2D");

  assert.throws(() => tree.addNode(translate(0, 0), foreign), invalidNode);
  assert.throws(() => tree.setLocalTransform(foreign, translate(0, 0)), invalidNode);
  assert.throws(() => tree.worldTransform({}), invalidNode);
  assert.throws(() => tree.addNode([[1, 0]], root), invalidTransform);
  assert.throws(() => tree.setLocalTransform(root, translate(Number.MAX_VALUE, 0)), invalidTransform);
  assert.deepEqual(tree.worldTransform(child)[2], [6, 8]);

  tree.dispose();
  tree.dispose();
  const disposed = error("SCENE_TREE_DISPOSED");
  assert.throws(() => tree.addNode(translate(0, 0)), disposed);
  assert.throws(() => tree.setLocalTransform(root, translate(0, 0)), disposed);
  assert.throws(() => tree.worldTransform(child), disposed);
  assert.throws(() => other.worldTransform(root), invalidNode);
  assert.deepEqual(other.worldTransform(foreign), translate(0, 0));
});

test("finite local poses can overflow during world composition and recover after an edit", async (t) => {
  const tree = await createSceneTree2d();
  t.after(() => tree.dispose());
  const large = translate(3e38, 0);
  const parent = tree.addNode(large);
  const child = tree.addNode(large, parent);
  assert.throws(() => tree.worldTransform(child), error("WORLD_TRANSFORM_OVERFLOW"));
  tree.setLocalTransform(parent, translate(0, 0));
  assert.deepEqual(tree.worldTransform(child)[2], [Math.fround(3e38), 0]);
});
