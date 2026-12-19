# Current state

**Last verified** · 009 Local and world axes. The developer confirmed visual verification of all implemented examples through 009 in their supported clients. See the [example verification index](../demos/README.md#scene-keys-and-checklists).

**Implementation complete through 009** · Local and world axes runs in native Rust, Rust/Wasm and TypeScript. Move or turn the rectangle, show either pair of axes and adjust axis length or the spacing of the fixed white grid. See the [009 launch and interaction checklist](../demos/README.md#local-and-world-axes).

**Active work** · [Demo hosts and gallery refactor](planning/demo-hosts-and-gallery.md). Steps 1–3 are implemented. Surface clear and Local and world axes use lesson-owned browser panels and a common canvas host. The Rust/Wasm demo mounts by scene key. For step 3, 24 Rust unit tests, one rustdoc test, native and Wasm Clippy, the Rust/Wasm demo build and bindings, strict TypeScript checking, 25 Node tests and the production gallery build passed. The developer confirmed interactive verification of both pilots in the gallery and the standalone Rust/Wasm page. The native host's manual regression check is still pending. Step 4, Migrate the remaining browser lessons, awaits authorization.

**Automated verification passed** · On Windows, the native build, 20 workspace unit tests, one rustdoc test, nine 64 × 64 DX12 readbacks, formatting, native and Wasm Clippy, both Wasm builds and bindings, strict TypeScript checking, the production gallery build, 18 Node regressions and roadmap validation passed. The GPU readback verifies that the grid stays fixed behind a moving figure while the local axes rotate with it. Both browser scenes submit matching transforms and inspection draws to simulated WebGPU through movement, rotation and zero-size recovery. The separate host test covers focus, controls, on-demand redraw and navigation. The gallery and standalone page use matching controls.

**Package compatibility** · The 009 library block passed the isolated consumer rehearsal. The existing Rust native and Wasm consumers built from the packaged crate. The installed npm tarball passed strict type checking, the production build and four smoke tests.

**Previous work** · 008 Planar primitives implementation and automated verification are complete. See the [008 lesson checks](../demos/README.md#planar-primitives). The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. See the [sRGB checklist](development/testing.md#srgb-presentation) for display comparisons.
