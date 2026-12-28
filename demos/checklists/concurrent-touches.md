# Concurrent touches · 025

Launch from the repository root. Build the web modules first if the lesson
artifacts are not current.
[Setup guide](../../docs/development/setup.md#build-the-webassembly-modules)

| Client | Command and link |
|---|---|
| Native Rust | `cargo run --locked -p degu-demos -- concurrent-touches` |
| Gallery Rust/Wasm | `npm run dev` · [Open in Rust/Wasm](http://127.0.0.1:5173/?mode=rust&scene=concurrent-touches) |
| Gallery TypeScript | `npm run dev` · [Open in TypeScript](http://127.0.0.1:5173/?mode=typescript&scene=concurrent-touches) |
| Standalone Rust/Wasm | `python -m http.server 8000 --bind 127.0.0.1 --directory demos/rust/web` · [Open 025](http://127.0.0.1:8000/?scene=concurrent-touches) |

The web lessons need a WebGPU-capable browser and a multitouch device for the
two-finger checks. The canvas is focusable with **Tab**, a click or a touch;
the panel also offers **Focus canvas**.

## Controls

| Control | Result |
|---|---|
| Drag the virtual joystick | The knob follows the effective direction and turns blue while owned. Outside the 6-unit dead zone the marker moves proportionally up to 64 units from its center; releasing or cancelling resets the knob and marker. |
| Hold **Action** with a second finger | The button turns amber and a ring appears around the marker, even while the joystick moves it. Lifting that finger turns the ring off and leaves the joystick working. Lifting or cancelling the joystick leaves the ring on. A cancelled finger must lift and start again. |
| **↑ ↓ ← →** and **Space** | Arrows produce the same maximum offset with normalized diagonals and cancel opposite keys per axis. Arrows take precedence while any arrow is held; releasing them returns control to an active joystick. **Space** holds the same action ring. |
| **Show virtual gamepad** / **M** | Starts shown. Hiding removes the drawing, releases touch captures, resets the touch channel and neutralizes both touch controls. Keyboard movement and **Space** keep working. Showing again starts at rest and requires fresh touches. |
| Mouse on desktop | One mouse contact can drag the joystick or hold Action, including on PC browsers and native Rust. A single mouse cannot hold both controls at once; combine it with the keyboard to test both together (for example, drag the joystick while holding **Space**). Moving the mouse outside the canvas cancels its contact without clearing held keys. |

## Expected results

- The lesson opens with a dark 480 × 270 board, a light marker centered near the
  top at logical `(240, 101)`, and the joystick and action button below. The
  panel shows `Gamepad shown · Joystick idle · Button idle · Direction 0.00, 0.00
  · Action off`.
- The joystick knob and button reflect touch or mouse ownership. The marker and
  ring reflect effective actions from touch/mouse and keyboard. The readout
  updates without announcing every move; only visibility changes are announced.
- On a desktop without touch, the mouse still drags the joystick and holds
  Action as one pointer, and mouse movement never clears held keyboard keys.
- Each contact owns its control until it ends or is cancelled. A third finger
  or a finger that starts outside the controls stays ignored even if it crosses
  them; the gamepad never steals a control until the owner ends.
- The gamepad and collider/board drawing share one camera fit. Resizing, changing
  density, scrolling, switching tabs/windows or reaching a zero-size drawable
  releases held inputs; a restored or shown gamepad responds only to fresh
  presses.

## Manual checks

Record each result by client:

- [x] **Initial scene and focus** — Open each of the four launch routes. Check
      the dark board, centered marker without a ring, blue-neutral joystick and
      green action button, and the initial readout. Press **Tab** to focus the
      canvas, click it, and use **Focus canvas** in the panel. Check the focus
      outline and that the panel control toggles.
- [x] **Joystick and action with two fingers** — On a multitouch WebGPU device,
      drag the joystick and hold **Action** with another finger. Check the knob
      and button active colors, proportional marker movement up to 64 units,
      and the ring around the marker. Move the joystick while holding Action.
      Lift only Action: the ring disappears and the joystick still responds.
      Lift or cancel only the joystick: the marker returns to center and the
      ring stays on. Verify that a cancelled finger must lift and touch again.
- [x] **Mouse on desktop** — In the PC browser routes and native Rust, drag the
      joystick with the mouse and release; hold Action with the mouse and
      release. Hold **Space** or an arrow key while dragging the mouse to check
      that both combine and that leaving the canvas cancels only the mouse
      contact without clearing the keys. Right-click and mouse motion without a
      press should not take control.
- [x] **Keyboard equivalence and precedence** — Hold **→ + Space**, then try
      diagonals with arrows. Check normalized offsets, opposite arrows cancelling
      per axis, arrows overriding a held joystick and releasing them returning
      control to the joystick. Check that **Space** and the touch button drive the
      same ring.
- [x] **Visibility with keyboard held** — Hold **→ + Space** and press **M**.
      The gamepad disappears while the marker stays right and the ring stays on.
      Show it again; it remains at rest. Release the keys separately and check
      the final state. Repeat from the panel checkbox.
- [x] **Hide with touches and fresh presses** — Hold both touch controls, hide
      the gamepad with **Show virtual gamepad** or **M**, and confirm no gamepad
      drawing remains and capturable touches are released. Show it again, move
      an old finger and confirm it does not take control; lift it and start fresh
      touches to verify both controls respond. Try page scroll outside the
      canvas and inside while hidden; `touch-action: none` applies only while
      the visible canvas is active.
- [x] **Lifecycle and native** — Resize wide, tall, odd and zero-size; switch
      window focus and browser tabs; scroll or change density; suspend and
      reopen the page; minimize and restore native Rust. Check framing, title
      and terminal shortcuts in native, and that the panel control/readout stays
      in sync in each web route. Record the device and browser for physical
      multitouch results.

| Client | Result | Notes |
|---|---|---|
| Native Rust | Confirmed | Confirmed by the developer on 2026-12-28, including desktop mouse input. |
| Gallery Rust/Wasm | Confirmed | Confirmed by the developer on 2026-12-28, including two-finger multitouch and desktop mouse input. |
| Gallery TypeScript | Confirmed | Confirmed by the developer on 2026-12-28, including two-finger multitouch and desktop mouse input. |
| Standalone Rust/Wasm | Confirmed | Confirmed by the developer on 2026-12-28, including two-finger multitouch and desktop mouse input. |

## Implementation

The [shared data](../shared/concurrent-touches.json) defines the board, colors,
gamepad instance and marker geometry. The [Rust scene](../rust/src/scenes/concurrent_touches/mod.rs)
and independent [TypeScript scene](../typescript/src/scenes/concurrent-touches.ts)
configure the public virtual gamepad, forward touch changes, combine them with
arrow/Space state, draw the marker and ring as shared placements and keep the
gamepad visible state and readout. The [common panel](../rust/web/lessons/concurrent-touches.mjs)
adapts both clients, the visibility and focus controls, the accessible readout
and the `data-gamepad-visible` style hook. The shared [web host](../rust/web/canvas-input.mjs)
opts in to per-pointer capture only for this panel, routes the primary mouse as
one additional contact on that panel, and resets only the touch channel when
hiding. The native host routes mouse presses and drags through the same touch
channel for this lesson, so mouse input never clears held keyboard keys and
earlier lessons keep their default pointer delivery.

[Rust scene](../rust/src/scenes/concurrent_touches/mod.rs) ·
[TypeScript scene](../typescript/src/scenes/concurrent-touches.ts) ·
[Panel](../rust/web/lessons/concurrent-touches.mjs) ·
[Gamepad contract](../../docs/api/contract.md#virtual-gamepad--025) ·
[Direct-link routes](../../apps/gallery/test/direct-links.test.mjs) ·
[Host input tests](../../apps/gallery/test/input.test.mjs)
