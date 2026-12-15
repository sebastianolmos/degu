# DEGU · Drawing Engine for Geometry & UI

**A cross-platform 2D/3D rendering library built with Rust and wgpu.**

DEGU is designed for people who want to start with a triangle, inspect how an indexed mesh works, and eventually draw interactive scenes with custom shaders and GPU computation. The design calls for a shared Rust renderer across desktop, Rust applications compiled to WebAssembly, and JavaScript or TypeScript applications in the browser.

The surface clear runs as a native Rust demo and as Rust/WebAssembly with WebGPU. The public API sketches describe the intended library. See [current state](docs/status.md) for implementation and verification status.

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

The [native runner](demos/rust/src/native.rs) forwards physical pixel dimensions to the [clear demo](demos/rust/src/clear.rs). The demo applies the latest size just before acquiring a frame and skips acquisition if either dimension is zero. A render pass fills the acquired image with `LoadOp::Clear` and preserves it with `StoreOp::Store` for presentation. A stale surface configuration is refreshed. A lost surface is recreated, and the selected color stays in the demo state.

## Run the Rust/WebAssembly surface clear

Use a browser with WebGPU enabled, a supported graphics driver, Python 3 and a stable Rust toolchain. Run from the repository root. Install the target and the `wasm-bindgen` CLI once. The CLI version must match `wasm-bindgen` in `Cargo.lock`.

```sh
rustup target add wasm32-unknown-unknown
cargo install --locked wasm-bindgen-cli --version 0.2.130
cargo build --locked -p degu-demos --lib --target wasm32-unknown-unknown --release
wasm-bindgen --target web --out-dir demos/rust/web/pkg target/wasm32-unknown-unknown/release/degu_demo.wasm
python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web
```

Open [the local demo](http://127.0.0.1:8000/) in that browser. The canvas starts blue. Click **Toggle color** to show amber, then drag the bottom-right corner. The selected color should fill the resized canvas.

Choose **Zero width** in **Render size**, click **Toggle color**, and confirm the page reports a pause. The last image may remain visible. Select **Canvas size** to see the newly selected color. Repeat with **Zero height**. Close the page and press **Ctrl+C** in the server terminal when done.

The [browser host](demos/rust/web/main.mjs) translates the canvas's CSS size into physical pixels and schedules a redraw with `requestAnimationFrame`. The [Rust Wasm entry](demos/rust/src/browser.rs) attaches wgpu to the HTML canvas and uses the same `ClearDemo` as the desktop runner. A forced zero extent pauses frame acquisition while the canvas keeps its layout size.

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
