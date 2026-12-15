import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import { mountRustDemo } from "../../../demos/rust/web/rust-demo.mjs";

test("both web clients report a missing adapter without starting rendering", async () => {
  let adapterRequests = 0;
  const canvas = {
    getContext(kind) {
      assert.equal(kind, "webgpu");
      return {};
    },
  };
  const elements = {
    "#surface": canvas,
    "#toggle": { disabled: true },
    "#extent": { disabled: true },
    "#status": { textContent: "" },
  };

  // Supply the browser APIs used before adapter selection. Both Wasm modules are real.
  globalThis.Window = class Window {};
  globalThis.document = { querySelector: (selector) => elements[selector] };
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

  for (const mount of [mountRustDemo, mountTypeScript]) {
    elements["#status"].textContent = "";
    await mountSurfaceControls(mount);
    assert.match(elements["#status"].textContent, /^Could not start the demo\..*compatible graphics adapter/);
    assert.match(elements["#status"].textContent, /Enable hardware acceleration.*reload/);
    assert.equal(elements["#toggle"].disabled, true);
    assert.equal(elements["#extent"].disabled, true);
  }
  assert.equal(adapterRequests, 3);
});
