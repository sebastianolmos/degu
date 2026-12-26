// Two sRGB images share one mesh and UVs while each slot keeps its own sampler.
import {
  createInput, createView,
  type CanvasMetrics, type InputEvent, type InputPoint, type TexturePairParameters,
  type TextureSampling, type TexturedMesh, type Transform2d,
} from "@degu-gfx/core";
import data from "../../../shared/two-samplers.json";
import imageAUrl from "../../../shared/textures/two-samplers-a.png?url&no-inline";
import imageBUrl from "../../../shared/textures/two-samplers-b.png?url&no-inline";

type Mode = "split" | "blend";
type Filter = "nearest" | "linear";
interface Layout {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const mesh: TexturedMesh = {
  vertices: data.positions.map(([x, y], index) => ({
    position: [x, y],
    uv: [data.uv[index][0], data.uv[index][1]],
  })),
  indices: data.indices,
};

async function fetchImage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  return bytes;
}

async function fetchPair(signal: AbortSignal): Promise<readonly [Uint8Array, Uint8Array]> {
  const linked = new AbortController();
  const abort = () => linked.abort();
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  try {
    const [a, b] = await Promise.all([
      fetchImage(imageAUrl, linked.signal),
      fetchImage(imageBUrl, linked.signal),
    ]);
    linked.signal.throwIfAborted();
    return [a, b];
  } catch (cause) {
    linked.abort();
    throw cause;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

function layoutFor(width: number, height: number, factor: number): Layout | undefined {
  if (width === 0 || height === 0) return undefined;
  const shortest = Math.min(width, height);
  const side = Math.min(shortest, Math.max(1, Math.round(shortest * factor)));
  return {
    left: Math.floor((width - side) / 2),
    top: Math.floor((height - side) / 2),
    width: side,
    height: side,
  };
}

function sameLayout(a: Layout | undefined, b: Layout | undefined) {
  if (a === b) return true;
  return !!a && !!b && a.left === b.left && a.top === b.top &&
    a.width === b.width && a.height === b.height;
}

function fitTransform(layout: Layout, width: number, height: number): Transform2d {
  return [
    [layout.width / width, 0],
    [0, layout.height / height],
    [
      (2 * layout.left + layout.width - width) / width,
      (height - 2 * layout.top - layout.height) / height,
    ],
  ];
}

function sampling(filter: Filter): TextureSampling {
  return { address: "clamp", filter };
}

export async function mountTwoSamplers(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let input;
  try {
    input = await createInput();
  } catch (error) {
    view.dispose();
    throw error;
  }
  const state = input;
  let mode: Mode = data.initial.mode === "blend" ? "blend" : "split";
  let splitFraction = data.initial.split;
  let blendWeight = data.initial.blend;
  let filterA: Filter = data.initial.filterA === "linear" ? "linear" : "nearest";
  let filterB: Filter = data.initial.filterB === "linear" ? "linear" : "nearest";
  let layout: Layout | undefined;
  let dragging = false;
  let ready = false;

  function updateLayout(width: number, height: number) {
    const next = layoutFor(width, height, data.frameFactor);
    if (!sameLayout(layout, next)) {
      layout = next;
      dragging = false;
    }
  }

  function splitColumn() {
    if (!layout) return 0;
    return Math.min(layout.width, Math.max(0, Math.round(splitFraction * layout.width)));
  }

  function setSplitX(x: number) {
    if (!layout) return;
    const left = layout.left;
    const clamped = Math.min(left + layout.width, Math.max(left, x));
    splitFraction = (clamped - left) / layout.width;
  }

  function inside([x, y]: InputPoint) {
    return !!layout && x >= layout.left && x < layout.left + layout.width &&
      y >= layout.top && y < layout.top + layout.height;
  }

  function applyInput(event: InputEvent) {
    switch (event.type) {
      case "focus":
        if (!event.focused) dragging = false;
        break;
      case "cancel":
      case "pointer-left":
        dragging = false;
        break;
      case "primary":
        if (mode !== "split") break;
        if (event.down) {
          if (inside(event.position)) {
            dragging = true;
            setSplitX(event.position[0]);
          }
        } else if (dragging) {
          setSplitX(event.position[0]);
          dragging = false;
        }
        break;
      case "pointer-moved":
        if (dragging && mode === "split") setSplitX(event.position[0]);
        break;
    }
  }

  function parameters(): TexturePairParameters {
    return mode === "split"
      ? { mode: "split", x: (layout?.left ?? 0) + splitColumn() }
      : { mode: "blend", weight: blendWeight };
  }

  function clearDragForModeChange(next: Mode) {
    if (mode !== next) dragging = false;
    mode = next;
  }

  return {
    input: {
      push: (event: InputEvent) => state.push(event),
      resetPointer: () => state.resetPointer(),
      canvasPosition: (client: InputPoint, metrics: CanvasMetrics) =>
        state.canvasPosition(client, metrics),
      resize(width: number, height: number) {
        view.resize(width, height);
        return view.drawableSize();
      },
    },
    async load(signal: AbortSignal) {
      let pair: readonly [Uint8Array, Uint8Array];
      try {
        pair = await fetchPair(signal);
      } catch (cause) {
        if (signal.aborted) throw cause;
        throw new Error("Could not load the two-sampler textures.", { cause });
      }
      if (signal.aborted) signal.throwIfAborted();
      try {
        view.setTexturePairMesh(mesh, pair[0], pair[1]);
        ready = true;
      } catch (cause) {
        throw new Error("Could not apply the two-sampler textures.", { cause });
      }
    },
    setMode(next: Mode) {
      if (next !== "split" && next !== "blend") return false;
      clearDragForModeChange(next);
      return true;
    },
    setSplitColumn(column: number) {
      if (!layout || !Number.isFinite(column) || !Number.isInteger(column) ||
          column < 0 || column > layout.width) {
        return false;
      }
      splitFraction = column / layout.width;
      return true;
    },
    setBlendWeight(weight: number) {
      if (!Number.isFinite(weight) || weight < 0 || weight > 1) return false;
      blendWeight = weight === 0 ? 0 : weight;
      return true;
    },
    setFilterA(linear: boolean) {
      filterA = linear ? "linear" : "nearest";
    },
    setFilterB(linear: boolean) {
      filterB = linear ? "linear" : "nearest";
    },
    reset() {
      mode = data.initial.mode === "blend" ? "blend" : "split";
      splitFraction = data.initial.split;
      blendWeight = data.initial.blend;
      filterA = data.initial.filterA === "linear" ? "linear" : "nearest";
      filterB = data.initial.filterB === "linear" ? "linear" : "nearest";
      dragging = false;
    },
    readout() {
      return {
        mode,
        splitColumn: splitColumn(),
        quadWidth: layout?.width ?? 0,
        blendWeight,
        filterA,
        filterB,
      };
    },
    draw(width: number, height: number) {
      view.resize(width, height);
      const [w, h] = view.drawableSize();
      updateLayout(w, h);
      for (const event of state.read().changes) applyInput(event);
      if (!ready || w === 0 || h === 0 || !layout) return;
      view.setTransform2d(fitTransform(layout, w, h));
      view.setTexturePairSampling("a", sampling(filterA));
      view.setTexturePairSampling("b", sampling(filterB));
      view.setTexturePairParameters(parameters());
      view.draw();
    },
    dispose() {
      state.dispose();
      view.dispose();
    },
  };
}
