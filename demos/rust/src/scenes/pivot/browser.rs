use super::PivotDemo;
use degu_gfx::{TriangleDisplay, View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserPivot {
    view: View,
    lesson: PivotDemo,
}

impl BrowserPivot {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = PivotDemo::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserPivot {
    pub fn move_pivot(&mut self, x: i8, y: i8) {
        self.lesson.move_by(x, y);
    }

    pub fn set_pivot_paused(&mut self, paused: bool) {
        self.lesson.paused = paused;
    }

    pub fn set_pivot_translate_first(&mut self, translate_first: bool) {
        self.lesson.translate_first = translate_first;
    }

    pub fn set_pivot_lines(&mut self, lines: bool) {
        self.lesson.display = if lines {
            TriangleDisplay::Lines
        } else {
            TriangleDisplay::Fill
        };
    }

    pub fn draw(&mut self, width: u32, height: u32, seconds: f32) -> Result<(), JsError> {
        if width != 0 && height != 0 {
            self.lesson.advance(seconds);
        }
        self.lesson.apply(&mut self.view)?;
        self.view.resize(width, height);
        self.view.draw(|| {}).map_err(Into::into)
    }
}
