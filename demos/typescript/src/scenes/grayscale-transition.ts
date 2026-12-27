// Desaturate a scrolling landscape, actor and HUD while a colored banner enters.
import {
  createCamera2d, createTimeStepper, createView,
  type CameraFrame2d, type PixelRect, type Sprite2d, type SpriteImageId,
  type TimeStepper as SimulationClock, type Transform2d, type VertexColor,
} from "@degu-gfx/core";
import transitionData from "../../../shared/grayscale-transition.json";
import landscapeData from "../../../shared/scrolling-layers.json";
import farUrl from "../../../shared/textures/scrolling-layers-far.png?url&no-inline";
import middleUrl from "../../../shared/textures/scrolling-layers-middle.png?url&no-inline";
import nearUrl from "../../../shared/textures/scrolling-layers-near.png?url&no-inline";
import indicatorUrl from "../../../shared/textures/scrolling-layers-indicator.png?url&no-inline";
import atlasUrl from "../../../shared/textures/atlas-playback-degu.png?url&no-inline";

type StateId = "ready" | "running" | "paused" | "complete";
type Rect = [number, number, number, number];

const logicalSize: [number, number] = [landscapeData.logicalSize[0], landscapeData.logicalSize[1]];
const banner = transitionData.banner;
const controls = transitionData.controls;
const FRAME_COUNT = 6;
const TAU = Math.PI * 2;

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

