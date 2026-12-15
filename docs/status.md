# Current state

**Baseline** · 001a through 001c verified. On Windows the developer confirmed the blue clear, color toggle, resize, minimize and restore, and separate zero-width and zero-height suspension and restoration. The native demo uses Direct3D 12 by default on Windows. The full 001 step remains open.

**Active work** · None. See the [Rust/WebAssembly launch instructions and controls](../README.md#run-the-rustwebassembly-surface-clear).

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

**Implementation** · 001c adds an HTML canvas host to the Rust clear demo and reuses its color, sizing and recovery logic.

**Automated verification** · Passed in the 001c working tree with Rust 1.100.1. The locked native build and both shared presentation tests passed on `x86_64-pc-windows-msvc`. The release library built for `wasm32-unknown-unknown`, `wasm-bindgen` 0.2.130 generated the web files, and Node 26 initialized the Wasm and found the demo exports. Clippy passed with `-D warnings` for both targets. Rust format, browser host syntax and planning checks passed.

**Manual verification** · 001c passed. The developer confirmed the Rust/WebAssembly demo worked in the browser.

**Resume** · 001d awaits authorization. The [acceptance row](planning/roadmap.md#01--foundations-and-inspection) and [first boundary](planning/README.md#first-boundary) cover the full 001 step.

Keep this file short. Replace obsolete resume notes. Link durable evidence from the active brief or change history rather than appending a diary. See [workflow](development/workflow.md).
