# Current state

**Last verified** · 019 [Water on a quad](../demos/checklists/water-on-a-quad.md).
The developer confirmed all manual checks for native Rust, gallery Rust/Wasm
and TypeScript, and standalone Rust/Wasm.

**Previous acceptance** · On 2026-12-26, the developer confirmed the manual checks for 018 [Two samplers](../demos/checklists/two-samplers.md), 017 [Moon orbit](../demos/checklists/moon-orbit.md), 016 [Scene tree](../demos/checklists/scene-tree.md), 014 Texture sampling and 015 [Sprites and alpha](../demos/checklists/sprites-and-alpha.md). [016 verification record](https://github.com/sebastianolmos/degu/blob/1046180c9876307403e2d1841486f43b9b500c38/docs/status.md) · [014 verification record](https://github.com/sebastianolmos/degu/blob/94aa3af68f67ddd527d58679bcf9f7b318b8f02f/docs/status.md)

**Latest implementation** · 019 [Water on a quad](../demos/checklists/water-on-a-quad.md)
is integrated in native Rust, gallery Rust/Wasm and TypeScript, and standalone
Rust/Wasm. A centered opaque blue-green square uses the shared UV distortion
material with two clocked phase offsets, optional linear noise modulation and a
fixed 75% contour. X/Y strength and speed, Noise, Pause/Resume and Reset are
exposed by the common browser panel and the native key controls. The TypeScript
scene loads both PNGs in parallel with disabled controls, resource diagnostics
and cancellation. The developer confirmed all manual checks for the four
clients.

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
