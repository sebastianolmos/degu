# Current state

**Last verified** · 009 Local and world axes. The developer confirmed visual verification of all implemented examples through 009 in their supported clients. See the [example verification index](../demos/README.md#scene-keys-and-checklists).

**Implementation complete through 009** · Local and world axes runs in native Rust, Rust/Wasm and TypeScript. Move or turn the rectangle, show either pair of axes and adjust axis length or the spacing of the fixed white grid. See the [009 launch and interaction checklist](../demos/README.md#local-and-world-axes).

**Active work** · [Demo hosts and gallery refactor](planning/demo-hosts-and-gallery.md). Implementation is complete through step 4. All eight browser lessons use lesson-owned panels and the shared canvas host. Indexed quad and Triangle edges share a module and keep their direct links. The Wasm entry mounts a fresh Rust lesson by key and the gallery imports TypeScript scenes on demand. Step 5 awaits authorization.

**Automated verification passed** · For step 4 on Windows, the native build, 24 Rust unit tests, one rustdoc test, nine GPU readbacks, formatting, native and Wasm Clippy, both Wasm release builds and bindings, strict TypeScript checking, 26 Node tests, the production gallery build and roadmap validation passed. The browser tests exercise every direct link with simulated WebGPU. They check client links, static redraw and suspension, and clean animation restarts after leaving Pivot and Four clocks.

**Manual verification pending** · Run the [browser host regression](../demos/README.md#browser-host-regression) on a WebGPU-capable browser for step 4. The step 3 browser pilots were verified interactively. The [native host regression](planning/demo-hosts-and-gallery.md#2-native-host-and-lesson-ownership) from step 2 is still pending.

**Package compatibility** · The 009 library block passed the isolated consumer rehearsal. The existing Rust native and Wasm consumers built from the packaged crate. The installed npm tarball passed strict type checking, the production build and four smoke tests.

**Previous work** · 008 Planar primitives implementation and automated verification are complete. See the [008 lesson checks](../demos/README.md#planar-primitives). The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. See the [sRGB checklist](development/testing.md#srgb-presentation) for display comparisons.
