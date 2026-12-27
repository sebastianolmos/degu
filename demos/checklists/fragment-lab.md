# Fragment lab · 020

Launch from the repository root. Build the web modules first if the lesson
artifacts are not current.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- fragment-lab` |
| Gallery Rust/Wasm | `npm run dev` · [Open in Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=fragment-lab) |
| Gallery TypeScript | `npm run dev` · [Open in TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=fragment-lab) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 020](http://127.0.0.1:8000/?scene=fragment-lab) |

| Browser control | Native equivalent | Range, initial value and result |
|---|---|---|
| **Split** | **← / →** | 0–100%, step 1 percentage point, initial 50%. The vertical boundary follows the percentage. At 0% the inside is turquoise; at 100% it is amber. |
| **WGSL fragment shader** + **Apply shader** | Edit the working file printed in the terminal, save, return and press **F5** | The web editor highlights comments, keywords, types, builtins, functions, variables, attributes, numbers, operators and punctuation using the palette in `demos/rust/web/wgsl-theme.css`. Editing changes only the draft. Applying a valid source replaces the fragment rule while keeping the current split and geometry. Swapping the two color arguments of `mix` inverts the colors across the current split. |
| Invalid edit then repair | Same missing-semicolon edit and **F5** | Removing the semicolon from the `return` line and applying shows the compiler diagnostic with line and column when provided. The square keeps the last valid material and **Split** keeps working. Repairing the source and applying clears the diagnostic and activates the repaired rule. |
| **Examples** buttons | **1–6** | In the three web routes, each button loads its shared WGSL into the editor as a draft, highlights the choice and shows a short description without compiling or drawing; use **Apply shader** to try it, and **Apply starter** clears the description and selection. Natively the terminal lists the numbered titles and descriptions; pressing **1–6** replaces the working file with that shared shader and applies it, preserving the current split. |
| **Apply starter** | **R** | Restores the original source in the browser editor and applies it at the current split. Natively it applies the built-in starter without overwriting the working file. |
| Native working file | — | A unique copy of the starter in the system temporary directory. Its full path is printed once on launch and the file is kept after exit. An unreadable file reports an error and can be retried with **F5** after fixing it. |

The three web routes share one keyboard-accessible panel with a labeled
multiline editor, **Split** output, state readout and diagnostic area. Editing
does not start compilation; the view, slider and draft stay available while a
candidate compiles. The state distinguishes **Draft**, **Compiling…**,
**Applied** and **Rejected**. A stale completion or a pending edit discarded on
pagehide never changes the next session or triggers a late draw.

Rust native and Rust/Wasm share the scene, shader template and JSON data.
TypeScript uses the public facade with the same JSON and shared WGSL text.
Each mount starts at 50% and the original starter source. Native shows the
split percentage and a brief state in the window title, prints the full
diagnostic in the terminal, and keeps the working file separate from the
checkout. Reopening the lesson in any client starts a fresh session.

## Manual checks

Record each result by client:

- [x] **Initial scene** — An opaque centered square occupies 75% of the shorter
      visible dimension over a dark background. Left is amber and right is
      turquoise with a vertical division at the middle. The scene draws on
      demand without a continuous animation loop.
- [x] **Split extremes** — Move **Split** or press **← / →**. The percentage and
      boundary follow in 1-point steps. At 0% the inside is turquoise; at 100%
      it is amber. Resize the window or canvas and confirm the square stays
      centered and proportional with the current split.
- [x] **Valid edit and apply** — In the browser change the two color arguments
      of `mix` from `(amber, turquoise, ...)` to `(turquoise, amber, ...)` and
      choose **Apply shader**. In native edit the announced working file, save
      and press **F5**. The colors invert at the current split while geometry
      and contour stay fixed. Editing before applying does not redraw or compile.
- [x] **Shader error and recovery** — Remove the semicolon from the `return`
      line and apply. The diagnostic shows the compiler message with line and
      column when available. The square keeps its last valid rule and **Split**
      still works during the rejection. Repair the source and apply again; the
      diagnostic clears and the repaired rule appears.
- [x] **Examples picker** — In each web route open the six example buttons,
      load one and read its description. The shared source appears in the editor
      as **Draft** without compiling or drawing; a manual edit clears the
      button highlight. Apply the example, check that **Split** changes its
      pattern, then use **Apply starter** to clear the description and
      selection. Natively press **1–6**, read the printed title and description,
      confirm the working file now contains that example and the pattern follows
      **Split**; then edit the file and press **F5** to apply the edit. The
      shared files are under
      [`demos/shared/shaders/fragment-lab-examples/`](../shared/shaders/fragment-lab-examples/).
- [x] **Starter restore** — Change the source and split, then choose **Apply
      starter** or press **R**. The original colors and division rule return at
      the current split. In the browser the editor shows the starter text again.
      Natively the working file keeps the user's edits.
- [x] **Web syntax highlighting** — In each web route inspect the starter and
      several examples: comments, keywords, types, builtins, functions,
      variables, attributes, numbers, operators and punctuation use distinct
      colors from the editable palette, including on long lines and while
      scrolling. Typing, selecting, copying and using the keyboard keep the
      caret aligned with the colored text; editing manually refreshes the
      colors, and `Apply starter` restores the original highlighted draft.
- [x] **Web panel width and wrapping** — In the gallery on a wide window drag
      the panel divider left and right, use its keyboard arrows/Home/End and
      double-click to reset. The editor and whole panel resize together while
      the canvas keeps the remaining width without overlap. Long lines wrap to
      the new editor width with no horizontal scrollbar, and colored text,
      caret, selection and vertical scrolling stay aligned in all three web
      routes. At narrow widths the panel stacks normally without a divider.
- [x] **Web focus, state and pending compile** — In each web route edit with the
      keyboard; keys, selection and focus stay in the panel. The readout moves
      through **Draft**, **Compiling…**, **Applied** and **Rejected**. Move
      **Split** while a deferred edit compiles and confirm the active material
      keeps updating. Check density and wide, tall and zero-size states; restore
      without losing split or material.
- [x] **Web close and remount** — Leave or pagehide while an edit is still
      compiling, then reopen or switch client. No late draw or old completion
      changes the new session; the remounted lesson starts with the starter
      source at 50%.
- [x] **Native file and suspend** — Confirm the printed working file path is
      outside the checkout and survives exit. Make it unreadable, press **F5** to
      see the error, restore access, then press **F5** again to apply. Minimize
      and restore the window and confirm proportion, material and percentage
      survive.
- [x] **TypeScript failure diagnostic** — If practical, inspect a real GPU
      compiler failure in the TypeScript route and confirm the diagnostic text
      identifies the phase, message and optional location while the last valid
      material remains visible.

| Client | Result | Notes |
|---|---|---|
| Native Rust | Confirmed | All checklist items pass. |
| Gallery Rust/Wasm | Confirmed | All checklist items pass. |
| Gallery TypeScript | Confirmed | All checklist items pass. |
| Standalone Rust/Wasm | Confirmed | All checklist items pass. |

The lesson data in [`fragment-lab.json`](../shared/fragment-lab.json) is
original DEGU content under the [repository MIT license](../../LICENSE): it
stores the background, the 75% frame factor, the split limits, step and initial
value. The starter [`fragment-lab-v1.wgsl`](../shared/shaders/fragment-lab-v1.wgsl)
is also original DEGU WGSL under the MIT license; its provenance is recorded in
[the shared shader README](../shared/shaders/README.md). The fixed vertex stage
is the library's `fragment-material-v1-vertex.wgsl`. The square mesh is
generated in each scene from four XY/UV vertices and six indices.

[Scene data](../shared/fragment-lab.json) ·
[Starter WGSL](../shared/shaders/fragment-lab-v1.wgsl) ·
[Editable fragment API](../../docs/api/contract.md#editable-fragment-material--020) ·
[Syntax highlighting system](../../docs/architecture/wgsl-highlighting.md) ·
[Rust scene](../rust/src/scenes/fragment_lab/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/fragment-lab.ts) ·
[Panel test](../../apps/gallery/test/fragment-lab-controls.test.mjs) ·
[Browser routes and controls test](../../apps/gallery/test/direct-links.test.mjs) ·
[Facade test](../../apps/gallery/test/fragment-material.test.mjs) ·
[GPU readback](../../crates/degu-gfx/src/vertex_color.rs)
`samples_editable_fragment_material_with_parameter_updates_rejections_and_replacement`
