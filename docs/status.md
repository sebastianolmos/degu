# Current state

**Last verified** · 009 Local and world axes. The developer confirmed visual verification of all implemented examples through 009 in their supported clients. See the [example verification index](../demos/README.md#scene-keys-and-checklists).

**011 Orthographic view library implemented** · Rust and the TypeScript
facade expose a GPU-independent 2D camera, drawable-pixel conversions,
anchored zoom, and opt-in scene clipping. See the
[camera contract](api/contract.md#8-cameras) and
[consumer examples](api/examples.md#orthographic-camera).
The interactive lesson and manual checks are pending.

**011 orthographic library automated checks** · On Windows, formatting,
33 Rust unit tests, the workspace rustdoc test, native and Wasm Clippy,
the native build, both Wasm builds and bindings, strict TypeScript, the
production gallery, 32 Node tests, 10 native GPU readbacks and roadmap
validation passed. The Rust and TypeScript camera usage snippets compiled.
The regressions cover a wide, tall and odd-sized fit, cursor anchoring,
invalid input, a round disk and clipping at the frame edge.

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

**010 manual verification pending** · Follow the
[Input recovery checklist](../demos/README.md#input-recovery) to verify actual
focus loss, release outside and the first free drag after scroll, density
changes and resize. Record the results for native Rust, both browser clients
and standalone Rust/Wasm before advancing the last verified step.

**009 Local and world axes** · Runs in native Rust, Rust/Wasm and TypeScript. Move or turn the rectangle, show either pair of axes and adjust axis length or the spacing of the fixed white grid. See the [009 launch and interaction checklist](../demos/README.md#local-and-world-axes).

**Refactor implementation complete** · [Demo hosts and gallery refactor](planning/demo-hosts-and-gallery.md) through [step 6](planning/demo-hosts-and-gallery.md#6-document-the-new-authoring-path-and-close-the-refactor). The [authoring checklist](../demos/README.md#add-a-lesson) walks through Planar primitives across all three clients. The [architecture decision](decisions/README.md#adr-010--shared-demo-hosts-and-lesson-owned-controls) records the shared host and lesson boundaries.

**Automated verification passed** · On Windows, the native runner and both Wasm libraries built, and both bindings regenerated. All 24 Rust unit tests, one rustdoc test and 28 Node tests passed, along with formatting, native and Wasm Clippy, strict TypeScript checking, the production gallery build and roadmap validation. The native registry resolves all eight keys. Browser tests cover all eight direct links in both gallery clients and standalone Rust/Wasm with simulated WebGPU. The nine native GPU readbacks passed in step 5.5. Step 6 edits documentation, so rendering readbacks were unnecessary for this step.

**Manual verification pending** · On native Rust, run the [native host regression](planning/demo-hosts-and-gallery.md#2-native-host-and-lesson-ownership) and the [lesson checklists](../demos/README.md#scene-keys-and-checklists), especially Indexed quad, Triangle edges and Pivot. On Rust/Wasm, repeat the lesson checks in the gallery and standalone, then run the [browser host regression](../demos/README.md#browser-host-regression). On TypeScript, repeat the lesson and browser host checks in the gallery. Run the [gallery navigation regression](../demos/README.md#gallery-navigation-regression) across both modes. The developer confirmed interactive browser verification of step 4.

**Project icons** · The supplied white and transparent SVGs supply the browser headings and README. The favicon and native icons use the transparent silhouette over charcoal. See the [icon guide](../demos/shared/branding/README.md) for packaging and visual checks.

**Package compatibility** · The 009 library block passed the isolated consumer rehearsal. The existing Rust native and Wasm consumers built from the packaged crate. The installed npm tarball passed strict type checking, the production build and four smoke tests.

**Previous work** · 008 Planar primitives implementation and automated verification are complete. See the [008 lesson checks](../demos/README.md#planar-primitives). The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. See the [sRGB checklist](development/testing.md#srgb-presentation) for display comparisons.
