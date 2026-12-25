# Texture sampling · 014

From the repository root, run `cargo run --locked -p degu-demos -- texture-sampling`.
Follow the [gallery setup](../../docs/development/setup.md#run-the-gallery) for
[Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=texture-sampling) and
[TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=texture-sampling).
The [standalone setup](../../docs/development/setup.md#standalone-rustwasm)
serves the [same Rust lesson](http://127.0.0.1:8000/?scene=texture-sampling).

1. Check the initial PNG with **UV scale 1.0**, **Clamp**, **Nearest**, and
   **Color (sRGB)**. The white arrow points up. Read the corners clockwise
   from the top left as the red square, green wedge, yellow cross, and blue L.
   On native Rust, check that the title reads **Showing PNG** without pressing
   a key after opening the window.
2. Use **Left/Right** natively or **UV scale** in the browser. At 0 with Clamp
   and Nearest the entire square takes the top-left texel. At 2, Clamp extends
   the right and bottom edges. Press **A** or use **Address** to select Repeat.
   Look for four copies. Use **F** or **Filter** to compare the hard texel
   boundaries in Nearest with the smoother transitions in Linear.
3. Use **I** or **Image** to load JPEG and then PNG. Check that orientation
   stays consistent and the previous image remains during a pending load.
   Press **C** or use **Interpretation** to compare the central patch at UV
   scale 1.0. **Linear data** makes the same PNG gray patch lighter.
4. Resize the view and confirm the chart stays square. Minimize and restore
   the native window, or navigate away and reopen in the browser. Use **R**
   or **Reset** to restore PNG and the initial sampler settings.

[Rust scene](../rust/src/scenes/texture_sampling/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/texture-sampling.ts) ·
[Charts and credits](../shared/textures/README.md) ·
[Browser control regression](../../apps/gallery/test/texture-sampling-controls.test.mjs) ·
[Browser direct-link regression](../../apps/gallery/test/direct-links.test.mjs)

[API and examples](../../docs/api/textures.md) ·
[GPU readback](../../crates/degu-gfx/src/vertex_color.rs) `samples_the_texture_chart_and_preserves_rgb_replacement`
