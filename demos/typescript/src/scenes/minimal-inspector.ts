// Edit the object through the public panel API, then give unclaimed gestures to the camera.
import {
  createCamera2d, createInput, createRectangle, createView,
  type ControlColor, type InputEvent, type InputPoint, type VertexColor,
} from "@degu-gfx/core";
import data from "../../../shared/minimal-inspector.json";

export async function mountMinimalInspector(canvas: HTMLCanvasElement) {
  const [width, height] = data.rectangle;
  const [min, max] = data.positionRange;
  const [red, green, blue] = data.initialTint;
  const initial = { x: data.initialPosition, tint: [red, green, blue] as ControlColor, wireframe: false };
  const tint = linearTint(initial.tint);
  const rectangle = await createRectangle({
    width, height, colors: [tint, tint, tint, tint], diagonal: "top-left-to-bottom-right",
  });
  const camera = await createCamera2d([data.logicalSize[0], data.logicalSize[1]]);
  const input = await createInput();
  let view;
  try {
    const [r, g, b, a] = data.background;
    view = await createView(canvas, [r, g, b, a]);
    view.setControlPanel({ title: "Inspector", widgets: [
      { key: "position-x", label: "Position X", kind: "slider", min, max, value: initial.x },
      { key: "tint", label: "Tint", kind: "color", value: initial.tint },
      { key: "wireframe", label: "Wireframe", kind: "checkbox", value: initial.wireframe },
      { key: "reset", label: "Reset object", kind: "button" },
    ] });
  } catch (error) {
    input.dispose();
    view?.dispose();
    throw error;
  }
  const mounted = view;
  const object = { ...initial };
  let center: InputPoint = [0, 0];
  let grip: InputPoint | undefined;
  let lastTint: ControlColor | undefined;
  let scale = 1;

  function reset() {
    Object.assign(object, initial);
    syncControls();
  }

  function syncControls() {
    mounted.setControlValue("position-x", object.x);
    mounted.setControlValue("tint", object.tint);
    mounted.setControlValue("wireframe", object.wireframe);
  }

  function worldAt(point: InputPoint, size: InputPoint) {
    const frame = camera.frame(size, { center, zoom: 1 });
    if (!frame) return;
    try {
      const { origin, size: span } = frame.clipRect;
      if (point.some((value, axis) => value < origin[axis] || value >= origin[axis] + span[axis])) return;
      return frame.pixelToWorld(point);
    } finally {
      frame.dispose();
    }
  }

  function pan(point: InputPoint, size: InputPoint) {
    if (!grip) return;
    const world = worldAt(point, size);
    if (world) center = [center[0] + (grip[0] - world[0]), center[1] + (grip[1] - world[1])];
  }

  function routeCamera(event: InputEvent, size: InputPoint) {
    switch (event.type) {
      case "primary":
        if (event.down) grip = worldAt(event.position, size);
        else {
          pan(event.position, size);
          grip = undefined;
        }
        break;
      case "pointer-moved": pan(event.position, size); break;
      case "focus": if (!event.focused) grip = undefined; break;
      case "cancel":
      case "pointer-left": grip = undefined;
    }
  }

  function updateInput(size: InputPoint) {
    const { scene, changes } = mounted.updateControls(input.read().changes, scale);
    for (const event of scene) routeCamera(event, size);
    let sync = false;
    for (const change of changes) {
      if (change.type === "pressed") {
        if (change.key === "reset") {
          Object.assign(object, initial);
          sync = true;
        }
        continue;
      }
      const { key, value } = change;
      if (key === "position-x" && typeof value === "number" && value >= min && value <= max) {
        object.x = value;
      } else if (key === "wireframe" && typeof value === "boolean") {
        object.wireframe = value;
      } else if (key === "tint" && isTint(value)) {
        object.tint = value;
      }
    }
    if (sync) syncControls();
  }

  return {
    input: {
      push: input.push,
      canvasPosition: input.canvasPosition,
      resetPointer: input.resetPointer,
      resize(width: number, height: number) {
        mounted.resize(width, height);
        return mounted.drawableSize();
      },
    },
    resetObject() {
      updateInput(mounted.drawableSize());
      reset();
    },
    draw(_width: number, _height: number, pixelsPerPoint: number) {
      scale = pixelsPerPoint;
      const size = mounted.drawableSize();
      updateInput(size);
      const frame = camera.frame(size, { center, zoom: 1 });
      if (!frame) return;
      try {
        const [x, y, origin] = frame.worldToClip;
        mounted.setSceneClip(frame.clipRect);
        mounted.setInspection2d({ grid: data.grid, worldToClip: frame.worldToClip });
        mounted.setTransform2d([x, y, [origin[0] + x[0] * object.x, origin[1]]]);
        if (!lastTint || lastTint.some((byte, index) => byte !== object.tint[index])) {
          const color = linearTint(object.tint);
          mounted.setIndexedMesh({
            indices: rectangle.indices,
            vertices: rectangle.vertices.map(({ position }) => ({ position, color })),
          });
          lastTint = object.tint;
        }
        mounted.setTriangleDisplay(object.wireframe ? "overlay" : "fill");
        mounted.draw();
      } finally {
        frame.dispose();
      }
    },
    dispose() {
      input.dispose();
      mounted.dispose();
    },
  };
}

function isTint(value: unknown): value is ControlColor {
  return Array.isArray(value) && value.length === 3 &&
    value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255);
}

function linearTint([r, g, b]: ControlColor): VertexColor {
  function channel(byte: number) {
    const srgb = byte / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  }
  return [channel(r), channel(g), channel(b)];
}

