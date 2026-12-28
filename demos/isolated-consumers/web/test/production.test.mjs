import assert from "node:assert/strict";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { createTimeStepper, createView, DeguError } from "@degu-gfx/core";
import { preview } from "vite";

const base = "/degu/test/";

function recordWebGpu(canvas, events) {
  const pass = {
    setPipeline(pipeline) {
      assert.equal(pipeline.topology, "triangle-list");
    },
    setVertexBuffer(_slot, buffer) {
      assert.equal(buffer.label, "Vertex colors and positions");
    },
    setBindGroup(slot, group) {
      assert.equal(slot, 0);
      assert.equal(group.entries[0].resource.buffer.label, "2D transform");
    },
    setIndexBuffer(buffer, format) {
      assert.equal(buffer.label, "Triangle indices");
      assert.equal(format, "uint32");
    },
    drawIndexed(count) {
      events.push(["drawIndexed", count]);
    },
    end() {
      events.push(["end"]);
    },
  };
  const device = {
    queue: {
      writeBuffer({ label }, _offset, bytes) {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (label === "Vertex colors and positions") {
          events.push(["vertices", Array.from({ length: bytes.byteLength / 4 },
            (_, i) => payload.getFloat32(i * 4, true))]);
        } else if (label === "Triangle indices") {
          events.push(["indices", Array.from({ length: bytes.byteLength / 4 },
            (_, i) => payload.getUint32(i * 4, true))]);
        } else if (label === "2D transform") {
          assert.deepEqual(Array.from({ length: bytes.byteLength / 4 },
            (_, i) => payload.getFloat32(i * 4, true)), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
        }
      },
      writeTexture() {},
      submit() {
        events.push(["submit"]);
      },
    },
    limits: { maxTextureDimension2D: 8192, maxBufferSize: 268435456 },
    lost: new Promise(() => {}),
    createBuffer: ({ label, size, mappedAtCreation }) => ({
      label, size,
      ...(mappedAtCreation ? { getMappedRange: () => new ArrayBuffer(size), unmap() {} } : {}),
    }),
    createTexture: ({ label }) => ({ label, createView: (descriptor) => descriptor ?? {}, destroy() {} }),
    createSampler: (descriptor) => descriptor,
    createBindGroupLayout: (descriptor) => descriptor,
    createBindGroup: (descriptor) => descriptor,
    createPipelineLayout: (descriptor) => descriptor,
    pushErrorScope() {},
    popErrorScope: () => Promise.resolve(null),
    createShaderModule: ({ label, code }) => ({
      label, code,
      getCompilationInfo: () => Promise.resolve({
        messages: String(code).includes("BROKEN") ? [{
          message: "broken shader", type: "error", lineNum: 1, linePos: 1, offset: 1, length: 1,
        }] : [],
      }),
    }),
    createRenderPipeline: ({ primitive }) => ({ topology: primitive.topology }),
    createCommandEncoder: () => ({
      label: "",
      beginRenderPass({ colorAttachments: [attachment] }) {
        assert.equal(attachment.loadOp, "clear");
        const { r, g, b, a } = attachment.clearValue;
        for (const channel of [r, g, b]) assert.ok(Math.abs(channel - 0.02) < 0.000001);
        assert.equal(a, 1);
        events.push(["clear"]);
        return pass;
      },
      finish: () => ({}),
    }),
  };
  canvas.getContext = () => ({
    configure() {},
    getCurrentTexture: () => ({ createView: () => ({}) }),
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => "rgba8unorm",
      },
    },
  });
}

