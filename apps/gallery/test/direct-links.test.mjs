import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before, beforeEach } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import catalog from "../../../demos/shared/catalog.json" with { type: "json" };
import collisionCircles from "../../../demos/shared/collision-circles.json" with { type: "json" };
import concurrentTouches from "../../../demos/shared/concurrent-touches.json" with { type: "json" };
import fragmentLabExamples from "../../../demos/shared/fragment-lab-examples.json" with { type: "json" };
import grayscaleTransition from "../../../demos/shared/grayscale-transition.json" with { type: "json" };
import scrollingLayers from "../../../demos/shared/scrolling-layers.json" with { type: "json" };
import { isolateBrowserGlobals, recordWebGpu } from "../test-support/webgpu.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";

const standalone = new URL("../../../demos/rust/web/main.mjs", import.meta.url).href;
const fragmentLabStarter = readFileSync(
  new URL("../../../demos/shared/shaders/fragment-lab-v1.wgsl", import.meta.url),
  "utf8",
);
const fragmentLabExampleSources = new Map(fragmentLabExamples.map(({ id }) => [
  id,
  readFileSync(
    new URL(`../../../demos/shared/shaders/fragment-lab-examples/${id}.wgsl`, import.meta.url),
    "utf8",
  ),
]));
let directory;
let gallery;
let output;

before(async () => {
  const rustDemo = new URL("../../../demos/rust/web/rust-demo.mjs", import.meta.url);
  const [bundle] = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: { entry: fileURLToPath(new URL("../main.mjs", import.meta.url)), formats: ["es"] },
      rollupOptions: {
        external: (id) => id === "@degu-gfx/core" || id.endsWith("/rust-demo.mjs"),
        makeAbsoluteExternalsRelative: false,
        output: {
          entryFileNames: "gallery.mjs",
          chunkFileNames: "[name]-[hash].mjs",
          paths: (id) => id === "@degu-gfx/core" ? import.meta.resolve(id) : rustDemo.href,
        },
      },
    },
  });
  output = bundle.output;
  directory = await mkdtemp(join(tmpdir(), "degu-gallery-"));
  await Promise.all(output.filter(({ type }) => type === "chunk")
    .map(({ fileName, code }) => writeFile(join(directory, fileName), code)));
  gallery = pathToFileURL(join(directory, "gallery.mjs")).href;
});

