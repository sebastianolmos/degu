# Water on a quad · 019

Launch from the repository root. Build the web modules first if needed.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- water-on-a-quad` |
| Gallery Rust/Wasm | `npm run dev` · [Open in Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=water-on-a-quad) |
| Gallery TypeScript | `npm run dev` · [Open in TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=water-on-a-quad) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 019](http://127.0.0.1:8000/?scene=water-on-a-quad) |

| Browser control | Native equivalent | Range, initial value and result |
|---|---|---|
| **X strength** | **1** and **← / →** | 0–12% of texture width, step 1 percentage point, initial 4%. Features shift in U. |
| **X speed** | **2** and **← / →** | 0–2 cycles/s, step 0.05, initial 0.30. Changes future X phase advance. |
| **Y strength** | **3** and **← / →** | 0–12% of texture height, step 1 percentage point, initial 3%. Features shift in V. |
| **Y speed** | **4** and **← / →** | 0–2 cycles/s, step 0.05, initial 0.20. Changes future Y phase advance. |
| **Noise** | **N** | On initially. Switches regular and noise-perturbed waves at the same phases. |
| **Pause / Resume** | **Space** | Starts running. Pause freezes phases and leaves every control editable. Resume continues from the retained phases. |
| **Reset** | **R** | Restores all four values, turns noise on, resets phases to zero and resumes. Native selects X strength again. |

The three web routes share the same keyboard-accessible panel with visible
values and units. The native client prints these shortcuts in the terminal and
shows the selected parameter, values, noise and pause state in the window title.
Rust native and Rust/Wasm share the scene and embedded PNGs. TypeScript uses
the public facade, downloads both PNGs in parallel with the controls disabled
until loading finishes, and reports a resource diagnostic if loading or
decoding fails. Reopening the lesson retries. Every mount starts at the initial
values.

## Manual checks

Record each result by client:

- [x] **Initial scene** — An opaque blue-green square sits centered over a dark
      background with its side at 75% of the shorter drawable dimension. Light
      veins undulate in both directions from the first animation, noise is on,
      and the square's contour stays fixed.
- [x] **Pause and noise** — Pause, then toggle **Noise** with **N** or the
      checkbox. At the same frozen phases, noise off shows regular waves and
      noise on restores irregularities inside an unchanged square.
- [x] **Strength per axis** — Set one strength to zero and confirm that axis
      stops displacing while the other continues. Try both endpoints 0% and 12%
      and compare U and V movement.
- [x] **Speed per axis** — Set one speed to zero and confirm its current phase
      freezes while the other axis continues. Change speeds while running and
      confirm the motion continues from the current phase without a jump.
- [x] **Base image** — With both strengths at zero, the color texture is the
      fixed base image regardless of phase, speeds or noise state.
- [x] **Paused editing** — While paused, edit all four sliders and Noise. The
      values change immediately without moving phases. Resume and confirm the
      animation continues from the held phases.
- [x] **Reset** — Press **Reset** or **R** while running or paused. The four
      initial values, noise on, phases zero, running state and native selection
      **X strength** return.
- [x] **Resize and density** — Resize wide and tall, and adjust browser zoom or
      monitor density. The square stays centered with a fixed 75% aspect and
      the current values, phases and noise survive. Scroll before using panel
      controls in the browser.
- [x] **Suspension** — Pause at zero width and zero height, then restore.
      Minimize and restore natively, or hide and return to the browser tab.
      Drawing returns without advancing through hidden time.
- [x] **Remount** — Switch gallery clients, reopen standalone Rust/Wasm or open
      a fresh native window. Each mount starts with the initial values, noise
      on, phases zero and running.
- [x] **TypeScript failures** — If practical, inspect a failed PNG request or
      invalid image in the TypeScript route. Controls remain disabled and the
      diagnostic identifies the water textures; reopening retries.

| Client | Result | Notes |
|---|---|---|
| Native Rust | Confirmed | All checklist items pass. |
| Gallery Rust/Wasm | Confirmed | All checklist items pass. |
| Gallery TypeScript | Confirmed | All checklist items pass. |
| Standalone Rust/Wasm | Confirmed | All checklist items pass. |

The scene keeps strength in UV units and phase in cycles, advances each phase
by `speed × delta` through the shared delta clock, and wraps it in `[0, 1)`.
The material is installed once per mount; each frame sends only the typed
parameters and the fit transform. The two PNGs are original procedural DEGU
artwork under the repository MIT license; see
[source assets and credits](../shared/textures/README.md).

[Scene data](../shared/water-on-a-quad.json) ·
[Rust scene](../rust/src/scenes/water_on_a_quad/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/water-on-a-quad.ts) ·
[UV distortion API](../../docs/api/textures.md#uv-distortion--019) ·
[Panel test](../../apps/gallery/test/water-on-a-quad-controls.test.mjs) ·
[Browser routes and submission test](../../apps/gallery/test/direct-links.test.mjs) ·
[GPU readback](../../crates/degu-gfx/src/vertex_color.rs) `samples_uv_distortion_with_linear_noise_and_fixed_coverage`
