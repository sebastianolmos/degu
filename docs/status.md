# Current state

**Last verified** · 001 Surface lifecycle. Native Rust and Rust/Wasm share the surface clear scene. The independent TypeScript scene uses `@degu-gfx/core`. See the [001a–001e implementation and verification record at commit `349bc54`](https://github.com/sebastianolmos/degu/blob/349bc54881c52ed4ac2d92ac053fca190a7ab606/docs/status.md).

**Active work** · 008 Planar primitives, generator and public API block implemented. The rectangle generator takes independent width and height, shares the quad topology and returns inspectable indexed mesh data in Rust and TypeScript. The lesson and its acceptance checks are pending. See the [primitive contract](api/contract.md#4-primitives).

**Generator verification** · On Windows, the native build, 15 workspace unit tests, the rectangle rustdoc test, six 64 × 64 DX12 readbacks, formatting, native and Wasm Clippy, both Wasm builds and bindings, strict TypeScript checking, the production gallery build, 12 Node regressions and roadmap validation passed. The Wasm release builds used the alternate target directory after the default directory returned stale imports. See the [008 generator checks](development/testing.md#planar-primitives-generator).

**Previous work** · The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Manual verification pending** · Follow the [007 checklist](development/testing.md#four-clocks) in native Rust, Rust/Wasm and TypeScript on graphics hardware. Check the fixed hands, independent movement and pause, Lines, and resize and restore behavior. The visual checklists for [006](development/testing.md#pivot), [005](development/testing.md#isolated-consumers), [004](development/testing.md#triangle-edges), [003](development/testing.md#indexed-quad) and [002](development/testing.md#rgb-triangle) also remain pending.
