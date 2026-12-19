const pilots = new Map([
  ["surface-clear", () => import("./lessons/surface-clear.mjs")],
  ["local-world-axes", () => import("./lessons/local-world-axes.mjs")],
]);

export function loadPilotPanel(scene) {
  return pilots.get(scene)?.();
}

export async function mountDemoPage(mount, scene = "surface-clear") {
  const pilot = await loadPilotPanel(scene);
  if (pilot) return pilot.mountPanel(mount);
  const { mountSurfaceControls } = await import("./surface-controls.mjs");
  return mountSurfaceControls(mount, scene);
}
