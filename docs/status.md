# Current state

**Last verified** · 010 Input recovery. The developer confirmed 009 and 010.

**Latest implementation** · 015 Sprites and alpha, block 1. The [Rust and TypeScript APIs](api/textures.md#sprites-and-alpha--015) support ordered sprite lists, shared images, per-draw transforms, tint, UV reflection, filtering, blending and cutout. [014 Texture sampling](../demos/checklists/texture-sampling.md) remains the latest integrated lesson. See the [014 verification record](https://github.com/sebastianolmos/degu/blob/94aa3af68f67ddd527d58679bcf9f7b318b8f02f/docs/status.md).

**Open acceptance** · [Manual checks](verification/pending.md) cover the host refactor and 011–014. Record developer confirmation per item before advancing verified status.

**Block 1 verification** · Windows, working tree based on `cc7a6cb`. Formatting, both Clippy targets, 47 workspace tests, two Rust doctests, both Wasm builds, TS types and the [paired examples](api/textures.md#sprite-examples) passed. All 13 [native GPU readbacks](../crates/degu-gfx/src/vertex_color.rs) passed on Intel UHD Graphics 630 with DX12, including `composites_sprites_in_order_with_clean_edges_and_cutout`. All 50 gallery tests passed, including [sprite submissions with real Wasm and simulated WebGPU](../apps/gallery/test/sprites.test.mjs). The [isolated package rehearsal](development/setup.md#run-isolated-consumers) passed six tests with the reused target (65.8 s).

**Next request** · 015 block 2 covers the lesson, assets and client verification. Resume only on request from the local `docs/planning/active.md` following the [temporary plan protocol](development/workflow.md#temporary-plan).
