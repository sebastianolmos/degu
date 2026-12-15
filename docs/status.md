# Current state

**Baseline** · The Cargo workspace and native 001a clear demo are in the working tree. The full 001 step still awaits verification.

**Active work** · 001a. See the [native launch instructions](../README.md#run-the-native-surface-clear).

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

**Implementation** · 001a complete. The desktop runner presents a fixed opaque blue clear on redraw.

**Automated verification** · Passed on `x86_64-pc-windows-msvc` with Rust 1.100.1, wgpu 30.0.2 and winit 0.30.13. A one-off windowless probe created a Direct3D 12 device on Intel UHD Graphics 630. From the repository root, `cargo build --locked --offline -p degu-demos` built and linked the demo, `cargo test --workspace --locked --offline` completed with zero tests, and `cargo clippy --workspace --all-targets --locked --offline -- -D warnings`, `cargo fmt --all -- --check` and `python docs/planning/render.py --check` passed. Browser checks apply when the browser clients are added.

**Manual verification** · The first Windows launch showed a white window and exited with `0xc0000005`. Windows logged the crash in Intel's Vulkan driver (`igvk64.dll` 31.0.101.2140). The runner now defaults to Direct3D 12 on Windows. A repeat visual check is pending. Run `cargo run --locked -p degu-demos` from the repository root, confirm the window interior is uniformly blue and close the window.

**Resume** · Record the 001a visual result. The [acceptance row](planning/roadmap.md#01--foundations-and-inspection) and [first boundary](planning/README.md#first-boundary) cover the full 001 step.

Keep this file short. Replace obsolete resume notes. Link durable evidence from the active brief or change history rather than appending a diary. See [workflow](development/workflow.md).
