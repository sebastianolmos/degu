use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::IndependentClocks;

#[wasm_bindgen]
pub struct BrowserIndependentClocks {
    lesson: IndependentClocks,
    view: View,
}

impl BrowserIndependentClocks {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = IndependentClocks::new(&mut view)?;
        Ok(Self { lesson, view })
    }
}

#[wasm_bindgen]
impl BrowserIndependentClocks {
    pub fn set_fixed(&mut self, fixed: bool) {
        self.lesson.timing.set_fixed(fixed);
    }

    pub fn set_paused(&mut self, paused: bool) {
        self.lesson.timing.set_paused(paused);
    }

    pub fn set_draw_rate(&mut self, rate: u32) {
        self.lesson.timing.set_draw_rate(rate);
    }

    pub fn reset_timing(&mut self) {
        self.lesson.timing.reset();
    }

    pub fn tick(&mut self, width: u32, height: u32, seconds: f64) -> Result<String, JsError> {
        self.view.resize(width, height);
        if width == 0 || height == 0 {
            self.reset_timing();
        } else if self.lesson.timing.tick(seconds) {
            let size = self.view.drawable_size();
            self.lesson.prepare_draw(&mut self.view, size)?;
            self.view.draw(|| {})?;
        }
        Ok(self.lesson.timing.feedback())
    }
}
