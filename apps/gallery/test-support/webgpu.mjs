import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Restore the original descriptors even when a test fails partway through a mount.
export function isolateBrowserGlobals(t) {
  const keys = ["Window", "window", "document", "navigator", "fetch", "ResizeObserver",
    "requestAnimationFrame", "cancelAnimationFrame", "GPUValidationError"];
  const originals = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
}

function normalizeMessage(message) {
  return {
    message: message.message,
    type: message.type ?? "error",
    lineNum: message.lineNum ?? 0,
    linePos: message.linePos ?? 0,
    offset: message.offset ?? 0,
    length: message.length ?? 0,
  };
}

function normalizeMessages(messages) {
  return (messages ?? []).map(normalizeMessage);
}

export function recordWebGpu(canvasFormat = "rgba8unorm") {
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
  const pairParameterWrites = [];
  const uvDistortionParameterWrites = [];
  const fragmentParameterWrites = [];
  const spriteWrites = [];
  const spriteGroupWrites = [];
  const colliderVertexUploads = [];
  const colliderIndexUploads = [];
  const shaderModules = [];
  const pipelines = [];
  const bindGroups = [];
  const bindGroupLayouts = [];
  const pipelineLayouts = [];
  const buffers = [];
  const textures = [];
  const samplers = [];
  const compilationInfoRequests = [];
  const errorScopeLog = [];
  const nextCompilationInfo = [];
  const nextPipelineErrors = [];
  const nextShaderModuleErrors = [];
  const deferredCompilationInfos = [];
  const deferredErrorScopes = [];
  const errorScopes = [];
  let topology;
  let boundPipeline;
  let boundMaterial;
  let boundParameters;
  let boundVertex;
  let boundIndex;
  let boundTransform;
  let boundSpriteGroup;
  let boundSpriteGroupOffset;

  globalThis.GPUValidationError = class GPUValidationError extends Error {
    constructor(message) {
      super(message);
      this.name = "GPUValidationError";
    }
  };
  const validationError = (message) => message instanceof globalThis.GPUValidationError
    ? message : new globalThis.GPUValidationError(String(message));
  const captureError = (message) => {
    if (!errorScopes.length) return;
    errorScopes.at(-1).error = validationError(message);
  };

  const queue = {
    writeBuffer(buffer, offset, bytes) {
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
      if (buffer.label === "Texture pair parameters") {
        assert.equal(bytes.byteLength, 16);
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        buffer.parameters = [payload.getUint32(0, true), payload.getFloat32(4, true),
          payload.getUint32(8, true), payload.getUint32(12, true)];
        pairParameterWrites.push(buffer.parameters);
      }
      if (buffer.label === "UV distortion parameters") {
        assert.equal(bytes.byteLength, 24);
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        buffer.parameters = [payload.getFloat32(0, true), payload.getFloat32(4, true),
          payload.getFloat32(8, true), payload.getFloat32(12, true),
          payload.getUint32(16, true), payload.getUint32(20, true)];
        uvDistortionParameterWrites.push(buffer.parameters);
      }
      if (buffer.label === "Fragment material parameters") {
        assert.equal(bytes.byteLength, 16);
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        buffer.parameters = [payload.getFloat32(0, true), payload.getFloat32(4, true),
          payload.getFloat32(8, true), payload.getFloat32(12, true)];
        fragmentParameterWrites.push(buffer.parameters);
      }
      if (buffer.label === "Sprite parameters") {
        assert.equal(bytes.byteLength, 48);
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        buffer.parameters = Array.from({ length: 12 }, (_, i) => payload.getFloat32(i * 4, true));
        spriteWrites.push(buffer.parameters);
      }
      if (buffer.label === "Sprite group parameters") {
        assert.equal(bytes.byteLength, 16);
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const values = Array.from({ length: 4 }, (_, i) => payload.getFloat32(i * 4, true));
        buffer.ranges ??= new Map();
        buffer.ranges.set(offset, values);
        spriteGroupWrites.push({ buffer, offset, values });
      }
      if (buffer.label === "Collider overlay vertices" || buffer.label === "Collider overlay indices") {
        const payload = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (buffer.label === "Collider overlay vertices") {
          const values = Array.from({ length: bytes.byteLength / 4 },
            (_, i) => payload.getFloat32(i * 4, true));
          buffer.vertices = values;
          colliderVertexUploads.push(values);
        } else {
          const values = Array.from({ length: bytes.byteLength / 4 },
            (_, i) => payload.getUint32(i * 4, true));
          buffer.indices = values;
          colliderIndexUploads.push(values);
        }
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
      boundPipeline = pipeline;
    },
    setVertexBuffer(_slot, buffer) {
      boundVertex = buffer;
    },
    setBindGroup(slot, group, dynamicOffsets = []) {
      if (slot === 3) {
        boundSpriteGroup = group;
        boundSpriteGroupOffset = dynamicOffsets[0];
        if (group) assert.equal(group.entries[0].resource.buffer.label, "Sprite group parameters");
        return;
      }
      if (slot === 2) {
        boundParameters = group?.entries[0].resource.buffer;
        if (group) assert.equal(boundParameters.label, "Sprite parameters");
        return;
      }
      if (slot === 1) {
        boundMaterial = group;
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
      } else if (boundVertex.label === "Collider overlay vertices") {
        assert.equal(buffer.label, "Collider overlay indices");
      } else {
        assert.equal(buffer.label, topology === "line-list" ? "Triangle edge indices" : "Triangle indices");
      }
      boundIndex = buffer;
    },
    drawIndexed(count) {
      draws.push([topology, count]);
      drawTransforms.push(boundTransform.transform);
      drawBindings.push({
        vertex: boundVertex, index: boundIndex, uniform: boundTransform,
        pipeline: boundPipeline, material: boundMaterial,
        spriteBuffer: boundParameters, sprite: boundParameters?.parameters,
        spriteGroup: boundSpriteGroup, spriteGroupOffset: boundSpriteGroupOffset,
        spriteGroupBuffer: boundSpriteGroup?.entries[0].resource.buffer,
      });
    },
    draw(count) {
      draws.push([topology, count]);
      drawTransforms.push(boundTransform.transform);
    },
    end() {},
  };
  const device = {
    queue,
    limits: { maxTextureDimension2D: 8192, maxBufferSize: 268435456, minUniformBufferOffsetAlignment: 256 },
    lost: new Promise(() => {}),
    pushErrorScope(filter) {
      const scope = { filter, error: null };
      errorScopes.push(scope);
      errorScopeLog.push(["push", filter]);
    },
    popErrorScope() {
      const scope = errorScopes.pop();
      assert.ok(scope, "popErrorScope without a matching push");
      errorScopeLog.push(["pop", scope.filter]);
      const deferred = deferredErrorScopes.shift();
      if (deferred) {
        deferred.captured = scope.error;
        return deferred.promise;
      }
      return Promise.resolve(scope.error);
    },
    createBuffer: ({ label, size, usage, mappedAtCreation }) => {
      const buffer = {
        label, size, usage, destroy() {},
        ...(mappedAtCreation ? { getMappedRange: () => new ArrayBuffer(size), unmap() {} } : {}),
      };
      buffers.push(buffer);
      return buffer;
    },
    createTexture: ({ label }) => {
      const texture = { label, createView: (descriptor) => descriptor ?? {}, destroy() {} };
      textures.push(texture);
      return texture;
    },
    createSampler: (descriptor) => {
      samplers.push(descriptor);
      return descriptor;
    },
    createBindGroupLayout: (descriptor) => {
      bindGroupLayouts.push(descriptor);
      return descriptor;
    },
    createBindGroup: (descriptor) => {
      bindGroups.push(descriptor);
      return descriptor;
    },
    createPipelineLayout: (descriptor) => {
      pipelineLayouts.push(descriptor);
      return descriptor;
    },
    createShaderModule: (descriptor) => {
      const deferred = deferredCompilationInfos.shift();
      const messages = deferred ? null : (nextCompilationInfo.shift() ?? []);
      const moduleError = nextShaderModuleErrors.shift();
      if (moduleError) captureError(moduleError);
      const record = {
        label: descriptor?.label ?? "",
        code: descriptor?.code ?? "",
        compilationInfoRequests: 0,
        messages: deferred ? deferred.messages : messages,
      };
      const module = {
        get label() { return record.label; },
        set label(value) { record.label = value; },
        getCompilationInfo() {
          record.compilationInfoRequests += 1;
          compilationInfoRequests.push(record);
          if (deferred) return deferred.promise;
          return Promise.resolve({ messages: normalizeMessages(record.messages) });
        },
      };
      shaderModules.push(record);
      return module;
    },
    createRenderPipeline: ({ primitive, fragment, depthStencil, vertex, label }) => {
      const format = fragment.targets[0].format;
      pipelineFormats.push(format);
      const error = nextPipelineErrors.shift();
      if (error) captureError(error);
      const pipeline = {
        topology: primitive.topology,
        entry: fragment.entryPoint,
        blend: fragment.targets[0].blend,
        depthStencil,
        format,
        label,
        vertex,
        fragment,
      };
      pipelines.push(pipeline);
      return pipeline;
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
  const deferCompilationInfo = (messages = []) => {
    const pending = Promise.withResolvers();
    const controller = {
      promise: pending.promise,
      messages,
      resolve(override) {
        const resolved = override === undefined ? controller.messages : override;
        controller.messages = normalizeMessages(resolved);
        pending.resolve({ messages: controller.messages });
      },
      reject(reason) {
        pending.reject(reason);
      },
    };
    deferredCompilationInfos.push(controller);
    return controller;
  };
  const deferErrorScope = () => {
    const pending = Promise.withResolvers();
    const controller = {
      promise: pending.promise,
      captured: null,
      resolve(value = controller.captured) {
        pending.resolve(value ? validationError(value) : null);
      },
      reject(reason) {
        pending.reject(reason);
      },
    };
    deferredErrorScopes.push(controller);
    return controller;
  };
  return {
    canvas, uploads, edgeUploads, draws, vertexUploads, inspectionUploads, transforms, drawTransforms, drawBindings,
    configurations, attachmentFormats, pipelineFormats, clearColors, scissors, overlays,
    textureUploads, textureBindings, uvScales, pairParameterWrites, uvDistortionParameterWrites,
    fragmentParameterWrites, spriteWrites, spriteGroupWrites, colliderVertexUploads, colliderIndexUploads,
    shaderModules, pipelines, bindGroups, bindGroupLayouts, pipelineLayouts, buffers, textures, samplers,
    compilationInfoRequests, errorScopeLog, nextCompilationInfo, nextPipelineErrors, nextShaderModuleErrors,
    deferCompilationInfo, deferErrorScope,
  };
}
