# Repository boundaries

The workspace contains the reusable renderer, its web bridge and facade, and
three ways to run the same set of teaching demos.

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

The core owns validation and rendering. The bridge owns conversion. The public facade owns JS ergonomics. Each lesson calls DEGU's public APIs directly. Keep geometry, materials, scene setup, parameters, animation and action interpretation with the scene. Keep browser instructions, control markup and input binding with the lesson panel.

The [native window host](../../demos/rust/src/native.rs) owns window creation,
event dispatch, resize, frame timing, presentation and shutdown. Native
lessons translate keys into actions and choose their redraw policy. A lesson
can supply an `InputState` for normalized input and drain its changes while
preparing a frame. Winit mouse buttons carry no position, so the host uses
the last cursor position and waits for a fresh one after invalidating it.

The [browser canvas host](../../demos/rust/web/canvas-host.mjs) owns mount, resize,
frame scheduling and disposal. The panel translates browser input into
lesson calls, updates lesson-specific feedback and requests frames.

## 6. Example layout and semantic keys

Use a stable `kebab-case` key in the catalog and at launch. For
`planar-primitives`, the Rust `snake_case` directory
[`scenes/planar_primitives/`](../../demos/rust/src/scenes/planar_primitives/)
contains `mod.rs` for the shared scene and native entry and `browser.rs` for
the Wasm bindings. A small Rust lesson can use `scenes/<snake_case>.rs` when
its scene and adapters are readable together. The independent TypeScript
scene is [`planar-primitives.ts`](../../demos/typescript/src/scenes/planar-primitives.ts).
Both web clients use the [same lesson panel](../../demos/rust/web/lessons/planar-primitives.mjs).

Share lesson-only Rust code through private modules under
`demos/rust/src/`. [The quad helper](../../demos/rust/src/quad_geometry.rs)
loads shared data and constructs the mesh for Pivot and Indexed quad.

The [catalog](../../demos/shared/catalog.json) owns lesson metadata and
gallery navigation order. Executable mounts live in explicit client
registries. Follow the [authoring checklist](../../demos/README.md#add-a-lesson)
to register the scene, panel and tests.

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

From the repository root, `cargo run --locked -p degu-demos -- <key>`
selects a lesson from the [native registry](../../demos/rust/src/native/registry.rs).
An omitted or unknown key falls back to Surface clear.

The gallery starts with a lesson index. Direct gallery URLs accept
`?mode=rust&scene=<key>` or `?mode=typescript&scene=<key>`. The standalone
Rust/Wasm page accepts `?scene=<key>`. Build the Rust demo library and the
private bridge for Wasm before starting the gallery. See the
[setup guide](../development/setup.md) for commands and URLs.
