# Repository boundaries

The following layout is the target through 005. Add files when their first use arrives. The repository starts with documentation.

## 1. One repository

Keep coordinated public APIs, bridge, Rust and TS demos and gallery together so a change can be reviewed end to end. External consumers install the public packages in independent repositories.

## 2. Cargo workspace

Use a virtual root Cargo.toml with explicit resolver (initial candidate 3, validate against toolchain), shared metadata and compatible dependencies. Centralize profiles and commit the workspace lockfile. Gate native and browser host dependencies by target. Prefer winit for the native host, web-sys and requestAnimationFrame in the browser, glam internally and wgpu with WGSL. Verify compatible egui, egui-wgpu and native input adapter versions when needed.

## 3. Cargo products

| Directory | Product | Purpose |
|---|---|---|
| crates/degu-gfx | degu-gfx library | Only initial crates.io candidate. lib.rs exports the public API. Start with view, private rendering and target-specific platform code. Add mesh validation in the geometry steps. |
| crates/degu-web | private cdylib | wasm32-unknown-unknown entry for wasm-bindgen. Mark publish = false. |
| demos/rust | private degu-demos rlib, cdylib and native binary | The native main and gallery Wasm entry reuse the library's scene registry. Avoid compiling scene modules twice in the binary. |

## 4. npm workspace

Keep the root, demos/typescript and apps/gallery private. packages/core owns the handwritten ESM package @degu-gfx/core. Use a TS demo workspace and a small Vite gallery. Build the web demo and bridge separately. See [web integration](web.md).

## 5. Dependency boundaries

The core owns validation and rendering. The bridge owns conversion. The public facade owns JS ergonomics. A demo owns teaching logic. The gallery selects and mounts. A change in gallery layout must leave the library installable on its own.

## 6. Semantic keys

Use indexed-quad as the stable key for 003. Map it to demos/rust/src/scenes/indexed_quad.rs and demos/typescript/src/indexed-quad.ts. Keep demos/shared/catalog.json for key, step, title, tags and shared criteria, verified against the [plan](../planning/README.md). Use explicit Rust function and TS module registries. Derive selection from key, independent of ordering.

## 7. Asset ownership

Include built-in shader sources under crates/degu-gfx/src/shaders and verify inclusion in the crate. Store teaching WGSL in demos/shared/shaders and educational assets under demos/shared. Resolve native assets without depending on the launch directory and web assets relative to the deployed base. Keep port-specific resources outside. Record provenance and redistribution rights. Ignore generated target, dist and Wasm output directories selectively.

## 8. Allowed dependencies

Arrows indicate build or import dependencies. Keep paths into private implementation modules out of consumers.

```mermaid
flowchart TD
    Gallery --> RustDemo[degu-demos Wasm] & TS[TS demos]
    Native[Native runner] --> Scenes[Rust scenes]
    RustDemo --> Scenes
    TS --> Facade["@degu-gfx/core"]
    Facade --> Bridge[degu-web]
    Bridge & Scenes --> Core[degu-gfx public API]
```

Check the dependency tree and isolated package contents at 005. Add automated boundary checks if violations recur.

## 9. Launching

From the repository root, aim to launch native examples through one Cargo runner and web examples through one npm-managed gallery. Select examples by key and web client in the gallery. Unknown keys should enumerate valid choices. Use a simple page reload to switch web modes initially.

Select host code using target configuration. Use additive Cargo features for optional capabilities and allow a consumer to disable the runner. Build each package for its own target so workspace feature unification cannot hide missing declarations. Build the demo library alone for Wasm.
