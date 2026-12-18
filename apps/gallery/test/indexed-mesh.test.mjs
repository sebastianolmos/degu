import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createView, DeguError } from "@degu-gfx/core";
import { build } from "vite";
import { mountRustDemo } from "../../../demos/rust/web/rust-demo.mjs";

function recordWebGpu() {
  const uploads = [];
  const edgeUploads = [];
  const draws = [];
  const vertexUploads = [];
  const transforms = [];
  let topology;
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
      }
    },
    submit() {},
  };
  const pass = {
    setPipeline(pipeline) {
      topology = pipeline.topology;
    },
    setVertexBuffer() {},
    setBindGroup(slot, group) {
      assert.equal(slot, 0);
      assert.equal(group.entries[0].resource.buffer.label, "2D transform");
    },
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
    createBindGroupLayout: (descriptor) => descriptor,
    createBindGroup: (descriptor) => descriptor,
    createPipelineLayout: (descriptor) => descriptor,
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
  return { canvas, uploads, edgeUploads, draws, vertexUploads, transforms };
}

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

test("Pivot submits the two orders without reuploading the mesh and resumes from its paused angle", async () => {
  // Compile the real TypeScript entry even on supported Node versions without type stripping.
  const [{ output }] = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: { entry: fileURLToPath(import.meta.resolve("@degu-gfx/demo-typescript/pivot")), formats: ["es"] },
      rollupOptions: {
        external: ["@degu-gfx/core"],
        output: { paths: { "@degu-gfx/core": import.meta.resolve("@degu-gfx/core") } },
      },
    },
  });
  const { mountPivot } = await import(`data:text/javascript,${encodeURIComponent(output[0].code)}`);
  const { canvas, uploads, vertexUploads, draws, transforms } = recordWebGpu();
  function near(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-6, `received ${actual}, expected ${expected}`);
  }

  for (const mount of [mountPivot, (canvas) => mountRustDemo(canvas, "pivot")]) {
    const firstUpload = uploads.length;
    const firstVertices = vertexUploads.length;
    const firstDraw = draws.length;
    const client = await mount(canvas);
    client.draw(64, 64);
    const initial = transforms.at(-1);
    near(initial[0], Math.sqrt(3) / 2);
    near(initial[1], 0.5);
    near(initial[8], 0.35);
    near(initial[9], 0);
    const beforePause = transforms.length;
    client.setPaused(true);
    client.draw(64, 64, 0.1);
    assert.equal(transforms.length, beforePause);

    client.setTranslateFirst(true);
    client.draw(64, 0, 0.1);
    assert.equal(transforms.length, beforePause);
    assert.equal(draws.length, firstDraw + 2);
    client.draw(64, 64);
    const reversed = transforms.at(-1);
    assert.deepEqual(reversed.slice(0, 8), initial.slice(0, 8));
    near(reversed[8], 0.35 * Math.sqrt(3) / 2);
    near(reversed[9], 0.175);

    client.move(0, 1);
    client.draw(64, 64);
    near(transforms.at(-1)[8], reversed[8] - 0.025);
    near(transforms.at(-1)[9], reversed[9] + 0.05 * Math.sqrt(3) / 2);
    client.setPaused(false);
    client.draw(0, 64, 90);
    client.draw(64, 64, 0.1);
    near(transforms.at(-1)[0], Math.cos(Math.PI / 6 + 0.075));
    assert.equal(uploads.length, firstUpload + 1);
    assert.equal(uploads.at(-1).length, 18);
    assert.equal(vertexUploads.length, firstVertices + 1);
    assert.equal(vertexUploads.at(-1).length, 12 * 5);
    client.dispose();
  }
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
