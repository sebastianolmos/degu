# DEGU · Drawing Engine for Geometry & UI

**A cross-platform 2D/3D rendering library built with Rust and wgpu.**

DEGU is designed for people who want to start with a triangle, inspect how an indexed mesh works, and eventually draw interactive scenes with custom shaders and GPU computation. The design calls for a shared Rust renderer across desktop, Rust applications compiled to WebAssembly, and JavaScript or TypeScript applications in the browser.

The native surface clear demonstrates the window surface lifecycle through 001b. The public API sketches describe the intended library. See [current state](docs/status.md) for implementation and verification status.

## Run the native surface clear

Use a desktop session with a graphics adapter and driver supported by wgpu, plus a stable Rust toolchain and native linker. Run from the repository root.

```sh
cargo run --locked -p degu-demos
```

The **DEGU 001b - Surface clear** window starts with a uniform, opaque blue interior.

- Press **Space** to alternate between blue and amber. Resize the window, then minimize and restore it. The selected color should fill the interior again.
- Press **1** to give the renderer a zero width, or **2** to give it a zero height. The window keeps its size. Press **Space** once while rendering is suspended. The last frame may remain visible. Press **0** to restore the window's current dimensions and see the newly selected color. Repeat for the other zero dimension.
- Use the window's close button to exit.

On Windows the demo defaults to Direct3D 12. Set `WGPU_BACKEND` to select a different wgpu backend for diagnostics.

The [native runner](demos/rust/src/main.rs) forwards physical pixel dimensions to the [clear demo](demos/rust/src/clear.rs). The demo applies the latest size just before acquiring a frame and skips acquisition if either dimension is zero. A render pass fills the acquired image with `LoadOp::Clear` and preserves it with `StoreOp::Store` for presentation. A stale surface configuration is refreshed. A lost surface is recreated, and the selected color stays in the demo state.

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
