use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::Lesson;

#[wasm_bindgen]
pub struct BrowserWaterOnAQuad {
    view: View,
    lesson: Lesson,
}

impl BrowserWaterOnAQuad {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserWaterOnAQuad {
    pub fn set_x_strength(&mut self, value: f64) -> bool {
        self.lesson.scene.set_x_strength(value)
    }

    pub fn set_y_strength(&mut self, value: f64) -> bool {
        self.lesson.scene.set_y_strength(value)
    }

    pub fn set_x_speed(&mut self, value: f64) -> bool {
        self.lesson.scene.set_x_speed(value)
    }

    pub fn set_y_speed(&mut self, value: f64) -> bool {
        self.lesson.scene.set_y_speed(value)
    }

    pub fn set_noise_enabled(&mut self, enabled: bool) {
        self.lesson.scene.set_noise_enabled(enabled);
    }

    pub fn set_paused(&mut self, paused: bool) {
        self.lesson.scene.set_paused(paused);
    }

    pub fn reset(&mut self) {
        self.lesson.scene.reset();
    }

    pub fn reset_timing(&mut self) {
        self.lesson.scene.reset_timing();
    }

    pub fn readout(&self) -> Result<String, JsError> {
        Ok(serde_json::to_string(&self.lesson.scene.readout())?)
    }

    pub fn draw(&mut self, width: u32, height: u32, elapsed: f64) -> Result<(), JsError> {
        self.view.resize(width, height);
        let size = self.view.drawable_size();
        self.lesson.prepare(&mut self.view, size, elapsed)?;
        self.view.draw(|| {}).map_err(Into::into)
    }
}
