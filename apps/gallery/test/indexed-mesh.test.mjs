import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { mountRustDemo } from "../../../demos/rust/web/rust-demo.mjs";

test("both web clients submit indexed fills and edges and preserve them after rejection", async () => {
  const uploads = [];
  const edgeUploads = [];
  const draws = [];
  let topology;
  const queue = {
    writeBuffer(buffer, _offset, bytes) {
      if (buffer.label === "Triangle indices" || buffer.label === "Triangle edge indices") {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const indices = Array.from({ length: bytes.byteLength / 4 }, (_, i) => payload.getUint32(i * 4, true));
        (buffer.label === "Triangle indices" ? uploads : edgeUploads).push(indices);
      }
    },
    submit() {},
  };
  const pass = {
    setPipeline(pipeline) {
      topology = pipeline.topology;
    },
    setVertexBuffer() {},
    setIndexBuffer(buffer, format) {
      assert.equal(format, "uint32");
      assert.equal(buffer.label, topology === "line-list" ? "Triangle edge indices" : "Triangle indices");
    },
    drawIndexed(count) {
      draws.push([topology, count]);
    },
    end() {},
  };
  const device = {
    queue,
    limits: { maxTextureDimension2D: 8192, maxBufferSize: 268435456 },
    lost: new Promise(() => {}),
    createBuffer: ({ label, size }) => ({ label, size }),
    createShaderModule: () => ({}),
    createRenderPipeline: ({ primitive }) => ({ topology: primitive.topology }),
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
  const fill = ["triangle-list", 6];
  const lines = ["line-list", 12];
  assert.deepEqual(draws, Array(6).fill(fill));
  assert.deepEqual(edgeUploads, []);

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