after(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

beforeEach(isolateBrowserGlobals);

for (const { key, title, clients } of catalog) {
  if (!clients.includes("rust-wasm") && !clients.includes("typescript")) continue;
  test("direct links for " + key, async () => {
    const gpu = recordWebGpu();
    const fetchModule = globalThis.fetch;
    const textureRequests = [];
    const serveTexture = ({ source }) => new Response(source);
    let fetchTexture = serveTexture;
    globalThis.fetch = async (url, options) => {
      const path = new URL(url, "https://example.test/degu/gallery/").pathname;
      const name = path.split("/").at(-1);
      if (/^(?:texture-sampling|sprites-and-alpha-(?:ground|fish)|two-samplers-(?:a|b)|water-on-a-quad-(?:color|noise)|atlas-playback-(?:degu|sprout)|scrolling-layers-(?:far|middle|near|indicator))(?:-[\w-]+)?\.(png|jpg)$/.test(name)) {
        const asset = output.find(({ fileName }) => fileName.split("/").at(-1) === name);
        assert.equal(asset?.type, "asset", path);
        textureRequests.push({ name, signal: options.signal });
        return fetchTexture(asset);
      }
      return fetchModule(url);
    };
    for (const [mode, client, entry] of [
      ["rust", "rust-wasm", gallery],
      ["typescript", "typescript", gallery],
      [null, "rust-wasm", standalone],
    ]) {
      if (!clients.includes(client)) continue;
      const { canvas, before, after, status, frames, captured } = lessonDom(gpu.canvas);
      const search = new URLSearchParams({ scene: key });
      if (mode) search.set("mode", mode);
      window.location = { search: `?${search}` };
      const open = (visit) => import(`${entry}#${search}&visit=${visit}`);
      const frame = (time, message = "") => {
        assert.equal(frames.size, 1, `${search}: ${status.textContent}`);
        const [[id, draw]] = frames;
        frames.delete(id);
        draw(time);
        assert.equal(status.textContent, message, String(search));
      };

      const rect = { left: 16, top: 80, width: 160, height: 128 };
      if (key === "orthographic-view") Object.assign(rect, { width: 960, height: 600 });
      if (key === "minimal-inspector") Object.assign(rect, { width: 640, height: 480 });
      if (["two-samplers", "water-on-a-quad", "fragment-lab", "atlas-playback"].includes(key)) Object.assign(rect, { width: 256, height: 128 });
      if (key === "scrolling-layers" || key === "collision-circles" ||
          key === "grayscale-transition" || key === "concurrent-touches") {
        Object.assign(rect, { width: 480, height: 270 });
      }
      if (["input-recovery", "orthographic-view", "minimal-inspector", "independent-clocks",
        "two-samplers", "water-on-a-quad", "fragment-lab", "atlas-playback",
        "scrolling-layers", "collision-circles", "grayscale-transition",
        "concurrent-touches"].includes(key)) {
        canvas.getBoundingClientRect = () => rect;
      }
      const textureCount = gpu.textureUploads.length;
      const colliderUploadCount = gpu.colliderVertexUploads.length;
      await open(1);
      assert.equal(document.title, `DEGU | ${title}`);
      if (key === "sprites-and-alpha") await new Promise(setImmediate);
      if (key === "two-samplers") {
        for (let turn = 0; turn < 2; turn++) await new Promise(setImmediate);
      }
      if (key === "water-on-a-quad") {
        for (let turn = 0; turn < 3; turn++) await new Promise(setImmediate);
      }
      if (key === "atlas-playback") {
        for (let turn = 0; turn < 20; turn++) {
          await new Promise(setImmediate);
          if (!after.querySelector("#atlas-playback-a-source").disabled) break;
        }
      }
      if (key === "scrolling-layers") {
        for (let turn = 0; turn < 20; turn++) {
          await new Promise(setImmediate);
          if (!after.querySelector("#scrolling-layers-speed").disabled) break;
        }
      }
      if (key === "collision-circles") {
        for (let turn = 0; turn < 20; turn++) {
          await new Promise(setImmediate);
          if (!after.querySelector("#collision-circles-distance").disabled) break;
        }
      }
      if (key === "grayscale-transition") {
        for (let turn = 0; turn < 20; turn++) {
          await new Promise(setImmediate);
          if (!after.querySelector("#grayscale-transition-play").disabled) break;
        }
      }
      const firstPass = gpu.clearColors.length;
      const firstDraw = gpu.drawTransforms.length;
      const firstOverlay = gpu.overlays.length;
      frame(100);
      assert.equal(gpu.clearColors.length, firstPass + 1, String(search));
      const animated = ["pivot", "four-clocks", "independent-clocks", "sprites-and-alpha", "scene-tree", "moon-orbit", "water-on-a-quad", "atlas-playback", "scrolling-layers", "grayscale-transition"].includes(key);
      assert.equal(frames.size, animated ? 1 : 0);
      const hasExtent = ["surface-clear", "rgb-triangle", "indexed-quad", "triangle-edges"].includes(key);
      const extent = before.querySelector("#extent");
      assert.equal(Boolean(extent), hasExtent);
      assert.equal(Boolean(before.querySelector("#triangle-display")), key === "triangle-edges");

      if (extent) {
        if (key === "rgb-triangle") {
          const original = gpu.vertexUploads.at(-1);
          before.querySelectorAll("[data-vertex]")[0].dispatchEvent(new Event("click"));
          frame(120);
          assert.notDeepEqual(gpu.vertexUploads.at(-1), original, String(search));
        }
        const passes = gpu.clearColors.length;
        extent.value = "width";
        extent.dispatchEvent(new Event("change"));
        frame(150, "Rendering paused at zero size.");
        assert.equal(gpu.clearColors.length, passes, String(search));
        window.dispatchEvent(new Event("pagehide"));
        await open(2);
        assert.equal(before.querySelector("#extent").value, "canvas");
        frame(10_000);
        assert.equal(gpu.clearColors.length, passes + 1, String(search));
      } else if (key === "input-recovery") {
        const feedback = () => before.querySelector("#input-recovery-state").textContent;
        const emit = (target, type, props) =>
          target.dispatchEvent(Object.assign(new Event(type), props));
        const pointer = (type, x, y) =>
          emit(canvas, type, {
            isPrimary: true, pointerType: "mouse", pointerId: 7, button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: rect.left + x, clientY: rect.top + y,
          });
        const keyEvent = (type, repeat = false) => emit(canvas, type, { code: "ShiftLeft", repeat });
        function center(x, y, message) {
          const [actualX, actualY] = gpu.drawTransforms.at(-1).slice(8, 10);
          assert.ok(Math.abs(actualX - x) < 1e-6, `${search}: x = ${actualX}`);
          assert.ok(Math.abs(actualY - y) < 1e-6, `${search}: y = ${actualY}`);
          assert.equal(feedback(), message, String(search));
        }

        assert.deepEqual(gpu.draws.slice(-2), [["triangle-list", 108], ["triangle-list", 6]]);
        assert.deepEqual(gpu.vertexUploads.slice(-2).map((vertices) => vertices.slice(2, 5)),
          [[0.07, 0.08, 0.09], [0.055, 0.66, 0.55]].map((color) => color.map(Math.fround)));
        center(0, 0, "Waiting · Shift off");
        canvas.focus();
        keyEvent("keydown");
        pointer("pointerdown", 88, 60);
        pointer("pointermove", 104, 44);
        frame(120);
        center(0.2, 0, "Dragging · Shift on");

        emit(window, "blur");
        pointer("pointerup", -30, 40);
        emit(window, "focus");
        keyEvent("keydown", true);
        keyEvent("keyup");
        pointer("pointermove", 115, 30);
        frame(140);
        center(0.2, 0, "Drag cancelled · Shift off");

        pointer("pointerdown", 100, 68);
        pointer("pointermove", 108, 52);
        frame(160);
        center(0.3, 0.25, "Dragging · Shift off");

        rect.top -= 100;
        window.devicePixelRatio = 1.5;
        emit(document, "scroll");
        frame(180);
        center(0.3, 0.25, "Drag cancelled · Shift off");
        pointer("pointerup", -10, 30);
        pointer("pointerdown", 104, 48);
        pointer("pointerup", -10, 30);
        frame(200);
        center(0.3, 0.25, "Drag cancelled · Shift off");

        Object.assign(rect, { width: 128, height: 160 });
        emit(window, "resize");
        pointer("pointerdown", 88, 64);
        pointer("pointermove", 88, 56);
        pointer("pointerup", 88, 56);
        frame(220);
        center(0.375, 0.3, "Waiting · Shift off");
        assert.equal(canvas.attributes.get("tabindex"), "0");
        emit(window, "pagehide");
        await open(2);
        frame(240);
        center(0, 0, "Waiting · Shift off");
      } else if (key === "orthographic-view") {
        await verifyOrthographicLesson(gpu, { canvas, before, rect, frame, open });
      } else if (key === "minimal-inspector") {
        assert.ok(gpu.overlays.length > firstOverlay, "the scene is followed by the egui overlay");
        await verifyInspectorLesson(gpu, { canvas, before, rect, frame, open, firstDraw });
      } else if (key === "independent-clocks") {
        await verifyIndependentClocks(gpu, { after, rect, frame, open, frames });
      } else if (key === "texture-sampling") {
        await verifyTextureSampling(gpu, {
          after, canvas, frame, frames, open, mode, textureRequests,
          interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
        });
      } else if (key === "sprites-and-alpha") {
        const control = (name) => after.querySelector(`#sprite-${name}`);
        const click = (name) => control(name).dispatchEvent(new Event("click"));
        const pose = () => gpu.drawTransforms.slice(-3).map((m) => m.slice(8, 10).map((n) => n || 0));
        const sprites = () => gpu.drawBindings.slice(-2);
        const initial = pose();
        const uploads = gpu.textureUploads.length;
        assert.equal(uploads - textureCount, 2);
        const quad = sprites()[0].vertex;
        assert.equal(gpu.drawTransforms.length - firstDraw, 3);
        assert.deepEqual(initial, [[0, 0], [Math.fround(-0.2), 0], [Math.fround(0.2), 0]]);
        assert.equal(sprites()[1].vertex, quad);
        assert.equal(sprites()[0].material, sprites()[1].material);
        assert.equal(gpu.textureUploads.at(-2).length, 64 * 64 * 4);
        assert.equal(gpu.textureUploads.at(-1).length, 160 * 96 * 4);
        assert.equal(gpu.drawBindings.at(-3).material.entries[1].resource.addressModeU, "repeat");
        for (let i = 1; i <= 10; i++) frame(100 + i * 100);
        const moving = pose();
        assert.ok(Math.abs(moving[1][1] - 0.1) < 1e-6);
        assert.ok(Math.abs(moving[2][1] + 0.1) < 1e-6);
        click("pause");
        click("order");
        click("flip");
        control("alpha").value = "cutout";
        control("alpha").dispatchEvent(new Event("change"));
        control("filter").value = "nearest";
        control("filter").dispatchEvent(new Event("change"));
        frame(1200);
        assert.deepEqual(pose(), [moving[0], moving[2], moving[1]]);
        assert.deepEqual(sprites().map(({ sprite, pipeline }) => [sprite[3], pipeline.entry]), [[0, "cutout"], [1, "cutout"]]);
        assert.ok(sprites().every(({ material }) => material.entries[1].resource.magFilter === "nearest"));
        assert.equal(frames.size, 0);
        canvas.getBoundingClientRect = () => ({ width: 0, height: 128 });
        window.dispatchEvent(new Event("resize"));
        const count = gpu.draws.length;
        frame(1300, "Rendering paused at zero size.");
        assert.equal(gpu.draws.length, count);
        canvas.getBoundingClientRect = () => ({ width: 256, height: 128 });
        window.dispatchEvent(new Event("resize"));
        frame(1400);
        assert.equal(gpu.drawTransforms.at(-1)[0], 0.5);
        assert.equal(gpu.drawTransforms.at(-1)[5], Math.fround(0.6));
        assert.equal(frames.size, 0);
        click("reset");
        frame(1500);
        assert.deepEqual(pose().map((m) => m[1]), [0, 0, 0]);
        assert.ok(sprites().every(({ sprite, pipeline, vertex }) => sprite[3] === 0 && pipeline.entry === "blend" && vertex === quad));
        assert.equal(gpu.textureUploads.length, uploads);
        window.dispatchEvent(new Event("pagehide"));
        await open(2);
        await new Promise(setImmediate);
        frame(10_000);
        assert.deepEqual(pose().map((m) => m[1]), [0, 0, 0]);
        assert.match(control("state").textContent, /A \u2192 B.*Blend.*Linear.*Running/);
        assert.equal(frames.size, 1);
        if (mode === "typescript") {
          window.dispatchEvent(new Event("pagehide"));
          fetchTexture = (asset) => asset.fileName.includes("-fish")
            ? new Response(null, { status: 404 }) : serveTexture(asset);
          const drawCount = gpu.draws.length;
          await open(3);
          await new Promise(setImmediate);
          assert.match(status.textContent, /fish texture/);
          assert.equal(control("pause").disabled, true);
          assert.equal(frames.size, 0);
          assert.equal(gpu.draws.length, drawCount);

          const delayed = Promise.withResolvers();
          fetchTexture = () => delayed.promise;
          await open(4);
          const request = textureRequests.at(-1);
          assert.equal(request.signal.aborted, false);
          window.dispatchEvent(new Event("pagehide"));
          assert.equal(request.signal.aborted, true);
          delayed.resolve(new Response(null, { status: 404 }));
          await new Promise(setImmediate);
          assert.equal(frames.size, 0);
          assert.equal(gpu.draws.length, drawCount);
          fetchTexture = serveTexture;
        }
      } else if (key === "two-samplers") {
        await verifyTwoSamplers(gpu, {
          after, canvas, status, frame, frames, open, mode, rect,
          textureRequests, interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
          textureCount,
        });
      } else if (key === "water-on-a-quad") {
        await verifyWaterOnAQuad(gpu, {
          after, canvas, status, frame, frames, open, mode, rect,
          textureRequests, interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
          textureCount,
        });
      } else if (key === "fragment-lab") {
        await verifyFragmentLab(gpu, { after, canvas, frame, frames, open, rect });
      } else if (key === "atlas-playback") {
        await verifyAtlasPlayback(gpu, {
          after, canvas, status, frame, frames, open, mode, rect,
          textureRequests, interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
          textureCount,
        });
      } else if (key === "scrolling-layers") {
        await verifyScrollingLayers(gpu, {
          after, canvas, status, frame, frames, open, mode, rect,
          textureRequests, interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
          textureCount, initialStart: firstDraw,
        });
      } else if (key === "collision-circles") {
        await verifyCollisionCircles(gpu, {
          after, canvas, status, frame, frames, open, mode, rect,
          textureRequests, interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
          textureCount, initialStart: firstDraw, colliderUploadCount,
        });
      } else if (key === "grayscale-transition") {
        await verifyGrayscaleTransition(gpu, {
          after, canvas, status, frame, frames, open, mode, rect,
          textureRequests, interceptTexture(handler) { fetchTexture = handler ?? serveTexture; },
          textureCount, initialStart: firstDraw,
        });
      } else if (key === "concurrent-touches") {
        await verifyConcurrentTouches(gpu, {
          after, canvas, before, frame, frames, open, rect, captured,
          initialStart: firstDraw, colliderUploadCount,
        });
      } else if (key === "scene-tree") {
        assert.equal(gpu.drawTransforms.length - firstDraw, 7);
        await verifySceneTree(gpu, { after, canvas, frame, frames, open });
      } else if (key === "moon-orbit") {
        assert.equal(gpu.drawTransforms.length - firstDraw, 4);
        await verifyMoonOrbit(gpu, { after, canvas, frame, frames, open });
      } else if (animated) {
        const initialPose = structuredClone(gpu.drawTransforms.slice(firstDraw));
        frame(150);
        const pause = before.querySelector("#pivot-pause") ?? after.querySelectorAll("[data-clock-pause]")[0];
        pause.dispatchEvent(new Event("click"));
        assert.match(pause.textContent, /^Resume/);
        window.dispatchEvent(new Event("pagehide"));
        assert.equal(frames.size, 0);
        assert.equal(pause.disabled, true);
        await open(2);
        const freshPause = before.querySelector("#pivot-pause") ?? after.querySelectorAll("[data-clock-pause]")[0];
        assert.match(freshPause.textContent, /^(Pause|Freeze)/);
        const reopenedDraw = gpu.drawTransforms.length;
        frame(10_000);
        assert.deepEqual(gpu.drawTransforms.slice(reopenedDraw), initialPose);
        assert.equal(frames.size, 1);
      }
      window.dispatchEvent(new Event("pagehide"));
      assert.equal(frames.size, 0);
    }
  });
}

async function verifyTwoSamplers(gpu, {
  after, canvas, status, frame, frames, open, mode, rect,
  textureRequests, interceptTexture, textureCount,
}) {
  const control = (id) => after.querySelector(`#two-samplers-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "change") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const pointer = (type, drawableX, drawableY) => {
    const drawableWidth = Math.round(rect.width * window.devicePixelRatio);
    const drawableHeight = Math.round(rect.height * window.devicePixelRatio);
    const cssX = drawableX * rect.width / drawableWidth;
    const cssY = drawableY * rect.height / drawableHeight;
    canvas.dispatchEvent(Object.assign(new Event(type), {
      isPrimary: true, pointerType: "mouse", pointerId: 7, button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: rect.left + cssX, clientY: rect.top + cssY,
    }));
  };
  const settle = async () => {
    await new Promise(setImmediate);
    await new Promise(setImmediate);
  };
  const state = () => control("state").textContent;
  const initial = "Split · Column 48 / 96 · Filter A Nearest · Filter B Linear";
  const ids = ["mode", "split", "blend", "filter-a", "filter-b", "reset"];

  assert.equal(state(), initial);
  assert.equal(control("mode").value, "split");
  assert.equal(control("split").max, "96");
  assert.equal(control("split").value, "48");
  assert.equal(control("split-value").textContent, "48 / 96");
  assert.equal(control("split-controls").hidden, false);
  assert.equal(control("blend-controls").hidden, true);
  assert.equal(control("filter-a").value, "nearest");
  assert.equal(control("filter-b").value, "linear");
  assert.equal(gpu.textureUploads.length - textureCount, 2);
  assert.deepEqual(gpu.textureUploads.slice(-2).map((bytes) => bytes.length), [32 * 32 * 4, 32 * 32 * 4]);
  assert.deepEqual(gpu.draws.at(-1), ["triangle-list", 6]);
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [128, 0, 0, 0]);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1]);
  let material = gpu.drawBindings.at(-1).material;
  assert.equal(material.entries.length, 5);
  assert.equal(material.entries[0].resource.format, "rgba8unorm-srgb");
  assert.equal(material.entries[2].resource.format, "rgba8unorm-srgb");
  assert.equal(material.entries[1].resource.magFilter, "nearest");
  assert.equal(material.entries[3].resource.magFilter, "linear");
  for (const index of [1, 3]) {
    assert.equal(material.entries[index].resource.addressModeU, "clamp-to-edge");
    assert.equal(material.entries[index].resource.addressModeV, "clamp-to-edge");
  }
  const uploadCount = gpu.textureUploads.length;
  const pipelineCount = gpu.pipelineFormats.length;

  canvas.focus();
  pointer("pointerdown", 110, 60);
  pointer("pointermove", 150, 60);
  frame(120);
  assert.equal(control("split").value, "70");
  assert.equal(state(), "Split · Column 70 / 96 · Filter A Nearest · Filter B Linear");
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [150, 0, 0, 0]);
  pointer("pointerup", 150, 60);
  frame(140);
  assert.equal(control("split").value, "70");

  pointer("pointerdown", 100, 60);
  pointer("pointermove", 140, 60);
  frame(160);
  assert.equal(control("split").value, "60");
  pointer("pointerup", -30, 40);
  frame(180);
  assert.equal(control("split").value, "60");
  pointer("pointermove", 160, 60);
  frame(200);
  assert.equal(control("split").value, "60");

  pointer("pointerdown", 120, 60);
  pointer("pointermove", 146, 60);
  frame(220);
  assert.equal(control("split").value, "66");
  window.dispatchEvent(new Event("blur"));
  frame(240);
  assert.equal(control("split").value, "66");
  window.dispatchEvent(new Event("focus"));
  pointer("pointermove", 160, 60);
  frame(260);
  assert.equal(control("split").value, "66");
  pointer("pointerdown", 130, 60);
  pointer("pointermove", 140, 60);
  pointer("pointerup", 140, 60);
  frame(280);
  assert.equal(control("split").value, "60");

  change("split", "60", "input");
  frame(320);
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [140, 0, 0, 0]);
  change("mode", "blend");
  frame(340);
  assert.equal(control("split-controls").hidden, true);
  assert.equal(control("blend-controls").hidden, false);
  assert.equal(control("blend").value, "50.0");
  assert.equal(state(), "Blend · 50.0% · Filter A Nearest · Filter B Linear");
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [0, 0.5, 1, 0]);
  for (const value of [0, 50, 100]) {
    change("blend", String(value), "input");
    frame(360 + value);
    assert.match(state(), new RegExp(`^Blend · ${value.toFixed(1)}% `));
    assert.equal(control("blend").value, value.toFixed(1));
    assert.equal(control("blend-value").textContent, `${value.toFixed(1)}%`);
    assert.equal(gpu.pairParameterWrites.at(-1)[2], 1);
    assert.ok(Math.abs(gpu.pairParameterWrites.at(-1)[1] - value / 100) < 1e-6);
  }
  change("blend", "50", "input");
  frame(500);
  const blendWrites = gpu.pairParameterWrites.length;
  pointer("pointerdown", 120, 60);
  pointer("pointermove", 150, 60);
  pointer("pointerup", 150, 60);
  frame(520);
  assert.equal(state(), "Blend · 50.0% · Filter A Nearest · Filter B Linear");
  assert.equal(control("split").value, "60");
  assert.equal(gpu.pairParameterWrites.length, blendWrites);

  change("mode", "split");
  frame(540);
  assert.equal(control("split").value, "60");
  assert.equal(state(), "Split · Column 60 / 96 · Filter A Nearest · Filter B Linear");
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [140, 0, 0, 0]);

  change("filter-a", "linear");
  frame(560);
  assert.equal(control("filter-a").value, "linear");
  assert.equal(state(), "Split · Column 60 / 96 · Filter A Linear · Filter B Linear");
  material = gpu.drawBindings.at(-1).material;
  assert.equal(material.entries[1].resource.magFilter, "linear");
  assert.equal(material.entries[3].resource.magFilter, "linear");
  change("filter-b", "nearest");
  frame(580);
  assert.equal(control("filter-b").value, "nearest");
  assert.equal(state(), "Split · Column 60 / 96 · Filter A Linear · Filter B Nearest");
  material = gpu.drawBindings.at(-1).material;
  assert.equal(material.entries[1].resource.magFilter, "linear");
  assert.equal(material.entries[3].resource.magFilter, "nearest");
  assert.equal(gpu.textureUploads.length, uploadCount);
  assert.equal(gpu.pipelineFormats.length, pipelineCount);

  click("reset");
  frame(600);
  assert.equal(control("mode").value, "split");
  assert.equal(control("split").value, "48");
  assert.equal(control("split").max, "96");
  assert.equal(control("blend").value, "50.0");
  assert.equal(control("filter-a").value, "nearest");
  assert.equal(control("filter-b").value, "linear");
  assert.equal(state(), initial);
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [128, 0, 0, 0]);
  material = gpu.drawBindings.at(-1).material;
  assert.equal(material.entries[1].resource.magFilter, "nearest");
  assert.equal(material.entries[3].resource.magFilter, "linear");

  change("split", "60", "input");
  frame(620);
  change("mode", "blend");
  frame(640);
  change("blend", "25", "input");
  frame(660);
  change("filter-a", "linear");
  frame(680);
  change("filter-b", "nearest");
  frame(700);
  const preserved = "Blend · 25.0% · Filter A Linear · Filter B Nearest";
  assert.equal(state(), preserved);
  const drawCount = gpu.draws.length;
  rect.width = 0;
  window.dispatchEvent(new Event("resize"));
  frame(720, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, drawCount);
  assert.equal(frames.size, 0);
  rect.width = 256;
  window.dispatchEvent(new Event("resize"));
  frame(740);
  assert.equal(state(), preserved);
  assert.equal(control("mode").value, "blend");
  assert.equal(control("blend").value, "25.0");
  assert.equal(control("filter-a").value, "linear");
  assert.equal(control("filter-b").value, "nearest");
  assert.equal(gpu.draws.length, drawCount + 1);

  click("reset");
  frame(760);
  assert.equal(state(), initial);
  pointer("pointerdown", 120, 60);
  pointer("pointermove", 136, 60);
  frame(780);
  assert.equal(control("split").value, "56");
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [136, 0, 0, 0]);
  Object.assign(rect, { left: 10, top: 40 });
  window.devicePixelRatio = 1.5;
  document.dispatchEvent(new Event("scroll"));
  window.dispatchEvent(new Event("resize"));
  frame(800);
  assert.equal(control("split").max, "144");
  assert.equal(control("split").value, "84");
  assert.equal(state(), "Split · Column 84 / 144 · Filter A Nearest · Filter B Linear");
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [204, 0, 0, 0]);
  assert.ok(Math.abs(gpu.drawTransforms.at(-1)[0] - 0.375) < 1e-6);
  assert.ok(Math.abs(gpu.drawTransforms.at(-1)[5] - 0.75) < 1e-6);
  pointer("pointermove", 200, 100);
  frame(820);
  assert.equal(control("split").value, "84");
  pointer("pointerdown", 160, 100);
  pointer("pointerup", 160, 100);
  frame(840);
  assert.equal(control("split").value, "40");
  assert.equal(state(), "Split · Column 40 / 144 · Filter A Nearest · Filter B Linear");
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [160, 0, 0, 0]);
  assert.equal(gpu.textureUploads.length, uploadCount);
  assert.equal(gpu.pipelineFormats.length, pipelineCount);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
  assert.equal(canvas.attributes.get("tabindex"), "0");
  Object.assign(rect, { left: 16, top: 80, width: 256, height: 128 });
  window.devicePixelRatio = 1;
  const uploadsBeforeRemount = gpu.textureUploads.length;
  await open(2);
  if (mode === "typescript") await settle();
  frame(10_000);
  assert.equal(gpu.textureUploads.length, uploadsBeforeRemount + 2);
  assert.equal(control("mode").value, "split");
  assert.equal(control("split").max, "96");
  assert.equal(control("split").value, "48");
  assert.equal(control("filter-a").value, "nearest");
  assert.equal(control("filter-b").value, "linear");
  assert.equal(state(), initial);
  assert.deepEqual(gpu.pairParameterWrites.at(-1), [128, 0, 0, 0]);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1]);

  if (mode === "typescript") {
    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("two-samplers-b")
      ? new Response(null, { status: 404 }) : new Response(asset.source));
    const failedDraws = gpu.draws.length;
    const failedUploads = gpu.textureUploads.length;
    await open(3);
    await settle();
    assert.match(status.textContent, /two-sampler textures/);
    assert.match(control("state").textContent, /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);
    interceptTexture();

    window.dispatchEvent(new Event("pagehide"));
    const delayedResolvers = [];
    const delayedAssets = [];
    interceptTexture((asset) => {
      delayedAssets.push(asset);
      return new Promise((resolve) => delayedResolvers.push(resolve));
    });
    const requestsBefore = textureRequests.length;
    const drawsBefore = gpu.draws.length;
    const uploadsBefore = gpu.textureUploads.length;
    await open(4);
    for (let turn = 0; turn < 5 && textureRequests.length < requestsBefore + 2; turn++) {
      await new Promise(setImmediate);
    }
    assert.equal(textureRequests.length - requestsBefore, 2);
    const pendingRequests = textureRequests.slice(requestsBefore);
    assert.deepEqual(pendingRequests.map(({ name }) =>
      name.includes("two-samplers-a") ? "a" : "b").sort(), ["a", "b"]);
    assert.ok(pendingRequests.every(({ signal }) => !signal.aborted));
    window.dispatchEvent(new Event("pagehide"));
    assert.ok(pendingRequests.every(({ signal }) => signal.aborted));
    assert.equal(delayedResolvers.length, 2);
    for (const [index, resolve] of delayedResolvers.entries()) {
      resolve(new Response(delayedAssets[index].source));
    }
    await settle();
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, drawsBefore);
    assert.equal(gpu.textureUploads.length, uploadsBefore);
    interceptTexture();
  }
}

async function verifyWaterOnAQuad(gpu, {
  after, canvas, status, frame, frames, open, mode, rect,
  textureRequests, interceptTexture, textureCount,
}) {
  const control = (id) => after.querySelector(`#water-on-a-quad-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "input") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const toggleNoise = (enabled) => {
    control("noise").checked = enabled;
    control("noise").dispatchEvent(new Event("change"));
  };
  const settle = async () => {
    for (let turn = 0; turn < 3; turn++) await new Promise(setImmediate);
  };
  const state = () => control("state").textContent;
  const initial = "X strength 4% · X speed 0.30 cycles/s · Y strength 3% · Y speed 0.20 cycles/s · Noise on · Running";
  const ids = ["x-strength", "y-strength", "x-speed", "y-speed", "noise", "pause", "reset"];
  const near = (actual, expected, label) => {
    assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} != ${expected}`);
  };
  const wrap = (value) => {
    let wrapped = value % 1;
    if (wrapped < 0) wrapped += 1;
    return wrapped >= 1 || wrapped === 0 ? 0 : wrapped;
  };
  const uniformPhase = (phase) => {
    const rounded = Math.fround(phase);
    return rounded >= 1 ? 0 : rounded;
  };
  const model = {
    xStrength: 0.04,
    yStrength: 0.03,
    xSpeed: 0.30,
    ySpeed: 0.20,
    noise: true,
    xPhase: 0,
    yPhase: 0,
  };
  function resetModel() {
    Object.assign(model, {
      xStrength: 0.04, yStrength: 0.03, xSpeed: 0.30, ySpeed: 0.20,
      noise: true, xPhase: 0, yPhase: 0,
    });
  }
  function advance(seconds) {
    model.xPhase = wrap(model.xPhase + seconds * model.xSpeed);
    model.yPhase = wrap(model.yPhase + seconds * model.ySpeed);
  }
  function expectUniform(label) {
    const write = gpu.uvDistortionParameterWrites.at(-1);
    near(write[0], Math.fround(model.xStrength), `${label} strength.x`);
    near(write[1], Math.fround(model.yStrength), `${label} strength.y`);
    near(write[2], uniformPhase(model.xPhase), `${label} phase.x`);
    near(write[3], uniformPhase(model.yPhase), `${label} phase.y`);
    assert.equal(write[4], model.noise ? 1 : 0, `${label} noise`);
    assert.equal(write[5], 0, `${label} reserved`);
  }

  assert.equal(state(), initial);
  assert.deepEqual(
    [control("x-strength").min, control("x-strength").max, control("x-strength").step],
    ["0", "12", "1"],
  );
  assert.deepEqual(
    [control("y-strength").min, control("y-strength").max, control("y-strength").step],
    ["0", "12", "1"],
  );
  assert.deepEqual(
    [control("x-speed").min, control("x-speed").max, control("x-speed").step],
    ["0", "2", "0.05"],
  );
  assert.equal(control("x-strength").value, "4");
  assert.equal(control("y-strength").value, "3");
  assert.equal(control("x-speed").value, "0.30");
  assert.equal(control("y-speed").value, "0.20");
  assert.equal(control("x-strength-value").textContent, "4%");
  assert.equal(control("y-strength-value").textContent, "3%");
  assert.equal(control("x-speed-value").textContent, "0.30 cycles/s");
  assert.equal(control("y-speed-value").textContent, "0.20 cycles/s");
  assert.equal(control("noise").checked, true);
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(gpu.textureUploads.length - textureCount, 2);
  assert.deepEqual(gpu.textureUploads.slice(-2).map((bytes) => bytes.length),
    [256 * 256 * 4, 128 * 128 * 4]);
  assert.deepEqual(gpu.draws.at(-1), ["triangle-list", 6]);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1]);
  const material = gpu.drawBindings.at(-1).material;
  assert.equal(material.entries.length, 5);
  assert.equal(material.entries[0].resource.format, "rgba8unorm-srgb");
  assert.equal(material.entries[2].resource.format, "rgba8unorm");
  for (const index of [1, 3]) {
    assert.equal(material.entries[index].resource.magFilter, "linear");
    assert.equal(material.entries[index].resource.minFilter, "linear");
    assert.equal(material.entries[index].resource.addressModeU, "repeat");
    assert.equal(material.entries[index].resource.addressModeV, "repeat");
  }
  const parameterResource = material.entries[4].resource.buffer ?? material.entries[4].resource;
  assert.equal(parameterResource.label, "UV distortion parameters");
  assert.equal(parameterResource.size, 24);
  expectUniform("initial");
  const uploadCount = gpu.textureUploads.length;
  const pipelineCount = gpu.pipelineFormats.length;

  frame(150);
  advance(0.05);
  expectUniform("first advance");
  assert.equal(frames.size, 1);

  click("pause");
  assert.equal(control("pause").textContent, "Resume");
  assert.match(state(), /Noise on · Paused$/);
  frame(200);
  expectUniform("paused");
  assert.equal(frames.size, 0);

  change("x-strength", "12");
  model.xStrength = 0.12;
  assert.equal(control("x-strength-value").textContent, "12%");
  frame(250);
  expectUniform("paused strength");
  assert.equal(frames.size, 0);

  change("y-strength", "0");
  change("x-speed", "2");
  change("y-speed", "0");
  toggleNoise(false);
  Object.assign(model, { yStrength: 0, xSpeed: 2, ySpeed: 0, noise: false });
  assert.equal(
    state(),
    "X strength 12% · X speed 2.00 cycles/s · Y strength 0% · Y speed 0.00 cycles/s · Noise off · Paused",
  );
  frame(300);
  expectUniform("paused edits");
  assert.equal(frames.size, 0);
  toggleNoise(true);
  model.noise = true;
  frame(350);
  expectUniform("paused noise on");
  assert.equal(frames.size, 0);
  toggleNoise(false);
  model.noise = false;
  frame(400);
  expectUniform("paused noise off");
  assert.equal(frames.size, 0);

  click("pause");
  assert.equal(control("pause").textContent, "Pause");
  assert.match(state(), /Noise off · Running$/);
  frame(1000);
  expectUniform("resume held");
  frame(1050);
  advance(0.05);
  expectUniform("resumed advance");
  assert.equal(frames.size, 1);

  change("y-speed", "0.5");
  model.ySpeed = 0.5;
  frame(1100);
  advance(0.05);
  expectUniform("speed change");
  change("x-speed", "0");
  model.xSpeed = 0;
  frame(1150);
  advance(0.05);
  expectUniform("x speed zero");
  change("x-strength", "0");
  model.xStrength = 0;
  frame(1200);
  advance(0.05);
  expectUniform("zero strengths");

  click("reset");
  resetModel();
  assert.equal(control("x-strength").value, "4");
  assert.equal(control("y-strength").value, "3");
  assert.equal(control("x-speed").value, "0.30");
  assert.equal(control("y-speed").value, "0.20");
  assert.equal(control("x-speed-value").textContent, "0.30 cycles/s");
  assert.equal(control("noise").checked, true);
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(state(), initial);
  frame(2000);
  expectUniform("reset");
  frame(2050);
  advance(0.05);
  expectUniform("after reset");

  change("x-strength", "13");
  assert.equal(control("x-strength").value, "4");
  change("x-speed", "0.33");
  assert.equal(control("x-speed").value, "0.30");
  assert.equal(state(), initial);
  frame(2100);
  advance(0.05);
  expectUniform("rejected edits");
  assert.equal(control("x-strength").value, "4");

  click("pause");
  frame(2200);
  expectUniform("paused for resize");
  assert.equal(frames.size, 0);

  Object.assign(rect, { width: 640, height: 320 });
  window.dispatchEvent(new Event("resize"));
  frame(2300);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1]);
  assert.equal(frames.size, 0);
  Object.assign(rect, { width: 320, height: 640 });
  window.dispatchEvent(new Event("resize"));
  frame(2400);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.75, 0, 0, 0, 0, 0.375, 0, 0, 0, 0, 0, 1]);
  assert.equal(frames.size, 0);

  Object.assign(rect, { left: 10, top: 40, width: 256, height: 128 });
  window.devicePixelRatio = 1.5;
  document.dispatchEvent(new Event("scroll"));
  window.dispatchEvent(new Event("resize"));
  frame(2500);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1]);
  assert.equal(frames.size, 0);

  const drawCount = gpu.draws.length;
  rect.width = 0;
  window.dispatchEvent(new Event("resize"));
  frame(2600, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, drawCount);
  assert.equal(frames.size, 0);
  rect.width = 256;
  window.dispatchEvent(new Event("resize"));
  frame(2700);
  assert.equal(gpu.draws.length, drawCount + 1);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1]);
  expectUniform("after zero size");
  assert.equal(frames.size, 0);

  click("pause");
  assert.equal(control("pause").textContent, "Pause");
  assert.match(state(), /Running$/);
  frame(3000);
  expectUniform("running after resize");
  frame(3050);
  advance(0.05);
  expectUniform("running before visibility");
  assert.equal(frames.size, 1);

  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 1);
  frame(10_000);
  expectUniform("visible without hidden time");
  frame(10_050);
  advance(0.05);
  expectUniform("visibility then advance");
  assert.equal(frames.size, 1);
  assert.equal(gpu.textureUploads.length, uploadCount);
  assert.equal(gpu.pipelineFormats.length, pipelineCount);

  Object.assign(rect, { left: 16, top: 80, width: 256, height: 128 });
  window.devicePixelRatio = 1;
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
  const uploadsBeforeRemount = gpu.textureUploads.length;
  resetModel();
  await open(2);
  if (mode === "typescript") await settle();
  frame(20_000);
  assert.equal(gpu.textureUploads.length, uploadsBeforeRemount + 2);
  assert.equal(control("x-strength").value, "4");
  assert.equal(control("y-strength").value, "3");
  assert.equal(control("x-speed").value, "0.30");
  assert.equal(control("y-speed").value, "0.20");
  assert.equal(control("noise").checked, true);
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(state(), initial);
  expectUniform("remount");
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1]);
  assert.equal(frames.size, 1);

  if (mode === "typescript") {
    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("water-on-a-quad-noise")
      ? new Response(null, { status: 404 }) : new Response(asset.source));
    const failedDraws = gpu.draws.length;
    const failedUploads = gpu.textureUploads.length;
    await open(3);
    await settle();
    assert.match(status.textContent, /Could not load the water textures/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("water-on-a-quad-color")
      ? new Response(Uint8Array.of(0), { status: 200 }) : new Response(asset.source));
    await open(4);
    await settle();
    assert.match(status.textContent, /Could not apply the water textures/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);
    interceptTexture();

    window.dispatchEvent(new Event("pagehide"));
    const delayedResolvers = [];
    const delayedAssets = [];
    interceptTexture((asset) => {
      delayedAssets.push(asset);
      return new Promise((resolve) => delayedResolvers.push(resolve));
    });
    const requestsBefore = textureRequests.length;
    const drawsBefore = gpu.draws.length;
    const uploadsBefore = gpu.textureUploads.length;
    await open(5);
    for (let turn = 0; turn < 5 && textureRequests.length < requestsBefore + 2; turn++) {
      await new Promise(setImmediate);
    }
    assert.equal(textureRequests.length - requestsBefore, 2);
    const pendingRequests = textureRequests.slice(requestsBefore);
    assert.deepEqual(pendingRequests.map(({ name }) =>
      name.includes("water-on-a-quad-color") ? "color" : "noise").sort(), ["color", "noise"]);
    assert.ok(pendingRequests.every(({ signal }) => !signal.aborted));
    window.dispatchEvent(new Event("pagehide"));
    assert.ok(pendingRequests.every(({ signal }) => signal.aborted));
    assert.equal(delayedResolvers.length, 2);
    for (const [index, resolve] of delayedResolvers.entries()) {
      resolve(new Response(delayedAssets[index].source));
    }
    await settle();
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, drawsBefore);
    assert.equal(gpu.textureUploads.length, uploadsBefore);
    interceptTexture();
  }
}

async function verifyCollisionCircles(gpu, {
  after, canvas, status, frame, frames, open, mode, rect,
  textureRequests, interceptTexture, textureCount, initialStart, colliderUploadCount,
}) {
  const prefix = "collision-circles";
  const control = (id) => after.querySelector(`#${prefix}-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "change") => {
    const element = control(id);
    element.value = String(value);
    element.dispatchEvent(new Event(type));
  };
  const settle = async (turns = 6) => {
    for (let turn = 0; turn < turns; turn++) await new Promise(setImmediate);
  };
  const state = () => control("state").textContent;
  const announcement = () => control("announcement").textContent;
  const ids = ["distance", "bounds", "circles", "bounds-overlap", "tangent", "circle-overlap", "reset"];
  const labels = { separated: "Separated", tangent: "Tangent", overlapping: "Overlapping" };
  const near = (actual, expected, label, tolerance = 1e-4) => {
    assert.ok(Math.abs(actual - expected) <= tolerance,
      `${label}: ${actual} != ${expected}`);
  };
  const stateText = (distance, contact) =>
    `Distance ${distance} \u00b7 Sum of radii 44 \u00b7 ${contact}`;
  const overlays = (upload) => {
    const result = [];
    for (let index = 0; index < upload.length; index += 6) {
      result.push({ position: upload.slice(index, index + 2), color: upload.slice(index + 2, index + 6) });
    }
    return result;
  };
  const drawable = () => [
    Math.round(rect.width * window.devicePixelRatio),
    Math.round(rect.height * window.devicePixelRatio),
  ];
  const expectedClip = ([width, height]) => {
    const logical = collisionCircles.logicalSize;
    const fit = Math.min(width / logical[0], height / logical[1]);
    const fitted = [logical[0] * fit, logical[1] * fit];
    const axis = (extent, span) => {
      const start = Math.ceil((extent - span) * 0.5 - 0.5) || 0;
      const end = Math.ceil((extent + span) * 0.5 - 0.5);
      return [start, end - start];
    };
    const [originX, widthPx] = axis(width, fitted[0]);
    const [originY, heightPx] = axis(height, fitted[1]);
    return { origin: [originX, originY], size: [widthPx, heightPx], ppu: fit };
  };
  const snapshot = () => ({
    draws: gpu.draws.length,
    transforms: gpu.drawTransforms.length,
    bindings: gpu.drawBindings.length,
    scissors: gpu.scissors.length,
    uploads: gpu.colliderVertexUploads.length,
  });
  const captured = (before) => ({
    draws: gpu.draws.slice(before.draws),
    transforms: gpu.drawTransforms.slice(before.transforms),
    bindings: gpu.drawBindings.slice(before.bindings),
    scissors: gpu.scissors.slice(before.scissors),
    uploads: gpu.colliderVertexUploads.slice(before.uploads),
  });
  const transformParts = (transform) => ({
    sx: transform[0], sy: transform[5], tx: transform[8], ty: transform[9],
  });
  const checkWorld = (data, size, label) => {
    const clip = expectedClip(size);
    const [width, height] = size;
    assert.equal(data.draws.length, data.transforms.length, `${label}: one transform per draw`);
    assert.equal(data.bindings.length, data.transforms.length, `${label}: one binding per draw`);
    const board = data.bindings.findIndex((binding) => binding.vertex.label === "Vertex colors and positions");
    assert.equal(board, 0, `${label}: board first`);
    const world = data.transforms[board];
    const { sx, sy, tx, ty } = transformParts(world);
    const ppu = clip.ppu;
    near(sx * width / 2, ppu, `${label}: uniform X scale`);
    near(sy * height / 2, ppu, `${label}: uniform Y scale`);
    near(tx, 0, `${label}: centered X`);
    near(ty, 0, `${label}: centered Y`);
    assert.deepEqual(data.scissors.at(-1),
      [clip.origin[0], clip.origin[1], clip.size[0], clip.size[1]], `${label}: scene clip`);
    const sprites = data.bindings
      .map((binding, index) => ({ binding, index }))
      .filter(({ binding }) => binding.vertex.label === "Textured vertices");
    assert.equal(sprites.length, 2, `${label}: two sprites`);
    const [left, right] = sprites;
    const [leftSize, rightSize] = collisionCircles.spriteSizes;
    const leftCenterX = collisionCircles.leftCenter[0] * sx + tx;
    const rightCenterX = (collisionCircles.leftCenter[0] + collisionCircles.initial.distance) * sx + tx;
    const leftTransform = data.transforms[left.index];
    const rightTransform = data.transforms[right.index];
    near(leftTransform[0], leftSize[0] * sx, `${label}: left sprite X scale`);
    near(leftTransform[5], leftSize[1] * sy, `${label}: left sprite Y scale`);
    near(leftTransform[8], leftCenterX, `${label}: left sprite X`);
    near(leftTransform[9], 0, `${label}: left sprite Y`);
    near(rightTransform[0], rightSize[0] * sx, `${label}: right sprite X scale`);
    near(rightTransform[5], rightSize[1] * sy, `${label}: right sprite Y scale`);
    near(rightTransform[8], rightCenterX, `${label}: initial right sprite X`);
    near(rightTransform[9], 0, `${label}: right sprite Y`);
    const overlayBindings = data.bindings.filter((binding) =>
      binding.vertex.label === "Collider overlay vertices");
    for (const binding of overlayBindings) {
      assert.deepEqual(binding.uniform.transform, world, `${label}: overlay shares camera`);
    }
    return { clip, world, board, sprites, overlayBindings };
  };
  const verifyFrame = (before, expectedDistance, options = {}) => {
    const { bounds = true, circles = true, contact, trigger = () => {} } = options;
    const label = options.label ?? `${expectedDistance}`;
    trigger();
    frame(options.time ?? 1000);
    const data = captured(before);
    const size = drawable();
    const clip = expectedClip(size);
    const [width, height] = size;
    const world = data.transforms[0];
    const { sx, sy, tx, ty } = transformParts(world);
    near(sx * width / 2, clip.ppu, `${label}: uniform X scale`);
    near(sy * height / 2, clip.ppu, `${label}: uniform Y scale`);
    near(tx, 0, `${label}: centered X`);
    near(ty, 0, `${label}: centered Y`);
    assert.deepEqual(data.scissors.at(-1),
      [clip.origin[0], clip.origin[1], clip.size[0], clip.size[1]], `${label}: scene clip`);
    const expectedDraws = [["triangle-list", 6], ["triangle-list", 6], ["triangle-list", 6]];
    if (circles) expectedDraws.push(["triangle-list", 192], ["triangle-list", 192]);
    if (bounds) expectedDraws.push(["line-list", 8], ["line-list", 8]);
    assert.deepEqual(data.draws, expectedDraws, `${label}: board, sprites, circles, bounds`);
    const spriteBindings = data.bindings.filter((binding) =>
      binding.vertex.label === "Textured vertices");
    assert.equal(spriteBindings.length, 2, `${label}: two sprites`);
    assert.equal(spriteBindings[0].material, spriteBindings[1].material, `${label}: shared image`);
    assert.equal(spriteBindings[0].vertex, spriteBindings[1].vertex, `${label}: shared quad`);
    assert.equal(spriteBindings[0].index, spriteBindings[1].index, `${label}: shared indices`);
    assert.equal(spriteBindings[0].pipeline, spriteBindings[1].pipeline, `${label}: shared pipeline`);
    assert.equal(spriteBindings[0].pipeline.entry, "blend", `${label}: sprite blend`);
    assert.equal(spriteBindings[0].material.entries[1].resource.magFilter, "linear", `${label}: linear fish`);
    assert.equal(spriteBindings[0].material.entries[1].resource.addressModeU, "clamp-to-edge",
      `${label}: sprite clamp`);
    assert.equal(spriteBindings[0].material.entries[0].resource.format, "rgba8unorm-srgb",
      `${label}: sRGB fish view`);
    assert.deepEqual(spriteBindings.map((binding) => binding.sprite[3]), [0, 1],
      `${label}: right fish mirrored`);
    const leftTint = collisionCircles.colors.tints[0].map(Math.fround);
    const rightTint = collisionCircles.colors.tints[1].map(Math.fround);
    assert.deepEqual(spriteBindings[0].sprite.slice(0, 3), leftTint, `${label}: left tint`);
    assert.deepEqual(spriteBindings[1].sprite.slice(0, 3), rightTint, `${label}: right tint`);
    const [leftSize, rightSize] = collisionCircles.spriteSizes;
    const leftTransform = data.transforms[1];
    const rightTransform = data.transforms[2];
    const rightCenter = collisionCircles.leftCenter[0] + expectedDistance;
    near(leftTransform[0], leftSize[0] * sx, `${label}: left sprite X scale`);
    near(leftTransform[5], leftSize[1] * sy, `${label}: left sprite Y scale`);
    near(leftTransform[8], collisionCircles.leftCenter[0] * sx + tx, `${label}: left sprite X`);
    near(leftTransform[9], 0, `${label}: left sprite Y`);
    near(rightTransform[0], rightSize[0] * sx, `${label}: right sprite X scale`);
    near(rightTransform[5], rightSize[1] * sy, `${label}: right sprite Y scale`);
    near(rightTransform[8], rightCenter * sx + tx, `${label}: right sprite X`);
    near(rightTransform[9], 0, `${label}: right sprite Y`);
    const overlayBindings = data.bindings.filter((binding) =>
      binding.vertex.label === "Collider overlay vertices");
    assert.equal(overlayBindings.length, expectedDraws.length - 3, `${label}: overlay count`);
    for (const binding of overlayBindings) {
      assert.deepEqual(binding.uniform.transform, world, `${label}: overlay camera once`);
    }
    assert.equal(state(), stateText(expectedDistance, labels[contact]), `${label}: readout`);
    if (data.uploads.length) {
      const uploaded = overlays(data.uploads.at(-1));
      const diskColor = contact === "separated"
        ? collisionCircles.colors.separatedDisk : collisionCircles.colors.contactDisk;
      let offset = 0;
      if (circles) {
        for (let index = 0; index < 2; index++) {
          const centerX = collisionCircles.leftCenter[0] + (index === 1 ? expectedDistance : 0);
          assert.deepEqual(uploaded[offset].position, [centerX, 0], `${label}: disk ${index} center`);
          assert.deepEqual(uploaded[offset].color, diskColor.map(Math.fround),
            `${label}: disk ${index} color`);
          offset += 65;
        }
      }
      if (bounds) {
        const [leftSizeData, rightSizeData] = collisionCircles.spriteSizes;
        for (let index = 0; index < 2; index++) {
          const centerX = collisionCircles.leftCenter[0] + (index === 1 ? expectedDistance : 0);
          const size = index === 0 ? leftSizeData : rightSizeData;
          assert.deepEqual(uploaded[offset].position,
            [centerX - size[0] / 2, size[1] / 2], `${label}: bounds ${index} corner`);
          assert.deepEqual(uploaded[offset].color, collisionCircles.colors.bounds.map(Math.fround),
            `${label}: bounds ${index} color`);
          offset += 4;
        }
      }
      assert.equal(offset, uploaded.length, `${label}: overlay geometry length`);
    }
    return { data };
  };

  // Initial mount uses one fish upload for both sprites and one image per view.
  assert.match(canvas.attributes.get("aria-label"), /480 by 270.*bounds.*circles/i);
  assert.equal(control("distance").min, "0");
  assert.equal(control("distance").max, "160");
  assert.equal(control("distance").step, "1");
  assert.equal(control("distance").value, "112");
  assert.equal(control("distance-value").textContent, "112");
  assert.equal(control("distance-value").attributes.get("for"), `${prefix}-distance`);
  assert.equal(control("bounds").checked, true);
  assert.equal(control("circles").checked, true);
  assert.equal(control("bounds-overlap").textContent, "Bounds overlap");
  assert.equal(control("tangent").textContent, "Tangent");
  assert.equal(control("circle-overlap").textContent, "Circle overlap");
  assert.equal(control("reset").textContent, "Reset");
  for (const id of ids) assert.equal(control(id).disabled, false);
  assert.equal(state(), stateText(112, "Separated"));
  assert.equal(announcement(), "");
  assert.equal(gpu.textureUploads.length - textureCount, 1, "one shared fish upload");
  assert.equal(gpu.textureUploads.at(-1).length, 160 * 96 * 4);
  const initialData = {
    draws: gpu.draws.slice(initialStart),
    transforms: gpu.drawTransforms.slice(initialStart),
    bindings: gpu.drawBindings.slice(initialStart),
    scissors: gpu.scissors.slice(-1),
    uploads: gpu.colliderVertexUploads.slice(colliderUploadCount),
  };
  assert.equal(initialData.draws.length, 7);
  const initialCheck = checkWorld(initialData, drawable(), "initial");
  assert.equal(initialData.uploads.length, 1, "initial overlay upload");
  // The initial frame was already drawn by the top loop, so verify its contents directly.
  assert.deepEqual(initialData.draws, [
    ["triangle-list", 6], ["triangle-list", 6], ["triangle-list", 6],
    ["triangle-list", 192], ["triangle-list", 192], ["line-list", 8], ["line-list", 8],
  ]);
  const initialSprites = initialCheck.sprites.map(({ index }) => initialData.bindings[index]);
  assert.equal(initialSprites[0].material, initialSprites[1].material);
  assert.equal(initialSprites[0].vertex, initialSprites[1].vertex);
  assert.equal(initialSprites[0].pipeline, initialSprites[1].pipeline);
  const frame0 = 1000;

  // Distances, buttons and announcements follow the contact table.
  let time = frame0;
  const testDistance = (distance, contact, expectedAnnouncement, trigger) => {
    const result = verifyFrame(snapshot(), distance, {
      contact, time: time + 100, trigger,
      label: `distance ${distance}`,
    });
    time += 100;
    assert.equal(announcement(), expectedAnnouncement, `announcement at ${distance}`);
    return result;
  };
  testDistance(70, "separated", "", () => change("distance", 70, "input"));
  testDistance(45, "separated", "", () => change("distance", 45, "input"));
  testDistance(44, "tangent", "Tangent.", () => change("distance", 44, "input"));
  testDistance(43, "overlapping", "Overlapping.", () => change("distance", 43, "input"));
  testDistance(32, "overlapping", "Overlapping.", () => click("circle-overlap"));
  assert.equal(control("distance").value, "32");
  testDistance(70, "separated", "Separated.", () => click("bounds-overlap"));
  assert.equal(control("distance").value, "70");
  testDistance(44, "tangent", "Tangent.", () => click("tangent"));
  assert.equal(control("distance").value, "44");

  // Slider invalid values preserve the accepted selection and do not announce.
  control("distance").value = "161";
  control("distance").dispatchEvent(new Event("input"));
  frame(time += 100);
  assert.equal(control("distance").value, "44");
  assert.equal(control("distance-value").textContent, "44");
  assert.equal(state(), stateText(44, "Tangent"));
  assert.equal(announcement(), "Tangent.");
  control("distance").value = "44.5";
  control("distance").dispatchEvent(new Event("input"));
  frame(time += 100);
  assert.equal(control("distance").value, "44");
  assert.equal(state(), stateText(44, "Tangent"));

  // Reset restores 112 and both aids, and announces the contact change.
  const beforeReset = snapshot();
  verifyFrame(beforeReset, 112, {
    bounds: true, circles: true, contact: "separated", time: time + 100,
    label: "reset",
    trigger: () => click("reset"),
  });
  time += 100;
  assert.equal(control("distance").value, "112");
  assert.equal(control("bounds").checked, true);
  assert.equal(control("circles").checked, true);
  assert.equal(announcement(), "Separated.");

  // Visibility combinations keep the readout and announcements, changing only overlays.
  const hiddenContact = "separated";
  const hidden = verifyFrame(snapshot(), 112, {
    bounds: true, circles: false, contact: hiddenContact, time: time + 100,
    label: "bounds only",
    trigger: () => {
      control("circles").checked = false;
      control("circles").dispatchEvent(new Event("change"));
    },
  });
  time += 100;
  assert.equal(state(), stateText(112, "Separated"));
  assert.equal(announcement(), "Separated.");
  assert.equal(hidden.data.uploads.length, 1);
  verifyFrame(snapshot(), 112, {
    bounds: false, circles: true, contact: hiddenContact, time: time + 100,
    label: "circles only",
    trigger: () => {
      control("bounds").checked = false;
      control("bounds").dispatchEvent(new Event("change"));
      control("circles").checked = true;
      control("circles").dispatchEvent(new Event("change"));
    },
  });
  time += 100;
  assert.equal(control("bounds").checked, false);
  assert.equal(control("circles").checked, true);
  const none = verifyFrame(snapshot(), 112, {
    bounds: false, circles: false, contact: hiddenContact, time: time + 100,
    label: "no aids",
    trigger: () => {
      control("circles").checked = false;
      control("circles").dispatchEvent(new Event("change"));
    },
  });
  time += 100;
  assert.equal(none.data.uploads.length, 0, "clearing overlays does not rewrite geometry");
  assert.equal(state(), stateText(112, "Separated"));
  assert.equal(announcement(), "Separated.");
  verifyFrame(snapshot(), 112, {
    bounds: true, circles: true, contact: hiddenContact, time: time + 100,
    label: "both aids restored",
    trigger: () => {
      control("bounds").checked = true;
      control("bounds").dispatchEvent(new Event("change"));
      control("circles").checked = true;
      control("circles").dispatchEvent(new Event("change"));
    },
  });
  time += 100;
  control("distance").value = "32";
  control("distance").dispatchEvent(new Event("input"));
  verifyFrame(snapshot(), 32, {
    bounds: true, circles: true, contact: "overlapping", time: time + 100,
    label: "circle overlap",
  });
  time += 100;
  assert.equal(state(), stateText(32, "Overlapping"));
  assert.equal(announcement(), "Overlapping.");
  const uploadsBeforeResize = gpu.colliderVertexUploads.length;
  for (const [width, height, ratio, label] of [
    [800, 270, 1, "wide"],
    [270, 960, 1, "tall"],
    [480, 270, 1.5, "density"],
  ]) {
    Object.assign(rect, { width, height });
    window.devicePixelRatio = ratio;
    window.dispatchEvent(new Event("resize"));
    const before = snapshot();
    const resized = verifyFrame(before, 32, {
      bounds: true, circles: true, contact: "overlapping",
      time: time + 100, label: `resize ${label}`,
    });
    time += 100;
    assert.equal(gpu.colliderVertexUploads.length, uploadsBeforeResize,
      `${label}: camera-only resize reuses overlay geometry`);
    assert.equal(resized.data.draws.length, 7);
    assert.equal(state(), stateText(32, "Overlapping"));
    assert.equal(control("distance").value, "32");
    assert.equal(control("bounds").checked, true);
    assert.equal(control("circles").checked, true);
  }
  // Zero-size suspension keeps state and draws the last valid update after recovery.
  Object.assign(rect, { width: 0, height: 270 });
  window.devicePixelRatio = 1;
  window.dispatchEvent(new Event("resize"));
  const zeroDraws = gpu.draws.length;
  const zeroUploads = gpu.colliderVertexUploads.length;
  frame(time += 100, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, zeroDraws);
  assert.equal(frames.size, 0);
  assert.equal(state(), stateText(32, "Overlapping"));
  const beforeRecover = snapshot();
  control("distance").value = "44";
  control("distance").dispatchEvent(new Event("input"));
  frame(time += 100, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, zeroDraws);
  assert.equal(control("distance").value, "44");
  assert.equal(state(), stateText(44, "Tangent"));
  Object.assign(rect, { width: 480, height: 270 });
  window.dispatchEvent(new Event("resize"));
  const recovered = verifyFrame(beforeRecover, 44, {
    bounds: true, circles: true, contact: "tangent", time: time + 100,
    label: "zero-size recovery",
  });
  time += 100;
  assert.equal(recovered.data.uploads.length, 1, "recovery redraws the changed state");
  assert.equal(gpu.colliderVertexUploads.length, zeroUploads + 1);
  assert.equal(frames.size, 0);

  // Remount starts in the initial state with one fresh image upload per view.
  const uploadsBeforeRemount = gpu.textureUploads.length;
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
  await open(2);
  for (let turn = 0; turn < 20; turn++) {
    await new Promise(setImmediate);
    if (!control("distance").disabled) break;
  }
  const remountStart = snapshot();
  frame(time += 100);
  assert.equal(gpu.textureUploads.length, uploadsBeforeRemount + 1);
  assert.equal(control("distance").value, "112");
  assert.equal(control("bounds").checked, true);
  assert.equal(control("circles").checked, true);
  assert.equal(state(), stateText(112, "Separated"));
  assert.equal(announcement(), "");
  const remountData = captured(remountStart);
  assert.equal(remountData.draws.length, 7);
  checkWorld(remountData, drawable(), "remount");
  assert.equal(frames.size, 0);

  if (mode === "typescript") {
    const serve = (asset) => new Response(asset.source);
    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("sprites-and-alpha-fish")
      ? new Response(null, { status: 404 }) : serve(asset));
    const failedDraws = gpu.draws.length;
    const failedUploads = gpu.textureUploads.length;
    await open(3);
    await settle();
    assert.match(status.textContent, /fish image/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("sprites-and-alpha-fish")
      ? new Response(Uint8Array.of(0), { status: 200 }) : serve(asset));
    await open(4);
    await settle();
    assert.match(status.textContent, /register the fish image/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    const delayedResolvers = [];
    const delayedAssets = [];
    interceptTexture((asset) => {
      delayedAssets.push(asset);
      return new Promise((resolve) => delayedResolvers.push(resolve));
    });
    const requestsBefore = textureRequests.length;
    const drawsBefore = gpu.draws.length;
    const uploadsBefore = gpu.textureUploads.length;
    await open(5);
    for (let turn = 0; turn < 5 && textureRequests.length < requestsBefore + 1; turn++) {
      await new Promise(setImmediate);
    }
    assert.equal(textureRequests.length - requestsBefore, 1);
    const pending = textureRequests.at(-1);
    assert.match(pending.name, /sprites-and-alpha-fish\.png$/);
    assert.equal(pending.signal.aborted, false);
    window.dispatchEvent(new Event("pagehide"));
    assert.equal(pending.signal.aborted, true);
    delayedResolvers[0](new Response(delayedAssets[0].source));
    await settle();
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, drawsBefore);
    assert.equal(gpu.textureUploads.length, uploadsBefore);
    interceptTexture();
  }
}