function recordVirtualGamepadWebGpu(canvas, events) {
  const pass = {
    setScissorRect(...rect) {
      events.push(["scissor", ...rect]);
    },
    setPipeline(pipeline) {
      events.push(["pipeline", pipeline.topology]);
    },
    setVertexBuffer(_slot, buffer) {
      assert.equal(buffer.label, "Collider overlay vertices");
    },
    setBindGroup(slot, group) {
      assert.equal(slot, 0);
      assert.equal(group.entries[0].resource.buffer.label, "2D transform");
    },
    setIndexBuffer(buffer, format) {
      assert.equal(buffer.label, "Collider overlay indices");
      assert.equal(format, "uint32");
    },
    drawIndexed(count) {
      events.push(["drawIndexed", count]);
    },
    end() {},
  };
  const device = {
    queue: {
      writeBuffer() {},
      writeTexture() {},
      submit() {
        events.push(["submit"]);
      },
    },
    limits: { maxTextureDimension2D: 8192, maxBufferSize: 268435456 },
    lost: new Promise(() => {}),
    createBuffer: ({ label, size, mappedAtCreation }) => ({
      label, size,
      ...(mappedAtCreation ? { getMappedRange: () => new ArrayBuffer(size), unmap() {} } : {}),
    }),
    createTexture: ({ label }) => ({ label, createView: () => ({}), destroy() {} }),
    createBindGroupLayout: (descriptor) => descriptor,
    createBindGroup: (descriptor) => descriptor,
    createPipelineLayout: (descriptor) => descriptor,
    createShaderModule: ({ label, code }) => ({ label, code }),
    createRenderPipeline: ({ primitive, label }) => ({ topology: primitive.topology, label }),
    createCommandEncoder: () => ({
      label: "",
      beginRenderPass({ label, colorAttachments: [attachment] }) {
        if (label === "Controls") {
          return {
            setViewport() {}, setPipeline() {}, setBindGroup() {}, setScissorRect() {},
            setVertexBuffer() {}, setIndexBuffer() {}, end() {}, drawIndexed() {},
          };
        }
        const { r, g, b, a } = attachment.clearValue;
        for (const channel of [r, g, b]) assert.ok(Math.abs(channel - 0.02) < 0.000001);
        assert.equal(a, 1);
        events.push(["clear"]);
        return pass;
      },
      finish: () => ({}),
    }),
  };
  canvas.getContext = () => ({
    configure() {},
    getCurrentTexture: () => ({ createView: () => ({}) }),
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      gpu: {
        requestAdapter: async () => ({ requestDevice: async () => device }),
        getPreferredCanvasFormat: () => "rgba8unorm",
      },
    },
  });
}

test("the installed ESM entry reports a missing WebGPU API", async () => {
  await assert.rejects(createView({}, [0, 0, 0, 1]),
    (error) => error instanceof DeguError && error.code === "GPU_UNAVAILABLE");
});

test("the installed facade exposes opt-in controls backed by its bundled Wasm", async (t) => {
  const canvas = {};
  globalThis.Window = class Window {};
  globalThis.document = {};
  recordWebGpu(canvas, []);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  t.after(() => view.dispose());
  view.resize(480, 320);
  view.setControlPanel({ title: "Inspector", widgets: [
    { key: "wireframe", label: "Wireframe", kind: "checkbox", value: false },
  ] });
  view.setControlValue("wireframe", true);
  assert.deepEqual(view.updateControls([], 1), { scene: [], changes: [] });
  assert.throws(() => view.setControlValue("wireframe", 1),
    (error) => error instanceof DeguError && error.code === "INVALID_CONTROLS");
  view.setControlPanel(null);
});

test("the installed facade exposes the two-sampler contract", async (t) => {
  const canvas = {};
  globalThis.Window = class Window {};
  globalThis.document = {};
  recordWebGpu(canvas, []);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  t.after(() => view.dispose());
  const mesh = {
    vertices: [[-1, 1], [-1, -1], [1, -1]].map((position) => ({ position, uv: [0, 0] })),
    indices: [0, 1, 2],
  };
  const red = Uint8Array.from(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
    "base64",
  ));
  assert.throws(() => view.setTexturePairSampling("c", { address: "clamp", filter: "nearest" }),
    (error) => error instanceof DeguError && error.code === "INVALID_TEXTURE");
  view.setTexturePairSampling("a", { address: "clamp", filter: "linear" });
  view.setTexturePairParameters({ mode: "split", x: 12 });
  view.setTexturePairParameters({ mode: "blend", weight: 0.5 });
  assert.throws(() => view.setTexturePairParameters({ mode: "blend", weight: 2 }),
    (error) => error instanceof DeguError && error.code === "INVALID_TEXTURE_PAIR_PARAMETERS");
  assert.throws(() => view.setTexturePairMesh(mesh, red, Uint8Array.of(0)),
    (error) => error instanceof DeguError && error.code === "INVALID_TEXTURE");
});

