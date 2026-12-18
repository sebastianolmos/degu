import type { CanvasView } from "#degu-web";

/** Linear RGBA components in the range [0, 1]. */
export type ClearColor = readonly [number, number, number, number];

/** Linear RGB components in [0, 1]. */
export type VertexColor = readonly [number, number, number];
export interface TriangleVertex {
  readonly position: readonly [number, number];
  readonly color: VertexColor;
}
export type Triangle =
  | { readonly colors: readonly [VertexColor, VertexColor, VertexColor] }
  | { readonly vertices: readonly [TriangleVertex, TriangleVertex, TriangleVertex] };

export type DeguErrorCode =
  | "GPU_UNAVAILABLE"
  | "SURFACE_ERROR"
  | "DEVICE_LOST"
  | "INVALID_CLEAR_COLOR"
  | "INVALID_TRIANGLE"
  | "INVALID_SIZE"
  | "VIEW_DISPOSED";

export class DeguError extends Error {
  constructor(readonly code: DeguErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DeguError";
  }
}

export interface View {
  setClearColor(color: ClearColor): void;
  /** Set physical pixel dimensions. Either zero dimension suspends frame acquisition. */
  resize(width: number, height: number): void;
  draw(): void;
  dispose(): void;
}

export interface TriangleView extends View {
  /** Replace the triangle. Primitive colors are ordered top, bottom-left, bottom-right. */
  setTriangle(triangle: Triangle): void;
}

let bridgeReady: Promise<typeof import("#degu-web")> | undefined;

function normalizeError(cause: unknown, fallback: DeguErrorCode): DeguError {
  if (cause instanceof DeguError) return cause;
  const code = cause instanceof Error && "code" in cause ? cause.code : undefined;
  const message = cause instanceof Error ? cause.message : String(cause);
  switch (code) {
    case "GPU_UNAVAILABLE":
    case "SURFACE_ERROR":
    case "DEVICE_LOST":
    case "INVALID_CLEAR_COLOR":
    case "INVALID_TRIANGLE":
      return new DeguError(code, message, { cause });
    default:
      return new DeguError(fallback, message, { cause });
  }
}

function loadBridge() {
  bridgeReady ??= import("#degu-web").then(async (module) => {
    await module.default();
    return module;
  }).catch((cause: unknown) => {
    bridgeReady = undefined;
    throw normalizeError(cause, "GPU_UNAVAILABLE");
  });
  return bridgeReady;
}

function validateColor(color: ClearColor): void {
  if (!Array.isArray(color) || color.length !== 4 ||
      ![...color].every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 1)) {
    throw new DeguError("INVALID_CLEAR_COLOR", "Provide four finite RGBA components between 0 and 1.");
  }
}

function isExtent(dimension: number): boolean {
  return Number.isInteger(dimension) && dimension >= 0 && dimension <= 0xffffffff;
}

function isTuple(values: unknown, length: number, valid: (value: number) => boolean): values is number[] {
  return Array.isArray(values) && values.length === length &&
    [...values].every((value) => typeof value === "number" && valid(value));
}

function validateTriangle(triangle: Triangle): void {
  const isColor = (value: unknown) => isTuple(value, 3, (channel) => channel >= 0 && channel <= 1);
  if (triangle && typeof triangle === "object") {
    if ("colors" in triangle) {
      if (Array.isArray(triangle.colors) && triangle.colors.length === 3 &&
          [...triangle.colors].every(isColor)) return;
    } else if (Array.isArray(triangle.vertices) && triangle.vertices.length === 3 &&
        [...triangle.vertices].every((vertex) => vertex &&
          isTuple(vertex.position, 2, (value) => Number.isFinite(Math.fround(value))) &&
          isColor(vertex.color))) return;
  }
  throw new DeguError("INVALID_TRIANGLE", "Provide three RGB colors in [0, 1], with three finite float32 XY positions for explicit vertices.");
}

/** Create an empty view on a WebGPU canvas. The host schedules draws and owns the canvas. */
export async function createView(canvas: HTMLCanvasElement, clearColor: ClearColor): Promise<TriangleView> {
  validateColor(clearColor);
  const initialColor: ClearColor = [...clearColor];
  if (!globalThis.navigator || !("gpu" in navigator) || !navigator.gpu) {
    throw new DeguError("GPU_UNAVAILABLE", "Use a WebGPU-capable browser on localhost or HTTPS.");
  }

  let view: CanvasView | undefined;
  try {
    const { CanvasView } = await loadBridge();
    view = await CanvasView.mount(canvas);
    view.set_clear_color(...initialColor);
  } catch (cause) {
    view?.free();
    throw normalizeError(cause, "SURFACE_ERROR");
  }

  function withView(operation: (mounted: CanvasView) => void): void {
    if (!view) throw new DeguError("VIEW_DISPOSED", "The canvas view was disposed.");
    try {
      operation(view);
    } catch (cause) {
      throw normalizeError(cause, "SURFACE_ERROR");
    }
  }

  return {
    setTriangle(triangle) {
      withView((mounted) => {
        validateTriangle(triangle);
        if ("colors" in triangle) {
          mounted.set_triangle(Float32Array.from(triangle.colors.flat()));
        } else {
          mounted.set_triangle(
            Float32Array.from(triangle.vertices.flatMap((vertex) => vertex.color)),
            Float32Array.from(triangle.vertices.flatMap((vertex) => vertex.position)),
          );
        }
      });
    },
    setClearColor(color) {
      withView((mounted) => {
        validateColor(color);
        mounted.set_clear_color(...color);
      });
    },
    resize(width, height) {
      withView((mounted) => {
        if (!isExtent(width) || !isExtent(height)) {
          throw new DeguError("INVALID_SIZE", "Provide nonnegative integer pixel dimensions within the u32 range.");
        }
        mounted.resize(width, height);
      });
    },
    draw() {
      withView((mounted) => mounted.draw());
    },
    dispose() {
      const mounted = view;
      view = undefined;
      mounted?.free();
    },
  };
}
