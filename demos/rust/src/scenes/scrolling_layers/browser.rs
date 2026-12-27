use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::{Direction, Lesson};

#[wasm_bindgen]
pub struct BrowserScrollingLayers {
    view: View,
    lesson: Lesson,
}

impl BrowserScrollingLayers {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserScrollingLayers {
    pub fn set_speed(&mut self, speed: f64) -> bool {
        self.lesson.scene.set_speed(speed)
    }

    pub fn set_direction(&mut self, direction: &str) -> bool {
        let Some(direction) = Direction::parse(direction) else {
            return false;
        };
        self.lesson.scene.set_direction(direction)
    }

    pub fn set_paused(&mut self, paused: bool) -> bool {
        self.lesson.scene.set_paused(paused)
    }

    pub fn step_frame(&mut self) -> bool {
        self.lesson.scene.step_frame()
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
        self.lesson
            .prepare(&mut self.view, size, elapsed)
            .map_err(js_error)?;
        self.view.draw(|| {}).map_err(js_error)
    }
}

fn js_error(error: ViewError) -> JsError {
    JsError::new(&error.to_string())
}
