# Current state

**Last verified** · 010 Input recovery. The developer confirmed manual
verification of [009 Local and world axes](../demos/README.md#local-and-world-axes)
and [010 Input recovery](../demos/README.md#input-recovery).

**014 library and public API implemented** · Rust and the TypeScript facade
expose opaque unlit drawing with indexed XY/UV meshes, PNG/JPEG decoding,
clamp/repeat, nearest/linear and sRGB/linear interpretation. A failed load
preserves the accepted geometry, and a superseded load cannot replace it.
See the [contract](api/contract.md#texture-sampling--014), [consumer
examples](api/examples.md#texture-sampling) and
[shared charts](../demos/shared/textures/README.md).

**014 library automated verification passed** · On Windows, 44 Rust unit
tests, one rustdoc test, 12 native GPU readbacks and 33 Node tests passed.
The [chart readback](../crates/degu-gfx/src/vertex_color.rs) checked orientation,
UV scale, address modes, filtering and sRGB versus linear. It also checked the
transition from RGB geometry to a texture and back. The [public web
regression](../apps/gallery/test/indexed-mesh.test.mjs) used real Wasm and
simulated WebGPU to cover both formats, reversed load completions, rejection
and disposal. Formatting, native and Wasm Clippy, the native runner, both
release Wasm modules and bindings, strict TypeScript, the production gallery
and roadmap validation also passed.

**014 library package compatibility passed** · Isolated Rust consumers built
from the packaged crate in native Rust and Rust/Wasm and compiled the
documented texture API. The crate included the unlit WGSL. The installed npm
tarball passed strict TypeScript, the production build under `/degu/test/`
and seven reported tests, including the public texture regression. The
installed facade, declarations, bridge and Wasm matched the workspace
artifacts. A separate build of the documented TypeScript sample resolved the
shared chart under the same deployment prefix.

**014 lesson implemented** · Open `texture-sampling` in native Rust, in
Rust/Wasm through the gallery or standalone page, or in TypeScript.
The lesson uses the shared PNG and JPEG charts to compare UV scale, addressing,
filtering and color interpretation. Native decoding wakes the on-demand host
when the chart is ready. The web panel keeps the accepted chart visible during
loading and discards a superseded request. See the
[launch and interaction checklist](../demos/README.md#texture-sampling).

**014 integration automated verification passed** · On Windows, all 18 native
demo tests and 34 Node tests passed. The browser direct-link tests used the real
Wasm modules with simulated WebGPU to check the placeholder, both charts,
settings, resize, reset and reopening. The TypeScript path also checked a
failed fetch and reversed load completions. The production gallery emitted
the approved PNG and JPEG under the deployment subpath. Formatting, native
and Wasm demo Clippy, the native runner, the Rust demo Wasm and its bindings,
strict TypeScript and roadmap validation passed. The unchanged public package
payloads matched the library block's rehearsed artifacts, and its native GPU
readbacks remain applicable to the unchanged renderer.

**014 manual verification pending** · Compare the
[Texture sampling checklist](../demos/README.md#texture-sampling) on graphics
hardware in native Rust, Rust/Wasm gallery and standalone, and TypeScript.

**013 Independent clocks implemented** · Compare delta and fixed simulation,
change draw cadence, and pause while the controls and draw metrics stay live.
The native runner and Rust/Wasm share the Rust scene, and TypeScript uses the
public facade. See the [time contract](api/contract.md#9-time-and-interaction)
and [lesson checklist](../demos/README.md#independent-clocks).

**013 automated verification passed** · On Windows, the native timing test
and [browser direct-link regression](../apps/gallery/test/indexed-mesh.test.mjs)
confirmed 60 fixed steps/s at 15 draw calls/s, responsive controls during
pause, and recovery without catch-up. Four clocks kept its independent
placements and single browser loop. Formatting, 40 Rust unit tests, one
rustdoc test, native and Wasm Clippy, the native runner, both release Wasm
modules and bindings, strict TypeScript, the production gallery, 32 Node
tests, and roadmap validation passed. The 012 GPU readback evidence still
applies to the unchanged rendering path.

**013 package compatibility passed** · The final packaged crate built in
isolated native and Rust/Wasm consumers. Both compiled the documented
stepper example. The installed npm tarball passed strict TypeScript with
the documented example, a production build under `/degu/test/`, and six
reported tests including the GPU-independent stepper. The installed bridge
and bindings matched the final gallery artifacts byte for byte.

**013 native status panel implemented** · A read-only egui panel mirrors the
window title's simulation mode, pause state, draw limit and metrics. The
keyboard shortcuts drive the lesson. The shared Rust panel can now display
read-only status text alongside its optional widgets.

**013 native status panel verification passed** · The egui layout test
confirmed visible, updated status text at 2× scale, glyph coverage, and no
widget changes. The native sRGB overlay readback, 41 Rust unit tests, one
rustdoc test, Clippy, native and Wasm builds, strict TypeScript, the gallery,
32 Node tests, and roadmap validation passed. The packaged Rust API compiled
for native and Wasm with controls enabled. The installed npm tarball passed
the production build and all six tests under the isolated deployment path.

**013 manual verification pending** · The developer reported that the original
lesson worked in interactive testing. Check the new native status panel for
matching text, legibility after resize, and continued keyboard control after
clicking the panel. The 011 and 012 manual checks also remain pending.

**012 Minimal inspector implemented** · The egui overlay edits a rectangle's
position, tint and triangle edges in native Rust, Rust/Wasm (gallery and
standalone), and TypeScript. A drag keeps its owner when it crosses the
panel boundary. The browser's external reset uses the same state as the
panel. Rust consumers enable the opt-in `controls` feature. See the
[interactive controls contract](api/contract.md#10-interactive-controls).

**012 inspector fonts corrected** · The optional controls feature explicitly
bundles egui's fonts. A CPU test checks glyph coverage for every inspector
label. The controls tests, native sRGB overlay readback, native runner, both
Wasm builds and bindings, production gallery, and browser direct-link
regression passed with the embedded fonts. The packaged Rust manifest and
lock retain the font dependency, and the installed npm tarball lays out the
panel with its bundled Wasm. Check label legibility in each client during
manual verification.

**012 automated verification passed** · On Windows, formatting, 37 Rust unit
tests, one rustdoc test, native and Wasm Clippy, the native runner, both
release Wasm builds and bindings, strict TypeScript, the production gallery,
32 Node tests and roadmap validation passed. The
[direct-link regression](../apps/gallery/test/indexed-mesh.test.mjs) exercises
all four widget types, capture, both reset paths, resize and remount with
real Wasm and simulated WebGPU. All 11 native GPU readbacks passed, including
the sRGB overlay over clipped geometry.

**012 package compatibility passed** · The isolated consumers built from
the packaged crate on native Rust and Rust/Wasm. A consumer compiled the
documented opt-in controls API against the final crate on both targets.
The installed npm tarball passed strict TypeScript, the production build
under `/degu/test/` and five smoke tests, including the opt-in panel.
The installed façade and Wasm matched the gallery artifacts.

**012 manual verification pending** · Run the
[Minimal inspector checklist](../demos/README.md#minimal-inspector) on
native Rust, Rust/Wasm (gallery and standalone), and TypeScript. Confirm
panel placement, tint, triangle edges, capture, and recovery on graphics
hardware. The 011 manual grid recheck also remains pending.

**011 Orthographic view implemented** · Pan, zoom at the cursor, and reset
inside a fixed 600×900 logical frame in native Rust, Rust/Wasm (gallery and
standalone), and TypeScript. The scene uses the
[camera contract](api/contract.md#8-cameras) for projection, inverse projection
and clipping. Wheel handling is opt-in in the lesson hosts.

**011 grid visibility corrected** · Thin world-space grid strips could miss
pixel samples at some zoom levels. The lesson now keeps them at least 1.25
drawable pixels wide in both implementations and only rebuilds the grid
when its effective stroke width changes. Formatting, the 16 native demo
tests, native demo Clippy, the camera and clipping GPU readback, the Rust
demo Wasm build and binding, the gallery build, strict TypeScript and the
browser direct-link regression passed. The regression checks submitted
grid width, spacing and reuse through zoom, resize and pan.

**011 manual recheck pending** · The developer confirmed the lesson's
interactions and observed missing interior grid lines at some zoom levels.
Repeat the zoom and short-surface grid checks in the
[Orthographic view checklist](../demos/README.md#orthographic-view) before
advancing the last verified step.

**011 lesson baseline automated verification passed** · On Windows,
formatting, 35 Rust unit tests, the workspace rustdoc test, native and Wasm Clippy, the native
runner, both Wasm builds and bindings, strict TypeScript, the production
gallery, 32 Node tests, 10 native GPU readbacks and roadmap validation passed.
The [browser direct-link regression](../apps/gallery/test/indexed-mesh.test.mjs)
checks drag and wheel ordering, resize and density changes, focus loss,
zero-size recovery and reset on both gallery clients and standalone Rust/Wasm.
The camera usage snippets compiled in the library block.

**011 orthographic library package compatibility passed** · The isolated
native and Wasm consumers built from the packaged crate. The installed npm
tarball passed strict type checking, the production build and four smoke
tests. A direct check of its camera API confirmed the fitted pixel rectangle
and cursor anchoring.

**010 Input recovery implemented** · The lesson runs in native Rust,
Rust/Wasm (gallery and standalone), and TypeScript. Drag the turquoise
square, hold Shift to restrict movement, and interrupt the drag to exercise
focus and pointer recovery. The native and browser hosts route events into
the opt-in [input state](api/contract.md#9-time-and-interaction). The scene
uses the current drawable extent for both drawing and hit testing.

**010 automated checks** · On Windows, the native runner and both Wasm
modules built, and both bindings regenerated. Formatting, 30 Rust unit
tests, one rustdoc test, native and Wasm Clippy, strict TypeScript,
the production gallery, all 31 Node tests, all nine native GPU readbacks
and roadmap validation passed.
The [browser lesson regression](../apps/gallery/test/indexed-mesh.test.mjs)
checks both gallery modes and standalone Rust/Wasm with real Wasm and
simulated WebGPU. The [host regressions](../apps/gallery/test/input.test.mjs)
also cover lost capture and zero-size recovery independently of the lesson.

**010 package compatibility passed in the library block** · The isolated native and Wasm
consumers built from the packaged crate. The installed npm tarball passed
strict type checking, the production build and four smoke tests. A direct
check of the installed package also confirmed that blur clears Shift and
the primary button in the new input API.

**009 Local and world axes** · Runs in native Rust, Rust/Wasm and TypeScript. Move or turn the rectangle, show either pair of axes and adjust axis length or the spacing of the fixed white grid. See the [009 launch and interaction checklist](../demos/README.md#local-and-world-axes).

**Refactor implementation complete** · [Demo hosts and gallery refactor](planning/demo-hosts-and-gallery.md) through [step 6](planning/demo-hosts-and-gallery.md#6-document-the-new-authoring-path-and-close-the-refactor). The [authoring checklist](../demos/README.md#add-a-lesson) walks through Planar primitives across all three clients. The [architecture decision](decisions/README.md#adr-010--shared-demo-hosts-and-lesson-owned-controls) records the shared host and lesson boundaries.

**Automated verification passed** · On Windows, the native runner and both Wasm libraries built, and both bindings regenerated. All 24 Rust unit tests, one rustdoc test and 28 Node tests passed, along with formatting, native and Wasm Clippy, strict TypeScript checking, the production gallery build and roadmap validation. The native registry resolves all eight keys. Browser tests cover all eight direct links in both gallery clients and standalone Rust/Wasm with simulated WebGPU. The nine native GPU readbacks passed in step 5.5. Step 6 edits documentation, so rendering readbacks were unnecessary for this step.

**Manual verification pending** · On native Rust, run the [native host regression](planning/demo-hosts-and-gallery.md#2-native-host-and-lesson-ownership) and the [lesson checklists](../demos/README.md#scene-keys-and-checklists), especially Indexed quad, Triangle edges and Pivot. On Rust/Wasm, repeat the lesson checks in the gallery and standalone, then run the [browser host regression](../demos/README.md#browser-host-regression). On TypeScript, repeat the lesson and browser host checks in the gallery. Run the [gallery navigation regression](../demos/README.md#gallery-navigation-regression) across both modes. The developer confirmed interactive browser verification of step 4.

**Project icons** · The supplied white and transparent SVGs supply the browser headings and README. The favicon and native icons use the transparent silhouette over charcoal. See the [icon guide](../demos/shared/branding/README.md) for packaging and visual checks.

**Package compatibility** · The 009 library block passed the isolated consumer rehearsal. The existing Rust native and Wasm consumers built from the packaged crate. The installed npm tarball passed strict type checking, the production build and four smoke tests.

**Previous work** · 008 Planar primitives implementation and automated verification are complete. See the [008 lesson checks](../demos/README.md#planar-primitives). The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. See the [sRGB checklist](development/testing.md#srgb-presentation) for display comparisons.
