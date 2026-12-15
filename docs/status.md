# Current state

**Baseline** · 001 Surface lifecycle complete. On Windows the developer confirmed the blue clear, color toggle, resize, minimize and restore, and separate zero-width and zero-height suspension and restoration. The native demo uses Direct3D 12 by default on Windows.

**Active work** · None.

## 001 Surface lifecycle

The five deliveries evolve one demonstration within step 001. Start with opaque blue and amber as shared reference clear colors. Geometry, including triangles, egui, general scene systems, full packaging, publication and later capabilities are deferred.

| Delivery | Scope | Interactive checks |
|---|---|---|
| 001a | Set up a minimal Cargo workspace and a native wgpu clear demo. | Open the native window and confirm a fixed blue background. |
| 001b | Add color toggling, resize and recovery. Suspend frame acquisition at zero width or height. | Toggle blue and amber, resize, then minimize and restore. Separately, explicitly supply a zero width or height, then restore a valid size and confirm the clear color returns. |
| 001c | Run the same Rust example in a browser with WebAssembly and WebGPU. | Confirm canvas color changes and resize. Force a zero extent, restore a valid size and confirm the clear color returns. |
| 001d | Add the private Wasm bridge, public TypeScript facade and independent TypeScript demo. | Repeat the 001c canvas checks through the public facade. |
| 001e | Verify end-to-end behavior in all three clients and simulate a missing adapter to check the diagnostic. | Run Rust native, Rust/Wasm and TypeScript end to end. Confirm the missing-adapter diagnostic gives an actionable next step. |

**Implementation** · The Rust and TypeScript lessons live under their respective `src/scenes/` directories. The three clients share the presentation behavior in `degu-gfx::View`. 001e adds recovery guidance for GPU initialization errors and prints the native diagnostic to stderr with an unsuccessful exit status.

**Automated verification** · Passed in the 001e working tree. The locked Windows native build, three Rust tests, both Wasm builds and bindings, formatting, Clippy on both targets, TypeScript type checking, Vite production build and planning check passed. The native test rejects an unsupported backend before surface creation. The Node regression test makes WebGPU return a null adapter to both Wasm modules and checks recovery guidance, disabled controls and the TypeScript `GPU_UNAVAILABLE` code.

**Manual verification** · The developer exercised all three clients on the 001e build. On Windows, the [native diagnostic check](../README.md#check-the-missing-adapter-diagnostic) briefly opened a window and then exited with code 1. The terminal reported that the selected backend was unavailable and advised checking the GPU and driver, unsetting `WGPU_BACKEND` and retrying.

Keep this file short. Replace obsolete resume notes. Link durable evidence from the active brief or change history rather than appending a diary. See [workflow](development/workflow.md).
