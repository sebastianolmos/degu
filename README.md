# DEGU · Drawing Engine for Geometry & UI

**A cross-platform 2D/3D rendering library built with Rust and wgpu.**

DEGU is designed for people who want to start with a triangle, inspect how an indexed mesh works, and eventually draw interactive scenes with custom shaders and GPU computation. The design calls for a shared Rust renderer across desktop, Rust applications compiled to WebAssembly, and JavaScript or TypeScript applications in the browser.

The first runnable example is the 001a native surface clear. The public API sketches describe the intended library. See [current state](docs/status.md) for implementation and verification status.

## Run the native surface clear

Use a desktop session with a graphics adapter and driver supported by wgpu, plus a stable Rust toolchain and native linker. Run from the repository root.

```sh
cargo run --locked -p degu-demos
```

The **DEGU 001a - Surface clear** window should have a uniform, opaque blue interior. Use the window's close button to exit.

On Windows the demo defaults to Direct3D 12. Set `WGPU_BACKEND` to select a different wgpu backend for diagnostics.

The [native runner](demos/rust/src/main.rs) creates the window and asks for a redraw. The [clear demo](demos/rust/src/clear.rs) acquires an image from the window surface and starts a render pass with `LoadOp::Clear`. That operation fills the image with blue before any draw commands. `StoreOp::Store` preserves the result so the queue can present the image after submitting the pass.

| I want to… | Start here |
|---|---|
| Resume work | [Agent guide](AGENTS.md), [current state](docs/status.md) and [workflow](docs/development/workflow.md) |
| Understand the purpose and limits | [Vision](docs/vision.md) and [shared vocabulary](docs/conventions.md) |
| Choose a learning exercise | [Planning guide](docs/planning/README.md) and [roadmap](docs/planning/roadmap.md) |
| Find prerequisites or affected consumers | [Capability index](docs/planning/capabilities.md) and [external contracts](docs/planning/consumers.md) |
| Sketch a consumer | [Public API](docs/api/contract.md) and [worked examples](docs/api/examples.md) |
| Locate implementation responsibilities | [Repository](docs/architecture/repository.md), [resources](docs/architecture/resources.md) and [rendering](docs/architecture/rendering.md) |
| Integrate a browser application | [Web boundary](docs/architecture/web.md) |
| Verify or distribute a change | [Testing](docs/development/testing.md), [release](docs/development/release.md) and [maintenance](docs/development/maintenance.md) |
| Understand why a choice was made | [Decision records](docs/decisions/README.md) |

Read the vision, the active step and the relevant contract first. The learning path describes future work. A later example explains why a boundary matters today without expanding today's scope.
