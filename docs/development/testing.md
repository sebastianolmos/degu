# Verification strategy

## Verification responsibilities

The agent needs an explicit user request to launch interactive graphical applications, open native windows or browsers, start persistent development servers, or visually inspect the user's screen. The same rule applies to using alternative capture methods, desktop automation or AI visual inspection to replace manual checks.

The agent may run existing automated tests that require no human interaction, including windowless GPU tests and headless visual tests. Add visual automation only when it serves a testing need beyond replacing a simple manual check.

## Local automated checks

Run from the repository root. Use the [setup guide](setup.md) for build, type-check and production commands.

```sh
cargo fmt --all -- --check
cargo test --locked --workspace
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo clippy --locked -p degu-demos -p degu-web --lib --target wasm32-unknown-unknown -- -D warnings
```

## sRGB presentation

From the repository root, run the native adapter readback below. It renders
through an sRGB view of an unorm texture. A clear channel and an interpolated
vertex channel at 0.25 linear both produce approximately 137 in 8-bit sRGB.

```sh
cargo test --locked -p degu-gfx encodes_linear_clear_and_interpolated_color_through_an_srgb_view -- --ignored
```

After generating both Wasm modules and running `npm run typecheck`, verify
that both browser clients declare the sRGB view format when configuring either
unorm canvas format and use it for clear and draw passes after resize.

```sh
node --test --test-name-pattern="sRGB canvas view" apps/gallery/test/indexed-mesh.test.mjs
```

On the same display, compare native Rust, Rust/Wasm and TypeScript in
**Surface clear**, **RGB triangle** and **Planar primitives**. Check the clear
colors, triangle gradients and both color modes, including after resizing.

## Missing adapter diagnostic

On Windows the native runner defaults to Direct3D 12. `WGPU_BACKEND` selects an alternative wgpu backend. Use PowerShell to request the browser-only backend in the native process and restore the previous selection afterward.

```powershell
$previousBackend = $env:WGPU_BACKEND
try {
    $env:WGPU_BACKEND = 'webgpu'
    cargo run --locked -p degu-demos
} finally {
    $env:WGPU_BACKEND = $previousBackend
}
```

The window may appear briefly. The process should exit with code `1` and advise checking the GPU and driver, unsetting `WGPU_BACKEND`, and retrying.

