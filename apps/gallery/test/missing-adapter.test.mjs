import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { mountRustDemo } from "../../../demos/rust/web/rust-demo.mjs";

test("both web clients report a missing adapter without starting rendering", async () => {
  let adapterRequests = 0;
  const canvas = {
    parentElement: { classList: new Set() },
    getContext(kind) {
      assert.equal(kind, "webgpu");
      return {};
    },
  };
  const elements = {
    "#surface": canvas,
    "#toggle": { disabled: true },
    "#extent": { disabled: true },
    "#extent-control": { hidden: false },
    "#status": { textContent: "" },
    "#geometry": { disabled: true },
    "#triangle-controls": { hidden: true },
    "#quad-controls": { hidden: true },
    "#quad-lesson": { hidden: true },
    "#edges-lesson": { hidden: true },
    "#display-control": { hidden: true },
    "#triangle-display": { disabled: true },
    "#quad-geometry": { disabled: true },
    "#diagonal": { disabled: true },
    "#invalid-index": { disabled: true },
    "#pivot-controls": { hidden: true },
    "#pivot-lesson": { hidden: true },
    "#pivot-pause": { disabled: true },
    "#pivot-order": { disabled: true },
    "#pivot-display": { disabled: true },
    "#four-clocks-lesson": { hidden: true },
    "#four-clocks-controls": { hidden: true },
    "#clock-display": { disabled: true },
    h1: { textContent: "" },
  };
  const vertices = Array.from({ length: 3 }, () => ({ disabled: true }));
  const directions = Array.from({ length: 4 }, () => ({ disabled: true }));
  const clocks = Array.from({ length: 4 }, () => ({ disabled: true }));
  canvas.setAttribute = () => {};

  // Supply the browser APIs used before adapter selection. Both Wasm modules are real.
  globalThis.Window = class Window {};
  globalThis.document = {
    querySelector: (selector) => elements[selector],
    querySelectorAll: (selector) => {
      if (selector === "[data-pivot-move]") return directions;
      if (selector === "[data-clock-pause]") return clocks;
      assert.equal(selector, "[data-vertex]");
      return vertices;
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      gpu: {
        async requestAdapter() {
          adapterRequests += 1;
          return null;
        },
      },
    },
  });
  globalThis.fetch = async (url) => new Response(await readFile(url), {
    headers: { "Content-Type": "application/wasm" },
  });

  const { mountSurfaceControls } = await import("../../../demos/rust/web/surface-controls.mjs");
  const mountTypeScript = (element) => createView(element, [0, 0, 1, 1]);
  await assert.rejects(() => mountTypeScript(canvas), (error) => {
    assert.ok(error instanceof DeguError);
    assert.equal(error.code, "GPU_UNAVAILABLE");
    return true;
  });

  for (const scene of ["surface-clear", "rgb-triangle", "indexed-quad", "triangle-edges", "pivot", "four-clocks"]) {
    for (const mount of [(element) => mountRustDemo(element, scene), mountTypeScript]) {
      elements["#status"].textContent = "";
      await mountSurfaceControls(mount, scene);
      assert.match(elements["#status"].textContent, /^Could not start the demo\..*compatible graphics adapter/);
      assert.match(elements["#status"].textContent, /Enable hardware acceleration.*reload/);
      assert.equal(elements["#toggle"].disabled, true);
      assert.equal(elements["#extent"].disabled, true);
      if (scene === "rgb-triangle") {
        assert.equal(elements["#triangle-controls"].hidden, false);
        assert.equal(elements["#geometry"].disabled, true);
        assert.ok(vertices.every((vertex) => vertex.disabled));
      }
      if (scene === "indexed-quad" || scene === "triangle-edges") {
        assert.equal(elements["#quad-controls"].hidden, false);
        for (const control of ["#quad-geometry", "#diagonal", "#invalid-index"]) {
          assert.equal(elements[control].disabled, true);
        }
      }
      if (scene === "triangle-edges") {
        assert.equal(elements["#edges-lesson"].hidden, false);
        assert.equal(elements["#display-control"].hidden, false);
        assert.equal(elements["#triangle-display"].disabled, true);
      }
      if (scene === "pivot") {
        assert.equal(elements["#pivot-controls"].hidden, false);
        assert.equal(elements["#pivot-pause"].disabled, true);
        assert.equal(elements["#pivot-order"].disabled, true);
        assert.equal(elements["#pivot-display"].disabled, true);
        assert.equal(elements["#extent-control"].hidden, true);
        assert.ok(directions.every((button) => button.disabled));
      }
      if (scene === "four-clocks") {
        assert.equal(elements["#four-clocks-controls"].hidden, false);
        assert.equal(elements["#extent-control"].hidden, true);
        assert.equal(elements["#clock-display"].disabled, true);
        assert.ok(clocks.every((button) => button.disabled));
      }
      assert.equal(canvas.parentElement.classList.has("square-surface"), scene !== "surface-clear");
    }
  }
  assert.equal(adapterRequests, 13);
});
