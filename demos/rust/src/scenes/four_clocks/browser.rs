use super::FourClocksDemo;
use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserClocks {
    view: View,
    lesson: FourClocksDemo,
}

impl BrowserClocks {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = FourClocksDemo::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserClocks {
    pub fn set_clock_paused(&mut self, index: usize, paused: bool) -> Result<(), JsError> {
        self.lesson
            .set_paused(index, paused)
            .ok_or_else(|| JsError::new("Expected a clock index from 0 to 3"))
    }

    pub fn set_clock_lines(&mut self, lines: bool) {
        self.lesson.lines = lines;
    }

    pub fn draw(&mut self, width: u32, height: u32, seconds: f32) -> Result<(), JsError> {
        self.lesson.apply(&mut self.view, width, height, seconds)?;
        self.view.resize(width, height);
        self.view.draw(|| {}).map_err(Into::into)
    }
}