For the web regression test, [generate the Wasm modules](setup.md#build-the-webassembly-modules) and [type-check the facade and example](setup.md#type-check-and-build-for-production) first.

```sh
node --test apps/gallery/test/missing-adapter.test.mjs
```

Node supplies a WebGPU API whose adapter request returns `null`. The test checks recovery guidance and disabled controls for both web clients and verifies the public TypeScript error code `GPU_UNAVAILABLE`.

## RGB triangle

Use the [native or browser launch commands](setup.md) from the repository root.
Run the following windowless test when a native graphics adapter is available.
It reads back a 64 × 64 frame and checks the clear background, the dominant
channel near each corner, and the interpolated center.

```sh
cargo test --locked -p degu-gfx renders_interpolated_triangle -- --ignored
```

In native Rust, Rust/Wasm and TypeScript:

1. Confirm that the drawing area opens square. Check for red at the top, green at the bottom-left and blue at the bottom-right. Look inside the edges for smooth color blending.
2. Change each corner individually. On desktop use **R**, **G** and **B**. In the browser use the three color buttons. The corners switch to cyan, magenta and yellow respectively.
3. Use **Space** on desktop or **Geometry** in the browser to switch between **Primitive** and **Explicit vertices**. Check that the shape, color assignments and interpolation match in both modes and that changing colors also works with explicit vertices.
4. Resize the window or drag the web canvas resize handle horizontally. The web canvas should stay square. Suspend at zero width and at zero height, change a color while suspended, and restore the render size. Use **1**, **2** and **0** on desktop or **Render size** in the browser. Check that the selected colors appear on recovery. Minimize and restore the desktop window as well.
5. Open **Surface clear** and check its original color toggle and resize.

The [Rust scene](../../demos/rust/src/scenes/rgb_triangle.rs) serves desktop and
Rust/Wasm. The [TypeScript scene](../../demos/typescript/src/scenes/rgb-triangle.ts)
uses the public facade. Both share the [palette](../../demos/shared/triangle-colors.json)
and the core [WGSL shader](../../crates/degu-gfx/src/shaders/vertex-color.wgsl).

## Indexed quad

Use the [native or browser launch commands](setup.md). In native Rust, Rust/Wasm
and TypeScript:

1. Open **Indexed quad**. Check for red, green, blue and white corners going
   counterclockwise from the top-left. The center starts purple.
2. Press **D** on desktop or change **Diagonal** in the browser. The coverage
   and corners stay the same while the center becomes light green. Switch back
   to restore purple.
3. Use **Space** on desktop or **Geometry** in the browser to compare
   **Primitive** and **Explicit mesh**. Check for matching output on each
   diagonal. Both use the same four vertices and six indices.
4. Press **I** on desktop or **Try invalid index** in the browser. Confirm that
   the diagnostic identifies index 4 at offset 5, the rendered quad stays the
   same and the other controls continue to respond.
5. Resize and try both zero-size pauses using **1**, **2** and **0** on
   desktop or **Render size** in the browser. Change the geometry or diagonal
   while paused and confirm the new state appears after restoring the size.
   Run the earlier lessons' controls to check the gallery and runner entry points.

Run the windowless pixel readback on a native graphics adapter. It checks quad
coverage, a center color for each diagonal, byte-for-byte preservation after
an invalid replacement and a switch back to non-indexed drawing. Rust unit
tests independently check the exact six indices for each diagonal.

```sh
cargo test --locked -p degu-gfx renders_both_quad_diagonals_and_preserves_the_frame_on_invalid_input -- --ignored
```

After generating both Wasm modules and type-checking the facade, run the web
regression tests. The simulated WebGPU device records uploads and indexed draw
calls from both real Wasm modules. The facade test also checks numeric indices
that would otherwise change during conversion to u32.

```sh
node --test apps/gallery/test/indexed-mesh.test.mjs apps/gallery/test/missing-adapter.test.mjs
```

The [Rust scene](../../demos/rust/src/scenes/indexed_quad.rs) serves desktop
and Rust/Wasm. The [TypeScript scene](../../demos/typescript/src/scenes/indexed-quad.ts)
uses the public facade. Both use the same [quad data](../../demos/shared/indexed-quad.json)
and [vertex-color shader](../../crates/degu-gfx/src/shaders/vertex-color.wgsl).

## Triangle edges

Open **Triangle edges** with the [launch commands](setup.md). In native Rust,
Rust/Wasm and TypeScript:

1. The quad opens filled. Press **M** on desktop or use **Display** in the browser.
   **Lines** shows white edges on the clear background. **Overlay** shows the same
   white edges over the filled quad. **Fill** removes the edges.
2. In Lines and Overlay, press **D** or change **Diagonal**. The diagonal switches
   between opposite pairs of corners and the square outline stays in place.
3. Use **Space** or **Geometry** to compare the primitive and explicit mesh on
   both diagonals. Press **I** or **Try invalid index** and verify that the
   diagnostic appears, the current frame stays the same and the controls still work.
4. Try both zero-size pauses with **1**, **2** and **0** or **Render size**.
   Change the display and diagonal while paused. Restore the size and check that
   both selections appear. Resize again and open **Indexed quad** to check its
   original controls.

The native readback checks line pixels on the boundary and selected diagonal,
fill pixels in the interior, the unchanged overlay after rejection, and the
transition to a standalone triangle with implicit indices.

```sh
cargo test --locked -p degu-gfx renders_triangle_edges_in_lines_and_overlay -- --ignored
```

After generating both Wasm modules and running `npm run typecheck`, run the
[web regression tests](#indexed-quad). For the Rust/Wasm scene and the TypeScript
facade, they check both diagonals' exact line index pairs, fill-before-lines draw
order, rejected geometry and mode changes, and recovery from a zero-size pause.

Triangle edges reuses the [Rust quad scene](../../demos/rust/src/scenes/indexed_quad.rs),
the [TypeScript quad scene](../../demos/typescript/src/scenes/indexed-quad.ts)
and the [vertex-color shader](../../crates/degu-gfx/src/shaders/vertex-color.wgsl).

## Isolated consumers

Run [the preparation command](setup.md#run-isolated-consumers) from the
repository root. In the staged `web` project, `npm test` repeats the production
smoke test after `npm run build`. It serves the output on an ephemeral loopback
port, runs both built entry points in Node with simulated WebGPU, and checks
that each requests its own Wasm binary at `/degu/test/` with the
`application/wasm` response type. It asserts the XY/RGB uploads, both sequences
of six indices, clear and draw ordering, and disposal through the page
controls. A separate test imports the installed ESM package and checks its
missing-WebGPU error.

With an available native graphics adapter, run the existing quad readback
directly in the packaged crate from the staging directory.

```sh
cargo test --locked --manifest-path degu-gfx-0.1.0/Cargo.toml renders_both_quad_diagonals_and_preserves_the_frame_on_invalid_input -- --ignored
```

For the desktop app and each web client:

1. Check the dark background and the red, green, blue and white corners going
   counterclockwise from the top-left. The center starts purple.
2. Press **D** on desktop or **Switch diagonal** in the browser. The center
   turns light green. Switch again to restore purple and check that the
   outline and corners stay in place.
3. Resize the desktop window and close it. In each browser mode, verify that
   the Wasm request is under `/degu/test/` in the network panel. Select
   **Dispose view** and check that both buttons disable. Reload to mount again.

## Pivot

Open **Pivot** with the [launch commands](setup.md). Run the following
checks in desktop Rust, Rust/Wasm and TypeScript.

1. Check for the gray ring at the center of the drawing area. In
   **Rotate → Shift**, the colored quad spins around its own center at
   the white cross. The cross stays upright.
2. Press **Space** on desktop or **Pause rotation** in the browser.
   Press **O** or select **Shift → Rotate**. The quad moves away from the
   cross and keeps its angle. Resume and check that the quad orbits the
   cross while both the cross and the gray ring stay in place.
3. Press the arrows in each mode, while paused and while rotating. In
   the browser, focus the canvas to use the arrows or use the four move
   buttons. The cross and quad move together in the indicated direction.
   The ring stays in the center, and the canvas arrows keep the page in place.
4. Press **M** or select **Lines** under **Display**. The quad, ring and
   cross all show their triangle edges. Look for the quad diagonal and
   the tessellation of the ring. Return to **Fill** and check that the
   vertex colors return on all three elements.
5. Resize the window or canvas and check that the animation continues from
   its previous angle. Minimize and restore the native window. In the
   browser, switch tabs and change lessons, then return to Pivot and check
   that the controls work and rotation runs at its original speed.

From the repository root, run the windowless 64 × 64 GPU readback and the
web regressions after generating both Wasm modules and running
`npm run typecheck`.

```sh
cargo test --locked -p degu-gfx renders_both_pivot_orders_and_preserves_the_frame_on_invalid_transform -- --ignored
cargo test --locked -p degu-gfx draws_filled_guides_independently_of_the_geometry_transform_and_display -- --ignored
node --test apps/gallery/test/indexed-mesh.test.mjs apps/gallery/test/missing-adapter.test.mjs apps/gallery/test/pivot-controls.test.mjs
```

The readbacks check composition, frame preservation after rejected input,
and the circle guide in both fill and line modes.
The web tests use both Wasm modules with a simulated device. They check
the circle side count, clip-space guides, draw order, stable quad buffers
during animation, and restoration of individual modes after a global
override. A simulated page checks the
focused arrow controls, pause, zero-size recovery through actual size
changes, and cancellation and restart of the frame clock.

The [Rust scene](../../demos/rust/src/scenes/pivot.rs) serves desktop and
Rust/Wasm. The [TypeScript scene](../../demos/typescript/src/scenes/pivot.ts)
uses the public facade. Both use the [shared Pivot data](../../demos/shared/pivot.json),
the [indexed quad](../../demos/shared/indexed-quad.json) and the core
[vertex-color shader](../../crates/degu-gfx/src/shaders/vertex-color.wgsl).

## Four clocks

Open **Four clocks** with the [native or browser launch commands](setup.md).
Run these checks in native Rust, Rust/Wasm and TypeScript.

1. The native window opens at 720 × 720 logical pixels. The web canvas opens
   square at up to 720 × 720 CSS pixels. Look for two blue-rimmed clocks above
   two copper-rimmed clocks. Each face has twelve marks and two hands fixed
   to the face. Clock 1 rotates, clock 2 changes width and shears, clock 3
   rotates the other way and pulses, and clock 4 changes height and shears.
2. Press **1–4** on desktop or use **Freeze clock 1–4** below the canvas.
   Freeze clock 1 and check that clock 2 keeps moving while clock 1 holds
   its pose. Repeat with clock 3 and its neighbor. Resume each frozen clock
   and check that it continues from the held pose. The desktop title lists
   paused clocks and the web buttons change between Freeze and Resume.
3. Press **M** or switch **Display** to **Lines**. All four clocks show
   white triangle edges. Return to **Fill** and check that the pause
   selections and motion persist. Try the display controls with all four
   clocks paused.
4. Resize the window or drag the web canvas resize handle. Check that the
   composition stays centered and square, including inside a rectangular
   desktop window. Minimize and restore the desktop window. Switch tabs and
   navigate away and back in the browser. A restored view keeps its pause
   selections and resumes without catching up. A fresh mount starts with all
   four clocks running.

The [Rust scene](../../demos/rust/src/scenes/four_clocks.rs) serves desktop and
Rust/Wasm. The [TypeScript scene](../../demos/typescript/src/scenes/four-clocks.ts)
uses the public facade. Both use the [shared clock data](../../demos/shared/four-clocks.json)
and [vertex-color shader](../../crates/degu-gfx/src/shaders/vertex-color.wgsl).
Each row shares its geometry, and the host supplies one frame delta to advance
the unpaused phases. Each phase drives an affine scale, shear and rotation
around the clock's center.

### Four clocks shared mesh API

From the repository root, run the windowless GPU test on a native graphics
adapter. It checks four placements of two meshes in one frame, then applies
scale, rotation and shear to three placements. The fourth stays pixel-for-pixel
unchanged, including after a rejected transform update.

```sh
cargo test --locked -p degu-gfx renders_four_placements_with_independent_transforms -- --ignored
```

After generating both Wasm modules and running `npm run typecheck`, run the
browser-side regression on the public TypeScript facade and private Wasm
bridge using the simulated WebGPU device.

```sh
node --test --test-name-pattern="shares two mesh uploads" apps/gallery/test/indexed-mesh.test.mjs
```

The test checks that each pair shares its vertex and index buffers and that
all four placements have separate uniform buffers. After a zero-size pause,
only the three changed transforms are written. It also checks Lines, restoration
to Fill, draw order with the main geometry and guide, and rejected identifiers
and resource releases. The workspace tests cover the Rust resource lifetime.

Run the gallery regressions after generating both Wasm modules and checking
TypeScript.

```sh
node --test apps/gallery/test/four-clocks-controls.test.mjs apps/gallery/test/indexed-mesh.test.mjs apps/gallery/test/missing-adapter.test.mjs apps/gallery/test/pivot-controls.test.mjs
```

The two real web scene modules submit matching geometry and transforms to the
simulated device. The tests check the held pose, continued movement in the
other three draws, resume, Lines, square fitting, and shared geometry across
frames. The host test checks all-paused scheduling, visibility and navigation,
and recovery from a genuine zero-size canvas. Native unit tests check phase
advancement through pause and resume and verify the rectangular window fit.

## Planar primitives generator

From the repository root, run the Rust generator tests to check centered
extents, corner colors, both diagonals, counterclockwise winding, the existing
quad's geometry, and rejection of invalid extents and colors.

```sh
cargo test --locked -p degu-gfx rectangle
```

After [building the Wasm modules](setup.md#build-the-webassembly-modules) and
running `npm run typecheck`, run the TypeScript facade test. It verifies the same
mesh data, checks that an extent whose float32 half rounds to zero is rejected,
and submits the resulting mesh through the public view on simulated WebGPU.

```sh
node --test --test-name-pattern="public rectangle primitive" apps/gallery/test/indexed-mesh.test.mjs
```

## Planar primitives lesson

Open **Planar primitives** with the [launch guide](setup.md). Verify the
following in native Rust, Rust/Wasm and TypeScript.

1. A solid turquoise 12-segment disk opens centered in a square view. Press
   **1–4** on desktop or use **Shape** in the browser to select Triangle,
   Rectangle, Circle and Ring. Check the upright triangle, the horizontal
   rectangle and the visible background through the ring.
2. Press **Left/Right** or change **Size**. The figure scales around its center
   from 50% to 125%. Press **Down/Up** or change **Segments** from 3 to 64.
   Check the faceted low-count disk and ring and the rounder appearance at
   higher counts. The segment value returns when switching back from Triangle
   or Rectangle.
3. Press **C** or change **Color** to switch between Solid and Vertex colors.
   Check the same silhouette with different coloring. Look for interpolation
   between corners, between the disk center and outer edge, and across the
   ring's band.
4. Press **M** or change **Display** through Fill, Lines and Overlay. With three
   segments, look for the disk's three triangles and the ring's six triangles.
   Follow the ring's contours across the closing sector. On desktop the
   terminal reports the orientation and closing indices when entering the
   edge view or changing topology. In the browser, read them below the canvas.
   The three-segment ring reports six of six counterclockwise triangles and
   closing triplets `4 → 0 → 5, 0 → 1 → 5`.
5. Resize the desktop window to a wide rectangle or drag the web canvas
   handle. Check that the figure stays centered and retains its proportions.
   Minimize and restore the desktop window. In the browser, change selections
   after resizing, then switch lessons and web clients to check that the
   lesson can mount again.

The Rust lesson tests check the indices, winding, color changes and aspect fit.
Run the GPU readback from the repository root with a native adapter. It checks
the visible closing sector, a clear center, white lines and the coverage
change from three to twelve segments.

```sh
cargo test --locked -p degu-demos planar_
cargo test --locked -p degu-gfx renders_the_planar_ring_closing_sector_and_preserves_its_hole -- --ignored
```

After generating both Wasm modules and running `npm run typecheck`, run the
web checks below. The scene regression compares the uploads and draw calls
from both real clients on simulated WebGPU. The host regression checks slider
routing, recovery after a zero-size measurement, stale feedback and cleanup
on navigation.

```sh
node --test --test-name-pattern="Planar primitives" apps/gallery/test/indexed-mesh.test.mjs apps/gallery/test/planar-primitives-controls.test.mjs
```

Both lesson implementations share the [parameters and colors](../../demos/shared/planar-primitives.json)
and the core [vertex color shader](../../crates/degu-gfx/src/shaders/vertex-color.wgsl).
The [Rust scene](../../demos/rust/src/scenes/planar_primitives.rs) serves native
and Wasm. The [TypeScript scene](../../demos/typescript/src/scenes/planar-primitives.ts)
uses the public facade.

## 4. Test levels

```mermaid
flowchart TD
    Units --> CoreIntegration
    CoreIntegration --> GPU & Wasm
    GPU & Wasm --> Examples --> CleanConsumers
```

| Level | Exercise | First useful evidence |
|---|---|---|
| Rust unit | cargo test for geometry, math, handle generations and normalized keys. Consider approx and proptest for numerical properties. | Reject an invalid index with the original mesh intact. |
| Core integration | Scene, resource and material interaction without a surface where possible | Reparenting fails without mutation and shared geometry survives removal. |
| GPU | Offscreen passes and selected readbacks, plus separate native window checks | Validate shader data, resize, focus and shutdown. |
| Wasm | wasm-bindgen-test for conversion, asynchronous completion and cleanup | Compare codes and resulting state across languages. |
| Applications | Strict TS, Vitest, Playwright and the native runner | Exercise Rust natively and as Wasm plus a real TS consumer. Compare interaction and outcome. |
| Distribution | Temporary projects using packaged artifacts | 005 loads outside the workspace. |

Record per execution the commit, step key, client, OS, adapter/backend, browser if relevant, resolution, inputs, expected result, actual evidence and status. Distinguish pass, fail and pending capability. A tested error path for an absent adapter leaves successful drawing unverified. A host-only action such as page scroll can be marked inapplicable with a reason. Never count compilation alone as a rendered result.

## 5. Visual verification

Use the example's own controls and expected results when performing the manual check. The surface lifecycle example records them with the [native runner](../../demos/rust/src/native.rs) and [shared web controls](../../demos/rust/web/surface-controls.mjs).

```mermaid
flowchart TD
    State[Fixed state] --> Ready[Assets ready and frame presented] --> Capture
    Capture --> Reference & Properties
    Reference & Properties --> Check{Pass?}
    Check -->|Yes| Record
    Check -->|No| Artifacts[Expected, actual, diff and environment]
```

Pin physical size, scale, camera, seed, assets, color profile and simulation steps. Wait for a known frame instead of arbitrary sleeps. Playwright can capture a canvas before the library's own capture capability in 104. Use small versioned canonical images in a controlled environment. Calibrate both channel tolerance and fraction of differing pixels with repeat runs and a deliberately broken render. Elsewhere prefer robust geometric and color properties. Review intentional reference updates with rationale. Keep temporary diagnostics as CI artifacts.

| Step | Independent oracle |
|---|---|
| 001–002 | Check interior clear color after recovery and dominant channels near triangle corners away from edges. |
| 003–004 | Verify six indices in addition to coverage. Check interpolation across the quad in 003 and inspect actual lines in 004. |
| 006 | Compare the two pivot orders at fixed poses using independently predicted pixels and verify that an invalid transform preserves the frame. |
| 007 | Freeze one object while three move. Detect uniform overwrites. |
| 012–027 | Check UI capture, reversed loads, shader failure recovery and thirty lifecycle repetitions with stable listeners. |
| 042 | Inject bad attributes, check unchanged mesh and compare partial upload sizes. |
| 088 | Compare silhouette and CPU sample positions and normals at fixed times. |
| 092–094 | Compare odd and even steps against a small CPU grid including wrapping boundaries. |
| 117 | Compare bright regions and halo extent with the effect on and off. |

Three clients can share a renderer defect. Keep independent oracles and human review. For performance, record comparable scene, adapter, resolution, build settings, seed, workload, warmup and sample distribution. Separate generation, upload, CPU preparation and GPU execution. Consider Criterion for repeatable CPU kernels. Avoid universal FPS promises.
