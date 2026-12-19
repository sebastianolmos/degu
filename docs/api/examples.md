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
