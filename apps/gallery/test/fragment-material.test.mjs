import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { isolateBrowserGlobals, recordWebGpu } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const green = Uint8Array.from(Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M/wHwAEAQH/cetH5QAAAABJRU5ErkJggg==",
  "base64",
));
const mesh = {
  vertices: [
    { position: [-1, 1], uv: [0, 0] },
    { position: [-1, -1], uv: [0, 1] },
    { position: [1, -1], uv: [1, 1] },
    { position: [1, 1], uv: [1, 0] },
  ],
  indices: [0, 1, 2, 0, 2, 3],
};
const clear = [0.02, 0.04, 0.06, 1];
const STARTER = `@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let color = select(vec3f(0.0, 0.5, 0.5), vec3f(1.0, 0.5, 0.0), uv.x < parameters.x);
    return vec4f(color, 1.0);
}
`;
const SWAPPED = STARTER.replace(
  "select(vec3f(0.0, 0.5, 0.5), vec3f(1.0, 0.5, 0.0),",
  "select(vec3f(1.0, 0.5, 0.0), vec3f(0.0, 0.5, 0.5),",
);
const BAD_SYNTAX = STARTER.replace("return vec4f(color, 1.0);", "return vec4f(color, 1.0)");
const error = (code) => (cause) => cause instanceof DeguError && cause.code === code;

function compilationMessage(source, needle, message = "expected `;`") {
  const offset = source.indexOf(needle);
  assert.ok(offset > 0, needle);
  const lineNum = source.slice(0, offset).split("\n").length;
  const lineStart = source.lastIndexOf("\n", offset - 1) + 1;
  return {
    message,
    type: "error",
    lineNum,
    linePos: offset - lineStart + 1,
    offset,
    length: 1,
  };
}

function counts(gpu) {
  return {
    shaderModules: gpu.shaderModules.length,
    pipelines: gpu.pipelines.length,
    bindGroups: gpu.bindGroups.length,
    buffers: gpu.buffers.length,
    pipelineLayouts: gpu.pipelineLayouts.length,
    bindGroupLayouts: gpu.bindGroupLayouts.length,
    textures: gpu.textures.length,
    samplers: gpu.samplers.length,
  };
}

function parameterResource(entry) {
  return entry.resource.buffer ?? entry.resource;
}

test("fragment material validates once, draws opaquely and updates its uniform in place", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  assert.deepEqual(await view.applyFragmentMaterial(mesh, STARTER), { status: "installed" });
  assert.equal(gpu.shaderModules.length, 2);
  assert.equal(gpu.shaderModules[0].code, STARTER);
  assert.match(gpu.shaderModules[1].code, /fn vertex_main/);
  assert.equal(gpu.pipelines.length, 1);
  assert.equal(gpu.pipelines[0].label, "Fragment material");
  assert.equal(gpu.pipelines[0].entry, "fragment_main");
  assert.equal(gpu.pipelines[0].format, "rgba8unorm-srgb");
  assert.equal(gpu.pipelines[0].blend, undefined);
  assert.equal(gpu.pipelines[0].depthStencil, undefined);
  assert.deepEqual(gpu.pipelines[0].vertex.buffers[0].arrayStride, 16);
  assert.deepEqual(Array.from(gpu.pipelines[0].vertex.buffers[0].attributes,
    ({ format, offset, shaderLocation }) => [format, offset, shaderLocation]),
  [["float32x2", 0, 0], ["float32x2", 8, 1]]);
  assert.equal(gpu.bindGroupLayouts.at(-1).entries.length, 1);
  assert.equal(gpu.bindGroupLayouts.at(-1).entries[0].binding, 0);
  assert.equal(gpu.bindGroupLayouts.at(-1).entries[0].buffer.minBindingSize, 16);
  assert.deepEqual(gpu.draws, []);

  view.draw();
  assert.deepEqual(gpu.draws, [["triangle-list", 6]]);
  assert.deepEqual(gpu.fragmentParameterWrites, [[0.5, 0, 0, 0]]);
  const first = gpu.drawBindings.at(-1);
  assert.equal(first.vertex.label, "Textured vertices");
  assert.equal(first.pipeline, gpu.pipelines[0]);
  assert.equal(first.material.entries.length, 1);
  assert.equal(parameterResource(first.material.entries[0]).label, "Fragment material parameters");
  assert.equal(parameterResource(first.material.entries[0]).size, 16);
  const installed = counts(gpu);

  view.setFragmentMaterialParameters({ split: 0.25 });
  view.draw();
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.25, 0, 0, 0]);
  assert.equal(gpu.drawBindings.at(-1).pipeline, first.pipeline);
  assert.equal(gpu.drawBindings.at(-1).material, first.material);
  assert.deepEqual(counts(gpu), installed);
  const writes = gpu.fragmentParameterWrites.length;
  view.setFragmentMaterialParameters({ split: 0.25 });
  view.draw();
  assert.equal(gpu.fragmentParameterWrites.length, writes);
  view.setFragmentMaterialParameters({ split: 0 });
  view.draw();
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0, 0, 0, 0]);
  view.setFragmentMaterialParameters({ split: 1 });
  view.draw();
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [1, 0, 0, 0]);

  for (const parameters of [
    { split: -0.01 }, { split: 1.01 }, { split: NaN }, { split: Infinity },
    { split: "0.5" }, { split: [0.5] }, {}, null, [], 0.5,
  ]) {
    assert.throws(() => view.setFragmentMaterialParameters(parameters),
      error("INVALID_FRAGMENT_MATERIAL_PARAMETERS"));
  }
  assert.equal(gpu.fragmentParameterWrites.length, writes + 2);
  assert.deepEqual(counts(gpu), installed);

  view.resize(128, 64);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).pipeline, first.pipeline);
  assert.equal(gpu.drawBindings.at(-1).material, first.material);
  assert.deepEqual(counts(gpu), installed);
  assert.equal(gpu.fragmentParameterWrites.length, writes + 2);
});

