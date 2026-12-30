# Current state

**Last verified** · 025 [Concurrent touches](../demos/checklists/concurrent-touches.md).
On 2026-12-28, the developer confirmed the checklist for native Rust, gallery
Rust/Wasm and TypeScript, and standalone Rust/Wasm, including two-finger
multitouch on a phone and desktop mouse input.

**Release 0.1.0** · [degu-gfx](https://crates.io/crates/degu-gfx/0.1.0)
and [@degu-gfx/core](https://www.npmjs.com/package/@degu-gfx/core/v/0.1.0)
were published from `90367ccee02ace825c409d986e67326abd37c4b6`.
The [candidate run](https://github.com/sebastianolmos/degu/actions/runs/52609788250)
passed the integration matrix and the cold 005 rehearsal. Registry
downloads matched the candidate hashes, and
[Verify public installations](https://github.com/sebastianolmos/degu/actions/runs/52651441187)
passed for both packages. A clean Space War install from npm passed
type checking, the production build and 51 tests. The developer confirmed
the browser check. The packaged Rust quad readback and npm quick start
passed locally during preparation.
[GitHub Release v0.1.0](https://github.com/sebastianolmos/degu/releases/tag/v0.1.0)
was published on 2026-12-30 UTC.

The developer configured the GitHub release environment and the two
trusted publishers. The first OIDC upload will be checked on the next
real release. Follow the [release routine](development/release.md#publish-a-version).

**Previous acceptance** · On 2026-12-27, the developer confirmed 024 [Grayscale transition](../demos/checklists/grayscale-transition.md) for native Rust, gallery Rust/Wasm and TypeScript, and standalone Rust/Wasm. On 2026-12-27, the developer confirmed 022 [Scrolling layers](../demos/checklists/scrolling-layers.md) for native Rust, gallery Rust/Wasm and TypeScript, and standalone Rust/Wasm; its later debug-camera extension awaits manual confirmation in [pending checks](verification/pending.md). On 2026-12-27, the developer confirmed 021 [Atlas playback](../demos/checklists/atlas-playback.md) and 020 [Fragment lab](../demos/checklists/fragment-lab.md); on 2026-12-26, 019 [Water on a quad](../demos/checklists/water-on-a-quad.md), 018 [Two samplers](../demos/checklists/two-samplers.md), 017 [Moon orbit](../demos/checklists/moon-orbit.md), 016 [Scene tree](../demos/checklists/scene-tree.md), 014 Texture sampling and 015 [Sprites and alpha](../demos/checklists/sprites-and-alpha.md). [016 verification record](https://github.com/sebastianolmos/degu/blob/1046180c9876307403e2d1841486f43b9b500c38/docs/status.md) · [014 verification record](https://github.com/sebastianolmos/degu/blob/94aa3af68f67ddd527d58679bcf9f7b318b8f02f/docs/status.md)

**Latest implementation** · 025 [Concurrent touches](../demos/checklists/concurrent-touches.md)
is integrated in native Rust, gallery Rust/Wasm and TypeScript, and standalone
Rust/Wasm. The lesson configures the shared virtual gamepad over a 480 × 270
board, combines joystick and action values with arrows and **Space**, moves a
marker up to 64 units and shows an action ring. Two fingers or the desktop mouse
can hold or drag each control independently; **M** or the panel hides the
gamepad, releases contact captures and requires fresh presses, while held keys
continue. The shared host captures touches per `pointerId`, routes mouse input
as one contact only for this lesson, and preserves earlier lessons' delivery.
Automated checks passed and the developer confirmed the manual checklist on
2026-12-28 for native Rust, gallery Rust/Wasm and TypeScript, and standalone
Rust/Wasm.

**023 Collision circles · Block 1** · Rust and TypeScript expose ordered,
application-supplied 2D collider overlays through
`View::set_collider_overlays_2d(world_to_clip, overlays)` and
`setColliderOverlays2d(worldToClip, overlays)` on the view returned by
`createView`. `ColliderOverlay2d::Bounds` / `bounds` draw four axis-aligned
rectangle edges and `ColliderOverlay2d::Circle` / `circle` draw a filled
64-sided disk with cardinal vertices. Both accept linear RGBA with straight
alpha, use the supplied transform and scene clip, draw after sprites and before
axes, guides and controls, blend premultiplied in list order without depth and
persist across resizes and zero-size suspension. Each view holds at most 256
entries, starts empty and replaces the copied list atomically. Invalid
transforms, lists, shapes and float32 extremes report
`InvalidColliderOverlay2d` / `INVALID_COLLIDER_OVERLAY_2D` while preserving the
previous state. Pipelines and buffers prepare lazily, are retained for updates
and are reused when only the camera transform changes. The shared WGSL lives in
`crates/degu-gfx/src/shaders/collider-overlay-2d.wgsl`; see the
[public contract](api/contract.md#collider-overlays--023) and
[paired examples](api/examples.md#collider-overlays--023).

**023 block 1 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `7c42016`. Formatting, five CPU collider overlay
tests, five doctests, both Clippy targets and both Wasm builds passed. All 18
[native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs) passed on Intel
UHD Graphics 630 with DX12, including
`samples_collider_overlays_with_order_clip_and_existing_aids`, which checks the
empty view, interior disk pixels, premultiplied order reversal, four bounds edges
without fill or diagonal, scene clipping, grid/axis/guide ordering and outside
clip behavior. TypeScript types passed. The 24 targeted tests across
[collider overlays](../apps/gallery/test/collider-overlays.test.mjs), indexed
mesh/camera/inspection and sprites passed with real Wasm and simulated WebGPU,
and the full `npm.cmd run verify:web` suite passed.
The rebuilt bridge Wasm has SHA-256 prefix `0981a98b32c93b7b`; the demo Wasm
prefix is `960dbd6d9c13a607`. The
[isolated package rehearsal](development/setup.md#run-isolated-consumers)
passed 11 tests with the reused target (110.3 s), including the packaged
collider overlay shader and the installed Rust and TypeScript contracts. Block
2 followed with the lesson integration.

**023 Collision circles · Block 2** · The shared
[`collision-circles.json`](../demos/shared/collision-circles.json) defines the
480 × 270 board, left center, distance range and test positions, sprite sizes,
radii, colors and initial state. The Rust scene in
[`collision_circles`](../demos/rust/src/scenes/collision_circles/mod.rs) and the
independent [TypeScript scene](../demos/typescript/src/scenes/collision-circles.ts)
share the same squared-distance contact calculation, exact 44-unit tangency,
sprite and overlay lists, uniform camera framing and reset behavior. The Rust
scene is exposed through `BrowserCollisionCircles` and the native entry with
keyboard shortcuts and title readout; the TypeScript scene loads the shared
fish image cancelably, registers one image per view for both tinted sprites and
handles download, decode and teardown failures. The common
[panel](../demos/rust/web/lessons/collision-circles.mjs) drives all three web
routes with accessible controls, numeric readout and contact announcements.
Catalog, registries, gallery loader, package export and standalone page include
`collision-circles`. The
[checklist](../demos/checklists/collision-circles.md) records launch, controls,
expected results and the manual checks pending per client.

**023 block 2 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `bccf0f3`. Formatting, the native build, 81
workspace tests including six collision-circles scene, validation, framing and
native title tests, five doctests, workspace Clippy all targets and demo/web
Wasm Clippy passed. The rebuilt demo Wasm has SHA-256 prefix
`997e106bad752e66`. `npm.cmd run verify:web` passed type checking, the
production gallery build and the full gallery suite, including three new
[panel tests](../apps/gallery/test/collision-circles-controls.test.mjs), catalog
and production asset coverage for the shared fish image, and the expanded
[direct-link regression](../apps/gallery/test/direct-links.test.mjs) for gallery
Rust/Wasm, gallery TypeScript and standalone Rust/Wasm with real Wasm and
simulated WebGPU. The regression covers 112, 70, 45, 44, 43 and 32, all four aid
combinations, reset, invalid distances, wide/tall/density/zero-size framing,
remount, contact announcements, one shared image upload per TypeScript view,
and TypeScript download, decode and pending-teardown failures. Core, renderer,
WGSL, bridge, facade and package inputs remained unchanged from block 1, so its
18 native GPU readbacks and 11-test isolated package rehearsal remain
applicable. Manual checks are pending in [pending checks](verification/pending.md).

**024 Grayscale transition · Block 1** · Rust adds
`SpriteGroup2d<'a> { draws: &'a [SpriteDraw2d], grayscale: f32 }` and
`View::set_sprite_groups`; TypeScript adds `SpriteGroup2d` with
`draws: readonly Sprite2d[]` and `grayscale: number` plus `setSpriteGroups` on
the `SpriteCanvasView`. Groups and draws keep input order, empty groups draw
nothing and an empty list clears only sprites. `set_sprites`,
`set_sprite_draws` and `setSprites` keep their behavior and use grayscale `0`.
The parameter is finite float32 in `[0, 1]` (TypeScript uses `Math.fround`).
Invalid groups report `InvalidSpriteGroup { index }` /
`INVALID_SPRITE_GROUP`; existing sprite errors keep their meaning and the
flattened draw index, and rejections preserve accepted groups, draws, image uses
and parameters. In
[`sprite.wgsl`](../crates/degu-gfx/src/shaders/sprite.wgsl), Blend averages
tinted premultiplied linear RGB with `(r + g + b) / 3` without changing alpha;
Cutout keeps its 0.5 discard and opaque output with grayscale applied after tint.
Each active group uses its own aligned dynamic uniform range, so changing only
grayscale writes only that range and reuses images, samplers, quad, shaders,
pipelines and per-draw buffers. See the
[public contract](api/contract.md#sprite-groups--024) and
[paired examples](api/textures.md#sprite-group-examples).

**024 block 1 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `528d2f4`. Formatting, 83 `degu-demos` tests, 39
active `degu-gfx` tests (19 native readbacks ignored in the normal run), six
doctests, both Clippy targets and both Wasm builds passed. All 19
[native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs) passed on Intel
UHD Graphics 630 with DX12, including
`samples_sprite_groups_with_shared_grayscale_and_preserved_composition`, which
checks independently computed `t = 0`, `0.5` and `1` pixels with and without
tint, partial alpha over transparent, opaque overlap, Cutout on both sides of
the threshold, a `t = 0` banner group above grayscale content, regions, scene
clip, empty groups and return to `set_draws` / `set_sprites` in color. The
rebuilt bridge Wasm has SHA-256 prefix `de76fe2d398f2afc`; the demo Wasm prefix
is `b6af0c0468e288ab`. `npm.cmd run verify:web` passed type checking, the
production gallery build and all 108 gallery tests, including two new
[sprite group tests](../apps/gallery/test/sprites.test.mjs) with real Wasm and
simulated WebGPU covering uniform values, offsets and bindings, reuse with no
new uploads, buffers, shaders, pipelines or samplers after a `t` change, and
atomic validation. The
[isolated package rehearsal](development/setup.md#run-isolated-consumers)
passed 11 tests with the reused target (129.0 s), including the packaged
`sprite.wgsl` and installed Rust and TypeScript sprite group contracts.

**024 Grayscale transition · Block 2** · The shared
[`grayscale-transition.json`](../demos/shared/grayscale-transition.json) defines
the one-second transition, 192 × 32 banner with 20-unit bottom margin, 0.25 s
entry, 4-unit one-second oscillation, cyan/magenta stripe geometry and 0–100%
controls; the scene reuses `scrolling-layers.json` for the 480 × 270 frame,
240 × 270 tiles, 12/36/72 unit/s layers, first actor path, 3 × 2 atlas, cells
and HUD indicators. The Rust scene in
[`grayscale_transition`](../demos/rust/src/scenes/grayscale_transition/mod.rs)
and independent [TypeScript scene](../demos/typescript/src/scenes/grayscale-transition.ts)
share the same transition state, capped delta clock, banner pose, layer/actor
projection, fixed HUD and reset rules. World, six landscape tiles, linear
atlas actor and four HUD sprites form the first group with transition progress
as grayscale; the later banner backdrop and two stripes form the second group at
zero. Play transition / **G**, Pause / **Space**, Grayscale with **← / →** and
**Home / End**, and Reset / **R** match across native, Rust/Wasm and TypeScript.
The TypeScript scene registers five shared PNGs once per view, links its
cancellation to pending fetches and rejects downloads, invalid PNGs and late
teardown without drawing or uploading. The common
[panel](../demos/rust/web/lessons/grayscale-transition.mjs) drives all three web
routes with accessible controls, live percentage/state, completion
announcement, pointer and focused-canvas keyboard input. Catalog, registries,
gallery loader, package export and standalone page include
`grayscale-transition`. The
[checklist](../demos/checklists/grayscale-transition.md) records launch,
controls, expected results, provenance links and the manual checks pending per
client.

**024 block 2 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `d925649`. Formatting, the native build, 89
`degu-demos` tests including six grayscale-transition data, state, title and
projected frame-part tests, native and Wasm demo Clippy passed. The rebuilt demo
Wasm has SHA-256 prefix `ddc4982baa42efa3`; bridge, core, renderer and package
inputs remained unchanged from block 1, so its `de76fe2d398f2afc` bridge Wasm,
19 native GPU readbacks and 11-test isolated package rehearsal
(129.0 s) remain applicable. `npm.cmd run verify:web` passed type checking, the
production gallery build and all 112 gallery tests, including three new
[panel tests](../apps/gallery/test/grayscale-transition-controls.test.mjs) and
the expanded [direct-link regression](../apps/gallery/test/direct-links.test.mjs)
on gallery Rust/Wasm, gallery TypeScript and standalone Rust/Wasm with real Wasm
and simulated WebGPU. It covers Ready at 0%, Play at 25/50/100%, one completion
announcement, banner entry and oscillation after completion, independent world
and banner group uniforms, sprite order, layer seams, clip, HUD and banner
anchors on wide/tall/odd/density frames, pause, slider edits at 0/50/75/100%,
resume and reset without time jumps, zero size, hidden tab, remount, keyboard
shortcuts and TypeScript 404, invalid PNG and pending-teardown cleanup. The
developer confirmed all manual checks for native Rust, gallery Rust/Wasm and
TypeScript, and standalone Rust/Wasm on 2026-12-27.

**025 Concurrent touches · Block 1** · Rust adds `TouchInputEvent`
(`Start`, `Move`, `End`, `Cancel`) and an independent touch channel on
`InputState`: `push_touch`, `touches`, `touch_position`, `take_touch_changes`
and `reset_touches`. TypeScript adds `TouchInput extends Input` with
`pushTouch`, `readTouches` and `resetTouches`; `createInput()` returns it while
`InputFrame`, `read()` and existing `InputEvent` variants keep their exact
shape and behavior. Local ends and cancellations affect one signed 32-bit ID;
duplicate starts, moves or terminals for inactive IDs, nonfinite positions and
unfocused input leave state intact. Focus loss and global `Cancel` clear every
contact and append local cancellations on the touch channel. Geometry resets
through `reset_pointer` invalidate contacts and drop queued starts and moves
while retaining queued terminals; `reset_touches` performs the same cleanup
without affecting keys or the primary pointer. TypeScript rejects malformed
events, nonfinite positions and fractional or out-of-range IDs before calling
Wasm. See the [input contract](api/contract.md#9-time-and-interaction) and
[concurrent touch example](api/examples.md#concurrent-touches).

**025 block 1 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `221f1e2`. Formatting,
`cargo test --locked -p degu-gfx --lib input::tests` (8 passed) and the full
workspace suite (89 demo tests, 43 active `degu-gfx` tests with 19 ignored
readbacks, and six doctests) passed. Wasm Clippy, the rebuilt bridge Wasm,
the `@degu-gfx/core` build, root TypeScript type checking and
`node --test apps/gallery/test/input.test.mjs` (5 tests, including two new
real-Wasm touch-channel regressions) passed. No GPU evidence was needed for
this CPU-only input block; the input regression preserves existing focus,
mouse-capture and key-recovery coverage. Block 2 remains pending authorization.

**025 Concurrent touches · Block 2** · Rust adds `VirtualGamepadConfig`,
`VirtualGamepadPalette`, `VirtualGamepadColor`, `VirtualGamepadState` and the
optional per-view `View::set_virtual_gamepad`, `set_virtual_gamepad_visible`
and `update_virtual_gamepad`; TypeScript exposes the same operations as
`setVirtualGamepad`, `setVirtualGamepadVisible` and `updateVirtualGamepad` on
the view returned by `createView`, with `INVALID_VIRTUAL_GAMEPAD_CONFIG` for
rejected configurations. The logical top-left board is fitted by `Camera2d`
independently of the game camera; contacts map through the same frame and draw
base, knob and button disks through a dedicated collider-overlay channel clipped
to the fitted board after scene, sprites, colliders, axes and guides and before
the controls panel. Ownership is acquired only on a contact start inside a free
initial zone and held until that ID ends or cancels; moves update the joystick
with linear dead-zone remapping, saturation at the edge and Y-up output, while
the button stays down until its owner ends. Hiding, removing, valid replacement
and empty drawables neutralize contacts and values and require fresh starts;
invalid configurations are rejected atomically. Moving, pressing and hiding
reuse prepared pipelines and buffers. See the
[public contract](api/contract.md#virtual-gamepad--025) and
[paired examples](api/examples.md#virtual-gamepad--025).

**025 block 2 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `5daee48`. Formatting, seven CPU
`virtual_gamepad` tests, all 20 native GPU readbacks with `--features controls`
on Intel UHD Graphics 630 with DX12 including
`samples_virtual_gamepad_with_board_clip_order_and_existing_layers`, Wasm
Clippy, the rebuilt bridge Wasm, the core build, eight real-Wasm gallery input
and virtual gamepad tests, the full workspace suite (89 demo tests, 50 active
`degu-gfx` tests with 20 ignored readbacks, seven doctests), root TypeScript type
checking and the isolated package rehearsal (12 tests, reused target, 48.9 s,
including the installed Rust and TypeScript gamepad contracts) passed. Block 3
followed with the lesson integration.

**025 Concurrent touches · Block 3** · The shared
[`concurrent-touches.json`](../demos/shared/concurrent-touches.json) defines the
480 × 270 board, colors, gamepad instance and marker geometry. The Rust scene
in [`concurrent_touches`](../demos/rust/src/scenes/concurrent_touches/mod.rs)
and independent [TypeScript scene](../demos/typescript/src/scenes/concurrent-touches.ts)
configure the public virtual gamepad, forward touch changes and combine them
with arrow/Space precedence to place the marker and show the action ring. The
Rust scene adds native keyboard and mouse-contact delivery without accidental
pointer cancellation, a browser adapter with touch bindings and a native title
readout.
The common [panel](../demos/rust/web/lessons/concurrent-touches.mjs) supplies
visibility and focus controls, instructions, a non-live accessible readout and
visibility-only announcements. The [canvas host](../demos/rust/web/canvas-input.mjs)
opts in to per-pointer touch capture for this panel, sends local terminal
events for up/cancel/capture loss/leave, leaves other captures intact on failed
capture, and hides by releasing touch captures and resetting only the touch
channel. `touch-action: none` applies only to the visible
`concurrent-touches` canvas through `data-gamepad-visible`. Catalog, native and
browser registries, package export, gallery loader and standalone page include
`concurrent-touches`. The
[checklist](../demos/checklists/concurrent-touches.md) records launch,
controls, expected results and the confirmed manual checks.

**025 block 3 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `4668280`. Formatting, the full workspace suite
(93 demo tests including four concurrent-touch data, combination, geometry and
native title tests, 50 active `degu-gfx` tests with 20 ignored readbacks, and
seven doctests), the native build, workspace Clippy all targets, demo Wasm
Clippy and the rebuilt demo Wasm (SHA-256 prefix `BD5636DCA392204C`) passed.
`npm.cmd run verify:web` passed type checking, the production gallery build and
all 120 gallery tests, including touch host capture/failure/lifecycle tests,
updated catalog topics, production CSS coverage and three direct-link routes
with real Wasm and simulated WebGPU covering rest, cardinals, diagonals,
simultaneous action, independent cancellation, third contact, keyboard
precedence, **M** during keyboard action, panel visibility, stale and fresh
touches, focus control, zero size and remount. Targeted direct-link regressions
for Input recovery, Two samplers and Concurrent touches also passed. Library,
bridge and package inputs remained unchanged from block 2, so its 20 native GPU
readbacks and 12-test isolated package rehearsal remain applicable. The
developer confirmed the manual checklist on 2026-12-28 for native Rust, gallery
Rust/Wasm and TypeScript, and standalone Rust/Wasm.

**025 Concurrent touches · Mouse follow-up** · On desktop the primary mouse now
acts as one additional contact for this lesson in both gallery modes, the
standalone Rust/Wasm page and native Rust. A touch-enabled web panel routes
mouse presses and drags through the same per-pointer capture and touch channel,
so the joystick and Action work with a mouse and pointer exit cancels only that
contact. Native Rust maps mouse down, move, up, exit and reset through a
single `MOUSE_TOUCH_ID` touch contact without sending primary-pointer events
that could clear held keys; earlier lessons keep their default pointer delivery.
The developer confirmed the full manual checklist on 2026-12-28, including
desktop mouse input and two-finger use on a physical phone.

**025 mouse follow-up verification** · Windows, Rust 1.100.1, Node 26.13.1 and
Python 3.13.5. Formatting, the full workspace suite (94 demo tests including the
native mouse-touch/keyboard test, 50 active `degu-gfx` tests with 20 ignored
readbacks, and seven doctests), workspace Clippy all targets, eight host/input
tests, three targeted direct-link regressions and `npm.cmd run verify:web` with
all 121 gallery tests passed. The direct-link regression covers mouse joystick
and button input on all three web routes, including mouse input while
**Space** is held. Library, bridge, package and GPU readback inputs remain
unchanged, so block 2's 20 native readbacks and 12-test isolated package
rehearsal remain applicable.

**018 Texture pair · Block 1** · Rust and TypeScript expose an opaque
two-sampler main material with independent sRGB slots, typed split and blend
parameters, existing texture errors plus `InvalidTexturePairParameters` /
`INVALID_TEXTURE_PAIR_PARAMETERS`, lazy pipeline preparation and safe
replacement. See the [public contract](api/contract.md#texture-pairs--018) and
[paired examples](api/textures.md#texture-pair-examples).

**018 block 1 verification** · Windows, Rust 1.100.1 and Node 26.13.1, working
tree based on `4c35076`. Formatting, 59 workspace tests, three Rust doctests,
both Clippy targets, both Wasm builds, TypeScript types and the production
gallery build passed. All 14 [native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs)
passed on Intel UHD Graphics 630 with DX12, including
`samples_two_texture_pairs_with_split_blend_filters_and_safe_replacement`.
All 64 gallery tests passed, including the three
[texture pair facade tests](../apps/gallery/test/texture-pair.test.mjs) with
real Wasm and simulated WebGPU. The isolated package rehearsal passed seven
tests with the reused target (67.4 s). Block 2 followed with the lesson
integration.

**018 Two samplers · Block 2** · The shared lesson data, procedural PNGs,
native Rust scene, Rust/Wasm adapter, TypeScript facade scene and common
browser panel live in [the lesson checklist](../demos/checklists/two-samplers.md).
The scene keeps normalized split and blend values separately across mode
changes and resizes, computes integer quad bounds, and routes pointer gestures
through the existing input state and facade. The native host receives the
scene input state for mouse drag and click, covered by a regression test.
Catalog, registry, gallery loader, direct links and production assets include
`two-samplers`.

**018 block 2 verification** · Windows, Rust 1.100.1 and Node 26.13.1, working
tree based on `6b2e10e`. Formatting, 66 workspace tests including 34 demo tests
and seven two-sampler state tests, three Rust doctests, the native build, native
and Wasm Clippy, and the demo Wasm build passed. `npm run verify:web` passed
type checking, the production build and 68 gallery tests, including three
[panel tests](../apps/gallery/test/two-samplers-controls.test.mjs), catalog and
direct-link coverage for wide, tall, density, scroll, zero-size, drag
cancellation, remount, failed download and delayed teardown on all three web
routes with real Wasm and simulated WebGPU. Core, render and distribution
inputs were unchanged from block 1, so its 14 native readbacks, bridge Wasm
artifacts and seven-test isolated package rehearsal remain applicable. The
developer confirmed all manual checks in the
[Two samplers checklist](../demos/checklists/two-samplers.md) for native Rust,
gallery Rust/Wasm and TypeScript, and standalone Rust/Wasm.

**019 UV distortion · Block 1** · Rust and TypeScript expose an opaque UV
distortion main material with two texture-sampler pairs: an sRGB color view and
a linear `Rgba8Unorm` noise view, both using Repeat and Linear sampling. The
shared WGSL preset computes one-cycle X and Y waves from the opposite UV axis
and phase, optionally averages each with its remapped noise channel, and shifts
the color lookup. Typed parameters carry `[x, y]` strengths in `[0, 1]` UV
units, phases in `[0, 1)` cycles and a noise toggle; defaults are zero strength,
zero phase and noise off. Validation runs on the values that reach the uniform.
Existing mesh and texture errors are reused plus `InvalidUvDistortionParameters`
/ `INVALID_UV_DISTORTION_PARAMETERS`. Parameter changes write only a 24-byte
uniform; geometry replacement preserves each material's settings and failed
installations keep accepted state and pending texture loads. See the
[public contract](api/contract.md#uv-distortion--019) and
[paired examples](api/textures.md#uv-distortion--019).

**019 block 1 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `cf45275` with the two pre-created lesson PNGs
left untracked for block 2. Formatting, 66 workspace tests, three Rust
doctests, both Clippy targets, both Wasm builds, TypeScript types and the
production gallery build passed. All 15 [native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs)
passed on Intel UHD Graphics 630 with DX12, including
`samples_uv_distortion_with_linear_noise_and_fixed_coverage`, which checks
independent interior pixels for zero strength, per-axis displacement, phase
changes, noise on and off at equal phases, and wraparound sampling, with fixed
coverage and background in every variant. It also covers rejected parameters,
an invalid second image, pending load semantics and return to 018 Split, Blend
and independent filters. All 71 gallery tests passed, including the three
[UV distortion facade tests](../apps/gallery/test/uv-distortion.test.mjs) with
real Wasm and simulated WebGPU covering validation, view formats, bindings,
uniform contents and redraws without new uploads. The
[isolated package rehearsal](development/setup.md#run-isolated-consumers)
passed eight tests with the reused target (42.8 s), including the packaged
`uv-distortion.wgsl` and the installed Rust and TypeScript UV distortion
contracts.

**019 Water on a quad · Block 2** · The shared lesson data, procedural PNGs,
native Rust scene, Rust/Wasm adapter, TypeScript facade scene and common
browser panel live in [the lesson checklist](../demos/checklists/water-on-a-quad.md).
The scene keeps strengths in UV units and speeds in cycles per second, advances
two phases in cycles through the shared delta `TimeStepper`, wraps them in
`[0, 1)` and preserves phases across speed changes, pause editing, resume,
reset, zero-size frames, visibility changes and remounts. The square uses
integer bounds fitted at 75% of the shorter drawable dimension. Native keys
select each parameter for arrow nudges, toggle noise and pause, reset values and
selection, and update the terminal/title readout. Catalog, registry, gallery
loader, panel, direct links and production assets include `water-on-a-quad`;
the shared texture README records the original procedural assets and MIT
license.

**019 block 2 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `dee0dc1`. Formatting, the native build, 74
workspace tests including 42 demo tests and eight new water-on-a-quad scene and
title tests, three Rust doctests, native and Wasm Clippy passed. The demo Wasm
was rebuilt with SHA-256 prefix `771554e1407c3912`. `npm run verify:web` passed
type checking, the production gallery build and 75 gallery tests, including
three [panel tests](../apps/gallery/test/water-on-a-quad-controls.test.mjs), and
the [direct-link test](../apps/gallery/test/direct-links.test.mjs) for all three
web routes with real Wasm and simulated WebGPU. It covers shared labels, ranges,
units and readout, initial material formats, bindings and uniform values,
controlled phase advances, pause editing, noise toggling at equal phases,
resume without a jump, speed-zero and strength-zero cases, reset, rejected
values, wide/tall/density framing, zero size, visibility, remount, TypeScript
download and decode failures, and delayed teardown without late installation.
The [checklist](../demos/checklists/water-on-a-quad.md) records the four
individual client results. The developer confirmed all manual checks for
native Rust, gallery Rust/Wasm and TypeScript, and standalone Rust/Wasm. Core,
bridge and distribution inputs were unchanged from block 1, so its 15 native
GPU readbacks, bridge Wasm artifact (SHA-256 prefix `a0a0f22268b1fe33`) and
eight-test isolated package rehearsal remain applicable.

**020 Editable fragment material · Block 1** · Rust and TypeScript expose an
opaque editable fragment material for template v1. The fixed vertex shader lives
in [`fragment-material-v1-vertex.wgsl`](../crates/degu-gfx/src/shaders/fragment-material-v1-vertex.wgsl);
editable WGSL receives interpolated UV at `@location(0)`, returns linear `vec4f`
at `@location(0)` and has one 16-byte `vec4f` uniform at group 1, binding 0 whose
first component is `split`. `FragmentMaterialParameters` defaults to 0.5 and is
validated as finite float32 in `[0, 1]`; active changes write only the uniform.
Rust prepares an owned candidate without borrowing the view, then accepts only
the latest request for the same view, geometry epoch and target format, returning
`Installed`, `Superseded` or `Rejected` with module/pipeline code, phase, message
and optional source location. TypeScript wraps preparation and acceptance in
`applyFragmentMaterial` with typed diagnostics and checks disposal before reuse.
Rejections preserve the accepted material, parameter and pending 014 texture load;
accepted installation cancels pending loads, target format changes rebuild only
the pipeline and same-format resizes keep it. See the
[public contract](api/contract.md#editable-fragment-material--020) and
[paired examples](api/examples.md#editable-fragment-material--020).

**020 block 1 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5. Formatting, 74 workspace tests, three doctests and both Clippy targets
passed. All 16 [native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs)
passed on Intel UHD Graphics 630 with DX12, including
`samples_editable_fragment_material_with_parameter_updates_rejections_and_replacement`,
which checks independent interior/background pixels before and after uniform
changes, a distinct valid source, module syntax and pipeline input/binding
rejections with state preservation, deferred parameter changes, supersession,
format-driven pipeline rebuild and replacement by 018/019 materials. The rebuilt
bridge Wasm has SHA-256 prefix `ba3ca4ada1520e19`. TypeScript types and three
[fragment material facade tests](../apps/gallery/test/fragment-material.test.mjs)
passed with real Wasm and simulated WebGPU, including GPU resource counts,
deferred compilation/error-scope responses, inverted completion, pending load
semantics and disposal during compilation; the full 78-test gallery suite passed.
The [isolated package rehearsal](development/setup.md#run-isolated-consumers)
passed nine tests with the reused target (63.2 s), including the packaged fixed
vertex shader and installed Rust and TypeScript fragment material contracts.
Block 2 followed with the lesson integration.

**020 Fragment lab · Block 2** · [`fragment-lab.json`](../demos/shared/fragment-lab.json),
[`fragment-lab-v1.wgsl`](../demos/shared/shaders/fragment-lab-v1.wgsl) and the
[shader README](../demos/shared/shaders/README.md) provide the shared
configuration, starter source and MIT provenance. The Rust scene in
[`fragment_lab`](../demos/rust/src/scenes/fragment_lab/mod.rs) and the
independent [TypeScript scene](../demos/typescript/src/scenes/fragment-lab.ts)
generate the square mesh, frame it at 75%, keep draft/pending/applied/rejected
state and discard stale or disposed completions. Six shared example WGSL files
and their metadata in [`fragment-lab-examples.json`](../demos/shared/fragment-lab-examples.json)
feed action buttons in the common panel; clicking one loads its source as a
draft with a short description without compiling, while Apply starter clears
the selection. Native Rust prints the same numbered titles and descriptions in
the terminal; keys 1–6 replace the working file with that shared shader and
apply it while preserving Split, F5 still reloads the edited file and R applies
the starter without touching it. The common
[panel](../demos/rust/web/lessons/fragment-lab.mjs)
drives all three web routes with a labeled editor, Split slider, Apply shader,
Apply starter and text diagnostic area while the view and slider stay available
during compilation.
Native Rust creates a unique UTF-8 working file in the system temporary
directory, prints its full path, and supports ←/→, F5 after file or shader errors
with the last valid material retained, and R for the built-in starter without
overwriting the file. The title shows the split and brief state; the terminal
prints full diagnostics. Catalog, native registry, gallery loader, TypeScript
exports, panel loader and standalone route include `fragment-lab`. The
[checklist](../demos/checklists/fragment-lab.md) records launch, controls and
confirmed per-client manual results.

**020 block 2 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5. Formatting, 85 workspace tests including eleven new fragment-lab scene,
state, title, working-file, example-source and native example-menu tests, three
doctests, the native build and both native and Wasm demo Clippy passed. The
rebuilt demo Wasm has SHA-256 prefix `1376cdf96bf946f2`. `npm run verify:web` passed type checking,
the production gallery build and all 90 gallery tests, including four
[fragment-lab panel tests](../apps/gallery/test/fragment-lab-controls.test.mjs),
four [WGSL tokenizer and shared overlay tests](../apps/gallery/test/wgsl-highlight.test.mjs),
three [gallery panel-resize and wrapped-editor tests](../apps/gallery/test/panel-resize.test.mjs)
and the
[direct-link route test](../apps/gallery/test/direct-links.test.mjs) for
gallery Rust/Wasm, gallery TypeScript and standalone Rust/Wasm with real Wasm
and simulated WebGPU covering initial framing, split extremes, uniform writes,
syntax-highlighting spans, all six shared example buttons and descriptions as
non-compiling drafts, draft editing, pending compilation with live slider
updates, shader rejection and repair, starter restore, wide/tall/density/zero-size
resizing and delayed teardown with remount. The web editor uses the reusable
[`wgsl-highlight.mjs`](../demos/rust/web/wgsl-highlight.mjs),
[`code-editor.mjs`](../demos/rust/web/code-editor.mjs) and editable
[`wgsl-theme.css`](../demos/rust/web/wgsl-theme.css) palette; the editor wraps
to the panel width without horizontal scrolling, and the gallery lesson layout
has an accessible pointer/keyboard panel-width separator. Documented in
[the highlighting specification](architecture/wgsl-highlighting.md). Core,
bridge, facade and distribution inputs remained unchanged from block 1, so its
16 native GPU readbacks, bridge Wasm artifact (`ba3ca4ada1520e19`) and
nine-test isolated package rehearsal (63.2 s) remain applicable. The developer
confirmed all manual checks in the
[Fragment lab checklist](../demos/checklists/fragment-lab.md) for native Rust,
gallery Rust/Wasm and TypeScript, and standalone Rust/Wasm.

**022 Scrolling layers · Block 1** · The shared
[`scrolling-layers.json`](../demos/shared/scrolling-layers.json) defines the
480 × 270 logical frame, 240 × 270 tiles, 12/36/72 unit/s layers, actor starts,
64-unit atlas squares with soles at y = 166 and 212 from the top, indicator
layout and control choices. Four original MIT-licensed PNGs cover the sky,
hills, vegetation and neutral white indicator texel; provenance is recorded in
the [texture README](../demos/shared/textures/README.md#scrolling-layers-assets).
The Rust scene in
[`scrolling_layers`](../demos/rust/src/scenes/scrolling_layers/mod.rs) and the
independent [TypeScript scene](../demos/typescript/src/scenes/scrolling-layers.ts)
keep bounded Euclidean phases, advance layers and paths from one shared delta
scaled by Speed while atlas frames stay at 6 fps, recycle up to three tiles
with drawable-pixel boundaries computed once per boundary, and resolve actor
poses through a shared scene-tree branch. Sprites are submitted in sky → far
degu → hills → near degu → vegetation → indicators order inside the camera
scene clip; indicators use clip-relative positions with the scaled 12-unit
margin. Pause freezes all state, Step frame advances exactly 1/60 s only while
paused, and Reset restores speed, direction, phases, paths, frame and running
state. Native and browser adapters, the common
[panel](../demos/rust/web/lessons/scrolling-layers.mjs), catalog, registry,
gallery loader, TypeScript export and direct links include `scrolling-layers`.
The [checklist](../demos/checklists/scrolling-layers.md) records launch,
controls and expected results. The developer confirmed the original checklist
for all four clients on 2026-12-27.

**022 block 1 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `8559901` with the four supplied PNGs included.
Formatting, 74 `degu-demos` tests including eleven scrolling-layer scene,
tile-copy, indicator, cadence, validation and native title tests, the native
build and both native and Wasm demo Clippy passed. The rebuilt demo Wasm has
SHA-256 prefix `AD8C19FC9796DD41`. `npm run verify:web` passed type checking,
the production gallery build and all 100 gallery tests, including three new
[panel tests](../apps/gallery/test/scrolling-layers-controls.test.mjs), catalog
and production-asset checks, and the expanded
[direct-link regression](../apps/gallery/test/direct-links.test.mjs) on gallery
Rust/Wasm, gallery TypeScript and standalone Rust/Wasm with real Wasm and
simulated WebGPU. The regression covers initial draw order and atlas regions,
shared tile edges and full coverage at wrap, speeds and cadence, direction
reversal, pause and exact steps, Reset, wide/tall/odd/density framing with fixed
indicators and scene clip, zero-size, visibility, remount, and TypeScript 404,
invalid-PNG and delayed-teardown paths. Core, bridge, facade and distribution
inputs were unchanged from 021, so its 17 native GPU readbacks, bridge Wasm
artifact and ten-test isolated package rehearsal remain applicable. The
developer confirmed the original lesson checklist for all four clients on
2026-12-27.

**022 Scrolling layers · Block 2 · Debug camera** · The shared JSON adds
`debugCamera` settings (initial 0.5× zoom, 0.25×–1× range, 1.1 wheel factor and
the yellow border style). Both scenes keep an independent Scene/Debug camera
state and zoom without disturbing playback. Each layer now draws a fixed pool of
three world-space tiles, projected through the active camera on both axes so a
debug zoom only scales the same pool: two tiles cover the 480 × 270 reference
frame and a third waits ahead; when a tile leaves the frame left it wraps to the
front on the right. In Debug indicators anchor to the projected 480 × 270
reference frame and a clip-space guide-mesh border uses the existing 011 guide
path; area outside the pool remains clear. The panel adds a Camera button,
mouse-wheel input on the focused canvas via `InputState` / `createInput`, a third
readout line for zoom and the fixed 3 / 3 / 3 copy pool, and native Rust adds F1,
wheel handling and camera/zoom summary text in the title. Reset returns to Scene
at 0.5×. No library contract changed; the promotion of a generic inspection
camera remains a later, separate decision.

**022 block 2 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `96abbcb`. Formatting, 75 `degu-demos` tests
including the debug-camera toggle/zoom/clamp/reset test and fixed-pool coverage
across wide/tall/odd/zoomed frames without vertical stretch, the native build and
both native and Wasm demo Clippy passed. The rebuilt demo Wasm has SHA-256 prefix
`302760CC4F11C5F8`. `npm run verify:web` passed type checking, the production
gallery build and all 100 gallery tests, including the updated
[panel tests](../apps/gallery/test/scrolling-layers-controls.test.mjs) and the
[direct-link regression](../apps/gallery/test/direct-links.test.mjs) on all three
web routes with real Wasm and simulated WebGPU: scene/debug toggle, 0.5×/0.25×/1×
zoom and wheel consumption only when focused in Debug, border guide mesh bounds
and color, scene clip plus full-drawable guide scissor, exactly three projected
tiles per layer matching the Scene view scaled around the center on both axes,
pool wrapping outside the reference frame, scaled actor transforms, indicators
anchored to the reference frame, unchanged upload/pipeline/quad counts, and
preserved pause, resize, zero-size, visibility and remount behavior. Core,
bridge, facade and distribution inputs remain unchanged, so 021's GPU readbacks,
bridge artifact and isolated package rehearsal remain applicable. Debug-camera
manual checks are pending in [pending checks](verification/pending.md).

**021 Atlas playback · Block 1** · Rust and TypeScript expose reusable pixel
regions on sprites. Rust adds `SpriteDraw2d { sprite, region: Option<PixelRect> }`
and `View::set_sprite_draws`, keeping `Sprite2d` and `set_sprites` for full
images. TypeScript adds optional `region?: PixelRect` to `Sprite2d` and exports
`INVALID_SPRITE_REGION`. `PixelRect` uses a top-left origin and exclusive right
and bottom edges; registered dimensions are retained across upload for bounds
and overflow validation. Invalid lists preserve previous order and image uses.
Local UV maps to region edges, `flip_x` / `flipX` reflects inside the region,
and fragment sampling clamps to the centers of the first and last texel so
Linear filtering does not bleed from touching atlas cells. Region changes update
only per-draw parameters and reuse the texture upload, sampler, quad and
pipelines. See the [public contract](api/contract.md#sprite-regions--021),
[textures and paired examples](api/textures.md#sprite-regions--021) and
[examples](api/examples.md#sprite-regions--021).

**021 block 1 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `606757e7afab` with the pre-created block 2
textures left untracked. Formatting, 53 demo tests, 50 degu-gfx tests (33 active
and 17 native readbacks ignored in the normal run), four doctests, both Clippy
targets and both Wasm builds passed. All 17
[native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs) passed on Intel
UHD Graphics 630 with DX12, including
`samples_sprite_regions_with_origin_orientation_flip_and_texel_clamping`, which
checks origin, orientation, local flipping, Nearest and Linear edges, one-texel
regions, transparency, composition and mixed full-image/region order. The
rebuilt bridge Wasm has SHA-256 prefix `d08507bab2d3b9c0` and the demo Wasm
`ade55e1d7d1be653`. `npm run verify:web` passed type checking, the production
gallery build and 92 gallery tests, including two new
[sprite region facade tests](../apps/gallery/test/sprites.test.mjs). The
[isolated package rehearsal](development/setup.md#run-isolated-consumers)
passed 10 tests with the reused target (97.8 s), including the packaged sprite
region Rust contract and installed TypeScript test; crate SHA-256 prefix
`c2ae46f4cb09486f`. Block 2 remains pending authorization.

**021 Atlas playback · Block 2** · The shared
[`atlas-playback.json`](../demos/shared/atlas-playback.json) stores the neutral
background, 3 × 2 grid and cell order, framing, integer fps range and initial
sources, rates, modes and pause state. The two original 96 × 64 DEGU sheets and
six derived 32 × 32 crops are embedded in Rust and imported as Vite URLs in
TypeScript with recorded MIT credits. The Rust scene in
[`atlas_playback`](../demos/rust/src/scenes/atlas_playback/mod.rs) and the
independent [TypeScript scene](../demos/typescript/src/scenes/atlas-playback.ts)
register all images once per mount, retain per-sprite source, fps, mode, pause,
frame position and completion count on one shared delta clock, and draw two
nearest-filtered sprites from atlas pixel regions or separate full PNGs. Loop
wraps preserving the remainder; Once shows the last frame for its full interval,
completes once after six intervals and stays there. The common
[panel](../demos/rust/web/lessons/atlas-playback.mjs) exposes per-sprite Source,
Frames per second, Mode, Pause/Resume and Restart, plus Reset all, a visible
two-sprite readout distinguishing pixel regions from full PNGs, and a status
region that announces only completions. Native Rust adds keyboard selection,
source cycling, fps nudging, mode, pause, restart and reset shortcuts, title
summary and terminal completion lines. Catalog, native registry, gallery loader,
TypeScript export, panel loader, production assets and direct links include
`atlas-playback`. The
[checklist](../demos/checklists/atlas-playback.md) records launch, controls,
expected results and confirmed per-client manual results.

**021 block 2 verification** · Windows, Rust 1.100.1, Node 26.13.1 and Python
3.13.5, working tree based on `b4c9859`. Formatting, 63 demo tests including ten
new atlas scene and native title tests, 50 `degu-gfx` tests (33 active and 17
ignored readbacks), four doctests, the native build and native and Wasm demo
Clippy passed. The rebuilt demo Wasm has SHA-256 prefix `9f870af53261955d`.
`npm run verify:web` passed type checking, the production gallery build and all
96 gallery tests, including three new
[atlas panel tests](../apps/gallery/test/atlas-playback-controls.test.mjs) and
the expanded [catalog and production asset tests](../apps/gallery/test/catalog.test.mjs).
The [atlas direct-link regression](../apps/gallery/test/direct-links.test.mjs)
passed with real Wasm and simulated WebGPU on gallery Rust/Wasm, gallery
TypeScript and standalone Rust/Wasm, covering independent rates, fps changes
within a frame, independent pause and resume without jump, Loop wrapping, the
exact Once boundary and last-frame retention, single completion and
announcement, Restart and Reset all, invalid rate rejection, region versus full
PNG readout, one upload per used sheet with reuse and separate-frame cycling,
wide/tall/density/zero-size/visibility/remount framing and TypeScript download,
decode and delayed-teardown failures. Library, bridge and distribution inputs
are unchanged from block 1: the bridge Wasm remains `d08507bab2d3b9c0` and the
packaged crate `c2ae46f4cb09486f`, so the 17 native GPU readbacks and 10-test
isolated package rehearsal remain applicable. The developer confirmed all
manual checks in the [Atlas playback checklist](../demos/checklists/atlas-playback.md)
for native Rust, gallery Rust/Wasm and TypeScript, and standalone Rust/Wasm.

**Open acceptance** · [Manual checks](verification/pending.md) cover the
host refactor and 011–013. Record developer confirmation per item before
advancing verified status.

**Block 1 verification** · Windows, working tree based on `cc7a6cb`. Formatting, both Clippy targets, 47 workspace tests, two Rust doctests, both Wasm builds, TS types and the [paired examples](api/textures.md#sprite-examples) passed. All 13 [native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs) passed on Intel UHD Graphics 630 with DX12, including `composites_sprites_in_order_with_clean_edges_and_cutout`. All 50 gallery tests passed, including [sprite submissions with real Wasm and simulated WebGPU](../apps/gallery/test/sprites.test.mjs). The [isolated package rehearsal](development/setup.md#run-isolated-consumers) passed six tests with the reused target (65.8 s).

**Block 2 verification** · Windows, Rust 1.100.1 and Node 26.13.1, based on `56740d0`. Both lesson Rust tests and all 20 demo tests passed, along with the native build, formatting and native and Wasm Clippy. The demo Wasm was rebuilt with SHA-256 prefix `4e013dbd73034167`. The three panel tests, direct-link test for 015 and all 54 gallery tests passed, including type checking and the production build via `npm.cmd run verify:web`. Browser tests exercise Wasm and simulated WebGPU. The bridge Wasm and crate matched the block 1 artifacts (SHA-256 prefixes `44c1993dd14f0029` and `5ca78acc964dda70`). The core and distribution inputs matched `56740d0`, so the 13 readbacks and six isolated-package tests from block 1 remain applicable.

**016 Scene tree · Block 1** · Rust and TypeScript expose a CPU-only hierarchy
with affine local poses and world-pose queries. See the
[public contract](api/contract.md#scene-tree--016) and
[paired examples](api/examples.md#scene-tree--016).

**016 block 1 verification** · Windows, Rust 1.100.1 and Node 26.13.1, working
tree based on `e6a2d7e`. Formatting, 52 workspace tests, three doctests, both
Clippy targets, both Wasm builds and TypeScript type checking passed.
The [scene tree API tests](../apps/gallery/test/scene-tree-api.test.mjs) passed
three cases with real Wasm. The [SCN2 browser regression](../apps/gallery/test/indexed-mesh.test.mjs)
passed with real Wasm and simulated WebGPU. The native SCN2 readback evidence
from 015 still applies to the same rendering inputs. The
[isolated package rehearsal](development/setup.md#run-isolated-consumers)
passed six tests offline with the reused Cargo target and checkout npm cache.

**016 block 2 verification** · Windows, Rust 1.100.1 and Node 26.13.1, working
tree based on `263073a`. Formatting, native build, 23 demo tests, and Clippy
for native and Wasm passed. `npm.cmd run verify:web` passed type checking,
the production build and 59 tests. The [panel test](../apps/gallery/test/scene-tree-controls.test.mjs)
and [direct-link test](../apps/gallery/test/direct-links.test.mjs) cover the
controls, seven independent placements over three meshes, pause, resize and
remount, with real Wasm and simulated WebGPU on all three browser routes.
The rebuilt demo Wasm has SHA-256 prefix `dafff1b79e65`. The bridge Wasm
matched block 1 (`67a8299828c8`), and the library, distribution and render
inputs were unchanged in block 2. The isolated-package and SCN2 readback
evidence still applies.

**017 Moon orbit · Block 1** · The lesson composes the two branches through
the existing scene tree and circle primitives in Rust and TypeScript. No
library contract changed. See the
[manual checklist](../demos/checklists/moon-orbit.md).

**017 block 1 verification** · Windows, Rust 1.100.1 and Node 26.13.1,
working tree based on `1046180`. Formatting, 27 demo tests including four
moon orbit scene tests, the native build and both Clippy targets passed. The
rebuilt demo Wasm has SHA-256 prefix `f03c4368a47d609d`, and the bridge Wasm
still matches its unchanged inputs (`67a8299828c8`). The
[panel test](../apps/gallery/test/moon-orbit-controls.test.mjs) and
[direct-link test](../apps/gallery/test/direct-links.test.mjs) passed for
gallery Rust/Wasm, gallery TypeScript and standalone Rust/Wasm with real Wasm
and simulated WebGPU. They check four submissions in guide, planet, marker
and moon order, quarter-turn phases from controlled frames, paused edits at
both scale extremes, rejected values, pause, resume, reset, 600×300 and
300×600 fit, zero-size and visibility recovery, and remount. `npm.cmd run
verify:web` passed type checking, the production build and 61 tests. The core,
distribution and render inputs did not change, so the prior scene tree tests,
readbacks and isolated package evidence remain applicable. The developer
confirmed the manual checklist for the four clients.

**Next request** · Start additional work only on request.
