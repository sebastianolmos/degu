# Current state

**Last verified** · 017 [Moon orbit](../demos/checklists/moon-orbit.md).
The developer confirmed all manual checks for native Rust, gallery Rust/Wasm
and TypeScript, and standalone Rust/Wasm.

**Previous acceptance** · On 2026-12-26, the developer confirmed the manual checks for 016 [Scene tree](../demos/checklists/scene-tree.md), 014 Texture sampling and 015 [Sprites and alpha](../demos/checklists/sprites-and-alpha.md). [016 verification record](https://github.com/sebastianolmos/degu/blob/1046180c9876307403e2d1841486f43b9b500c38/docs/status.md) · [014 verification record](https://github.com/sebastianolmos/degu/blob/94aa3af68f67ddd527d58679bcf9f7b318b8f02f/docs/status.md)

**Latest implementation** · 017 [Moon orbit](../demos/checklists/moon-orbit.md)
is integrated in native Rust, gallery Rust/Wasm and TypeScript, and
standalone Rust/Wasm. A shared center has independent planet and orbit
branches. The planet branch carries rotation and uniform scale with a marker
child; the orbit branch carries the phase with the moon at radius 0.75.
Four procedural meshes draw in guide, planet, marker and moon order. Pausing,
rotating or scaling the planet, resuming, resets, resize and hidden time keep
the lunar orbit radius and guide fixed.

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
tests with the reused target (67.4 s). Block 2 and the new lesson's manual
acceptance remain pending.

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