function color(value: readonly number[]): VertexColor {
  return [value[0], value[1], value[2]];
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

function layerCopies(phase: number, frame: CameraFrame2d): Rect[] {
  const tileWidth = landscapeData.tile.width;
  const tileHeight = landscapeData.tile.height;
  const boundaries = [-1, 0, 1, 2].map((k) =>
    frame.worldToPixel([k * tileWidth - phase, 0])[0]);
  const top = frame.worldToPixel([0, tileHeight * 0.5])[1];
  const bottom = frame.worldToPixel([0, -tileHeight * 0.5])[1];
  return [0, 1, 2].map((slot): Rect => [
    boundaries[slot], top, boundaries[slot + 1], bottom,
  ]);
}

function indicatorPixelRects(referenceOrigin: readonly [number, number], pixelsPerUnit: number): Rect[] {
  const indicators = landscapeData.indicators;
  const contentWidth = indicators.items.reduce((sum, item) => sum + item.size[0], 0) +
    indicators.gap * (indicators.items.length - 1);
  const contentHeight = Math.max(...indicators.items.map((item) => item.size[1]));
  const backdropWidth = 2 * indicators.padding + contentWidth;
  const backdropHeight = 2 * indicators.padding + contentHeight;
  const left = referenceOrigin[0] + indicators.margin * pixelsPerUnit;
  const top = referenceOrigin[1] + indicators.margin * pixelsPerUnit;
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

function bannerParts(
  centerY: number,
  clip: PixelRect,
  pixelsPerUnit: number,
): Array<{ rect: Rect; tint: VertexColor }> {
  const bannerCenterX = clip.origin[0] + clip.size[0] * 0.5;
  const bannerCenterY = clip.origin[1] + clip.size[1] * 0.5 - centerY * pixelsPerUnit;
  const part = (center: readonly number[], size: readonly number[]): Rect => {
    const x = bannerCenterX + center[0] * pixelsPerUnit;
    const y = bannerCenterY - center[1] * pixelsPerUnit;
    const halfWidth = size[0] * pixelsPerUnit * 0.5;
    const halfHeight = size[1] * pixelsPerUnit * 0.5;
    return [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight];
  };
  return [
    { rect: part([0, 0], [banner.width, banner.height]), tint: color(banner.backdropColor) },
    ...banner.stripes.map((stripe) => ({
      rect: part(stripe.center, stripe.size),
      tint: color(stripe.color),
    })),
  ];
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

export async function mountGrayscaleTransition(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = landscapeData.background;
  const view = await createView(canvas, [r, g, b, a]);
  let clock: SimulationClock | undefined;
  let disposed = false;
  try {
    const time = clock = await createTimeStepper();
    time.setMode("delta");
    const camera = await createCamera2d(logicalSize);
    const cellWidth = landscapeData.atlas.cell[0];
    const cellHeight = landscapeData.atlas.cell[1];
    const soleUnits = landscapeData.atlas.drawSize * landscapeData.atlas.soleRow / cellHeight;
    const min = controls.grayscaleMin;
    const max = controls.grayscaleMax;
    const step = controls.grayscaleStep;
    let paused = controls.initialPaused;
    let discardNext = false;
    let active = false;
    let transitionTime = 0;
    let completionAnnounced = false;
    let completions = 0;
    let phases = [0, 0, 0];
    let pathTime = 0;
    let framePosition = 0;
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
      time.dispose();
      view.dispose();
    }

    function progress() {
      return Math.min(1, Math.max(0, transitionTime / transitionData.durationSeconds));
    }

    function grayscalePercent() {
      return Math.round(min + progress() * (max - min));
    }

    function state(): StateId {
      if (paused) return "paused";
      if (!active) return "ready";
      if (transitionTime + 1e-9 >= transitionData.durationSeconds) return "complete";
      return "running";
    }

    function frameIndex() {
      return Math.min(Math.floor(framePosition), FRAME_COUNT - 1);
    }

    function bannerCenterY() {
      const rest = -logicalSize[1] * 0.5 + banner.bottomMargin + banner.height * 0.5;
      const start = -logicalSize[1] * 0.5 - banner.height * 0.5;
      if (transitionTime < banner.entrySeconds) {
        const entered = Math.min(1, Math.max(0, transitionTime / banner.entrySeconds));
        return start + (rest - start) * entered;
      }
      const phase = TAU * (transitionTime - banner.entrySeconds) / banner.oscillationPeriodSeconds;
      return rest + banner.oscillationAmplitude * Math.sin(phase);
    }

    function actorCenter(): [number, number] {
      const actor = landscapeData.actors[0];
      const offset = actor.amplitude * Math.sin(TAU * pathTime / actor.period);
      const centerFromTop = actor.feetY - soleUnits + landscapeData.atlas.drawSize * 0.5;
      return [
        actor.startX + offset - logicalSize[0] * 0.5,
        logicalSize[1] * 0.5 - centerFromTop,
      ];
    }

    function simulate(delta: number) {
      for (let index = 0; index < landscapeData.layers.length; index++) {
        phases[index] = positiveMod(
          phases[index] + landscapeData.layers[index].speed * delta,
          landscapeData.tile.width,
        );
      }
      pathTime += delta;
      framePosition = positiveMod(
        framePosition + delta * landscapeData.atlas.fps,
        FRAME_COUNT,
      );
      if (active) {
        transitionTime += delta;
        if (!completionAnnounced &&
            transitionTime + 1e-9 >= transitionData.durationSeconds) {
          completions += 1;
          completionAnnounced = true;
        }
      }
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

    function acceptedGrayscale(value: number): boolean {
      return Number.isInteger(value) && value >= min && value <= max &&
        (value - min) % step === 0;
    }

    return {
      async load(signal: AbortSignal) {
        if (signal.aborted) signal.throwIfAborted();
        if (disposed) throw new Error("The grayscale-transition scene was disposed.");
        let fetched: FetchedImages;
        try {
          fetched = await fetchImages(signal);
        } catch (cause) {
          if (signal.aborted) throw cause;
          throw new Error("Could not load the grayscale-transition images.", { cause });
        }
        if (signal.aborted) signal.throwIfAborted();
        if (disposed) throw new Error("The grayscale-transition scene was disposed.");
        try {
          const far = view.registerSpriteImage(fetched.far);
          const middle = view.registerSpriteImage(fetched.middle);
          const near = view.registerSpriteImage(fetched.near);
          const indicator = view.registerSpriteImage(fetched.indicator);
          const atlas = view.registerSpriteImage(fetched.atlas);
          images = { far, middle, near, indicator, atlas };
          ready = true;
        } catch (cause) {
          throw new Error("Could not register the grayscale-transition images.", { cause });
        }
      },
      playTransition(): boolean {
        if (disposed) return false;
        const changed = !active || transitionTime !== 0 || completionAnnounced || paused;
        const wasPaused = paused;
        active = true;
        transitionTime = 0;
        completionAnnounced = false;
        if (wasPaused) {
          paused = false;
          time.setPaused(false);
          discardNext = true;
        }
        return changed;
      },
      setPaused(value: boolean): boolean {
        if (disposed || typeof value !== "boolean" || value === paused) return false;
        paused = value;
        time.setPaused(value);
        if (!value) discardNext = true;
        return true;
      },
      setGrayscale(value: number): boolean {
        if (disposed || !acceptedGrayscale(value)) return false;
        const target = (value - min) / (max - min) * transitionData.durationSeconds;
        const changed = !paused || !active || Math.abs(transitionTime - target) > 1e-12 ||
          grayscalePercent() !== value;
        paused = true;
        time.setPaused(true);
        active = true;
        transitionTime = target;
        completionAnnounced = value >= max;
        return changed;
      },
      reset() {
        if (disposed) return;
        time.reset();
        time.setPaused(controls.initialPaused);
        paused = controls.initialPaused;
        discardNext = false;
        active = false;
        transitionTime = 0;
        completionAnnounced = false;
        completions = 0;
        phases = [0, 0, 0];
        pathTime = 0;
        framePosition = 0;
      },
      resetTiming() {
        if (disposed) return;
        time.reset();
        discardNext = true;
      },
      readout() {
        return {
          grayscale: grayscalePercent(),
          state: state(),
          paused,
          completions,
          durationSeconds: transitionData.durationSeconds,
          grayscaleMin: min,
          grayscaleMax: max,
          grayscaleStep: step,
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
          const pixelsPerUnit = frame.worldToPixel([1, 0])[0] - frame.worldToPixel([0, 0])[0];
          const shared = images;
          const world: Sprite2d[] = [];
          const pushLayer = (index: number, image: SpriteImageId) => {
            for (const rect of layerCopies(phases[index], frame)) {
              world.push({
                image, transform: pixelRectTransform(rect, [w, h]), tint: [1, 1, 1],
                flipX: false, alpha: "blend", filter: "nearest",
              });
            }
          };
          pushLayer(0, shared.far);
          pushLayer(1, shared.middle);
          const actor = actorCenter();
          const drawSize = landscapeData.atlas.drawSize;
          const localSprite: Transform2d = [[drawSize, 0], [0, drawSize], [0, 0]];
          const actorTransform = compose(
            compose(localSprite, translation(actor)),
            frame.worldToClip,
          );
          const [column, row] = landscapeData.cells[frameIndex()];
          const region: PixelRect = {
            origin: [column * cellWidth, row * cellHeight],
            size: [cellWidth, cellHeight],
          };
          world.push({
            image: shared.atlas, transform: actorTransform, tint: [1, 1, 1],
            flipX: false, alpha: "blend", filter: "linear", region,
          });
          pushLayer(2, shared.near);
          const indicatorRects = indicatorPixelRects(
            [clip.origin[0], clip.origin[1]],
            pixelsPerUnit,
          );
          indicatorRects.forEach((rect, index) => {
            const tint = index === 0
              ? landscapeData.indicators.backdropColor
              : landscapeData.indicators.items[index - 1].color;
            world.push({
              image: shared.indicator,
              transform: pixelRectTransform(rect, [w, h]),
              tint: color(tint),
              flipX: false, alpha: "blend", filter: "nearest",
            });
          });
          const bannerGroup: Sprite2d[] = bannerParts(bannerCenterY(), clip, pixelsPerUnit)
            .map(({ rect, tint }) => ({
              image: shared.indicator,
              transform: pixelRectTransform(rect, [w, h]),
              tint,
              flipX: false,
              alpha: "blend",
              filter: "nearest",
            }));
          view.setSpriteGroups([
            { draws: world, grayscale: progress() },
            { draws: bannerGroup, grayscale: 0 },
          ]);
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
      clock?.dispose();
      view.dispose();
    }
    throw error;
  }
}
