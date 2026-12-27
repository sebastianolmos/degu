// Recycle three horizontal layers, interleave two actors and anchor indicators.
import {
  createCamera2d, createSceneTree2d, createTimeStepper, createView,
  type CameraFrame2d, type PixelRect, type SceneTree2d, type Sprite2d, type SpriteImageId,
  type TimeStepper as SimulationClock, type Transform2d,
} from "@degu-gfx/core";
import data from "../../../shared/scrolling-layers.json";
import farUrl from "../../../shared/textures/scrolling-layers-far.png?url&no-inline";
import middleUrl from "../../../shared/textures/scrolling-layers-middle.png?url&no-inline";
import nearUrl from "../../../shared/textures/scrolling-layers-near.png?url&no-inline";
import indicatorUrl from "../../../shared/textures/scrolling-layers-indicator.png?url&no-inline";
import atlasUrl from "../../../shared/textures/atlas-playback-degu.png?url&no-inline";

type DirectionId = "left" | "right";
type Rect = [number, number, number, number];

const FRAME_COUNT = 6;
const LAYER_COUNT = 3;
const ACTOR_COUNT = 2;
const identity: Transform2d = [[1, 0], [0, 1], [0, 0]];

interface FetchedImages {
  far: Uint8Array;
  middle: Uint8Array;
  near: Uint8Array;
  indicator: Uint8Array;
  atlas: Uint8Array;
}

function positiveMod(value: number, period: number): number {
  return value - Math.floor(value / period) * period;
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

function pixelRectTransform(
  [left, top, right, bottom]: Rect,
  [width, height]: readonly [number, number],
): Transform2d {
  const x0 = 2 * left / width - 1;
  const x1 = 2 * right / width - 1;
  const yTop = 1 - 2 * top / height;
  const yBottom = 1 - 2 * bottom / height;
  return [
    [x1 - x0, 0],
    [0, yTop - yBottom],
    [(x0 + x1) * 0.5, (yTop + yBottom) * 0.5],
  ];
}

function pixelEdge(value: number): number {
  return Math.floor(value + 0.5);
}

function layerCopies(phase: number, frame: CameraFrame2d): Rect[] {
  const clip = frame.clipRect;
  const clipLeft = clip.origin[0];
  const clipRight = clipLeft + clip.size[0];
  const logicalWidth = data.logicalSize[0];
  const tileWidth = data.tile.width;
  const base = Math.floor((-logicalWidth * 0.5 + phase) / tileWidth);
  const copies: Rect[] = [];
  let previous: number | undefined;
  for (let k = base - 1; k <= base + 3; k++) {
    const worldX = k * tileWidth - phase;
    const edge = pixelEdge(frame.worldToPixel([worldX, 0])[0]);
    if (previous !== undefined) {
      const visible = Math.min(edge, clipRight) - Math.max(previous, clipLeft);
      if (visible > 0) {
        copies.push([previous, clip.origin[1], edge, clip.origin[1] + clip.size[1]]);
      }
    }
    previous = edge;
  }
  return copies;
}

function indicatorPixelRects(clip: PixelRect, pixelsPerUnit: number): Rect[] {
  const indicators = data.indicators;
  const contentWidth = indicators.items.reduce((sum, item) => sum + item.size[0], 0) +
    indicators.gap * (indicators.items.length - 1);
  const contentHeight = Math.max(...indicators.items.map((item) => item.size[1]));
  const backdropWidth = 2 * indicators.padding + contentWidth;
  const backdropHeight = 2 * indicators.padding + contentHeight;
  const left = clip.origin[0] + indicators.margin * pixelsPerUnit;
  const top = clip.origin[1] + indicators.margin * pixelsPerUnit;
  const rects: Rect[] = [[
    left, top, left + backdropWidth * pixelsPerUnit, top + backdropHeight * pixelsPerUnit,
  ]];
  let cursor = left + indicators.padding * pixelsPerUnit;
  for (const item of indicators.items) {
    const width = item.size[0] * pixelsPerUnit;
    const height = item.size[1] * pixelsPerUnit;
    const itemTop = top +
      (indicators.padding + (contentHeight - item.size[1]) * 0.5) * pixelsPerUnit;
    rects.push([cursor, itemTop, cursor + width, itemTop + height]);
    cursor += width + indicators.gap * pixelsPerUnit;
  }
  return rects;
}

async function fetchImage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  return bytes;
}

