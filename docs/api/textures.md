# Textures and sprites

## Texture sampling · 014

The main textured mesh is opaque. For overlapping images with transparency,
see [Sprites and alpha](#sprites-and-alpha--015).

### Public behavior

Use a `TexturedMesh` with finite XY positions and UV coordinates and a nonempty
list of u32 triangle indices in range. The origin of image space is the top left
and V grows downward. UV coordinates can extend outside the unit square.
`View::set_textured_mesh(mesh, image)` installs one opaque unlit texture as the
main geometry. The textured draw uses the view's main transform and scene clip,
and draws before shared placements, sprites and guides. Triangle display
controls apply to vertex-color draws. Texture alpha is retained in the CPU pixels.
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

### Rust and TypeScript examples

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

## Texture pairs · 018

### Public behavior

Use `set_texture_pair_mesh(mesh, [image_a, image_b])` in Rust or
`setTexturePairMesh(mesh, a, b)` on the view returned by `createView` to install
an opaque XY/UV mesh with two independent texture-sampler pairs as the main
geometry. Rust takes two decoded `TextureImage` values. TypeScript takes two
encoded PNG/JPEG `Uint8Array` values synchronously; the host still owns
asynchronous acquisition. The mesh, image limits, sRGB decoding, main
transform, scene clip, draw order and presentation match
[texture sampling](#texture-sampling--014). Both slots read sRGB color and
always sample both pairs at the same interpolated UV before choosing the
result.

`set_texture_pair_sampling(slot, sampling)` / `setTexturePairSampling(slot, sampling)`
select Clamp or Repeat and Nearest or Linear for `TextureSlot::A` / `"a"` or
`TextureSlot::B` / `"b"`. Both slots default to Clamp and Nearest. Settings
persist across geometry replacements. The opaque shader writes alpha 1.

`set_texture_pair_parameters(parameters)` / `setTexturePairParameters(parameters)`
select one of two modes:

- **Split** — `TexturePairParameters::Split { x }` or `{ mode: "split", x }`.
  `x` is an integer drawable pixel column (`u32`). Fragments whose pixel center
  is left of that column sample A; the rest sample B. Thus `x = 32` shows A in
  columns 0–31 and B from column 32 on, and moving the value by one column
  changes exactly that boundary column.
- **Blend** — `TexturePairParameters::Blend { weight }` or
  `{ mode: "blend", weight }`. A finite weight in `[0, 1]` mixes both samples
  in linear RGB: 0 shows A, 1 shows B and 0.5 averages them. The result is
  encoded through the sRGB presentation path. Changing the filter of the slot
  with weight 0 or 1 leaves the visible pixels unchanged.

The initial parameters are Blend at weight 0 (A). The view uploads both images
once with the pair mesh and builds the built-in pipeline lazily. Parameter
changes write only a 16-byte aligned uniform. Changing a slot sampler rebuilds
that material binding without uploading images or creating the pipeline again.
Triangle display settings still apply only to vertex-color draws.

Validation happens before publishing state or replacing geometry. A malformed
mesh or an invalid image in either slot leaves the accepted geometry, settings
and any pending [014 texture load](#texture-sampling--014) intact. A successful
pair installation cancels a pending 014 load. A later valid color geometry or
single-texture installation replaces the pair. Invalid blend weights and, in
TypeScript, non-integer or out-of-range split columns or malformed parameter
objects preserve the accepted mode and value. The new code is exported in
`TextureErrorCode` as `INVALID_TEXTURE_PAIR_PARAMETERS`; texture and mesh errors
keep their existing codes.

| Condition | Rust `ViewError` | TypeScript code |
|---|---|---|
| Malformed mesh, indices or UVs | Existing mesh variants | `INVALID_INDEXED_MESH` |
| Invalid image or exceeded image limit in either slot | `InvalidTexture` | `INVALID_TEXTURE` |
| Invalid slot or sampling option | Excluded by Rust types | `INVALID_TEXTURE` |
| Nonfinite blend weight or weight outside `[0, 1]` | `InvalidTexturePairParameters` | `INVALID_TEXTURE_PAIR_PARAMETERS` |
| Split column is not a nonnegative integer `u32` | Excluded by `u32` | `INVALID_TEXTURE_PAIR_PARAMETERS` |
| Access after disposal | Excluded by ownership | `VIEW_DISPOSED` |

### Texture pair examples

The host supplies a mounted, resized view, an XY/UV mesh and two images. The
examples install the pair, choose independent filters, split at drawable column
320 and then blend halfway. Rejected calls in the TypeScript example throw
`DeguError`.

```rust
use degu_gfx::{
    TextureAddress, TextureFilter, TextureImage, TexturePairParameters, TextureSampling,
    TextureSlot, TexturedMesh, View, ViewError,
};

fn draw_pair(
    view: &mut View,
    mesh: TexturedMesh,
    a: &[u8],
    b: &[u8],
) -> Result<(), ViewError> {
    let images = [TextureImage::decode(a)?, TextureImage::decode(b)?];
    view.set_texture_pair_mesh(mesh, images)?;
    let sampling = |filter| TextureSampling {
        address: TextureAddress::Clamp,
        filter,
    };
    view.set_texture_pair_sampling(TextureSlot::A, sampling(TextureFilter::Nearest));
    view.set_texture_pair_sampling(TextureSlot::B, sampling(TextureFilter::Linear));
    view.set_texture_pair_parameters(TexturePairParameters::Split { x: 320 })?;
    view.draw(|| {})?;
    view.set_texture_pair_parameters(TexturePairParameters::Blend { weight: 0.5 })?;
    view.draw(|| {})
}
```

```ts
import type { TexturedCanvasView, TexturedMesh } from "@degu-gfx/core";

export function drawPair(
  view: TexturedCanvasView,
  mesh: TexturedMesh,
  a: Uint8Array,
  b: Uint8Array,
): void {
  view.setTexturePairMesh(mesh, a, b);
  view.setTexturePairSampling("a", { address: "clamp", filter: "nearest" });
  view.setTexturePairSampling("b", { address: "clamp", filter: "linear" });
  view.setTexturePairParameters({ mode: "split", x: 320 });
  view.draw();
  view.setTexturePairParameters({ mode: "blend", weight: 0.5 });
  view.draw();
}
```

[Rust scene](../../demos/rust/src/scenes/two_samplers/mod.rs) ·
[TypeScript scene](../../demos/typescript/src/scenes/two-samplers.ts) ·
[Lesson checklist](../../demos/checklists/two-samplers.md) ·
[Source assets and credits](../../demos/shared/textures/README.md)

## UV distortion · 019

### Public behavior

Use `set_uv_distortion_mesh(mesh, [color, noise])` in Rust or
`setUvDistortionMesh(mesh, color, noise)` on the view returned by `createView` to
install an opaque XY/UV mesh with a color texture and a noise map as the main
geometry. The mesh, image limits, main transform, scene clip, draw order and
presentation match [texture sampling](#texture-sampling--014). The first image
is read through an sRGB view. The second is read through a linear `Rgba8Unorm`
view, so its bytes are data rather than color. Both texture-sampler pairs always
use Repeat and Linear sampling; the shader wraps lookup coordinates across the
texture edges with continuous filtering. The fragment writes alpha 1.

The vertex shader transforms XY and passes interpolated UVs. With one cycle per
side, the fragment shader computes `wave_x = sin((V + phase_x) * TAU)` and
`wave_y = sin((U + phase_y) * TAU)`. Noise uses R from the sample at
`uv + (phase_x, 0)` and G from the sample at `uv + (0, phase_y)`. When noise is
enabled, each wave is averaged with its channel remapped from `[0, 1]` to
`[-1, 1]`: `(wave_x + (2R - 1)) / 2` and `(wave_y + (2G - 1)) / 2`. The final
color lookup is `uv + (wave_x * strength_x, wave_y * strength_y)` in the color
texture.

`set_uv_distortion_parameters(parameters)` /
`setUvDistortionParameters(parameters)` set:

- `strength` — `[x, y]` in `[0, 1]` UV units. The default is `[0, 0]`. Zero
  removes the displacement of that axis, showing the undistorted color lookup.
- `phase` — `[x, y]` in `[0, 1)` cycles. The default is `[0, 0]`. Changing a
  phase changes the future wave and noise lookup without discarding the other
  axis.
- `noise_enabled` / `noiseEnabled` — boolean, `false` by default. Toggling it
  compares regular waves and noise-perturbed waves at the same phases.

The library uploads both images once with the mesh and builds the preset
pipeline lazily. Parameter changes write only a 24-byte uniform. Changing
parameters does not reupload images, rebuild the pipeline or recreate the
binding. Settings persist across geometry replacements; each material keeps its
own parameters. Triangle display settings still apply only to vertex-color
draws.

Validation happens before publishing state or replacing geometry. Rust checks
finite strengths in `[0, 1]` and finite phases in `[0, 1)` on the `f32` values.
TypeScript also validates the float32-rounded values, so a phase that rounds to
1 is rejected. A malformed mesh, an invalid image in either slot or rejected
parameters leave the accepted geometry, settings and any pending
[014 texture load](#texture-sampling--014) intact. A successful distortion
installation cancels a pending 014 load. A later valid color geometry,
single-texture or pair installation replaces the distortion material. The new
code is exported in `TextureErrorCode` as `INVALID_UV_DISTORTION_PARAMETERS`;
texture and mesh errors keep their existing codes.

| Condition | Rust `ViewError` | TypeScript code |
|---|---|---|
| Malformed mesh, indices or UVs | Existing mesh variants | `INVALID_INDEXED_MESH` |
| Invalid image or exceeded image limit in color or noise | `InvalidTexture` | `INVALID_TEXTURE` |
| Nonfinite strength or outside `[0, 1]` | `InvalidUvDistortionParameters` | `INVALID_UV_DISTORTION_PARAMETERS` |
| Nonfinite phase, negative or outside `[0, 1)` after float32 rounding | `InvalidUvDistortionParameters` | `INVALID_UV_DISTORTION_PARAMETERS` |
| Malformed parameters or non-boolean noise toggle in JS | Excluded by Rust types | `INVALID_UV_DISTORTION_PARAMETERS` |
| Access after disposal | Excluded by ownership | `VIEW_DISPOSED` |

### UV distortion examples

The host supplies a mounted, resized view, an XY/UV mesh, an sRGB color image
and a linear noise map. The examples install the material, set both axis
strengths and phases, and toggle noise. Rejected calls in the TypeScript example
throw `DeguError`.

```rust
use degu_gfx::{
    TextureImage, TexturedMesh, UvDistortionParameters, View, ViewError,
};

fn draw_distortion(
    view: &mut View,
    mesh: TexturedMesh,
    color: &[u8],
    noise: &[u8],
) -> Result<(), ViewError> {
    let images = [TextureImage::decode(color)?, TextureImage::decode(noise)?];
    view.set_uv_distortion_mesh(mesh, images)?;
    view.set_uv_distortion_parameters(UvDistortionParameters {
        strength: [0.04, 0.03],
        phase: [0.25, 0.5],
        noise_enabled: true,
    })?;
    view.draw(|| {})?;
    view.set_uv_distortion_parameters(UvDistortionParameters {
        strength: [0.04, 0.03],
        phase: [0.25, 0.5],
        noise_enabled: false,
    })?;
    view.draw(|| {})
}
```

```ts
import type { TexturedCanvasView, TexturedMesh } from "@degu-gfx/core";

export function drawDistortion(
  view: TexturedCanvasView,
  mesh: TexturedMesh,
  color: Uint8Array,
  noise: Uint8Array,
): void {
  view.setUvDistortionMesh(mesh, color, noise);
  view.setUvDistortionParameters({
    strength: [0.04, 0.03],
    phase: [0.25, 0.5],
    noiseEnabled: true,
  });
  view.draw();
  view.setUvDistortionParameters({
    strength: [0.04, 0.03],
    phase: [0.25, 0.5],
    noiseEnabled: false,
  });
  view.draw();
}
```

[Shared distortion shader](../../crates/degu-gfx/src/shaders/uv-distortion.wgsl) ·
[Rust scene](../../demos/rust/src/scenes/water_on_a_quad/mod.rs) ·
[TypeScript scene](../../demos/typescript/src/scenes/water-on-a-quad.ts) ·
[Lesson checklist](../../demos/checklists/water-on-a-quad.md) ·
[Source assets and credits](../../demos/shared/textures/README.md)

## Sprites and alpha · 015

### Register and draw

Use `View::register_sprite_image(TextureImage)` in Rust or
`registerSpriteImage(bytes)` on the `SpriteCanvasView` returned by `createView`.
Both return an opaque `SpriteImageId` scoped to that view. The host supplies
straight-alpha sRGB images. The [decoder limits](#public-behavior) apply.
TypeScript takes a `Uint8Array` of encoded PNG or JPEG bytes synchronously.
After registration the caller can reuse the bytes. The first draw that
uses the registered image uploads it once. Registering the same bytes twice
creates independent resources.

`set_sprites(&[Sprite2d])` / `setSprites(draws)` copies the whole list.
Draws run in array order, back to front, even when their alpha modes differ.
There is no depth test or depth write. A view can draw sprites on the clear
color alone. The full world order is grid, main geometry, shared RGB
placements, sprites, then inspection axes. The [scene clip](contract.md#8-cameras)
applies to all of them. Guides and controls can cover the entire drawable.
Sprite operations leave the main geometry, any pending texture load, its
sampler and triangle display settings unchanged.

| Rust | TypeScript | Meaning |
|---|---|---|
| `image` | `image` | A registered image. Many draws can use the same ID and share the view's one sprite quad. |
| `transform` | `transform` | Finite `Transform2d` from the centered square [−0.5, 0.5] on both axes to clip space. |
| `tint` | `tint` | Linear RGB multiplier in [0, 1]. White preserves the color. |
| `flip_x` | `flipX` | Replace U by 1 − U within the sampled region. The center stays fixed. V grows down from the top. |
| `alpha` | `alpha` | `SpriteAlpha::Blend` / `"blend"` or `SpriteAlpha::Cutout` / `"cutout"`. |
| `filter` | `filter` | `TextureFilter::Nearest` / `"nearest"` or `TextureFilter::Linear` / `"linear"`. Both axes clamp to the image edges. |

An empty list clears only sprites. Remove every use of an image before
`release_sprite_image` / `releaseSpriteImage`. A released ID stays invalid.
Closing the view releases its remaining images and draws.

### Sprite regions · 021

Full-image sprites keep their existing `Sprite2d` fields and `set_sprites` /
`setSprites` behavior. In Rust, `SpriteDraw2d { sprite, region: Option<PixelRect> }`
and `View::set_sprite_draws` mix full images and pixel regions in one ordered
list. In TypeScript, add an optional `region?: PixelRect` to a `Sprite2d` entry.
`PixelRect` reuses the drawable-pixel rectangle shape: `origin: [x, y]` measured
from the top left and positive `size: [width, height]`, with right and bottom
edges exclusive. The region must fit within the registered image. Its dimensions
remain available for validation before and after upload. A region and the full
image follow the same ID sharing, lifetime, release and replacement rules.

Local UV maps to the region edges. `flip_x` / `flipX` mirrors U inside that
region without moving the quad. Sampling clamps to the centers of the first and
last texel on each axis, so `Linear` cannot pick color from touching cells of a
contiguous sheet and a one-texel region samples a uniform color. Changing only
regions rewrites per-draw parameters and reuses the uploaded texture, sampler,
quad and pipelines. See the [paired region examples](#sprite-region-examples).

### Sprite groups · 024

Full-image sprites and 021 regions also run in ordered groups that share one
grayscale factor. Rust adds `SpriteGroup2d<'a> { draws: &'a [SpriteDraw2d],
grayscale: f32 }` and `View::set_sprite_groups`; TypeScript adds
`SpriteGroup2d { draws: readonly Sprite2d[]; grayscale: number }` and
`setSpriteGroups(groups)` on the `SpriteCanvasView`. Each group copies its draws
in array order, groups draw in array order, empty groups draw nothing and an
empty list clears only sprites. `set_sprites`, `set_sprite_draws` and
`setSprites` keep their existing behavior and use grayscale `0`.

`grayscale` must be finite and in `[0, 1]` as float32. TypeScript converts with
`Math.fround` before checking. In the
[sprite shader](../../crates/degu-gfx/src/shaders/sprite.wgsl), let `rgb` be the
linear color after tint. Its average is `(r + g + b) / 3`, and the output mixes
from `rgb` at `t = 0` to that average at `t = 1` using the group's `t`:

- **Blend** applies the tint to the premultiplied linear sample `P`, mixes
  `P × tint` with its channel average and leaves alpha unchanged. It never
  divides by alpha, so partial coverage stays premultiplied.
- **Cutout** keeps the `a < 0.5` discard, computes `(P / a) × tint`, mixes that
  straight color with its channel average and writes alpha `1`.

Each active group binds its own aligned uniform range; draws in the group read
the same `t`. Changing only `t` with the same draws and groups writes only that
group's range and reuses the uploaded images, samplers, quad, shaders,
pipelines and per-draw buffers. The scene owns animation and timing; the library
owns grouping, validation and the shader. There is no intermediate texture or
shader recompilation.

Validation covers all groups before replacing the list. A nonfinite factor or a
value outside `[0, 1]` reports `InvalidSpriteGroup { index }` /
`INVALID_SPRITE_GROUP` for the group index. Existing draw errors keep their
meaning and use the draw's index in the flattened list (all groups
concatenated). A rejection preserves the previous groups, draws, image uses and
uniform values. See the [paired group examples](#sprite-group-examples).

### Linear color and alpha

The sprite upload decodes sRGB to linear RGB, multiplies it by the linear
alpha and encodes that RGB for sRGB texture storage. Sampling then filters
the premultiplied values in linear light. A fully transparent green texel
contributes no green to a neighboring red edge. Supplying already
premultiplied input would darken partial coverage a second time.

For a filtered sample with premultiplied RGB `P` and alpha `a`, the
[sprite shader](../../crates/degu-gfx/src/shaders/sprite.wgsl) applies
the per-draw tint in linear space.

- **Blend** writes `P × tint` and `a`. Both RGB and alpha use additive
  blending with source factor `One` and destination factor `OneMinusSrcAlpha`.
  Half-opacity red followed by half-opacity blue over opaque black yields
  approximately `(137, 0, 188, 255)` in 8-bit sRGB. Reversing the order
  swaps the red and blue values.
- **Cutout** discards `a < 0.5`. At or above the threshold it writes
  `(P / a) × tint` with alpha 1 and blending disabled. This preserves
  the brightness of accepted texels.

### Errors and lifetime

Validation runs before replacing the list. An error in any draw preserves
the previous list and its image references. A failed release keeps the
image registered. TypeScript throws `DeguError` synchronously. The four
sprite-specific codes are exported as `SpriteErrorCode`.

| Condition | Rust `ViewError` | TypeScript code |
|---|---|---|
| Nonfinite tint or channel outside [0, 1] | `InvalidSprite { index }` | `INVALID_SPRITE` |
| Invalid list, tint shape, flip flag, filter or mode in JS | Excluded by the Rust types | `INVALID_SPRITE` |
| Empty region, overflowing edges or bounds outside the registered image | `InvalidSpriteRegion { index }` | `INVALID_SPRITE_REGION` |
| Nonfinite grayscale or value outside [0, 1] | `InvalidSpriteGroup { index }` | `INVALID_SPRITE_GROUP` |
| Region pixel values not representable as u32 integers in JS | Excluded by the Rust types | `INVALID_SPRITE_REGION` |
| Missing, foreign or released image | `InvalidSpriteImageId` | `INVALID_SPRITE_IMAGE_ID` |
| Registered image still in the list | `SpriteImageInUse` | `SPRITE_IMAGE_IN_USE` |
| Invalid transform | `InvalidTransform2d` | `INVALID_TRANSFORM_2D` |
| Invalid image or exceeded image limit | `InvalidTexture` | `INVALID_TEXTURE` |
| No further IDs available | `SceneIdExhausted` | `SCENE_ID_EXHAUSTED` |
| Access after disposal | Excluded by ownership | `VIEW_DISPOSED` |

### Sprite examples

The host supplies a mounted, resized view and encoded bytes. These examples
draw the reflected right sprite last. To change which one is in front, pass
`[right, left]` instead. To make the right sprite a cutout, change its
`alpha` to `SpriteAlpha::Cutout` or `"cutout"`. Keep the image registered
while the list is in use.

```rust
use degu_gfx::{
    Sprite2d, SpriteAlpha, SpriteImageId, TextureFilter, TextureImage, Transform2d, View, ViewError,
};

fn draw_pair(view: &mut View, bytes: &[u8]) -> Result<SpriteImageId, ViewError> {
    let image = view.register_sprite_image(TextureImage::decode(bytes)?)?;
    let left = Sprite2d {
        image, transform: Transform2d::from_translation([-0.2, 0.0]),
        tint: [0.0, 0.8, 1.0], flip_x: false,
        alpha: SpriteAlpha::Blend, filter: TextureFilter::Linear,
    };
    let right = Sprite2d {
        transform: Transform2d::from_translation([0.2, 0.0]),
        tint: [1.0, 0.5, 0.0], flip_x: true, ..left
    };
    view.set_sprites(&[left, right])?;
    view.draw(|| {})?;
    Ok(image)
}
```

```ts
import type { Sprite2d, SpriteCanvasView, SpriteImageId } from "@degu-gfx/core";

export function drawPair(view: SpriteCanvasView, bytes: Uint8Array): SpriteImageId {
  const image = view.registerSpriteImage(bytes);
  const left: Sprite2d = {
    image, transform: [[1, 0], [0, 1], [-0.2, 0]],
    tint: [0, 0.8, 1], flipX: false, alpha: "blend", filter: "linear",
  };
  const right: Sprite2d = {
    ...left, transform: [[1, 0], [0, 1], [0.2, 0]],
    tint: [1, 0.5, 0], flipX: true,
  };
  view.setSprites([left, right]);
  view.draw();
  return image;
}
```

When finished, call `view.set_sprites(&[])?` then
`view.release_sprite_image(image)?` in Rust, or `view.setSprites([])`
then `view.releaseSpriteImage(image)` in TypeScript.

### Sprite region examples

The sheet is a registered 96 × 64 atlas with 32 × 32 cells. These paired
examples draw the second cell in the top row. The Rust list also includes a
full-image draw of the same sheet, which keeps the 015 path. To change frames,
pass a different half-open `origin`; to animate without reallocating resources,
replace the list with another region. Release the image after clearing its last
use.

```rust
use degu_gfx::{
    PixelRect, Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteImageId, TextureFilter, Transform2d,
    View, ViewError,
};

fn draw_frame(view: &mut View, image: SpriteImageId) -> Result<(), ViewError> {
    let sprite = Sprite2d {
        image,
        transform: Transform2d::IDENTITY,
        tint: [1.0; 3],
        flip_x: false,
        alpha: SpriteAlpha::Blend,
        filter: TextureFilter::Nearest,
    };
    let second_cell = PixelRect { origin: [32, 0], size: [32, 32] };
    view.set_sprite_draws(&[
        SpriteDraw2d { sprite, region: None },
        SpriteDraw2d { sprite, region: Some(second_cell) },
    ])?;
    view.draw(|| {})?;
    Ok(())
}
```

```ts
import type { PixelRect, Sprite2d, SpriteCanvasView, SpriteImageId } from "@degu-gfx/core";

export function drawFrame(view: SpriteCanvasView, image: SpriteImageId): void {
  const sprite: Sprite2d = {
    image, transform: [[1, 0], [0, 1], [0, 0]],
    tint: [1, 1, 1], flipX: false, alpha: "blend", filter: "nearest",
  };
  const secondCell: PixelRect = { origin: [32, 0], size: [32, 32] };
  view.setSprites([sprite, { ...sprite, region: secondCell }]);
  view.draw();
}
```

### Sprite group examples

These paired examples draw a grayscale world and HUD group followed by a
colored banner group that stays at `t = 0`. Change the first group's `grayscale`
to animate the transition and call the same operation again to update. Keep
images registered while any group uses them.

```rust
use degu_gfx::{
    Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteGroup2d, SpriteImageId, TextureFilter,
    Transform2d, View, ViewError,
};

fn draw_groups(view: &mut View, image: SpriteImageId, t: f32) -> Result<(), ViewError> {
    let sprite = Sprite2d {
        image,
        transform: Transform2d::IDENTITY,
        tint: [1.0; 3],
        flip_x: false,
        alpha: SpriteAlpha::Blend,
        filter: TextureFilter::Linear,
    };
    let world = SpriteDraw2d { sprite, region: None };
    let banner = SpriteDraw2d {
        sprite: Sprite2d {
            transform: Transform2d::from_translation([0.0, -0.6]),
            ..sprite
        },
        region: None,
    };
    view.set_sprite_groups(&[
        SpriteGroup2d { draws: &[world], grayscale: t },
        SpriteGroup2d { draws: &[banner], grayscale: 0.0 },
    ])?;
    view.draw(|| {})?;
    Ok(())
}
```

```ts
import type { Sprite2d, SpriteCanvasView, SpriteImageId } from "@degu-gfx/core";

export function drawGroups(view: SpriteCanvasView, image: SpriteImageId, t: number): void {
  const sprite: Sprite2d = {
    image, transform: [[1, 0], [0, 1], [0, 0]],
    tint: [1, 1, 1], flipX: false, alpha: "blend", filter: "linear",
  };
  const banner: Sprite2d = {
    ...sprite, transform: [[1, 0], [0, 1], [0, -0.6]],
  };
  view.setSpriteGroups([
    { draws: [sprite], grayscale: t },
    { draws: [banner], grayscale: 0 },
  ]);
  view.draw();
}
```
