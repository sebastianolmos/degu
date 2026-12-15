# Verification strategy

## Verification responsibilities

The agent needs an explicit user request to launch interactive graphical applications, open native windows or browsers, start persistent development servers, or visually inspect the user's screen. The same rule applies to using alternative capture methods, desktop automation or AI visual inspection to replace manual checks.

The agent may run existing automated tests that require no human interaction, including windowless GPU tests and headless visual tests. Add visual automation only when it serves a testing need beyond replacing a simple manual check.

## Local automated checks

Run from the repository root. Use the [setup guide](setup.md) for build, type-check and production commands.

```sh
cargo fmt --all -- --check
cargo test --locked --workspace
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo clippy --locked -p degu-demos -p degu-web --lib --target wasm32-unknown-unknown -- -D warnings
```

## Missing adapter diagnostic

On Windows the native runner defaults to Direct3D 12. `WGPU_BACKEND` selects an alternative wgpu backend. Use PowerShell to request the browser-only backend in the native process and restore the previous selection afterward.

```powershell
$previousBackend = $env:WGPU_BACKEND
try {
    $env:WGPU_BACKEND = 'webgpu'
    cargo run --locked -p degu-demos
} finally {
    $env:WGPU_BACKEND = $previousBackend
}
```

The window may appear briefly. The process should exit with code `1` and advise checking the GPU and driver, unsetting `WGPU_BACKEND`, and retrying.

For the web regression test, [generate the Wasm modules](setup.md#build-the-webassembly-modules) and [type-check the facade and example](setup.md#type-check-and-build-for-production) first.

```sh
node --test apps/gallery/test/missing-adapter.test.mjs
```

Node supplies a WebGPU API whose adapter request returns `null`. The test checks recovery guidance and disabled controls for both web clients and verifies the public TypeScript error code `GPU_UNAVAILABLE`.

## 4. Test levels

```mermaid
flowchart TD
    Units --> CoreIntegration
    CoreIntegration --> GPU & Wasm
    GPU & Wasm --> Examples --> CleanConsumers
```

| Level | Exercise | First useful evidence |
|---|---|---|
| Rust unit | cargo test for geometry, math, handle generations and normalized keys. Consider approx and proptest for numerical properties. | Reject an invalid index with the original mesh intact. |
| Core integration | Scene, resource and material interaction without a surface where possible | Reparenting fails without mutation and shared geometry survives removal. |
| GPU | Offscreen passes and selected readbacks, plus separate native window checks | Validate shader data, resize, focus and shutdown. |
| Wasm | wasm-bindgen-test for conversion, asynchronous completion and cleanup | Compare codes and resulting state across languages. |
| Applications | Strict TS, Vitest, Playwright and the native runner | Exercise Rust natively and as Wasm plus a real TS consumer. Compare interaction and outcome. |
| Distribution | Temporary projects using packaged artifacts | 005 loads outside the workspace. |

Record per execution the commit, step key, client, OS, adapter/backend, browser if relevant, resolution, inputs, expected result, actual evidence and status. Distinguish pass, fail and pending capability. A tested error path for an absent adapter leaves successful drawing unverified. A host-only action such as page scroll can be marked inapplicable with a reason. Never count compilation alone as a rendered result.

## 5. Visual verification

Use the example's own controls and expected results when performing the manual check. The surface lifecycle example records them with the [native runner](../../demos/rust/src/native.rs) and [shared web controls](../../demos/rust/web/surface-controls.mjs).

```mermaid
flowchart TD
    State[Fixed state] --> Ready[Assets ready and frame presented] --> Capture
    Capture --> Reference & Properties
    Reference & Properties --> Check{Pass?}
    Check -->|Yes| Record
    Check -->|No| Artifacts[Expected, actual, diff and environment]
```

Pin physical size, scale, camera, seed, assets, color profile and simulation steps. Wait for a known frame instead of arbitrary sleeps. Playwright can capture a canvas before the library's own capture capability in 104. Use small versioned canonical images in a controlled environment. Calibrate both channel tolerance and fraction of differing pixels with repeat runs and a deliberately broken render. Elsewhere prefer robust geometric and color properties. Review intentional reference updates with rationale. Keep temporary diagnostics as CI artifacts.

| Step | Independent oracle |
|---|---|
| 001–002 | Check interior clear color after recovery and dominant channels near triangle corners away from edges. |
| 003–004 | Verify six indices in addition to coverage. A uniform fill can hide a diagonal regression. Inspect actual lines. |
| 007 | Freeze one object while three move. Detect uniform overwrites. |
| 012–027 | Check UI capture, reversed loads, shader failure recovery and thirty lifecycle repetitions with stable listeners. |
| 042 | Inject bad attributes, check unchanged mesh and compare partial upload sizes. |
| 088 | Compare silhouette and CPU sample positions and normals at fixed times. |
| 092–094 | Compare odd and even steps against a small CPU grid including wrapping boundaries. |
| 117 | Compare bright regions and halo extent with the effect on and off. |

Three clients can share a renderer defect. Keep independent oracles and human review. For performance, record comparable scene, adapter, resolution, build settings, seed, workload, warmup and sample distribution. Separate generation, upload, CPU preparation and GPU execution. Consider Criterion for repeatable CPU kernels. Avoid universal FPS promises.
