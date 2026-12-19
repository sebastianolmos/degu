use super::QuadDemo;
use degu_gfx::{TriangleDisplay, View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserQuad {
    view: View,
    lesson: QuadDemo,
}

impl BrowserQuad {
    pub(crate) fn new(mut view: View, show_edges: bool) -> Result<Self, ViewError> {
        let lesson = QuadDemo::new(&mut view, show_edges)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserQuad {
    pub fn set_quad_geometry(&mut self, explicit: bool, alternate: bool) -> Result<(), JsError> {
        self.lesson
            .set_geometry(&mut self.view, explicit, alternate)
            .map_err(Into::into)
    }

    pub fn try_invalid_index(&mut self) -> Result<String, JsError> {
        self.lesson
            .try_invalid_index(&mut self.view)
            .map_err(Into::into)
    }

    pub fn set_triangle_display(&mut self, display: &str) -> Result<(), JsError> {
        if self.lesson.display.is_none() {
            return Err(JsError::new("The triangle edges scene is not active"));
        }
        let display = match display {
            "fill" => TriangleDisplay::Fill,
            "lines" => TriangleDisplay::Lines,
            "overlay" => TriangleDisplay::Overlay,
            _ => return Err(JsError::new("Expected fill, lines or overlay")),
        };
        self.lesson.set_display(&mut self.view, display);
        Ok(())
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        self.view.draw(|| {}).map_err(Into::into)
    }
}
