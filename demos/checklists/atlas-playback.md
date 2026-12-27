# Atlas playback · 021

Launch from the repository root. Build the web modules first if the lesson
artifacts are not current.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- atlas-playback` |
| Gallery Rust/Wasm | `npm run dev` · [Open in Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=atlas-playback) |
| Gallery TypeScript | `npm run dev` · [Open in TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=atlas-playback) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 021](http://127.0.0.1:8000/?scene=atlas-playback) |

| Browser control | Native equivalent | Range, initial value and result |
|---|---|---|
| **Source** per sprite | **1** or **2**, then **S** | Degu atlas, Sprout atlas or Degu separate frames. Changes only the selected sprite, returns it to frame 1 and preserves its fps, mode and pause. The readout shows a pixel region `(x, y, width, height)` for an atlas and `full PNG` for separate frames. |
| **Frames per second** per sprite | **1** or **2**, then **← / →** | Integer 1–12, initial 4 for A and 8 for B. Changes the rate while preserving the current frame and fractional progress. The other sprite keeps its rate. |
| **Mode** per sprite | **1** or **2**, then **M** | Loop initially. Switching Loop/Once starts a run from frame 1 and preserves fps and pause. Loop wraps without completion. Once shows frame 6 for its whole interval, stays there and emits one completion event. |
| **Pause / Resume** per sprite | **1** or **2**, then **Space** | Pauses or resumes only the selected sprite at its current frame and fractional progress. The other sprite keeps moving and controls stay available. A completed Once run needs Restart or an effective Source/Mode change to run again. |
| **Restart** per sprite | **1** or **2**, then **Enter** | Returns the selected sprite to frame 1 with completion count 0, keeping source, fps, mode and explicit pause. |
| **Reset all** | **R** | Restores both degus to Degu atlas, Loop, active, 4 and 8 fps, frame 1 and count 0. Native selects sprite A again. |

The three web routes share one keyboard-accessible panel with per-sprite
controls, a visible line for each sprite, and a hidden status region that
announces only completion events. Rust native prints the shortcuts and one
terminal line per completion, and keeps the selected sprite and summary in the
window title. Rust native and Rust/Wasm share the scene, JSON and embedded PNGs.
TypeScript uses the public facade with the same JSON and Vite-emitted PNG URLs,
downloads all eight images in parallel with controls disabled, and discards a
partial mount on failure or abort. Every new mount starts at the initial state.

## Manual checks

Record each result by client:

- [x] **Initial scene** — Two sharp pixel-art degus sit side by side on a neutral
      background, both at frame 1 of the Degu atlas with transparent surroundings.
      A plays at 4 fps in Loop and B at 8 fps in Loop. Each readout shows the
      source, `region (0, 0, 32, 32)`, frame `1/6` through `6/6`, fps, mode,
      state and `Completions 0`.
- [x] **Independent rates and loop** — Watch both sprites animate at different
      speeds without moving their squares. Change A's **Frames per second**
      within a frame: the current frame and fractional progress stay, the new
      rate applies immediately and B keeps its rhythm. Both sprites wrap in Loop
      without incrementing completions or announcing anything.
- [x] **Independent pause and resize** — Pause A and confirm B keeps moving;
      resume A and confirm it continues without a jump. Repeat for B. Pause
      both, resize wide and tall and check that the sprites stay in the same
      square composition and the controls retain their values.
- [x] **Sources and comparison** — Choose **Sprout atlas** for A and confirm
      only A changes sheet and resets to frame 1 while preserving its fps, mode
      and pause. Choose **Degu atlas** for A and **Degu separate frames** for B,
      pause both and press **Restart** on each. Compare A's region and B's full
      PNG at the same frame index: frame 1 matches first, then the remaining
      poses match when both are advanced to the same index. Switch back to an
      atlas and confirm the sprite resumes from its first frame.
- [x] **Mode and Once completion** — Set A to **Once**. It starts at frame 1;
      frame 6 remains visible for its full interval and only then shows
      **Completed**, increments **Completions** to 1 and produces one panel
      announcement (and one terminal line natively). Later ticks keep frame 6
      and count 1 without further announcements. Loop never emits completion.
- [x] **Restart and Reset all** — Press **Restart** on a completed Once sprite:
      frame 1 and count 0 return, source, fps, mode and explicit pause are kept,
      and resuming completes once again. Press **Reset all** or **R**: both
      sprites return to Degu atlas, Loop, active, frame 1, 4/8 fps and count 0;
      native selects A.
- [x] **Paused and suspended editing** — While both are paused, change source,
      fps and mode for each sprite; values update immediately without moving
      frames, and explicit pause stays until Resume. Minimize and restore
      natively, or hide and return to the browser tab. Try zero width and zero
      height in the browser: drawing pauses and recovery does not add the hidden
      time to either sprite.
- [x] **Remount and TypeScript failures** — Switch gallery clients, reopen
      standalone Rust/Wasm or open a fresh native window; the initial state
      returns. If practical in the TypeScript route, check a failed PNG request
      or invalid image: controls remain disabled with a retry message and
      reopening retries; leaving during loading does not draw or upload late.

| Client | Result | Notes |
|---|---|---|
| Native Rust | Confirmed | All checklist items pass. |
| Gallery Rust/Wasm | Confirmed | All checklist items pass. |
| Gallery TypeScript | Confirmed | All checklist items pass. |
| Standalone Rust/Wasm | Confirmed | All checklist items pass. |

Each sprite owns an independent playback position in frame units, fps, mode,
pause and completion count while receiving one shared validated host delta. A
frame index selects a pixel region in the shared 3 × 2 atlas grid or one of the
six separate 32 × 32 PNGs. Frame changes update per-draw sprite parameters only;
the texture upload, sampler, quad and pipeline stay in use. The two original
DEGU sheets and six derived crops are MIT-licensed; see
[source assets and credits](../shared/textures/README.md).

[Scene data](../shared/atlas-playback.json) ·
[Rust scene](../rust/src/scenes/atlas_playback/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/atlas-playback.ts) ·
[Panel](../rust/web/lessons/atlas-playback.mjs) ·
[Sprite region API](../../docs/api/textures.md#sprite-regions--021) ·
[Panel test](../../apps/gallery/test/atlas-playback-controls.test.mjs) ·
[Browser routes and scene test](../../apps/gallery/test/direct-links.test.mjs) ·
[Region readback](../../crates/degu-gfx/src/vertex_color.rs)
`samples_sprite_regions_with_origin_orientation_flip_and_texel_clamping`
