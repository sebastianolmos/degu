import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { mountRustDemo } from "../../../demos/rust/web/rust-demo.mjs";

test("both web clients submit indexed draws and preserve the mesh after a rejected replacement", async () => {
  const uploads = [];
  const draws = [];
  const queue = {
    writeBuffer(buffer, _offset, bytes) {
      if (buffer.label === "Triangle indices") {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        uploads.push(Array.from({ length: bytes.byteLength / 4 }, (_, i) => payload.getUint32(i * 4, true)));
      }
    },
    submit() {},
  };
  const pass = {
    setPipeline() {},
    setVertexBuffer() {},
    setIndexBuffer(_buffer, format) {
      assert.equal(format, "uint32");
    },
    drawIndexed(count) {
      draws.push(count);
    },
    end() {},
  };
  const device = {
    queue,
    limits: { maxTextureDimension2D: 8192 },
    lost: new Promise(() => {}),
    createBuffer: ({ label }) => ({ label }),
    createShaderModule: () => ({}),
    createRenderPipeline: () => ({}),
    createCommandEncoder: () => ({ label: "", beginRenderPass: () => pass, finish: () => ({}) }),
  };
  const context = {
    configure() {},
    getCurrentTexture: () => ({ createView: () => ({}) }),
  };
  const canvas = { getContext: () => context };
  globalThis.Window = class Window {};
  globalThis.document = {};
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => "rgba8unorm",
      },
    },
  });
  globalThis.fetch = async (url) => new Response(await readFile(url), {
    headers: { "Content-Type": "application/wasm" },
  });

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
  assert.deepEqual(draws, [6, 6, 6, 6, 6, 6]);
});