test("fragment rejections preserve the accepted material, parameter and pending loads", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  assert.deepEqual(await view.applyFragmentMaterial(mesh, STARTER), { status: "installed" });
  view.setFragmentMaterialParameters({ split: 0.25 });
  view.draw();
  const accepted = gpu.drawBindings.at(-1);
  const installed = counts(gpu);
  const writes = gpu.fragmentParameterWrites.length;

  gpu.nextCompilationInfo.push([compilationMessage(BAD_SYNTAX, "return")]);
  const rejected = await view.applyFragmentMaterial(mesh, BAD_SYNTAX);
  const message = compilationMessage(BAD_SYNTAX, "return");
  assert.deepEqual(rejected, {
    status: "rejected",
    diagnostic: {
      code: "FRAGMENT_MATERIAL_MODULE_ERROR",
      phase: "module",
      message: "expected `;`",
      location: { line: message.lineNum, column: message.linePos },
    },
  });
  assert.equal(gpu.shaderModules.length, installed.shaderModules + 1);
  assert.equal(gpu.pipelines.length, installed.pipelines);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material, accepted.material);
  assert.equal(gpu.drawBindings.at(-1).pipeline, accepted.pipeline);
  assert.equal(gpu.fragmentParameterWrites.length, writes);
  view.setFragmentMaterialParameters({ split: 0.75 });
  view.draw();
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.75, 0, 0, 0]);
  assert.equal(gpu.drawBindings.at(-1).material, accepted.material);
  assert.equal(gpu.drawBindings.at(-1).pipeline, accepted.pipeline);
  assert.deepEqual(counts(gpu).textures, installed.textures);

  gpu.nextShaderModuleErrors.push("module creation failed");
  const moduleError = await view.applyFragmentMaterial(mesh, STARTER);
  assert.deepEqual(moduleError, {
    status: "rejected",
    diagnostic: {
      code: "FRAGMENT_MATERIAL_MODULE_ERROR",
      phase: "module",
      message: "module creation failed",
    },
  });

  const beforePipeline = counts(gpu);
  gpu.nextPipelineErrors.push("binding 1 is not present in the pipeline layout");
  const pipelineError = await view.applyFragmentMaterial(mesh, STARTER);
  assert.deepEqual(pipelineError, {
    status: "rejected",
    diagnostic: {
      code: "FRAGMENT_MATERIAL_PIPELINE_ERROR",
      phase: "pipeline",
      message: "binding 1 is not present in the pipeline layout",
    },
  });
  assert.equal(gpu.pipelines.length, beforePipeline.pipelines + 1);
  assert.equal(gpu.shaderModules.length, beforePipeline.shaderModules + 2);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material, accepted.material);
  assert.equal(gpu.drawBindings.at(-1).pipeline, accepted.pipeline);
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.75, 0, 0, 0]);

  const moduleScope = gpu.deferErrorScope();
  const pipelineScope = gpu.deferErrorScope();
  gpu.nextPipelineErrors.push("pipeline interface mismatch");
  const pending = view.applyFragmentMaterial(mesh, STARTER);
  let settled = false;
  pending.then(() => { settled = true; });
  moduleScope.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(settled, false);
  pipelineScope.resolve();
  assert.deepEqual(await pending, {
    status: "rejected",
    diagnostic: {
      code: "FRAGMENT_MATERIAL_PIPELINE_ERROR",
      phase: "pipeline",
      message: "pipeline interface mismatch",
    },
  });

  const slow = Promise.withResolvers();
  const load = view.loadTexture(mesh, () => slow.promise);
  gpu.nextCompilationInfo.push([compilationMessage(BAD_SYNTAX, "return")]);
  assert.equal((await view.applyFragmentMaterial(mesh, BAD_SYNTAX)).status, "rejected");
  slow.resolve(green);
  assert.equal(await load, true);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 3);

  const canceled = Promise.withResolvers();
  const supersededLoad = view.loadTexture(mesh, () => canceled.promise);
  gpu.nextCompilationInfo.push([]);
  assert.deepEqual(await view.applyFragmentMaterial(mesh, SWAPPED), { status: "installed" });
  canceled.resolve(green);
  assert.equal(await supersededLoad, false);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 1);
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.75, 0, 0, 0]);

  view.setTexturePairMesh(mesh, green, green);
  view.setTexturePairParameters({ mode: "split", x: 12 });
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 5);
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [12, 0, 0, 0]);
  view.setUvDistortionMesh(mesh, green, green);
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).material.entries.length, 5);
  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Textured vertices");
});

