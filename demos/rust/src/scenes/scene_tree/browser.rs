use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::Lesson;

#[wasm_bindgen]
pub struct BrowserSceneTree {
    view: View,
    lesson: Lesson,
}

impl BrowserSceneTree {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserSceneTree {
    pub fn select(&mut self, vehicle: f64, wheel: f64) -> bool {
        if ![0.0, 1.0].contains(&vehicle) || ![0.0, 1.0].contains(&wheel) {
            return false;
        }
        self.lesson.scene.select(vehicle as usize, wheel as usize)
    }

    pub fn set_offset(&mut self, offset: f64) -> Result<bool, JsError> {
        Ok(self.lesson.scene.set_offset(offset)?)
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
