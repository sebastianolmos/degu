// Recycle three horizontal layers, interleave two actors and anchor indicators.
import {
  createCamera2d, createInput, createSceneTree2d, createTimeStepper, createView,
  type CameraFrame2d, type CanvasMetrics, type IndexedMeshData, type Input, type InputEvent,
  type InputPoint, type PixelRect, type SceneTree2d, type Sprite2d, type SpriteImageId,
  type TimeStepper as SimulationClock, type Transform2d, type TriangleVertex, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/scrolling-layers.json";
import farUrl from "../../../shared/textures/scrolling-layers-far.png?url&no-inline";
import middleUrl from "../../../shared/textures/scrolling-layers-middle.png?url&no-inline";
import nearUrl from "../../../shared/textures/scrolling-layers-near.png?url&no-inline";
import indicatorUrl from "../../../shared/textures/scrolling-layers-indicator.png?url&no-inline";
import atlasUrl from "../../../shared/textures/atlas-playback-degu.png?url&no-inline";

type DirectionId = "left" | "right";
type CameraId = "scene" | "debug";
type Rect = [number, number, number, number];

const FRAME_COUNT = 6;
const LAYER_COUNT = 3;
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

function layerCopies(phase: number, frame: CameraFrame2d): Rect[] {
  const tileWidth = data.tile.width;
  const tileHeight = data.tile.height;
  const boundaries = [-1, 0, 1, 2].map((k) =>
    frame.worldToPixel([k * tileWidth - phase, 0])[0]);
  const top = frame.worldToPixel([0, tileHeight * 0.5])[1];
  const bottom = frame.worldToPixel([0, -tileHeight * 0.5])[1];
  return [0, 1, 2].map((slot): Rect => [
    boundaries[slot], top, boundaries[slot + 1], bottom,
  ]);
}

function borderMesh(
  [left, top, right, bottom]: Rect,
  [width, height]: readonly [number, number],
  lineWidth: number,
  color: VertexColor,
): IndexedMeshData {
  const x0 = 2 * left / width - 1;
  const x1 = 2 * right / width - 1;
  const yTop = 1 - 2 * top / height;
  const yBottom = 1 - 2 * bottom / height;
  const dx = 2 * lineWidth / width;
  const dy = 2 * lineWidth / height;
  const strips: Rect[] = [
    [x0, yBottom, x0 + dx, yTop],
    [x1 - dx, yBottom, x1, yTop],
    [x0, yBottom, x1, yBottom + dy],
    [x0, yTop - dy, x1, yTop],
  ];
  const vertices: TriangleVertex[] = [];
  const indices: number[] = [];
  for (const [stripLeft, stripBottom, stripRight, stripTop] of strips) {
    const base = vertices.length;
    for (const position of [
      [stripLeft, stripTop],
      [stripLeft, stripBottom],
      [stripRight, stripBottom],
      [stripRight, stripTop],
    ] as const) {
      vertices.push({ position, color });
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { vertices, indices };
}

function indicatorPixelRects(referenceOrigin: InputPoint, pixelsPerUnit: number): Rect[] {
  const indicators = data.indicators;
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
  let input: Input | undefined;
  let disposed = false;
  try {
    const time = clock = await createTimeStepper();
    time.setMode("delta");
    const sceneTree = tree = await createSceneTree2d();
    const inputState = input = await createInput();
    const camera = await createCamera2d(data.logicalSize as [number, number]);
    const group = sceneTree.addNode(identity);
    const actors = [
      sceneTree.addNode(identity, group),
      sceneTree.addNode(identity, group),
    ];
    const controls = data.controls;
    const atlas = data.atlas;
    const debugCamera = data.debugCamera;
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
    let cameraMode: CameraId = "scene";
    let debugZoom = debugCamera.initialZoom;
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
      inputState.dispose();
      sceneTree.dispose();
      time.dispose();
      view.dispose();
    }

    function frameIndex() {
      return Math.min(Math.floor(framePosition), FRAME_COUNT - 1);
    }

    function activeZoom() {
      return cameraMode === "debug" ? debugZoom : 1;
    }

    function zoomBy(steps: number): boolean {
      if (cameraMode !== "debug" || !Number.isFinite(steps) || steps === 0) return false;
      const zoom = Math.min(debugCamera.maxZoom, Math.max(
        debugCamera.minZoom, debugZoom * debugCamera.zoomPerStep ** steps,
      ));
      if (zoom === debugZoom) return false;
      debugZoom = zoom;
      return true;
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
      input: {
        push: (event: InputEvent) => inputState.push(event),
        resetPointer: () => inputState.resetPointer(),
        canvasPosition: (client: InputPoint, metrics: CanvasMetrics) =>
          inputState.canvasPosition(client, metrics),
        resize(width: number, height: number) {
          view.resize(width, height);
          return view.drawableSize();
        },
        wheel(_position: InputPoint, steps: number): boolean {
          if (disposed || !Number.isFinite(steps) || steps === 0) return false;
          if (!inputState.read().focused || cameraMode !== "debug") return false;
          zoomBy(steps);
          return true;
        },
      },
      async load(signal: AbortSignal) {
        if (signal.aborted) signal.throwIfAborted();
        if (disposed) throw new Error("The scrolling-layer scene was disposed.");
        let fetched: FetchedImages;
        try {
          fetched = await fetchImages(signal);
        } catch (cause) {
          if (signal.aborted) throw cause;
          throw new Error("Could not load the scrolling-layer images.", { cause });
        }
        if (signal.aborted) signal.throwIfAborted();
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
      setCamera(value: string): boolean {
        if (disposed || (value !== "scene" && value !== "debug") || value === cameraMode) {
          return false;
        }
        cameraMode = value;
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
        cameraMode = "scene";
        debugZoom = debugCamera.initialZoom;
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
          camera: cameraMode,
          zoom: activeZoom(),
          copies: [3, 3, 3],
        };
      },
      draw(width: number, height: number, elapsed = 0) {
        if (disposed) return;
        inputState.read();
        view.resize(width, height);
        const [w, h] = view.drawableSize();
        if (w === 0 || h === 0) {
          time.reset();
          discardNext = true;
          return;
        }
        if (!ready || !images) return;
        advance(elapsed);
        const frame = camera.frame([w, h], { center: [0, 0], zoom: activeZoom() });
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
          const [logicalWidth, logicalHeight] = data.logicalSize;
          let referenceOrigin: InputPoint;
          if (cameraMode === "debug") {
            const topLeft = frame.worldToPixel([-logicalWidth * 0.5, logicalHeight * 0.5]);
            const bottomRight = frame.worldToPixel([logicalWidth * 0.5, -logicalHeight * 0.5]);
            referenceOrigin = topLeft;
            const color = debugCamera.borderColor;
            view.setGuideMesh(borderMesh(
              [topLeft[0], topLeft[1], bottomRight[0], bottomRight[1]],
              [w, h],
              debugCamera.borderWidth,
              [color[0], color[1], color[2]],
            ));
          } else {
            referenceOrigin = [clip.origin[0], clip.origin[1]];
            view.setGuideMesh(null);
          }
          const rects = indicatorPixelRects(referenceOrigin, pixelsPerUnit);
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
      input?.dispose();
      tree?.dispose();
      clock?.dispose();
      view.dispose();
    }
    throw error;
  }
}
