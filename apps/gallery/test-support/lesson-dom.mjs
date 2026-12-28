export class Element extends EventTarget {
  attributes = new Map();
  children = [];
  textContent = "";
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
}

export function galleryDom() {
  const elements = new Map();
  return {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    createElement: () => new Element(),
  };
}

// Model only the attributes and selectors used by the lesson panels.
class Slot {
  set innerHTML(markup) {
    this.elements = Array.from(markup.matchAll(/<(p|div|select|button|input|output|textarea|pre|label)\b([^>]*)>/g),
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

  descendants() {
    const result = [];
    const stack = [...this.elements];
    while (stack.length) {
      const element = stack.shift();
      result.push(element);
      stack.push(...element.children);
    }
    return result;
  }

  querySelector(selector) {
    return this.descendants().find((element) => element.attributes.get("id") === selector.slice(1)) ?? null;
  }

  querySelectorAll(selector) {
    const attribute = selector.slice(1, -1);
    return this.descendants().filter((element) => element.attributes.has(attribute));
  }
}

export function lessonDom(gpuCanvas) {
  const captures = new Map();
  let failCapture;
  const canvas = Object.assign(new Element(), gpuCanvas, {
    parentElement: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 128, height: 128 }),
    focus() {
      document.activeElement = canvas;
      canvas.dispatchEvent(new Event("focus"));
    },
    setPointerCapture(pointer) {
      if (failCapture?.(pointer)) {
        const error = new Error("No active pointer");
        error.name = "NotFoundError";
        throw error;
      }
      captures.set(pointer, true);
    },
    hasPointerCapture: (pointer) => captures.has(pointer),
    releasePointerCapture(pointer) { captures.delete(pointer); },
  });
  const before = new Slot();
  const after = new Slot();
  const status = new Element();
  const gallery = galleryDom();
  const elements = {
    "#surface": canvas, "#lesson-controls": before, "#lesson-controls-after": after,
    "#status": status,
  };
  globalThis.document = Object.assign(new EventTarget(), {
    querySelector: (selector) => elements[selector] ?? gallery.querySelector(selector),
    createElement: gallery.createElement,
    createTextNode(text) {
      const node = new Element();
      node.textContent = text;
      return node;
    },
    hidden: false,
    activeElement: null,
    hasFocus: () => true,
  });
  globalThis.Window = class Window extends EventTarget {};
  globalThis.window = Object.assign(new Window(), { Window, devicePixelRatio: 1 });
  // Wasm can retain the first window. Resolve the active test's adapter on each mount.
  Object.defineProperty(window, "navigator", { get: () => globalThis.navigator });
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
  return {
    canvas, before, after, status, frames,
    captured: () => [...captures.keys()],
    failCapture(handler) { failCapture = handler; },
  };
}
