export type StepMode = "delta" | "fixed";

export interface TimeSteps {
  readonly count: number;
  readonly seconds: number;
}

/** A simulation clock driven by elapsed seconds supplied by the caller. */
export interface TimeStepper {
  setMode(mode: StepMode): void;
  setPaused(paused: boolean): void;
  /** Discard a partial step after a timing discontinuity. Rebaseline the host separately. */
  reset(): void;
  advance(elapsed: number): TimeSteps;
  dispose(): void;
}
