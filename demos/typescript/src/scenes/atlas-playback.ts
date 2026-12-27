// Six-frame sprites from atlas regions or separate PNGs on independent clocks.
import {
  createTimeStepper, createView,
  type PixelRect, type Sprite2d, type SpriteImageId, type TimeStepper as SimulationClock,
  type Transform2d,
} from "@degu-gfx/core";
import data from "../../../shared/atlas-playback.json";
import deguAtlasUrl from "../../../shared/textures/atlas-playback-degu.png?url&no-inline";
import sproutAtlasUrl from "../../../shared/textures/atlas-playback-sprout.png?url&no-inline";
import frame01Url from "../../../shared/textures/atlas-playback-degu-01.png?url&no-inline";
import frame02Url from "../../../shared/textures/atlas-playback-degu-02.png?url&no-inline";
import frame03Url from "../../../shared/textures/atlas-playback-degu-03.png?url&no-inline";
import frame04Url from "../../../shared/textures/atlas-playback-degu-04.png?url&no-inline";
import frame05Url from "../../../shared/textures/atlas-playback-degu-05.png?url&no-inline";
import frame06Url from "../../../shared/textures/atlas-playback-degu-06.png?url&no-inline";

type SourceId = "degu-atlas" | "sprout-atlas" | "degu-separate";
type ModeId = "loop" | "once";
type SpriteStatus = "running" | "paused" | "completed";

const FRAME_COUNT = 6;
const SOURCE_LABELS: Record<SourceId, string> = {
  "degu-atlas": "Degu atlas",
  "sprout-atlas": "Sprout atlas",
  "degu-separate": "Degu separate frames",
};

interface Playback {
  source: SourceId;
  fps: number;
  mode: ModeId;
  paused: boolean;
  position: number;
  completions: number;
  skipNext: boolean;
}

interface FetchedImages {
  deguAtlas: Uint8Array;
  sproutAtlas: Uint8Array;
  separate: Uint8Array[];
}

function isSource(value: string): value is SourceId {
  return value === "degu-atlas" || value === "sprout-atlas" || value === "degu-separate";
}

function isMode(value: string): value is ModeId {
  return value === "loop" || value === "once";
}

function createPlayer(index: number): Playback {
  return {
    source: data.initial.sources[index] as SourceId,
    fps: data.initial.fps[index],
    mode: data.initial.modes[index] as ModeId,
    paused: data.initial.paused[index],
    position: 0,
    completions: 0,
    skipNext: true,
  };
}

function frameIndex(player: Playback): number {
  return Math.min(Math.floor(player.position), FRAME_COUNT - 1);
}

function isCompleted(player: Playback): boolean {
  return player.mode === "once" && player.position >= FRAME_COUNT;
}

function status(player: Playback): SpriteStatus {
  if (isCompleted(player)) return "completed";
  return player.paused ? "paused" : "running";
}

function resetRun(player: Playback) {
  player.position = 0;
  player.completions = 0;
  player.skipNext = true;
}

function advancePlayer(player: Playback, seconds: number): boolean {
  const delta = seconds * player.fps;
  if (!Number.isFinite(delta) || delta <= 0) return false;
  if (player.mode === "loop") {
    const wrapped = (player.position + delta) % FRAME_COUNT;
    player.position = wrapped < 0 ? wrapped + FRAME_COUNT : wrapped;
    return false;
  }
  if (player.completions > 0 || player.position >= FRAME_COUNT) {
    player.position = FRAME_COUNT;
    return false;
  }
  const remaining = FRAME_COUNT - player.position;
  if (delta + 1e-12 >= remaining) {
    player.position = FRAME_COUNT;
    player.completions = 1;
    return true;
  }
  player.position += delta;
  return false;
}

function frameRect(index: number): [number, number, number, number] {
  const [column, row] = data.cells[index];
  const [width, height] = data.grid.cell;
  return [column * width, row * height, width, height];
}

