# Current state

**Last verified** · 009 Local and world axes. The developer confirmed visual verification of all implemented examples through 009 in their supported clients. See the [example verification index](../demos/README.md#scene-keys-and-checklists).

**010 Input recovery, library block implemented** · Host-fed input is
available in Rust and through the TypeScript facade. The native and browser
hosts offer opt-in routing. The block covers focus, keyboard and primary
pointer recovery, and conversion from the current CSS drawing area to
drawable pixels. See the [input contract](api/contract.md#9-time-and-interaction).

**010 automated checks** · On Windows, the native runner and both Wasm
modules built, and both bindings regenerated. Formatting, 28 Rust unit
tests, one rustdoc test, native and Wasm Clippy, strict TypeScript,
the production gallery, all 31 Node tests and roadmap validation passed.
The [input regressions](../apps/gallery/test/input.test.mjs) exercise the
public facade with the real bridge and simulate blur, capture loss, release
outside, scroll, density changes and zero-size recovery.

**010 package compatibility passed** · The isolated native and Wasm
consumers built from the packaged crate. The installed npm tarball passed
strict type checking, the production build and four smoke tests. A direct
check of the installed package also confirmed that blur clears Shift and
the primary button in the new input API.

**010 lesson and manual verification pending** · The lesson and its three
client paths belong to a separate implementation block. Visual acceptance
and real window and browser input delivery are pending that lesson.

**Implementation complete through 009** · Local and world axes runs in native Rust, Rust/Wasm and TypeScript. Move or turn the rectangle, show either pair of axes and adjust axis length or the spacing of the fixed white grid. See the [009 launch and interaction checklist](../demos/README.md#local-and-world-axes).

**Refactor implementation complete** · [Demo hosts and gallery refactor](planning/demo-hosts-and-gallery.md) through [step 6](planning/demo-hosts-and-gallery.md#6-document-the-new-authoring-path-and-close-the-refactor). The [authoring checklist](../demos/README.md#add-a-lesson) walks through Planar primitives across all three clients. The [architecture decision](decisions/README.md#adr-010--shared-demo-hosts-and-lesson-owned-controls) records the shared host and lesson boundaries.

**Automated verification passed** · On Windows, the native runner and both Wasm libraries built, and both bindings regenerated. All 24 Rust unit tests, one rustdoc test and 28 Node tests passed, along with formatting, native and Wasm Clippy, strict TypeScript checking, the production gallery build and roadmap validation. The native registry resolves all eight keys. Browser tests cover all eight direct links in both gallery clients and standalone Rust/Wasm with simulated WebGPU. The nine native GPU readbacks passed in step 5.5. Step 6 edits documentation, so rendering readbacks were unnecessary for this step.

**Manual verification pending** · On native Rust, run the [native host regression](planning/demo-hosts-and-gallery.md#2-native-host-and-lesson-ownership) and the [lesson checklists](../demos/README.md#scene-keys-and-checklists), especially Indexed quad, Triangle edges and Pivot. On Rust/Wasm, repeat the lesson checks in the gallery and standalone, then run the [browser host regression](../demos/README.md#browser-host-regression). On TypeScript, repeat the lesson and browser host checks in the gallery. Run the [gallery navigation regression](../demos/README.md#gallery-navigation-regression) across both modes. The developer confirmed interactive browser verification of step 4.

**Project icons** · The supplied white and transparent SVGs supply the browser headings and README. The favicon and native icons use the transparent silhouette over charcoal. See the [icon guide](../demos/shared/branding/README.md) for packaging and visual checks.

**Package compatibility** · The 009 library block passed the isolated consumer rehearsal. The existing Rust native and Wasm consumers built from the packaged crate. The installed npm tarball passed strict type checking, the production build and four smoke tests.

**Previous work** · 008 Planar primitives implementation and automated verification are complete. See the [008 lesson checks](../demos/README.md#planar-primitives). The [007 implementation and verification record](https://github.com/sebastianolmos/degu/blob/1dd30cc3690b98e102243896e8766305fe7d09a8/docs/status.md) includes the isolated consumer rehearsal from the shared mesh API block.

**Presentation parity** · Browser views encode linear RGB through an sRGB canvas attachment for both the clear color and geometry. The DX12 readback and the simulated WebGPU checks for both browser clients passed. See the [sRGB checklist](development/testing.md#srgb-presentation) for display comparisons.
