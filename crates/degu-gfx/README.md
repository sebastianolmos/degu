# degu-gfx

DEGU is a Rust and wgpu rendering library for desktop and WebAssembly.
It provides geometry, views, textures, cameras, and drawing operations for
applications that own their window or canvas and their scene logic.

## Quick start

With stable Rust and a native linker installed, create a consumer project:

```sh
cargo new degu-example
cd degu-example
cargo add "degu-gfx@=0.1.0"
```

Replace `src/main.rs` with this example. It creates an indexed rectangle
centered at the origin, with two triangles sharing a diagonal.

```rust
use degu_gfx::{IndexedMesh, QuadDiagonal, ViewError};

fn main() -> Result<(), ViewError> {
    let colors = [
        [1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, 0.0, 1.0],
        [1.0, 1.0, 1.0],
    ];
    let mesh = IndexedMesh::rectangle(1.2, 0.6, colors, QuadDiagonal::TopLeftToBottomRight)?;
    println!("Triangle indices: {:?}", mesh.indices());
    Ok(())
}
```

Run `cargo run`. It prints `Triangle indices: [0, 1, 2, 0, 2, 3]` without
opening a window or requesting a GPU.

For drawing, connect DEGU to a native window or browser canvas. See the
[public API contract](https://github.com/sebastianolmos/degu/blob/main/docs/api/contract.md),
[paired examples](https://github.com/sebastianolmos/degu/blob/main/docs/api/examples.md)
and
[isolated native and WebAssembly consumer](https://github.com/sebastianolmos/degu/tree/main/demos/isolated-consumers).
The optional `controls` feature enables the egui control panel.

DEGU is available under the [MIT license](https://github.com/sebastianolmos/degu/blob/main/LICENSE).
