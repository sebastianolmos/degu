//! Drive simulation with host time and draw the latest pose at a separate rate.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use std::f64::consts::TAU;

use degu_gfx::{PlacementId, StepMode, TimeStepper, Transform2d, View, ViewError};

use super::four_clocks::{ClockMesh, clock_face, color, data};

#[derive(Default)]
struct Metrics {
    seconds: f64,
    steps: u32,
    draws: u32,
    pending_steps: u32,
    steps_last_draw: u32,
    steps_per_second: f64,
    fps: f64,
}

impl Metrics {
    fn record(&mut self, elapsed: f64, steps: u32, draw: bool) {
        self.seconds += elapsed;
        self.steps += steps;
        self.pending_steps += steps;
        if draw {
            self.draws += u32::from(elapsed > 0.0);
            self.steps_last_draw = std::mem::take(&mut self.pending_steps);
        }
        if self.seconds >= 1.0 - 1e-9 {
            self.steps_per_second = f64::from(self.steps) / self.seconds;
            self.fps = f64::from(self.draws) / self.seconds;
            self.seconds = 0.0;
            self.steps = 0;
            self.draws = 0;
        }
    }
}

#[derive(Default)]
struct Timing {
    clock: TimeStepper,
    fixed: bool,
    paused: bool,
    restart_update: bool,
    draw_rate: u32,
    until_draw: f64,
    phase: f64,
    metrics: Metrics,
}

impl Timing {
    fn set_fixed(&mut self, fixed: bool) {
        if self.fixed != fixed {
            self.fixed = fixed;
            self.clock.set_mode(if fixed {
                StepMode::Fixed
            } else {
                StepMode::Delta
            });
            self.restart_update = true;
        }
    }

    fn set_paused(&mut self, paused: bool) {
        if self.paused != paused {
            self.paused = paused;
            self.clock.set_paused(paused);
            self.restart_update = true;
            self.metrics.pending_steps = 0;
            self.metrics.steps = 0;
            self.metrics.steps_per_second = 0.0;
        }
    }

    fn set_draw_rate(&mut self, rate: u32) {
        if self.draw_rate != rate {
            self.draw_rate = rate;
            self.until_draw = 0.0;
        }
    }

    fn reset(&mut self) {
        self.clock.reset();
        self.restart_update = true;
        self.until_draw = 0.0;
        self.metrics = Metrics::default();
    }

    fn tick(&mut self, elapsed: f64) -> bool {
        let steps = self
            .clock
            .advance(if std::mem::take(&mut self.restart_update) {
                0.0
            } else {
                elapsed
            });
        for _ in 0..steps.count {
            self.phase = (self.phase - steps.seconds * TAU / 4.0).rem_euclid(TAU);
        }

        let draw = if self.draw_rate == 0 {
            true
        } else {
            if self.until_draw != 0.0 {
                self.until_draw -= elapsed;
            }
            if self.until_draw <= 1e-9 {
                let period = 1.0 / f64::from(self.draw_rate);
                self.until_draw = period - (-self.until_draw).max(0.0) % period;
                true
            } else {
                false
            }
        };
        self.metrics.record(elapsed, steps.count, draw);
        draw
    }

    fn feedback(&self) -> String {
        let metrics = &self.metrics;
        let interval = if metrics.fps > 0.0 {
            format!("{:.1} ms/draw", 1000.0 / metrics.fps)
        } else {
            "— ms/draw".into()
        };
        format!(
            "{:.1} steps/s · {:.1} FPS · {} · {} steps last draw",
            metrics.steps_per_second, metrics.fps, interval, metrics.steps_last_draw,
        )
    }
}

struct IndependentClocks {
    timing: Timing,
    face: PlacementId,
    hand: PlacementId,
}

impl IndependentClocks {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = data();
        let background = &data["background"];
        view.set_clear_color(std::array::from_fn(|i| background[i].as_f64().unwrap()))?;
        let rim = color(&data["rims"][0]);
        let face = view.register_mesh(clock_face(&data, rim)?.finish()?)?;
        let mut hand = ClockMesh::default();
        hand.polygon(&data["minute"]["outline"], 0.0, rim);
        let hand = view.register_mesh(hand.finish()?)?;
        Ok(Self {
            timing: Timing::default(),
            face: view.add_placement(face, Transform2d::IDENTITY)?,
            hand: view.add_placement(hand, Transform2d::IDENTITY)?,
        })
    }

    fn prepare_draw(&self, view: &mut View, [width, height]: [u32; 2]) -> Result<(), ViewError> {
        let side = width.min(height) as f32;
        let fit = Transform2d::from_columns([
            [2.5 * side / width as f32, 0.0],
            [0.0, 2.5 * side / height as f32],
            [0.0, 0.0],
        ]);
        view.set_placement_transform_2d(self.face, fit)?;
        view.set_placement_transform_2d(
            self.hand,
            Transform2d::from_rotation(self.timing.phase as f32).then(fit),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lowering_draw_rate_preserves_fixed_steps_and_pause_preserves_pose() {
        let mut timing = Timing::default();
        timing.set_fixed(true);
        timing.set_draw_rate(15);
        assert!(timing.tick(0.0));
        let draw_count = (0..60).filter(|_| timing.tick(1.0 / 60.0)).count();
        assert_eq!(draw_count, 15);
        assert_eq!(timing.metrics.steps_last_draw, 4);
        assert_eq!(
            timing.feedback(),
            "60.0 steps/s · 15.0 FPS · 66.7 ms/draw · 4 steps last draw"
        );
        assert!((timing.phase - 3.0 * TAU / 4.0).abs() < 1e-12);

        timing.set_paused(true);
        let paused = timing.phase;
        timing.set_fixed(false);
        timing.set_draw_rate(30);
        assert!(timing.tick(1.0 / 60.0));
        assert_eq!(timing.phase, paused);
        assert_eq!(timing.metrics.steps_last_draw, 0);
        timing.set_paused(false);
        timing.reset();
        assert!(timing.tick(0.0));
        assert_eq!(timing.phase, paused);
        timing.tick(1.0 / 60.0);
        assert!(timing.phase < paused);
    }
}
