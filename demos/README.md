# Demo authoring and verification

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

## Add a lesson

Use Planar primitives as the reference for a lesson that runs in all three
clients. During authoring, use one public key for the command, URLs and
registries. For this lesson the key is `planar-primitives`.

1. Add the roadmap entry and add the lesson's key, step, title, tags,
   supported clients and description to the [shared catalog](shared/catalog.json).
   The gallery derives its index, navigation order and client links from
   that entry.
2. Declare the Rust module in [`scenes/mod.rs`](rust/src/scenes/mod.rs).
   Put the shared scene and native entry in
   [`scenes/planar_primitives/mod.rs`](rust/src/scenes/planar_primitives/mod.rs)
   and the Wasm bindings in
   [`scenes/planar_primitives/browser.rs`](rust/src/scenes/planar_primitives/browser.rs).
   A simple lesson whose scene and target-specific code are easy to follow
   together can use a single `scenes/<snake_case>.rs`.
3. Declare the native `NativeEntry` in the scene and register it in
   [`native/registry.rs`](rust/src/native/registry.rs). In
   [`browser.rs`](rust/src/browser.rs), add the key and browser adapter to
   the `mount_lesson` dispatch. For Planar primitives these entries select
   `planar_primitives::NATIVE` and `BrowserPlanar`.
