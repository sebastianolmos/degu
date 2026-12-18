import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import catalog from "../../../demos/shared/catalog.json" with { type: "json" };
import { configureNavigation } from "../navigation.mjs";

test("catalog entries have distinct scene keys and match their roadmap steps", async () => {
  const { steps } = JSON.parse(await readFile(new URL("../../../docs/planning/plan.json", import.meta.url), "utf8"));
  const roadmap = new Map(steps.map((entry) => [entry.step, entry]));
  const keys = catalog.map(({ key }) => key);
  const ids = catalog.map(({ step }) => step);
  assert.equal(new Set(keys).size, catalog.length);
  assert.equal(new Set(ids).size, catalog.length);
  assert.deepEqual(ids, [...ids].sort());
  for (const { key, step, title, tags, clients, description } of catalog) {
    assert.match(key, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    const entry = roadmap.get(step);
    assert.ok(entry, `Missing roadmap step for ${key}`);
    // 001 uses a shorter title in the gallery.
    assert.equal(title, step === "001" ? "Surface clear" : entry.title);
    assert.deepEqual(tags, entry.tags);
    assert.ok(description.trim());
    assert.equal(new Set(clients).size, clients.length);
    assert.ok(clients.length && clients.every((client) => ["rust-native", "rust-wasm", "typescript"].includes(client)));
  }
  assert.ok(!catalog.some(({ step }) => step === "005"), "Isolated consumers has a separate launch path");
});

test("catalog scene links preserve direct URLs, order, active state and default selection", () => {
  class Link {
    attributes = new Map();
    setAttribute(name, value) { this.attributes.set(name, value); }
  }
  function navigate(search) {
    const sceneNav = { replaceChildren(...links) { this.links = links; } };
    const rust = new Link();
    const typescript = new Link();
    const elements = { "#scene-nav": sceneNav, "#rust-mode": rust, "#typescript-mode": typescript };
    const document = { querySelector: (selector) => elements[selector], createElement: () => new Link() };
    const selection = configureNavigation(document, search);
    return { ...selection, links: sceneNav.links, rust, typescript };
  }

  const sceneKeys = [
    "surface-clear", "rgb-triangle", "indexed-quad", "triangle-edges",
    "pivot", "four-clocks", "planar-primitives", "local-world-axes",
  ];
  for (const [mode, client] of [["rust", "rust-wasm"], ["typescript", "typescript"]]) {
    for (const key of sceneKeys) {
      const result = navigate(`?mode=${mode}&scene=${key}`);
      const query = key === "surface-clear" ? "" : `&scene=${key}`;
      assert.equal(result.mode, mode);
      assert.equal(result.scene, key);
      assert.equal(result.rust.href, `?mode=rust${query}`);
      assert.equal(result.typescript.href, `?mode=typescript${query}`);
      assert.equal(result[mode].attributes.get("aria-current"), "page");
      assert.deepEqual(result.links.filter((link) => link.attributes.has("aria-current")).map((link) => link.id),
        [`${key}-scene`]);
      assert.deepEqual(result.links.map((link) => [link.id, link.href, link.textContent]),
        catalog.filter(({ clients }) => clients.includes(client)).map(({ key, title }) => [
          `${key}-scene`, key === "surface-clear" ? `?mode=${mode}` : `?mode=${mode}&scene=${key}`, title,
        ]));
    }
  }
  assert.equal(navigate("").mode, "rust");
  assert.equal(navigate("").scene, "surface-clear");
  assert.equal(navigate("?scene=pivot").scene, "pivot");
  assert.equal(navigate("?mode=typescript").scene, "surface-clear");
  assert.equal(navigate("?mode=typescript&scene=unknown").scene, "surface-clear");
  assert.equal(navigate("?mode=unknown&scene=pivot").mode, "unknown");
});

test("the gallery registry loads a real TypeScript mount for each advertised lesson", async () => {
  const [{ output }] = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: { entry: fileURLToPath(new URL("../typescript-scenes.mjs", import.meta.url)), formats: ["es"] },
      rollupOptions: {
        external: ["@degu-gfx/core"],
        output: {
          inlineDynamicImports: true,
          paths: { "@degu-gfx/core": import.meta.resolve("@degu-gfx/core") },
        },
      },
    },
  });
  const { typescriptScenes } = await import(`data:text/javascript,${encodeURIComponent(output[0].code)}`);
  const keys = catalog.filter(({ clients }) => clients.includes("typescript")).map(({ key }) => key);
  assert.deepEqual(Object.keys(typescriptScenes).sort(), keys.sort());
  for (const key of keys) {
    const target = key === "triangle-edges" ? "indexed-quad" : key;
    const mountName = "mount" + target.split("-").map((word) => word[0].toUpperCase() + word.slice(1)).join("");
    assert.equal((await typescriptScenes[key]()).name, mountName);
  }
  assert.equal(typescriptScenes["triangle-edges"], typescriptScenes["indexed-quad"]);
});
