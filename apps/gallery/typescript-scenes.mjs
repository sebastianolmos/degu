const loadIndexedQuad = () => import("@degu-gfx/demo-typescript/indexed-quad").then((scene) => scene.mountIndexedQuad);

export const typescriptScenes = {
  "surface-clear": () => import("@degu-gfx/demo-typescript").then((scene) => scene.mountSurfaceClear),
  "rgb-triangle": () => import("@degu-gfx/demo-typescript/rgb-triangle").then((scene) => scene.mountRgbTriangle),
  "indexed-quad": loadIndexedQuad,
  "triangle-edges": loadIndexedQuad,
  pivot: () => import("@degu-gfx/demo-typescript/pivot").then((scene) => scene.mountPivot),
  "four-clocks": () => import("@degu-gfx/demo-typescript/four-clocks").then((scene) => scene.mountFourClocks),
  "planar-primitives": () => import("@degu-gfx/demo-typescript/planar-primitives").then((scene) => scene.mountPlanarPrimitives),
  "local-world-axes": () => import("@degu-gfx/demo-typescript/local-world-axes").then((scene) => scene.mountLocalWorldAxes),
  "input-recovery": () => import("@degu-gfx/demo-typescript/input-recovery").then((scene) => scene.mountInputRecovery),
  "orthographic-view": () => import("@degu-gfx/demo-typescript/orthographic-view").then((scene) => scene.mountOrthographicView),
  "minimal-inspector": () => import("@degu-gfx/demo-typescript/minimal-inspector").then((scene) => scene.mountMinimalInspector),
  "independent-clocks": () => import("@degu-gfx/demo-typescript/independent-clocks").then((scene) => scene.mountIndependentClocks),
  "sprites-and-alpha": () => import("@degu-gfx/demo-typescript/sprites-and-alpha").then((scene) => scene.mountSpritesAndAlpha),
  "scene-tree": () => import("@degu-gfx/demo-typescript/scene-tree").then((scene) => scene.mountSceneTree),
  "moon-orbit": () => import("@degu-gfx/demo-typescript/moon-orbit").then((scene) => scene.mountMoonOrbit),
  "texture-sampling": () => import("@degu-gfx/demo-typescript/texture-sampling").then((scene) => scene.mountTextureSampling),
  "two-samplers": () => import("@degu-gfx/demo-typescript/two-samplers").then((scene) => scene.mountTwoSamplers),
  "water-on-a-quad": () => import("@degu-gfx/demo-typescript/water-on-a-quad").then((scene) => scene.mountWaterOnAQuad),
  "fragment-lab": () => import("@degu-gfx/demo-typescript/fragment-lab").then((scene) => scene.mountFragmentLab),
  "atlas-playback": () => import("@degu-gfx/demo-typescript/atlas-playback").then((scene) => scene.mountAtlasPlayback),
};
