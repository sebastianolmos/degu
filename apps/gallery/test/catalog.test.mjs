import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import catalog from "../../../demos/shared/catalog.json" with { type: "json" };
import { configureNavigation } from "../navigation.mjs";
import { mountIndex } from "../lesson-index.mjs";
import { galleryDom } from "../test-support/lesson-dom.mjs";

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

test("direct links preserve the client, scene and roadmap order for adjacent lessons", () => {
  const navigate = (search) => {
    const document = galleryDom();
    return [configureNavigation(document, search), (id) => document.querySelector("#" + id)];
  };
  for (const mode of ["rust", "typescript"]) {
    catalog.forEach(({ key, title }, index) => {
      const [route, element] = navigate(`?mode=${mode}&scene=${key}`);
      assert.deepEqual(route, { view: "lesson", mode, scene: key });
      assert.equal(element("catalog-view").hidden, true);
      assert.equal(element("lesson-view").hidden, false);
      assert.equal(element("lesson-title").textContent, title);
      for (const client of ["rust", "typescript"]) {
        const link = element(`${client}-mode`);
        assert.equal(link.href, key === "surface-clear" ? `?mode=${client}` : `?mode=${client}&scene=${key}`);
        assert.equal(link.attributes.has("aria-current"), mode === client);
        assert.equal(navigate(link.href)[0].scene, key);
      }
      assert.equal(navigate(element("back-to-index").href)[0].view, "index");
      for (const [direction, offset] of [["previous", -1], ["next", 1]]) {
        const link = element(`${direction}-lesson`);
        const neighbor = catalog[index + offset];
        assert.equal(link.hidden, !neighbor);
        if (neighbor) assert.deepEqual(navigate(link.href)[0], { view: "lesson", mode, scene: neighbor.key });
      }
    });
  }
  assert.equal(navigate("")[0].view, "index");
  assert.equal(navigate("?mode=rust")[0].scene, "surface-clear");
  assert.equal(navigate("?scene=pivot")[0].scene, "pivot");
  assert.equal(navigate("?mode=typescript")[0].scene, "surface-clear");
  assert.equal(navigate("?mode=typescript&scene=unknown")[0].scene, "surface-clear");
  assert.equal(navigate("?mode=unknown&scene=pivot")[0].mode, "unknown");
});

