# Public API examples

Use the runnable scenes for current call patterns and the
[public contract](contract.md) for behavior, validation, and errors.
See [API design sketches](design-sketches.md) when discussing planned features.

## RGB triangle

The [Rust scene](../../demos/rust/src/scenes/rgb_triangle/mod.rs) uses
`Triangle::primitive` or `Triangle::from_vertices` followed by
`View::set_triangle`. It serves both desktop and Wasm. The
[TypeScript scene](../../demos/typescript/src/scenes/rgb-triangle.ts) mounts
a view with `createView(canvas, clearColor)` and calls `setTriangle` through
`@degu-gfx/core`. See the [triangle contract](contract.md#4-primitives).

## Shared geometry · 003–007

Register geometry once on a mounted view and give each placement its own pose.

```rust
use degu_gfx::{IndexedMesh, Transform2d};

let mesh = view.register_mesh(IndexedMesh::circle(0.2, 0.0, 24, [0.2, 0.6, 1.0])?)?;
let left = view.add_placement(mesh, Transform2d::from_translation([-0.5, 0.0]))?;
let right = view.add_placement(mesh, Transform2d::from_translation([0.5, 0.0]))?;
view.set_placement_transform_2d(
    right,
    Transform2d::from_columns([[1.0, 0.0], [0.45, 1.0], [0.5, 0.0]]),
)?;
view.draw(|| {})?;

view.remove_placement(left)?;
view.remove_placement(right)?;
view.release_mesh(mesh)?;
```

```ts
import { createCircle } from "@degu-gfx/core";

const mesh = view.registerMesh(await createCircle({ radius: 0.2, sides: 24, color: [0.2, 0.6, 1] }));
const left = view.addPlacement(mesh, [[1, 0], [0, 1], [-0.5, 0]]);
const right = view.addPlacement(mesh, [[1, 0], [0, 1], [0.5, 0]]);
view.setPlacementTransform2d(right, [[1, 0], [0.45, 1], [0.5, 0]]);
view.draw();

view.removePlacement(left);
view.removePlacement(right);
view.releaseMesh(mesh);
```

## Texture sampling

Pass explicit XY/UV vertices and a PNG or JPEG supplied by the host.
The same vertex data maps the full image at scale 1 and repeats it twice along
each axis at scale 2 with Repeat. See the
[texture sampling contract](contract.md#texture-sampling--014) and the
[runnable lesson](../../demos/README.md#texture-sampling) in Rust and TypeScript.

```rust
use degu_gfx::{
    TextureAddress, TextureFilter, TextureImage, TextureSampling, TexturedMesh, TexturedVertex,
    View, ViewError,
};

fn draw_texture(view: &mut View, bytes: &[u8]) -> Result<(), ViewError> {
    let vertices = [
        TexturedVertex { position: [-0.75, 0.75], uv: [0.0, 0.0] },
        TexturedVertex { position: [-0.75, -0.75], uv: [0.0, 1.0] },
        TexturedVertex { position: [0.75, -0.75], uv: [1.0, 1.0] },
        TexturedVertex { position: [0.75, 0.75], uv: [1.0, 0.0] },
    ];
    let mesh = TexturedMesh::from_parts(vertices, [0, 1, 2, 0, 2, 3])?;
    let load = view.begin_texture_load(mesh);
    // The host can decode on its loading task and finish on the view's owner.
    if view.finish_texture_load(load, TextureImage::decode(bytes))? {
        view.set_texture_sampling(TextureSampling {
            address: TextureAddress::Repeat,
            filter: TextureFilter::Nearest,
        });
        view.set_texture_uv_scale([2.0, 2.0])?;
        view.draw(|| {})?;
    }
    Ok(())
}
```

```ts
import type { TexturedCanvasView, TexturedMesh } from "@degu-gfx/core";

export async function drawTexture(view: TexturedCanvasView, url: URL): Promise<void> {
  const mesh: TexturedMesh = {
    vertices: [
      { position: [-0.75, 0.75], uv: [0, 0] },
      { position: [-0.75, -0.75], uv: [0, 1] },
      { position: [0.75, -0.75], uv: [1, 1] },
      { position: [0.75, 0.75], uv: [1, 0] },
    ],
    indices: [0, 1, 2, 0, 2, 3],
  };
  if (await view.loadTexture(mesh, async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Image request failed (${response.status}).`);
    return new Uint8Array(await response.arrayBuffer());
  })) {
    view.setTextureSampling({ address: "repeat", filter: "nearest" });
    view.setTextureUvScale([2, 2]);
    view.draw();
  }
}
```

## 2D inspection

On a mounted view with main geometry, apply the same world-to-clip correction
to the figure's pose and the fixed inspection reference. This example scales
clip X for a viewport twice as wide as it is tall.

```rust
use degu_gfx::{Grid2d, Inspection2d, Transform2d};

