# Demo hosts and gallery refactor

**Historical record** · Implementation through step 6 is complete. Use the
[authoring checklist](../../demos/README.md#add-a-lesson) for new work and
[pending checks](../verification/pending.md) for open manual verification.

## Why this work comes now

Through 009, a lesson has its own Rust and TypeScript scene code. Adding
Local and world axes also meant changing native selection and keyboard
dispatch, Wasm mounting and event methods, JavaScript adapters and DOM
dispatch, and two copies of its markup. At the current scale, logic for a
single lesson reaches several files that also handle the other lessons.
The gallery lists every lesson as a link in a wrapping navigation row.

The native growth is concentrated in [`native.rs`](../../demos/rust/src/native.rs).
The web growth is concentrated in [`browser.rs`](../../demos/rust/src/browser.rs),
[`rust-demo.mjs`](../../demos/rust/web/rust-demo.mjs), the former
`surface-controls.mjs`,
and the [gallery](../../apps/gallery/index.html) and
[standalone Rust/Wasm](../../demos/rust/web/index.html) pages. The
[gallery entry](../../apps/gallery/main.mjs) also repeats the scene keys in
its selection logic. TypeScript already loads the selected scene on demand.
Rust/Wasm currently loads one demo module. Measure that module before deciding
whether to split it for performance.

## Target and scope

- A lesson owns its geometry, teaching code, state, inputs, controls and
  instructions. The graphics calls remain visible in the scene. Native Rust
  and Rust/Wasm reuse one scene implementation. TypeScript implements the
  lesson independently through `@degu-gfx/core`. Share lesson data and WGSL
  where applicable.
- The native host owns window creation, platform events, redraw scheduling and
  view lifetime. The browser host owns the canvas, mounting, resize, frame
  scheduling, page lifecycle and error display. A selected lesson decides
  how to interpret its inputs and whether it needs another frame.
- A runtime catalog owns lesson identity and discovery. Rust and TypeScript
  registries resolve stable keys to mounts. A web panel belongs to its lesson
  and serves both browser clients through lesson-specific bindings.
- Preserve the current Cargo launcher, existing semantic keys and direct
  gallery and standalone links. Keep the eight current gallery lessons
  runnable in their existing clients. 005 Isolated consumers keeps its
  separate project and setup instructions. The renderer, public packages and
  graphics roadmap are outside this refactor.
- Use the current Cargo and Vite projects. Step 5.5 records the optional
  direct Cargo example target and the conditions for trying it.
  Individual Wasm binaries and a configurable UI framework are outside the
  initial design.

## Execution plan

### 1. Catalog and lookup

Create `demos/shared/catalog.json` with the existing runnable scene keys,
roadmap step, title, topic or tags, client availability and a short lesson
description or shared criterion. Derive discovery and order from that data.
Keep executable loaders in explicit registries. Start with the gallery scene
list and title or navigation metadata. Keep its current links and layout
during this step. Add registry checks as each client switches to the catalog.

**Verify** · Catalog keys and step IDs are unique and agree with the roadmap
for runnable lessons. Every catalog entry resolves in its advertised clients
as their registries are connected. Existing `scene` and `mode` links still
select the same lesson. An omitted key retains the default path.

**Result** · The [catalog](../../demos/shared/catalog.json) supplies the
gallery's lesson list, link labels and order. The
[TypeScript registry](../../apps/gallery/typescript-scenes.mjs) uses lazy
imports, with one loader shared by Indexed quad and Triangle edges. The
[catalog tests](../../apps/gallery/test/catalog.test.mjs) check roadmap
metadata, current direct links in both browser modes and TypeScript loader
coverage. The native and Rust/Wasm registries are scheduled for steps 2 and 3.

### 2. Native host and lesson ownership

Use Surface clear and Local and world axes to establish the narrow host
interface, then migrate the remaining native lessons. Move scene titles,
shortcuts, input interpretation and redraw decisions out of `native.rs`.
Keep platform event dispatch, resize, presentation and shutdown in the host.
Resolve scene keys at one native registry. Preserve the Cargo command and the
current default. Use the animated Pivot and Four clocks lessons to check
that the interface covers the existing timing needs.

**Verify** · All existing native keys resolve to their lessons. Compare
startup settings, input routing, resize and minimize or restore with the
existing checklists. Static lessons draw on demand. Animated lessons retain
pause and resume behavior and recover cleanly from a suspended surface.

**Result** · The [native host](../../demos/rust/src/native.rs) dispatches
keys to the mounted lesson and handles window lifetime, resize and frame
timing. Lesson modules declare their entry and decide whether to draw on
demand, keep animating or hold a paused frame. The
[native registry](../../demos/rust/src/native/registry.rs) resolves all
catalog entries advertised for native Rust. Omitted and unknown keys retain
the Surface clear fallback. Automated checks cover catalog coverage, extent
overrides and animation recovery. For the manual regression, use the
[existing lesson checklists](../../demos/README.md#scene-keys-and-checklists)
with the native launcher. Include the size controls in Surface clear,
the arrows and axis toggles in Local and world axes, and pause, minimize
and restore in Pivot and Four clocks.

### 3. Browser host and two pilot lessons

Extract the common browser lifecycle from `surface-controls.mjs`. Keep a
shared mount, draw, resize and disposal path for both browser clients. Use
Surface clear and Local and world axes to move panel markup, instructions,
input binding and lesson methods into lesson-owned modules. Put Wasm scene
selection behind a key-based mount or registry in the demo crate. Keep
lesson-specific Wasm conversions with their lesson adapters, visible to the
lesson panel. Preserve the standalone page and direct query links. Use a
temporary adapter for the other lessons while migrating them.

**Verify** · Both pilots mount via direct URLs, including the standalone
Rust/Wasm page. Check browser focus, redraw on demand, zero-size recovery,
missing WebGPU, and release of resources and event listeners on navigation.
Compare the graphics submissions from Rust/Wasm and TypeScript separately
from the DOM and lifecycle tests.

**Result** · The [canvas host](../../demos/rust/web/canvas-host.mjs)
owns mount, resize, frame scheduling and disposal, including a mount that
finishes after navigation. Both pages use the
[browser page entry](../../demos/rust/web/demo-page.mjs). The
[Surface clear](../../demos/rust/web/lessons/surface-clear.mjs) and
[Local and world axes](../../demos/rust/web/lessons/local-world-axes.mjs)
modules own their control markup and Rust/Wasm adapters. The
[key-based Wasm entry](../../demos/rust/src/browser.rs) initially mounted
both pilots alongside the temporary adapter for the other six lessons.
[Browser lifecycle tests](../../apps/gallery/test/canvas-host.test.mjs)
cover direct standalone links, surface restoration and page lifecycle.
[Graphics tests](../../apps/gallery/test/indexed-mesh.test.mjs)
compare the pilots on simulated WebGPU separately. The developer confirmed
the interactive comparison in both gallery clients and the standalone
Rust/Wasm page using the
[Surface clear](../../demos/README.md#surface-clear) and
[Local and world axes](../../demos/README.md#local-and-world-axes) checklists.

### 4. Migrate the remaining browser lessons

Register each remaining scene with its lesson module and move its panel and
instructions alongside it. Keep the Indexed quad and Triangle edges keys and
their shared implementation. Preserve the legacy zero-size controls where
already documented. Keep TypeScript imports lazy. Exercise both static and
animated scenes during migration. Retire the temporary adapters, global
scene-specific branches and duplicate control markup once every lesson uses
the common host.

**Verify** · Every supported key mounts from the gallery and the existing
Rust/Wasm standalone path where applicable. Changing client preserves the
selected key. Existing geometry, display, timing, focus and validation
regressions still pass. A second mount starts fresh, and leaving an animated
lesson stops its frame loop.

**Result** · The [browser registry](../../demos/rust/web/demo-page.mjs)
loads a panel per lesson, with one module for Indexed quad and Triangle
edges. The [Wasm registry](../../demos/rust/src/browser.rs) mounts a fresh
instance using the Rust adapter beside each lesson. Both browser pages
use the same panels and canvas host. The gallery still loads the selected
TypeScript scene on demand. The shared Render size selector is available in
Surface clear, RGB triangle, Indexed quad and Triangle edges.
[Simulated WebGPU tests](../../apps/gallery/test/indexed-mesh.test.mjs)
exercise all eight keys from both gallery modes and the standalone page.
They check zero-width suspension, initial state on reopening, and frame
cancellation in Pivot and Four clocks. The developer confirmed the
[interactive browser regression](../../demos/README.md#browser-host-regression).

### 5. Gallery navigation and lesson layout

Use the catalog for a searchable index grouped by topic. Search by title,
roadmap number or topic. Give each entry a short description. A direct URL
opens a lesson view with the canvas, its own controls and instructions,
a link back to the index, Previous and Next links, and a Rust/Wasm or
TypeScript selector. Preserve the lesson when switching clients. Keep the
canvas prominent, with controls beside it on wider screens and below it on
narrower ones. Make loading, empty search, missing WebGPU and mount errors
easy to distinguish.

**Verify** · Check search, topic navigation, empty results, direct links,
client switching and browser back or forward. Check the build at its
deployment base. Include keyboard navigation, visible focus, small screens
and use of the canvas controls in the developer's manual checklist.

**Result** · The [gallery](../../apps/gallery/index.html) opens to an index
grouped by topic. Search state and topic filters are reflected in the URL.
Existing `scene` and `mode` links still open lessons directly. Each lesson
links to the index and its neighbors in roadmap order. The client links keep
the selected lesson. The canvas and lesson controls sit side by side at
wide widths and stack at narrow widths. The
[gallery tests](../../apps/gallery/test/catalog.test.mjs) cover filters,
empty results, links and production asset paths from a deployment subpath.
The [interactive gallery checks](../../demos/README.md#gallery-navigation-regression)
are pending.

### 5.5. Group Rust lessons and isolate shared geometry

The Rust lessons currently pair a file such as `scenes/planar_primitives.rs`
with `scenes/planar_primitives/browser.rs`. Open one directory to find the
whole Rust implementation. Move each of the seven existing scene modules
into its own `scenes/<snake_case>/` directory, using `mod.rs` for the
shared scene and its native entry and `browser.rs` for its Wasm bindings.
Indexed quad and Triangle edges share one implementation and one directory.
Keep `scenes/<snake_case>.rs` available for a future lesson that actually
fits in one file. For example:

```text
demos/rust/src/scenes/planar_primitives/
  mod.rs        Shared Rust scene and native entry
  browser.rs    Rust/Wasm bindings
```

Keep Rust module paths such as `scenes::planar_primitives` and public
`kebab-case` keys such as `planar-primitives`. The key stays the same in
`cargo run --locked -p degu-demos -- planar-primitives`, the gallery and
standalone URLs, and the catalog. Adjust source-relative asset references
such as `include_str!` for the new directory depth. Keep shared lesson
data and WGSL in their existing shared location.

Before this step, Pivot imported `QuadData` from Indexed quad. Move the
reusable quad data loader and mesh construction into a neutral module under
the Rust demo crate. Have both lessons import it there. Keep each lesson's
setup, controls, validation exercises and behavior in its own module. Keep
the existing shared quad JSON for both languages.

**Optional Cargo pilot** · If a separate source entry is useful, add one
thin Cargo example for Planar primitives. It should call the existing
native entry, scene and window host. Keep the regular launcher as the main
path. Verify `cargo run --locked -p degu-demos --example planar-primitives`
if the pilot lands, and record in step 6 whether the repository offers this
entry. Additional per-lesson targets remain a follow-up choice.

**Verify** · Build native Rust and Rust/Wasm, regenerate the demo bindings
and run Rust and browser regressions. Confirm all eight catalog keys still
resolve in their clients. Check that Pivot still imports the shared quad
helper and behaves as before, and that Indexed quad and Triangle edges
retain their original controls and indexed drawing. Check that the moved
Rust modules can load their shared assets in both targets. Use the existing
[lesson checklists](../../demos/README.md#scene-keys-and-checklists) for
interactive regression.

**Result** ? The seven scene directories now contain both `mod.rs` and
`browser.rs`. [Pivot](../../demos/rust/src/scenes/pivot/mod.rs) and
[Indexed quad](../../demos/rust/src/scenes/indexed_quad/mod.rs) use the
[shared Rust quad helper](../../demos/rust/src/quad_geometry.rs).
The standard launcher remains the sole native command entry. The optional
Cargo example was omitted because the existing launcher already selects
Planar primitives by its catalog key.

### 6. Document the new authoring path and close the refactor

Update the [repository architecture](../architecture/repository.md) and
the [example index](../../demos/README.md) with the implemented layout and an
authoring checklist. Use Planar primitives as a concrete example of a
public `kebab-case` key, its Rust `snake_case` directory with `mod.rs` and
`browser.rs`, its independent TypeScript scene and its shared browser panel.
Explain when a single Rust file is enough, where reusable demo helpers and
shared JSON or WGSL belong, and how lessons such as Pivot and Indexed quad
can share a helper without importing each other's scene. Show where to
register a lesson in the catalog and in each client's applicable registry,
and where to put launch instructions and tests. Document the standard
native command, direct browser URLs and any Cargo example entry that lands
in step 5.5. Explain which behavior belongs to the scene or panel and which
lifecycle work belongs to the host. Link to the checklist from
[`AGENTS.md`](../../AGENTS.md). Update the
[setup guide](../development/setup.md) and root [README](../../README.md) for
the actual entry points, and the
[verification guide](../development/testing.md) for any new shared checks.
Record the resulting architectural decision and update
[`docs/status.md`](../status.md) with observed evidence and outstanding
manual checks.

**Verify** · Walk through adding a representative lesson for the three
clients using the documented files and registries. Trace the key from
the catalog and launch commands to the mounts. Trace a new control from the
lesson panel to the selected client. The walkthrough should need neither a
scene-specific branch in the shared hosts nor duplicate metadata or control
markup in the pages. Run applicable native and Wasm builds, Rust
tests, formatting and Clippy, TypeScript checks, web regressions and the
production gallery build. Run GPU readbacks where draw behavior is affected.
Hand off interactive verification for all three clients separately.

**Result** · The [authoring checklist](../../demos/README.md#add-a-lesson)
follows Planar primitives from the catalog and launch keys to the native
entry, Wasm adapter and TypeScript mount. The control walkthrough uses the
shared panel and the existing scene update methods. The
[architecture decision](../decisions/README.md#adr-010--shared-demo-hosts-and-lesson-owned-controls)
records the host and lesson boundaries. The
[status record](../status.md) tracks automated evidence and pending
interactive checks.

The planned order is **1 → 2 → 3 → 4 → 5 → 5.5 → 6**. Steps 2 and 3 both use
the catalog and can be reviewed independently. Step 5 uses the catalog and
the common browser host. Step 6 documents the layout and launch paths that
land in step 5.5. The main regression risks are stale browser event
listeners or frame callbacks, a changed input or frame policy, and broken
existing links. Keep pilot tests and existing lesson checks runnable during
the migration.
