export type InputPoint = readonly [number, number];

export interface CanvasMetrics {
  /** Top-left of the canvas drawing area in viewport CSS pixels. */
  readonly origin: InputPoint;
  readonly cssSize: InputPoint;
  /** Actual next drawable extent in physical pixels. */
  readonly drawableSize: InputPoint;
}

/** Positions in input events are drawable pixels, with the origin at the top left. */
export type InputEvent =
  | { readonly type: "focus"; readonly focused: boolean }
  | { readonly type: "key"; readonly code: string; readonly down: boolean; readonly repeat: boolean }
  | { readonly type: "pointer-moved"; readonly position: InputPoint }
  | { readonly type: "primary"; readonly down: boolean; readonly position: InputPoint }
  | { readonly type: "pointer-left" }
  | { readonly type: "cancel" };

export interface InputFrame {
  readonly focused: boolean;
  /** Physical codes such as ShiftLeft, ShiftRight and KeyA. */
  readonly heldKeys: readonly string[];
  readonly position: InputPoint | undefined;
  readonly primaryDown: boolean;
  readonly changes: readonly InputEvent[];
}

/** A touch contact transition with a signed 32-bit identifier and drawable-pixel position. */
export type TouchInputEvent =
  | { readonly type: "start"; readonly id: number; readonly position: InputPoint }
  | { readonly type: "move"; readonly id: number; readonly position: InputPoint }
  | { readonly type: "end"; readonly id: number }
  | { readonly type: "cancel"; readonly id: number };

export interface TouchContact {
  readonly id: number;
  readonly position: InputPoint;
}

export interface TouchFrame {
  /** Active contacts ordered by ascending identifier. */
  readonly contacts: readonly TouchContact[];
  readonly changes: readonly TouchInputEvent[];
}

export interface Input {
  /** Apply a host event. Returns true when there is a new change to consume. */
  push(event: InputEvent): boolean;
  /** Discard positions from the old drawable mapping and cancel an active press. */
  resetPointer(): boolean;
  /** Snapshot held state and drain accepted changes in order. */
  read(): InputFrame;
  /** Convert a viewport CSS position to drawable pixels, including points outside the canvas. */
  canvasPosition(client: InputPoint, metrics: CanvasMetrics): InputPoint | undefined;
  dispose(): void;
}

/** Input with an independent multi-contact touch channel. */
export interface TouchInput extends Input {
  /**
   * Apply a host touch event. Returns true when there is a new touch change.
   * Nonfinite positions and non-integer or out-of-range signed 32-bit IDs are
   * rejected before reaching the bridge.
   */
  pushTouch(event: TouchInputEvent): boolean;
  /** Snapshot active contacts and drain accepted touch changes in order. */
  readTouches(): TouchFrame;
  /**
   * Invalidate active contacts and discard queued starts and moves from the old
   * mapping, retaining terminals and appending local cancellations. Keys and
   * the primary pointer are unaffected.
   */
  resetTouches(): boolean;
}
