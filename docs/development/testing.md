# Verification strategy

Use this guide for shared checks and diagnostics. For a lesson, open only its
entry in the [example verification index](../../demos/README.md). For
toolchain and launch instructions, see the [setup guide](setup.md).

## Verification responsibilities

The agent needs an explicit user request to launch interactive graphical applications, open native windows or browsers, start persistent development servers, or visually inspect the user's screen. The same rule applies to using alternative capture methods, desktop automation or AI visual inspection to replace manual checks.

The agent may run existing automated tests that require no human interaction, including windowless GPU tests and headless visual tests. Add visual automation only when it serves a testing need beyond replacing a simple manual check.

## Choose verification by risk

During editing run the fastest check that exposes the intended behavior or the
highest-risk failure. At handoff cover the affected clients, rejection path and
prior behavior. Use the rows that match the actual diff.

| Change | Start with | Close the affected path |
|---|---|---|
| Documentation or plan | Check the changed links, examples and diff | For plan data or generator changes, review both regenerated views and run `python docs/planning/render.py --check` |
| Lesson or panel | Exercise the main interaction and a failure or reset | Build affected clients, check the Rust scene or panel and [direct link](#verify-a-demo-registration). Include catalog and registry checks when adding a key. Hand off the active visual checklist. |
| Math, validation or resource ownership | Rust test for exact values and rejection without partial mutation | Test an existing consumer and resource lifetime or ordering where affected |
| Rendering, geometry submission or WGSL | Smallest readback with independently expected pixels | Cover affected prior paths, including draw order, clipping or color. Expand to the full readback set for a pervasive renderer change or integration milestone. |
| Web bindings or shared host | Types and the changed operation or lifecycle, including a failed call | Refresh affected Wasm modules, run relevant real-Wasm tests with simulated WebGPU and previous client behavior. Check the production bundle for entry point, asset or deployment changes. |
| Public API or distribution | Validate usage and errors in the affected Rust and TS interfaces, including older consumers | Once the public contract or shipped payload is stable, [rehearse the packages](setup.md#run-isolated-consumers) once. Use a cold run for a distribution candidate. |

Run applicable format, build, type and static checks on the changed components.
Use [CI](release.md#8-github-actions) for broad integration. Run the relevant
broad checks locally when required by scope, when CI cannot supply them, or to
diagnose a failure. Keep pending CI and hardware evidence explicit.

Serialize Cargo jobs that write to the same target. Reuse the build cache. A
previous result covers the same inputs, feature flags, client and environment.
Check the diff or artifact identity before reusing it. Repeat an expensive check
after a failure or when its inputs change. Inspect the failing section of a
log and keep full output local. For performance comparisons record wall time,
cache state, command durations and reasons for repeats. Record model usage only
when the client provides it.

## Local automated checks

Run from the repository root. For example, select the inspector's CPU
regression or the texture readback on a machine with a native adapter.
Confirm that the intended test ran. A filter that selects zero tests gives no evidence.

```sh
cargo test --locked -p degu-gfx --lib --features controls panel_fonts_cover_the_inspector_labels
cargo test --locked -p degu-gfx --lib samples_the_texture_chart_and_preserves_rgb_replacement -- --ignored
```

Use the following Rust commands for broad integration.

```sh
cargo fmt --all -- --check
cargo test --locked --workspace
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo clippy --locked -p degu-demos -p degu-web --lib --target wasm32-unknown-unknown -- -D warnings
```

Run the windowless GPU readbacks separately with a native graphics adapter.

```sh
cargo test --locked -p degu-gfx --lib --features controls -- --ignored --test-threads=1
```

For web integration, [refresh the affected Wasm modules](setup.md#rebuild-after-rust-changes).
With both modules current, one command type-checks, builds production and runs the Node suite.

```sh
npm run verify:web
```

## Verify a demo registration

Use the [authoring checklist](../../demos/README.md#add-a-lesson) to trace
the same key from the catalog to each supported client. With current Wasm
modules and a built facade, substitute the lesson key in the first command.
The second command selects its panel regression if one exists.

```sh
node --test --test-name-pattern "^direct links for texture-sampling$" apps/gallery/test/direct-links.test.mjs
node --test apps/gallery/test/texture-sampling-controls.test.mjs
```

- The native workspace tests check every advertised native key against the
  [native registry](../../demos/rust/src/native/registry.rs).
- The [catalog tests](../../apps/gallery/test/catalog.test.mjs) compare
  catalog data with the roadmap and cover client links, TypeScript mounts
  and deployment-subpath assets.
- The [direct-link tests](../../apps/gallery/test/direct-links.test.mjs) build
  the test gallery once per run, then exercise each selected key in both
  gallery modes and standalone Rust/Wasm where applicable. They share a
  [WebGPU simulator](../../apps/gallery/test-support/webgpu.mjs) with the
  [rendering tests](../../apps/gallery/test/indexed-mesh.test.mjs).
  Run the entire direct-link file for shared routing or lifecycle changes.
  The production catalog check builds its own bundle in memory. To run the
  full Node suite with current inputs, use `npm test -w @degu-gfx/gallery`.

Use the [lesson checklists](../../demos/README.md#scene-keys-and-checklists)
for separate native, Rust/Wasm and TypeScript visual runs. Use windowless GPU
readbacks for changes that affect submitted geometry or rendered output.

## sRGB presentation

From the repository root, run the native adapter readback below. It renders
through an sRGB view of an unorm texture. A clear channel and an interpolated
vertex channel at 0.25 linear both produce approximately 137 in 8-bit sRGB.

```sh
cargo test --locked -p degu-gfx encodes_linear_clear_and_interpolated_color_through_an_srgb_view -- --ignored
```

After generating both Wasm modules and running `npm run typecheck`, verify
that both browser clients declare the sRGB view format when configuring either
unorm canvas format and use it for clear and draw passes after resize.

```sh
node --test --test-name-pattern="sRGB canvas view" apps/gallery/test/indexed-mesh.test.mjs
```

On the same display, compare native Rust, Rust/Wasm and TypeScript in
**Surface clear**, **RGB triangle** and **Planar primitives**. Check the clear
colors, triangle gradients and both color modes, including after resizing.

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

## Visual verification and evidence

Distinguish simulated GPU submissions, offscreen pixel results and interactive
presentation. A successful build or missing-adapter diagnostic leaves successful
drawing unverified.

Verify the active lesson using its controls and observable acceptance
criteria. Use independently predicted geometry or pixels where practical
because the clients share rendering code. Fix the resolution, scale, camera,
color profile, assets, seed, and simulation state as applicable. Wait for a
known frame. When using versioned reference images, calibrate tolerances with
repeated runs and a deliberately broken render.

For performance comparisons, record the adapter, resolution, build settings,
workload, warmup, and sample distribution. Distinguish CPU preparation, data
upload, and GPU work when reporting timings.

Record the revision, step, client, environment, inputs, expected and observed
outcomes, and evidence location. Distinguish passed, failed, and pending
checks. Link to the evidence from [project status](../status.md) according to
the [workflow](workflow.md#evidence-and-continuity).
