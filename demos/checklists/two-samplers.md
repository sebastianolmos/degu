# Two samplers · 018

Launch from the repository root. Build the web modules first if needed.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- two-samplers` |
| Gallery | `npm run dev` · [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=two-samplers) and [TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=two-samplers) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 018](http://127.0.0.1:8000/?scene=two-samplers) |

| Action | Native keys | Browser controls |
|---|---|---|
| Move the split by one physical column | **←** / **→** in **Split** | **Split position** slider (0–quad width, step 1) or drag inside the quad |
| Change the blend by one percentage point | **←** / **→** in **Blend** | **Blend weight** slider (0–100%, step 0.1) |
| Switch mode while keeping both values | **M** | **Mode** selector: **Split** / **Blend** |
| Toggle one slot filter | **A** / **B** | **Filter A** / **Filter B** selectors: **Nearest** / **Linear** |
| Reset mode, values and filters | **R** | **Reset** |

Record each result by client. Native Rust prints the controls in the terminal
and reports the active mode, split column or blend percentage, and both filters
in the window title. The three browser routes report the same values below the
canvas. The TypeScript gallery shows **Loading textures…** and keeps the
controls disabled until both PNG requests succeed; reopening retries after a
failure.

- [ ] Check the dark background and centered square. In **Split**, the warm
      checker pattern A is on the left with **Nearest**, and the cold stripe
      pattern B is on the right with **Linear**. The border aligns with a
      drawable column. A's marker is in the top-left corner and B's in the
      top-right. The readout shows the local column and quad width.
- [ ] Drag or click inside the quad with the primary button. The split follows
      the pointer X and clamps at both quad edges. Near either edge only one
      pattern remains. Changing one physical column changes only that column.
- [ ] Release outside the canvas, lose focus or resize during a drag. The
      gesture ends and keeps the last split value. Return and move without
      pressing; the split stays fixed. A fresh press starts a new drag.
- [ ] Switch to **Blend**. The split value is retained. The pointer over the
      quad leaves the blend unchanged. At 0% only A is visible, at 100% only B,
      and at 50% both samples average in linear RGB while the quad stays opaque.
- [ ] Return to **Split** and confirm the previous split column returns. Switch
      back to **Blend** and confirm the previous weight returns.
- [ ] Toggle **Filter A** and **Filter B** independently in both modes. In
      Split each changes the texel sharpness of its own side. In Blend, changing
      A at weight 100% or B at weight 0% leaves the visible pixels unchanged.
- [ ] Press **Reset**. Mode, both retained values and both filters return to
      **Split**, 50%, 50%, **Nearest** and **Linear**.
- [ ] Resize wide and tall. The square stays centered with a fixed aspect, the
      normalized split scales with the new quad width, and the slider range and
      readout follow the physical columns. In the browser, repeat after
      scrolling, changing browser zoom or monitor density, and confirming that
      pointer positions still match the shader column.
- [ ] Suspend at zero width and zero height, then restore. Drawing pauses and
      returns with the same settings and framing. Minimize and restore natively.
- [ ] Switch clients in the gallery, reopen standalone Rust/Wasm, and open a
      fresh native window. Each mount starts at the initial split, blend, filters
      and loading state.

The scene stores the normalized split fraction separately from the blend
weight, computes integer quad bounds from the shorter drawable side, and sends
the library a typed split column or blend weight each frame. The two PNGs are
procedural DEGU artwork under the repository MIT license; see
[source assets and credits](../shared/textures/README.md).

[Scene data](../shared/two-samplers.json) ·
[Rust scene](../rust/src/scenes/two_samplers/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/two-samplers.ts) ·
[Texture pair API](../../docs/api/textures.md#texture-pairs--018) ·
[Panel test](../../apps/gallery/test/two-samplers-controls.test.mjs) ·
[Browser routes and submission test](../../apps/gallery/test/direct-links.test.mjs) ·
[GPU readback](../../crates/degu-gfx/src/vertex_color.rs) `samples_two_texture_pairs_with_split_blend_filters_and_safe_replacement`
