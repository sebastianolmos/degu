# Current state

**Last verified** · 001 Surface lifecycle. Native Rust and Rust/Wasm share the surface clear scene. The independent TypeScript scene uses `@degu-gfx/core`. See the [001a–001e implementation and verification record at commit `349bc54`](https://github.com/sebastianolmos/degu/blob/349bc54881c52ed4ac2d92ac053fca190a7ab606/docs/status.md).

**Active work** · 008 Planar primitives implementation complete. Native Rust, Rust/Wasm and TypeScript show a triangle, rectangle, disk or ring with adjustable size, radial segment count, color and triangle edges. The indexed figures report winding in Lines and Overlay. The shared lesson uses the public [primitive contract](api/contract.md#4-primitives).

**Automated verification passed** · On Windows, the native build, 17 workspace unit tests, the rectangle rustdoc test, eight 64 × 64 DX12 readbacks, formatting, native and Wasm Clippy, both Wasm builds and bindings, strict TypeScript checking, the production gallery build, 15 Node regressions and roadmap validation passed. The closing-sector readback checks the ring's fill, clear center and wireframe. The web scene checks compare both Wasm paths on simulated WebGPU. The separate host check covers controls, feedback, zero-size recovery and navigation. See the [008 lesson checks](../demos/README.md#planar-primitives).

**Previous work** · The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. The [sRGB checklist](development/testing.md#srgb-presentation) covers the remaining display comparison.

**Manual verification pending** · Run the [008 checklist](../demos/README.md#planar-primitives) in native Rust, Rust/Wasm and TypeScript on graphics hardware. Earlier visual checks remain pending for [007](../demos/README.md#four-clocks), [006](../demos/README.md#pivot), [005](../demos/isolated-consumers/README.md), [004](../demos/README.md#triangle-edges), [003](../demos/README.md#indexed-quad) and [002](../demos/README.md#rgb-triangle).