async function verifyScrollingLayers(gpu, {
  after, canvas, status, frame, frames, open, mode, rect,
  textureRequests, interceptTexture, textureCount, initialStart,
}) {
  const control = (id) => after.querySelector(`#scrolling-layers-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "change") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const settle = async (turns = 4) => {
    for (let turn = 0; turn < turns; turn++) await new Promise(setImmediate);
  };
  const state = () => control("state").textContent;
  const ids = ["speed", "direction", "camera", "pause", "step", "reset"];
  const initial = "Speed 1× · Direction Left · Running · Camera Scene · Frame 1/6\n" +
    "Speeds 12 / 36 / 72 units/s · Phases 0.00 / 0.00 / 0.00";
  const near = (actual, expected, label, tolerance = 1e-5) => {
    assert.ok(Math.abs(actual - expected) <= tolerance,
      `${label}: ${actual} != ${expected}`);
  };
  const wrapNear = (actual, expected, label, tolerance = 0.011) => {
    const difference = Math.abs(actual - expected);
    assert.ok(Math.min(difference, 240 - difference) <= tolerance,
      `${label}: ${actual} != ${expected}`);
  };
  const logical = scrollingLayers.logicalSize;
  const tile = scrollingLayers.tile;
  const atlas = scrollingLayers.atlas;
  const indicators = scrollingLayers.indicators;
  const debugCamera = scrollingLayers.debugCamera;
  const layerSpeeds = scrollingLayers.layers.map((layer) => layer.speed);
  const drawable = () => [
    Math.round(rect.width * window.devicePixelRatio),
    Math.round(rect.height * window.devicePixelRatio),
  ];
  const expectedClip = ([width, height]) => {
    const fit = Math.min(width / logical[0], height / logical[1]);
    const fitted = [logical[0] * fit, logical[1] * fit];
    const axis = (extent, span) => {
      const start = Math.ceil((extent - span) * 0.5 - 0.5) || 0;
      const end = Math.ceil((extent + span) * 0.5 - 0.5);
      return [start, end - start];
    };
    const [originX, widthPx] = axis(width, fitted[0]);
    const [originY, heightPx] = axis(height, fitted[1]);
    return { origin: [originX, originY], size: [widthPx, heightPx], ppu: fit };
  };
  const expectedIndicatorRects = (referenceOrigin, ppu) => {
    const contentWidth = indicators.items.reduce((sum, item) => sum + item.size[0], 0) +
      indicators.gap * (indicators.items.length - 1);
    const contentHeight = Math.max(...indicators.items.map((item) => item.size[1]));
    const backdropWidth = 2 * indicators.padding + contentWidth;
    const backdropHeight = 2 * indicators.padding + contentHeight;
    const left = referenceOrigin[0] + indicators.margin * ppu;
    const top = referenceOrigin[1] + indicators.margin * ppu;
    const rects = [[left, top, left + backdropWidth * ppu, top + backdropHeight * ppu]];
    let cursor = left + indicators.padding * ppu;
    for (const item of indicators.items) {
      const width = item.size[0] * ppu;
      const height = item.size[1] * ppu;
      const itemTop = top + (indicators.padding + (contentHeight - item.size[1]) * 0.5) * ppu;
      rects.push([cursor, itemTop, cursor + width, itemTop + height]);
      cursor += width + indicators.gap * ppu;
    }
    return rects;
  };
  const transformParts = (transform) => ({
    sx: transform[0], sy: transform[5], tx: transform[8], ty: transform[9],
  });
  const pixelRect = (transform, [width, height]) => {
    const { sx, sy, tx, ty } = transformParts(transform);
    return [
      (tx - sx / 2 + 1) * width / 2,
      (1 - ty - sy / 2) * height / 2,
      (tx + sx / 2 + 1) * width / 2,
      (1 - ty + sy / 2) * height / 2,
    ];
  };
  const regionFor = (frameNumber) => {
    const [column, row] = scrollingLayers.cells[frameNumber - 1];
    return {
      origin: [column / atlas.columns, row / atlas.rows],
      size: [1 / atlas.columns, 1 / atlas.rows],
    };
  };
  const snapshot = () => ({
    draws: gpu.drawTransforms.length,
    bindings: gpu.drawBindings.length,
    scissors: gpu.scissors.length,
    drawCalls: gpu.draws.length,
    vertexUploads: gpu.vertexUploads.length,
  });
  const captured = (from) => ({
    transforms: gpu.drawTransforms.slice(from.draws),
    bindings: gpu.drawBindings.slice(from.bindings),
    scissors: gpu.scissors.slice(from.scissors),
    drawCalls: gpu.draws.slice(from.drawCalls),
    vertexUploads: gpu.vertexUploads.slice(from.vertexUploads),
  });
  const checkFrame = (data, size, label, options = {}) => {
    const debug = options.debug ?? false;
    const zoom = options.zoom ?? 1;
    const clip = expectedClip(size);
    const [width, height] = size;
    const ppu = clip.ppu * zoom;
    const referenceX = width / 2 - logical[0] * ppu / 2;
    const referenceY = height / 2 - logical[1] * ppu / 2;
    const referenceRight = referenceX + logical[0] * ppu;
    const tileTop = height / 2 - tile.height * ppu / 2;
    const tileBottom = height / 2 + tile.height * ppu / 2;
    const { transforms, bindings, scissors } = data;
    assert.equal(transforms.length, bindings.length, `${label}: one binding per draw`);
    const guideIndex = bindings.findIndex((binding) => binding.material === undefined);
    const spriteBindings = guideIndex === -1 ? bindings : bindings.slice(0, guideIndex);
    const spriteTransforms = transforms.slice(0, spriteBindings.length);
    const guideBindings = guideIndex === -1 ? [] : bindings.slice(guideIndex);
    assert.equal(guideBindings.length, debug ? 1 : 0, `${label}: guide mesh presence`);
    assert.ok(spriteTransforms.length > 0, `${label}: sprites drawn`);
    const sceneScissor = [clip.origin[0], clip.origin[1], clip.size[0], clip.size[1]];
    if (debug) {
      assert.deepEqual(scissors.at(-1), [0, 0, width, height], `${label}: guide scissor`);
      assert.ok(scissors.length >= 2, `${label}: scene and guide scissors`);
      for (const scissor of scissors.slice(0, -1)) {
        assert.deepEqual(scissor, sceneScissor, `${label}: scene clip`);
      }
      const drawCalls = data.drawCalls;
      assert.deepEqual(drawCalls.at(-1), ["triangle-list", 24], `${label}: border draw`);
      const uploads = data.vertexUploads;
      assert.ok(uploads.length >= 1, `${label}: border vertices uploaded`);
      const vertices = uploads.at(-1);
      assert.equal(vertices.length, 16 * 5, `${label}: four border strips`);
      const x0 = 2 * referenceX / width - 1;
      const x1 = 2 * referenceRight / width - 1;
      const yTop = 1 - 2 * referenceY / height;
      const yBottom = 1 - 2 * (referenceY + logical[1] * ppu) / height;
      for (let index = 0; index < vertices.length; index += 5) {
        assert.ok(vertices[index] >= x0 - 1e-4 && vertices[index] <= x1 + 1e-4,
          `${label}: border x bounds`);
        assert.ok(vertices[index + 1] >= yBottom - 1e-4 && vertices[index + 1] <= yTop + 1e-4,
          `${label}: border y bounds`);
        for (let channel = 0; channel < 3; channel++) {
          near(vertices[index + 2 + channel], debugCamera.borderColor[channel],
            `${label}: border color`, 1e-6);
        }
      }
    } else {
      for (const scissor of scissors) {
        assert.deepEqual(scissor, sceneScissor, `${label}: scene clip`);
      }
    }
    const viewIds = new Map();
    const views = spriteBindings.map((binding) => {
      const material = binding.material;
      assert.equal(binding.pipeline.entry, "blend", `${label}: blend pipeline`);
      assert.equal(material.entries[1].resource.magFilter, "nearest", `${label}: nearest`);
      assert.equal(material.entries[1].resource.addressModeU, "clamp-to-edge", `${label}: clamp`);
      const view = material.entries[0].resource;
      if (!viewIds.has(view)) viewIds.set(view, viewIds.size);
      return viewIds.get(view);
    });
    assert.equal(viewIds.size, 5, `${label}: five images used`);
    const layer = (start, id) => {
      let end = start;
      while (end < views.length && views[end] === id) end++;
      const count = end - start;
      assert.equal(count, 3, `${label}: fixed three-tile pool, got ${count}`);
      const rects = spriteTransforms.slice(start, end)
        .map((transform) => pixelRect(transform, size));
      for (let index = 0; index < rects.length; index++) {
        const [left, top, right, bottom] = rects[index];
        assert.ok(right > left, `${label}: copy has width`);
        near(top, tileTop, `${label}: copy top`, 1e-2);
        near(bottom, tileBottom, `${label}: copy bottom`, 1e-2);
        if (index > 0) {
          near(left, rects[index - 1][2], `${label}: adjacent copies share edge`, 1e-3);
        }
      }
      assert.ok(rects[0][0] <= referenceX + 1e-3, `${label}: covers reference left`);
      assert.ok(rects.at(-1)[2] >= referenceRight - 1e-3,
        `${label}: covers reference right`);
      return { start, end, rects };
    };
    let cursor = 0;
    assert.equal(views[0], 0, `${label}: sky first`);
    const far = layer(0, 0);
    cursor = far.end;
    assert.equal(views[cursor], 1, `${label}: far actor before hills`);
    const farActor = cursor++;
    assert.equal(views[cursor], 2, `${label}: hills before near actor`);
    const middle = layer(cursor, 2);
    cursor = middle.end;
    assert.equal(views[cursor], 1, `${label}: near actor shares the atlas`);
    const nearActor = cursor++;
    assert.equal(views[cursor], 3, `${label}: vegetation after near actor`);
    const nearLayer = layer(cursor, 3);
    cursor = nearLayer.end;
    assert.deepEqual(views.slice(cursor), [4, 4, 4, 4], `${label}: indicators last`);
    const indicatorBindings = spriteBindings.slice(cursor);
    const indicatorRects = spriteTransforms.slice(cursor)
      .map((transform) => pixelRect(transform, size));
    const referenceOrigin = debug
      ? [referenceX, referenceY]
      : [clip.origin[0], clip.origin[1]];
    const expectedRects = expectedIndicatorRects(referenceOrigin, ppu);
    for (let index = 0; index < 4; index++) {
      const color = index === 0 ? indicators.backdropColor : indicators.items[index - 1].color;
      const actual = indicatorBindings[index].sprite.slice(0, 3);
      for (let channel = 0; channel < 3; channel++) {
        near(actual[channel], color[channel], `${label}: indicator tint ${index}`, 1e-6);
      }
      for (let edge = 0; edge < 4; edge++) {
        near(indicatorRects[index][edge], expectedRects[index][edge],
          `${label}: indicator rect ${index}.${edge}`, 1e-2);
      }
    }
    return {
      far, middle, nearLayer, farActor, nearActor, indicatorBindings,
      bindings: spriteBindings, transforms: spriteTransforms,
      copies: [far.rects.length, middle.rects.length, nearLayer.rects.length],
      farActorTransform: spriteTransforms[farActor],
      nearActorTransform: spriteTransforms[nearActor],
      guideBindings,
    };
  };
  const assertScaledLayer = (actual, expected, zoom, size, label) => {
    const [width, height] = size;
    const center = [width / 2, height / 2];
    assert.equal(actual.rects.length, 3, `${label}: pool size`);
    expected.rects.forEach((rect, index) => {
      const target = actual.rects[index];
      for (let edge = 0; edge < 4; edge++) {
        const axis = edge === 0 || edge === 2 ? 0 : 1;
        const scaled = center[axis] + zoom * (rect[edge] - center[axis]);
        near(target[edge], scaled, `${label}: rect ${index}.${edge}`, 1e-2);
      }
    });
  };
  const checkActorRegion = (frameData, index, frameNumber, label) => {
    const region = frameData.bindings[index].sprite.slice(4, 8);
    const expected = regionFor(frameNumber);
    near(region[0], expected.origin[0], `${label}: region x`);
    near(region[1], expected.origin[1], `${label}: region y`);
    near(region[2], expected.size[0], `${label}: region width`);
    near(region[3], expected.size[1], `${label}: region height`);
  };
  const parsedState = () => {
    const match = state().match(
      /^Speed ([\d.]+)× · Direction (Left|Right) · (Running|Paused) · Camera (Scene|Debug) · Frame (\d)\/6\nSpeeds ([\d. /]+) units\/s · Phases ([\d.]+) \/ ([\d.]+) \/ ([\d.]+)(?:\nZoom ([\d.]+)× · Copies (\d+) \/ (\d+) \/ (\d+))?$/,
    );
    assert.ok(match, `unexpected state: ${state()}`);
    return {
      speed: Number(match[1]),
      direction: match[2],
      paused: match[3] === "Paused",
      camera: match[4] === "Debug" ? "debug" : "scene",
      frame: Number(match[5]),
      speeds: match[6].split(" / ").map(Number),
      phases: [Number(match[7]), Number(match[8]), Number(match[9])],
      zoom: match[10] === undefined ? 1 : Number(match[10]),
      copies: match[11] === undefined ? undefined : [
        Number(match[11]), Number(match[12]), Number(match[13]),
      ],
    };
  };
  const model = {
    speed: 1, direction: "left", paused: false, phases: [0, 0, 0],
    pathTime: 0, framePosition: 0, discard: false,
    camera: "scene", debugZoom: debugCamera.initialZoom,
  };
  const positiveMod = (value, period) => value - Math.floor(value / period) * period;
  const activeZoom = () => model.camera === "debug" ? model.debugZoom : 1;
  function modelZoomBy(steps) {
    if (model.camera !== "debug" || !Number.isFinite(steps) || steps === 0) return false;
    const zoom = Math.min(debugCamera.maxZoom, Math.max(
      debugCamera.minZoom, model.debugZoom * debugCamera.zoomPerStep ** steps,
    ));
    if (zoom === model.debugZoom) return false;
    model.debugZoom = zoom;
    return true;
  }
  function simulate(delta) {
    const sign = model.direction === "left" ? 1 : -1;
    const scaled = delta * model.speed;
    model.phases = model.phases.map((phase, index) =>
      positiveMod(phase + sign * layerSpeeds[index] * scaled, tile.width));
    model.pathTime += scaled;
    model.framePosition = positiveMod(model.framePosition + delta * atlas.fps, 6);
  }
  function modelAdvance(elapsed) {
    if (model.paused) return;
    if (model.discard) {
      model.discard = false;
      return;
    }
    simulate(elapsed);
  }
  function assertStateMatches(label) {
    const parsed = parsedState();
    near(parsed.speed, model.speed, `${label}: speed`);
    assert.equal(parsed.direction, model.direction === "left" ? "Left" : "Right", label);
    assert.equal(parsed.paused, model.paused, `${label}: paused`);
    assert.equal(parsed.frame, Math.min(Math.floor(model.framePosition), 5) + 1,
      `${label}: frame at ${model.framePosition}`);
    const expectedSpeeds = layerSpeeds.map((speed) => speed * model.speed);
    assert.deepEqual(parsed.speeds, expectedSpeeds, `${label}: layer speeds`);
    for (let index = 0; index < 3; index++) {
      wrapNear(parsed.phases[index], model.phases[index], `${label}: phase ${index}`);
    }
    assert.equal(parsed.camera, model.camera, `${label}: camera`);
    near(parsed.zoom, activeZoom(), `${label}: zoom`, 0.006);
    if (model.camera === "debug") {
      assert.deepEqual(parsed.copies, [3, 3, 3], `${label}: pool copies`);
    } else {
      assert.equal(parsed.copies, undefined, `${label}: scene has no copy readout`);
    }
  }
  let time = 100;
  let hostPrevious = 100;
  const render = () => {
    time += 100;
    const animate = !model.paused;
    const seconds = animate && hostPrevious !== null ? (time - hostPrevious) / 1000 : 0;
    hostPrevious = animate ? time : null;
    modelAdvance(seconds);
    const from = snapshot();
    frame(time);
    return captured(from);
  };

  assert.equal(state(), initial);
  for (const id of ["speed", "direction", "camera", "pause", "reset"]) {
    assert.equal(control(id).disabled, false, id);
  }
  assert.equal(control("step").disabled, true);
  assert.equal(control("speed").value, "1");
  assert.equal(control("direction").textContent, "Direction: Left");
  assert.equal(control("camera").textContent, "Camera: Scene");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(gpu.textureUploads.length - textureCount, 5);
  assert.deepEqual(
    gpu.textureUploads.slice(-5).map((bytes) => bytes.length).sort((a, b) => a - b),
    [4, 96 * 64 * 4, 240 * 270 * 4, 240 * 270 * 4, 240 * 270 * 4],
  );
  const pipelineCount = gpu.pipelineFormats.length;
  const quadCount = gpu.buffers.filter((buffer) =>
    buffer.label === "Textured vertices" || buffer.label === "Textured triangle indices").length;
  const initialData = {
    transforms: gpu.drawTransforms.slice(initialStart),
    bindings: gpu.drawBindings.slice(initialStart),
    scissors: [],
  };
  assert.deepEqual(initialData.transforms,
    gpu.drawTransforms.slice(gpu.drawTransforms.length - initialData.transforms.length));
  const initialFrame = checkFrame(initialData, drawable(), "initial");
  assert.equal(initialData.transforms.length, 15);
  assert.deepEqual(
    initialFrame.far.rects.map((r) => [r[0], r[2]]),
    [[0, 240], [240, 480], [480, 720]],
  );
  assert.deepEqual(
    initialFrame.middle.rects.map((r) => [r[0], r[2]]),
    [[0, 240], [240, 480], [480, 720]],
  );
  assert.deepEqual(
    initialFrame.nearLayer.rects.map((r) => [r[0], r[2]]),
    [[0, 240], [240, 480], [480, 720]],
  );
  near(transformParts(initialFrame.farActorTransform).tx, -0.4, "far actor x");
  near(transformParts(initialFrame.farActorTransform).ty, -7 / 135, "far actor y");
  near(transformParts(initialFrame.farActorTransform).sx, 64 / 240, "far actor sx");
  near(transformParts(initialFrame.farActorTransform).sy, 64 / 135, "far actor sy");
  near(transformParts(initialFrame.nearActorTransform).tx, 0.4, "near actor x");
  near(transformParts(initialFrame.nearActorTransform).ty, -53 / 135, "near actor y");
  checkActorRegion(initialFrame, initialFrame.farActor, 1, "initial far");
  checkActorRegion(initialFrame, initialFrame.nearActor, 1, "initial near");
  assertStateMatches("initial");

  const firstMotion = checkFrame(render(), drawable(), "first motion");
  assertStateMatches("first motion");
  assert.ok(transformParts(firstMotion.farActorTransform).tx > -0.4, "far actor advances");
  assert.ok(transformParts(firstMotion.nearActorTransform).tx > 0.4, "near actor advances");

  const secondMotion = checkFrame(render(), drawable(), "second motion");
  assertStateMatches("second motion");
  assert.equal(parsedState().frame, 2);
  checkActorRegion(secondMotion, secondMotion.farActor, 2, "frame 2 far");
  checkActorRegion(secondMotion, secondMotion.nearActor, 2, "frame 2 near");

  change("speed", "2");
  model.speed = 2;
  assert.equal(control("speed").value, "2");
  assertStateMatches("speed 2 before draw");
  const faster = checkFrame(render(), drawable(), "speed 2");
  assertStateMatches("speed 2");
  assert.equal(parsedState().frame, 2, "speed does not double atlas cadence");
  assert.equal(gpu.textureUploads.length - textureCount, 5);

  change("speed", "3");
  assert.equal(control("speed").value, "2");
  assertStateMatches("invalid speed");
  const afterInvalid = checkFrame(render(), drawable(), "after invalid speed");
  assertStateMatches("after invalid speed");
  assert.equal(parsedState().frame, 3);
  checkActorRegion(afterInvalid, afterInvalid.farActor, 3, "frame 3 far");

  click("pause");
  model.paused = true;
  assert.equal(control("pause").textContent, "Resume");
  assert.equal(control("step").disabled, false);
  assertStateMatches("paused");
  checkFrame(render(), drawable(), "paused");
  assert.equal(frames.size, 0);
  assertStateMatches("paused draw");
  const pausedDrawState = state();

  click("step");
  simulate(1 / 60);
  const stepped = checkFrame(render(), drawable(), "step 1");
  assert.equal(frames.size, 0);
  assert.equal(control("step").disabled, false);
  assertStateMatches("step 1");
  assert.notEqual(state(), pausedDrawState);
  for (let index = 0; index < 9; index++) {
    click("step");
    simulate(1 / 60);
    const last = checkFrame(render(), drawable(), `step ${index + 2}`);
    if (index === 8) {
      checkActorRegion(last, last.farActor, 4, "frame 4 far");
      checkActorRegion(last, last.nearActor, 4, "frame 4 near");
    }
  }
  assertStateMatches("ten steps");
  assert.equal(parsedState().frame, 4);
  assert.ok(stepped.transforms.length > 0);

  change("speed", "0.5");
  model.speed = 0.5;
  click("direction");
  model.direction = "right";
  assert.equal(control("direction").textContent, "Direction: Right");
  assertStateMatches("paused settings");
  click("step");
  simulate(1 / 60);
  checkFrame(render(), drawable(), "step right half speed");
  assertStateMatches("step right half speed");

  click("pause");
  model.paused = false;
  model.discard = true;
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("step").disabled, true);
  const resumed = checkFrame(render(), drawable(), "resume");
  assertStateMatches("resume");
  assert.equal(frames.size, 1);
  const resumedPhase = [...model.phases];
  const afterResume = checkFrame(render(), drawable(), "after resume");
  assertStateMatches("after resume");
  assert.notDeepEqual(model.phases, resumedPhase);
  assert.ok(afterResume.transforms.length > 0);

  click("reset");
  model.speed = 1;
  model.direction = "left";
  model.paused = false;
  model.phases = [0, 0, 0];
  model.pathTime = 0;
  model.framePosition = 0;
  model.discard = true;
  hostPrevious = null;
  assert.equal(state(), initial);
  assert.equal(control("speed").value, "1");
  assert.equal(control("direction").textContent, "Direction: Left");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("step").disabled, true);
  const resetFrame = checkFrame(render(), drawable(), "reset");
  assertStateMatches("reset");
  assert.deepEqual(resetFrame.transforms, initialData.transforms);
  const resetMotion = checkFrame(render(), drawable(), "reset motion");
  assertStateMatches("reset motion");
  assert.notDeepEqual(resetMotion.transforms, initialData.transforms);

  click("reset");
  model.phases = [0, 0, 0];
  model.pathTime = 0;
  model.framePosition = 0;
  model.discard = true;
  hostPrevious = null;
  checkFrame(render(), drawable(), "wrap reset");
  change("speed", "2");
  model.speed = 2;
  for (let index = 0; index < 17; index++) {
    const wrapped = checkFrame(render(), drawable(), `left wrap frame ${index + 1}`);
    assertStateMatches(`left wrap frame ${index + 1}`);
    assert.ok(wrapped.far.rects.length >= 2);
  }
  near(parsedState().phases[2], 4.8, "left wrap near phase", 0.011);
  click("direction");
  model.direction = "right";
  for (let index = 0; index < 17; index++) {
    const wrapped = checkFrame(render(), drawable(), `right wrap frame ${index + 1}`);
    assertStateMatches(`right wrap frame ${index + 1}`);
    assert.ok(wrapped.nearLayer.rects.length >= 2);
  }
  assert.equal(gpu.textureUploads.length - textureCount, 5);
  assert.equal(gpu.pipelineFormats.length, pipelineCount);
  assert.equal(gpu.buffers.filter((buffer) =>
    buffer.label === "Textured vertices" || buffer.label === "Textured triangle indices").length,
  quadCount);

  click("pause");
  model.paused = true;
  hostPrevious = null;
  const normalPaused = checkFrame(render(), drawable(), "pause for resize");
  assertStateMatches("pause for resize");

  const emit = (target, type, props) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  const wheel = (deltaY, extra = {}) => {
    const event = Object.assign(new Event("wheel", { cancelable: true }), {
      clientX: rect.left + 120, clientY: rect.top + 100,
      deltaY, deltaMode: 0, ctrlKey: false, metaKey: false, ...extra,
    });
    canvas.dispatchEvent(event);
    return event;
  };
  click("camera");
  model.camera = "debug";
  assert.equal(control("camera").textContent, "Camera: Debug");
  assertStateMatches("debug toggle");
  const debugHalf = checkFrame(render(), drawable(), "debug 0.5x", { debug: true, zoom: 0.5 });
  assertStateMatches("debug 0.5x");
  assert.deepEqual(debugHalf.copies, parsedState().copies);
  assert.deepEqual(parsedState().copies, [3, 3, 3]);
  assertScaledLayer(debugHalf.far, normalPaused.far, 0.5, drawable(), "debug half sky");
  assertScaledLayer(debugHalf.middle, normalPaused.middle, 0.5, drawable(), "debug half hills");
  assertScaledLayer(debugHalf.nearLayer, normalPaused.nearLayer, 0.5, drawable(),
    "debug half vegetation");
  const normalFar = transformParts(normalPaused.farActorTransform);
  const halfFar = transformParts(debugHalf.farActorTransform);
  near(halfFar.tx, normalFar.tx * 0.5, "debug actor tx");
  near(halfFar.ty, normalFar.ty * 0.5, "debug actor ty");
  near(halfFar.sx, normalFar.sx * 0.5, "debug actor sx");
  near(halfFar.sy, normalFar.sy * 0.5, "debug actor sy");

  const preFocusState = state();
  const unfocusedWheel = wheel(40);
  assert.equal(unfocusedWheel.defaultPrevented, false);
  assert.equal(state(), preFocusState);
  checkFrame(render(), drawable(), "debug unfocused redraw",
    { debug: true, zoom: model.debugZoom });
  assertStateMatches("debug unfocused redraw");
  canvas.focus();
  checkFrame(render(), drawable(), "debug focus draw", { debug: true, zoom: model.debugZoom });
  assertStateMatches("debug focus draw");

  const zoomOutEvent = wheel(40);
  assert.equal(zoomOutEvent.defaultPrevented, true);
  assert.equal(modelZoomBy(-1), true);
  const zoomedOut = checkFrame(render(), drawable(), "debug wheel out",
    { debug: true, zoom: model.debugZoom });
  assertStateMatches("debug wheel out");
  assert.ok(parsedState().zoom < 0.5);
  assert.deepEqual(zoomedOut.copies, parsedState().copies);
  assert.deepEqual(parsedState().copies, [3, 3, 3]);
  assertScaledLayer(zoomedOut.far, normalPaused.far, model.debugZoom, drawable(),
    "wheel sky");
  assertScaledLayer(zoomedOut.nearLayer, normalPaused.nearLayer, model.debugZoom, drawable(),
    "wheel vegetation");
  const zoomedFar = transformParts(zoomedOut.farActorTransform);
  near(zoomedFar.tx, normalFar.tx * model.debugZoom, "zoomed actor tx");

  for (let index = 0; index < 20; index++) {
    const event = wheel(40);
    assert.equal(event.defaultPrevented, true);
    modelZoomBy(-1);
  }
  const minZoom = checkFrame(render(), drawable(), "debug min zoom",
    { debug: true, zoom: model.debugZoom });
  assertStateMatches("debug min zoom");
  near(model.debugZoom, debugCamera.minZoom, "model min zoom", 1e-12);
  assert.deepEqual(minZoom.copies, [3, 3, 3]);
  assert.deepEqual(minZoom.copies, parsedState().copies);
  assertScaledLayer(minZoom.middle, normalPaused.middle, model.debugZoom, drawable(),
    "min zoom hills");
  const atMinState = state();
  const minWheel = wheel(40);
  assert.equal(minWheel.defaultPrevented, true);
  assert.equal(modelZoomBy(-1), false);
  assert.equal(state(), atMinState);
  checkFrame(render(), drawable(), "debug min wheel",
    { debug: true, zoom: model.debugZoom });
  assertStateMatches("debug min wheel");

  const maxWheel = wheel(-1000);
  assert.equal(maxWheel.defaultPrevented, true);
  assert.equal(modelZoomBy(25), true);
  const maxZoom = checkFrame(render(), drawable(), "debug max zoom",
    { debug: true, zoom: model.debugZoom });
  assertStateMatches("debug max zoom");
  near(model.debugZoom, debugCamera.maxZoom, "model max zoom", 1e-12);
  assert.deepEqual(maxZoom.copies, parsedState().copies);

  click("camera");
  model.camera = "scene";
  assert.equal(control("camera").textContent, "Camera: Scene");
  assertStateMatches("scene toggle");
  const sceneAgain = checkFrame(render(), drawable(), "scene again");
  assertStateMatches("scene again");
  assert.equal(sceneAgain.guideBindings.length, 0);
  const sceneWheel = wheel(40);
  assert.equal(sceneWheel.defaultPrevented, false);
  checkFrame(render(), drawable(), "scene wheel draw");
  assertStateMatches("scene wheel draw");
  const pausedState = state();
  const resizedFrames = [
    [800, 300, 1], [300, 600, 1], [481, 271, 1], [300, 200, 1.5],
  ];
  for (const [width, height, ratio] of resizedFrames) {
    rect.width = width;
    rect.height = height;
    window.devicePixelRatio = ratio;
    window.dispatchEvent(new Event("resize"));
    const resized = checkFrame(render(), drawable(), `resize ${width} ${height} ${ratio}`);
    assertStateMatches(`resize ${width} ${height} ${ratio}`);
    assert.equal(state(), pausedState);
    assert.ok(resized.far.rects.length >= 2);
  }
  rect.width = 480;
  rect.height = 270;
  window.devicePixelRatio = 1;
  window.dispatchEvent(new Event("resize"));
  checkFrame(render(), drawable(), "restored size");
  assertStateMatches("restored size");

  click("pause");
  model.paused = false;
  model.discard = true;
  const resumedAfterResize = checkFrame(render(), drawable(), "resume for zero size");
  assertStateMatches("resume for zero size");
  assert.equal(frames.size, 1);
  assert.ok(resumedAfterResize.transforms.length > 0);
  const beforeZeroState = state();
  const drawsBeforeZero = gpu.draws.length;
  rect.width = 0;
  time += 100;
  hostPrevious = null;
  model.discard = true;
  frame(time, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, drawsBeforeZero);
  assert.equal(frames.size, 0);
  assert.equal(state(), beforeZeroState);
  rect.width = 480;
  window.dispatchEvent(new Event("resize"));
  checkFrame(render(), drawable(), "zero size recovery first");
  assertStateMatches("zero size recovery first");
  assert.equal(state(), beforeZeroState);
  checkFrame(render(), drawable(), "zero size recovery motion");
  assertStateMatches("zero size recovery motion");
  assert.notEqual(state(), beforeZeroState);

  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 1);
  hostPrevious = null;
  model.discard = true;
  const visibleAgain = checkFrame(render(), drawable(), "visible again");
  assertStateMatches("visible again");
  assert.ok(visibleAgain.transforms.length > 0);
  const visibleState = state();
  checkFrame(render(), drawable(), "visible motion");
  assertStateMatches("visible motion");
  assert.notEqual(state(), visibleState);
  assert.equal(gpu.textureUploads.length - textureCount, 5);

  const uploadsBeforeRemount = gpu.textureUploads.length;
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
  rect.width = 480;
  rect.height = 270;
  window.devicePixelRatio = 1;
  await open(2);
  for (let turn = 0; turn < 20; turn++) {
    await new Promise(setImmediate);
    if (!control("speed").disabled) break;
  }
  time += 100;
  frame(time);
  assert.equal(gpu.textureUploads.length, uploadsBeforeRemount + 5);
  assert.equal(state(), initial);
  assert.equal(control("speed").value, "1");
  assert.equal(control("camera").textContent, "Camera: Scene");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("step").disabled, true);
  assert.equal(frames.size, 1);
  const remountDraws = gpu.drawTransforms.slice(-15);
  checkFrame({
    transforms: remountDraws,
    bindings: gpu.drawBindings.slice(-15),
    scissors: gpu.scissors.slice(-1),
  }, drawable(), "remount");

  if (mode === "typescript") {
    const serve = (asset) => new Response(asset.source);
    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("scrolling-layers-middle")
      ? new Response(null, { status: 404 }) : serve(asset));
    const failedDraws = gpu.draws.length;
    const failedUploads = gpu.textureUploads.length;
    await open(3);
    await settle();
    assert.match(status.textContent, /scrolling-layer images/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("scrolling-layers-far")
      ? new Response(Uint8Array.of(0), { status: 200 }) : serve(asset));
    await open(4);
    await settle();
    assert.match(status.textContent, /register the scrolling-layer images/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    const delayedResolvers = [];
    const delayedAssets = [];
    interceptTexture((asset) => {
      delayedAssets.push(asset);
      return new Promise((resolve) => delayedResolvers.push(resolve));
    });
    const requestsBefore = textureRequests.length;
    const drawsBefore = gpu.draws.length;
    const uploadsBefore = gpu.textureUploads.length;
    await open(5);
    for (let turn = 0; turn < 5 && textureRequests.length < requestsBefore + 5; turn++) {
      await new Promise(setImmediate);
    }
    assert.equal(textureRequests.length - requestsBefore, 5);
    const pendingRequests = textureRequests.slice(requestsBefore);
    assert.ok(pendingRequests.every(({ name }) =>
      name.startsWith("scrolling-layers-") || name === "atlas-playback-degu.png"));
    assert.ok(pendingRequests.every(({ signal }) => !signal.aborted));
    window.dispatchEvent(new Event("pagehide"));
    assert.ok(pendingRequests.every(({ signal }) => signal.aborted));
    assert.equal(delayedResolvers.length, 5);
    for (const [index, resolve] of delayedResolvers.entries()) {
      resolve(new Response(delayedAssets[index].source));
    }
    await settle(6);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, drawsBefore);
    assert.equal(gpu.textureUploads.length, uploadsBefore);
    interceptTexture();
  }
}

async function verifyGrayscaleTransition(gpu, {
  after, canvas, status, frame, frames, open, mode, rect,
  textureRequests, interceptTexture, textureCount, initialStart,
}) {
  const control = (id) => after.querySelector(`#grayscale-transition-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const changeSlider = (value) => {
    control("grayscale").value = String(value);
    control("grayscale").dispatchEvent(new Event("input"));
  };
  const key = (keyName, extra = {}) => {
    canvas.focus();
    const event = Object.assign(new Event("keydown", { cancelable: true }), {
      key: keyName, ...extra,
    });
    canvas.dispatchEvent(event);
    return event;
  };
  const settle = async (turns = 4) => {
    for (let turn = 0; turn < turns; turn++) await new Promise(setImmediate);
  };
  const state = () => control("state").textContent;
  const announcement = () => control("announcement").textContent;
  const ids = ["play", "pause", "grayscale", "reset"];
  const near = (actual, expected, label, tolerance = 1e-5) => {
    assert.ok(Math.abs(actual - expected) <= tolerance,
      `${label}: ${actual} != ${expected}`);
  };
  const duration = grayscaleTransition.durationSeconds;
  const banner = grayscaleTransition.banner;
  const grayscaleControls = grayscaleTransition.controls;
  const logical = scrollingLayers.logicalSize;
  const tile = scrollingLayers.tile;
  const atlas = scrollingLayers.atlas;
  const indicators = scrollingLayers.indicators;
  const layerSpeeds = scrollingLayers.layers.map((layer) => layer.speed);
  const actor = scrollingLayers.actors[0];
  const drawable = () => [
    Math.round(rect.width * window.devicePixelRatio),
    Math.round(rect.height * window.devicePixelRatio),
  ];
  const expectedClip = ([width, height]) => {
    const fit = Math.min(width / logical[0], height / logical[1]);
    const fitted = [logical[0] * fit, logical[1] * fit];
    const axis = (extent, span) => {
      const start = Math.ceil((extent - span) * 0.5 - 0.5) || 0;
      const end = Math.ceil((extent + span) * 0.5 - 0.5);
      return [start, end - start];
    };
    const [originX, widthPx] = axis(width, fitted[0]);
    const [originY, heightPx] = axis(height, fitted[1]);
    return { origin: [originX, originY], size: [widthPx, heightPx], ppu: fit };
  };
  const transformParts = (transform) => ({
    sx: transform[0], sy: transform[5], tx: transform[8], ty: transform[9],
  });
  const pixelRect = (transform, [width, height]) => {
    const { sx, sy, tx, ty } = transformParts(transform);
    return [
      (tx - sx / 2 + 1) * width / 2,
      (1 - ty - sy / 2) * height / 2,
      (tx + sx / 2 + 1) * width / 2,
      (1 - ty + sy / 2) * height / 2,
    ];
  };
  const expectedIndicatorRects = (referenceOrigin, ppu) => {
    const contentWidth = indicators.items.reduce((sum, item) => sum + item.size[0], 0) +
      indicators.gap * (indicators.items.length - 1);
    const contentHeight = Math.max(...indicators.items.map((item) => item.size[1]));
    const backdropWidth = 2 * indicators.padding + contentWidth;
    const backdropHeight = 2 * indicators.padding + contentHeight;
    const left = referenceOrigin[0] + indicators.margin * ppu;
    const top = referenceOrigin[1] + indicators.margin * ppu;
    const rects = [[left, top, left + backdropWidth * ppu, top + backdropHeight * ppu]];
    let cursor = left + indicators.padding * ppu;
    for (const item of indicators.items) {
      const width = item.size[0] * ppu;
      const height = item.size[1] * ppu;
      const itemTop = top + (indicators.padding + (contentHeight - item.size[1]) * 0.5) * ppu;
      rects.push([cursor, itemTop, cursor + width, itemTop + height]);
      cursor += width + indicators.gap * ppu;
    }
    return rects;
  };
  const expectedBannerRects = (centerY, clip, ppu) => {
    const centerX = clip.origin[0] + clip.size[0] * 0.5;
    const centerYPx = clip.origin[1] + clip.size[1] * 0.5 - centerY * ppu;
    const part = (center, size) => {
      const x = centerX + center[0] * ppu;
      const y = centerYPx - center[1] * ppu;
      return [
        x - size[0] * ppu * 0.5, y - size[1] * ppu * 0.5,
        x + size[0] * ppu * 0.5, y + size[1] * ppu * 0.5,
      ];
    };
    return [
      { rect: part([0, 0], [banner.width, banner.height]), tint: banner.backdropColor },
      ...banner.stripes.map((stripe) => ({
        rect: part(stripe.center, stripe.size), tint: stripe.color,
      })),
    ];
  };
  const nearRect = (actual, expected, label, tolerance = 0.08) => {
    for (let edge = 0; edge < 4; edge++) {
      near(actual[edge], expected[edge], `${label}.${edge}`, tolerance);
    }
  };

  const model = {
    paused: false,
    active: false,
    transitionTime: 0,
    completionAnnounced: false,
    completions: 0,
    phases: [0, 0, 0],
    pathTime: 0,
    framePosition: 0,
    discard: false,
  };
  const progress = () => Math.min(1, Math.max(0, model.transitionTime / duration));
  const grayscalePercent = () => Math.round(
    grayscaleControls.grayscaleMin +
    progress() * (grayscaleControls.grayscaleMax - grayscaleControls.grayscaleMin),
  );
  const modelState = () => {
    if (model.paused) return "Paused";
    if (!model.active) return "Ready";
    return model.transitionTime + 1e-9 >= duration ? "Complete" : "Running";
  };
  const expectedState = () => `Grayscale ${grayscalePercent()}% \u00b7 ${modelState()}`;
  const bannerCenterY = () => {
    const rest = -logical[1] * 0.5 + banner.bottomMargin + banner.height * 0.5;
    const start = -logical[1] * 0.5 - banner.height * 0.5;
    if (model.transitionTime < banner.entrySeconds) {
      const entered = Math.min(1, Math.max(0, model.transitionTime / banner.entrySeconds));
      return start + (rest - start) * entered;
    }
    const phase = 2 * Math.PI * (model.transitionTime - banner.entrySeconds) /
      banner.oscillationPeriodSeconds;
    return rest + banner.oscillationAmplitude * Math.sin(phase);
  };
  const frameIndex = () => Math.min(Math.floor(model.framePosition), 5);
  const actorCenter = () => {
    const soleUnits = atlas.drawSize * atlas.soleRow / atlas.cell[1];
    const offset = actor.amplitude * Math.sin(2 * Math.PI * model.pathTime / actor.period);
    const centerFromTop = actor.feetY - soleUnits + atlas.drawSize * 0.5;
    return [
      actor.startX + offset - logical[0] * 0.5,
      logical[1] * 0.5 - centerFromTop,
    ];
  };
  const positiveMod = (value, period) => value - Math.floor(value / period) * period;
  function simulate(delta) {
    for (let index = 0; index < 3; index++) {
      model.phases[index] = positiveMod(
        model.phases[index] + layerSpeeds[index] * delta, tile.width,
      );
    }
    model.pathTime += delta;
    model.framePosition = positiveMod(model.framePosition + delta * atlas.fps, 6);
    if (model.active) {
      model.transitionTime += delta;
      if (!model.completionAnnounced && model.transitionTime + 1e-9 >= duration) {
        model.completions += 1;
        model.completionAnnounced = true;
      }
    }
  }
  function modelAdvance(elapsed) {
    if (model.paused) return;
    const valid = Number.isFinite(elapsed) && elapsed > 0;
    if (model.discard) {
      model.discard = false;
      return;
    }
    if (!valid) return;
    simulate(Math.min(elapsed, 0.1));
  }
  const snapshot = () => ({
    draws: gpu.drawTransforms.length,
    bindings: gpu.drawBindings.length,
    scissors: gpu.scissors.length,
    drawCalls: gpu.draws.length,
    groupWrites: gpu.spriteGroupWrites.length,
    buffers: gpu.buffers.length,
  });
  const captured = (from) => ({
    transforms: gpu.drawTransforms.slice(from.draws),
    bindings: gpu.drawBindings.slice(from.bindings),
    scissors: gpu.scissors.slice(from.scissors),
    drawCalls: gpu.draws.slice(from.drawCalls),
    groupWrites: gpu.spriteGroupWrites.slice(from.groupWrites),
    buffers: gpu.buffers.length - from.buffers,
  });

  const checkFrame = (data, size, label) => {
    const [width, height] = size;
    const clip = expectedClip(size);
    const ppu = clip.ppu;
    const { transforms, bindings, scissors, drawCalls } = data;
    assert.equal(transforms.length, 17, `${label}: seventeen sprite draws`);
    assert.equal(bindings.length, 17, `${label}: one binding per draw`);
    assert.deepEqual(drawCalls, Array(17).fill(["triangle-list", 6]), `${label}: draw order`);
    const sceneScissor = [clip.origin[0], clip.origin[1], clip.size[0], clip.size[1]];
    assert.ok(scissors.length >= 1, `${label}: scene scissor`);
    for (const scissor of scissors) {
      assert.deepEqual(scissor, sceneScissor, `${label}: scene clip`);
    }
    const world = bindings.slice(0, 14);
    const bannerDraws = bindings.slice(14);
    assert.equal(new Set(world.map((binding) => binding.spriteGroup)).size, 1,
      `${label}: world and HUD share one group binding`);
    assert.equal(new Set(bannerDraws.map((binding) => binding.spriteGroup)).size, 1,
      `${label}: banner group binding`);
    assert.equal(world[0].spriteGroup, bannerDraws[0].spriteGroup,
      `${label}: one group bind group with dynamic offsets`);
    const worldOffset = world[0].spriteGroupOffset;
    const bannerOffset = bannerDraws[0].spriteGroupOffset;
    assert.equal(worldOffset, 0, `${label}: first uniform range`);
    assert.notEqual(bannerOffset, worldOffset, `${label}: banner range is independent`);
    assert.ok(world.every((binding) => binding.spriteGroupOffset === worldOffset),
      `${label}: world draws share the world range`);
    assert.ok(bannerDraws.every((binding) => binding.spriteGroupOffset === bannerOffset),
      `${label}: banner draws share the banner range`);
    const groupBuffer = world[0].spriteGroupBuffer;
    assert.equal(groupBuffer.label, "Sprite group parameters");
    const worldUniform = groupBuffer.ranges.get(worldOffset);
    const bannerUniform = groupBuffer.ranges.get(bannerOffset);
    near(worldUniform[0], Math.fround(progress()), `${label}: world grayscale uniform`, 1e-6);
    assert.equal(bannerUniform[0], 0, `${label}: banner stays at zero grayscale`);

    const viewIds = new Map();
    const views = bindings.map((binding) => {
      assert.equal(binding.pipeline.entry, "blend", `${label}: blend pipeline`);
      assert.ok(binding.pipeline.depthStencil == null, `${label}: no depth`);
      const material = binding.material;
      assert.equal(material.entries.length, 2, `${label}: image and sampler`);
      const view = material.entries[0].resource;
      if (!viewIds.has(view)) viewIds.set(view, viewIds.size);
      return viewIds.get(view);
    });
    assert.equal(viewIds.size, 5, `${label}: five images used`);
    assert.equal(new Set(views.slice(0, 3)).size, 1, `${label}: three far copies`);
    assert.equal(new Set(views.slice(3, 6)).size, 1, `${label}: three middle copies`);
    assert.equal(new Set(views.slice(7, 10)).size, 1, `${label}: three near copies`);
    assert.equal(new Set(views.slice(10, 17)).size, 1, `${label}: HUD and banner share the texel`);
    assert.notEqual(views[0], views[3]);
    assert.notEqual(views[3], views[6]);
    assert.notEqual(views[6], views[7]);
    assert.notEqual(views[7], views[10]);
    for (let index = 0; index < 17; index++) {
      const sampler = bindings[index].material.entries[1].resource;
      assert.equal(sampler.magFilter, index === 6 ? "linear" : "nearest",
        `${label}: filter at draw ${index}`);
      assert.equal(sampler.addressModeU, "clamp-to-edge", `${label}: clamp U`);
      assert.equal(sampler.addressModeV, "clamp-to-edge", `${label}: clamp V`);
    }
    const region = bindings[6].sprite.slice(4, 8);
    const [column, row] = scrollingLayers.cells[frameIndex()];
    near(region[0], column / atlas.columns, `${label}: actor region x`);
    near(region[1], row / atlas.rows, `${label}: actor region y`);
    near(region[2], 1 / atlas.columns, `${label}: actor region width`);
    near(region[3], 1 / atlas.rows, `${label}: actor region height`);
    const referenceX = width / 2 - logical[0] * ppu / 2;
    const referenceRight = width / 2 + logical[0] * ppu / 2;
    const tileTop = height / 2 - tile.height * ppu / 2;
    const tileBottom = height / 2 + tile.height * ppu / 2;
    for (const [start, layerIndex] of [[0, 0], [3, 1], [7, 2]]) {
      const rects = transforms.slice(start, start + 3)
        .map((transform) => pixelRect(transform, size));
      for (let index = 0; index < 3; index++) {
        const expectedLeft = width / 2 +
          ((index - 1) * tile.width - model.phases[layerIndex]) * ppu;
        const expectedRight = width / 2 +
          (index * tile.width - model.phases[layerIndex]) * ppu;
        near(rects[index][0], expectedLeft, `${label}: layer ${layerIndex} left ${index}`, 0.1);
        near(rects[index][2], expectedRight, `${label}: layer ${layerIndex} right ${index}`, 0.1);
        near(rects[index][1], tileTop, `${label}: layer ${layerIndex} top`, 0.1);
        near(rects[index][3], tileBottom, `${label}: layer ${layerIndex} bottom`, 0.1);
        if (index > 0) {
          near(rects[index - 1][2], rects[index][0],
            `${label}: layer ${layerIndex} seam ${index}`, 0.05);
        }
      }
      assert.ok(rects[0][0] <= referenceX + 0.1, `${label}: layer covers left`);
      assert.ok(rects[2][2] >= referenceRight - 0.1, `${label}: layer covers right`);
    }
    const center = actorCenter();
    const actorRect = pixelRect(transforms[6], size);
    const actorWidth = atlas.drawSize * ppu;
    near(f32Midpoint(actorRect[0], actorRect[2]), width / 2 + center[0] * ppu,
      `${label}: actor center x`, 0.1);
    near(f32Midpoint(actorRect[1], actorRect[3]), height / 2 - center[1] * ppu,
      `${label}: actor center y`, 0.1);
    near(actorRect[2] - actorRect[0], actorWidth, `${label}: actor width`, 0.1);
    near(actorRect[3] - actorRect[1], actorWidth, `${label}: actor height`, 0.1);

    const hud = bindings.slice(10, 14);
    const hudRects = transforms.slice(10, 14).map((transform) => pixelRect(transform, size));
    const expectedHud = expectedIndicatorRects([clip.origin[0], clip.origin[1]], ppu);
    for (let index = 0; index < 4; index++) {
      const tint = index === 0 ? indicators.backdropColor : indicators.items[index - 1].color;
      nearRect(hudRects[index], expectedHud[index], `${label}: HUD ${index}`);
      for (let channel = 0; channel < 3; channel++) {
        near(hud[index].sprite[channel], tint[channel], `${label}: HUD tint ${index}.${channel}`, 1e-6);
      }
    }
    const bannerRects = transforms.slice(14, 17).map((transform) => pixelRect(transform, size));
    const expectedBanner = expectedBannerRects(bannerCenterY(), clip, ppu);
    for (let index = 0; index < 3; index++) {
      nearRect(bannerRects[index], expectedBanner[index].rect, `${label}: banner ${index}`);
      for (let channel = 0; channel < 3; channel++) {
        near(bannerDraws[index].sprite[channel], expectedBanner[index].tint[channel],
          `${label}: banner tint ${index}.${channel}`, 1e-6);
      }
    }
    const frameBottom = clip.origin[1] + clip.size[1];
    if (bannerCenterY() <= -logical[1] * 0.5 - banner.height * 0.5 + 1e-9) {
      assert.ok(bannerRects[0][1] >= frameBottom - 0.2, `${label}: banner starts below frame`);
    }
    return {
      worldOffset, bannerOffset, groupBuffer, bannerRects,
      views, transforms, bindings,
    };
  };
  const f32Midpoint = (a, b) => (a + b) * 0.5;

  const initial = {
    transforms: gpu.drawTransforms.slice(initialStart),
    bindings: gpu.drawBindings.slice(initialStart),
    scissors: gpu.scissors.slice(-1),
    drawCalls: gpu.draws.slice(-17),
  };
  assert.equal(initial.transforms.length, 17);
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(announcement(), "");
  assert.equal(control("play").textContent, "Play transition");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(control("reset").textContent, "Reset");
  assert.equal(control("grayscale").min, "0");
  assert.equal(control("grayscale").max, "100");
  assert.equal(control("grayscale").step, "1");
  assert.equal(control("grayscale").value, "0");
  assert.equal(control("grayscale-value").textContent, "0%");
  for (const id of ids) assert.equal(control(id).disabled, false);
  const initialFrame = checkFrame(initial, drawable(), "initial");
  assert.equal(gpu.textureUploads.length - textureCount, 5);
  assert.deepEqual(
    gpu.textureUploads.slice(-5).map((bytes) => bytes.length).sort((a, b) => a - b),
    [4, 96 * 64 * 4, 240 * 270 * 4, 240 * 270 * 4, 240 * 270 * 4],
  );
  const pipelineCount = gpu.pipelineFormats.length;
  const bufferCount = gpu.buffers.length;
  const shaderCount = gpu.shaderModules.length;
  const samplerCount = gpu.samplers.length;
  const bannerWrites = () => gpu.spriteGroupWrites.filter(({ buffer, offset }) =>
    buffer === initialFrame.groupBuffer && offset === initialFrame.bannerOffset).length;
  assert.equal(bannerWrites(), 1, "banner uniform written once");

  let time = 100;
  let hostPrevious = 100;
  function render(deltaMs = 50, message = "") {
    const next = time + deltaMs;
    const [width, height] = drawable();
    const hasArea = width > 0 && height > 0;
    const animate = hasArea && !model.paused;
    const seconds = animate && hostPrevious !== null ? (next - hostPrevious) / 1000 : 0;
    if (!hasArea) model.discard = true;
    else modelAdvance(seconds);
    time = next;
    const from = snapshot();
    frame(time, message);
    hostPrevious = animate ? time : null;
    return captured(from);
  }
  function resetModel() {
    model.paused = false;
    model.active = false;
    model.transitionTime = 0;
    model.completionAnnounced = false;
    model.completions = 0;
    model.phases = [0, 0, 0];
    model.pathTime = 0;
    model.framePosition = 0;
    model.discard = false;
    hostPrevious = null;
  }

  const readyMotion = render(100);
  checkFrame(readyMotion, drawable(), "motion before play");
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(frames.size, 1);

  click("play");
  model.active = true;
  model.transitionTime = 0;
  model.completionAnnounced = false;
  assert.equal(state(), "Grayscale 0% \u00b7 Running");
  assert.equal(announcement(), "");
  for (let step = 0; step < 5; step++) checkFrame(render(50), drawable(), `transition ${step}`);
  assert.equal(state(), "Grayscale 25% \u00b7 Running");
  for (let step = 0; step < 5; step++) checkFrame(render(50), drawable(), `transition 25+ ${step}`);
  assert.equal(state(), "Grayscale 50% \u00b7 Running");
  assert.equal(announcement(), "");
  for (let step = 0; step < 10; step++) checkFrame(render(50), drawable(), `transition 50+ ${step}`);
  assert.equal(state(), "Grayscale 100% \u00b7 Complete");
  assert.equal(announcement(), "Transition complete.");
  assert.equal(model.completions, 1);
  const completePose = bannerCenterY();
  const writesAtComplete = gpu.spriteGroupWrites.length;
  for (let step = 0; step < 4; step++) {
    checkFrame(render(50), drawable(), `post complete ${step}`);
  }
  assert.ok(Math.abs(bannerCenterY() - completePose) > 0.1, "banner keeps oscillating");
  assert.equal(gpu.spriteGroupWrites.length, writesAtComplete, "stable grayscale writes no uniform");
  assert.equal(bannerWrites(), 1);
  assert.equal(announcement(), "Transition complete.");
  assert.equal(model.completions, 1);
  assert.equal(gpu.textureUploads.length - textureCount, 5);
  assert.equal(gpu.pipelineFormats.length, pipelineCount);
  assert.equal(gpu.buffers.length, bufferCount);
  assert.equal(gpu.shaderModules.length, shaderCount);
  assert.equal(gpu.samplers.length, samplerCount);

  click("pause");
  model.paused = true;
  assert.equal(state(), "Grayscale 100% \u00b7 Paused");
  assert.equal(control("pause").textContent, "Resume");
  render(50);
  assert.equal(frames.size, 0);
  assert.equal(state(), "Grayscale 100% \u00b7 Paused");

  changeSlider(50);
  model.paused = true;
  model.active = true;
  model.transitionTime = 0.5;
  model.completionAnnounced = false;
  assert.equal(state(), "Grayscale 50% \u00b7 Paused");
  assert.equal(control("grayscale-value").textContent, "50%");
  assert.equal(announcement(), "");
  const heldPhases = [...model.phases];
  const pausedEdit = render(50);
  checkFrame(pausedEdit, drawable(), "edited pause");
  assert.equal(frames.size, 0);
  assert.deepEqual(model.phases, heldPhases);
  assert.equal(state(), "Grayscale 50% \u00b7 Paused");

  for (const [width, height, ratio, label] of [
    [800, 300, 1, "wide"],
    [300, 600, 1, "tall"],
    [481, 271, 1, "odd"],
    [480, 270, 1.5, "density"],
  ]) {
    Object.assign(rect, { width, height });
    window.devicePixelRatio = ratio;
    window.dispatchEvent(new Event("resize"));
    const resized = render(50);
    assert.equal(resized.buffers, 0);
    checkFrame(resized, drawable(), `resize ${label}`);
    assert.equal(state(), "Grayscale 50% \u00b7 Paused");
    assert.equal(control("grayscale").value, "50");
  }
  Object.assign(rect, { width: 480, height: 270 });
  window.devicePixelRatio = 1;
  window.dispatchEvent(new Event("resize"));
  checkFrame(render(50), drawable(), "restored size");
  assert.equal(gpu.textureUploads.length - textureCount, 5);
  assert.equal(gpu.pipelineFormats.length, pipelineCount);
  assert.equal(gpu.buffers.length, bufferCount);

  Object.assign(rect, { width: 0, height: 270 });
  window.dispatchEvent(new Event("resize"));
  const zero = render(50, "Rendering paused at zero size.");
  assert.equal(zero.transforms.length, 0);
  assert.equal(frames.size, 0);
  assert.equal(state(), "Grayscale 50% \u00b7 Paused");
  changeSlider(75);
  model.transitionTime = 0.75;
  model.completionAnnounced = false;
  assert.equal(state(), "Grayscale 75% \u00b7 Paused");
  const zeroEdit = render(50, "Rendering paused at zero size.");
  assert.equal(zeroEdit.transforms.length, 0);
  assert.equal(control("grayscale-value").textContent, "75%");
  assert.equal(frames.size, 0);
  Object.assign(rect, { width: 480, height: 270 });
  window.dispatchEvent(new Event("resize"));
  checkFrame(render(50), drawable(), "zero recovery");
  assert.equal(control("grayscale").value, "75");
  assert.equal(frames.size, 0);

  click("pause");
  model.paused = false;
  model.discard = true;
  assert.equal(state(), "Grayscale 75% \u00b7 Running");
  checkFrame(render(50), drawable(), "resume discard");
  assert.equal(state(), "Grayscale 75% \u00b7 Running");
  checkFrame(render(50), drawable(), "resume motion");
  assert.equal(state(), "Grayscale 80% \u00b7 Running");

  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  model.discard = true;
  hostPrevious = null;
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 1);
  model.discard = true;
  hostPrevious = null;
  const hiddenState = state();
  checkFrame(render(50), drawable(), "visible discard");
  assert.equal(state(), hiddenState);
  checkFrame(render(50), drawable(), "visible motion");
  assert.notEqual(state(), hiddenState);
  assert.equal(control("pause").textContent, "Pause");

  for (let step = 0; step < 6; step++) checkFrame(render(50), drawable(), `finish ${step}`);
  assert.equal(state(), "Grayscale 100% \u00b7 Complete");
  assert.equal(announcement(), "Transition complete.");
  assert.equal(model.completions, 2);

  const resetStart = snapshot();
  click("reset");
  resetModel();
  model.discard = true;
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(control("grayscale").value, "0");
  assert.equal(control("grayscale-value").textContent, "0%");
  assert.equal(control("pause").textContent, "Pause");
  assert.equal(announcement(), "");
  checkFrame(render(50), drawable(), "reset frame");
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(control("grayscale").value, "0");
  assert.equal(announcement(), "");
  assert.ok(gpu.drawTransforms.length > resetStart.draws);

  assert.equal(key("g").defaultPrevented, true);
  model.active = true;
  model.transitionTime = 0;
  model.completionAnnounced = false;
  assert.equal(state(), "Grayscale 0% \u00b7 Running");
  assert.equal(key(" ").defaultPrevented, true);
  model.paused = true;
  assert.equal(state(), "Grayscale 0% \u00b7 Paused");
  render(50);
  assert.equal(frames.size, 0);
  assert.equal(key("ArrowRight").defaultPrevented, true);
  model.paused = true;
  model.active = true;
  model.transitionTime = 0.01;
  assert.equal(state(), "Grayscale 1% \u00b7 Paused");
  assert.equal(control("grayscale").value, "1");
  assert.equal(key("ArrowLeft").defaultPrevented, true);
  model.transitionTime = 0;
  assert.equal(state(), "Grayscale 0% \u00b7 Paused");
  assert.equal(key("End").defaultPrevented, true);
  model.transitionTime = 1;
  model.completionAnnounced = true;
  assert.equal(state(), "Grayscale 100% \u00b7 Paused");
  assert.equal(announcement(), "");
  assert.equal(key("Home").defaultPrevented, true);
  model.transitionTime = 0;
  model.completionAnnounced = false;
  assert.equal(state(), "Grayscale 0% \u00b7 Paused");
  assert.equal(key(" ").defaultPrevented, true);
  model.paused = false;
  model.discard = true;
  assert.equal(state(), "Grayscale 0% \u00b7 Running");
  checkFrame(render(50), drawable(), "keyboard resume discard");
  assert.equal(state(), "Grayscale 0% \u00b7 Running");
  checkFrame(render(50), drawable(), "keyboard motion");
  assert.equal(state(), "Grayscale 5% \u00b7 Running");
  const ignored = key("g", { ctrlKey: true });
  assert.equal(ignored.defaultPrevented, false);
  assert.equal(state(), "Grayscale 5% \u00b7 Running");

  assert.equal(key("r").defaultPrevented, true);
  resetModel();
  model.discard = true;
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(announcement(), "");
  checkFrame(render(50), drawable(), "keyboard reset");
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(frames.size, 1);

  const uploadsBeforeRemount = gpu.textureUploads.length;
  const requestsBeforeRemount = textureRequests.length;
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
  await open(2);
  for (let turn = 0; turn < 20; turn++) {
    await new Promise(setImmediate);
    if (!control("play").disabled) break;
  }
  resetModel();
  model.discard = false;
  hostPrevious = null;
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  const remountFrame = render(50);
  checkFrame(remountFrame, drawable(), "remount");
  assert.equal(gpu.textureUploads.length, uploadsBeforeRemount + 5);
  if (mode === "typescript") {
    const remountRequests = textureRequests.slice(requestsBeforeRemount);
    assert.equal(remountRequests.length, 5, "one request per PNG on remount");
    assert.deepEqual(new Set(remountRequests.map(({ name }) => name)), new Set([
      "scrolling-layers-far.png", "scrolling-layers-middle.png",
      "scrolling-layers-near.png", "scrolling-layers-indicator.png",
      "atlas-playback-degu.png",
    ]));
  }
  assert.equal(state(), "Grayscale 0% \u00b7 Ready");
  assert.equal(control("grayscale").value, "0");
  assert.equal(announcement(), "");
  assert.equal(frames.size, 1);

  if (mode === "typescript") {
    const serve = (asset) => new Response(asset.source);
    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("scrolling-layers-middle")
      ? new Response(null, { status: 404 }) : serve(asset));
    const failedDraws = gpu.draws.length;
    const failedUploads = gpu.textureUploads.length;
    await open(3);
    await settle();
    assert.match(status.textContent, /grayscale-transition images/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("scrolling-layers-far")
      ? new Response(Uint8Array.of(0), { status: 200 }) : serve(asset));
    await open(4);
    await settle();
    assert.match(status.textContent, /register the grayscale-transition images/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    const delayedResolvers = [];
    const delayedAssets = [];
    interceptTexture((asset) => {
      delayedAssets.push(asset);
      return new Promise((resolve) => delayedResolvers.push(resolve));
    });
    const requestsBefore = textureRequests.length;
    const drawsBefore = gpu.draws.length;
    const uploadsBefore = gpu.textureUploads.length;
    await open(5);
    for (let turn = 0; turn < 5 && textureRequests.length < requestsBefore + 5; turn++) {
      await new Promise(setImmediate);
    }
    assert.equal(textureRequests.length - requestsBefore, 5);
    const pendingRequests = textureRequests.slice(requestsBefore);
    assert.deepEqual(new Set(pendingRequests.map(({ name }) => name)), new Set([
      "scrolling-layers-far.png", "scrolling-layers-middle.png",
      "scrolling-layers-near.png", "scrolling-layers-indicator.png",
      "atlas-playback-degu.png",
    ]));
    assert.ok(pendingRequests.every(({ signal }) => !signal.aborted));
    window.dispatchEvent(new Event("pagehide"));
    assert.ok(pendingRequests.every(({ signal }) => signal.aborted));
    assert.equal(delayedResolvers.length, 5);
    for (const [index, resolve] of delayedResolvers.entries()) {
      resolve(new Response(delayedAssets[index].source));
    }
    await settle(6);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, drawsBefore);
    assert.equal(gpu.textureUploads.length, uploadsBefore);
    interceptTexture();
  }
}

