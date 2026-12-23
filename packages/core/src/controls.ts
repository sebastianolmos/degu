import type { InputEvent } from "./input.js";

/** An opaque tint in sRGB bytes, in red, green, blue order. */
export type ControlColor = readonly [number, number, number];
export type ControlValue = number | ControlColor | boolean;
export type Control = { readonly key: string; readonly label: string } & (
  | { readonly kind: "slider"; readonly min: number; readonly max: number; readonly value: number }
  | { readonly kind: "color"; readonly value: ControlColor }
  | { readonly kind: "checkbox"; readonly value: boolean }
  | { readonly kind: "button" }
);

export type ControlChange =
  | { readonly type: "changed"; readonly key: string; readonly value: ControlValue }
  | { readonly type: "pressed"; readonly key: string };

export interface ControlsUpdate {
  readonly scene: readonly InputEvent[];
  readonly changes: readonly ControlChange[];
}

/** Controls on a view created by createView. The host owns input and scheduling. */
export interface ControlsView {
  /** Replace the optional panel. Pass null to release it. */
  setControlPanel(panel: { readonly title: string; readonly widgets: readonly Control[] } | null): void;
  /** Synchronize a widget without emitting a change. */
  setControlValue(key: string, value: ControlValue): void;
  /** Route normalized drawable-pixel events and drain widget changes before scene update. */
  updateControls(events: readonly InputEvent[], pixelsPerPoint: number): ControlsUpdate;
}

