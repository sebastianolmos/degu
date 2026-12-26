# Current state

**Last verified** · 015 Sprites and alpha. On 2026-12-26, the developer confirmed the manual checks for 014 Texture sampling and 015 Sprites and alpha.

**Latest implementation** · 015 [Sprites and alpha](../demos/checklists/sprites-and-alpha.md) is integrated in native Rust, gallery Rust/Wasm and TypeScript, and standalone Rust/Wasm. Two fish share an image and oscillate over a repeating tile. The controls isolate draw order, UV reflection, blending, cutout and filtering. See the [public API](api/textures.md#sprites-and-alpha--015) and the [014 verification record](https://github.com/sebastianolmos/degu/blob/94aa3af68f67ddd527d58679bcf9f7b318b8f02f/docs/status.md).

**Open acceptance** · [Manual checks](verification/pending.md) cover the host refactor and 011–013. Record developer confirmation per item before advancing verified status.

**Block 1 verification** · Windows, working tree based on `cc7a6cb`. Formatting, both Clippy targets, 47 workspace tests, two Rust doctests, both Wasm builds, TS types and the [paired examples](api/textures.md#sprite-examples) passed. All 13 [native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs) passed on Intel UHD Graphics 630 with DX12, including `composites_sprites_in_order_with_clean_edges_and_cutout`. All 50 gallery tests passed, including [sprite submissions with real Wasm and simulated WebGPU](../apps/gallery/test/sprites.test.mjs). The [isolated package rehearsal](development/setup.md#run-isolated-consumers) passed six tests with the reused target (65.8 s).

**Block 2 verification** · Windows, Rust 1.100.1 and Node 26.13.1, based on `56740d0`. Both lesson Rust tests and all 20 demo tests passed, along with the native build, formatting and native and Wasm Clippy. The demo Wasm was rebuilt with SHA-256 prefix `4e013dbd73034167`. The three panel tests, direct-link test for 015 and all 54 gallery tests passed, including type checking and the production build via `npm.cmd run verify:web`. Browser tests exercise Wasm and simulated WebGPU. The bridge Wasm and crate matched the block 1 artifacts (SHA-256 prefixes `44c1993dd14f0029` and `5ca78acc964dda70`). The core and distribution inputs matched `56740d0`, so the 13 readbacks and six isolated-package tests from block 1 remain applicable.

**Next request** · Start additional work only on request.
