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

## Fragment lab examples

The six files in [`fragment-lab-examples/`](fragment-lab-examples/) are also
original DEGU teaching WGSL under the
[repository MIT license](../../../LICENSE). Their order, titles and short
descriptions live in [`fragment-lab-examples.json`](../fragment-lab-examples.json).
Each file uses the same template v1 interface as the starter: one `parameters`
uniform at group 1, binding 0, `fragment_main` taking UV at `@location(0)`, and
linear `vec4f` output. `Split` (`parameters.x`) changes each example in its own
way, from wave phase to palette and tunnel depth. The web panel loads them as
editor drafts without compiling. Native Rust prints their numbered titles and
descriptions and uses keys 1–6 to replace the working file with that shared
shader and apply it. Rust/Wasm and TypeScript scenes provide the same list from
these shared files.
