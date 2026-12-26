# Moon orbit · 017

Launch from the repository root. Build the web modules first if needed.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- moon-orbit` |
| Gallery | `npm run dev` · [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=moon-orbit) and [TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=moon-orbit) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 017](http://127.0.0.1:8000/?scene=moon-orbit) |

| Action | Native keys | Browser controls |
|---|---|---|
| Rotate the planet | **Q** / **E**, 15° steps from −180° to 180° | **Planet rotation** slider, same range and step |
| Scale the planet uniformly | **↓** / **↑**, 0.10× steps from 0.50× to 1.50× | **Planet scale** slider, same range and step |
| Pause or resume the orbit | **Space** | **Pause orbit** / **Resume orbit** |
| Reset the scene | **R** | **Reset scene** |

Record each result by client. Native Rust reports the planet rotation, scale,
center distance and motion state in the window title. The three browser routes
report them below the canvas.

- [ ] Check a dark background with a centered turquoise planet, a small light
      marker near its edge, a faint circular guide and a light moon. The planet
      starts at 0° and 1.00×; the moon starts at `(0.75, 0)` and orbits
      counterclockwise once every four seconds.
- [ ] Pause the moon, rotate the planet to 90° and check that the marker turns
      around the center while the moon, guide and center distance stay fixed.
- [ ] With the orbit paused, change the scale to 1.50× and then 0.50×. The
      planet and marker change size, the moon keeps its size and position, the
      guide stays centered and the readout stays at 0.75.
- [ ] Resume. The moon continues from its held phase without a jump.
- [ ] Reset. The planet returns to 0° and 1.00×, the moon returns to its
      starting point and the orbit is running again.
- [ ] Resize wide and tall. The guide and disks keep their proportions, the
      orbit stays fully visible and the center distance remains 0.75.
- [ ] Minimize and restore natively. On the web, hide and return to the tab.
      The orbit resumes from the retained phase without accumulating hidden
      time.
- [ ] Reopen from a direct link and switch gallery clients. Check the initial
      configuration, the controls and a fresh drawing loop. In the browser, tab
      through the controls and adjust both sliders from the keyboard.

Each view registers one guide ring and three disks for the planet, marker and
moon, drawn in that order. The shared center node has two independent branches:
the planet branch carries rotation and uniform scale with the marker as its
child, and the orbit branch carries only the phase with the moon at local
`(0.75, 0)`. World poses compose each branch from the center and then apply the
uniform drawable fit.

All geometry is generated procedurally from the shared lesson data under the
repository's [MIT license](../../LICENSE). There are no external images,
textures or third-party credits.

[Scene data](../shared/moon-orbit.json) ·
[Scene tree API](../../docs/api/contract.md#scene-tree--016) ·
[Panel test](../../apps/gallery/test/moon-orbit-controls.test.mjs) ·
[Browser routes and submission test](../../apps/gallery/test/direct-links.test.mjs)
