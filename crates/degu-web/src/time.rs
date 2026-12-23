use degu_gfx::{StepMode, TimeStepper};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserTimeStepper(TimeStepper);

#[wasm_bindgen]
impl BrowserTimeStepper {
    pub fn create() -> Self {
        Self(TimeStepper::default())
    }

    pub fn set_fixed(&mut self, fixed: bool) {
        self.0.set_mode(if fixed {
            StepMode::Fixed
        } else {
            StepMode::Delta
        });
    }

    pub fn set_paused(&mut self, paused: bool) {
        self.0.set_paused(paused);
    }

    pub fn reset(&mut self) {
        self.0.reset();
    }

    pub fn advance(&mut self, elapsed: f64) -> Vec<f64> {
        let steps = self.0.advance(elapsed);
        vec![f64::from(steps.count), steps.seconds]
    }
}