async function verifyConcurrentTouches(gpu, {
  after, canvas, before, frame, frames, open, rect, captured,
  initialStart, colliderUploadCount,
}) {
  const data = concurrentTouches;
  const prefix = "concurrent-touches";
  const control = (id) => after.querySelector(`#${prefix}-${id}`);
  const state = () => control("state").textContent;
  const announcement = () => control("announcement").textContent;
  const emit = (target, type, props) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  let clock = 100;
  const tick = (message = "") => {
    clock += 100;
    frame(clock, message);
  };
  const pointer = (type, id, x, y, extra = {}) => emit(canvas, type, {
    isPrimary: id === 11, pointerType: "touch", pointerId: id, button: 0,
    buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
    clientX: rect.left + x, clientY: rect.top + y, ...extra,
  });
  const mouse = (type, x, y, extra = {}) => emit(canvas, type, {
    isPrimary: true, pointerType: "mouse", pointerId: 7,
    button: type === "pointermove" ? -1 : 0,
    buttons: type === "pointerup" ? 0 : 1,
    clientX: rect.left + x, clientY: rect.top + y, ...extra,
  });
  const key = (type, code, repeat = false) => emit(canvas, type, {
    code, key: code === "Space" ? " " : code === "KeyM" ? "m" : code, repeat,
  });
  const near = (actual, expected, label, tolerance = 1e-5) => {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
  };
  const nearArray = (actual, expected, label, tolerance = 1e-5) => {
    assert.equal(actual.length, expected.length, `${label}: length`);
    actual.forEach((value, index) => near(value, expected[index], `${label}.${index}`, tolerance));
  };
  const formatState = ({ visible, joystick, button, dx, dy, action }) =>
    `Gamepad ${visible ? "shown" : "hidden"} \u00b7 ` +
    `Joystick ${joystick ? "held" : "idle"} \u00b7 Button ${button ? "held" : "idle"} \u00b7 ` +
    `Direction ${dx.toFixed(2)}, ${dy.toFixed(2)} \u00b7 Action ${action ? "on" : "off"}`;
  const drawable = () => [
    Math.round(rect.width * window.devicePixelRatio),
    Math.round(rect.height * window.devicePixelRatio),
  ];
  const projection = () => {
    const [width, height] = drawable();
    const logical = data.logicalSize;
    const ppu = Math.min(width / logical[0], height / logical[1]);
    return { width, height, ppu, sx: 2 * ppu / width, sy: 2 * ppu / height };
  };
  const markerWorld = (dx, dy) => [
    data.marker.neutral[0] - data.logicalSize[0] / 2 + dx * data.marker.maxOffset,
    data.logicalSize[1] / 2 - data.marker.neutral[1] + dy * data.marker.maxOffset,
  ];
  const markerTransform = (dx, dy) => {
    const p = projection();
    const [x, y] = markerWorld(dx, dy);
    return [p.sx, 0, 0, 0, 0, p.sy, 0, 0, p.sx * x, p.sy * y, 0, 1];
  };
  const zeroTransform = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
  const gamepadTransform = () => {
    const p = projection();
    return [
      p.sx, 0, 0, 0, 0, p.sy, 0, 0,
      -data.logicalSize[0] / 2 * p.sx, -data.logicalSize[1] / 2 * p.sy, 0, 1,
    ];
  };
  const checkFrame = ({ draws, transforms }, expected) => {
    const { visible, direction, action, label } = expected;
    const expectedDraws = [
      ["triangle-list", 6], ["triangle-list", 96], ["triangle-list", 192],
      ...(visible ? [
        ["triangle-list", 192], ["triangle-list", 192], ["triangle-list", 192],
      ] : []),
    ];
    assert.deepEqual(draws, expectedDraws, `${label}: draw order`);
    assert.equal(transforms.length, expectedDraws.length, `${label}: transforms`);
    const p = projection();
    nearArray(transforms[0], [p.sx, 0, 0, 0, 0, p.sy, 0, 0, 0, 0, 0, 1], `${label}: board`);
    nearArray(transforms[1], markerTransform(...direction), `${label}: marker`);
    if (action) {
      nearArray(transforms[2], markerTransform(...direction), `${label}: ring follows marker`);
    } else {
      nearArray(transforms[2], zeroTransform, `${label}: ring hidden`);
    }
    if (visible) {
      for (let index = 3; index < 6; index++) {
        nearArray(transforms[index], gamepadTransform(), `${label}: gamepad ${index}`);
      }
    }
  };
  const render = (message = "") => {
    const fromDraw = gpu.draws.length;
    const fromTransform = gpu.drawTransforms.length;
    const fromUpload = gpu.colliderVertexUploads.length;
    tick(message);
    return {
      draws: gpu.draws.slice(fromDraw),
      transforms: gpu.drawTransforms.slice(fromTransform),
      uploads: gpu.colliderVertexUploads.slice(fromUpload),
    };
  };
  const vertices = (upload) => {
    const result = [];
    for (let index = 0; index < upload.length; index += 6) {
      result.push({
        position: upload.slice(index, index + 2),
        color: upload.slice(index + 2, index + 6),
      });
    }
    return result;
  };
  const nearColor = (actual, expected, label) => {
    nearArray(actual, expected.map(Math.fround), label);
  };
  const palette = data.gamepad.palette;

  assert.match(canvas.attributes.get("aria-label"), /480 by 270.*gamepad/i);
  assert.equal(canvas.attributes.get("tabindex"), "0");
  assert.equal(control("visible").checked, true);
  assert.equal(canvas.attributes.has("data-gamepad-visible"), true);
  assert.equal(control("focus").textContent, "Focus canvas");
  assert.equal(control("visible").disabled, false);
  assert.equal(control("focus").disabled, false);
  const initialTarget = formatState({
    visible: true, joystick: false, button: false, dx: 0, dy: 0, action: false,
  });
  assert.equal(state(), initialTarget);
  assert.equal(announcement(), "");
  const initialTransforms = gpu.drawTransforms.slice(initialStart);
  checkFrame({
    draws: gpu.draws.slice(-6),
    transforms: initialTransforms,
  }, { visible: true, direction: [0, 0], action: false, label: "initial" });
  assert.equal(initialTransforms.length, 6);
  const initialUploads = gpu.colliderVertexUploads.slice(colliderUploadCount);
  assert.equal(initialUploads.length, 1, "one prepared gamepad geometry upload");
  let uploaded = vertices(initialUploads[0]);
  assert.equal(uploaded.length, 195);
  nearArray(uploaded[0].position, [72, 68], "idle base");
  nearColor(uploaded[0].color, palette.base, "idle base color");
  nearArray(uploaded[65].position, [72, 68], "idle knob");
  nearColor(uploaded[65].color, palette.knob, "idle knob color");
  nearArray(uploaded[130].position, [408, 68], "idle button");
  nearColor(uploaded[130].color, palette.button, "idle button color");

  // A mouse acts as one contact on desktop and never clears held keyboard keys.
  mouse("pointerdown", 72, 202);
  mouse("pointermove", 112, 202);
  checkFrame(render(), { visible: true, direction: [1, 0], action: false, label: "mouse joystick" });
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: false, dx: 1, dy: 0, action: false,
  }));
  assert.deepEqual(captured(), [7]);
  mouse("pointerup", 112, 202);
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "mouse released" });
  assert.deepEqual(captured(), []);
  mouse("pointerdown", 408, 202);
  checkFrame(render(), { visible: true, direction: [0, 0], action: true, label: "mouse button" });
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: true, dx: 0, dy: 0, action: true,
  }));
  mouse("pointerup", 408, 202);
  render();
  key("keydown", "Space");
  mouse("pointerdown", 72, 202);
  mouse("pointermove", 112, 202);
  checkFrame(render(), { visible: true, direction: [1, 0], action: true, label: "mouse with Space" });
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: false, dx: 1, dy: 0, action: true,
  }));
  mouse("pointerleave", 112, 202);
  checkFrame(render(), { visible: true, direction: [0, 0], action: true, label: "mouse leave keeps Space" });
  key("keyup", "Space");
  render();
  assert.equal(state(), initialTarget);

  // Rest contact in the dead zone, then cardinal and diagonal directions.
  pointer("pointerdown", 11, 72, 202);
  render();
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: false, dx: 0, dy: 0, action: false,
  }));
  for (const [x, y, dx, dy, label] of [
    [112, 202, 1, 0, "right"],
    [32, 202, -1, 0, "left"],
    [72, 162, 0, 1, "up"],
    [72, 242, 0, -1, "down"],
    [96, 170, 0.6, 0.8, "diagonal"],
  ]) {
    pointer("pointermove", 11, x, y);
    const rendered = render();
    checkFrame(rendered, { visible: true, direction: [dx, dy], action: false, label });
    const roundedX = Math.round(dx * 100) / 100;
    const roundedY = Math.round(dy * 100) / 100;
    const expected = formatState({
      visible: true, joystick: true, button: false,
      dx: Math.abs(roundedX) < 0.005 ? 0 : roundedX,
      dy: Math.abs(roundedY) < 0.005 ? 0 : roundedY,
      action: false,
    });
    assert.equal(state(), expected, `${label}: state`);
    assert.equal(rendered.uploads.length, 1, `${label}: gamepad vertex update`);
    uploaded = vertices(rendered.uploads[0]);
    nearArray(uploaded[65].position, [
      72 + dx * (data.gamepad.joystickRadius - data.gamepad.knobRadius),
      68 + dy * (data.gamepad.joystickRadius - data.gamepad.knobRadius),
    ], `${label}: knob follows direction`);
    nearColor(uploaded[65].color, palette.knobActive, `${label}: knob active`);
  }
  pointer("pointermove", 11, 112, 202);
  render();
  assert.equal(captured().length, 1);

  // Second finger holds Action with the joystick still at the right edge.
  pointer("pointerdown", 12, 408, 202, { isPrimary: false });
  const simultaneous = render();
  checkFrame(simultaneous, { visible: true, direction: [1, 0], action: true, label: "both" });
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: true, dx: 1, dy: 0, action: true,
  }));
  uploaded = vertices(simultaneous.uploads[0]);
  nearArray(uploaded[130].position, [408, 68], "active button");
  nearColor(uploaded[130].color, palette.buttonActive, "active button color");
  assert.deepEqual(captured(), [11, 12]);

  // A third contact is captured by the host but ignored by the gamepad.
  pointer("pointerdown", 13, 72, 202, { isPrimary: false });
  render();
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: true, dx: 1, dy: 0, action: true,
  }));
  pointer("pointerup", 13, 72, 202, { isPrimary: false });
  render();
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: true, dx: 1, dy: 0, action: true,
  }));

  // Cancel each contact independently.
  pointer("pointercancel", 12, 408, 202, { isPrimary: false });
  checkFrame(render(), { visible: true, direction: [1, 0], action: false, label: "cancel action" });
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: false, dx: 1, dy: 0, action: false,
  }));
  pointer("pointerdown", 12, 408, 202, { isPrimary: false });
  render();
  pointer("pointercancel", 11, 112, 202);
  checkFrame(render(), { visible: true, direction: [0, 0], action: true, label: "cancel joystick" });
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: true, dx: 0, dy: 0, action: true,
  }));
  pointer("pointerup", 12, 408, 202, { isPrimary: false });
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "released" });
  assert.equal(state(), initialTarget);

  // Arrow keys prevail while held, normalize diagonals and cancel opposites per axis.
  canvas.focus();
  key("keydown", "ArrowRight");
  checkFrame(render(), { visible: true, direction: [1, 0], action: false, label: "key right" });
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: false, dx: 1, dy: 0, action: false,
  }));
  key("keydown", "ArrowUp");
  checkFrame(render(), {
    visible: true, direction: [Math.SQRT1_2, Math.SQRT1_2], action: false, label: "key diagonal",
  });
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: false, dx: 0.71, dy: 0.71, action: false,
  }));
  key("keydown", "ArrowLeft");
  checkFrame(render(), { visible: true, direction: [0, 1], action: false, label: "cancelled X" });
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: false, dx: 0, dy: 1, action: false,
  }));
  key("keyup", "ArrowLeft");
  key("keyup", "ArrowUp");
  checkFrame(render(), { visible: true, direction: [1, 0], action: false, label: "remaining right" });
  key("keyup", "ArrowRight");
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "keys released" });

  // Keyboard actions combine with a held touch and release back to the joystick.
  pointer("pointerdown", 14, 72, 202, { isPrimary: false });
  pointer("pointermove", 14, 112, 202, { isPrimary: false });
  render();
  key("keydown", "ArrowUp");
  checkFrame(render(), { visible: true, direction: [0, 1], action: false, label: "keys over joystick" });
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: false, dx: 0, dy: 1, action: false,
  }));
  key("keyup", "ArrowUp");
  checkFrame(render(), { visible: true, direction: [1, 0], action: false, label: "joystick resumes" });
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: false, dx: 1, dy: 0, action: false,
  }));
  pointer("pointerup", 14, 112, 202, { isPrimary: false });
  render();

  key("keydown", "Space");
  checkFrame(render(), { visible: true, direction: [0, 0], action: true, label: "space action" });
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: false, dx: 0, dy: 0, action: true,
  }));
  key("keyup", "Space");
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "space released" });

  // M during keyboard action hides only the gamepad and keeps keyboard actions live.
  key("keydown", "ArrowRight");
  key("keydown", "Space");
  render();
  assert.equal(state(), formatState({
    visible: true, joystick: false, button: false, dx: 1, dy: 0, action: true,
  }));
  key("keydown", "KeyM");
  key("keyup", "KeyM");
  const hiddenByM = render();
  checkFrame(hiddenByM, { visible: false, direction: [1, 0], action: true, label: "hidden by M" });
  assert.equal(state(), formatState({
    visible: false, joystick: false, button: false, dx: 1, dy: 0, action: true,
  }));
  assert.equal(control("visible").checked, false);
  assert.equal(canvas.attributes.has("data-gamepad-visible"), false);
  assert.equal(announcement(), "Virtual gamepad hidden.");
  assert.deepEqual(captured(), []);
  key("keyup", "Space");
  key("keyup", "ArrowRight");
  checkFrame(render(), { visible: false, direction: [0, 0], action: false, label: "keys after hide" });
  key("keydown", "KeyM");
  key("keyup", "KeyM");
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "shown by M" });
  assert.equal(state(), initialTarget);
  assert.equal(control("visible").checked, true);
  assert.equal(canvas.attributes.has("data-gamepad-visible"), true);
  assert.equal(announcement(), "Virtual gamepad shown.");

  // Hiding through the panel releases captured touches and requires fresh presses.
  pointer("pointerdown", 15, 72, 202);
  pointer("pointermove", 15, 112, 202);
  pointer("pointerdown", 16, 408, 202, { isPrimary: false });
  checkFrame(render(), { visible: true, direction: [1, 0], action: true, label: "panel hide setup" });
  assert.deepEqual(captured(), [15, 16]);
  control("visible").checked = false;
  control("visible").dispatchEvent(new Event("change"));
  checkFrame(render(), { visible: false, direction: [0, 0], action: false, label: "panel hidden" });
  assert.equal(state(), formatState({
    visible: false, joystick: false, button: false, dx: 0, dy: 0, action: false,
  }));
  assert.deepEqual(captured(), []);
  pointer("pointerdown", 17, 72, 202);
  pointer("pointermove", 17, 112, 202);
  pointer("pointerdown", 18, 408, 202, { isPrimary: false });
  checkFrame(render(), { visible: false, direction: [0, 0], action: false, label: "touches while hidden" });
  assert.equal(state(), formatState({
    visible: false, joystick: false, button: false, dx: 0, dy: 0, action: false,
  }));
  control("visible").checked = true;
  control("visible").dispatchEvent(new Event("change"));
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "panel shown" });
  assert.equal(announcement(), "Virtual gamepad shown.");
  pointer("pointermove", 17, 112, 202);
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "stale move" });
  pointer("pointerup", 17, 112, 202);
  pointer("pointerup", 18, 408, 202, { isPrimary: false });
  render();
  pointer("pointerdown", 19, 72, 202);
  pointer("pointermove", 19, 112, 202);
  pointer("pointerdown", 20, 408, 202, { isPrimary: false });
  checkFrame(render(), { visible: true, direction: [1, 0], action: true, label: "fresh touches" });
  assert.equal(state(), formatState({
    visible: true, joystick: true, button: true, dx: 1, dy: 0, action: true,
  }));
  pointer("pointerup", 19, 112, 202);
  pointer("pointerup", 20, 408, 202, { isPrimary: false });
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "clean idle" });

  // The focus control restores canvas focus for keyboard input.
  document.activeElement = null;
  control("focus").dispatchEvent(new Event("click"));
  assert.equal(document.activeElement, canvas);

  // Zero size suspends drawing and requires fresh touches after restore.
  pointer("pointerdown", 21, 72, 202);
  pointer("pointermove", 21, 112, 202);
  render();
  rect.width = 0;
  window.dispatchEvent(new Event("resize"));
  assert.equal(render("Rendering paused at zero size.").draws.length, 0);
  assert.equal(frames.size, 0);
  assert.deepEqual(captured(), []);
  rect.width = 480;
  window.dispatchEvent(new Event("resize"));
  checkFrame(render(), { visible: true, direction: [0, 0], action: false, label: "restored" });

  assert.equal(before.querySelector("#concurrent-touches-visible"), null);
  window.dispatchEvent(new Event("pagehide"));
  await open(2);
  frame(10_000);
  assert.equal(state(), initialTarget);
  assert.equal(control("visible").checked, true);
  assert.deepEqual(captured(), []);
}

