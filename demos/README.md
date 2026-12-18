# Example verification

Use the [launch guide](../docs/development/setup.md) and open the relevant
checklist below. Compare native Rust, Rust/Wasm, and TypeScript. For any
interactive lesson, resize the window or canvas and check that the scene
retains its proportions and selections as intended. Minimize and restore
the native window. In the browser, navigate away and back and check that the
lesson mounts again.

Use the [shared test commands](../docs/development/testing.md#local-automated-checks)
for the full suites. For targeted regressions, pass the named readback to
`cargo test --locked -p degu-gfx <test-name> -- --ignored` or run the linked
Node test file after the web setup.

## Scene keys and checklists

| Step | Scene key | Checklist |
|---|---|---|
| 001 | `surface-clear` | [Surface clear](#surface-clear) |
| 002 | `rgb-triangle` | [RGB triangle](#rgb-triangle) |
| 003 | `indexed-quad` | [Indexed quad](#indexed-quad) |
| 004 | `triangle-edges` | [Triangle edges](#triangle-edges) |
| 005 | Separate project | [Isolated consumers](isolated-consumers/README.md) |
| 006 | `pivot` | [Pivot](#pivot) |
| 007 | `four-clocks` | [Four clocks](#four-clocks) |
| 008 | `planar-primitives` | [Planar primitives](#planar-primitives) |

## Surface clear

1. Press **Space** or click **Toggle color**. The surface starts blue and
   alternates with amber. Check that the color fills the resized surface.
2. Try zero width and zero height separately with **1** and **2** or **Render
   size**. Change the color while paused. Press **0** or choose **Canvas size**
   and check that the new color appears.

## RGB triangle

1. Check for a red top, green bottom-left, and blue bottom-right with smooth
   interpolation. Use **R**, **G**, **B** or the color buttons to switch each
   corner independently to cyan, magenta, and yellow.
2. Use **Space** or **Geometry** to compare Primitive and Explicit vertices.
   On both paths, check the same geometry and corner colors. Use the
   [Surface clear size controls](#surface-clear) to change a color during each
   zero-size pause and check its value on recovery.

Readback `renders_interpolated_triangle`. [Rust scene](rust/src/scenes/rgb_triangle.rs) · [TypeScript scene](typescript/src/scenes/rgb-triangle.ts)

## Indexed quad

1. Red, green, blue, and white corners go counterclockwise from the top left.
   Use **D** or **Diagonal** to change the center from purple to light green
   with the same coverage. Compare **Primitive** and **Explicit mesh** with
   **Space** or **Geometry** on both diagonals.
2. Press **I** or **Try invalid index**. Confirm that the diagnostic identifies
   index 4 at offset 5 and that the displayed quad and controls keep working.
3. With the [Surface clear size controls](#surface-clear), try zero width and
   zero height. Change the diagonal or geometry and check the new selection
   after restoring the surface.

Readback `renders_both_quad_diagonals_and_preserves_the_frame_on_invalid_input`. [Rust scene](rust/src/scenes/indexed_quad.rs) · [TypeScript scene](typescript/src/scenes/indexed-quad.ts) · [Web regressions](../apps/gallery/test/indexed-mesh.test.mjs)

## Triangle edges

1. Use **M** or **Display** to cycle Fill, Lines, and Overlay. Check the white
   edges in Lines and Overlay and the fill in Fill and Overlay. Change the
   diagonal with **D** or **Diagonal** and watch the interior edge move.
2. Repeat the [Indexed quad checks](#indexed-quad) for geometry, invalid
   indices, and zero-size recovery with the edges enabled. Change both the
   display and diagonal while suspended and check them on recovery.

Readback `renders_triangle_edges_in_lines_and_overlay`. The lesson reuses the Indexed quad scenes and [web regressions](../apps/gallery/test/indexed-mesh.test.mjs).

## Pivot

1. In **Rotate → Shift**, the quad spins around the white cross. Pause with
   **Space** or **Pause rotation**, then use **O** or **Operation order** to
   switch to **Shift → Rotate**. The quad moves away from the cross and holds
   its angle. Resume to see it orbit. The gray ring marks the fixed origin.
2. Use the arrows in both orders, while rotating and while paused. In the
   browser, focus the canvas or use the move buttons. The cross and quad move
   together, the ring stays centered, and the focused arrows keep the page
   in place.
3. Use **M** or **Display** to inspect the edges on all three elements.
   Resize and switch browser tabs to check rotation continuity.

Readbacks `renders_both_pivot_orders_and_preserves_the_frame_on_invalid_transform`
and `draws_filled_guides_independently_of_the_geometry_transform_and_display`.
[Rust scene](rust/src/scenes/pivot.rs) · [TypeScript scene](typescript/src/scenes/pivot.ts) · [Web rendering](../apps/gallery/test/indexed-mesh.test.mjs) · [Web controls](../apps/gallery/test/pivot-controls.test.mjs)

## Four clocks

1. Look for two blue-rimmed clocks above two copper-rimmed clocks. The hands
   and twelve marks stay fixed to each face. Clock 1 rotates, clock 2 changes
   width and shears, clock 3 rotates the other way and pulses, and clock 4
   changes height and shears.
2. Press **1–4** or use **Freeze clock 1–4**. Freeze a clock in each row and
   check that its neighbor keeps moving. Resume each clock from its held pose.
3. Use **M** or **Display** to check Lines with clocks running and paused.
   Resize or hide and restore the view. The square composition stays centered
   and the clocks resume without catching up. A fresh mount starts them all.

Readback `renders_four_placements_with_independent_transforms`. [Rust scene](rust/src/scenes/four_clocks.rs) · [TypeScript scene](typescript/src/scenes/four-clocks.ts) · [Web rendering and shared meshes](../apps/gallery/test/indexed-mesh.test.mjs) · [Web controls](../apps/gallery/test/four-clocks-controls.test.mjs)

## Planar primitives

1. A solid turquoise disk opens with 12 segments. Use **1–4** or **Shape**
   to choose the triangle, rectangle, disk, or ring. **Left/Right** or
   **Size** changes the scale from 50% to 125% around the same center.
2. Use **Down/Up** or **Segments** to vary the disk or ring from 3 to 64
   segments. Check that the contours round out and the ring keeps its hole.
   Switch to a rectangle and back to check that the segment count persists.
3. Use **C** or **Color** to compare uniform and interpolated color. Use **M**
   or **Display** to compare Fill, Lines, and Overlay. With three segments,
   the disk has three triangles and the ring has six. Follow the ring's last
   sector back to its first vertices. The terminal or web readout reports
   six of six counterclockwise triangles and the closing triplets
   `4 → 0 → 5, 0 → 1 → 5`.

Readback `renders_the_planar_ring_closing_sector_and_preserves_its_hole`.
For generator validation, run `cargo test --locked -p degu-gfx rectangle`
and filter the web regressions by `public rectangle primitive`.
[Rust scene](rust/src/scenes/planar_primitives.rs) · [TypeScript scene](typescript/src/scenes/planar-primitives.ts) · [Web rendering and generator](../apps/gallery/test/indexed-mesh.test.mjs) · [Web controls](../apps/gallery/test/planar-primitives-controls.test.mjs)
