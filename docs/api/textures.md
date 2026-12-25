# Texture sampling · 014

## Public behavior

Use a `TexturedMesh` with finite XY positions and UV coordinates and a nonempty
list of u32 triangle indices in range. The origin of image space is the top left
and V grows downward. UV coordinates can extend outside the unit square.
`View::set_textured_mesh(mesh, image)` installs one opaque unlit texture as the
main geometry. The textured draw uses the view's main transform and scene clip,
and draws before shared placements and guides. Triangle display controls apply
to vertex-color draws. Texture alpha is decoded and retained in the CPU pixels.
The unlit preset writes opaque fragments.

`TextureImage::decode(bytes)` takes PNG or JPEG by signature and produces
top-to-bottom RGBA8 rows. JPEG alpha is 255. Orientation and color profile
metadata do not transform these samples. The decoder accepts up to 32 MiB of
encoded bytes, up to 8,192 pixels per axis and up to 64 MiB of RGBA8 output.
The view also checks the device's texture dimension limit. Paths, URLs,
acquisition, and scheduling CPU decode belong to the host.

`set_texture_sampling` / `setTextureSampling` apply Clamp or Repeat on both
axes and Nearest or Linear for both magnification and minification of the base
level. Defaults are Clamp and Nearest. `set_texture_uv_scale` /
`setTextureUvScale` multiply the two UV components by finite float32 values
and default to `[1, 1]`. `set_texture_color_space` /
`setTextureColorSpace` select sRGB color (default) or linear data. The sRGB
texture view converts RGB on sampling. The linear view samples the normalized
bytes directly. Both feed the existing sRGB presentation path. Settings
persist across replacements and can change during loading without redecoding
or reuploading the accepted image.

In Rust, `begin_texture_load(mesh)` returns a view-scoped ticket for the host's
task. On completion, pass the ticket and the decode result to
`finish_texture_load`. TypeScript `loadTexture(mesh, source)` accepts a
`Uint8Array` or a function that acquires those bytes asynchronously. It
snapshots the mesh before waiting. Both paths keep the last accepted geometry
while loading and return true when the replacement is accepted. A newer load
or a successful main geometry replacement supersedes the pending load.
Superseded and foreign Rust tickets return false. In TypeScript, a source that
settles after disposal resolves to false. New work on a disposed view rejects
with `VIEW_DISPOSED`. Hosts can cancel acquisition or drop a Rust ticket whose
result they no longer need.

A current failure leaves the accepted geometry in place. TypeScript reports
`INVALID_INDEXED_MESH` for invalid XY/UV or indices, `INVALID_TEXTURE` for
decode, limits or invalid texture options, `INVALID_TEXTURE_UV_SCALE` for
invalid scale, and `TEXTURE_LOAD_FAILED` if the supplied acquisition function
fails. The texture-specific codes are exported as `TextureErrorCode` and use
the same `DeguError` class. See the
[paired texture sampling examples](#rust-and-typescript-examples).

## Rust and TypeScript examples

Pass explicit XY/UV vertices and a PNG or JPEG supplied by the host.
The same vertex data maps the full image at scale 1 and repeats it twice along
each axis at scale 2 with Repeat. See the
[texture sampling contract](#public-behavior) and the
[runnable lesson](../../demos/checklists/texture-sampling.md) in Rust and TypeScript.

```rust
use degu_gfx::{
    TextureAddress, TextureFilter, TextureImage, TextureSampling, TexturedMesh, TexturedVertex,
    View, ViewError,
};

fn draw_texture(view: &mut View, bytes: &[u8]) -> Result<(), ViewError> {
    let vertices = [
        TexturedVertex { position: [-0.75, 0.75], uv: [0.0, 0.0] },
        TexturedVertex { position: [-0.75, -0.75], uv: [0.0, 1.0] },
        TexturedVertex { position: [0.75, -0.75], uv: [1.0, 1.0] },
        TexturedVertex { position: [0.75, 0.75], uv: [1.0, 0.0] },
    ];
    let mesh = TexturedMesh::from_parts(vertices, [0, 1, 2, 0, 2, 3])?;
    let load = view.begin_texture_load(mesh);
    // The host can decode on its loading task and finish on the view's owner.
    if view.finish_texture_load(load, TextureImage::decode(bytes))? {
        view.set_texture_sampling(TextureSampling {
            address: TextureAddress::Repeat,
            filter: TextureFilter::Nearest,
        });
        view.set_texture_uv_scale([2.0, 2.0])?;
        view.draw(|| {})?;
    }
    Ok(())
}
```

```ts
import type { TexturedCanvasView, TexturedMesh } from "@degu-gfx/core";

export async function drawTexture(view: TexturedCanvasView, url: URL): Promise<void> {
  const mesh: TexturedMesh = {
    vertices: [
      { position: [-0.75, 0.75], uv: [0, 0] },
      { position: [-0.75, -0.75], uv: [0, 1] },
      { position: [0.75, -0.75], uv: [1, 1] },
      { position: [0.75, 0.75], uv: [1, 0] },
    ],
    indices: [0, 1, 2, 0, 2, 3],
  };
  if (await view.loadTexture(mesh, async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Image request failed (${response.status}).`);
    return new Uint8Array(await response.arrayBuffer());
  })) {
    view.setTextureSampling({ address: "repeat", filter: "nearest" });
    view.setTextureUvScale([2, 2]);
    view.draw();
  }
}
```

[Rust scene](../../demos/rust/src/scenes/texture_sampling/mod.rs) ·
[TypeScript scene](../../demos/typescript/src/scenes/texture-sampling.ts) ·
[Shared charts](../../demos/shared/textures/README.md)