async function verifyAtlasPlayback(gpu, {
  after, canvas, status, frame, frames, open, mode, rect,
  textureRequests, interceptTexture, textureCount,
}) {
  const control = (id) => after.querySelector(`#atlas-playback-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "change") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const settle = async (turns = 4) => {
    for (let turn = 0; turn < turns; turn++) await new Promise(setImmediate);
  };
  const state = () => control("state").textContent;
  const announcement = () => control("announcement").textContent;
  const ids = [
    "a-source", "a-fps", "a-mode", "a-pause", "a-restart",
    "b-source", "b-fps", "b-mode", "b-pause", "b-restart", "reset",
  ];
  const initial = "A · Degu atlas region (0, 0, 32, 32) · Frame 1/6 · 4 fps · Loop · Running · Completions 0\nB · Degu atlas region (0, 0, 32, 32) · Frame 1/6 · 8 fps · Loop · Running · Completions 0";
  const near = (actual, expected, label) => {
    assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} != ${expected}`);
  };
  const sprites = () => gpu.drawBindings.slice(-2);
  const transforms = () => gpu.drawTransforms.slice(-2);
  const checkRegion = (entry, column, row, label) => {
    const sprite = entry.sprite;
    near(sprite[4], column * 32 / 96, `${label} origin x`);
    near(sprite[5], row * 32 / 64, `${label} origin y`);
    near(sprite[6], 32 / 96, `${label} width`);
    near(sprite[7], 32 / 64, `${label} height`);
    near(sprite[8], (column * 32 + 0.5) / 96, `${label} min x`);
    near(sprite[9], (row * 32 + 0.5) / 64, `${label} min y`);
    near(sprite[10], (column * 32 + 31.5) / 96, `${label} max x`);
    near(sprite[11], (row * 32 + 31.5) / 64, `${label} max y`);
  };
  const checkFit = (expectedX, expectedY, label) => {
    const [a, b] = transforms();
    for (const [sprite, translation, index] of [[a, -0.2416666667, "A"], [b, 0.2416666667, "B"]]) {
      near(sprite[0], expectedX, `${label} ${index} scale x`);
      near(sprite[5], expectedY, `${label} ${index} scale y`);
      near(sprite[8], translation, `${label} ${index} translation`);
      near(sprite[9], 0, `${label} ${index} translation y`);
    }
  };

  assert.equal(state(), initial);
  assert.equal(announcement(), "");
  for (const id of ids) assert.equal(control(id).disabled, false);
  assert.equal(control("a-source").value, "degu-atlas");
  assert.equal(control("b-source").value, "degu-atlas");
  assert.equal(control("a-fps").value, "4");
  assert.equal(control("b-fps").value, "8");
  assert.equal(control("a-mode").value, "loop");
  assert.equal(control("b-mode").value, "loop");
  assert.equal(gpu.textureUploads.length - textureCount, 1);
  assert.equal(gpu.textureUploads.at(-1).length, 96 * 64 * 4);
  const initialBindings = sprites();
  assert.equal(initialBindings[0].vertex, initialBindings[1].vertex);
  assert.equal(initialBindings[0].material, initialBindings[1].material);
  assert.equal(initialBindings[0].pipeline, initialBindings[1].pipeline);
  const initialTransforms = structuredClone(transforms());
  const initialSpriteParameters = structuredClone(initialBindings[0].sprite);
  checkRegion(initialBindings[0], 0, 0, "initial A");
  checkRegion(initialBindings[1], 0, 0, "initial B");
  checkFit(0.3, 0.6, "initial");
  const pipelineCount = gpu.pipelineFormats.length;
  const quadCount = gpu.buffers.filter((buffer) =>
    buffer.label === "Textured vertices" || buffer.label === "Textured triangle indices").length;

  // Both sprites advance at their own rates while frame changes reuse all GPU resources.
  frame(200);
  frame(300);
  assert.match(state(), /^A .* · Frame 1\/6 · 4 fps · Loop · Running/);
  assert.match(state(), /B .* · Frame 2\/6 · 8 fps · Loop · Running/);
  frame(400);
  assert.match(state(), /^A .* · Frame 2\/6 · 4 fps · Loop · Running/);
  assert.match(state(), /B .* · Frame 3\/6 · 8 fps · Loop · Running/);
  assert.equal(gpu.textureUploads.length - textureCount, 1);
  assert.equal(gpu.pipelineFormats.length, pipelineCount);
  assert.equal(gpu.buffers.filter((buffer) =>
    buffer.label === "Textured vertices" || buffer.label === "Textured triangle indices").length, quadCount);
  assert.deepEqual(transforms(), initialTransforms);
  assert.notDeepEqual(sprites()[0].sprite, initialSpriteParameters);
  checkRegion(sprites()[0], 1, 0, "frame A2");
  checkRegion(sprites()[1], 2, 0, "frame B3");
  assert.equal(announcement(), "");

  // Pause one sprite, let the other continue and resume without jump.
  click("a-pause");
  assert.equal(control("a-pause").textContent, "Resume");
  assert.match(state(), /^A .* · Frame 2\/6 · 4 fps · Loop · Paused/);
  assert.match(state(), /\nB .* · Loop · Running/);
  frame(500);
  assert.match(state(), /^A .* · Frame 2\/6 .* · Paused/);
  assert.match(state(), /\nB .* · Frame 4\/6 .* · Running/);
  frame(600);
  assert.match(state(), /^A .* · Frame 2\/6 .* · Paused/);
  assert.match(state(), /\nB .* · Frame 5\/6/);
  click("a-pause");
  assert.equal(control("a-pause").textContent, "Pause");
  assert.match(state(), /^A .* · Loop · Running/);
  frame(700);
  assert.match(state(), /^A .* · Frame 2\/6 .* · Running/, "resume skips one delta");
  assert.match(state(), /\nB .* · Frame 5\/6/);
  frame(800);
  assert.match(state(), /^A .* · Frame 2\/6/);
  assert.match(state(), /\nB .* · Frame 6\/6/);
  frame(900);
  assert.match(state(), /^A .* · Frame 3\/6/);
  assert.match(state(), /\nB .* · Frame 1\/6/, "Loop wraps without completion");
  assert.equal(announcement(), "");

  // A faster frame rate applies immediately while keeping the current frame progress.
  frame(950);
  change("a-fps", "12", "input");
  assert.equal(control("a-fps").value, "12");
  assert.equal(control("a-fps-value").textContent, "12 fps");
  assert.match(state(), /^A .* · Frame 3\/6 · 12 fps/);
  frame(1000);
  assert.match(state(), /^A .* · Frame 3\/6 · 12 fps/);
  assert.match(state(), /\nB .* · Frame 2\/6 · 8 fps/);
  frame(1050);
  assert.match(state(), /^A .* · Frame 4\/6 · 12 fps/);
  assert.match(state(), /\nB .* · Frame 2\/6 · 8 fps/);

  // Reset all returns both sprites to the initial state without new uploads.
  click("reset");
  assert.equal(state(), initial);
  assert.equal(announcement(), "");
  frame(1100);
  const uploadsBeforeSources = gpu.textureUploads.length;
  assert.equal(uploadsBeforeSources - textureCount, 1);
  const deguView = gpu.textureBindings.at(-1)[0];

  // Source changes upload each used sheet once and reuse handles when returning.
  change("a-source", "sprout-atlas");
  frame(1200);
  assert.equal(gpu.textureUploads.length, uploadsBeforeSources + 1);
  assert.equal(gpu.textureUploads.at(-1).length, 96 * 64 * 4);
  assert.match(state(), /^A · Sprout atlas region \(0, 0, 32, 32\) · Frame 1\/6 · 4 fps · Loop · Running/);
  assert.match(state(), /\nB · Degu atlas region \(0, 0, 32, 32\)/);
  const sproutView = gpu.textureBindings.at(-2)[0];
  assert.notEqual(sproutView, gpu.textureBindings.at(-1)[0]);
  change("b-source", "sprout-atlas");
  frame(1300);
  assert.equal(gpu.textureUploads.length, uploadsBeforeSources + 1);
  assert.equal(gpu.textureBindings.at(-2)[0], sproutView);
  assert.equal(gpu.textureBindings.at(-1)[0], sproutView);
  assert.match(state(), /\nB · Sprout atlas region/);
  change("a-source", "degu-atlas");
  frame(1400);
  assert.equal(gpu.textureUploads.length, uploadsBeforeSources + 1);
  assert.equal(gpu.textureBindings.at(-2)[0], deguView);
  assert.equal(gpu.textureBindings.at(-1)[0], sproutView);

  // Separate PNG frames switch images, upload each frame once and reuse on wrap.
  change("b-source", "degu-separate");
  frame(1500);
  assert.equal(gpu.textureUploads.length, uploadsBeforeSources + 2);
  assert.equal(gpu.textureUploads.at(-1).length, 32 * 32 * 4);
  assert.match(state(), /\nB · Degu separate frames full PNG · Frame 1\/6/);
  const beforeSeparate = gpu.textureUploads.length - 1;
  change("b-fps", "10", "input");
  for (const [time, frameNumber] of [
    [1600, "2/6"], [1700, "3/6"], [1800, "4/6"], [1900, "5/6"], [2000, "6/6"],
  ]) {
    frame(time);
    assert.match(state(), new RegExp(`\\nB · Degu separate frames full PNG · Frame ${frameNumber}`));
  }
  const uploadsAtLastFrame = gpu.textureUploads.length;
  assert.equal(uploadsAtLastFrame, beforeSeparate + 6);
  const separateUploads = gpu.textureUploads.slice(beforeSeparate);
  assert.equal(new Set(separateUploads.map((bytes) => Buffer.from(bytes).toString("base64"))).size, 6);
  assert.ok(separateUploads.every((bytes) => bytes.length === 32 * 32 * 4));
  frame(2100);
  assert.match(state(), /\nB · Degu separate frames full PNG · Frame 1\/6/);
  assert.equal(gpu.textureUploads.length, uploadsAtLastFrame);
  change("b-source", "degu-atlas");
  frame(2200);
  assert.equal(gpu.textureUploads.length, uploadsAtLastFrame);
  assert.match(state(), /\nB · Degu atlas region \(0, 0, 32, 32\)/);

  // Reset, reject an invalid rate and drive Once to its exact six-interval boundary.
  click("reset");
  frame(2300);
  assert.equal(state(), initial);
  change("a-fps", "13", "input");
  assert.equal(control("a-fps").value, "4");
  assert.equal(state(), initial);
  click("b-pause");
  change("a-fps", "10", "input");
  change("a-mode", "once");
  assert.match(state(), /^A .* · Frame 1\/6 · 10 fps · Once · Running · Completions 0/);
  frame(2400);
  assert.match(state(), /^A .* · Frame 1\/6 · 10 fps · Once · Running · Completions 0/);
  for (const time of [2500, 2600, 2700, 2800, 2900]) frame(time);
  assert.match(state(), /^A .* · Frame 6\/6 · 10 fps · Once · Running · Completions 0/);
  assert.equal(announcement(), "");
  frame(3000);
  assert.match(state(), /^A .* · Frame 6\/6 · 10 fps · Once · Completed · Completions 1/);
  assert.equal(announcement(), "A completed.");
  frame(3100);
  assert.match(state(), /^A .* · Frame 6\/6 .* · Once · Completed · Completions 1/);
  assert.equal(announcement(), "A completed.");
  assert.equal(frames.size, 0);
  click("a-restart");
  assert.match(state(), /^A .* · Frame 1\/6 .* · Once · Running · Completions 0/);
  assert.equal(announcement(), "");
  frame(3200);
  for (const time of [3300, 3400, 3500, 3600, 3700, 3800]) frame(time);
  assert.match(state(), /^A .* · Frame 6\/6 .* · Completions 1/);
  assert.equal(announcement(), "A completed.");
  frame(3900);
  assert.equal(frames.size, 0);
  click("reset");
  assert.equal(state(), initial);
  assert.equal(announcement(), "");

  // Paused framing survives wide, tall, density, zero-size, visibility and remount.
  click("a-pause");
  click("b-pause");
  frame(4000);
  assert.equal(frames.size, 0);
  assert.match(state(), /^A .* · Paused/);
  assert.match(state(), /\nB .* · Paused/);
  Object.assign(rect, { width: 320, height: 640 });
  window.dispatchEvent(new Event("resize"));
  frame(4100);
  assert.equal(frames.size, 0);
  const tall = transforms();
  near(tall[0][0], 0.6, "tall scale x");
  near(tall[0][5], 0.3, "tall scale y");
  assert.match(state(), /^A .* · Paused/);
  Object.assign(rect, { left: 10, top: 40, width: 256, height: 128 });
  window.devicePixelRatio = 1.5;
  document.dispatchEvent(new Event("scroll"));
  window.dispatchEvent(new Event("resize"));
  frame(4200);
  checkFit(0.3, 0.6, "density");
  assert.match(state(), /^A .* · Paused/);
  Object.assign(rect, { left: 16, top: 80, width: 256, height: 128 });
  window.devicePixelRatio = 1;
  window.dispatchEvent(new Event("resize"));
  frame(4300);
  click("a-pause");
  click("b-pause");
  frame(4400);
  frame(4500);
  frame(4600);
  assert.match(state(), /^A .* · Frame 1\/6/);
  assert.match(state(), /\nB .* · Frame 2\/6/);
  const drawsBeforeZero = gpu.draws.length;
  rect.width = 0;
  window.dispatchEvent(new Event("resize"));
  frame(4700, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, drawsBeforeZero);
  assert.equal(frames.size, 0);
  rect.width = 256;
  window.dispatchEvent(new Event("resize"));
  frame(4800);
  assert.match(state(), /^A .* · Frame 1\/6/);
  assert.match(state(), /\nB .* · Frame 2\/6/);
  frame(4900);
  assert.match(state(), /^A .* · Frame 2\/6/);
  assert.match(state(), /\nB .* · Frame 3\/6/);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  frame(100000);
  assert.match(state(), /^A .* · Frame 2\/6/);
  assert.match(state(), /\nB .* · Frame 3\/6/);
  frame(100100);
  assert.match(state(), /^A .* · Frame 2\/6/);
  assert.match(state(), /\nB .* · Frame 4\/6/);
  assert.equal(gpu.textureUploads.length, uploadsAtLastFrame);

  const uploadsBeforeRemount = gpu.textureUploads.length;
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);
  Object.assign(rect, { left: 16, top: 80, width: 256, height: 128 });
  window.devicePixelRatio = 1;
  await open(2);
  for (let turn = 0; turn < 20; turn++) {
    await new Promise(setImmediate);
    if (!control("a-source").disabled) break;
  }
  frame(10_000);
  assert.equal(gpu.textureUploads.length, uploadsBeforeRemount + 1);
  assert.equal(state(), initial);
  assert.equal(announcement(), "");
  assert.equal(control("a-source").value, "degu-atlas");
  assert.equal(control("a-fps").value, "4");
  assert.equal(control("b-fps").value, "8");
  assert.equal(frames.size, 1);

  if (mode === "typescript") {
    const serve = (asset) => new Response(asset.source);
    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("atlas-playback-sprout")
      ? new Response(null, { status: 404 }) : serve(asset));
    const failedDraws = gpu.draws.length;
    const failedUploads = gpu.textureUploads.length;
    await open(3);
    await settle();
    assert.match(status.textContent, /atlas images/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    interceptTexture((asset) => asset.fileName.includes("atlas-playback-degu-02")
      ? new Response(Uint8Array.of(0), { status: 200 }) : serve(asset));
    await open(4);
    await settle();
    assert.match(status.textContent, /register the atlas images/);
    assert.match(state(), /reopen/i);
    for (const id of ids) assert.equal(control(id).disabled, true);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, failedDraws);
    assert.equal(gpu.textureUploads.length, failedUploads);

    window.dispatchEvent(new Event("pagehide"));
    const delayedResolvers = [];
    const delayedAssets = [];
    interceptTexture((asset) => {
      delayedAssets.push(asset);
      return new Promise((resolve) => delayedResolvers.push(resolve));
    });
    const requestsBefore = textureRequests.length;
    const drawsBefore = gpu.draws.length;
    const uploadsBefore = gpu.textureUploads.length;
    await open(5);
    for (let turn = 0; turn < 5 && textureRequests.length < requestsBefore + 8; turn++) {
      await new Promise(setImmediate);
    }
    assert.equal(textureRequests.length - requestsBefore, 8);
    const pendingRequests = textureRequests.slice(requestsBefore);
    assert.ok(pendingRequests.every(({ name }) => name.includes("atlas-playback-")));
    assert.ok(pendingRequests.every(({ signal }) => !signal.aborted));
    window.dispatchEvent(new Event("pagehide"));
    assert.ok(pendingRequests.every(({ signal }) => signal.aborted));
    assert.equal(delayedResolvers.length, 8);
    for (const [index, resolve] of delayedResolvers.entries()) {
      resolve(new Response(delayedAssets[index].source));
    }
    await settle(6);
    assert.equal(frames.size, 0);
    assert.equal(gpu.draws.length, drawsBefore);
    assert.equal(gpu.textureUploads.length, uploadsBefore);
    interceptTexture();
  }
}

