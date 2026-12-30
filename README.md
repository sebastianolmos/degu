# <img src="assets/branding/degu.svg" alt="" width="44" height="44"> DEGU · Drawing Engine for Geometry & UI

DEGU is a cross-platform 2D/3D rendering library built with Rust and wgpu. Its interactive examples teach graphics from surface presentation and indexed meshes through custom shaders and GPU computation.

See the [current project status](docs/status.md).

## Packages

- **Rust.** Build native desktop or browser WebAssembly applications. [`degu-gfx` on crates.io](https://crates.io/crates/degu-gfx)
- **TypeScript.** Use the browser API with its precompiled WebAssembly bridge. [`@degu-gfx/core` on npm](https://www.npmjs.com/package/@degu-gfx/core)

## Quick start

- **Desktop.** Run `cargo run --locked -p degu-demos -- planar-primitives`
  from the repository root. Omit the key to open Surface clear.
  [Native toolchain setup](docs/development/setup.md#initial-tools)
- **Browser gallery.** Generate both Wasm modules and run `npm run dev`
  from the repository root. Choose a lesson in the
  [gallery index](http://127.0.0.1:5173/) and switch clients from its header,
  or open Planar primitives directly in
  [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=planar-primitives)
  or [TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=planar-primitives).
  [Web build and launch guide](docs/development/setup.md#build-the-webassembly-modules)
- **Standalone Rust/Wasm.** Serve the Rust demo's web directory after building
  its Wasm module. Open [Planar primitives](http://127.0.0.1:8000/?scene=planar-primitives)
  directly. [Standalone setup](docs/development/setup.md#standalone-rustwasm)

Browse the [Rust examples](demos/rust/src/scenes/) and [TypeScript examples](demos/typescript/src/scenes/).
See the [scene keys, controls and checklists](demos/README.md#scene-keys-and-checklists)
and the [lesson authoring checklist](demos/README.md#add-a-lesson).

**Isolated consumers** is a separate example that builds from a Cargo package
and an npm tarball. [Prepare and run it outside the workspaces](docs/development/setup.md#run-isolated-consumers).

## Documentation

- [Environment setup](docs/development/setup.md), [verification and diagnostics](docs/development/testing.md), and [development workflow](docs/development/workflow.md).
- [Project vision](docs/vision.md), [roadmap](docs/planning/README.md), and [external consumer milestones](docs/planning/consumers.md).
- [Public API](docs/api/contract.md), [consumer examples](docs/api/examples.md), and [repository architecture](docs/architecture/repository.md).
- [Agent guide](AGENTS.md), [documentation maintenance](docs/development/maintenance.md), and [release process](docs/development/release.md).
- [Project icons and desktop packaging](demos/shared/branding/README.md).

## License

[MIT](LICENSE)
