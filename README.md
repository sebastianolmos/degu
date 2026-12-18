# DEGU · Drawing Engine for Geometry & UI

DEGU is a cross-platform 2D/3D rendering library built with Rust and wgpu. Its interactive examples teach graphics from surface presentation and indexed meshes through custom shaders and GPU computation.

Use DEGU from native Rust on the desktop, Rust compiled to WebAssembly in the browser, or TypeScript through `@degu-gfx/core`. See the [current project status](docs/status.md).

## Quick start

- **Desktop:** [prepare the native toolchain](docs/development/setup.md#initial-tools), then run `cargo run --locked -p degu-demos` from the repository root.
- **Browser:** [prepare the web toolchain and generate both Wasm modules](docs/development/setup.md#build-the-webassembly-modules) before running `npm run dev` from the repository root. Choose [Rust/Wasm](http://127.0.0.1:5173/?mode=rust) or [TypeScript](http://127.0.0.1:5173/?mode=typescript) in the gallery.

Browse the [Rust examples](demos/rust/src/scenes/) and [TypeScript examples](demos/typescript/src/scenes/).
The gallery offers Surface clear, RGB triangle, Indexed quad, Triangle edges,
Pivot, Four clocks and Planar primitives. On desktop, use the arguments
`-- rgb-triangle`, `-- indexed-quad`, `-- triangle-edges`, `-- pivot`,
`-- four-clocks` or `-- planar-primitives` to open the corresponding lesson.
See the [demo controls and verification guide](docs/development/testing.md).

**Isolated consumers** is a separate example that builds from a Cargo package
and an npm tarball. [Prepare and run it outside the workspaces](docs/development/setup.md#run-isolated-consumers).

## Documentation

- [Environment setup](docs/development/setup.md), [verification and diagnostics](docs/development/testing.md), and [development workflow](docs/development/workflow.md).
- [Project vision](docs/vision.md), [roadmap](docs/planning/README.md), and [external consumer milestones](docs/planning/consumers.md).
- [Public API](docs/api/contract.md), [usage sketches](docs/api/examples.md), and [repository architecture](docs/architecture/repository.md).
- [Agent guide](AGENTS.md), [documentation maintenance](docs/development/maintenance.md), and [release process](docs/development/release.md).

## License

[MIT](LICENSE)
