import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { beforeEach } from "node:test";
import { mountPanel } from "../../../demos/rust/web/lessons/fragment-lab.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const starterSource = await readFile(
  new URL("../../../demos/shared/shaders/fragment-lab-v1.wgsl", import.meta.url),
  "utf8",
);
const swappedSource = starterSource.replace(
  "mix(amber, turquoise, step(parameters.x, uv.x))",
  "mix(turquoise, amber, step(parameters.x, uv.x))",
);
const brokenSource = starterSource.replace("return vec4f(color, 1.0);", "return vec4f(color, 1.0)");
const ids = ["split", "source", "apply", "starter"];
const examples = [
  {
    id: "waves",
    title: "Concentric waves",
    description: "Split shifts the phase of concentric rings instead of moving a boundary.",
    source: "// example: waves\n@fragment fn fragment_main() -> @location(0) vec4f { return vec4f(1.0); }\n",
  },
  {
    id: "checker",
    title: "Checker divider",
    description: "A bright vertical line follows Split across a checkerboard.",
    source: "// example: checker\n@fragment fn fragment_main() -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, 1.0); }\n",
  },
];

function snap(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) return undefined;
  const snapped = Math.round(value / 0.01) * 0.01;
  if (Math.abs(snapped - value) > 1e-9) return undefined;
  const clean = Math.round(snapped * 1e9) / 1e9;
  return clean === 0 ? 0 : clean;
}

async function setup({ apply } = {}) {
  const { canvas, after, frames, status } = lessonDom({});
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {} } });
  const calls = [];
  const state = {
    split: 0.5,
    splitMin: 0,
    splitMax: 1,
    splitStep: 0.01,
    state: "applied",
    starterSource,
    appliedSource: starterSource,
    diagnostic: null,
  };
  const demo = {
    setSplit(value) {
      const accepted = snap(value);
      if (accepted === undefined) return false;
      state.split = accepted;
      calls.push(["split", accepted]);
      return true;
    },
    applyFragmentSource(source) {
      calls.push(["apply", source]);
      const result = apply ? apply(source, state) : Promise.resolve({ status: "installed" });
      return Promise.resolve(result).then((outcome) => {
        if (outcome.status === "installed") {
          state.appliedSource = source;
          state.state = "applied";
          state.diagnostic = null;
        } else if (outcome.status === "rejected") {
          state.state = "rejected";
          state.diagnostic = outcome.diagnostic;
        }
        return outcome;
      });
    },
    readout: () => ({ ...state }),
    examples: () => examples,
    draw: (...args) => calls.push(["draw", ...args]),
    dispose: () => calls.push("dispose"),
  };
  await mountPanel(async () => demo);
  return {
    canvas, after, status, calls, frames,
    control: (id) => after.querySelector(`#fragment-lab-${id}`),
    frame(time) {
      assert.equal(frames.size, 1);
      const [[id, draw]] = frames;
      frames.delete(id);
      draw(time);
    },
  };
}

test("the fragment panel mirrors split, draft and editing without compiling", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const state = () => control("state").textContent;
  const diagnostic = () => control("diagnostic").textContent;
  const highlight = () => control("highlight");
  const highlightText = () => highlight().children.map(({ textContent }) => textContent).join("");
  const highlightClasses = () => new Set(highlight().children.map(({ className }) => className)
    .filter(Boolean));
  const changeSplit = (value) => {
    control("split").value = String(value);
    control("split").dispatchEvent(new Event("input"));
  };

  assert.match(lesson.canvas.attributes.get("aria-label"), /editable WGSL/i);
  assert.equal(lesson.canvas.attributes.has("tabindex"), false);
  assert.deepEqual(
    [control("split").min, control("split").max, control("split").step],
    ["0", "100", "1"],
  );
  assert.equal(control("split").value, "50");
  assert.equal(control("split-value").textContent, "50%");
  assert.equal(control("source").value, starterSource);
  assert.equal(state(), "Applied · Split 50%");
  assert.equal(diagnostic(), "");
  for (const id of ids) assert.equal(control(id).disabled, false);
  assert.equal(highlightText(), `${starterSource}\n`);
  for (const kind of ["comment", "keyword", "type", "builtin", "function", "variable",
    "attribute", "number", "operator", "punctuation"]) {
    assert.ok(highlightClasses().has(`wgsl-${kind}`), kind);
  }
  assert.equal(highlight().attributes.get("aria-hidden"), "true");

  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);
  assert.equal(lesson.frames.size, 0);

  changeSplit(25);
  assert.equal(state(), "Applied · Split 25%");
  assert.equal(control("split-value").textContent, "25%");
  assert.deepEqual(lesson.calls.at(-1), ["split", 0.25]);
  lesson.frame(120);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);
  assert.equal(lesson.frames.size, 0);

  changeSplit(101);
  assert.equal(control("split").value, "25");
  assert.equal(state(), "Applied · Split 25%");
  lesson.frame(130);

  control("source").value = `${starterSource}\n// draft`;
  control("source").dispatchEvent(new Event("input"));
  assert.equal(state(), "Draft · Split 25%");
  assert.equal(lesson.frames.size, 0, "editing the draft does not schedule a frame");
  assert.equal(lesson.calls.some((call) => call[0] === "apply"), false);
  assert.equal(highlightText(), `${control("source").value}\n`);
  assert.ok(highlightClasses().has("wgsl-comment"));

  control("source").value = starterSource;
  control("source").dispatchEvent(new Event("input"));
  assert.equal(state(), "Applied · Split 25%");
  assert.equal(lesson.frames.size, 0);
  assert.equal(highlightText(), `${starterSource}\n`);

  lesson.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 128 });
  window.dispatchEvent(new Event("resize"));
  lesson.frame(140);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 256, 128]);
});

