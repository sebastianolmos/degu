use super::{DATA, PlanarDemo, Settings, Shape};
use degu_gfx::{TriangleDisplay, View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserPlanar {
    view: View,
    lesson: PlanarDemo,
}

impl BrowserPlanar {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = PlanarDemo::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserPlanar {
    pub fn controls(&self) -> String {
        DATA.to_owned()
    }

    pub fn set_planar(
        &mut self,
        shape: &str,
        segments: f64,
        size: f64,
        vertex_colors: bool,
        display: &str,
    ) -> Result<String, JsError> {
        let shape = match shape {
            "triangle" => Shape::Triangle,
            "rectangle" => Shape::Rectangle,
            "circle" => Shape::Circle,
            "ring" => Shape::Ring,
            _ => return Err(JsError::new("Expected triangle, rectangle, circle or ring")),
        };
        let display = match display {
            "fill" => TriangleDisplay::Fill,
            "lines" => TriangleDisplay::Lines,
            "overlay" => TriangleDisplay::Overlay,
            _ => return Err(JsError::new("Expected fill, lines or overlay")),
        };
        let [min_segments, max_segments] = self.lesson.segment_bounds();
        let [min_size, max_size] = self.lesson.size_bounds();
        if segments.fract() != 0.0
            || !(f64::from(min_segments)..=f64::from(max_segments)).contains(&segments)
            || size.fract() != 0.0
            || !(f64::from(min_size)..=f64::from(max_size)).contains(&size)
        {
            return Err(JsError::new("Segments or size out of range"));
        }
        self.lesson.update(
            &mut self.view,
            Settings {
                shape,
                segments: segments as u32,
                size: size as u32,
                vertex_colors,
                display,
            },
        )?;
        Ok(self.lesson.readout().to_owned())
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        self.lesson.fit(&mut self.view, width, height)?;
        self.view.draw(|| {}).map_err(Into::into)
    }
}
