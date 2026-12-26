import { createTimeStepper, createView, type Sprite2d, type TexturedMesh } from "@degu-gfx/core";
import data from "../../../shared/sprites-and-alpha.json";
import groundUrl from "../../../shared/textures/sprites-and-alpha-ground.png?url&no-inline";
import fishUrl from "../../../shared/textures/sprites-and-alpha-fish.png?url&no-inline";

const ground: TexturedMesh = {
  vertices: data.positions.map(([x, y], i) => ({
    position: [x, y], uv: [data.uv[i][0], data.uv[i][1]],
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

export async function mountSpritesAndAlpha(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const view = await createView(canvas, [r, g, b, a]);
  const clock = await createTimeStepper().catch((error: unknown) => {
    view.dispose();
    throw error;
  });
  let settings = { ...data.initial };
  let image: Sprite2d["image"] | undefined;
  let time = 0;
  let restart = true;

  return {
    async load(signal: AbortSignal) {
      try {
        await view.loadTexture(ground, () => fetchImage(groundUrl, signal));
        signal.throwIfAborted();
      } catch (cause) {
        throw new Error("Could not load the tile texture.", { cause });
      }
      try {
        image = view.registerSpriteImage(await fetchImage(fishUrl, signal));
      } catch (cause) {
        throw new Error("Could not load the fish texture.", { cause });
      }
      view.setTextureSampling({ address: "repeat", filter: "nearest" });
      view.setTextureUvScale([data.repeat, data.repeat]);
    },
    configure(next: typeof settings) {
      if (next.paused !== settings.paused) restart = true;
      clock.setPaused(next.paused);
      settings = next;
    },
    reset() {
      settings = { ...data.initial };
      clock.setPaused(settings.paused);
      clock.reset();
      time = 0;
      restart = true;
    },
    draw(width: number, height: number, elapsed: number) {
      if (!image) return;
      const sharedImage = image;
      view.resize(width, height);
      const [w, h] = view.drawableSize();
      if (w === 0 || h === 0) {
        restart = true;
        return;
      }
      if (!restart) time = (time + clock.advance(elapsed).seconds) % data.period;
      restart = false;
      const scale = 2 * Math.min(w, h) / data.board;
      const sx = scale / w;
      const sy = scale / h;
      view.setTransform2d([[sx, 0], [0, sy], [0, 0]]);
      const y = data.amplitude * Math.sin(2 * Math.PI * time / data.period);
      const fish = data.centers.map((x, i): Sprite2d => {
        const [red, green, blue] = data.tints[i];
        return {
          image: sharedImage,
          transform: [[data.fish_size[0] * sx, 0], [0, data.fish_size[1] * sy], [x * sx, (i === 0 ? y : -y) * sy]],
          tint: [red, green, blue],
          flipX: i === 0 && settings.flipped,
          alpha: settings.cutout ? "cutout" : "blend",
          filter: settings.nearest ? "nearest" : "linear",
        };
      });
      view.setSprites(settings.swapped ? [fish[1], fish[0]] : fish);
      view.draw();
    },
    dispose() {
      clock.dispose();
      view.dispose();
    },
  };
}