test("the fragment panel keeps controls available while compiling and recovers from rejection", async () => {
  const requests = [];
  const lesson = await setup({
    apply: (source) => {
      const deferred = Promise.withResolvers();
      requests.push({ source, ...deferred });
      return deferred.promise;
    },
  });
  const control = lesson.control;
  const state = () => control("state").textContent;
  const diagnostic = () => control("diagnostic").textContent;
  const click = (id) => control(id).dispatchEvent(new Event("click"));
  const settle = async () => {
    await new Promise(setImmediate);
    await new Promise(setImmediate);
  };
  const edit = (value) => {
    control("source").value = value;
    control("source").dispatchEvent(new Event("input"));
  };
  const changeSplit = (value) => {
    control("split").value = String(value);
    control("split").dispatchEvent(new Event("input"));
  };

  lesson.frame(50);
  edit(swappedSource);
  assert.equal(state(), "Draft · Split 50%");
  click("apply");
  assert.equal(state(), "Compiling… · Split 50%");
  assert.equal(requests.at(-1).source, swappedSource);
  assert.equal(requests.at(-1).source.includes("mix(turquoise, amber"), true);
  assert.equal(control("split").disabled, false);
  assert.equal(control("source").disabled, false);
  assert.equal(lesson.frames.size, 0);

  changeSplit(75);
  assert.equal(state(), "Compiling… · Split 75%");
  assert.deepEqual(lesson.calls.at(-1), ["split", 0.75]);
  lesson.frame(100);
  assert.deepEqual(lesson.calls.at(-1), ["draw", 128, 128]);
  assert.equal(lesson.frames.size, 0);

  requests.at(-1).resolve({ status: "installed" });
  await settle();
  assert.equal(state(), "Applied · Split 75%");
  assert.equal(diagnostic(), "");
  lesson.frame(120);

  edit(brokenSource);
  assert.equal(state(), "Draft · Split 75%");
  click("apply");
  assert.equal(state(), "Compiling… · Split 75%");
  const broken = requests.at(-1);
  assert.equal(broken.source, brokenSource);
  broken.resolve({
    status: "rejected",
    diagnostic: {
      code: "FRAGMENT_MATERIAL_MODULE_ERROR",
      phase: "module",
      message: "expected `;`",
      location: { line: 8, column: 5 },
    },
  });
  await settle();
  assert.equal(state(), "Rejected · Split 75%");
  assert.equal(
    diagnostic(),
    "FRAGMENT_MATERIAL_MODULE_ERROR (module) at line 8, column 5: expected `;`",
  );
  assert.equal(lesson.frames.size, 0, "rejection keeps the last material without a new draw");

  changeSplit(25);
  assert.equal(state(), "Rejected · Split 25%");
  assert.equal(control("split-value").textContent, "25%");
  assert.deepEqual(lesson.calls.at(-1), ["split", 0.25]);
  lesson.frame(130);
  assert.equal(lesson.frames.size, 0);

  edit(`${brokenSource}\n// still draft`);
  assert.equal(state(), "Draft · Split 25%");
  assert.match(diagnostic(), /expected `;`/);

  edit(starterSource);
  assert.equal(state(), "Draft · Split 25%");
  click("apply");
  assert.equal(state(), "Compiling… · Split 25%");
  requests.at(-1).resolve({ status: "installed" });
  await settle();
  assert.equal(state(), "Applied · Split 25%");
  assert.equal(diagnostic(), "");
  lesson.frame(150);

  edit(swappedSource);
  click("apply");
  assert.equal(state(), "Compiling… · Split 25%");
  const older = requests.at(-1);
  edit(starterSource);
  click("apply");
  assert.equal(requests.at(-1).source, starterSource);
  const newer = requests.at(-1);
  older.resolve({ status: "installed" });
  await settle();
  assert.equal(state(), "Compiling… · Split 25%");
  newer.resolve({
    status: "rejected",
    diagnostic: {
      code: "FRAGMENT_MATERIAL_PIPELINE_ERROR",
      phase: "pipeline",
      message: "pipeline mismatch",
      location: null,
    },
  });
  await settle();
  assert.equal(state(), "Rejected · Split 25%");
  assert.equal(
    diagnostic(),
    "FRAGMENT_MATERIAL_PIPELINE_ERROR (pipeline): pipeline mismatch",
  );

  changeSplit(33);
  assert.deepEqual(lesson.calls.at(-1), ["split", 0.33]);
  lesson.frame(160);
  edit("// changed draft");
  click("starter");
  assert.equal(control("source").value, starterSource);
  assert.equal(requests.at(-1).source, starterSource);
  assert.equal(state(), "Compiling… · Split 33%");
  requests.at(-1).resolve({ status: "installed" });
  await settle();
  assert.equal(state(), "Applied · Split 33%");
  assert.equal(diagnostic(), "");
  lesson.frame(170);
});

