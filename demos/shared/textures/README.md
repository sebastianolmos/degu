# Texture sampling assets

These original test charts were drawn procedurally for DEGU's Texture sampling
lesson using flat pixel colors and geometric shapes. Both files share the same
artwork and are distributed under the [repository MIT license](../../../LICENSE).
No third-party artwork was used.

- `texture-sampling.png` is a 32 × 32 RGBA8 image with fully opaque pixels. Its
  central patch uses RGB (128, 128, 128). Read the corners clockwise from the
  top left as a red square, a green triangle-like wedge, a yellow cross, and a
  blue L. The white arrow points up. The one-pixel checkerboard shows the
  difference between nearest and linear sampling at magnified scales.
- `texture-sampling.jpg` is a 32 × 32 RGB export of the same chart at the
  Windows JPEG encoder's highest quality setting. Allow for compression
  differences when comparing decoded pixel values.

## Sprites and alpha assets

Both PNGs are original DEGU artwork drawn from geometric shapes for lesson 015
and distributed under the [repository MIT license](../../../LICENSE).

- `sprites-and-alpha-ground.png` is a 64 ? 64 sRGB RGBA8 slate mosaic.
  The opaque tile repeats in both axes. Light and dark tiles reveal changes in
  sprite coverage.
- `sprites-and-alpha-fish.png` is a 160 ? 96 sRGB RGBA8, straight-alpha fish
  facing right. The polygon fins have alpha 64 and the elliptical body has
  alpha 160. The contour and eye are opaque. The silhouette was supersampled
  for partial edge coverage. Both sprites use this PNG with separate tints.

## Two samplers assets

Both PNGs are original procedural DEGU artwork for lesson 018, drawn with flat
colors and no antialiasing, and distributed under the
[repository MIT license](../../../LICENSE).

- `two-samplers-a.png` is a 32 ? 32 sRGB RGBA8 opaque warm pattern with a
  one-texel checkerboard in the center and a marker in the top-left corner.
- `two-samplers-b.png` is a 32 ? 32 sRGB RGBA8 opaque cold pattern with
  alternating one-texel vertical stripes in the center and a different marker
  in the top-right corner.

The deliberately low resolution magnifies each texel. Nearest keeps sharp
texel blocks, Linear smooths transitions, and the corner markers show image
orientation in split and blend modes.

## Water on a quad assets

Both PNGs are original procedural DEGU artwork for lesson 019, distributed
under the [repository MIT license](../../../LICENSE). No third-party artwork or
external credit is required.

- `water-on-a-quad-color.png` is a 256 × 256 sRGB RGBA8 opaque blue-green field
  with curved light veins and recognizable features on both axes. It repeats
  continuously across both edges and has enough contrast to show horizontal
  and vertical displacement.
- `water-on-a-quad-noise.png` is a 128 × 128 linear RGBA8 opaque data map. R
  and G are two different smooth periodic noise fields with values on both
  sides of the midpoint; B is zero and A is 255. It is exported as data
  without gamma correction. R modulates the U displacement and G modulates V
  through the material's linear texture view.
