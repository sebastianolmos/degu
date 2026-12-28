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

## Scene tree · 016

Rotate a parent a quarter turn counterclockwise and place it at world
`(3, 4)`. A child two units along the parent's local X axis has world
origin `(3, 6)`. Move the parent by one unit along world X and the child's
world origin becomes `(4, 6)`. [Scene tree contract](contract.md#scene-tree--016)

```rust
use degu_gfx::{SceneTree2d, Transform2d, ViewError};

let mut tree = SceneTree2d::new();
let parent = tree.add_node(
    Transform2d::from_columns([[0.0, 1.0], [-1.0, 0.0], [3.0, 4.0]]),
    None,
)?;
let child = tree.add_node(Transform2d::from_translation([2.0, 0.0]), Some(parent))?;
assert_eq!(tree.world_transform(child)?.transform_point([0.0, 0.0]), [3.0, 6.0]);
tree.set_local_transform(
    parent,
    Transform2d::from_columns([[0.0, 1.0], [-1.0, 0.0], [4.0, 4.0]]),
)?;
assert_eq!(tree.world_transform(child)?.transform_point([0.0, 0.0]), [4.0, 6.0]);
# Ok::<(), ViewError>(())
```

```ts
import { createSceneTree2d } from "@degu-gfx/core";

const tree = await createSceneTree2d();
try {
  const parent = tree.addNode([[0, 1], [-1, 0], [3, 4]]);
  const child = tree.addNode([[1, 0], [0, 1], [2, 0]], parent);
  console.log(tree.worldTransform(child)[2]); // [3, 6]
  tree.setLocalTransform(parent, [[0, 1], [-1, 0], [4, 4]]);
  console.log(tree.worldTransform(child)[2]); // [4, 6]
} finally {
  tree.dispose();
}
```

## Texture sampling

See the [Rust and TypeScript examples](textures.md#rust-and-typescript-examples)
for loading and drawing a textured mesh with Repeat and Nearest sampling.

## Texture pair · 018

Install one mesh with two sRGB images, filter each slot independently, split at
a drawable column and then blend both samples in linear RGB. See the
[texture pair contract and full examples](textures.md#texture-pairs--018).

```rust
use degu_gfx::{
    TextureAddress, TextureFilter, TexturePairParameters, TextureSampling, TextureSlot,
};

view.set_texture_pair_mesh(mesh, [image_a, image_b])?;
view.set_texture_pair_sampling(
    TextureSlot::A,
    TextureSampling { address: TextureAddress::Clamp, filter: TextureFilter::Nearest },
);
view.set_texture_pair_sampling(
    TextureSlot::B,
    TextureSampling { address: TextureAddress::Clamp, filter: TextureFilter::Linear },
);
view.set_texture_pair_parameters(TexturePairParameters::Split { x: 320 })?;
view.draw(|| {})?;
view.set_texture_pair_parameters(TexturePairParameters::Blend { weight: 0.5 })?;
view.draw(|| {})?;
```

```ts
view.setTexturePairMesh(mesh, imageA, imageB);
view.setTexturePairSampling("a", { address: "clamp", filter: "nearest" });
view.setTexturePairSampling("b", { address: "clamp", filter: "linear" });
view.setTexturePairParameters({ mode: "split", x: 320 });
view.draw();
view.setTexturePairParameters({ mode: "blend", weight: 0.5 });
view.draw();
```

## Editable fragment material · 020

The editable fragment declares `fragment_main` and receives the interpolated
UV at `@location(0)`. Template v1 exposes a 16-byte uniform at group 1,
binding 0; its first component is `split`. The fixed vertex shader is
[`fragment-material-v1-vertex.wgsl`](../../crates/degu-gfx/src/shaders/fragment-material-v1-vertex.wgsl).

```wgsl
@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let color = select(vec3f(0.0, 0.5, 0.5), vec3f(1.0, 0.5, 0.0), uv.x < parameters.x);
    return vec4f(color, 1.0);
}
```

Rust prepares the candidate without borrowing the view mutably while model and
pipeline validation completes, then accepts it if it is still current. A
diagnostic leaves the previous material and parameter intact.

```rust
use degu_gfx::{
    FragmentMaterialParameters, FragmentMaterialResult, TexturedMesh, View, ViewError,
};

async fn apply_fragment(
    view: &mut View,
    mesh: TexturedMesh,
    source: &str,
) -> Result<FragmentMaterialResult, ViewError> {
    view.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.25 })?;
    let preparation = view.prepare_fragment_material(mesh, source)?;
    let prepared = preparation.finish().await?;
    match view.accept_fragment_material(prepared)? {
        result @ FragmentMaterialResult::Rejected(diagnostic) => {
            eprintln!("{} ({:?}): {}", diagnostic.code.as_str(), diagnostic.phase, diagnostic.message);
            Ok(result)
        }
        result => Ok(result),
    }
}
```

TypeScript folds preparation and acceptance into one Promise, and reports a
rejected shader through the result rather than an exception.

```ts
import type { FragmentMaterialResult, TexturedCanvasView, TexturedMesh } from "@degu-gfx/core";

export async function applyFragment(
  view: TexturedCanvasView,
  mesh: TexturedMesh,
  source: string,
): Promise<FragmentMaterialResult> {
  view.setFragmentMaterialParameters({ split: 0.25 });
  const result = await view.applyFragmentMaterial(mesh, source);
  if (result.status === "rejected") {
    const { code, phase, message, location } = result.diagnostic;
    console.warn(code, phase, message, location);
  }
  return result;
}
```

## Sprites and alpha

The [Rust and TypeScript sprite examples](textures.md#sprite-examples)
draw two overlapping quads from one image. Reverse their order, reflect
one and compare partial transparency with a cutout.

## Sprite regions · 021

Select a half-open pixel rectangle from a registered sheet with `SpriteDraw2d`
and `set_sprite_draws` in Rust or the optional `region` field on `Sprite2d` in
TypeScript. The [region contract and full examples](textures.md#sprite-regions--021)
cover bounds validation, local flipping, texel-center clamping and mixing full
images with regions.

```rust
use degu_gfx::{PixelRect, SpriteDraw2d};

let frame = PixelRect { origin: [32, 0], size: [32, 32] };
view.set_sprite_draws(&[
    SpriteDraw2d { sprite, region: None },
    SpriteDraw2d { sprite, region: Some(frame) },
])?;
view.draw(|| {})?;
```

```ts
const frame = { origin: [32, 0], size: [32, 32] } as const;
view.setSprites([sprite, { ...sprite, region: frame }]);
view.draw();
```

## Sprite groups · 024

Give ordered sprite groups one shared linear-RGB grayscale factor per group.
`set_sprite_groups` in Rust and `setSpriteGroups` in TypeScript replace the
sprite list atomically; existing `set_sprites` / `setSprites` still apply
grayscale `0`. The [group contract and full examples](textures.md#sprite-groups--024)
cover validation, empty groups, alpha preservation and uniform updates.

```rust
use degu_gfx::SpriteGroup2d;

view.set_sprite_groups(&[
    SpriteGroup2d { draws: &world_and_hud, grayscale: t },
    SpriteGroup2d { draws: &banner, grayscale: 0.0 },
])?;
view.draw(|| {})?;
```

```ts
view.setSpriteGroups([
  { draws: worldAndHud, grayscale: t },
  { draws: banner, grayscale: 0 },
]);
view.draw();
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

## Collider overlays · 023

Draw application-owned bounds and physical circles in world units with one
world-to-clip transform. The view applies the scene clip, preserves list order
and composites straight-alpha linear colors as premultiplied output. The
[collider overlay contract](contract.md#collider-overlays--023) lists the limits,
validation and error codes.

```rust
use degu_gfx::{ColliderOverlay2d, Transform2d, View, ViewError};

fn draw_colliders(view: &mut View, world_to_clip: Transform2d) -> Result<(), ViewError> {
    view.set_collider_overlays_2d(
        world_to_clip,
        &[
            ColliderOverlay2d::Bounds {
                center: [0.0, 0.0],
                size: [1.0, 0.5],
                color: [0.2, 0.9, 1.0, 1.0],
            },
            ColliderOverlay2d::Circle {
                center: [0.0, 0.0],
                radius: 0.25,
                color: [1.0, 0.7, 0.1, 0.5],
            },
        ],
    )?;
    view.draw(|| {})?;
    view.set_collider_overlays_2d(world_to_clip, &[])
}
```

```ts
import type { ColliderOverlayView, Transform2d } from "@degu-gfx/core";

function drawColliders(view: ColliderOverlayView, worldToClip: Transform2d): void {
  view.setColliderOverlays2d(worldToClip, [
    { shape: "bounds", center: [0, 0], size: [1, 0.5], color: [0.2, 0.9, 1, 1] },
    { shape: "circle", center: [0, 0], radius: 0.25, color: [1, 0.7, 0.1, 0.5] },
  ]);
  view.draw();
  view.setColliderOverlays2d(worldToClip, []);
}
```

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

## Concurrent touches

Apply touch contacts through the independent channel while a key remains held.
Cancelling one identifier preserves the other contact and the key, and resetting
only the touch channel keeps the keyboard state.

```rust
use degu_gfx::{InputEvent, InputState, TouchInputEvent};

let mut input = InputState::default();
input.push(InputEvent::Focus(true));
input.push(InputEvent::Key {
    code: "KeyA".into(),
    down: true,
    repeat: false,
});
input.push_touch(TouchInputEvent::Start {
    id: 1,
    position: [72.0, 202.0],
});
input.push_touch(TouchInputEvent::Start {
    id: 2,
    position: [408.0, 202.0],
});
input.push_touch(TouchInputEvent::Cancel { id: 1 });
assert_eq!(input.touch_position(2), Some([408.0, 202.0]));
assert!(input.key_down("KeyA"));
let changes = input.take_touch_changes();
assert_eq!(changes.len(), 3);
assert!(input.reset_touches());
assert_eq!(input.touches().count(), 0);
assert!(input.key_down("KeyA"));
```

In TypeScript, `readTouches` returns active contacts together with the drained
touch changes, and invalid identifiers or positions return `false` before
reaching the bridge.

```ts
import { createInput } from "@degu-gfx/core";

const input = await createInput();
input.push({ type: "focus", focused: true });
input.push({ type: "key", code: "KeyA", down: true, repeat: false });
input.pushTouch({ type: "start", id: 1, position: [72, 202] });
input.pushTouch({ type: "start", id: 2, position: [408, 202] });
input.pushTouch({ type: "cancel", id: 1 });
const frame = input.readTouches();
console.assert(frame.contacts.length === 1 && frame.contacts[0].id === 2);
console.assert(frame.changes.length === 3);
console.assert(input.read().heldKeys.includes("KeyA"));
console.assert(input.resetTouches() && input.read().heldKeys.includes("KeyA"));
console.assert(input.pushTouch({ type: "start", id: 1.5, position: [0, 0] }) === false);
input.dispose();
```

See the [input contract](contract.md#9-time-and-interaction) for contact
ownership, geometry resets and focus recovery.

## Virtual gamepad · 025

Configure one gamepad per view, forward the touch changes accepted by the input
channel on each update and read the effective action values. Visibility belongs
to the application; hiding removes the drawing and neutralizes active controls.

```rust
use degu_gfx::{
    TouchInputEvent, View, ViewError, VirtualGamepadConfig, VirtualGamepadPalette,
    VirtualGamepadState,
};

fn gamepad_config() -> VirtualGamepadConfig {
    VirtualGamepadConfig {
        board_size: [480.0, 270.0],
        joystick_center: [72.0, 202.0],
        joystick_radius: 40.0,
        knob_radius: 18.0,
        dead_zone: 6.0,
        button_center: [408.0, 202.0],
        button_radius: 36.0,
        palette: VirtualGamepadPalette {
            base: [0.1, 0.14, 0.18, 1.0],
            knob: [0.75, 0.8, 0.85, 1.0],
            knob_active: [0.2, 0.75, 1.0, 1.0],
            button: [0.2, 0.55, 0.35, 1.0],
            button_active: [1.0, 0.55, 0.15, 1.0],
        },
    }
}

fn configure_gamepad(view: &mut View) -> Result<(), ViewError> {
    view.set_virtual_gamepad(Some(gamepad_config()))
}

fn update_gamepad(
    view: &mut View,
    touches: &[TouchInputEvent],
    visible: bool,
) -> Result<VirtualGamepadState, ViewError> {
    let state = view.update_virtual_gamepad(touches);
    view.set_virtual_gamepad_visible(visible);
    view.draw(|| {})?;
    Ok(state)
}
```

In TypeScript, use the same configuration names in camelCase. Pass the drained
touch changes from `readTouches()` and toggle visibility without losing the
input channel.

```ts
import { createInput, createView, type VirtualGamepadConfig } from "@degu-gfx/core";

const config: VirtualGamepadConfig = {
  boardSize: [480, 270],
  joystickCenter: [72, 202],
  joystickRadius: 40,
  knobRadius: 18,
  deadZone: 6,
  buttonCenter: [408, 202],
  buttonRadius: 36,
  palette: {
    base: [0.1, 0.14, 0.18, 1],
    knob: [0.75, 0.8, 0.85, 1],
    knobActive: [0.2, 0.75, 1, 1],
    button: [0.2, 0.55, 0.35, 1],
    buttonActive: [1, 0.55, 0.15, 1],
  },
};

export async function mountGamepad(canvas: HTMLCanvasElement) {
  const view = await createView(canvas, [0.02, 0.03, 0.04, 1]);
  const input = await createInput();
  view.setVirtualGamepad(config);
  input.push({ type: "focus", focused: true });
  input.pushTouch({ type: "start", id: 1, position: [112, 202] });
  input.pushTouch({ type: "start", id: 2, position: [408, 202] });
  const state = view.updateVirtualGamepad(input.readTouches().changes);
  console.assert(state.buttonDown && Math.abs(state.direction[0] - 1) < 1e-5);
  view.setVirtualGamepadVisible(false);
  console.assert(view.updateVirtualGamepad(input.readTouches().changes).buttonDown === false);
  view.setVirtualGamepadVisible(true);
  view.setVirtualGamepad(null);
  input.dispose();
  view.dispose();
}
```

See the [gamepad contract](contract.md#virtual-gamepad--025) for validation,
ownership, framing and clipping. Run the [Concurrent touches lesson](../../demos/checklists/concurrent-touches.md)
to compare the same values with multitouch and the keyboard.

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
