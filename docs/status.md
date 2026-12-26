# Current state

**Last verified** · 016 [Scene tree](../demos/checklists/scene-tree.md).
The developer confirmed all manual checks for native Rust, gallery Rust/Wasm
and TypeScript, and standalone Rust/Wasm.

**Previous acceptance** · On 2026-12-26, the developer confirmed the manual checks for 014 Texture sampling and 015 [Sprites and alpha](../demos/checklists/sprites-and-alpha.md). [014 verification record](https://github.com/sebastianolmos/degu/blob/94aa3af68f67ddd527d58679bcf9f7b318b8f02f/docs/status.md)

**Latest implementation** · 016 [Scene tree](../demos/checklists/scene-tree.md)
is integrated in native Rust, gallery Rust/Wasm and TypeScript, and
standalone Rust/Wasm. Two vehicles share geometry and each has its own tree
nodes. Four wheels share a phase. The selection ring and readout follow
the selected wheel's world origin.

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

**Next request** · Start additional work only on request.
