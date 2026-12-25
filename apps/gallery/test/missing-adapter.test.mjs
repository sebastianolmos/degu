import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createView, DeguError } from "@degu-gfx/core";
import catalog from "../../../demos/shared/catalog.json" with { type: "json" };
import { mountDemoPage } from "../../../demos/rust/web/demo-page.mjs";
import { mountRustDemo } from "../../../demos/rust/web/rust-demo.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";

test("both web clients report a missing adapter without starting rendering", async () => {
  let adapterRequests = 0;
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
  const { canvas, before, after, status, frames } = lessonDom({
    getContext(kind) {
      assert.equal(kind, "webgpu");
      return {};
    },
  });
  globalThis.fetch = async (url) => new Response(await readFile(url), {
    headers: { "Content-Type": "application/wasm" },
  });

  const mountTypeScript = (element) => createView(element, [0, 0, 1, 1]);
  await assert.rejects(() => mountTypeScript(canvas), (error) => {
    assert.ok(error instanceof DeguError);
    assert.equal(error.code, "GPU_UNAVAILABLE");
    return true;
  });

  const browserLessons = catalog.filter(({ clients }) => clients.includes("rust-wasm"));
  for (const { key } of browserLessons) {
    for (const mount of [mountRustDemo, mountTypeScript]) {
      await mountDemoPage(mount, key);
      assert.match(status.textContent, /^Could not start the demo\..*compatible graphics adapter/);
      assert.match(status.textContent, /Enable hardware acceleration.*reload/);
      const controls = [before, after].flatMap((slot) => slot.elements).filter((element) =>
        element.attributes.has("disabled"));
      if (key === "input-recovery") {
        assert.equal(controls.length, 0, key);
        assert.equal(before.querySelector("#input-recovery-state").textContent, "");
        assert.equal(canvas.hasPointerCapture(7), false);
      } else {
        assert.ok(controls.length > 0, key);
      }
      assert.ok(controls.every((control) => control.disabled), key);
      assert.equal(frames.size, 0);
    }
  }
  assert.equal(adapterRequests, 1 + browserLessons.length * 2);
});
