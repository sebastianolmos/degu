# Scene tree · 016

Launch from the repository root. Build the web modules first if needed.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- scene-tree` |
| Gallery | `npm run dev` · [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=scene-tree) and [TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=scene-tree) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 016](http://127.0.0.1:8000/?scene=scene-tree) |

| Action | Native keys | Browser controls |
|---|---|---|
| Select vehicle | **1** / **2** | **Vehicle** |
| Move the selected parent | **Left** / **Right** | **Parent offset X** |
| Select wheel | **F** | **Wheel** |
| Pause or resume | **Space** | **Pause wheels** / **Resume wheels** |
| Reset | **R** | **Reset scene** |

Record each result by client. Native Rust reports the pose in the window title.
The three browser routes report it below the canvas.

- [ ] Confirm two vehicles, four spokes in phase and a ring around A's front wheel.
- [ ] Pause and check A Front reads local `(0.18, -0.13)` and world `(-0.37, -0.13)`.
- [ ] Move A one step right. A's body and both wheels move together. The local readout stays fixed and the world readout becomes `(-0.32, -0.13)`.
- [ ] Select Rear and check A's world readout becomes `(-0.68, -0.13)`. Select B, then Front, and check `(0.73, -0.13)`. Select A again and check that its offset is `0.05`.
- [ ] Resume. The four spokes keep the same angle as they spin about fixed centers. Reset and check that A Front, zero offsets and the initial running state return.
- [ ] Resize wide and tall. The readout stays in world units and the wheels stay circular. Move both parents to each extreme and check that the vehicles remain within the view.
- [ ] Minimize and restore natively. On the web, hide and return to the tab. Check that the wheel angle resumes from the retained phase.
- [ ] Reopen from a direct link and switch gallery clients. Check the initial pose, selection and a fresh drawing loop. In the browser, tab through the controls and adjust the slider from the keyboard.

Each view registers one body, one wheel and one selection ring. A wheel has
its own local pose under its vehicle parent. Its world pose combines both
transforms, and the drawable fit is applied after that composition.
Geometry is generated from the shared lesson data under the repository license.

[Scene data](../shared/scene-tree.json) ·
[Scene tree API](../../docs/api/contract.md#scene-tree--016) ·
[Panel test](../../apps/gallery/test/scene-tree-controls.test.mjs) ·
[Browser routes and submission test](../../apps/gallery/test/direct-links.test.mjs)