function fragmentCompilationMessage(source, needle, message) {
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

async function verifyFragmentLab(gpu, { after, canvas, frame, frames, open, rect }) {
  const control = (id) => after.querySelector(`#fragment-lab-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "input") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const edit = (value) => change("source", value, "input");
  const state = () => control("state").textContent;
  const diagnostic = () => control("diagnostic").textContent;
  const settle = async () => {
    for (let turn = 0; turn < 4; turn++) await new Promise(setImmediate);
  };
  const near = (actual, expected, label) => {
    assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} != ${expected}`);
  };
  const resource = (entry) => entry.resource.buffer ?? entry.resource;
  const ids = ["split", "source", "apply", "starter"];
  const initialSource = control("source").value;
  const highlight = after.querySelector("#fragment-lab-highlight");
  const highlightText = () => highlight.children.map(({ textContent }) => textContent).join("");
  const highlightClasses = () => new Set(highlight.children
    .map(({ className }) => className).filter(Boolean));
  const swappedSource = initialSource.replace(
    "mix(amber, turquoise, step(parameters.x, uv.x))",
    "mix(turquoise, amber, step(parameters.x, uv.x))",
  );
  const badSource = initialSource.replace("return vec4f(color, 1.0);", "return vec4f(color, 1.0)");
  const transform = [0.375, 0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 1];

  assert.ok(initialSource.includes("fn fragment_main"));
  assert.ok(initialSource.includes("mix(amber, turquoise"));
  assert.equal(initialSource.replaceAll("\r\n", "\n"), fragmentLabStarter.replaceAll("\r\n", "\n"));
  assert.equal(state(), "Applied · Split 50%");
  assert.equal(diagnostic(), "");
  assert.deepEqual(
    [control("split").min, control("split").max, control("split").step],
    ["0", "100", "1"],
  );
  assert.equal(control("split").value, "50");
  assert.equal(control("split-value").textContent, "50%");
  for (const id of ids) assert.equal(control(id).disabled, false);
  assert.equal(canvas.attributes.has("tabindex"), false);
  assert.equal(highlightText(), `${initialSource}\n`);
  for (const kind of ["comment", "keyword", "type", "builtin", "function", "variable",
    "attribute", "number", "operator", "punctuation"]) {
    assert.ok(highlightClasses().has(`wgsl-${kind}`), kind);
  }
  assert.deepEqual(gpu.draws.at(-1), ["triangle-list", 6]);
  assert.deepEqual(gpu.drawTransforms.at(-1), transform);
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.5, 0, 0, 0]);
  const initial = gpu.drawBindings.at(-1);
  assert.equal(initial.pipeline.label, "Fragment material");
  assert.equal(initial.pipeline.entry, "fragment_main");
  assert.equal(initial.material.entries.length, 1);
  assert.equal(resource(initial.material.entries[0]).label, "Fragment material parameters");
  assert.equal(resource(initial.material.entries[0]).size, 16);
  const initialPipeline = initial.pipeline;
  const initialMaterial = initial.material;
  const pipelineCount = gpu.pipelines.length;
  const shaderCount = gpu.shaderModules.length;

  const exampleButtons = after.querySelectorAll("[aria-pressed]");
  assert.equal(exampleButtons.length, fragmentLabExamples.length);
  for (const example of fragmentLabExamples) {
    const button = after.querySelector(`#fragment-lab-example-${example.id}`);
    assert.ok(button, example.id);
    assert.equal(button.textContent, example.title);
    assert.equal(button.attributes.get("aria-pressed"), "false");
  }
  const wavesButton = after.querySelector("#fragment-lab-example-concentric-waves");
  wavesButton.dispatchEvent(new Event("click"));
  assert.equal(
    control("source").value.replaceAll("\r\n", "\n"),
    fragmentLabExampleSources.get("concentric-waves").replaceAll("\r\n", "\n"),
  );
  assert.equal(
    highlightText().replaceAll("\r\n", "\n"),
    `${fragmentLabExampleSources.get("concentric-waves")}\n`.replaceAll("\r\n", "\n"),
  );
  assert.equal(control("example-description").textContent, fragmentLabExamples[0].description);
  assert.equal(wavesButton.attributes.get("aria-pressed"), "true");
  assert.equal(state(), "Draft · Split 50%");
  assert.equal(frames.size, 0);
  assert.equal(gpu.shaderModules.length, shaderCount);
  assert.equal(gpu.pipelines.length, pipelineCount);
  edit(initialSource);
  assert.equal(state(), "Applied · Split 50%");
  assert.equal(wavesButton.attributes.get("aria-pressed"), "false");

  change("split", "0");
  assert.equal(state(), "Applied · Split 0%");
  assert.equal(control("split-value").textContent, "0%");
  frame(110);
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0, 0, 0, 0]);
  assert.deepEqual(gpu.drawTransforms.at(-1), transform);
  assert.equal(gpu.drawBindings.at(-1).pipeline, initialPipeline);
  assert.equal(gpu.drawBindings.at(-1).material, initialMaterial);

  change("split", "100");
  frame(120);
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [1, 0, 0, 0]);
  assert.equal(state(), "Applied · Split 100%");

  change("split", "33");
  frame(130);
  near(gpu.fragmentParameterWrites.at(-1)[0], 0.33, "split 33%");
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1).slice(1), [0, 0, 0]);
  assert.equal(state(), "Applied · Split 33%");
  assert.equal(gpu.shaderModules.length, shaderCount);
  assert.equal(gpu.pipelines.length, pipelineCount);

  edit(`${initialSource}\n// draft`);
  assert.equal(state(), "Draft · Split 33%");
  assert.equal(frames.size, 0);
  assert.equal(gpu.shaderModules.length, shaderCount);
  assert.equal(gpu.pipelines.length, pipelineCount);

  const deferred = gpu.deferCompilationInfo([]);
  edit(swappedSource);
  assert.equal(state(), "Draft · Split 33%");
  click("apply");
  assert.equal(state(), "Compiling… · Split 33%");
  await settle();
  assert.equal(state(), "Compiling… · Split 33%");
  assert.equal(control("split").disabled, false);
  assert.equal(control("source").disabled, false);
  assert.equal(frames.size, 0);
  assert.equal(gpu.shaderModules.length, shaderCount + 1);
  assert.equal(gpu.pipelines.length, pipelineCount);

  change("split", "75");
  assert.equal(state(), "Compiling… · Split 75%");
  assert.equal(frames.size, 1);
  frame(140);
  assert.equal(gpu.drawBindings.at(-1).pipeline, initialPipeline);
  assert.equal(gpu.drawBindings.at(-1).material, initialMaterial);
  near(gpu.fragmentParameterWrites.at(-1)[0], 0.75, "pending split");

  deferred.resolve();
  await settle();
  assert.equal(state(), "Applied · Split 75%");
  assert.equal(diagnostic(), "");
  assert.equal(frames.size, 1);
  frame(150);
  const validPipeline = gpu.drawBindings.at(-1).pipeline;
  const validMaterial = gpu.drawBindings.at(-1).material;
  assert.notEqual(validPipeline, initialPipeline);
  assert.notEqual(validMaterial, initialMaterial);
  assert.equal(gpu.shaderModules.length, shaderCount + 2);
  assert.equal(gpu.pipelines.length, pipelineCount + 1);
  near(gpu.fragmentParameterWrites.at(-1)[0], 0.75, "installed split");

  const message = fragmentCompilationMessage(badSource, "return", "expected `;`");
  gpu.nextCompilationInfo.push([message]);
  const modulesBeforeRejection = gpu.shaderModules.length;
  const pipelinesBeforeRejection = gpu.pipelines.length;
  edit(badSource);
  assert.equal(state(), "Draft · Split 75%");
  click("apply");
  await settle();
  assert.equal(state(), "Rejected · Split 75%");
  assert.equal(
    diagnostic(),
    `FRAGMENT_MATERIAL_MODULE_ERROR (module) at line ${message.lineNum}, column ${message.linePos}: expected \`;\``,
  );
  assert.equal(control("source").value, badSource);
  assert.equal(frames.size, 0);
  assert.equal(gpu.shaderModules.length, modulesBeforeRejection + 1);
  assert.equal(gpu.pipelines.length, pipelinesBeforeRejection);

  change("split", "25");
  assert.equal(state(), "Rejected · Split 25%");
  assert.equal(control("split-value").textContent, "25%");
  frame(160);
  assert.equal(gpu.drawBindings.at(-1).pipeline, validPipeline);
  assert.equal(gpu.drawBindings.at(-1).material, validMaterial);
  near(gpu.fragmentParameterWrites.at(-1)[0], 0.25, "rejected split");

  edit(initialSource);
  assert.equal(state(), "Draft · Split 25%");
  assert.match(diagnostic(), /expected `;`/);
  click("apply");
  assert.equal(state(), "Compiling… · Split 25%");
  await settle();
  assert.equal(state(), "Applied · Split 25%");
  assert.equal(diagnostic(), "");
  assert.equal(frames.size, 1);
  frame(170);
  const repairedPipeline = gpu.drawBindings.at(-1).pipeline;
  assert.notEqual(repairedPipeline, validPipeline);
  assert.equal(gpu.pipelines.length, pipelinesBeforeRejection + 1);
  near(gpu.fragmentParameterWrites.at(-1)[0], 0.25, "repaired split");

  edit(swappedSource);
  assert.equal(state(), "Draft · Split 25%");
  click("starter");
  assert.equal(control("source").value, initialSource);
  assert.equal(control("example-description").textContent, "");
  assert.equal(after.querySelector("#fragment-lab-example-concentric-waves").attributes.get("aria-pressed"), "false");
  assert.equal(state(), "Compiling… · Split 25%");
  await settle();
  assert.equal(state(), "Applied · Split 25%");
  assert.equal(diagnostic(), "");
  assert.equal(frames.size, 1);
  frame(180);
  const starterPipeline = gpu.drawBindings.at(-1).pipeline;
  const starterMaterial = gpu.drawBindings.at(-1).material;
  assert.notEqual(starterPipeline, repairedPipeline);
  near(gpu.fragmentParameterWrites.at(-1)[0], 0.25, "starter split");

  const drawsBeforeZero = gpu.draws.length;
  const writesBeforeResize = gpu.fragmentParameterWrites.length;
  rect.width = 0;
  window.dispatchEvent(new Event("resize"));
  frame(190, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, drawsBeforeZero);
  assert.equal(frames.size, 0);
  assert.equal(state(), "Applied · Split 25%");
  Object.assign(rect, { width: 320, height: 640 });
  window.dispatchEvent(new Event("resize"));
  frame(200);
  assert.deepEqual(gpu.drawTransforms.at(-1), [0.75, 0, 0, 0, 0, 0.375, 0, 0, 0, 0, 0, 1]);
  assert.equal(gpu.draws.length, drawsBeforeZero + 1);
  assert.equal(gpu.drawBindings.at(-1).pipeline, starterPipeline);
  assert.equal(gpu.drawBindings.at(-1).material, starterMaterial);
  assert.equal(gpu.fragmentParameterWrites.length, writesBeforeResize);
  assert.equal(state(), "Applied · Split 25%");

  Object.assign(rect, { left: 10, top: 40, width: 256, height: 128 });
  window.devicePixelRatio = 1.5;
  document.dispatchEvent(new Event("scroll"));
  window.dispatchEvent(new Event("resize"));
  frame(210);
  assert.deepEqual(gpu.drawTransforms.at(-1), transform);
  assert.equal(state(), "Applied · Split 25%");
  assert.equal(control("split-value").textContent, "25%");

  const lateDeferred = gpu.deferCompilationInfo([]);
  edit(swappedSource);
  click("apply");
  assert.equal(state(), "Compiling… · Split 25%");
  await settle();
  assert.equal(state(), "Compiling… · Split 25%");
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  for (const id of ids) assert.equal(control(id).disabled, true);

  Object.assign(rect, { left: 16, top: 80, width: 256, height: 128 });
  window.devicePixelRatio = 1;
  const drawsBeforeRemount = gpu.draws.length;
  await open(2);
  assert.equal(state(), "Applied · Split 50%");
  assert.equal(diagnostic(), "");
  assert.equal(control("source").value.replaceAll("\r\n", "\n"),
    fragmentLabStarter.replaceAll("\r\n", "\n"));
  assert.equal(control("split").value, "50");
  assert.equal(control("split-value").textContent, "50%");
  for (const id of ids) assert.equal(control(id).disabled, false);
  assert.equal(frames.size, 1);
  frame(10_000);
  assert.equal(gpu.draws.length, drawsBeforeRemount + 1);
  assert.deepEqual(gpu.drawTransforms.at(-1), transform);
  assert.deepEqual(gpu.fragmentParameterWrites.at(-1), [0.5, 0, 0, 0]);
  const remountBinding = gpu.drawBindings.at(-1);
  const remountDraws = gpu.draws.length;
  lateDeferred.resolve();
  await settle();
  assert.equal(frames.size, 0);
  assert.equal(gpu.draws.length, remountDraws);
  assert.equal(gpu.drawBindings.at(-1).pipeline, remountBinding.pipeline);
  assert.equal(gpu.drawBindings.at(-1).material, remountBinding.material);
  assert.equal(state(), "Applied · Split 50%");
  assert.equal(control("source").value.replaceAll("\r\n", "\n"),
    fragmentLabStarter.replaceAll("\r\n", "\n"));
}

