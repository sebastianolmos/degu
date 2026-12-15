# Current state

**Baseline** · 001a through 001d verified. On Windows the developer confirmed the blue clear, color toggle, resize, minimize and restore, and separate zero-width and zero-height suspension and restoration. The native demo uses Direct3D 12 by default on Windows. The full 001 step remains open.

**Active work** · None. See the [gallery launch instructions and controls](../README.md#run-the-web-gallery).

## 001 Surface lifecycle

The five deliveries evolve one demonstration within step 001. Start with opaque blue and amber as shared reference clear colors. Geometry, including triangles, egui, general scene systems, full packaging, publication and later capabilities are deferred.

The agent builds the affected clients and runs applicable automated checks. The developer runs the checks below that still need manual evidence. For zero-size checks, verify that frame acquisition suspends at zero extent and resumes at a valid size. Use the [completion criteria](development/workflow.md#completion-criteria) to track evidence and close 001 once all acceptance criteria are met.

| Delivery | Scope | Interactive checks |
|---|---|---|
| 001a | Set up a minimal Cargo workspace and a native wgpu clear demo. | Open the native window and confirm a fixed blue background. |
| 001b | Add color toggling, resize and recovery. Suspend frame acquisition at zero width or height. | Toggle blue and amber, resize, then minimize and restore. Separately, explicitly supply a zero width or height, then restore a valid size and confirm the clear color returns. |
| 001c | Run the same Rust example in a browser with WebAssembly and WebGPU. | Confirm canvas color changes and resize. Force a zero extent, restore a valid size and confirm the clear color returns. |
| 001d | Add the private Wasm bridge, public TypeScript facade and independent TypeScript demo. | Repeat the 001c canvas checks through the public facade. |
| 001e | Verify end-to-end behavior in all three clients and simulate a missing adapter to check the diagnostic. | Run Rust native, Rust/Wasm and TypeScript end to end. Confirm the missing-adapter diagnostic gives an actionable next step. |

**Implementation** · 001d extracts `degu-gfx::View` for the native runner, Rust/Wasm demo and private Wasm bridge. The TypeScript demo uses the public `@degu-gfx/core` facade. The gallery loads the selected web client on its own canvas.

**Automated verification** · Passed in the 001d working tree. The locked Windows native build and both presentation tests passed. The Rust demo and bridge each built for `wasm32-unknown-unknown` and generated their bindings with `wasm-bindgen` 0.2.130. Clippy passed on both targets. `npm run typecheck` and `npm run build` passed. Node initialized both Wasm modules and checked facade color validation. Vite resolved both development modes and emitted both Wasm assets in the production gallery. Format, host syntax and planning checks passed.

**Manual verification** · The developer confirmed 001c in the browser and verified 001d in all three modes: native Rust, Rust/Wasm and TypeScript.

**Post-001d refactor** · The Rust and TypeScript implementations now live under their respective `src/scenes/` directories. See [example layout and semantic keys](architecture/repository.md#6-example-layout-and-semantic-keys) and the [launch instructions](../README.md#run-the-native-surface-clear). Native and Wasm builds, both presentation tests, TypeScript type checking and Vite resolution and packaging passed. Manual confirmation of the reorganized examples is pending.

**Resume** · 001e awaits authorization. The [acceptance row](planning/roadmap.md#01--foundations-and-inspection) and [first boundary](planning/README.md#first-boundary) cover the full 001 step.

Keep this file short. Replace obsolete resume notes. Link durable evidence from the active brief or change history rather than appending a diary. See [workflow](development/workflow.md).
