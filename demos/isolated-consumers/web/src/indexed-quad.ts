import {
  createView,
  type IndexedMeshView,
  type TriangleVertex,
} from "@degu-gfx/core";
import data from "./indexed-quad.json";

const vertices = data.positions.map(([x, y], index): TriangleVertex => {
  const [red, green, blue] = data.colors[index];
  return { position: [x, y], color: [red, green, blue] };
});

export async function mount(canvas: HTMLCanvasElement) {
  const view: IndexedMeshView = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  return {
    draw(alternate: boolean) {
      view.setIndexedMesh({ vertices, indices: data.indices[Number(alternate)] });
      view.resize(canvas.width, canvas.height);
      view.draw();
    },
    dispose: () => view.dispose(),
  };
}
