import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_PANEL_WIDTH,
  KEYBOARD_PANEL_STEP,
  MIN_PANEL_WIDTH,
  clampPanelWidth,
  setupPanelResize,
} from "../panel-resize.mjs";

function fakeElement(rect = () => ({})) {
  const attributes = new Map();
  const listeners = new Map();
  return {
    attributes,
    style: {
      values: new Map(),
      setProperty(name, value) { this.values.set(name, value); },
      getPropertyValue(name) { return this.values.get(name) ?? ""; },
    },
    getBoundingClientRect: () => rect(),
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    addEventListener(type, listener) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    dispatch(type, event = {}) {
      for (const listener of listeners.get(type) ?? []) {
        listener({
          pointerId: 1, button: 0, clientX: 0, preventDefault() {}, ...event,
        });
      }
    },
    setPointerCapture() {},
  };
}

function setup() {
  let layoutWidth = 1000;
  const layout = fakeElement(() => ({ width: layoutWidth }));
  const resizer = fakeElement(() => ({ width: 12 }));
  const panel = fakeElement(() => ({
    width: Number.parseFloat(layout.style.getPropertyValue("--lesson-panel-width")) || 416,
  }));
  const view = new EventTarget();
  const document = {
    querySelector(selector) {
      return { ".lesson-layout": layout, "#lesson-panel-resizer": resizer, "#lesson-panel": panel }[selector] ?? null;
    },
  };
  setupPanelResize(document, view);
  return {
    layout, resizer, panel, view,
    setLayoutWidth(width) {
      layoutWidth = width;
      view.dispatchEvent(new Event("resize"));
    },
  };
}

test("panel width clamping preserves the minimum canvas width", () => {
  assert.equal(clampPanelWidth(100, 1000, 12), MIN_PANEL_WIDTH);
  assert.equal(clampPanelWidth(900, 1000, 12), 700);
  assert.equal(clampPanelWidth(900, 400, 12), MIN_PANEL_WIDTH);
  assert.equal(clampPanelWidth(416.6, 1000, 12), 417);
});

test("the gallery panel separator supports pointer, keyboard, reset and window resize", () => {
  const { layout, resizer, setLayoutWidth } = setup();
  const width = () => Number.parseFloat(layout.style.getPropertyValue("--lesson-panel-width"));
  assert.equal(layout.style.getPropertyValue("--lesson-panel-width"), "416px");
  assert.equal(resizer.getAttribute("aria-valuemin"), String(MIN_PANEL_WIDTH));
  assert.equal(resizer.getAttribute("aria-valuemax"), "700");
  assert.equal(resizer.getAttribute("aria-valuenow"), "416");

  resizer.dispatch("pointerdown", { clientX: 600 });
  resizer.dispatch("pointermove", { clientX: 500 });
  assert.equal(width(), 516);
  assert.equal(resizer.getAttribute("aria-valuenow"), "516");
  resizer.dispatch("pointermove", { clientX: 0 });
  assert.equal(width(), 700);
  resizer.dispatch("pointerup", { pointerId: 1 });
  resizer.dispatch("pointermove", { clientX: 400 });
  assert.equal(width(), 700, "drag stops after pointerup");

  resizer.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(width(), 700 - KEYBOARD_PANEL_STEP);
  resizer.dispatch("keydown", { key: "ArrowLeft", shiftKey: true });
  assert.equal(width(), Math.min(700, 700 - KEYBOARD_PANEL_STEP + KEYBOARD_PANEL_STEP * 4));
  resizer.dispatch("keydown", { key: "Home" });
  assert.equal(width(), MIN_PANEL_WIDTH);
  resizer.dispatch("keydown", { key: "ArrowLeft", shiftKey: true });
  assert.equal(width(), MIN_PANEL_WIDTH + KEYBOARD_PANEL_STEP * 4);
  resizer.dispatch("keydown", { key: "End" });
  assert.equal(width(), 700);
  resizer.dispatch("keydown", { key: "Enter" });
  assert.equal(width(), 700, "unrelated keys leave the panel width unchanged");

  resizer.dispatch("dblclick");
  assert.equal(width(), DEFAULT_PANEL_WIDTH);

  setLayoutWidth(700);
  assert.equal(width(), 400);
  setLayoutWidth(1000);
  assert.equal(width(), DEFAULT_PANEL_WIDTH);
});

test("gallery includes the panel splitter and the fragment editor wraps without horizontal scroll", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="lesson-panel-resizer"/);
  assert.match(html, /role="separator"/);
  assert.match(html, /aria-orientation="vertical"/);
  assert.match(html, /id="lesson-panel"/);

  const galleryCss = readFileSync(new URL("../gallery.css", import.meta.url), "utf8");
  assert.match(galleryCss, /--lesson-panel-width/);
  assert.match(galleryCss, /\.lesson-panel-resizer/);
  assert.match(galleryCss, /minmax\(0, 1fr\)\s+0\.75rem/);

  const surfaceCss = readFileSync(
    new URL("../../../demos/rust/web/surface.css", import.meta.url),
    "utf8",
  );
  assert.match(surfaceCss, /white-space:\s*pre-wrap/);
  assert.match(surfaceCss, /overflow-wrap:\s*break-word/);
  assert.match(surfaceCss, /overflow-x:\s*hidden/);
  assert.match(surfaceCss, /scrollbar-gutter:\s*stable/);
  const panel = readFileSync(
    new URL("../../../demos/rust/web/lessons/fragment-lab.mjs", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(panel, /wrap="off"/);
  assert.match(panel, /wrap="soft"/);
});
