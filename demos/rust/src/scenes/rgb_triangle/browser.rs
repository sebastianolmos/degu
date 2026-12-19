use super::TriangleDemo;
use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserTriangle {
    view: View,
    lesson: TriangleDemo,
}

impl BrowserTriangle {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = TriangleDemo::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserTriangle {
    pub fn toggle_vertex(&mut self, index: usize) -> Result<(), JsError> {
        if index >= 3 {
            return Err(JsError::new("Expected a vertex index from 0 to 2"));
        }
        self.lesson
            .toggle_vertex(&mut self.view, index)
            .map_err(Into::into)
    }

    pub fn set_explicit(&mut self, explicit: bool) -> Result<(), JsError> {
        self.lesson
            .set_explicit(&mut self.view, explicit)
            .map_err(Into::into)
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        self.view.draw(|| {}).map_err(Into::into)
    }
}