let world_to_clip = Transform2d::from_columns([[0.5, 0.0], [0.0, 1.0], [0.0, 0.0]]);
let inspection = Inspection2d::default()
    .with_axes(true, true, 0.5)
    .with_grid(Some(Grid2d::new(1.0, 0.25)))
    .with_world_to_clip(world_to_clip);
view.set_inspection_2d(Some(inspection))?;
let pose = Transform2d::from_translation([0.5, -0.25]);
view.set_transform_2d(pose.then(world_to_clip))?;
view.draw(|| {})?;
```

```ts
view.setInspection2d({
  localAxes: true,
  worldAxes: true,
  axisLength: 0.5,
  grid: { halfExtent: 1, spacing: 0.25 },
  worldToClip: [[0.5, 0], [0, 1], [0, 0]],
});
view.setTransform2d([[0.5, 0], [0, 1], [0.25, -0.25]]);
view.draw();
```

Changing only the figure's transform moves its local axes while the world
axes and grid stay fixed. Run the
[Local and world axes lesson](../../demos/README.md#local-and-world-axes) for
both executable implementations. See the [inspection contract](contract.md#11-inspection)
for validation and ordering.

## Orthographic camera

Use the effective drawable extent after resize. At 960×600 this camera
frames 600×900 world units in a 400×600 pixel rectangle at (280, 0).
Here the shape's local origin is placed at world (75, -40), the initial
camera center. The zoom operation computes a pose for the next frame.

```rust
use degu_gfx::{Camera2d, Transform2d, View, ViewError};

fn frame(view: &mut View, camera: Camera2d) -> Result<Camera2d, ViewError> {
    let Some(frame) = camera.frame(view.drawable_size())? else {
        return Ok(camera);
    };
    let local = Transform2d::from_translation([75.0, -40.0]);
    view.set_transform_2d(local.then(frame.world_to_clip()))?;
    view.set_scene_clip(Some(frame.clip_rect()))?;
    view.draw(|| {})?;

    let anchor = [600.0, 150.0];
    if frame.clip_rect().contains(anchor) {
        return frame.zoom_at(anchor, 2.0);
    }
    Ok(camera)
}

let camera = Camera2d::new([600.0, 900.0], [75.0, -40.0], 1.0)?;
# Ok::<(), ViewError>(())
```

```ts
import { createCamera2d, type CameraPose2d, type SceneClipView } from "@degu-gfx/core";

const camera = await createCamera2d([600, 900]);
const initialPose: CameraPose2d = { center: [75, -40], zoom: 1 };

function frame(view: SceneClipView, pose: CameraPose2d): CameraPose2d {
  const frame = camera.frame(view.drawableSize(), pose);
  if (!frame) return pose;
  try {
    const [[sx], [, sy], [tx, ty]] = frame.worldToClip;
    view.setTransform2d([[sx, 0], [0, sy], [tx + sx * 75, ty - sy * 40]]);
    view.setSceneClip(frame.clipRect);
    view.draw();

    const anchor = [600, 150] as const;
    const { origin: [x, y], size: [width, height] } = frame.clipRect;
    return x <= anchor[0] && anchor[0] < x + width &&
      y <= anchor[1] && anchor[1] < y + height ? frame.zoomAt(anchor, 2) : pose;
  } finally {
    frame.dispose();
  }
}
```

Keep positions in drawable pixels when passing them to `pixelToWorld`.
For web input, convert client coordinates using the current canvas metrics
first. See the [camera contract](contract.md#8-cameras) for the clip scope
and validation.

Run [Orthographic view](../../demos/README.md#orthographic-view) to compare
pan, cursor-anchored zoom, and resizing through both implementations.

## Input recovery

Create one state for each input-enabled view. A desktop host forwards
physical key codes from its window events. This sequence uses simulated host
events to show that blur clears Shift even if its release never arrives.

```rust
use degu_gfx::{InputEvent, InputState};

let mut input = InputState::default();
input.push(InputEvent::Focus(true));
input.push(InputEvent::Key {
    code: "ShiftLeft".into(),
    down: true,
    repeat: false,
});
input.push(InputEvent::Focus(false));
assert!(!input.key_down("ShiftLeft"));
assert_eq!(input.take_changes().last(), Some(&InputEvent::Focus(false)));
```

In TypeScript, the host sends the same sequence and reads both the snapshot
and the transitions during update.

```ts
import { createInput } from "@degu-gfx/core";

