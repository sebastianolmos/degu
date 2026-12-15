# Current state

**Baseline** · 001a verified. The developer confirmed the native blue clear worked on Windows after the switch to Direct3D 12 for the Intel UHD Graphics 630. The full 001 step remains open.

**Active work** · 001b. See the [native launch instructions and controls](../README.md#run-the-native-surface-clear).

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

**Implementation** · 001b complete. The native demo toggles blue and amber, coalesces resize events before redraw, suspends acquisition at zero extent and repairs stale or lost surfaces.

**Automated verification** · Passed in the 001b working tree on `x86_64-pc-windows-msvc`. `cargo test --locked --offline --workspace` passed two tests covering both zero dimensions, restoration, resize coalescing and reconfiguration. The locked native build, Clippy with `-D warnings`, Cargo format and planning checks passed. Browser checks apply when the browser clients are added.

**Manual verification** · 001b pending. Run `cargo run --locked -p degu-demos` from the repository root. Verify the color toggle, resize, minimize and restore, then independently force each zero dimension and restore the window extent using the documented controls.

**Resume** · Record the 001b visual result. The [acceptance row](planning/roadmap.md#01--foundations-and-inspection) and [first boundary](planning/README.md#first-boundary) cover the full 001 step.

Keep this file short. Replace obsolete resume notes. Link durable evidence from the active brief or change history rather than appending a diary. See [workflow](development/workflow.md).