test("latest fragment request wins across deferred completion, geometry changes and disposal", async (t) => {
  const gpu = recordWebGpu();
  const view = await createView(gpu.canvas, clear);
  t.after(() => view.dispose());
  view.resize(64, 64);
  assert.deepEqual(await view.applyFragmentMaterial(mesh, STARTER), { status: "installed" });
  view.draw();
  const accepted = gpu.drawBindings.at(-1);

  const firstInfo = gpu.deferCompilationInfo([]);
  const secondInfo = gpu.deferCompilationInfo([]);
  const first = view.applyFragmentMaterial(mesh, STARTER);
  const second = view.applyFragmentMaterial(mesh, SWAPPED);
  secondInfo.resolve();
  assert.deepEqual(await second, { status: "installed" });
  firstInfo.resolve();
  assert.deepEqual(await first, { status: "superseded" });
  view.draw();
  const activePipeline = gpu.drawBindings.at(-1).pipeline;
  assert.equal(activePipeline, gpu.pipelines.at(-2));
  assert.notEqual(activePipeline, gpu.pipelines.at(-1));
  assert.equal(gpu.fragmentParameterWrites.length, 2);
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.5, 0, 0, 0]);

  const validInfo = gpu.deferCompilationInfo([]);
  const invalidInfo = gpu.deferCompilationInfo([compilationMessage(BAD_SYNTAX, "return")]);
  const valid = view.applyFragmentMaterial(mesh, STARTER);
  const invalid = view.applyFragmentMaterial(mesh, BAD_SYNTAX);
  invalidInfo.resolve();
  assert.equal((await invalid).status, "rejected");
  validInfo.resolve();
  assert.deepEqual(await valid, { status: "superseded" });
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).pipeline, activePipeline);

  const replacedInfo = gpu.deferCompilationInfo([]);
  const replaced = view.applyFragmentMaterial(mesh, STARTER);
  view.setIndexedMesh({
    colors: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]],
    diagonal: "top-left-to-bottom-right",
  });
  replacedInfo.resolve();
  assert.deepEqual(await replaced, { status: "superseded" });
  view.draw();
  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Vertex colors and positions");
  assert.equal(gpu.drawBindings.at(-1).material, undefined);

  const waitingInfo = gpu.deferCompilationInfo([]);
  const waiting = view.applyFragmentMaterial(mesh, STARTER);
  view.setFragmentMaterialParameters({ split: 0.25 });
  waitingInfo.resolve();
  assert.deepEqual(await waiting, { status: "installed" });
  view.draw();
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.25, 0, 0, 0]);
  const waitingPipeline = gpu.drawBindings.at(-1).pipeline;

  const lateInfo = gpu.deferCompilationInfo([]);
  const late = view.applyFragmentMaterial(mesh, SWAPPED);
  view.dispose();
  lateInfo.resolve();
  assert.deepEqual(await late, { status: "superseded" });
  await assert.rejects(view.applyFragmentMaterial(mesh, STARTER), error("VIEW_DISPOSED"));
  assert.equal(gpu.drawBindings.at(-1).pipeline, waitingPipeline);
  assert.throws(() => view.setFragmentMaterialParameters({ split: 0.5 }),
    error("VIEW_DISPOSED"));
});