async function fetchImages(signal: AbortSignal): Promise<FetchedImages> {
  const linked = new AbortController();
  const abort = () => linked.abort();
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  try {
    const [far, middle, near, indicator, atlas] = await Promise.all([
      fetchImage(farUrl, linked.signal),
      fetchImage(middleUrl, linked.signal),
      fetchImage(nearUrl, linked.signal),
      fetchImage(indicatorUrl, linked.signal),
      fetchImage(atlasUrl, linked.signal),
    ]);
    linked.signal.throwIfAborted();
    return { far, middle, near, indicator, atlas };
  } catch (cause) {
    linked.abort();
    throw cause;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

export async function mountScrollingLayers(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let clock: SimulationClock | undefined;
  let tree: SceneTree2d | undefined;
  let disposed = false;
  try {
    const time = clock = await createTimeStepper();
    time.setMode("delta");
    tree = await createSceneTree2d();
    const sceneTree = tree;
    const camera = await createCamera2d(data.logicalSize as [number, number]);
    const group = sceneTree.addNode(identity);
    const actors = [
      sceneTree.addNode(identity, group),
      sceneTree.addNode(identity, group),
    ];
    const controls = data.controls;
    const atlas = data.atlas;
    const cellWidth = atlas.cell[0];
    const cellHeight = atlas.cell[1];
    const soleUnits = atlas.drawSize * atlas.soleRow / cellHeight;
    let speed = controls.initialSpeed;
    let direction = controls.initialDirection as DirectionId;
    let paused = controls.initialPaused;
    let phases = [0, 0, 0];
    let pathTime = 0;
    let framePosition = 0;
    let discardNext = false;
    let images: {
      far: SpriteImageId;
      middle: SpriteImageId;
      near: SpriteImageId;
      indicator: SpriteImageId;
      atlas: SpriteImageId;
    } | undefined;
    let ready = false;

    function disposeScene() {
      if (disposed) return;
      disposed = true;
      sceneTree.dispose();
      time.dispose();
      view.dispose();
    }

    function frameIndex() {
      return Math.min(Math.floor(framePosition), FRAME_COUNT - 1);
    }

    function simulate(delta: number) {
      const sign = direction === "left" ? 1 : -1;
      const scaled = delta * speed;
      for (let index = 0; index < LAYER_COUNT; index++) {
        phases[index] = positiveMod(
          phases[index] + sign * data.layers[index].speed * scaled,
          data.tile.width,
        );
      }
      pathTime += scaled;
      framePosition = positiveMod(framePosition + delta * atlas.fps, FRAME_COUNT);
    }

    function advance(elapsed: number) {
      if (paused) return;
      const steps = time.advance(elapsed);
      if (discardNext) {
        discardNext = false;
        return;
      }
      for (let index = 0; index < steps.count; index++) simulate(steps.seconds);
    }

    function actorPositions(): [number, number][] {
      const [logicalWidth, logicalHeight] = data.logicalSize;
      return data.actors.map((actor) => {
        const offset = actor.amplitude * Math.sin(2 * Math.PI * pathTime / actor.period);
        const centerFromTop = actor.feetY - soleUnits + atlas.drawSize * 0.5;
        return [
          actor.startX + offset - logicalWidth * 0.5,
          logicalHeight * 0.5 - centerFromTop,
        ];
      });
    }

    return {
      async load(signal: AbortSignal) {
        if (signal.aborted) signal.throwIfAborted();
        if (disposed) throw new Error("The scrolling-layer scene was disposed.");
        let fetched: FetchedImages;
        try {
          fetched = await fetchImages(signal);
        } catch (cause) {
          if (signal.aborted) throw cause;
          disposeScene();
          throw new Error("Could not load the scrolling-layer images.", { cause });
        }
        if (signal.aborted) {
          disposeScene();
          signal.throwIfAborted();
        }
        if (disposed) throw new Error("The scrolling-layer scene was disposed.");
        try {
          const far = view.registerSpriteImage(fetched.far);
          const middle = view.registerSpriteImage(fetched.middle);
          const near = view.registerSpriteImage(fetched.near);
          const indicator = view.registerSpriteImage(fetched.indicator);
          const atlasImage = view.registerSpriteImage(fetched.atlas);
          images = { far, middle, near, indicator, atlas: atlasImage };
          ready = true;
        } catch (cause) {
          disposeScene();
          throw new Error("Could not register the scrolling-layer images.", { cause });
        }
      },
      setSpeed(value: number): boolean {
        if (disposed || !Number.isFinite(value) ||
            !data.controls.speeds.includes(value) || value === speed) {
          return false;
        }
        speed = value;
        return true;
      },
      setDirection(value: string): boolean {
        if (disposed || (value !== "left" && value !== "right") || value === direction) {
          return false;
        }
        direction = value;
        return true;
      },
      setPaused(value: boolean): boolean {
        if (disposed || value === paused) return false;
        paused = value;
        time.setPaused(value);
        if (!value) discardNext = true;
        return true;
      },
      stepFrame(): boolean {
        if (disposed || !paused) return false;
        simulate(controls.stepSeconds);
        return true;
      },
      reset() {
        if (disposed) return;
        time.reset();
        time.setPaused(controls.initialPaused);
        speed = controls.initialSpeed;
        direction = controls.initialDirection as DirectionId;
        paused = controls.initialPaused;
        phases = [0, 0, 0];
        pathTime = 0;
        framePosition = 0;
        discardNext = false;
      },
      resetTiming() {
        if (disposed) return;
        time.reset();
        discardNext = true;
      },
      readout() {
        return {
          speed,
          speedChoices: [...controls.speeds],
          direction,
          paused,
          phases: [...phases],
          layerSpeeds: data.layers.map((layer) => layer.speed * speed),
          frame: frameIndex() + 1,
          frameCount: FRAME_COUNT,
          stepSeconds: controls.stepSeconds,
        };
      },
      draw(width: number, height: number, elapsed = 0) {
        if (disposed) return;
        view.resize(width, height);
        const [w, h] = view.drawableSize();
        if (w === 0 || h === 0) {
          time.reset();
          discardNext = true;
          return;
        }
        if (!ready || !images) return;
        advance(elapsed);
        const frame = camera.frame([w, h], { center: [0, 0], zoom: 1 });
        if (!frame) {
          time.reset();
          discardNext = true;
          return;
        }
        try {
          const clip = frame.clipRect;
          view.setSceneClip(clip);
          const positions = actorPositions();
          actors.forEach((node, index) => {
            sceneTree.setLocalTransform(
              node,
              translation([positions[index][0], positions[index][1]]),
            );
          });
          const drawSize = atlas.drawSize;
          const localSprite: Transform2d = [[drawSize, 0], [0, drawSize], [0, 0]];
          const [column, row] = data.cells[frameIndex()];
          const region: PixelRect = {
            origin: [column * cellWidth, row * cellHeight],
            size: [cellWidth, cellHeight],
          };
          const shared = images;
          const draws: Sprite2d[] = [];
          const pushLayer = (index: number, image: SpriteImageId) => {
            for (const rect of layerCopies(phases[index], frame)) {
              draws.push({
                image, transform: pixelRectTransform(rect, [w, h]), tint: [1, 1, 1],
                flipX: false, alpha: "blend", filter: "nearest",
              });
            }
          };
          const pushActor = (index: number) => {
            const pose = sceneTree.worldTransform(actors[index]);
            const transform = compose(compose(localSprite, pose), frame.worldToClip);
            draws.push({
              image: shared.atlas, transform, tint: [1, 1, 1],
              flipX: false, alpha: "blend", filter: "nearest", region,
            });
          };
          pushLayer(0, shared.far);
          pushActor(0);
          pushLayer(1, shared.middle);
          pushActor(1);
          pushLayer(2, shared.near);
          const pixelsPerUnit = frame.worldToPixel([1, 0])[0] - frame.worldToPixel([0, 0])[0];
          const rects = indicatorPixelRects(clip, pixelsPerUnit);
          rects.forEach((rect, index) => {
            const tint = index === 0
              ? data.indicators.backdropColor
              : data.indicators.items[index - 1].color;
            draws.push({
              image: shared.indicator, transform: pixelRectTransform(rect, [w, h]),
              tint: [tint[0], tint[1], tint[2]], flipX: false, alpha: "blend", filter: "nearest",
            });
          });
          view.setSprites(draws);
          view.draw();
        } finally {
          frame.dispose();
        }
      },
      dispose: disposeScene,
    };
  } catch (error) {
    if (!disposed) {
      disposed = true;
      tree?.dispose();
      clock?.dispose();
      view.dispose();
    }
    throw error;
  }
}