test("the installed facade exposes the UV distortion contract", async (t) => {
  const canvas = {};
  globalThis.Window = class Window {};
  globalThis.document = {};
  recordWebGpu(canvas, []);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  t.after(() => view.dispose());
  const mesh = {
    vertices: [[-1, 1], [-1, -1], [1, -1]].map((position) => ({ position, uv: [0, 0] })),
    indices: [0, 1, 2],
  };
  const red = Uint8Array.from(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
    "base64",
  ));
  assert.throws(() => view.setUvDistortionParameters(
    { strength: [1.01, 0], phase: [0, 0], noiseEnabled: false }),
  (error) => error instanceof DeguError && error.code === "INVALID_UV_DISTORTION_PARAMETERS");
  assert.throws(() => view.setUvDistortionMesh(mesh, red, Uint8Array.of(0)),
    (error) => error instanceof DeguError && error.code === "INVALID_TEXTURE");
  view.setUvDistortionMesh(mesh, red, red);
  view.setUvDistortionParameters({ strength: [0.04, 0.03], phase: [0.25, 0.5], noiseEnabled: true });
});

test("the installed facade exposes the editable fragment material contract", async (t) => {
  const canvas = {};
  globalThis.Window = class Window {};
  globalThis.document = {};
  recordWebGpu(canvas, []);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  t.after(() => view.dispose());
  const mesh = {
    vertices: [[-1, 1], [-1, -1], [1, -1]].map((position) => ({ position, uv: [0, 0] })),
    indices: [0, 1, 2],
  };
  const source = `@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    return vec4f(uv, parameters.x, 1.0);
}
`;
  assert.throws(() => view.setFragmentMaterialParameters({ split: 2 }),
    (error) => error instanceof DeguError && error.code === "INVALID_FRAGMENT_MATERIAL_PARAMETERS");
  view.setFragmentMaterialParameters({ split: 0.25 });
  assert.deepEqual(await view.applyFragmentMaterial(mesh, source), { status: "installed" });
  const rejected = await view.applyFragmentMaterial(mesh, `${source}\n// BROKEN`);
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.diagnostic.code, "FRAGMENT_MATERIAL_MODULE_ERROR");
  assert.equal(rejected.diagnostic.phase, "module");
  assert.equal(rejected.diagnostic.message, "broken shader");
});

test("the installed facade exposes sprite regions while preserving full-image sprites", async (t) => {
  const canvas = {};
  globalThis.Window = class Window {};
  globalThis.document = {};
  recordWebGpu(canvas, []);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  t.after(() => view.dispose());
  const bytes = Uint8Array.from(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP438DRwPCfgQEAES4DB2Xg3loAAAAASUVORK5CYII=",
    "base64",
  ));
  const image = view.registerSpriteImage(bytes);
  const sprite = {
    image, transform: [[1, 0], [0, 1], [0, 0]],
    tint: [1, 1, 1], flipX: false, alpha: "blend", filter: "nearest",
  };
  view.setSprites([sprite]);
  view.setSprites([{ ...sprite, region: { origin: [0, 0], size: [1, 1] } }]);
  for (const region of [
    { origin: [0, 0], size: [0, 1] },
    { origin: [1, 0], size: [2, 1] },
    { origin: [0xffffffff, 0], size: [1, 1] },
    { origin: [0.5, 0], size: [1, 1] },
    { origin: [NaN, 0], size: [1, 1] },
  ]) {
    assert.throws(() => view.setSprites([{ ...sprite, region }]),
      (error) => error instanceof DeguError && error.code === "INVALID_SPRITE_REGION");
  }
  view.setSpriteGroups([
    { draws: [sprite], grayscale: 1 },
    { draws: [], grayscale: 0.25 },
    { draws: [{ ...sprite, region: { origin: [0, 0], size: [1, 1] } }], grayscale: 0.5 },
  ]);
  view.setSpriteGroups([]);
  for (const grayscale of [-0.1, 1.1, NaN, Infinity]) {
    assert.throws(() => view.setSpriteGroups([{ draws: [sprite], grayscale }]),
      (error) => error instanceof DeguError && error.code === "INVALID_SPRITE_GROUP");
  }
  assert.throws(() => view.setSpriteGroups([{ draws: [sprite] }]),
    (error) => error instanceof DeguError && error.code === "INVALID_SPRITE_GROUP");
});

