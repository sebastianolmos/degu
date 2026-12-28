# Web integration

## 1. Rust, Wasm and TypeScript

```mermaid
flowchart TD
    Native & RustWeb --> Core[degu-gfx]
    JS --> API[TS facade] --> Glue[wasm-bindgen] --> Bridge[degu-web] --> Core
    Core --> wgpu
    Core -. optional controls .-> egui
```

Follow the [Wasm build guide](../development/setup.md#build-the-webassembly-modules)
to generate the bridge and demo modules. Keep JS glue, Wasm and relative
generated dependencies together in `dist/wasm`. The facade package maintains
its own ESM export `dist/index.js` and declarations `dist/index.d.ts`. Resolve
assets relative to the module and test under a deployment prefix.

```mermaid
flowchart TD
    RustDemo --> Desktop & Browser
    Browser --> A[Demo Wasm]
    TSDemo --> Facade["@degu-gfx/core"] --> B[Bridge Wasm]
    A --> CanvasA[Rust gallery mode]
    B --> CanvasB[TS gallery mode]
```

Each web artifact includes its own compiled core. Load only the selected mode. Do not pass handles across Wasm instances. Importing the facade should not create a view. Share a lazy initialization promise per module instance, permit retry after failure and keep each view's state separate.

Send typed arrays in bulk. State when the source may be reused. Avoid JS calls per vertex and persistent views into growable Wasm memory. Measure before adding shared memory or command batching. Deliver callbacks outside active Rust borrows. On dispose cancel animation requests and unregister input, UI and callbacks. Leave the canvas with the page.

The gallery and standalone Rust/Wasm page share a
[browser page entry](../../demos/rust/web/demo-page.mjs) and a
[canvas host](../../demos/rust/web/canvas-host.mjs). A lesson panel supplies
controls and its frame policy. The host mounts the selected client, converts
canvas dimensions to physical pixels, schedules frames and releases the
mounted lesson and its event listeners on page departure.

A panel can opt in to normalized input with a sink that accepts input events,
converts canvas positions and stages the drawable resize. The canvas host
owns the primary mouse capture and releases it on blur, hide, departure or
mapping changes. It gets a fresh canvas rectangle for each pointer event and
uses the same drawable extent for input and the next draw. The public facade
offers a standalone input state through `createInput()`. Native and Rust/Wasm
consumers use the same Rust state. Each state has the lifetime of its owning
view and remains independent of the graphics context.

A panel can also opt in to the touch channel by returning `touch: true` and a
sink with `pushTouch` and `resetTouches`. Touch pointer starts focus the canvas
and capture each `pointerId` independently, including secondary contacts; a
failed capture leaves other captures untouched. `pointerup` sends a local end,
while `pointercancel`, `lostpointercapture`, pointer exit and leaving the canvas
send only that identifier's cancellation. Blur, visibility and mapping changes
release touch captures without disturbing earlier lessons that do not opt in.
In a touch-enabled panel the primary mouse pointer is routed through the same
channel as one additional contact, so PC users can drag the joystick or hold
Action and mouse movement never cancels held keys through the primary-pointer
path; panels that do not opt in keep the original mouse capture behavior.
When the panel hides the gamepad it calls the host's `releaseTouches`, which
releases only touch and mouse-contact captures and resets only the touch
channel, preserving the keyboard state. The concurrent-touches panel toggles
`data-gamepad-visible` on its canvas so `touch-action: none` applies only to
that visible canvas. Native Rust mirrors the mouse-as-contact mapping for this
lesson through its touch channel without changing earlier lessons.

The gallery lesson layout also exposes an accessible vertical separator to
resize the panel width; the shared textarea highlighter wraps its content to
the available width without horizontal scrolling. See the
[WGSL highlighting specification](wgsl-highlighting.md).

The [page registry](../../demos/rust/web/demo-page.mjs) loads the panel for a
scene key in both gallery modes and standalone Rust/Wasm. Rust mounts the
scene via [`mount_lesson`](../../demos/rust/src/browser.rs) and the panel
adapts its bindings. The [TypeScript registry](../../apps/gallery/typescript-scenes.mjs)
loads the independent scene through the public package. Follow the
[authoring checklist](../../demos/README.md#add-a-lesson) to register a lesson.

## 2. Errors and recovery

Use domain Result values in Rust. Translate once in degu-web and normalize into DeguError extending Error. Synchronous failures throw. Async failures reject. Signal later loop failures through a view channel. Preserve user callback causes and redact credentials. Codes and documented detail fields are stable. Message text can evolve. Reserve panic for internal defects.

See the [public contract](../api/contract.md#1-initialization) for current
errors and their conditions. The families below describe the intended
handling as the API grows. Identifiers for planned operations are provisional.

| Example code family | Required handling |
|---|---|
| GPU_UNAVAILABLE, UNSUPPORTED_FEATURE | Identify operation and missing capability. Allow host fallback. |
| INVALID_INDEX, INVALID_MESH, INVALID_VERTEX_LAYOUT | Report location, expected counts or format and received value. Preserve the previous mesh. |
| STALE_HANDLE, WRONG_OWNER, RESOURCE_IN_USE | Reject before mutation. Name resource kind and operation. |
| SHADER_INVALID | Include label and available location. Keep the last valid pipeline. |
| ASSET_LOAD_FAILED | Identify phase and asset. Allow retry. Use AbortError for intentional web cancellation. |
| DEVICE_LOST | Stop submission and notify once per affected view. |
| VIEW_DISPOSED | Reject later work except repeated disposal. |

```mermaid
flowchart TD
    Edit --> Candidate --> Valid{Valid pipeline?}
    Valid -->|Yes| Activate
    Valid -->|No| Diagnostic --> Keep[Keep prior pipeline]
    Activate & Keep --> Draw
```

## 3. Asynchronous assets

```mermaid
flowchart TD
    File & URL & Memory --> Bytes --> Decode --> Validate --> Upload
```

The host resolves files, fetch or supplied bytes. Decoders remain CPU-testable without a window. Use host-compatible futures without imposing a Tokio runtime. Start with explicit loads in 014 and consumer-selected placeholders. Check dimensions and budgets before large allocations where possible.

```mermaid
flowchart TD
    Result --> Current{Owner, generation and revision valid?}
    Current -->|No| Discard
    Current -->|Yes| PrepareGPU --> Check{Still current and valid?}
    Check -->|Yes| Commit[Swap during update]
    Check -->|No| Keep[Retain previous asset]
```

If request B supersedes A, completion of A cannot overwrite B. Recheck after every await and before mutation. Cancel acquisition when practical. Test reversed completions, corrupt data and disposal during a controlled load. Deduplicate only after evidence of duplication. Include color space and decode options in keys. Even shared source bytes need GPU resources per context.

OFF at 057 reads positions and faces with documented variants. Generate missing normals when appropriate. OBJ/MTL at 059 merges separate indices into complete vertices and preserves groups, maps and relative paths. For complex assets prefer glTF 2.0 or GLB. Use offline FBX conversion with [orientation and parity checks](../conventions.md).
