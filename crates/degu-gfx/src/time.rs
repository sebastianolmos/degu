/// How an application divides host-supplied elapsed time into simulation steps.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum StepMode {
    #[default]
    Delta,
    Fixed,
}

/// Run `count` simulation updates, each advancing by `seconds`.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct TimeSteps {
    pub count: u32,
    pub seconds: f64,
}

/// A manually driven simulation clock. It owns no host loop or view.
#[derive(Debug, Default)]
pub struct TimeStepper {
    mode: StepMode,
    paused: bool,
    remainder: f64,
}

impl TimeStepper {
    /// Fixed steps advance by 1/60 second.
    pub const FIXED_SECONDS: f64 = 1.0 / 60.0;
    /// Discard elapsed time beyond this limit on each advance.
    pub const MAX_ELAPSED_SECONDS: f64 = 0.1;

    /// Change mode and discard any partial step. Setting the same mode is a no-op.
    pub fn set_mode(&mut self, mode: StepMode) {
        if self.mode != mode {
            self.mode = mode;
            self.reset();
        }
    }

    /// Pause or resume updates and discard any partial step on a transition.
    pub fn set_paused(&mut self, paused: bool) {
        if self.paused != paused {
            self.paused = paused;
            self.reset();
        }
    }

    /// Discard a partial step after a clock discontinuity. The host rebaselines its timestamp.
    pub fn reset(&mut self) {
        self.remainder = 0.0;
    }

    /// Accept elapsed seconds from the host. Paused, nonpositive and nonfinite
    /// samples yield no steps. A long sample contributes at most 100 ms.
    pub fn advance(&mut self, elapsed: f64) -> TimeSteps {
        if self.paused || !elapsed.is_finite() || elapsed <= 0.0 {
            return TimeSteps::default();
        }
        let elapsed = elapsed.min(Self::MAX_ELAPSED_SECONDS);
        match self.mode {
            StepMode::Delta => TimeSteps {
                count: 1,
                seconds: elapsed,
            },
            StepMode::Fixed => {
                let total = self.remainder + elapsed;
                // Avoid losing a step to rounding at boundaries in host timestamp samples.
                let count = ((total + 1e-12) / Self::FIXED_SECONDS).floor() as u32;
                self.remainder = (total - f64::from(count) * Self::FIXED_SECONDS).max(0.0);
                TimeSteps {
                    count,
                    seconds: Self::FIXED_SECONDS,
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixed_time_survives_small_samples_and_discards_gaps_and_paused_time() {
        let mut clock = TimeStepper::default();
        let half = TimeStepper::FIXED_SECONDS / 2.0;
        assert_eq!(
            clock.advance(half),
            TimeSteps {
                count: 1,
                seconds: half
            }
        );
        clock.set_mode(StepMode::Fixed);
        assert_eq!(clock.advance(half).count, 0);
        clock.set_mode(StepMode::Fixed);
        for invalid in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert_eq!(clock.advance(invalid).count, 0);
        }
        assert_eq!(clock.advance(half).count, 1);
        assert_eq!(clock.advance(half).count, 0);
        clock.set_paused(true);
        assert_eq!(clock.advance(100.0).count, 0);
        clock.set_paused(false);
        assert_eq!(clock.advance(half).count, 0);
        clock.reset();
        assert_eq!(clock.advance(half).count, 0);
        assert_eq!(clock.advance(100.0).count, 6);
        assert_eq!(clock.advance(half).count, 1);
        clock.advance(half);
        clock.set_mode(StepMode::Delta);
        assert_eq!(
            clock.advance(100.0).seconds,
            TimeStepper::MAX_ELAPSED_SECONDS
        );
        clock.set_mode(StepMode::Fixed);
        assert_eq!(clock.advance(half).count, 0);
    }
}
