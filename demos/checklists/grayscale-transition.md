# Grayscale transition · 024

Launch from the repository root. Build the web modules first if the lesson
artifacts are not current.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- grayscale-transition` |
| Gallery Rust/Wasm | `npm run dev` · [Open in Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=grayscale-transition) |
| Gallery TypeScript | `npm run dev` · [Open in TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=grayscale-transition) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 024](http://127.0.0.1:8000/?scene=grayscale-transition) |

## Controls

| Browser control | Native equivalent | Result |
|---|---|---|
| **Play transition** | **G** | Starts or repeats the transition from 0% and the banner entry. Resumes if paused and keeps the current landscape and atlas phases. Once at 100%, gray stays and the banner keeps oscillating. |
| **Pause / Resume** | **Space** | Freezes or resumes the landscape, atlas, transition and banner from the current state. Resuming does not add paused or suspended time. |
| **Grayscale** | **← / →**, **Home / End** | The slider runs from 0 to 100% in 1% steps. Editing pauses the scene and fixes the transition point and matching banner pose while the landscape and atlas stay at their current positions. Resuming continues from that point. Arrows change 1% and Home/End select the extremes in native. |
| **Reset** | **R** | Restores 0%, the landscape and atlas initial phases, the banner below the frame and the world running with the transition ready to play. |

The web panel shows the percentage and state (`Ready`, `Running`, `Paused` or
`Complete`), announces `Transition complete.` once per playback, and accepts
pointer and focused-canvas keyboard input. Native Rust prints the shortcuts in
the terminal and keeps the percentage and state in the title.

## Expected results

- The lesson opens in color on a centered 480 × 270 logical frame that keeps its
  aspect ratio when resized. Sky, hills and vegetation move left at 12, 36 and
  72 units/s. One degu animates at 6 frames/s between the hills and vegetation,
  and three colored indicators stay fixed in the upper-left corner inside the
  frame. The 192 × 32 banner sits below the frame edge and the readout says
  `Grayscale 0% · Ready`.
- Pressing **Play transition** makes the landscape, degu and HUD lose
  saturation during one accumulated simulation second. At 50% colors are still
  distinguishable; at 100% the three channels of world and HUD pixels coincide
  while alpha coverage still reveals the layers below. The landscape and atlas
  keep moving throughout.
- During the first 0.25 s the banner enters from below to a 20-unit bottom
  margin. It then oscillates 4 units up and down with a one-second period. Its
  cyan and magenta stripes keep their colors and its opaque backdrop covers the
  landscape where they overlap. After 100% the grayscale stays fixed and the
  banner continues oscillating.
- **Pause** freezes every phase, frame and banner pose. Editing the slider shows
  the selected percentage and matching banner pose immediately without resetting
  the world or atlas. **Reset** returns the initial color, phases, banner
  position and running state.
- Changing display density, resizing wide, tall or odd-sized, using zero width or
  height, hiding and restoring the tab, minimizing and restoring native, and
  reopening or switching clients preserve framing, anchors, state and the lack
  of a time jump.

## Manual checks

Record each result by client:

- [x] **Initial scene and order** — A 16:9 color landscape opens in motion with
      clouds, hills and foreground vegetation at visibly different speeds. One
      degu is drawn between hills and vegetation with partial-coverage edges,
      and vegetation openings reveal lower layers. Three colored indicators sit
      in the upper-left corner over a small dark backdrop. The banner is not
      visible above the bottom frame edge. Readout: `Grayscale 0% · Ready`.
- [x] **Playback, saturation and banner** — Use **Play transition** / **G**. The
      world, degu and HUD desaturate together over about one second; at 50%,
      colors remain distinguishable; at 100%, all three channels agree and the
      landscape keeps moving. The banner enters over the first quarter second,
      rests 20 units above the bottom edge, then oscillates by 4 units every
      second. Its cyan and magenta stripes stay colored, it covers the scene
      where they overlap, and it keeps oscillating after 100%. The panel
      announces completion once and shows `Complete`.
- [x] **Pause, editing, resume and repeat** — Pause with **Space** or **Pause**:
      the landscape, atlas frame, transition and banner freeze. Move **Grayscale**
      to 0%, 50% and 100%: the readout and banner pose follow while the world
      and atlas keep their positions, and the scene pauses. Resume and confirm
      motion and any incomplete transition continue from that point without a
      jump. While paused in native, use **← / →**, **Home** and **End** to verify
      1% adjustments and both extremes. Press **Play transition** / **G** while
      running or paused: it restarts at 0% and enters the banner again without
      resetting landscape or atlas phases.
- [x] **Reset and lifecycle** — Press **Reset** / **R**: 0%, initial phases,
      initial atlas frame, banner below the frame, running state, no stale
      announcement. Try zero width and height separately, change the slider
      while suspended, restore, hide and restore the tab, resize wide/tall/odd
      and at another density, minimize/restore natively, switch gallery clients,
      and reopen. Anchors and proportions survive and no suspended interval is
      added after return.
- [x] **TypeScript loading and failures** — On the TypeScript route, confirm each
      of the five PNGs is requested once per view and uploaded once. Block or
      corrupt a PNG (for example the middle layer): the canvas reports a load or
      registration error, controls stay disabled with a retry message, and
      reopening mounts cleanly. Leave during a delayed download: pending
      requests abort and no late draw or upload appears.

| Client | Result | Notes |
|---|---|---|
| Native Rust | Confirmed | Confirmed by the developer on 2026-12-27. |
| Gallery Rust/Wasm | Confirmed | Confirmed by the developer on 2026-12-27. |
| Gallery TypeScript | Confirmed | Confirmed by the developer on 2026-12-27. |
| Standalone Rust/Wasm | Confirmed | Confirmed by the developer on 2026-12-27. |

## Implementation

The scene sends the six landscape tiles (three copies for each of the three
layers), the single degu, the fixed HUD and the banner through two ordered sprite
groups. The first group contains far sky, middle hills, degu, near vegetation and
the four HUD pieces with `grayscale = transition progress`. The second contains
the banner backdrop and its two stripes with `grayscale = 0`. Layer phases, the
actor path, the atlas frame and the transition share one `TimeStepper` capped at
100 ms per sample. The degu uses the first shared scrolling-layer actor path and
a linear-filtered atlas region; the banner and HUD reuse the white pixel texel.
The scene owns timing, state and sprite assignment; the library owns grouping,
validation and the shared shader.

[Scene data](../shared/grayscale-transition.json) ·
[Rust scene](../rust/src/scenes/grayscale_transition/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/grayscale-transition.ts) ·
[Panel](../rust/web/lessons/grayscale-transition.mjs) ·
[Panel test](../../apps/gallery/test/grayscale-transition-controls.test.mjs) ·
[Browser routes and scene tests](../../apps/gallery/test/direct-links.test.mjs) ·
[Scrolling layers assets](../shared/textures/README.md#scrolling-layers-assets) ·
[Atlas playback assets](../shared/textures/README.md#atlas-playback-assets)
