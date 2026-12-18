# Public API examples

Use the runnable scenes for current call patterns and the
[public contract](contract.md) for behavior, validation, and errors.
See [API design sketches](design-sketches.md) when discussing planned features.

## RGB triangle

The [Rust scene](../../demos/rust/src/scenes/rgb_triangle.rs) uses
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
