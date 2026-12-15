# Current state

**Baseline** · Design and contributor workflow. No implementation recorded. No step completed.

**Active work** · None. **Next candidate** · 001a, pending authorization to implement.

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

**Implementation** · Not started. **Automated verification** · Planning views verified with Python. Client checks have yet to run. **Manual verification** · Pending for launch and rendering on all three clients.

**Resume** · Start with the [acceptance row](planning/roadmap.md#01--foundations-and-inspection) and [first boundary](planning/README.md#first-boundary). Consult [repository](architecture/repository.md#2-cargo-workspace), [surface ownership](architecture/resources.md#1-independent-graphics-context) and [web integration](architecture/web.md#1-rust-wasm-and-typescript) as needed. Verify concrete tool versions in the prototype.

Keep this file short. Replace obsolete resume notes. Link durable evidence from the active brief or change history rather than appending a diary. See [workflow](development/workflow.md).