test("the index groups catalog lessons and searches title, roadmap ID and topic", () => {
  function open(search) {
    const document = galleryDom();
    const route = configureNavigation(document, search);
    const history = { replaceState(_state, _title, url) { this.url = url; } };
    mountIndex(document, history, route);
    assert.equal(document.querySelector("#catalog-view").hidden, false);
    assert.equal(document.querySelector("#lesson-view").hidden, true);
    const searchInput = document.querySelector("#lesson-search");
    return {
      history,
      query(value) {
        searchInput.value = value;
        searchInput.dispatchEvent(new Event("input"));
      },
      topics: document.querySelector("#topic-nav").children,
      feedback: () => document.querySelector("#search-feedback").textContent,
      groups: () => document.querySelector("#lesson-results").children,
      cards() { return this.groups().flatMap((section) => section.children[1].children); },
    };
  }

  const index = open("?view=index&mode=typescript");
  assert.equal(index.cards().length, catalog.length);
  assert.equal(index.groups().length, 11);
  for (const { step, title, description } of catalog) {
    const [, summary] = index.cards().find(({ children }) => children[0].textContent === `${step} · ${title}`).children;
    assert.equal(summary.textContent, description);
  }
  index.query("RGB TRIANGLE");
  assert.equal(index.feedback(), "1 lesson");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=rgb-triangle");
  index.query("#007");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=four-clocks");
  assert.equal(open(index.history.url).cards()[0].children[0].href, "?mode=typescript&scene=four-clocks");
  index.query("");
  const inputTopic = index.topics.find((link) => link.textContent === "Input and focus");
  assert.deepEqual(open(inputTopic.href).cards().map(({ children }) => children[0].href),
    ["?mode=typescript&scene=input-recovery", "?mode=typescript&scene=concurrent-touches"]);
  const cameraTopic = index.topics.find((link) => link.textContent === "Cameras");
  assert.deepEqual(open(cameraTopic.href).cards().map(({ children }) => children[0].href),
    ["?mode=typescript&scene=orthographic-view"]);
  const controlsTopic = index.topics.find((link) => link.textContent === "Interactive controls");
  assert.deepEqual(open(controlsTopic.href).cards().map(({ children }) => children[0].href),
    ["?mode=typescript&scene=minimal-inspector", "?mode=typescript&scene=fragment-lab"]);
  const texturesTopic = index.topics.find((link) => link.textContent === "Textures and resources");
  assert.deepEqual(open(texturesTopic.href).cards().map(({ children }) => children[0].href),
    ["?mode=typescript&scene=texture-sampling"]);
  index.query("#014");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=texture-sampling");
  index.query("#015");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=sprites-and-alpha");
  const alphaTopic = index.topics.find((link) => link.textContent === "Sprites and transparency");
  assert.deepEqual(open(alphaTopic.href).cards().map(({ children }) => children[0].href),
    ["?mode=typescript&scene=sprites-and-alpha"]);
  index.query("#016");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=scene-tree");
  index.query("#017");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=moon-orbit");
  index.query("#018");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=two-samplers");
  index.query("#019");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=water-on-a-quad");
  index.query("#020");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=fragment-lab");
  index.query("#021");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=atlas-playback");
  index.query("#022");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=scrolling-layers");
  index.query("#023");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=collision-circles");
  index.query("#024");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=grayscale-transition");
  index.query("#025");
  assert.equal(index.cards()[0].children[0].href, "?mode=typescript&scene=concurrent-touches");
  index.query("");
  const otherTopic = index.topics.find((link) => link.textContent === "Other lessons");
  assert.deepEqual(open(otherTopic.href).cards().map(({ children }) => children[0].href),
    ["?mode=typescript&scene=two-samplers", "?mode=typescript&scene=water-on-a-quad",
      "?mode=typescript&scene=atlas-playback", "?mode=typescript&scene=grayscale-transition"]);
  index.query("animation");
  assert.equal(index.feedback(), "6 lessons");
  const topic = index.topics.find((link) => link.textContent === "Transforms and animation");
  const filtered = open(topic.href);
  assert.equal(filtered.groups().length, 1);
  assert.equal(filtered.topics.find((link) => link.href === topic.href).attributes.get("aria-current"), "page");
  filtered.query("triangle");
  assert.equal(filtered.cards().length, 0);
  assert.match(filtered.feedback(), /No lessons match/);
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

test("production gallery keeps its navigation and assets under a deployment subpath", async () => {
  const { output } = await build({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    base: "./",
    logLevel: "silent",
    build: { write: false },
  });
  const base = new URL("https://example.test/degu/gallery/");
  const names = new Set(output.map(({ fileName }) => fileName));
  const checkAsset = (path, location = base) => {
    const url = new URL(path, location);
    assert.ok(url.href.startsWith(base.href), url.href);
    assert.ok(names.has(url.href.slice(base.href.length)), url.href);
  };
  const html = String(output.find(({ fileName }) => fileName === "index.html").source);
  for (const [, path] of html.matchAll(/(?:src|href)="([^"?][^"]*)"/g)) checkAsset(path);
  const css = output.filter(({ fileName }) => fileName.endsWith(".css"))
    .map(({ source }) => String(source)).join("\n");
  assert.equal((css.match(
    /concurrent-touches-surface canvas\[data-gamepad-visible\]\s*\{\s*touch-action:\s*none/g,
  ) ?? []).length, 1,
  "only the visible concurrent-touches canvas disables touch gestures");

  const wasm = new Set();
  const imagePaths = new Map();
  for (const { type, fileName, imports, dynamicImports, code } of output) {
    if (type !== "chunk") continue;
    for (const dependency of [...imports, ...dynamicImports]) checkAsset(dependency);
    for (const [, path] of code.matchAll(/new URL\("([^"]+\.wasm)",\s*import\.meta\.url\)/g)) {
      checkAsset(path, new URL(fileName, base));
      wasm.add(path);
    }
    for (const [, path, name, ext] of code.matchAll(/new URL\("([^"]*(texture-sampling|sprites-and-alpha-(?:ground|fish)|two-samplers-(?:a|b)|water-on-a-quad-(?:color|noise)|atlas-playback-(?:degu-0[1-6]|degu|sprout)|scrolling-layers-(?:far|middle|near|indicator))-[^"]+\.(png|jpg))",\s*import\.meta\.url\)/g)) {
      const location = new URL(fileName, base);
      checkAsset(path, location);
      imagePaths.set(`${name}.${ext}`, new URL(path, location).href.slice(base.href.length));
    }
  }
  assert.equal(wasm.size, 2);
  // The collision-circles lesson reuses sprites-and-alpha-fish.png under the deployment base.
  assert.ok(imagePaths.has("sprites-and-alpha-fish.png"));
  for (const name of [
    "texture-sampling.png", "texture-sampling.jpg",
    "sprites-and-alpha-ground.png", "sprites-and-alpha-fish.png",
    "two-samplers-a.png", "two-samplers-b.png",
    "water-on-a-quad-color.png", "water-on-a-quad-noise.png",
    "atlas-playback-degu.png", "atlas-playback-sprout.png",
    "atlas-playback-degu-01.png", "atlas-playback-degu-02.png",
    "atlas-playback-degu-03.png", "atlas-playback-degu-04.png",
    "atlas-playback-degu-05.png", "atlas-playback-degu-06.png",
    "scrolling-layers-far.png", "scrolling-layers-middle.png",
    "scrolling-layers-near.png", "scrolling-layers-indicator.png",
  ]) {
    const asset = output.find(({ fileName }) => fileName === imagePaths.get(name));
    assert.equal(asset?.type, "asset", `Missing deployed ${name}`);
    const original = await readFile(new URL(`../../../demos/shared/textures/${name}`, import.meta.url));
    assert.deepEqual(Buffer.from(asset.source), original);
  }

  const document = galleryDom();
  configureNavigation(document, "?mode=rust&scene=planar-primitives");
  for (const id of ["back-to-index", "typescript-mode", "previous-lesson", "next-lesson"]) {
    const url = new URL(document.querySelector(`#${id}`).href, base);
    assert.equal(url.pathname, base.pathname);
  }
});
