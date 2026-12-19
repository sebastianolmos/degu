class Element extends EventTarget {
  attributes = new Map();
  textContent = "";
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
}

// Model only the attributes and selectors used by the lesson panels.
class Slot {
  set innerHTML(markup) {
    this.elements = Array.from(markup.matchAll(/<(p|div|select|button|input|output)\b([^>]*)>/g),
      ({ 0: opening, 1: tag, 2: attributes, index }) => {
        const element = new Element();
        for (const [, name, value] of attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
          element.setAttribute(name, value ?? "");
        }
        element.disabled = element.attributes.has("disabled");
        element.value = element.attributes.get("value") ?? "";
        if (tag === "select") {
          const options = markup.slice(index + opening.length, markup.indexOf("</select>", index));
          const selected = options.match(/<option value="([^"]+)" selected>/);
          element.value = (selected ?? options.match(/<option value="([^"]+)"/))?.[1] ?? "";
        }
        return element;
      });
  }

  querySelector(selector) {
    return this.elements.find((element) => element.attributes.get("id") === selector.slice(1)) ?? null;
  }

  querySelectorAll(selector) {
    return this.elements.filter((element) => element.attributes.has(selector.slice(1, -1)));
  }
}

export function lessonDom(gpuCanvas) {
  const canvas = Object.assign(new Element(), gpuCanvas, {
    parentElement: {},
    getBoundingClientRect: () => ({ width: 128, height: 128 }),
  });
  const before = new Slot();
  const after = new Slot();
  const status = new Element();
  const sceneNav = { replaceChildren(...links) { this.links = links; } };
  const elements = {
    "#surface": canvas, "#lesson-controls": before, "#lesson-controls-after": after,
    "#status": status, "#scene-nav": sceneNav,
    "#rust-mode": new Element(), "#typescript-mode": new Element(), h1: new Element(),
  };
  globalThis.document = Object.assign(new EventTarget(), {
    querySelector: (selector) => elements[selector],
    createElement: () => new Element(),
    hidden: false,
  });
  globalThis.Window = class Window extends EventTarget {};
  globalThis.window = Object.assign(new Window(), { Window, navigator, devicePixelRatio: 1 });
  const frames = new Map();
  let next = 0;
  globalThis.requestAnimationFrame = (draw) => {
    frames.set(++next, draw);
    return next;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  return { canvas, before, after, status, frames };
}
