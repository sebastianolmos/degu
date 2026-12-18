# Current state

**Last verified** · 001 Surface lifecycle. Native Rust and Rust/Wasm share the surface clear scene. The independent TypeScript scene uses `@degu-gfx/core`. See the [001a–001e implementation and verification record at commit `349bc54`](https://github.com/sebastianolmos/degu/blob/349bc54881c52ed4ac2d92ac053fca190a7ab606/docs/status.md).

**Active work** · 002 RGB triangle implementation complete. Native Rust and Rust/Wasm share the Rust scene, and the independent TypeScript scene uses the public facade. Each can recolor all three vertices independently and switch between the primitive and the same three explicit vertices. See the [roadmap](planning/roadmap.md#01--foundations-and-inspection).

**Automated verification** · Passed on Windows in the 002 working tree. Locked native and Wasm builds, five Rust tests, formatting, Clippy on both targets, TypeScript checks, the Vite production build, the simulated web missing-adapter test and the planning check passed. The explicit DX12 offscreen test passed and confirmed the clear color, corner channels and center interpolation. The Wasm builds were verified in `target/step-002` after the existing release cache exposed stale core artifacts.

**Manual verification pending** · Check the colors, both geometry sources and resize recovery in native Rust, Rust/Wasm and TypeScript. Follow the [002 checklist](development/testing.md#rgb-triangle).