const input = await createInput();
input.push({ type: "focus", focused: true });
input.push({ type: "key", code: "ShiftLeft", down: true, repeat: false });
input.push({ type: "focus", focused: false });
const frame = input.read();
console.assert(frame.heldKeys.length === 0 && !frame.focused);
input.dispose();
```

Use the scoped host regressions to exercise capture and drawable coordinates
without interactive windows. The [input contract](contract.md#9-time-and-interaction)
defines cancellation and mapping. The runnable
[Input recovery lesson](../../demos/README.md#input-recovery) uses the same
transitions to end the current drag and retain the square's last position.
## Manual time stepping

Feed one clock from the host and draw at the cadence chosen by the caller.
The same elapsed samples produce the same fixed step counts without a view.

```rust
use degu_gfx::{StepMode, TimeStepper};

fn elapsed_example(mut update: impl FnMut(f64)) {
    let mut clock = TimeStepper::default();
    clock.set_mode(StepMode::Fixed);
    let steps = clock.advance(0.05);
    for _ in 0..steps.count {
        update(steps.seconds);
    }
    clock.set_paused(true);
    assert_eq!(clock.advance(0.05).count, 0);
}
```

```ts
import { createTimeStepper } from "@degu-gfx/core";

export async function elapsedExample(update: (seconds: number) => void) {
  const clock = await createTimeStepper();
  try {
    clock.setMode("fixed");
    const { count, seconds } = clock.advance(0.05);
    for (let i = 0; i < count; i++) update(seconds);
    clock.setPaused(true);
    console.assert(clock.advance(0.05).count === 0);
  } finally {
    clock.dispose();
  }
}
```

See [Independent clocks](../../demos/README.md#independent-clocks) for the
host update and draw paths. The sample uses the latest simulation pose
whenever a draw is due and reports rates from the lesson host.

## Interactive controls

Enable the optional `controls` crate feature for the Rust example. On the
web, `createView` already exposes the optional panel. Attach it once, route
input before updating the camera and keep application state with the scene.

```rust
fn configure_inspector(view: &mut degu_gfx::View) -> Result<(), degu_gfx::ControlsError> {
    use degu_gfx::{Control, ControlKind, ControlPanel};
    let panel = ControlPanel::new("Inspector".into(), vec![Control {
        key: "wireframe".into(),
        label: "Wireframe".into(),
        kind: ControlKind::Checkbox(false),
    }])?;
    view.set_control_panel(Some(panel));
    Ok(())
}

fn update_inspector(
    view: &mut degu_gfx::View,
    input: &mut degu_gfx::InputState,
    pixels_per_point: f32,
    update_camera: impl FnOnce(Vec<degu_gfx::InputEvent>),
) {
    use degu_gfx::{ControlChange, ControlValue, TriangleDisplay};
    let size = view.drawable_size();
    let panel = view.control_panel().expect("configured inspector");
    update_camera(panel.update(size, pixels_per_point, input.take_changes()));
    for change in panel.take_changes() {
        if let ControlChange::Changed { key, value: ControlValue::Checked(wireframe) } = change
            && key == "wireframe"
        {
            view.set_triangle_display(if wireframe { TriangleDisplay::Overlay } else { TriangleDisplay::Fill });
        }
    }
}
```

```ts
import { createInput, createView, type InputEvent } from "@degu-gfx/core";

export async function mount(
  canvas: HTMLCanvasElement,
  updateCamera: (events: readonly InputEvent[]) => void,
) {
  const input = await createInput();
  const view = await createView(canvas, [0.02, 0.03, 0.04, 1]);
  view.setControlPanel({
    title: "Inspector",
    widgets: [{ key: "wireframe", label: "Wireframe", kind: "checkbox", value: false }],
  });
  return {
    input,
    update(pixelsPerPoint: number) {
      const { scene, changes } = view.updateControls(input.read().changes, pixelsPerPoint);
      updateCamera(scene);
      for (const change of changes) {
        if (change.type === "changed" && change.key === "wireframe") {
          view.setTriangleDisplay(change.value === true ? "overlay" : "fill");
        }
      }
      view.draw();
    },
    dispose() {
      input.dispose();
      view.dispose();
    },
  };
}
```

See the [complete lesson](../../demos/README.md#minimal-inspector) for the
native, Rust/Wasm and TypeScript entry points. Its browser button updates
the same object state as the in-canvas controls.
