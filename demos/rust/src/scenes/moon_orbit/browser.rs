use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::Lesson;

#[wasm_bindgen]
pub struct BrowserMoonOrbit {
    view: View,
    lesson: Lesson,
}

impl BrowserMoonOrbit {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserMoonOrbit {
    pub fn set_rotation(&mut self, rotation: f64) -> Result<bool, JsError> {
        Ok(self.lesson.scene.set_rotation(rotation)?)
    }

    pub fn set_scale(&mut self, scale: f64) -> Result<bool, JsError> {
        Ok(self.lesson.scene.set_scale(scale)?)
    }

    pub fn set_paused(&mut self, paused: bool) {
        self.lesson.scene.set_paused(paused);
    }

    pub fn reset(&mut self) -> Result<(), JsError> {
        self.lesson.scene.reset()?;
        Ok(())
    }

    pub fn readout(&self) -> Result<String, JsError> {
        Ok(serde_json::to_string(&self.lesson.scene.readout()?)?)
    }

    pub fn draw(&mut self, width: u32, height: u32, elapsed: f64) -> Result<(), JsError> {
        self.view.resize(width, height);
        let size = self.view.drawable_size();
        self.lesson.prepare(&mut self.view, size, elapsed)?;
        self.view.draw(|| {}).map_err(Into::into)
    }
}
