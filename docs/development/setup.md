# Environment setup

Run commands from the repository root. Use this guide for a clean clone and for rebuilding the demos after changes. See [verification and diagnostics](testing.md) for test procedures.

## Initial tools

- **All builds:** Install stable Rust through `rustup` and a native linker for your host. On Windows with the MSVC toolchain, install the Microsoft C++ build tools and Windows SDK. Running desktop demos also requires a graphical desktop session and a graphics adapter with a driver supported by wgpu.
- **Web builds:** Install Node.js with npm. The locked Vite version requires Node.js `^20.19.0 || >=22.12.0`. Use a WebGPU-capable browser on localhost or HTTPS to run the demos.
- **Python:** 3.10+ for planning, 3.11+ for the Wasm build helper and 3.12+ for isolated consumers.

Install the web tools once and install the locked npm dependencies in each clean clone. The `wasm-bindgen` CLI version must match [`Cargo.lock`](../../Cargo.lock).

```sh
rustup target add wasm32-unknown-unknown
cargo install --locked wasm-bindgen-cli --version 0.2.130
npm ci
```

## Build and run natively

```sh
cargo build --locked -p degu-demos
cargo run --locked -p degu-demos
cargo run --locked -p degu-demos -- planar-primitives
```

The runner opens Surface clear by default. Replace `planar-primitives` with a
key from the [example index](../../demos/README.md#scene-keys-and-checklists)
to open another lesson. All native lessons use this single Cargo binary
target. `cargo run` builds the runner when needed.

## Build the WebAssembly modules

Complete the [initial web setup](#initial-tools) first. Build the Rust demo and the private bridge separately. The gallery's Rust mode loads `demos/rust/web/pkg`, and `@degu-gfx/core` loads the bridge from `packages/core/dist/wasm` for TypeScript mode.

```sh
python scripts/build_wasm.py both
```

The [helper](../../scripts/build_wasm.py) checks the CLI on `PATH` against
`Cargo.lock` and builds the selected release modules sequentially. If the CLI
is missing from `PATH` on Windows, it also recognizes the matching extracted
`target/wasm-bindgen-<version>-x86_64-pc-windows-msvc/wasm-bindgen.exe`. Use one
stable target directory. If a stale release output causes unresolved imports,
use `--target-dir target/web-build` for a fresh build and reuse it on subsequent
runs. The helper selects the matching input for each binding command.

## Run the gallery

Generate [both Wasm modules](#build-the-webassembly-modules) before starting Vite. The npm script compiles the TypeScript facade and starts the gallery.

```sh
npm run dev
```

Open the [lesson index](http://127.0.0.1:5173/), choose a lesson and switch
between Rust/Wasm and TypeScript in the lesson header. Direct links take
`mode=rust` or `mode=typescript` and a
[scene key](../../demos/README.md#scene-keys-and-checklists), as in
[Planar primitives in Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=planar-primitives)
and [Planar primitives in TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=planar-primitives).
Press **Ctrl+C** in the terminal to stop the server.

### Standalone Rust/Wasm

After generating the Rust demo module, serve the page from the repository root.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web
```

Open the [standalone page](http://127.0.0.1:8000/) for Surface clear or add
`?scene=` followed by a scene key, as in
[Planar primitives](http://127.0.0.1:8000/?scene=planar-primitives).
The Rust demo bindings are sufficient for this page. It shares the browser
panels and canvas host with the gallery.

## Rebuild after Rust changes

For desktop, rerun [the native runner](#build-and-run-natively). For the
browser, use the smallest applicable build below and reload the page. Start
with `both` on a clean checkout or when the existing modules are out of date.

| Changed inputs | Command from the repository root |
|---|---|
| Rust lesson or demo Wasm entry | `python scripts/build_wasm.py demo` |
| Private bridge | `python scripts/build_wasm.py bridge` |
| Shared Rust core, shared dependency or binding version | `python scripts/build_wasm.py both` |
| TypeScript facade only | `npm run build -w @degu-gfx/core` |
| Browser panel or TypeScript lesson only | Use the current bindings and run the [focused check](testing.md#verify-a-demo-registration) |

## Type-check and build for production

With both Wasm modules current, run the integrated web check. It compiles
the facade once, type-checks the lessons, builds the gallery in
`apps/gallery/dist` and runs the gallery tests. These cover source entry
points and a production build in memory for deployment-path assertions.

```sh
npm run verify:web
```

## Run Isolated consumers

Complete [initial setup](#initial-tools). For a verification-only run use
`python demos/isolated-consumers/prepare.py --check`. To keep the fresh projects
available for an interactive run, use the following from the repository root.

```sh
python demos/isolated-consumers/prepare.py
```

Every run packages the working tree, prints the Cargo dependency path, builds
the native and Wasm consumers from the extracted crate, and builds the facade
and bindings in staging. The TypeScript project installs the local tarball,
checks its payload and types, builds for `/degu/test/` and runs production tests.
The script uses the system temporary directory or a sibling of the checkout
when the temporary path contains a URL delimiter incompatible with Vite.

The default Cargo cache is `target/isolated-consumers`. For a distribution
candidate use `python demos/isolated-consumers/prepare.py --cold --check` to
start with an empty target. Both modes use fresh consumers. Use one rehearsal
at a time. `--check` removes its own staged files on exit.

For desktop, change to the printed directory and run
`cargo run --locked --manifest-path rust/Cargo.toml --target-dir "<printed Cargo target>"`.
For web, run
`npm --prefix web run preview` there and open
[TypeScript](http://127.0.0.1:4173/degu/test/?client=typescript) or
[Rust/Wasm](http://127.0.0.1:4173/degu/test/?client=rust).
Stop Vite with **Ctrl+C**. See the [005 checklist](../../demos/isolated-consumers/README.md)
for controls and expected colors.
