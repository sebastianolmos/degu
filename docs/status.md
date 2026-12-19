# Current state

**Last verified** · 009 Local and world axes. The developer confirmed visual verification of all implemented examples through 009 in their supported clients. See the [example verification index](../demos/README.md#scene-keys-and-checklists).

**Implementation complete through 009** · Local and world axes runs in native Rust, Rust/Wasm and TypeScript. Move or turn the rectangle, show either pair of axes and adjust axis length or the spacing of the fixed white grid. See the [009 launch and interaction checklist](../demos/README.md#local-and-world-axes).

**Active work** ? [Demo hosts and gallery refactor](planning/demo-hosts-and-gallery.md). Implementation is complete through [step 5.5](planning/demo-hosts-and-gallery.md#55-group-rust-lessons-and-isolate-shared-geometry). Seven Rust scene directories group native and Wasm sources. Pivot and Indexed quad use the same quad helper and shared JSON. Step 6, the authoring guide and refactor closeout, awaits authorization.

**Automated verification passed** ? For step 5.5 on Windows, the native runner and both Wasm libraries built, both Wasm bindings regenerated, 24 Rust unit tests and one rustdoc test passed, and formatting, native and Wasm Clippy, roadmap validation, strict TypeScript checking and the production gallery build passed. All 28 Node tests passed, including direct links for all eight keys in both gallery clients and standalone Rust/Wasm with simulated WebGPU. The native registry test resolves all eight keys. All nine native GPU readbacks passed.

**Manual verification pending** ? Run the [lesson checklists](../demos/README.md#scene-keys-and-checklists) for step 5.5, especially Indexed quad, Triangle edges and Pivot. The [gallery navigation regression](../demos/README.md#gallery-navigation-regression) from step 5 and the [native host regression](planning/demo-hosts-and-gallery.md#2-native-host-and-lesson-ownership) from step 2 are still pending. The developer confirmed interactive browser verification of step 4.

**Project icons** · The supplied white and transparent SVGs supply the browser headings and README. The favicon and native icons use the transparent silhouette over charcoal. See the [icon guide](../demos/shared/branding/README.md) for packaging and visual checks.

**Package compatibility** · The 009 library block passed the isolated consumer rehearsal. The existing Rust native and Wasm consumers built from the packaged crate. The installed npm tarball passed strict type checking, the production build and four smoke tests.

**Previous work** · 008 Planar primitives implementation and automated verification are complete. See the [008 lesson checks](../demos/README.md#planar-primitives). The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. See the [sRGB checklist](development/testing.md#srgb-presentation) for display comparisons.