async function verifySceneTree(gpu, { after, canvas, frame, frames, open }) {
  const control = (id) => after.querySelector(`#scene-tree-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value, type = "change") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const poses = () => gpu.drawTransforms.slice(-7);
  const world = [
    [-0.55, 0], [-0.37, -0.13], [-0.73, -0.13],
    [0.55, 0], [0.73, -0.13], [0.37, -0.13], [-0.37, -0.13],
  ];
  const wheelIndices = [1, 2, 4, 5];
  function near(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
  }
  function centers(sx = 1 / 1.1, sy = sx) {
    poses().forEach((pose, index) => {
      near(pose[8], world[index][0] * sx);
      near(pose[9], world[index][1] * sy);
    });
  }
  function spokes(x, y) {
    const current = poses();
    for (const index of wheelIndices) {
      near(current[index][0], x);
      near(current[index][1], y);
    }
  }

  const initial = poses();
  const bindings = gpu.drawBindings.slice(-7);
  for (const key of ["vertex", "index"]) {
    assert.equal(new Set(bindings.map((binding) => binding[key])).size, 3);
    assert.equal(bindings[0][key], bindings[3][key]);
    assert.equal(new Set(wheelIndices.map((index) => bindings[index][key])).size, 1);
    assert.ok(bindings.slice(0, -1).every((binding) => binding[key] !== bindings[6][key]));
  }
  assert.equal(new Set(bindings.map(({ uniform }) => uniform)).size, 7);
  centers();
  spokes(1 / 1.1, 0);
  for (let i = 1; i <= 10; i++) frame(100 + i * 100);
  centers();
  spokes(0, 1 / 1.1);

  click("pause");
  change("offset", "0.05", "input");
  world[0][0] = -0.50;
  world[1][0] = -0.32;
  world[2][0] = -0.68;
  world[6] = world[1];
  frame(1200);
  centers();
  spokes(0, 1 / 1.1);
  assert.equal(frames.size, 0);
  assert.match(control("state").textContent, /A Front · Local \(0.18, -0.13\) · World \(-0.32, -0.13\) · Wheel angle 90.0°/);
  const moved = poses();
  change("offset", "0.025", "input");
  assert.equal(control("offset").value, "0.05");
  frame(1300);
  assert.deepEqual(poses(), moved);

  change("vehicle", "1");
  assert.equal(control("offset").value, "0");
  change("wheel", "1");
  world[6] = world[5];
  frame(1400);
  centers();
  change("vehicle", "0");
  assert.equal(control("offset").value, "0.05");
  world[6] = world[2];
  frame(1500);
  centers();
  assert.match(control("state").textContent, /A Rear.*World \(-0.68, -0.13\)/);

  click("pause");
  frame(6000);
  spokes(0, 1 / 1.1);
  canvas.getBoundingClientRect = () => ({ width: 0, height: 128 });
  window.dispatchEvent(new Event("resize"));
  const drawCount = gpu.draws.length;
  frame(7000, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, drawCount);
  assert.equal(frames.size, 0);
  canvas.getBoundingClientRect = () => ({ width: 256, height: 128 });
  window.dispatchEvent(new Event("resize"));
  frame(8000);
  centers(0.5 / 1.1, 1 / 1.1);
  spokes(0, 1 / 1.1);
  frame(8100);
  assert.ok(poses()[1][0] < 0, "the shared angle continues advancing");
  assert.deepEqual(gpu.drawBindings.slice(-7).map(({ uniform }) => uniform), bindings.map(({ uniform }) => uniform));

  canvas.getBoundingClientRect = () => ({ width: 128, height: 128 });
  click("reset");
  frame(9000);
  assert.deepEqual(poses(), initial);
  assert.equal(control("vehicle").value, "0");
  assert.equal(control("wheel").value, "0");
  assert.equal(control("offset").value, "0");
  assert.equal(control("pause").textContent, "Pause wheels");
  assert.match(control("state").textContent, /Wheel angle 0.0°/);

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  assert.equal(control("offset").disabled, true);
  await open(2);
  frame(10_000);
  assert.deepEqual(poses(), initial);
  assert.equal(frames.size, 1);
}

async function verifyMoonOrbit(gpu, { after, canvas, frame, frames, open }) {
  const control = (id) => after.querySelector(`#moon-orbit-${id}`);
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const change = (id, value) => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event("input"));
  };
  const poses = () => gpu.drawTransforms.slice(-4);
  const state = () => control("state").textContent;
  const near = (actual, expected, label) => {
    assert.ok(Math.abs(actual - expected) < 1e-5, `${label}: ${actual} != ${expected}`);
  };
  function expectPose(pose, { x, y, origin }, label) {
    near(pose[0], x[0], `${label} X.x`);
    near(pose[1], x[1], `${label} X.y`);
    near(pose[4], y[0], `${label} Y.x`);
    near(pose[5], y[1], `${label} Y.y`);
    near(pose[8], origin[0], `${label} origin.x`);
    near(pose[9], origin[1], `${label} origin.y`);
  }
  function fit(sx, sy) {
    const planet = (degrees, scale) => {
      const radians = degrees * Math.PI / 180;
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      const x = [scale * cos * sx, scale * sin * sy];
      const y = [-scale * sin * sx, scale * cos * sy];
      return { x, y, origin: [0, 0] };
    };
    return {
      guide: { x: [sx, 0], y: [0, sy], origin: [0, 0] },
      planet,
      marker(degrees, scale) {
        const radians = degrees * Math.PI / 180;
        return {
          ...planet(degrees, scale),
          origin: [0.15 * scale * Math.cos(radians) * sx, 0.15 * scale * Math.sin(radians) * sy],
        };
      },
      moon(radians) {
        const cos = Math.cos(radians);
        const sin = Math.sin(radians);
        return {
          x: [cos * sx, sin * sy],
          y: [-sin * sx, cos * sy],
          origin: [0.75 * cos * sx, 0.75 * sin * sy],
        };
      },
    };
  }
  function expectAll(current, shape, degrees, scale, phase, label) {
    expectPose(current[0], shape.guide, `${label} guide`);
    expectPose(current[1], shape.planet(degrees, scale), `${label} planet`);
    expectPose(current[2], shape.marker(degrees, scale), `${label} marker`);
    expectPose(current[3], shape.moon(phase), `${label} moon`);
  }
  const running = "Planet rotation 0° · Planet scale 1.00× · Center distance 0.75 · Running";
  const paused = "Planet rotation 90° · Planet scale 0.50× · Center distance 0.75 · Paused";

  const initial = poses();
  assert.deepEqual(gpu.draws.slice(-4), [
    ["triangle-list", 384], ["triangle-list", 192],
    ["triangle-list", 192], ["triangle-list", 192],
  ]);
  const bindings = gpu.drawBindings.slice(-4);
  for (const key of ["vertex", "index", "uniform"]) {
    assert.equal(new Set(bindings.map((binding) => binding[key])).size, 4, key);
  }
  const unit = fit(1, 1);
  expectAll(initial, unit, 0, 1, 0, "initial");
  assert.equal(state(), running);

  for (let i = 1; i <= 10; i++) frame(100 + i * 100);
  const quarter = poses();
  expectPose(quarter[0], unit.guide, "quarter guide");
  expectPose(quarter[1], unit.planet(0, 1), "quarter planet");
  expectPose(quarter[2], unit.marker(0, 1), "quarter marker");
  expectPose(quarter[3], unit.moon(Math.PI / 2), "quarter moon");
  assert.match(state(), /Center distance 0\.75 · Running$/);

  click("pause");
  assert.equal(control("pause").textContent, "Resume orbit");
  frame(1200);
  assert.equal(frames.size, 0);
  const held = poses();
  expectPose(held[3], unit.moon(Math.PI / 2), "paused moon");

  change("rotation", "90");
  assert.equal(control("rotation").value, "90");
  assert.equal(state(),
    "Planet rotation 90° · Planet scale 1.00× · Center distance 0.75 · Paused");
  frame(1300);
  assert.equal(frames.size, 0);
  let current = poses();
  expectPose(current[1], unit.planet(90, 1), "rotated planet");
  expectPose(current[2], unit.marker(90, 1), "rotated marker");
  assert.deepEqual(current[0], held[0]);
  assert.deepEqual(current[3], held[3]);

  change("scale", "1.5");
  assert.equal(control("scale").value, "1.5");
  assert.equal(state(),
    "Planet rotation 90° · Planet scale 1.50× · Center distance 0.75 · Paused");
  frame(1400);
  current = poses();
  expectPose(current[1], unit.planet(90, 1.5), "expanded planet");
  expectPose(current[2], unit.marker(90, 1.5), "expanded marker");
  assert.deepEqual(current[0], held[0]);
  assert.deepEqual(current[3], held[3]);

  change("scale", "0.5");
  frame(1500);
  const half = poses();
  expectPose(half[1], unit.planet(90, 0.5), "shrunk planet");
  expectPose(half[2], unit.marker(90, 0.5), "shrunk marker");
  assert.deepEqual(half[0], held[0]);
  assert.deepEqual(half[3], held[3]);
  assert.equal(state(), paused);

  change("rotation", "7");
  assert.equal(control("rotation").value, "90");
  change("scale", "NaN");
  assert.equal(control("scale").value, "0.5");
  change("scale", "2");
  assert.equal(control("scale").value, "0.5");
  frame(1600);
  assert.equal(frames.size, 0);
  assert.deepEqual(poses(), half);
  assert.equal(state(), paused);

  click("pause");
  assert.equal(control("pause").textContent, "Pause orbit");
  frame(6000);
  assert.deepEqual(poses(), half, "resuming starts from the held pose");
  assert.equal(frames.size, 1);
  frame(6050);
  expectAll(poses(), unit, 90, 0.5, Math.PI / 2 + 0.05 * Math.PI / 2, "resumed");

  click("reset");
  assert.equal(control("rotation").value, "0");
  assert.equal(control("scale").value, "1");
  assert.equal(control("pause").textContent, "Pause orbit");
  assert.equal(state(), running);
  frame(7000);
  assert.deepEqual(poses(), initial);
  assert.equal(frames.size, 1);

  click("pause");
  frame(7100);
  assert.equal(frames.size, 0);
  let size = [600, 300];
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] });
  window.dispatchEvent(new Event("resize"));
  assert.equal(frames.size, 1);
  frame(7200);
  assert.equal(frames.size, 0);
  const wide = fit(0.5, 1);
  expectAll(poses(), wide, 0, 1, 0, "wide");
  near(poses()[0][0] * size[0], poses()[0][5] * size[1], "wide pixel scale");
  assert.equal(state(),
    "Planet rotation 0° · Planet scale 1.00× · Center distance 0.75 · Paused");

  size = [300, 600];
  window.dispatchEvent(new Event("resize"));
  frame(7300);
  assert.equal(frames.size, 0);
  const tall = fit(1, 0.5);
  expectAll(poses(), tall, 0, 1, 0, "tall");
  near(poses()[0][0] * size[0], poses()[0][5] * size[1], "tall pixel scale");
  assert.equal(state(),
    "Planet rotation 0° · Planet scale 1.00× · Center distance 0.75 · Paused");

  const drawCount = gpu.draws.length;
  size = [0, 600];
  window.dispatchEvent(new Event("resize"));
  frame(7400, "Rendering paused at zero size.");
  assert.equal(gpu.draws.length, drawCount);
  assert.equal(frames.size, 0);
  size = [300, 600];
  window.dispatchEvent(new Event("resize"));
  frame(7500);
  assert.equal(frames.size, 0);
  expectAll(poses(), tall, 0, 1, 0, "after zero size");
  assert.equal(state(),
    "Planet rotation 0° · Planet scale 1.00× · Center distance 0.75 · Paused");

  click("pause");
  frame(8000);
  assert.equal(frames.size, 1);
  expectAll(poses(), tall, 0, 1, 0, "running after resize");
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 1);
  frame(15_000);
  assert.equal(frames.size, 1);
  expectAll(poses(), tall, 0, 1, 0, "visible without hidden time");
  frame(15_100);
  expectAll(poses(), tall, 0, 1, 0.1 * Math.PI / 2, "visibility then advance");
  assert.equal(frames.size, 1);

  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 128, height: 128 });
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  assert.ok(["rotation", "scale", "pause", "reset"].every((id) => control(id).disabled));
  await open(2);
  frame(20_000);
  assert.deepEqual(poses(), initial);
  assert.equal(control("rotation").value, "0");
  assert.equal(control("scale").value, "1");
  assert.equal(state(), running);
  assert.equal(frames.size, 1);
}

