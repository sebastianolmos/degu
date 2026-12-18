# Current state

**Last verified** · 001 Surface lifecycle. Native Rust and Rust/Wasm share the surface clear scene. The independent TypeScript scene uses `@degu-gfx/core`. See the [001a–001e implementation and verification record at commit `349bc54`](https://github.com/sebastianolmos/degu/blob/349bc54881c52ed4ac2d92ac053fca190a7ab606/docs/status.md).

**Active work** · 003 Indexed quad implementation complete. Native Rust and Rust/Wasm share the quad scene. The independent TypeScript scene uses the public facade. Each can compare the primitive with explicit data, swap diagonals and reject an invalid index while retaining the previous mesh. See the [roadmap](planning/roadmap.md#01--foundations-and-inspection).

**Automated verification** · Passed on Windows in the 003 working tree. The locked native build, seven Rust tests, formatting and native and Wasm Clippy passed. DX12 offscreen readbacks at 64 × 64 passed for the RGB triangle and the indexed quad, including the center color change and identical pixels after an invalid replacement. Both locked Wasm release builds and bindings passed using the isolated `target/step-002` cache. TypeScript checks, the Vite production build and planning validation passed. Node tests recorded the six uploaded indices and indexed draw counts from each real Wasm module against a simulated WebGPU device and verified the missing-adapter diagnostic.

**Manual verification pending** · Check both diagonals and geometry sources, the invalid-index diagnostic and resize recovery on native Rust, Rust/Wasm and TypeScript. Follow the [003 checklist](development/testing.md#indexed-quad). The [002 visual checklist](development/testing.md#rgb-triangle) remains pending.
