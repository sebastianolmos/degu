// Compare sprite bounds and physical circles with demo-computed contact.
import {
  createCamera2d,
  createView,
  type ColliderOverlay2d,
  type Sprite2d,
  type SpriteImageId,
  type Transform2d,
  type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/collision-circles.json";
import fishUrl from "../../../shared/textures/sprites-and-alpha-fish.png?url&no-inline";

type Contact = "separated" | "tangent" | "overlapping";
type Rgba = readonly [number, number, number, number];
type Rgb = readonly [number, number, number];

const logicalSize: [number, number] = [data.logicalSize[0], data.logicalSize[1]];
const leftCenter: [number, number] = [data.leftCenter[0], data.leftCenter[1]];
const range = data.distanceRange;
const colors = data.colors;

function rgba(value: readonly number[]): Rgba {
  return [value[0], value[1], value[2], value[3]];
}

function rgb(value: readonly number[]): Rgb {
  return [value[0], value[1], value[2]];
}

function compose(first: Transform2d, second: Transform2d): Transform2d {
  const [[a1, b1], [c1, d1], [tx1, ty1]] = first;
  const [[a2, b2], [c2, d2], [tx2, ty2]] = second;
  return [
    [a2 * a1 + c2 * b1, b2 * a1 + d2 * b1],
    [a2 * c1 + c2 * d1, b2 * c1 + d2 * d1],
    [a2 * tx1 + c2 * ty1 + tx2, b2 * tx1 + d2 * ty1 + ty2],
  ];
}

function translation([x, y]: readonly [number, number]): Transform2d {
  return [[1, 0], [0, 1], [x, y]];
}

async function fetchImage(url: string, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  return bytes;
}

export async function mountCollisionCircles(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = colors.background;
  const view = await createView(canvas, [r, g, b, a]);
  let disposed = false;
  let image: SpriteImageId | undefined;
  let state = {
    distance: data.initial.distance,
    spriteBounds: data.initial.spriteBounds,
    collisionCircles: data.initial.collisionCircles,
  };
  const boardColor = rgb(colors.board);
  view.setIndexedMesh({
    colors: [boardColor, boardColor, boardColor, boardColor],
    diagonal: "top-left-to-bottom-right",
  });

  let frameCamera: Awaited<ReturnType<typeof createCamera2d>>;
  try {
    frameCamera = await createCamera2d(logicalSize);
  } catch (error) {
    view.dispose();
    throw error;
  }

  function centers(): [[number, number], [number, number]] {
    return [leftCenter, [leftCenter[0] + state.distance, leftCenter[1]]];
  }

  function radiusSum(): number {
    return data.radii[0] + data.radii[1];
  }

  function contact(): Contact {
    const [left, right] = centers();
    const dx = right[0] - left[0];
    const dy = right[1] - left[1];
    const distanceSquared = dx * dx + dy * dy;
    const threshold = radiusSum() ** 2;
    if (distanceSquared > threshold) return "separated";
    if (distanceSquared < threshold) return "overlapping";
    return "tangent";
  }

  function overlays(): ColliderOverlay2d[] {
    const [left, right] = centers();
    const pair = [left, right] as const;
    const result: ColliderOverlay2d[] = [];
    if (state.collisionCircles) {
      const color = rgba(contact() === "separated" ? colors.separatedDisk : colors.contactDisk);
      for (let index = 0; index < 2; index++) {
        result.push({
          shape: "circle",
          center: pair[index],
          radius: data.radii[index],
          color,
        });
      }
    }
    if (state.spriteBounds) {
      const color = rgba(colors.bounds);
      for (let index = 0; index < 2; index++) {
        result.push({
          shape: "bounds",
          center: pair[index],
          size: [data.spriteSizes[index][0], data.spriteSizes[index][1]],
          color,
        });
      }
    }
    return result;
  }

  function sprites(world: Transform2d): Sprite2d[] {
    if (!image) return [];
    const shared = image;
    const positions = centers();
    return positions.map((center, index): Sprite2d => {
      const [width, height] = data.spriteSizes[index];
      const local: Transform2d = [[width, 0], [0, height], [0, 0]];
      const tint: VertexColor = rgb(colors.tints[index]);
      return {
        image: shared,
        transform: compose(compose(local, translation(center)), world),
        tint,
        flipX: index === 1,
        alpha: "blend",
        filter: "linear",
      };
    });
  }

  function readout() {
    return {
      distance: state.distance,
      radiusSum: radiusSum(),
      contact: contact(),
      spriteBounds: state.spriteBounds,
      collisionCircles: state.collisionCircles,
      distanceMin: range.min,
      distanceMax: range.max,
      distanceStep: range.step,
    };
  }

  return {
    async load(signal: AbortSignal) {
      if (signal.aborted) signal.throwIfAborted();
      if (disposed) throw new Error("The collision-circle scene was disposed.");
      let bytes: Uint8Array;
      try {
        bytes = await fetchImage(fishUrl, signal);
      } catch (cause) {
        if (signal.aborted) throw cause;
        throw new Error("Could not load the fish image.", { cause });
      }
      if (signal.aborted) signal.throwIfAborted();
      if (disposed) throw new Error("The collision-circle scene was disposed.");
      try {
        image = view.registerSpriteImage(bytes);
      } catch (cause) {
        throw new Error("Could not register the fish image.", { cause });
      }
    },
    setDistance(value: number): boolean {
      if (disposed || !Number.isInteger(value) ||
          value < range.min || value > range.max ||
          (value - range.min) % range.step !== 0 ||
          value === state.distance) {
        return false;
      }
      state.distance = value;
      return true;
    },
    setSpriteBounds(visible: boolean): boolean {
      if (disposed || typeof visible !== "boolean" || visible === state.spriteBounds) return false;
      state.spriteBounds = visible;
      return true;
    },
    setCollisionCircles(visible: boolean): boolean {
      if (disposed || typeof visible !== "boolean" || visible === state.collisionCircles) return false;
      state.collisionCircles = visible;
      return true;
    },
    reset() {
      if (disposed) return;
      state = {
        distance: data.initial.distance,
        spriteBounds: data.initial.spriteBounds,
        collisionCircles: data.initial.collisionCircles,
      };
    },
    readout,
    draw(width: number, height: number) {
      if (disposed) return;
      view.resize(width, height);
      const [w, h] = view.drawableSize();
      if (w === 0 || h === 0 || !image) return;
      const frame = frameCamera.frame([w, h], { center: [0, 0], zoom: 1 });
      if (!frame) return;
      try {
        const world = frame.worldToClip;
        view.setSceneClip(frame.clipRect);
        view.setTransform2d(world);
        view.setSprites(sprites(world));
        view.setColliderOverlays2d(world, overlays());
        view.draw();
      } finally {
        frame.dispose();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      image = undefined;
      view.dispose();
    },
  };
}
