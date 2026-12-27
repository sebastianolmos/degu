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

## Atlas playback assets

These original DEGU pixel sprites are distributed under the
[repository MIT license](../../../LICENSE). The PNGs use sRGB RGBA8 with
straight alpha, a transparent background and hard pixel edges.

- `atlas-playback-degu.png` is a 96 × 64 atlas of a common degu
  (*Octodon degus*) facing right and lowering its head to sniff. The coat,
  pale eye markings and dark tail brush were drawn using the supplied degu
  references for anatomy. The sprite contains no pixels from those images.
- `atlas-playback-sprout.png` is a 96 × 64 atlas of a stylized sprout swaying
  on a fixed patch of soil. Its muted greens and warm soil share the degu's
  earthy palette.
- Both sheets place six 32 × 32 cells in three columns and two rows, in
  left-to-right, top-to-bottom order. `atlas-playback-degu-01.png` through
  `atlas-playback-degu-06.png` are exact RGBA crops from the degu sheet in
  the same order.

## Scrolling layers assets

These four PNGs are original DEGU pixel art for lesson 022, distributed under
the [repository MIT license](../../../LICENSE). No third-party artwork was used.
They use sRGB RGBA8 with straight alpha and hard pixel edges, and repeat
horizontally with matching left and right edge columns and silhouette alpha.

- `scrolling-layers-far.png` is a 240 × 270 opaque sky with clouds and warm
  ground. Its alpha is 255 everywhere and it covers the full logical frame.
- `scrolling-layers-middle.png` is a 240 × 270 layer with transparent sky
  above the hills. The ridges alternate between rows 120 and 190 from the top
  and remain opaque down to the bottom edge.
- `scrolling-layers-near.png` is a 240 × 270 foreground with transparent space
  above and between the vegetation clumps. The canopies span rows 180 to 236
  from the top and leave clearings at the bottom edge.
- `scrolling-layers-indicator.png` is a 1 × 1 opaque white texel. The scene
  reuses it with different tints and sizes for the fixed backdrop and the three
  layer indicators.

The two animated degus reuse the [Atlas playback assets](#atlas-playback-assets)
`atlas-playback-degu.png` sheet and its six cells.