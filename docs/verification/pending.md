# Open manual checks

Use the [launch guide](../development/setup.md) and the linked checklist. Record explicit results in [status](../status.md) or linked evidence, then remove the confirmed item. Keep unresolved failures with their smallest reproduction.

| Step | Client | Action and expected outcome |
|---|---|---|
| Host refactor | Native Rust | Run the [native host regression](../planning/demo-hosts-and-gallery.md#2-native-host-and-lesson-ownership) and [lesson checks](../../demos/README.md#scene-keys-and-checklists), especially Indexed quad, Triangle edges and Pivot. Verify dispatch, controls, resize and cleanup. |
| Host refactor | Rust/Wasm and TypeScript | Repeat the [lessons](../../demos/README.md#scene-keys-and-checklists) and [browser host checks](../../demos/README.md#browser-host-regression) in both gallery modes and standalone Rust/Wasm. Confirm [gallery navigation](../../demos/README.md#gallery-navigation-regression) and remounting. The developer confirmed the step 4 browser pass. |
| 011 | Native Rust, Rust/Wasm and TypeScript | Recheck [grid visibility](../../demos/README.md#orthographic-view) at low zoom and on short surfaces after the stroke fix. Interior grid lines should remain visible. The original interactions were confirmed. |
| 012 | Native Rust, Rust/Wasm gallery and standalone, TypeScript | Check [inspector](../../demos/README.md#minimal-inspector) text legibility, placement, tint, wireframe, drag capture, recovery and reset after bundling the fonts. |
| 013 | Native Rust | Check the added [read-only panel](../../demos/README.md#independent-clocks) against the title metrics, resize for legibility and confirm keyboard shortcuts after clicking the panel. The original lesson was confirmed. |
| 022 | Native Rust, gallery Rust/Wasm and TypeScript, standalone Rust/Wasm | Complete the [Scrolling layers checklist](../../demos/checklists/scrolling-layers.md): initial overlaps, 0.5×/1×/2× speeds and 1:3:6 ratio, 6 fps atlas cadence, direction reversal and seam wraps at 2× in both directions, pause and exact 1/60 s steps, Reset, wide/tall/odd/density framing with fixed indicators and clean margins, zero-size, minimize/visibility and remount, plus the TypeScript failure checks. |
