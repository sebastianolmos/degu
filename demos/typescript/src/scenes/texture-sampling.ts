// The quad stays fixed while the sampler changes how it reads the same texels.
import {
  createView, type TextureColorSpace, type TextureSampling, type TexturedMesh,
} from "@degu-gfx/core";
import data from "../../../shared/texture-sampling.json";
import png from "../../../shared/textures/texture-sampling.png?url&no-inline";
import jpeg from "../../../shared/textures/texture-sampling.jpg?url&no-inline";

const charts = { png, jpeg };
const mesh: TexturedMesh = {
  vertices: data.positions.map(([x, y], i) => ({
    position: [x, y],
    uv: [data.uv[i][0], data.uv[i][1]],
  })),
  indices: data.indices,
};

export async function mountTextureSampling(canvas: HTMLCanvasElement) {
  const [r, g, b, a] = data.background;
  const [red, green, blue] = data.placeholder;
  const view = await createView(canvas, [r, g, b, a]);
  try {
    view.setIndexedMesh({
      vertices: mesh.vertices.map(({ position }) => ({ position, color: [red, green, blue] })),
      indices: mesh.indices,
    });
  } catch (error) {
    view.dispose();
    throw error;
  }
  return {
    loadImage(kind: keyof typeof charts, signal: AbortSignal) {
      return view.loadTexture(mesh, async () => {
        const response = await fetch(charts[kind], { signal });
        if (!response.ok) throw new Error(`Image request failed (${response.status}).`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        signal.throwIfAborted();
        return bytes;
      });
    },
    setUvScale(scale: number) { view.setTextureUvScale([scale, scale]); },
    setSampling(address: TextureSampling["address"], filter: TextureSampling["filter"]) {
      view.setTextureSampling({ address, filter });
    },
    setColorSpace(colorSpace: TextureColorSpace) { view.setTextureColorSpace(colorSpace); },
    draw(width: number, height: number) {
      view.resize(width, height);
      const [w, h] = view.drawableSize();
      const side = Math.min(w, h);
      if (side > 0) view.setTransform2d([[side / w, 0], [0, side / h], [0, 0]]);
      view.draw();
    },
    dispose() { view.dispose(); },
  };
}