test("the fragment panel loads example shaders as drafts with descriptions and no compile", async () => {
  const lesson = await setup();
  const control = lesson.control;
  const example = (id) => lesson.after.querySelector(`#fragment-lab-example-${id}`);
  const state = () => control("state").textContent;
  const description = () => control("example-description").textContent;
  const buttons = lesson.after.querySelectorAll("[aria-pressed]");
  assert.equal(buttons.length, 2);
  assert.equal(example("waves").textContent, "Concentric waves");
  assert.equal(example("checker").textContent, "Checker divider");
  assert.equal(example("waves").attributes.get("aria-pressed"), "false");
  assert.equal(description(), "");
  lesson.frame(100);
  const drawCount = lesson.calls.filter((call) => call[0] === "draw").length;
  const applyCount = lesson.calls.filter((call) => call[0] === "apply").length;

  example("waves").dispatchEvent(new Event("click"));
  assert.equal(control("source").value, examples[0].source);
  assert.equal(state(), "Draft · Split 50%");
  assert.equal(lesson.after.querySelector("#fragment-lab-highlight").children
    .map(({ textContent }) => textContent).join(""), `${examples[0].source}\n`);
  assert.equal(description(), examples[0].description);
  assert.equal(example("waves").attributes.get("aria-pressed"), "true");
  assert.equal(example("checker").attributes.get("aria-pressed"), "false");
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.filter((call) => call[0] === "apply").length, applyCount);
  assert.equal(lesson.calls.filter((call) => call[0] === "draw").length, drawCount);

  example("checker").dispatchEvent(new Event("click"));
  assert.equal(control("source").value, examples[1].source);
  assert.equal(description(), examples[1].description);
  assert.equal(example("waves").attributes.get("aria-pressed"), "false");
  assert.equal(example("checker").attributes.get("aria-pressed"), "true");
  assert.equal(state(), "Draft · Split 50%");

  control("source").value = `${examples[1].source}// edited`;
  control("source").dispatchEvent(new Event("input"));
  assert.equal(state(), "Draft · Split 50%");
  assert.equal(example("checker").attributes.get("aria-pressed"), "false");
  assert.equal(description(), examples[1].description);

  example("waves").dispatchEvent(new Event("click"));
  control("apply").dispatchEvent(new Event("click"));
  assert.equal(state(), "Compiling… · Split 50%");
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(state(), "Applied · Split 50%");
  assert.equal(example("waves").attributes.get("aria-pressed"), "true");

  control("starter").dispatchEvent(new Event("click"));
  assert.equal(control("source").value, starterSource);
  assert.equal(lesson.after.querySelector("#fragment-lab-highlight").children
    .map(({ textContent }) => textContent).join(""), `${starterSource}\n`);
  assert.equal(description(), "");
  assert.equal(example("waves").attributes.get("aria-pressed"), "false");
  assert.equal(example("checker").attributes.get("aria-pressed"), "false");
});

test("the fragment panel disables its editor and ignores late completion after pagehide", async () => {
  const deferred = Promise.withResolvers();
  const lesson = await setup({ apply: () => deferred.promise });
  const control = lesson.control;
  control("source").value = swappedSource;
  control("source").dispatchEvent(new Event("input"));
  control("apply").dispatchEvent(new Event("click"));
  assert.equal(control("state").textContent, "Compiling… · Split 50%");
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.at(-1), "dispose");
  for (const id of ids) assert.equal(control(id).disabled, true);
  for (const button of lesson.after.querySelectorAll("[aria-pressed]")) {
    assert.equal(button.disabled, true);
  }

  deferred.resolve({ status: "installed" });
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(lesson.frames.size, 0);
  assert.equal(lesson.calls.filter((call) => call === "dispose").length, 1);
  assert.equal(lesson.calls.some((call) => call[0] === "draw"), false);
});
