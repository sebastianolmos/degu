# Current state

**Last verified** · 001 Surface lifecycle. Native Rust and Rust/Wasm share the surface clear scene. The independent TypeScript scene uses `@degu-gfx/core`. See the [001a–001e implementation and verification record at commit `349bc54`](https://github.com/sebastianolmos/degu/blob/349bc54881c52ed4ac2d92ac053fca190a7ab606/docs/status.md).

**Active work** · 009 Local and world axes, library block implemented. Rust and TypeScript expose independent local and world axes and a stationary white XY grid. See the [inspection contract](api/contract.md#11-inspection) and [usage](api/examples.md#2d-inspection). The interactive lesson is the next block of 009 and awaits authorization.

**Automated verification passed for the library block** · On Windows, the native build, 19 workspace unit tests, one rustdoc test, nine 64 × 64 DX12 readbacks, formatting, native and Wasm Clippy, both Wasm builds and bindings, strict TypeScript checking, the production gallery build, 16 Node regressions and roadmap validation passed. The new readback verifies that the grid stays fixed behind a moving figure while the local axes rotate with it. The web regression checks draw order, update rejection, zero-size recovery and vertex reuse with simulated WebGPU.

**Isolated consumers passed** · The existing Rust native and Wasm consumers built from the packaged crate. The installed npm tarball passed strict type checking, the production build and four smoke tests. The Windows run resumed the npm steps with the workspace npm cache after a permission error in the default cache.

**Previous work** · 008 Planar primitives implementation and automated verification are complete. See the [008 lesson checks](../demos/README.md#planar-primitives). The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. The [sRGB checklist](development/testing.md#srgb-presentation) covers the remaining display comparison.

**Manual verification pending** · The 009 hardware comparison depends on the interactive lesson. Run the [008 checklist](../demos/README.md#planar-primitives) in native Rust, Rust/Wasm and TypeScript on graphics hardware. Earlier visual checks remain pending for [007](../demos/README.md#four-clocks), [006](../demos/README.md#pivot), [005](../demos/isolated-consumers/README.md), [004](../demos/README.md#triangle-edges), [003](../demos/README.md#indexed-quad) and [002](../demos/README.md#rgb-triangle).