test("the installed facade exposes the collider overlay contract", async (t) => {
  const canvas = {};
  globalThis.Window = class Window {};
  globalThis.document = {};
  recordWebGpu(canvas, []);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  t.after(() => view.dispose());
  const identity = [[1, 0], [0, 1], [0, 0]];
  const bounds = {
    shape: "bounds", center: [0, 0], size: [1, 0.5], color: [0.2, 0.9, 1, 0.5],
  };
  const circle = {
    shape: "circle", center: [0.25, 0], radius: 0.25, color: [1, 0.7, 0.1, 1],
  };
  view.setColliderOverlays2d(identity, [bounds, circle]);
  view.setColliderOverlays2d(identity, []);
  for (const [transform, overlays] of [
    [[[1, 0], [0, 1], [0, 0]], Array.from({ length: 257 }, () => circle)],
    [[[1e40, 0], [0, 1], [0, 0]], [circle]],
    [identity, [{ ...circle, shape: "box" }]],
    [identity, [{ ...circle, center: [0, NaN] }]],
    [identity, [{ ...circle, radius: 0 }]],
    [identity, [{ ...circle, radius: 1e40 }]],
    [identity, [{ ...bounds, size: [0, 1] }]],
    [identity, [{ ...bounds, size: [1e-50, 1] }]],
    [identity, [{ ...circle, color: [1, 0, 0, 1.1] }]],
    [identity, null],
  ]) {
    assert.throws(() => view.setColliderOverlays2d(transform, overlays),
      (error) => error instanceof DeguError && error.code === "INVALID_COLLIDER_OVERLAY_2D");
  }
});

test("the installed facade exposes the virtual gamepad contract", async (t) => {
  const canvas = {};
  const events = [];
  globalThis.Window = class Window {};
  globalThis.document = {};
  recordVirtualGamepadWebGpu(canvas, events);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  t.after(() => view.dispose());
  const config = {
    boardSize: [480, 270],
    joystickCenter: [72, 202],
    joystickRadius: 40,
    knobRadius: 18,
    deadZone: 6,
    buttonCenter: [408, 202],
    buttonRadius: 36,
    palette: {
      base: [0.1, 0.14, 0.18, 1],
      knob: [0.75, 0.8, 0.85, 1],
      knobActive: [0.2, 0.75, 1, 1],
      button: [0.2, 0.55, 0.35, 1],
      buttonActive: [1, 0.55, 0.15, 1],
    },
  };
  view.resize(480, 270);
  view.setVirtualGamepad(config);
  const active = view.updateVirtualGamepad([
    { type: "start", id: 1, position: [112, 202] },
    { type: "start", id: 2, position: [408, 202] },
  ]);
  assert.ok(Math.abs(active.direction[0] - 1) < 1e-5 && Math.abs(active.direction[1]) < 1e-5);
  assert.equal(active.buttonDown, true);
  view.draw();
  assert.deepEqual(events.filter((event) => event[0] === "drawIndexed"), [
    ["drawIndexed", 192], ["drawIndexed", 192], ["drawIndexed", 192],
  ]);
  assert.deepEqual(events.filter((event) => event[0] === "scissor").at(-1),
    ["scissor", 0, 0, 480, 270]);
  assert.throws(() => view.setVirtualGamepad({ ...config, boardSize: [0, 270] }),
    (cause) => cause instanceof DeguError && cause.code === "INVALID_VIRTUAL_GAMEPAD_CONFIG");
  const cancelled = view.updateVirtualGamepad([{ type: "cancel", id: 2 }]);
  assert.equal(cancelled.buttonDown, false);
  assert.ok(Math.abs(cancelled.direction[0] - 1) < 1e-5);
  view.setVirtualGamepadVisible(false);
  assert.deepEqual(view.updateVirtualGamepad([{ type: "move", id: 1, position: [112, 202] }]), {
    direction: [0, 0], buttonDown: false,
  });
  const draws = events.filter((event) => event[0] === "drawIndexed").length;
  view.draw();
  assert.equal(events.filter((event) => event[0] === "drawIndexed").length, draws);
  view.setVirtualGamepadVisible(true);
  assert.ok(Math.abs(view.updateVirtualGamepad([
    { type: "start", id: 3, position: [112, 202] },
  ]).direction[0] - 1) < 1e-5);
  view.setVirtualGamepad(null);
});

test("the installed time stepper advances without WebGPU and discards paused time", async (t) => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(new URL(url).pathname, /node_modules\/@degu-gfx\/core\/dist\/wasm\/degu_web_bg\.wasm$/);
    return new Response(await readFile(url), { headers: { "Content-Type": "application/wasm" } });
  });
  const clock = await createTimeStepper();
  t.after(() => clock.dispose());
  assert.deepEqual(clock.advance(0.025), { count: 1, seconds: 0.025 });
  clock.setMode("fixed");
  assert.equal(clock.advance(0.05).count, 3);
  clock.setPaused(true);
  assert.equal(clock.advance(20).count, 0);
  clock.setPaused(false);
  assert.equal(clock.advance(1 / 120).count, 0);
  clock.reset();
  assert.equal(clock.advance(1 / 120).count, 0);
  clock.dispose();
  assert.throws(() => clock.advance(0), { code: "TIME_STEPPER_DISPOSED" });
});