4. Implement the independent TypeScript scene using `@degu-gfx/core`.
   Export the mount through the demo workspace's
   [package exports](typescript/package.json) and register its lazy loader in
   the [gallery's TypeScript registry](../apps/gallery/typescript-scenes.mjs).
   Planar primitives exports
   [`mountPlanarPrimitives`](typescript/src/scenes/planar-primitives.ts).
5. Write the lesson's [browser panel](rust/web/lessons/planar-primitives.mjs)
   and register its loader in [`demo-page.mjs`](rust/web/demo-page.mjs).
   Both gallery clients and the standalone Rust/Wasm page use this panel.
   Keep its instructions, accessible labels, input handlers and Rust adapter
   together. The gallery and standalone HTML pages supply the page shell.
6. Put data and teaching WGSL used by both languages in [`demos/shared/`](shared/).
   Planar primitives reads [one JSON file](shared/planar-primitives.json) from
   both scenes. Put reusable Rust demo code in a private module under
   `demos/rust/src/`. For example, Pivot and Indexed quad both import
   [`quad_geometry.rs`](rust/src/quad_geometry.rs), which loads the demo quad
   and constructs its mesh.
7. Add the lesson key and interaction checklist to this index. Keep native
   scene tests beside the Rust code and browser panel or rendering regressions
   in [`apps/gallery/test/`](../apps/gallery/test/). Use the
   [shared verification guide](../docs/development/testing.md#verify-a-demo-registration)
   to check launch, controls and rendering for each supported client.

### Trace the launch and a control

- **Native Rust.** From the repository root, run
  `cargo run --locked -p degu-demos -- planar-primitives`. The native registry
  resolves the key to the scene's entry and the window host mounts it.
  The scene maps **Down/Up** to a segment change and requests a redraw.
- **Rust/Wasm.** Open
  [the gallery's Rust/Wasm link](http://127.0.0.1:5173/?mode=rust&scene=planar-primitives)
  or the [standalone link](http://127.0.0.1:8000/?scene=planar-primitives) after
  [starting the corresponding server](../docs/development/setup.md#run-the-gallery).
  The panel loader receives the key, and `mountRustDemo` passes it to
  `mount_lesson`. The panel adapts `setPlanar` to `BrowserPlanar.set_planar`,
  which validates the input and calls `PlanarDemo::update`.
- **TypeScript.** Open
  [the gallery's TypeScript link](http://127.0.0.1:5173/?mode=typescript&scene=planar-primitives).
  The gallery resolves the same key to `mountPlanarPrimitives`. Its returned
  `setPlanar` validates the input and updates the mesh through the public facade.

To walk through adding a control, consider a **Reset segments** button for
the disk and ring. Put it in the shared panel and bind its listener in
`connect` with the supplied listener options. Read the initial value from
the same controls data as the slider, set the slider to that value and call
the existing change handler. The handler submits the settings to
the selected client's `setPlanar`, updates the winding readout and schedules
a redraw. A native keyboard equivalent would update the same segment setting
in `NativeLesson::key_pressed`. Check the reset value and readout in both
browser clients, then verify the native shortcut and the rendered segment
count. Existing host lifecycle and registration cover this control.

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
| 009 | `local-world-axes` | [Local and world axes](#local-and-world-axes) |
| 010 | `input-recovery` | [Input recovery](#input-recovery) |
| 011 | `orthographic-view` | [Orthographic view](#orthographic-view) |
| 012 | `minimal-inspector` | [Minimal inspector](#minimal-inspector) |
| 013 | `independent-clocks` | [Independent clocks](#independent-clocks) |
| 014 | `texture-sampling` | [Texture sampling](#texture-sampling) |

## Browser host regression

Use the [gallery and standalone launch commands](../docs/development/setup.md#run-the-gallery)
with a WebGPU-capable browser. Open each key above that has a browser lesson
through a direct link in both gallery modes and on the standalone Rust/Wasm
page. Switch clients in the gallery and confirm the same lesson opens.

- In RGB triangle, Indexed quad and Triangle edges, use both zero-size
  options and restore Canvas size. The selected colors, diagonal or display
  should reappear. Try the invalid index and confirm the drawn mesh stays visible.
- In Pivot, focus the canvas, move the pivot with the arrow keys and pause
  the rotation. In Four clocks, freeze one clock and check its neighbor
  keeps moving. Leave each lesson while it is animating, then reopen it
  using its scene link. The controls and initial pose should reset.
- In Planar primitives, select Ring and Lines, then lower the segment
  count. The closing sector and winding readout should follow the new mesh.

## Gallery navigation regression

Start at the [gallery index](http://127.0.0.1:5173/) after launching Vite.

1. Search for `RGB triangle`, `007` and `mesh`. Choose a topic, search for a
   term with no results, and clear the search to see that topic's lessons again.
2. Open a result, switch clients and use Previous, Next and All lessons.
   Use the browser's Back and Forward buttons. The search or lesson should
   match each URL. Open a direct scene link in a new tab.
3. Tab through the links and controls. Check visible focus on the canvas
   in Pivot or Local and world axes. On a wide window the controls should sit
   beside the canvas. On a narrow window they should appear below it.
   Use the controls and resize the canvas to confirm it still redraws.
4. To check production paths, run `npm run build` from the repository root
   and serve the parent directory with
   `python -m http.server 8000 --bind 127.0.0.1 --directory apps/gallery`.
   Open the [gallery at /dist/](http://127.0.0.1:8000/dist/) and open the
   same lesson in both clients.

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

Readback `renders_interpolated_triangle`. [Rust scene](rust/src/scenes/rgb_triangle/mod.rs) · [TypeScript scene](typescript/src/scenes/rgb-triangle.ts)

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

Readback `renders_both_quad_diagonals_and_preserves_the_frame_on_invalid_input`. [Rust scene](rust/src/scenes/indexed_quad/mod.rs) · [TypeScript scene](typescript/src/scenes/indexed-quad.ts) · [Web regressions](../apps/gallery/test/indexed-mesh.test.mjs)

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
[Rust scene](rust/src/scenes/pivot/mod.rs) · [TypeScript scene](typescript/src/scenes/pivot.ts) · [Web rendering](../apps/gallery/test/indexed-mesh.test.mjs) · [Web controls](../apps/gallery/test/pivot-controls.test.mjs)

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

Readback `renders_four_placements_with_independent_transforms`. [Rust scene](rust/src/scenes/four_clocks/mod.rs) · [TypeScript scene](typescript/src/scenes/four-clocks.ts) · [Web rendering and shared meshes](../apps/gallery/test/indexed-mesh.test.mjs) · [Web controls](../apps/gallery/test/four-clocks-controls.test.mjs)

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
[Rust scene](rust/src/scenes/planar_primitives/mod.rs) · [TypeScript scene](typescript/src/scenes/planar-primitives.ts) · [Web rendering and generator](../apps/gallery/test/indexed-mesh.test.mjs) · [Web controls](../apps/gallery/test/planar-primitives-controls.test.mjs)

## Local and world axes

Run `cargo run --locked -p degu-demos -- local-world-axes` from the
repository root. For the browser, [build both Wasm modules and start the
gallery](../docs/development/setup.md#build-the-webassembly-modules), then use
[Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=local-world-axes) or
[TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=local-world-axes).
The [standalone Rust/Wasm page](../docs/development/setup.md#standalone-rustwasm)
accepts `?scene=local-world-axes`.

1. A gray rectangle starts off center and turned 30 degrees, over a white XY
   grid. Both pairs of axes are visible. X is red and Y is green. World X
   points right and world Y points up.
2. Use **Arrows** or the move buttons to move the rectangle along world X and
   Y. In the browser the arrows work when the canvas has focus. Use **Q/E**
   or **Turn left/Turn right** for 15-degree steps around the rectangle's
   center. The local axes follow both actions. The world axes and grid stay fixed.
3. Use **L/W** or **Local axes/World axes** to show each pair by itself, then
   hide both. The rectangle and white grid remain visible. Use **J/K** or
   **Axis length** to shorten or lengthen both pairs, and **U/I** or
   **Grid spacing** to bring grid lines closer or farther apart. The center
   lines keep crossing at the world origin as the spacing changes.
4. Test wide and tall sizes while the rectangle is moved and turned. Check
   that cells stay square and the pose and settings survive. Restore the
   native window after minimizing it. In the gallery switch clients and
   confirm that the selected lesson reopens at the same initial pose.

Readback `renders_fixed_world_inspection_and_axes_attached_to_the_main_geometry`.
[Rust scene](rust/src/scenes/local_world_axes/mod.rs) · [TypeScript scene](typescript/src/scenes/local-world-axes.ts) · [Web rendering](../apps/gallery/test/indexed-mesh.test.mjs) · [Web controls](../apps/gallery/test/local-world-axes-controls.test.mjs)

## Input recovery

Run `cargo run --locked -p degu-demos -- input-recovery` from the repository
root. For the browser, [generate the bindings and start the gallery](../docs/development/setup.md#run-the-gallery)
and open [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=input-recovery) or
[TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=input-recovery).
The [standalone Rust/Wasm page](../docs/development/setup.md#standalone-rustwasm)
accepts [the same scene key](http://127.0.0.1:8000/?scene=input-recovery).

1. Check that a centered turquoise square sits over a fixed gray grid on a
   dark background. The title bar (native) or the readout above the canvas
   (web) shows **Waiting · Shift off**. In the browser, click the canvas or
   focus it with **Tab** before pressing Shift.
2. Press the primary mouse button just off the center of the square. Drag
   diagonally and check that the point you grabbed stays under the pointer.
   A press on the grid alone leaves the square in place. At the edge of the
   grid, the square stays inside.
3. During a drag, hold either **Shift** and move diagonally. The square moves
   only horizontally at its current height, and the readout shows
   **Dragging · Shift on**. Release Shift and move vertically. The square
   resumes free movement without jumping. Release inside to leave it in
   place and return to **Waiting**.
4. Start another drag with Shift held, then switch to another window (or
   another tab in the browser). Release the button and Shift outside the
   lesson. Return and move without pressing. The square stays at the last
   valid position and the readout shows **Drag cancelled · Shift off**. Drag
   again without Shift and verify vertical and horizontal movement. Repeat
   by releasing outside while the lesson still has focus.
5. Resize the window or canvas to wide and tall sizes. Check that the
   square and grid cells stay square, the pose survives, and the hit area
   follows the drawing. In the browser, shorten the browser window if
   needed to scroll the page and repeat the drag after scrolling and after
   changing browser zoom or monitor density. In native Rust, minimize and
   restore, and repeat after moving between monitors with different scale
   factors if available. After a native resize, move the mouse over the
   drawable to supply a fresh position.
6. Reopen the lesson and switch gallery clients. Each mount starts with the
   centered square and **Waiting · Shift off**.

The [browser direct-link regression](../apps/gallery/test/indexed-mesh.test.mjs)
checks drawing and the recovery sequence with both Wasm modules and simulated
WebGPU. The [host input regressions](../apps/gallery/test/input.test.mjs)
cover capture and drawable coordinate conversion independently.
[Rust scene](rust/src/scenes/input_recovery/mod.rs) · [TypeScript scene](typescript/src/scenes/input-recovery.ts)

## Orthographic view

Run `cargo run --locked -p degu-demos -- orthographic-view` from the repository
root. For the browser, [build both Wasm modules and start the
gallery](../docs/development/setup.md#run-the-gallery), then open
[Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=orthographic-view) or
[TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=orthographic-view).
The [standalone Rust/Wasm page](../docs/development/setup.md#standalone-rustwasm)
accepts [the same scene key](http://127.0.0.1:8000/?scene=orthographic-view).

1. Open at a wide size. Check for a centered 600×900 logical portrait frame
   with dark side margins, a faint square grid, two equal-size disks and a
   purple square. The turquoise disk is near the center and the amber disk
   is nearer the right edge.
2. **Drag with the primary button** inside the frame. Pick a point on the
   grid or a figure and check it follows the cursor. The outline stays fixed
   and the world clips at the edge. A drag that starts in a margin leaves
   the scene in place. Release outside or switch windows mid-drag, then
   move without pressing. The previous gesture should stay ended.
3. **Scroll up/down** inside the frame to zoom in/out. In the browser,
   click inside or focus the canvas with **Tab** first. Put the cursor on
   an off-center disk edge and check that point stays under the cursor.
   Try zooming during a drag and continuing the drag. At the zoom limits
   (0.5× and 4×) further wheel input leaves the zoom at the limit.
   At 0.5×, try a short window or canvas and pan slowly. Grid lines inside
   the frame stay visible and complete cells stay square.
   In the browser, wheel input over the margins or an unfocused canvas
   leaves page scrolling available.
4. Resize the window or drag the browser surface's resize handle. Check a
   wide size and a tall size narrower than 2:3. The spare space moves from
   the sides to the top and bottom. The frame is centered, the disks stay
   round, and the current center and zoom survive. Repeat cursor zoom
   after scrolling the page or changing browser zoom/monitor density.
   In native Rust, minimize and restore. After a resize, move the mouse
   over the drawable before testing the wheel.
5. Press **R** (canvas focused on the web) or click **Reset view** on the
   web. The initial center and zoom return at the current surface size.
   Change the pose again, then reopen the scene or switch gallery clients
   and check that the initial pose returns.

The [native camera readback](../crates/degu-gfx/src/vertex_color.rs) checks a
round disk and world clipping without a window. The [browser direct-link
regression](../apps/gallery/test/indexed-mesh.test.mjs) checks both gallery
modes and standalone Rust/Wasm with real Wasm and simulated WebGPU.
[Rust scene](rust/src/scenes/orthographic_view/mod.rs) ·
[TypeScript scene](typescript/src/scenes/orthographic-view.ts)

## Minimal inspector

From the repository root, run
`cargo run --locked -p degu-demos -- minimal-inspector`. For the browser,
[build both Wasm modules and start the gallery](../docs/development/setup.md#build-the-webassembly-modules),
then open [Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=minimal-inspector)
or [TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=minimal-inspector).
The [standalone Rust/Wasm page](../docs/development/setup.md#standalone-rustwasm)
accepts [the same scene key](http://127.0.0.1:8000/?scene=minimal-inspector).

1. Check for a centered turquoise rectangle over the XY grid, with an
   inspector in the upper left. Drag **Position X** and check that only
   the rectangle moves. Open **Tint** and select another color. Check the
   fill color with **Wireframe** both checked and unchecked. The checked
   state overlays the white outline and diagonal.
2. Drag from the slider or color picker into the grid before releasing.
   The grid should stay fixed. Start a fresh drag in the grid and check
   that it pans with the rectangle. Try a drag starting in a margin of
   the fitted view. The view should stay in place.
3. Interrupt a control drag by changing windows. In the browser, also
   release outside the canvas. Return and move without pressing. The
   previous gesture stays ended and a fresh scene drag pans normally.
4. With the camera panned and all three settings changed, press
   **Reset object**. Position, tint and wireframe return to their initial
   values in the scene and panel, with the camera still panned. In both
   browser versions repeat with the HTML button outside the canvas, then
   use the in-canvas controls again.
5. Resize wide and tall, minimize and restore natively, and resize or
   change density in the browser. Check that the panel stays aligned with
   the pointer and the rectangle keeps its proportions. Reopen the lesson
   or switch gallery clients and check the initial camera and settings.

Readback `renders_controls_after_clipped_geometry_in_srgb`.
[Rust scene](rust/src/scenes/minimal_inspector/mod.rs) ·
[TypeScript scene](typescript/src/scenes/minimal-inspector.ts) ·
[Browser direct-link regression](../apps/gallery/test/indexed-mesh.test.mjs)

## Independent clocks

From the repository root, launch native Rust with
`cargo run --locked -p degu-demos -- independent-clocks`. Follow the
[gallery setup](../docs/development/setup.md#run-the-gallery), then open
[Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=independent-clocks) or
[TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=independent-clocks).
The [standalone Rust/Wasm setup](../docs/development/setup.md#standalone-rustwasm)
serves [the same lesson](http://127.0.0.1:8000/?scene=independent-clocks).

1. Check that the blue hand rotates clockwise inside a centered clock face.
   On native Rust, verify the read-only panel in the upper left matches the
   window title for mode, pause state, draw limit, and metrics.
   Use **M** natively or **Simulation** in the browser to switch between
   **Delta** and **Fixed**. The hand keeps its position on a mode change.
2. In **Fixed**, use **R** or **Draw rate** to select 15 FPS. After the
   metrics settle, expect about 60 steps/s, 15 FPS, about 67 ms/draw and
   roughly four steps between draws if the host can sustain the cadence.
   The hand moves in larger jumps at about the same speed. Switch to 30 FPS
   and compare. The interval is averaged from host draw calls.
3. Press **Space** or **Pause simulation**. The hand stays fixed. The
   steps/s reading goes to zero while FPS and ms/draw keep updating.
   While paused, change both settings. Resume and check that the hand
   continues from its held position. On native Rust, click the status text
   and verify that it has no actions and the keyboard shortcuts still work.
4. Minimize and restore the native window or switch away from the browser
   tab and back. Check for a jump on return and confirm that controls still
   respond. Resize the view and check that the face stays circular. Reopen
   in the browser to confirm initial settings and a fresh drawing loop.

[Rust scene](rust/src/scenes/independent_clocks/mod.rs) ·
[TypeScript scene](typescript/src/scenes/independent-clocks.ts) ·
[Browser direct-link regression](../apps/gallery/test/indexed-mesh.test.mjs)

## Texture sampling

From the repository root, run `cargo run --locked -p degu-demos -- texture-sampling`.
Follow the [gallery setup](../docs/development/setup.md#run-the-gallery) for
[Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=texture-sampling) and
[TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=texture-sampling).
The [standalone setup](../docs/development/setup.md#standalone-rustwasm)
serves the [same Rust lesson](http://127.0.0.1:8000/?scene=texture-sampling).

1. Check the initial PNG with **UV scale 1.0**, **Clamp**, **Nearest**, and
   **Color (sRGB)**. The white arrow points up. Read the corners clockwise
   from the top left as the red square, green wedge, yellow cross, and blue L.
   On native Rust, check that the title reads **Showing PNG** without pressing
   a key after opening the window.
2. Use **Left/Right** natively or **UV scale** in the browser. At 0 with Clamp
   and Nearest the entire square takes the top-left texel. At 2, Clamp extends
   the right and bottom edges. Press **A** or use **Address** to select Repeat.
   Look for four copies. Use **F** or **Filter** to compare the hard texel
   boundaries in Nearest with the smoother transitions in Linear.
3. Use **I** or **Image** to load JPEG and then PNG. Check that orientation
   stays consistent and the previous image remains during a pending load.
   Press **C** or use **Interpretation** to compare the central patch at UV
   scale 1.0. **Linear data** makes the same PNG gray patch lighter.
4. Resize the view and confirm the chart stays square. Minimize and restore
   the native window, or navigate away and reopen in the browser. Use **R**
   or **Reset** to restore PNG and the initial sampler settings.

[Rust scene](rust/src/scenes/texture_sampling/mod.rs) ·
[TypeScript scene](typescript/src/scenes/texture-sampling.ts) ·
[Charts and credits](shared/textures/README.md) ·
[Browser control regression](../apps/gallery/test/texture-sampling-controls.test.mjs) ·
[Browser direct-link regression](../apps/gallery/test/indexed-mesh.test.mjs)
