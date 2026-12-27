# Collision circles · 023

Launch from the repository root.

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- collision-circles` |
| Gallery | `npm run dev` · [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=collision-circles) and [TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=collision-circles) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 023](http://127.0.0.1:8000/?scene=collision-circles) |

Build the web modules first using the [setup guide](../../docs/development/setup.md).
Record each check by client. In the browser, try the panel and the shortcuts with
the canvas focused.

## Controls

| Control | Browsers | Native Rust |
|---|---|---|
| Distance | Slider from 0 to 160 in steps of 1 | **←** / **→** change the distance by 1; hold to move continuously |
| Sprite bounds | Checkbox, on initially | **B** toggles the outlines |
| Collision circles | Checkbox, on initially | **C** toggles the disks |
| Bounds overlap / Tangent / Circle overlap | Buttons set 70, 44 and 32 | **1**, **2**, **3** set the same distances |
| Reset | Button restores 112 and both aids | **R** restores the same initial state |

## Expected results

| Distance | Observable result |
|---|---|
| 112 | Separated fish, disjoint outlines and separated cyan disks. Readout `Separated`. |
| 70 | Overlapping sprite rectangles with separated cyan disks. Readout `Separated`. |
| 45 / 44 / 43 | Just outside, exact tangency and just inside. Readouts `Separated`, `Tangent` and `Overlapping`; disks turn amber at 44 and remain amber at 43. |
| 32 | Both translucent amber fills and sprites overlap while the fish underneath remains visible. Readout `Overlapping`. |

- [ ] Observe the two tinted fish facing each other on the 480 × 270 board. The left fish stays at `(-72, 0)` and the right starts 112 units away. The light outlines surround each full sprite rectangle, and the cyan disks are centered on the fish with radii 26 and 18.
- [ ] Use **Bounds overlap** / **1** for 70. The rectangles overlap while the cyan disks stay separate and the readout remains `Separated`.
- [ ] Use the slider or **←/→** through 45, 44 and 43. Check the readouts `Separated`, `Tangent`, `Overlapping`; the disks turn amber at 44. Check that the tangent state counts as contact even if a single pixel varies with rasterization.
- [ ] Use **Circle overlap** / **3** for 32. Both amber fills overlap and the sprites beneath stay visible. The readout reports the distance, radius sum 44 and `Overlapping`.
- [ ] Toggle **Sprite bounds** / **B** and **Collision circles** / **C** through all four combinations. The reading, distance, radius sum and contact state stay available, and the remaining aid still aligns with the sprite.
- [ ] Hide one or both aids, then resize wide and tall. The board stays uniformly framed, the disks remain round and centered, and the distance, selections and result persist.
- [ ] Hide the aids and move the slider to a new distance while the canvas is at zero width or height. Restore the size and check that the last valid selection and state appear.
- [ ] Use **Reset** / **R**. The distance returns to 112, both aids are enabled and the state is `Separated`; the browser panel announces the contact change when the state changes.
- [ ] On desktop, minimize and restore the native window. In the gallery, switch clients or lessons and return. On the standalone page, reload. Every fresh mount starts at distance 112 with both aids enabled and one image registered per view.
- [ ] In TypeScript, check that one 160 × 96 fish upload supplies both sprites and that a failed download, invalid image or teardown with a pending image request leaves no late draw or upload.

A single tinted image supplies both fish with a horizontal mirror on the right. The
scene computes contact from the squared center distance against `(26 + 18)²`,
submits the board, sprites and ordered collider overlays with one camera
transform and preserves the state across drag, resize and reset.

[Source assets and license](../shared/textures/README.md#sprites-and-alpha-assets) ·
[Collider API](../../docs/api/contract.md#collider-overlays--023) ·
[Panel tests](../../apps/gallery/test/collision-circles-controls.test.mjs) ·
[Browser routes](../../apps/gallery/test/direct-links.test.mjs)