test("production clients load their Wasm under the deployment prefix and draw in order", async (t) => {
  const { httpServer } = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
  if (!httpServer.listening) await once(httpServer, "listening");
  t.after(() => new Promise((resolveClose) => httpServer.close(resolveClose)));
  const origin = `http://127.0.0.1:${httpServer.address().port}`;
  const html = await fetch(origin + base).then((response) => {
    assert.equal(response.status, 200);
    return response.text();
  });
  const [, entry] = html.match(/<script[^>]+src="([^"]+\.js)"/);
  assert.ok(entry.startsWith(base));
  const script = await fetch(origin + entry);
  assert.equal(script.status, 200);
  assert.match(script.headers.get("content-type"), /javascript/);
  await script.arrayBuffer();

  for (const client of ["typescript", "rust"]) {
    await t.test(client, { timeout: 10_000 }, async (t) => {
      const events = [];
      const canvas = { width: 480, height: 480 };
      const diagonal = { disabled: true };
      const dispose = { disabled: true };
      let ready;
      const firstStatus = new Promise((resolveStatus) => { ready = resolveStatus; });
      let message;
      const status = {
        set textContent(value) {
          message = value;
          ready(value);
        },
      };
      const elements = { canvas, "#diagonal": diagonal, "#dispose": dispose, "#status": status };
      globalThis.document = {
        querySelector: (selector) => elements[selector] ?? null,
        querySelectorAll: () => [],
        createElement: () => ({ relList: { supports: () => true } }),
      };
      globalThis.Window = class Window {};
      const windowEvents = new EventTarget();
      globalThis.window = globalThis;
      for (const method of ["addEventListener", "removeEventListener", "dispatchEvent"]) {
        window[method] = windowEvents[method].bind(windowEvents);
      }
      globalThis.location = new URL(`${base}?client=${client}`, origin);
      recordWebGpu(canvas, events);

      const fetchedWasm = [];
      const httpFetch = globalThis.fetch;
      t.mock.method(globalThis, "fetch", async (asset, options) => {
        // Node evaluates the bundle from disk. Use its unchanged deployed URL for the HTTP request.
        const url = new URL(asset);
        const pathname = url.protocol === "file:" ? url.pathname.replace(/^\/[a-z]:/i, "") : url.pathname;
        assert.ok(pathname.startsWith(base), pathname);
        assert.ok(pathname.endsWith(".wasm"), pathname);
        const response = await httpFetch(origin + pathname, options);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-type"), "application/wasm");
        fetchedWasm.push(pathname);
        return response;
      });
      // Give each page its own module cache while preserving relative imports and module identity.
      const modules = await mkdtemp(resolve(".production-test-"));
      t.after(() => rm(modules, { recursive: true, force: true }));
      await cp(resolve("dist"), modules, { recursive: true });
      await import(pathToFileURL(resolve(modules, entry.slice(base.length))).href);
      await firstStatus;
      assert.match(message, /Top-left to bottom-right$/);
      assert.equal(diagonal.disabled, false);
      diagonal.onclick();
      assert.match(message, /Bottom-left to top-right$/);
      dispose.onclick();
      window.dispatchEvent(new Event("pagehide"));
      assert.match(message, /View disposed$/);
      assert.equal(diagonal.disabled, true);
      assert.equal(dispose.disabled, true);
      assert.equal(diagonal.onclick, null);

      // Four XY/RGB vertices, two triangles, and one clear before each indexed draw.
      const vertices = ["vertices", [
        -0.75, 0.75, 1, 0, 0,
        -0.75, -0.75, 0, 1, 0,
        0.75, -0.75, 0, 0, 1,
        0.75, 0.75, 1, 1, 1,
      ]];
      const draw = [["clear"], ["drawIndexed", 6], ["end"], ["submit"]];
      assert.deepEqual(events, [
        vertices, ["indices", [0, 1, 2, 0, 2, 3]], ...draw,
        vertices, ["indices", [0, 1, 3, 1, 2, 3]], ...draw,
      ]);
      assert.equal(fetchedWasm.length, 1);
      assert.match(fetchedWasm[0], client === "rust" ? /isolated_degu_consumer/ : /degu_web/);
    });
  }
});
