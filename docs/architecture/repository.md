# Repository boundaries

The following layout is the target through 005. Add files when their first use arrives. The repository starts with documentation.

## 1. One repository

Keep coordinated public APIs, bridge, Rust and TS demos and gallery together so a change can be reviewed end to end. External consumers install the public packages in independent repositories. Planned ports and standalone projects such as Space War, Crazy Racer and EDP Aquarium live in external repositories. Their roadmap entries are DEGU capability and validation milestones. Keep their implementations outside `demos/`, `apps/` and the DEGU workspaces.

## 2. Cargo workspace

Use a virtual root Cargo.toml with explicit resolver (initial candidate 3, validate against toolchain), shared metadata and compatible dependencies. Centralize profiles and commit the workspace lockfile. Gate native and browser host dependencies by target. Prefer winit for the native host, web-sys and requestAnimationFrame in the browser, glam internally and wgpu with WGSL. Verify compatible egui, egui-wgpu and native input adapter versions when needed.

## 3. Cargo products

| Directory | Product | Purpose |
|---|---|---|
| crates/degu-gfx | degu-gfx library | Only initial crates.io candidate. lib.rs exports the public API. Start with view, private rendering and target-specific platform code. Add mesh validation in the geometry steps. |
| crates/degu-web | private cdylib | wasm32-unknown-unknown entry for wasm-bindgen. Mark publish = false. |
| demos/rust | private degu-demos rlib, cdylib and native binary | The native runner and gallery Wasm entry reuse the same scene modules from the library. |

## 4. npm workspace

Keep the root, demos/typescript and apps/gallery private. packages/core owns the handwritten ESM package @degu-gfx/core. Use a TS demo workspace and a small Vite gallery. Build the web demo and bridge separately. See [web integration](web.md).

## 5. Dependency boundaries

The core owns validation and rendering. The bridge owns conversion. The public facade owns JS ergonomics. Each example is self-contained in the graphics concept it teaches and calls DEGU's public APIs directly. Keep geometry, materials, scene setup, parameters, animation, action interpretation and example-specific controls with the lesson where applicable. Keep the API calls that teach the concept visible in the scene code.

Shared hosts may initialize windows, canvases and WebAssembly, handle platform integration and event loops, receive and dispatch events, select and mount examples, and manage their lifecycle. A change in gallery layout must leave the library installable on its own.

## 6. Example layout and semantic keys

Place Rust examples in `demos/rust/src/scenes/` and TypeScript examples in `demos/typescript/src/scenes/`. Start simple examples in one file per language. Use semantically equivalent `snake_case` Rust module names and `kebab-case` TypeScript file names. Use stable roadmap and catalog keys when defined. Keep numeric step IDs in the roadmap and catalog. For example, `indexed-quad` maps to `scenes/indexed_quad/mod.rs` and `scenes/indexed-quad.ts`.

Give an example its own directory when it has distinct, cohesive responsibilities or when splitting the file helps readers follow the graphics concept. Prefer `scenes/example_name/mod.rs` and `scenes/example_name/<supporting_module>.rs` in Rust, and `scenes/example-name/index.ts` and `scenes/example-name/<supporting-module>.ts` in TypeScript. Let clarity guide the split, independent of line count. Internal files can differ across languages while the behavior and lesson stay equivalent.

The [runtime catalog](../../demos/shared/catalog.json) stores the key, step, title, tags, available clients and a short description for each gallery lesson. Catalog checks compare lesson metadata with the [plan](../planning/README.md). Keep executable mounts in explicit registries. Derive selection from the key and navigation order from the catalog. The gallery uses an explicit TypeScript registry, and the Rust hosts are covered by the [migration plan](../planning/demo-hosts-and-gallery.md).

## 7. Asset ownership

Include built-in shader sources under crates/degu-gfx/src/shaders and verify inclusion in the crate. Store shared teaching WGSL in `demos/shared/shaders` and shared textures, models and other educational data under `demos/shared/`. Resolve native assets without depending on the launch directory and web assets relative to the deployed base. Keep port-specific resources outside. Record provenance and redistribution rights. Ignore generated target, dist and Wasm output directories selectively.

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

Native lessons declare their entry and implement input and frame policy in
their scene modules. Register the entry in the
[native registry](../../demos/rust/src/native/registry.rs).
`cargo run --locked -p degu-demos -- <key>` resolves the entry there.
Surface clear is the current fallback for an omitted or unknown key.
The [native host](../../demos/rust/src/native.rs) applies window changes
requested by the lesson and owns timing, resize and presentation.
