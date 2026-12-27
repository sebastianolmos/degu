# Shared shaders

`fragment-lab-v1.wgsl` is original DEGU teaching code written for lesson 020
and distributed under the [repository MIT license](../../../LICENSE). No
third-party shader or attribution is required.

It is the single editable starter source for the fragment lab. The fixed
vertex stage lives in the library at
[`fragment-material-v1-vertex.wgsl`](../../../crates/degu-gfx/src/shaders/fragment-material-v1-vertex.wgsl).
The editable fragment receives interpolated UV at `@location(0)`, reads the
16-byte uniform `parameters` at `@group(1) @binding(0)` and returns linear
`vec4f` at `@location(0)`. Its first uniform component, `parameters.x`, is the
split position in `[0, 1]`: left of the split is amber and right is turquoise.
Rust includes this text with `include_str!`; the TypeScript gallery scene
imports it as text. The panel receives the same starter text from each scene.
