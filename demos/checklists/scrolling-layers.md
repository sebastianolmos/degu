# Scrolling layers · 022

Launch from the repository root. Build the web modules first if the lesson
artifacts are not current.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- scrolling-layers` |
| Gallery Rust/Wasm | `npm run dev` · [Open in Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=scrolling-layers) |
| Gallery TypeScript | `npm run dev` · [Open in TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=scrolling-layers) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 022](http://127.0.0.1:8000/?scene=scrolling-layers) |

| Browser control | Native equivalent | Result |
|---|---|---|
| **Speed** | **↓ / ↑** | Selects 0.5×, 1× or 2×, initially 1×. Changes the scroll and actor path rhythm from the current phase while keeping the 1:3:6 layer ratio (12, 36 and 72 units/s at 1×). The atlas animation keeps its 6 frames/s cadence. |
| **Direction** | **D** | Reverses horizontal scroll from the current phase without a jump. Starts Left. Layers cross their seam in both directions. |
| **Camera** | **F1** | Toggles between **Scene** (the normal 480 × 270 camera) and **Debug**. Debug zooms the same three-copy layer pools and shows the border of the reference camera, the indicators anchored to that frame, the zoom readout and the fixed 3 / 3 / 3 copy counts. Starts at 0.5× debug zoom and keeps its zoom while toggling. |
| **Wheel** in Debug | **Wheel** in Debug | On the focused canvas in Debug, wheel down zooms out toward 0.25× and wheel up zooms in toward 1×. In Scene, or when unfocused, the wheel is left to the page. |
| **Pause / Resume** | **Space** | Freezes layers, actor paths and atlas frames. Resuming keeps the phase and discards time spent paused. **Step frame** is available only while paused. |
| **Step frame** | **Enter** | Advances exactly 1/60 s of simulation with the current speed and direction, then remains paused so the seam between copies can be inspected. |
| **Reset** | **R** | Restores speed 1×, Left, phase zero, initial actor positions, frame 1, running state and the Scene camera with its default debug zoom. |

The three web routes share one accessible panel with a visible readout of the
speed multiplier, direction, pause state, active camera, atlas frame, the three
effective layer speeds and phases, and in Debug the zoom and copy counts. Rust
native prints the shortcuts in the terminal and keeps speed, direction, pause
state and active camera in the window title. Rust native and Rust/Wasm share the
scene, JSON and PNGs embedded in the executable/Wasm. TypeScript uses the public
facade with the same JSON and Vite-emitted PNG URLs, downloads all five images in
parallel with controls disabled, and discards a partial mount on failure or
abort. Every new mount starts at the initial state.

The scene recycles each 240 × 270 layer across the centered 480 × 270 logical
frame with a fixed pool of **three contiguous tiles per layer** that share
projected pixel boundaries. Two cover the normal frame and one waits ahead; as
the phase advances, a tile that leaves the left side of the 480 × 270 frame wraps
to the front on its right. Both axes are projected through the active camera, so
Debug only zooms the same three tiles per layer and never stretches them or adds
more copies; the area outside the pool shows the clear color. Render order is
sky → far degu → hills → near degu → vegetation → fixed indicators. The mid and
near degus resolve their poses through a shared scene-tree branch and reuse the
021 atlas regions. Indicators are positioned from the reference camera's visible
top-left corner with a 12-unit margin scaled by the active framing; in Debug the
reference is the original 480 × 270 frame and its guide-mesh border, so the
content inside that border is exactly the Scene camera scaled. The far degu
starts near x = 144 with feet at y = 166 from the top, and the near degu near
x = 336 with feet at y = 212; both are partially overlapped by their respective
layers at the initial pose and cross clearings as they patrol.

## Manual checks

Record each result by client:

- [x] **Initial scene and overlaps** — A 16:9 landscape opens in motion toward
      the left with clouds, hills and foreground vegetation moving at visibly
      different speeds. Both animated degus are partly hidden by the expected
      layer: hills cover the lower/front part of the background degu and
      vegetation crosses the near degu. The three colored indicators sit in the
      upper-left corner of the visible frame over their dark backdrop. The
      readout shows `Speed 1× · Direction Left · Running · Camera Scene · Frame
      1/6`, `Speeds 12 / 36 / 72 units/s` and zero phases; **Step frame** is
      disabled.
- [x] **Seamless recycle and speed** — Watch the near layer pass x = 240
      (3⅓ s at 1×): the texture continues at the shared boundary with no clear
      color or jump. Select **0.5×**, **1×** and **2×**: motion changes from the
      current phase without a jump, the ratio remains 1:3:6 and the readout
      lists 6/18/36, 12/36/72 and 24/72/144 units/s. The degus keep animating
      at 6 frames/s regardless of the multiplier.
- [x] **Direction and reverse recycle** — Press **Direction** / **D** while
      running and paused: layers reverse from their current phase without a
      jump. At 2× watch several wraps in both directions and confirm no gaps,
      overlaps or clear-color flashes at the seam.
- [x] **Pause, exact step and reset** — Pause with **Pause** / **Space**: layers,
      actor paths and atlas frames stop and **Step frame** becomes enabled.
      Advance once and confirm exactly 1/60 s of motion with current speed and
      direction; try changing speed and direction while paused before stepping.
      Resume and confirm no jump from the paused time. Press **Reset** / **R**:
      speed 1×, Left, phases zero, initial actor positions, frame 1 and running
      state return.
- [x] **Interleaving and fixed indicators** — Pause while a degu overlaps a
      crest or vegetation clump and compare the order: sky behind far degu,
      hills in front of far degu, near degu in front of hills, vegetation in
      front of near degu, and all three indicators on top. Resize wide, tall,
      odd-sized and at another display density: proportions and phase survive,
      clean margins appear outside the frame, and the indicators stay anchored
      to the visible top-left corner with the scaled margin.
- [x] **Lifecycle and failures** — Try zero width/height, hide and return to the
      tab, minimize and restore natively, switch gallery clients and reopen:
      no time jumps on return and every fresh mount starts at the initial state.
      If practical on the TypeScript route, check a failed PNG request or
      invalid PNG: controls stay disabled with a retry message and reopening
      retries; leaving during loading does not draw or upload late.

| Client | Result | Notes |
|---|---|---|
| Native Rust | Confirmed | Original checklist confirmed by the developer on 2026-12-27. |
| Gallery Rust/Wasm | Confirmed | Original checklist confirmed by the developer on 2026-12-27. |
| Gallery TypeScript | Confirmed | Original checklist confirmed by the developer on 2026-12-27. |
| Standalone Rust/Wasm | Confirmed | Original checklist confirmed by the developer on 2026-12-27. |

## Debug camera checks

- [ ] **Toggle and border** — Press **Camera** / **F1** while running and
      paused: the scene switches to Debug while playback continues or stays
      paused, without changing phases, frame, speed or direction. The 480 × 270
      reference frame appears as a smaller centered rectangle with a crisp
      yellow border, the three indicators stay anchored to its top-left corner
      with the scaled margin, and the readout lists `Camera Debug`, `Zoom 0.50×`
      and `Copies 3 / 3 / 3`. Inside the yellow border the image matches the
      Scene view scaled down exactly, including full layer height; returning to
      Scene restores the original framing and hides the border and zoom line.
- [ ] **Zoom out and recycling outside the camera** — Focus the canvas in Debug
      and scroll the wheel down: the view zooms out from 0.50× to 0.25× while the
      same three tiles per layer get smaller and stay vertically aligned with
      the yellow frame. Each tile that leaves the left side of the yellow frame
      disappears and reappears ahead on its right; the area outside the
      three-tile pool is clean clear color and the copy counts remain 3 / 3 / 3.
      No gaps or stretches appear while the layers move. Wheel up zooms back
      toward 1× and clamps there. An unfocused canvas or Scene camera leaves the
      page wheel available.
- [ ] **Reset and lifecycle** — Toggle Debug, zoom to the minimum, press
      **Reset** / **R**, resize wide/tall/odd and switch density: phases, actors
      and indicators survive resize inside the debug view, Reset returns to the
      Scene camera at 0.5× debug zoom, and remounting starts in Scene. Check
      zero-size and visibility return without a time jump in Debug too.

| Client | Result | Notes |
|---|---|---|
| Native Rust | Pending | Debug camera checks awaiting manual confirmation. |
| Gallery Rust/Wasm | Pending | Debug camera checks awaiting manual confirmation. |
| Gallery TypeScript | Pending | Debug camera checks awaiting manual confirmation. |
| Standalone Rust/Wasm | Pending | Debug camera checks awaiting manual confirmation. |

[Scene data](../shared/scrolling-layers.json) ·
[Rust scene](../rust/src/scenes/scrolling_layers/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/scrolling-layers.ts) ·
[Panel](../rust/web/lessons/scrolling-layers.mjs) ·
[Panel test](../../apps/gallery/test/scrolling-layers-controls.test.mjs) ·
[Browser routes and scene tests](../../apps/gallery/test/direct-links.test.mjs) ·
[Asset provenance](../shared/textures/README.md#scrolling-layers-assets)