async function verifyTextureSampling(gpu, {
  after, canvas, frame, frames, open, mode, textureRequests, interceptTexture,
}) {
  const control = (id) => after.querySelector(`#texture-${id}`);
  const status = () => control("load-status").textContent;
  const event = (id, value, type = "change") => {
    const element = control(id);
    element.value = value;
    element.dispatchEvent(new Event(type));
  };
  const settle = () => new Promise(setImmediate);
  const pixel = (x, y) => {
    const start = (y * 32 + x) * 4;
    return Array.from(gpu.textureUploads.at(-1).subarray(start, start + 4));
  };

  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Vertex colors and positions", "draw the neutral placeholder first");
  await settle();
  assert.equal(status(), "Showing PNG.");
  frame(200);
  assert.equal(gpu.drawBindings.at(-1).vertex.label, "Textured vertices");
  assert.deepEqual(pixel(3, 3), [247, 72, 78, 255]);
  assert.deepEqual(pixel(15, 15), [128, 128, 128, 255]);
  assert.deepEqual(gpu.uvScales.at(-1), [1, 1]);
  const uploadCount = gpu.textureUploads.length;

  event("uv", "0", "input");
  frame(220);
  assert.deepEqual(gpu.uvScales.at(-1), [0, 0]);
  event("uv", "2", "input");
  event("address", "repeat");
  event("filter", "linear");
  event("color", "linear");
  frame(240);
  assert.equal(control("uv-value").textContent, "2.0");
  assert.deepEqual(gpu.uvScales.at(-1), [2, 2]);
  const [image, sampler] = gpu.textureBindings.at(-1);
  assert.equal(image.format, undefined);
  assert.equal(sampler.addressModeU, "repeat");
  assert.equal(sampler.magFilter, "linear");
  assert.equal(gpu.textureUploads.length, uploadCount);

  let size = [256, 128];
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] });
  window.dispatchEvent(new Event("resize"));
  frame(260);
  assert.equal(gpu.drawTransforms.at(-1)[0], 0.5);
  assert.equal(gpu.drawTransforms.at(-1)[5], 1);
  size = [0, 128];
  window.dispatchEvent(new Event("resize"));
  const passes = gpu.clearColors.length;
  frame(280, "Rendering paused at zero size.");
  assert.equal(gpu.clearColors.length, passes);
  size = [128, 256];
  window.dispatchEvent(new Event("resize"));
  frame(300);
  assert.equal(gpu.drawTransforms.at(-1)[0], 1);
  assert.equal(gpu.drawTransforms.at(-1)[5], 0.5);

  if (mode === "typescript") {
    interceptTexture(() => new Response(null, { status: 404 }));
    event("image", "jpeg");
    frame(320);
    await settle();
    assert.equal(status(), "Could not load JPEG. Showing PNG.");
    assert.equal(control("image").value, "png");
    assert.equal(gpu.textureUploads.length, uploadCount);
    interceptTexture();
  }
  event("image", "jpeg");
  frame(340);
  await settle();
  frame(360);
  assert.equal(status(), "Showing JPEG.");
  assert.equal(gpu.textureUploads.length, uploadCount + 1);
  assert.ok(pixel(3, 3)[0] > 210);
  assert.equal(pixel(3, 3)[3], 255);

  if (mode === "typescript") {
    const late = Promise.withResolvers();
    let delayedAsset;
    interceptTexture((asset) => {
      delayedAsset = asset;
      return late.promise;
    });
    event("image", "png");
    frame(380);
    const { signal } = textureRequests.at(-1);
    interceptTexture();
    event("image", "jpeg");
    assert.equal(signal.aborted, true);
    frame(400);
    await settle();
    frame(420);
    const latest = gpu.textureUploads.length;
    late.resolve(new Response(delayedAsset.source));
    await settle();
    assert.equal(gpu.textureUploads.length, latest);
    assert.equal(status(), "Showing JPEG.");
    assert.equal(frames.size, 0);
  }

  control("reset").dispatchEvent(new Event("click"));
  frame(440);
  await settle();
  frame(460);
  assert.equal(status(), "Showing PNG.");
  assert.deepEqual(gpu.uvScales.at(-1), [1, 1]);
  assert.equal(gpu.textureBindings.at(-1)[0].format, "rgba8unorm-srgb");
  assert.equal(gpu.textureBindings.at(-1)[1].addressModeU, "clamp-to-edge");
  assert.equal(gpu.textureBindings.at(-1)[1].magFilter, "nearest");
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(control("image").disabled, true);
  await open(2);
  frame(480);
  await settle();
  frame(500);
  assert.equal(status(), "Showing PNG.");
  assert.equal(control("uv-value").textContent, "1.0");
}

async function verifyIndependentClocks(gpu, { after, rect, frame, open, frames }) {
  const mode = after.querySelector("#clock-step-mode");
  const rate = after.querySelector("#clock-draw-rate");
  const pause = after.querySelector("#clock-pause");
  const metrics = () => after.querySelector("#clock-metrics").textContent;
  const hand = () => gpu.drawTransforms.at(-1);
  const initial = hand();
  function select(control, value) {
    control.value = value;
    control.dispatchEvent(new Event("change"));
  }
  function visibility(hidden) {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  }
  select(mode, "fixed");
  select(rate, "15");
  visibility(true);
  assert.equal(frames.size, 0);
  visibility(false);
  frame(200);
  assert.deepEqual(hand(), initial);
  const passes = gpu.clearColors.length;
  for (let tick = 1; tick <= 120; tick++) frame(200 + tick * 1000 / 120);
  assert.equal(gpu.clearColors.length - passes, 15);
  assert.equal(metrics(), "60.0 steps/s · 15.0 FPS · 66.7 ms/draw · 4 steps last draw");
  assert.ok(Math.abs(hand()[0]) < 1e-6, "the hand has turned a quarter revolution");
  assert.ok(hand()[1] < -2.49);

  const moving = hand();
  pause.dispatchEvent(new Event("click"));
  assert.equal(pause.textContent, "Resume simulation");
  select(mode, "delta");
  select(rate, "30");
  frame(1200);
  for (let tick = 1; tick <= 120; tick++) frame(1200 + tick * 1000 / 120);
  assert.deepEqual(hand(), moving);
  assert.match(metrics(), /^0\.0 steps\/s · 30\.0 FPS · 33\.3 ms\/draw · 0 steps last draw$/);

  pause.dispatchEvent(new Event("click"));
  visibility(true);
  assert.equal(frames.size, 0);
  visibility(false);
  frame(15_000);
  assert.deepEqual(hand(), moving, "hidden time is discarded");
  frame(15_040);
  assert.notDeepEqual(hand(), moving, "simulation resumes from the held pose");
  const resumed = hand();

  const beforeZero = gpu.clearColors.length;
  rect.height = 0;
  window.dispatchEvent(new Event("resize"));
  frame(15_050, "Rendering paused at zero size.");
  assert.equal(gpu.clearColors.length, beforeZero);
  assert.equal(frames.size, 0);
  rect.height = 128;
  window.dispatchEvent(new Event("resize"));
  frame(30_000);
  assert.deepEqual(hand(), resumed, "zero-size time is discarded");

  window.dispatchEvent(new Event("pagehide"));
  assert.equal(frames.size, 0);
  assert.ok([mode, rate, pause].every((control) => control.disabled));
  await open(2);
  assert.equal(after.querySelector("#clock-step-mode").value, "delta");
  assert.equal(after.querySelector("#clock-draw-rate").value, "0");
  frame(31_000);
  assert.deepEqual(hand(), initial);
}

async function verifyInspectorLesson(gpu, { canvas, before, rect, frame, open, firstDraw }) {
  const emit = (target, type, props) =>
    target.dispatchEvent(Object.assign(new Event(type), props));
  const pointer = (type, x, y) => emit(canvas, type, {
    isPrimary: true, pointerType: "mouse", pointerId: 7, button: 0,
    buttons: type === "pointerup" ? 0 : 1, clientX: rect.left + x, clientY: rect.top + y,
  });
  const click = (x, y) => {
    pointer("pointerdown", x, y);
    pointer("pointerup", x, y);
  };
  let first = firstDraw;
  function pose() {
    return gpu.drawTransforms.slice(first).map((matrix) => matrix.slice(8, 10).map((value) => value + 0));
  }
  function next(time, message) {
    first = gpu.drawTransforms.length;
    frame(time, message);
    return pose();
  }
  const initial = pose();
  assert.deepEqual(initial, [[0, 0], [0, 0]]);
  const initialTint = gpu.vertexUploads.at(-1).slice(2, 5);

  pointer("pointerdown", 55, 48);
  pointer("pointermove", 330, 220);
  pointer("pointerup", 330, 220);
  const [grid, moved] = next(120);
  assert.deepEqual(grid, initial[0], "a drag beginning in the inspector never moves the camera");
  assert.ok(moved[0] > 0, "the slider updates the object");

  click(60, 64);
  next(125);
  click(130, 170);
  assert.deepEqual(next(130), [grid, moved], "the color picker keeps the camera and position fixed");
  assert.notDeepEqual(gpu.vertexUploads.at(-1).slice(2, 5), initialTint, "the picker recolors the object");
  click(400, 220);
  next(135);

  click(24, 87);
  const beforeWireframe = gpu.draws.length;
  next(140);
  assert.deepEqual(gpu.draws.slice(beforeWireframe), [
    ["line-list", 148], ["triangle-list", 6], ["line-list", 12],
  ]);

  pointer("pointerdown", 350, 215);
  pointer("pointermove", 390, 230);
  pointer("pointerup", 390, 230);
  const [panned] = next(160);
  assert.notDeepEqual(panned, grid, "a fresh scene drag pans the camera");

  const reset = before.querySelector("#inspector-reset");
  reset.dispatchEvent(new Event("click"));
  assert.deepEqual(next(180), [panned, panned]);
  assert.deepEqual(gpu.vertexUploads.at(-1).slice(2, 5), initialTint);
  assert.deepEqual(gpu.draws.at(-1), ["triangle-list", 6], "external reset hides wireframe");

  pointer("pointerdown", 55, 48);
  next(200);
  emit(canvas, "lostpointercapture", { pointerId: 7 });
  pointer("pointermove", 345, 210);
  pointer("pointerup", 345, 210);
  assert.deepEqual(next(220)[0], panned);
  click(60, 123);
  assert.deepEqual(next(230), [panned, panned], "the in-canvas reset preserves the panned camera");

  rect.height = 0;
  emit(window, "resize");
  assert.deepEqual(next(240, "Rendering paused at zero size."), []);
  rect.height = 480;
  emit(window, "resize");
  assert.deepEqual(next(260)[0], panned);

  emit(window, "pagehide");
  assert.equal(reset.disabled, true);
  await open(2);
  assert.deepEqual(next(280), initial);
}

async function verifyOrthographicLesson(gpu, { canvas, before, rect, frame, open }) {
  const emit = (target, type, props) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  const pointer = (type, x, y) => emit(canvas, type, {
    isPrimary: true, pointerType: "mouse", pointerId: 7, button: 0,
    buttons: type === "pointerup" ? 0 : 1, clientX: rect.left + x, clientY: rect.top + y,
  });
  const zoom = (x, y, props = {}) => emit(canvas, "wheel", {
    clientX: rect.left + x, clientY: rect.top + y, deltaY: -1, deltaMode: 1, ...props,
  });
  const grid = () => gpu.drawTransforms.at(-5);
  const gridVertices = () => gpu.drawBindings.at(-5).vertex.vertices;
  const project = ([x, y]) => {
    const transform = grid();
    return [
      (1 + transform[8] + transform[0] * x) * rect.width / 2,
      (1 - transform[9] - transform[5] * y) * rect.height / 2,
    ];
  };
  const assertPoint = (actual, expected) => actual.forEach((value, axis) => {
    assert.ok(Math.abs(value - expected[axis]) < 1e-4, `${actual} should equal ${expected}`);
  });

  assert.deepEqual(gpu.draws.slice(-5), [300, 192, 192, 6, 24].map((count) => ["triangle-list", count]));
  assert.deepEqual(gpu.scissors.slice(-2), [[280, 0, 400, 600], [0, 0, 960, 600]]);
  const initial = grid();
  assert.equal(zoom(540, 270), true, "an unfocused canvas leaves wheel input to the page");
  canvas.focus();
  assert.equal(zoom(100, 300), true, "a margin leaves wheel input to the page");
  assert.equal(zoom(540, 270, { ctrlKey: true }), true, "browser zoom stays available");
  pointer("pointerdown", 100, 300);
  pointer("pointermove", 500, 300);
  pointer("pointerup", 500, 300);
  frame(120);
  assert.deepEqual(grid(), initial);

  pointer("pointerdown", 500, 300);
  pointer("pointermove", 540, 270);
  assert.equal(zoom(540, 270), false, "the focused frame consumes the wheel");
  pointer("pointermove", 560, 260);
  pointer("pointerup", 560, 260);
  frame(140);
  assertPoint(project([30, 0]), [560, 260]);
  assert.ok(Math.abs(grid()[0] / initial[0] - 1.15) < 1e-6);

  pointer("pointerdown", 500, 300);
  emit(window, "blur");
  const moved = grid();
  emit(window, "focus");
  pointer("pointermove", 570, 280);
  pointer("pointerup", -20, 280);
  frame(160);
  assert.deepEqual(grid(), moved);

  pointer("pointerdown", 500, 300);
  frame(170);
  Object.assign(rect, { width: 600, height: 1000, top: -50 });
  window.devicePixelRatio = 1.5;
  emit(document, "scroll");
  emit(window, "resize");
  pointer("pointermove", 530, 320);
  pointer("pointerup", 530, 320);
  frame(180);
  assert.deepEqual(gpu.scissors.slice(-2), [[0, 75, 900, 1350], [0, 0, 900, 1500]]);
  const anchor = project([30, 0]);
  assertPoint(anchor, [420, 440]);
  assert.equal(zoom(...anchor, { deltaY: -40, deltaMode: 0 }), false);
  frame(200);
  assertPoint(project([30, 0]), anchor);
  assert.equal(zoom(300, 25), true, "top margin leaves wheel input to the page");
  const reset = before.querySelector("#orthographic-reset");
  emit(reset, "click");
  frame(220);
  assertPoint(project([0, 0]), [300, 500]);
  assert.ok(Math.abs(grid()[0] - 1 / 300) < 1e-8);

  assert.equal(zoom(330, 400), false);
  emit(canvas, "keydown", { code: "KeyR" });
  emit(canvas, "keyup", { code: "KeyR" });
  frame(240);
  assertPoint(project([0, 0]), [300, 500]);
  assert.ok(Math.abs(grid()[0] - 1 / 300) < 1e-8);

  assert.equal(zoom(330, 400), false);
  frame(260);
  const zoomed = grid();
  Object.assign(rect, { height: 0 });
  emit(window, "resize");
  const passes = gpu.clearColors.length;
  frame(280, "Rendering paused at zero size.");
  assert.equal(gpu.clearColors.length, passes);
  Object.assign(rect, { height: 1000 });
  emit(window, "resize");
  frame(300);
  assert.deepEqual(grid(), zoomed);

  emit(window, "pagehide");
  assert.equal(reset.disabled, true);
  await open(2);
  frame(320);
  assertPoint(project([0, 0]), [300, 500]);
  assert.ok(Math.abs(grid()[0] - 1 / 300) < 1e-8);

  Object.assign(rect, { width: 640, height: 384 });
  window.devicePixelRatio = 1;
  emit(window, "resize");
  canvas.focus();
  assert.equal(zoom(320, 192, { deltaY: 100 }), false);
  frame(340);
  const vertices = gridVertices();
  const xWidth = vertices[30] - vertices[20];
  const yWidth = vertices[1] - vertices[6];
  assertPoint([xWidth * grid()[0] * rect.width / 2, yWidth * grid()[5] * rect.height / 2],
    [1.25, 1.25]);
  assertPoint([(vertices[20] + vertices[30]) / 2, (vertices[1] + vertices[6]) / 2],
    [-1200, -1200]);
  assertPoint([vertices[60] - vertices[20], vertices[41] - vertices[1]], [100, 100]);

  pointer("pointerdown", 320, 192);
  pointer("pointermove", 333, 199);
  pointer("pointerup", 333, 199);
  frame(360);
  assert.equal(gridVertices(), vertices, "panning does not upload the grid again");

  assert.equal(zoom(320, 192, { deltaY: -100 }), false);
  frame(380);
  const zoomedIn = gridVertices();
  assertPoint([zoomedIn[30] - zoomedIn[20], zoomedIn[1] - zoomedIn[6]], [1.25, 1.25]);
}
