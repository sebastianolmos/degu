# Consumer sketches

These are consumer usage sketches. Validate the [contracts](contract.md) before freezing signatures. The examples assume imported types and existing host objects where omitted.

## Triangle · 002

Use one Rust function in both hosts. The native runner owns its loop. The web adapter mounts on the supplied canvas.

```rust
use degu_gfx::prelude::*;

fn triangle(view: &mut View) -> Result<()> {
    view.scene_mut().add(Primitive::triangle(), Material::vertex_color())?;
    Ok(())
}
```

```rust
fn main() -> degu_gfx::Result<()> {
    degu_gfx::run(triangle)
}
```

```rust
async fn mount(canvas: HtmlCanvasElement) -> degu_gfx::Result<WebView> {
    degu_gfx::web::mount(canvas, triangle).await
}
```

The TS consumer imports from the public ESM package. Keep the view until unmount, then call view.dispose().

```ts
import { createView, Primitive, Material } from "@degu-gfx/core";

const view = await createView(canvas);
view.scene.add(Primitive.triangle(), Material.vertexColor());
view.start();
```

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

## Named attributes and interactive controls

A material consuming temperature must request the format below. Panel changes should reach the same update function as DOM changes.

```ts
const surface = view.resources.createMesh({
  positions, normals, uv0, indices,
  attributes: {
    temperature: { format: "float32", data: temperatures }
  }
});
```

```ts
const panel = view.ui.panel("water", "Water");
panel.slider("amplitude", { label: "Amplitude", min: 0, max: 1, value: 0.25 });
panel.checkbox("wire", { label: "Edges", value: false });
panel.button("reset", "Reset");
```

```rust
let panel = view.ui_mut().panel("water", "Water")?;
panel.slider("amplitude", "Amplitude", 0.0..=1.0, 0.25)?;
panel.checkbox("wire", "Edges", false)?;
panel.button("reset", "Reset")?;
```

```ts
view.debug.axes({ length: 3 });
view.debug.grid({ plane: "xy", spacing: 1, color: "#ffffff" });
view.debug.wireframe({ target: node, mode: "overlay" });
view.debug.frustum(orbit, { color: "#ffff00" });
view.debug.preview("depth", { mode: "inset", linearize: true });
```

## Sea Animation · stress test of the design

This consumer belongs outside the library. The application supplies loaded assets, camera setup, controls including deck selection, presets and hull sampling. Keep one clock and three Gerstner waves with matching derivatives on CPU and GPU. Freeze time to compare samples. Avoid per-frame readback. The material combines two layers before lighting and an emissive layer afterward.

```rust
fn sea(view: &mut View, assets: SeaAssets) -> Result<()> {
    let water = assets.water_material;
    let ocean = view.scene_mut().add(Primitive::grid_xy(512, 512), water)?;
    let ship = view.scene_mut().instantiate(assets.ship)?;
    let (global, deck) = setup_cameras(view, ship)?;
    let mut waves = Waves::preset(1);
    let mut time = 0.0_f32;
    let mut paused = false;

    view.on_update(move |frame| {
        if let Some(a) = frame.ui.changed_f32("water", "amplitude") {
            waves.set_amplitude(a);
        }
        if frame.input.pressed(Key::Space) {
            frame.debug.toggle_wireframe(ocean)?;
        }
        if frame.input.pressed(Key::KeyP) { paused = !paused; }
        if !paused { time += frame.dt; }
        frame.resources.set_params(water, waves.uniforms(time))?;
        let pose = sample_hull(&waves, time);
        frame.scene.set_transform(ship, pose)?;
        frame.set_camera(if frame.ui.checked("water", "deck") { deck } else { global })?;
        Ok(())
    });
    Ok(())
}
```

```ts
const { water, shipModel } = await loadSeaAssets(view);
const ocean = view.scene.add(Primitive.gridXY(512, 512), water);
const ship = view.scene.instantiate(shipModel);
const { global, deck } = setupCameras(view, ship);
const waves = createWaves(1);
let time = 0;
let paused = false;

view.onUpdate(frame => {
  const a = frame.ui.changed("water", "amplitude");
  if (a !== undefined) waves.setAmplitude(a);
  if (frame.input.pressed("Space")) frame.debug.toggleWireframe(ocean);
  if (frame.input.pressed("KeyP")) paused = !paused;
  if (!paused) time += frame.dt;

  frame.resources.setParams(water, waves.uniforms(time));
  frame.scene.setTransform(ship, sampleHull(waves, time));
  frame.setCamera(frame.ui.checked("water", "deck") ? deck : global);
});
view.start();
```