function regionFor(source: SourceId, index: number): [number, number, number, number] | null {
  return source === "degu-separate" ? null : frameRect(index);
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
    const [deguAtlas, sproutAtlas, ...separate] = await Promise.all([
      fetchImage(deguAtlasUrl, linked.signal),
      fetchImage(sproutAtlasUrl, linked.signal),
      fetchImage(frame01Url, linked.signal),
      fetchImage(frame02Url, linked.signal),
      fetchImage(frame03Url, linked.signal),
      fetchImage(frame04Url, linked.signal),
      fetchImage(frame05Url, linked.signal),
      fetchImage(frame06Url, linked.signal),
    ]);
    linked.signal.throwIfAborted();
    return { deguAtlas, sproutAtlas, separate };
  } catch (cause) {
    linked.abort();
    throw cause;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

export async function mountAtlasPlayback(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  let clock: SimulationClock | undefined;
  let disposed = false;
  try {
    const time = clock = await createTimeStepper();
    time.setMode("delta");
    let players: Playback[] = [createPlayer(0), createPlayer(1)];
    let images: { deguAtlas: SpriteImageId; sproutAtlas: SpriteImageId; separate: SpriteImageId[] } | undefined;
    let ready = false;

    function disposeScene() {
      if (disposed) return;
      disposed = true;
      time.dispose();
      view.dispose();
    }

    function advance(elapsed: number) {
      const steps = time.advance(elapsed);
      for (const player of players) {
        const skip = player.skipNext;
        player.skipNext = false;
        if (skip || player.paused) continue;
        for (let index = 0; index < steps.count; index++) {
          advancePlayer(player, steps.seconds);
        }
      }
    }

    return {
      async load(signal: AbortSignal) {
        if (signal.aborted) signal.throwIfAborted();
        if (disposed) throw new Error("The atlas scene was disposed.");
        let fetched: FetchedImages;
        try {
          fetched = await fetchImages(signal);
        } catch (cause) {
          if (signal.aborted) throw cause;
          disposeScene();
          throw new Error("Could not load the atlas images.", { cause });
        }
        if (signal.aborted) {
          disposeScene();
          signal.throwIfAborted();
        }
        if (disposed) throw new Error("The atlas scene was disposed.");
        try {
          const deguAtlas = view.registerSpriteImage(fetched.deguAtlas);
          const sproutAtlas = view.registerSpriteImage(fetched.sproutAtlas);
          const separate = fetched.separate.map((bytes) => view.registerSpriteImage(bytes));
          images = { deguAtlas, sproutAtlas, separate };
          ready = true;
        } catch (cause) {
          disposeScene();
          throw new Error("Could not register the atlas images.", { cause });
        }
      },
      setSource(sprite: number, source: string): boolean {
        if (disposed) return false;
        const player = players[sprite];
        if (!player || !isSource(source) || player.source === source) return false;
        player.source = source;
        resetRun(player);
        return true;
      },
      setFps(sprite: number, value: number): boolean {
        if (disposed) return false;
        const player = players[sprite];
        if (!player || !Number.isFinite(value) || !Number.isInteger(value) ||
            value < data.fps.min || value > data.fps.max) {
          return false;
        }
        player.fps = value;
        return true;
      },
      setMode(sprite: number, mode: string): boolean {
        if (disposed) return false;
        const player = players[sprite];
        if (!player || !isMode(mode) || player.mode === mode) return false;
        player.mode = mode;
        resetRun(player);
        return true;
      },
      setPaused(sprite: number, paused: boolean): boolean {
        if (disposed) return false;
        const player = players[sprite];
        if (!player || player.paused === paused) return false;
        player.paused = paused;
        if (!paused) player.skipNext = true;
        return true;
      },
      restart(sprite: number): boolean {
        if (disposed) return false;
        const player = players[sprite];
        if (!player) return false;
        resetRun(player);
        return true;
      },
      reset() {
        if (disposed) return;
        time.reset();
        players = [createPlayer(0), createPlayer(1)];
      },
      resetTiming() {
        if (disposed) return;
        time.reset();
        for (const player of players) player.skipNext = true;
      },
      readout() {
        return {
          sprites: players.map((player) => {
            const index = frameIndex(player);
            return {
              source: player.source,
              sourceLabel: SOURCE_LABELS[player.source],
              region: regionFor(player.source, index),
              frame: index + 1,
              frameCount: FRAME_COUNT,
              fps: player.fps,
              mode: player.mode,
              paused: player.paused,
              status: status(player),
              completions: player.completions,
            };
          }),
          fpsMin: data.fps.min,
          fpsMax: data.fps.max,
          fpsStep: data.fps.step,
        };
      },
      draw(width: number, height: number, elapsed = 0) {
        if (disposed) return;
        view.resize(width, height);
        const [w, h] = view.drawableSize();
        if (w === 0 || h === 0) {
          for (const player of players) player.skipNext = true;
          return;
        }
        if (!ready || !images) return;
        advance(elapsed);
        const scale = 2 * Math.min(w, h) / data.board;
        const sx = scale / w;
        const sy = scale / h;
        const [spriteWidth, spriteHeight] = data.spriteSize;
        const shared = images;
        const draws = players.map((player, index): Sprite2d => {
          const frame = frameIndex(player);
          let image: SpriteImageId;
          let region: PixelRect | undefined;
          if (player.source === "degu-atlas") {
            image = shared.deguAtlas;
            const [x, y, regionWidth, regionHeight] = frameRect(frame);
            region = { origin: [x, y], size: [regionWidth, regionHeight] };
          } else if (player.source === "sprout-atlas") {
            image = shared.sproutAtlas;
            const [x, y, regionWidth, regionHeight] = frameRect(frame);
            region = { origin: [x, y], size: [regionWidth, regionHeight] };
          } else {
            image = shared.separate[frame];
          }
          const transform: Transform2d = [
            [spriteWidth * sx, 0],
            [0, spriteHeight * sy],
            [data.centers[index] * sx, 0],
          ];
          return {
            image, transform, tint: [1, 1, 1], flipX: false,
            alpha: "blend", filter: "nearest",
            ...(region ? { region } : {}),
          };
        });
        view.setSprites(draws);
        view.draw();
      },
      dispose: disposeScene,
    };
  } catch (error) {
    clock?.dispose();
    view.dispose();
    throw error;
  }
}
