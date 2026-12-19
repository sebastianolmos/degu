use super::ClearDemo;
use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserClear {
    view: View,
    lesson: ClearDemo,
}

impl BrowserClear {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = ClearDemo::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserClear {
    pub fn toggle_color(&mut self) -> Result<(), JsError> {
        self.lesson.toggle_color(&mut self.view).map_err(Into::into)
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        self.view.draw(|| {}).map_err(Into::into)
    }
}
