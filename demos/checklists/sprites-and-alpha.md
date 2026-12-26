# Sprites and alpha · 015

Launch from the repository root.

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- sprites-and-alpha` |
| Gallery | `npm run dev` · [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=sprites-and-alpha) and [TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=sprites-and-alpha) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 015](http://127.0.0.1:8000/?scene=sprites-and-alpha) |

Build the web modules first using the [setup guide](../../docs/development/setup.md).
Record each check by client. In the browser, try the panel and the shortcuts
with the canvas focused.

- [ ] Observe the tiled floor and the initial overlap. Turquoise A is behind amber B, and both face right.
- [ ] Watch the two fish oscillate in opposite vertical directions. Crossing heights preserves their selected drawing order.
- [ ] Press **O** repeatedly in motion. The drawing order changes and the positions follow their current trajectories.
- [ ] Press **F** in motion. A's eye and tail trade sides and B keeps its orientation.
- [ ] Press **Space** during overlap. Try **F** again while paused. The pose stays fixed and the controls respond.
- [ ] With a fixed pose, press **O** twice. The first swap changes only the overlap. The second restores it.
- [ ] Press **M** to compare Blend and Cutout. The cutout body is opaque and the low-alpha parts of the fins disappear.
- [ ] Inspect fins and contours over both light and dark tiles. Look for smooth edges without dark or colored fringes in Blend with Linear.
- [ ] Press **N** to switch between Linear and Nearest. The fish edges change and the tiled floor retains its filter.
- [ ] Press **R**. The initial pose, stacking, orientation, Blend, Linear and motion return.
- [ ] Resize wide and tall. The scene stays centered and square, and the controls retain their settings.
- [ ] On desktop, minimize and restore. The motion resumes from the retained phase.
- [ ] In the browser, hide the tab and return. Check that elapsed hidden time does not affect the phase.
- [ ] Switch clients in the gallery and reopen the lesson. Repeat in standalone Rust/Wasm. Each new mount starts in the initial state with one animation loop.

A single image supplies both fish. The scene advances a host-fed clock,
composes both transforms in logical units, optionally reverses the two
draw descriptors, and submits the floor followed by the ordered sprites.

[Source assets and license](../shared/textures/README.md) ·
[Sprite API](../../docs/api/textures.md#sprites-and-alpha--015) ·
[Panel tests](../../apps/gallery/test/sprites-and-alpha-controls.test.mjs) ·
[Browser routes](../../apps/gallery/test/direct-links.test.mjs)
