# Environment setup

Run commands from the repository root. Use this guide for a clean clone and for rebuilding the demos after changes. See [verification and diagnostics](testing.md) for test procedures.

## Initial tools

- **All builds:** Install stable Rust through `rustup` and a native linker for your host. On Windows with the MSVC toolchain, install the Microsoft C++ build tools and Windows SDK. Running desktop demos also requires a graphical desktop session and a graphics adapter with a driver supported by wgpu.
- **Web builds:** Install Node.js with npm. The locked Vite version requires Node.js `^20.19.0 || >=22.12.0`. Use a WebGPU-capable browser on localhost or HTTPS to run the demos.
- **Planning checks and the optional standalone file server:** Use Python 3.10 or later.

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
cargo run --locked -p degu-demos -- rgb-triangle
cargo run --locked -p degu-demos -- indexed-quad
cargo run --locked -p degu-demos -- triangle-edges
```

`cargo run` also builds the runner when needed. See the [native example controls](../../demos/rust/src/native.rs).

## Build the WebAssembly modules

Complete the [initial web setup](#initial-tools) first. Build the Rust demo and the private bridge separately. The gallery's Rust mode loads `demos/rust/web/pkg`, and `@degu-gfx/core` loads the bridge from `packages/core/dist/wasm` for TypeScript mode.

```sh
cargo build --locked -p degu-demos --lib --target wasm32-unknown-unknown --release
wasm-bindgen --target web --out-dir demos/rust/web/pkg target/wasm32-unknown-unknown/release/degu_demo.wasm
cargo build --locked -p degu-web --lib --target wasm32-unknown-unknown --release
wasm-bindgen --target web --out-dir packages/core/dist/wasm target/wasm32-unknown-unknown/release/degu_web.wasm
```

If a stale Cargo release artifact causes unresolved imports after a source change,
append `--target-dir target/web-build` to both Cargo builds and use
`target/web-build/wasm32-unknown-unknown/release` as the input directory for
both `wasm-bindgen` commands.

## Run the gallery

Generate [both Wasm modules](#build-the-webassembly-modules) before starting Vite. The npm script compiles the TypeScript facade and starts the gallery.

```sh
npm run dev
```

Open [Rust/Wasm](http://127.0.0.1:5173/?mode=rust) or [TypeScript](http://127.0.0.1:5173/?mode=typescript), then choose **Surface clear**, **RGB triangle**, **Indexed quad** or **Triangle edges** in the gallery. Add `&scene=rgb-triangle`, `&scene=indexed-quad` or `&scene=triangle-edges` to either URL to open that lesson directly. Press **Ctrl+C** in the terminal to stop the server.

To serve the standalone Rust/Wasm page after generating its module, run `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` and open [Surface clear](http://127.0.0.1:8000/), [RGB triangle](http://127.0.0.1:8000/?scene=rgb-triangle), [Indexed quad](http://127.0.0.1:8000/?scene=indexed-quad) or [Triangle edges](http://127.0.0.1:8000/?scene=triangle-edges).

## Rebuild after Rust changes

For the desktop, rerun [the native runner](#build-and-run-natively). For the browser, rerun the [build and binding commands](#build-the-webassembly-modules) for each affected module and reload the page. Rebuild both modules after changing `degu-gfx`, which is compiled into each Wasm binary. Vite serves the generated modules from disk.

## Type-check and build for production

After generating [both Wasm modules](#build-the-webassembly-modules), check the facade and TypeScript example, then build the production gallery into `apps/gallery/dist`.

```sh
npm run typecheck
npm run build
```
