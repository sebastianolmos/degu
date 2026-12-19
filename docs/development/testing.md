# Verification strategy

Use this guide for shared checks and diagnostics. For a lesson, open only its
entry in the [example verification index](../../demos/README.md). For
toolchain and launch instructions, see the [setup guide](setup.md).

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

Run the windowless GPU readbacks separately with a native graphics adapter.

```sh
cargo test --locked -p degu-gfx --lib -- --ignored --test-threads=1
```

Run the shared web checks after [generating both Wasm modules](setup.md#build-the-webassembly-modules).

```sh
npm run typecheck
node --test apps/gallery/test
npm run build
```

## Verify a demo registration

Use the [authoring checklist](../../demos/README.md#add-a-lesson) to trace
the same key from the catalog to each supported client. Generate both Wasm
modules and build the gallery before running the Node suite to check the
current production bundle as well as source entry points.

- The native workspace tests check every advertised native key against the
  [native registry](../../demos/rust/src/native/registry.rs).
- The [catalog tests](../../apps/gallery/test/catalog.test.mjs) compare
  catalog data with the roadmap and cover client links, TypeScript mounts
  and deployment-subpath assets.
- The [direct-link and rendering tests](../../apps/gallery/test/indexed-mesh.test.mjs)
  mount every advertised browser lesson through both gallery modes and
  standalone Rust/Wasm where applicable. They run real Wasm with simulated
  WebGPU. Keep scene-specific control and lifecycle tests in
  [the gallery test suite](../../apps/gallery/test/).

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

## Choose verification by risk

| Risk | Evidence |
|---|---|
| Math, geometry, or validation | Rust unit tests for exact values and rejected input |
| Ownership, resource lifetime, or draw order | Integration tests and GPU readbacks |
| Web bindings or host behavior | Strict TypeScript and Node regressions using the real Wasm modules with simulated WebGPU |
| Presentation and interaction | Compare the same lesson in native Rust, Rust/Wasm, and TypeScript on graphics hardware |
| Package compatibility | [Isolated consumer rehearsal](../../demos/isolated-consumers/README.md) |

Cover the expected outcome, the highest-risk rejection path, and affected
previous behavior. Distinguish simulated GPU submissions, offscreen pixel
results, and interactive presentation. A successful build or missing-adapter
diagnostic leaves successful drawing unverified.

## Visual verification and evidence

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
