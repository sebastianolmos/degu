// Each triple of indices references one triangle. Swapping the diagonal changes
// the colors interpolated at the center while the same four corners stay in place.
import { createView, DeguError, type TriangleDisplay, type VertexColor, type TriangleVertex } from "@degu-gfx/core";
import data from "../../../shared/indexed-quad.json";

const colors = [0, 1, 2, 3].map((index): VertexColor => {
  const [red, green, blue] = data.colors[index];
  return [red, green, blue];
});
const vertices = data.positions.map(([x, y], index): TriangleVertex => ({
  position: [x, y],
  color: colors[index],
}));

export async function mountIndexedQuad(canvas: HTMLCanvasElement) {
  const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
  let alternate = false;

  function setQuadGeometry(explicit: boolean, useAlternate: boolean) {
    if (explicit) {
      view.setIndexedMesh({ vertices, indices: data.indices[Number(useAlternate)] });
    } else {
      view.setIndexedMesh({
        colors: [colors[0], colors[1], colors[2], colors[3]],
        diagonal: useAlternate ? "bottom-left-to-top-right" : "top-left-to-bottom-right",
      });
    }
    alternate = useAlternate;
  }

  try {
    setQuadGeometry(false, false);
  } catch (error) {
    view.dispose();
    throw error;
  }

  return {
    setQuadGeometry,
    setTriangleDisplay(display: TriangleDisplay) {
      // The selected diagonal comes from the same indices in every display mode.
      view.setTriangleDisplay(display);
    },
    tryInvalidIndex() {
      const indices = [...data.indices[Number(alternate)]];
      indices[5] = vertices.length;
      try {
        view.setIndexedMesh({ vertices, indices });
      } catch (error) {
        if (error instanceof DeguError && error.code === "INVALID_INDEXED_MESH") {
          return error.message;
        }
        throw error;
      }
      return "The invalid index was unexpectedly accepted";
    },
    draw(width: number, height: number) {
      view.resize(width, height);
      view.draw();
    },
    dispose() {
      view.dispose();
    },
  };
}
