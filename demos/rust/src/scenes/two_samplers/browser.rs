use degu_gfx::{CanvasMetrics, InputEvent, View, ViewError};
use wasm_bindgen::prelude::*;

use super::{Lesson, Mode};

#[wasm_bindgen]
pub struct BrowserTwoSamplers {
    view: View,
    lesson: Lesson,
}

impl BrowserTwoSamplers {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserTwoSamplers {
    pub fn resize(&mut self, width: u32, height: u32) -> Vec<u32> {
        self.view.resize(width, height);
        self.view.drawable_size().to_vec()
    }

    pub fn canvas_position(
        &self,
        client: &[f64],
        origin: &[f64],
        css_size: &[f64],
    ) -> Option<Vec<f64>> {
        CanvasMetrics {
            origin: origin.try_into().ok()?,
            css_size: css_size.try_into().ok()?,
            drawable_size: self.view.drawable_size(),
        }
        .position(client.try_into().ok()?)
        .map(|point| point.to_vec())
    }

    pub fn focus(&mut self, focused: bool) {
        self.lesson.scene.input.push(InputEvent::Focus(focused));
    }

    pub fn key(&mut self, code: String, down: bool, repeat: bool) {
        self.lesson
            .scene
            .input
            .push(InputEvent::Key { code, down, repeat });
    }

    pub fn move_pointer(&mut self, x: f64, y: f64) {
        self.lesson
            .scene
            .input
            .push(InputEvent::PointerMoved([x, y]));
    }

    pub fn primary(&mut self, down: bool, x: f64, y: f64) {
        self.lesson.scene.input.push(InputEvent::Primary {
            down,
            position: [x, y],
        });
    }

    pub fn pointer_left(&mut self) {
        self.lesson.scene.input.push(InputEvent::PointerLeft);
    }

    pub fn cancel(&mut self) {
        self.lesson.scene.input.push(InputEvent::Cancel);
    }

    pub fn reset_pointer(&mut self) {
        self.lesson.scene.input.reset_pointer();
    }

    pub fn set_mode(&mut self, split: bool) {
        self.lesson
            .scene
            .set_mode(if split { Mode::Split } else { Mode::Blend });
    }

    pub fn set_split_column(&mut self, column: f64) -> bool {
        self.lesson.scene.set_split_column(column)
    }

    pub fn set_blend_weight(&mut self, weight: f64) -> bool {
        self.lesson.scene.set_blend_weight(weight)
    }

    pub fn set_filter_a(&mut self, linear: bool) {
        self.lesson.scene.set_filter_a(linear);
    }

    pub fn set_filter_b(&mut self, linear: bool) {
        self.lesson.scene.set_filter_b(linear);
    }

    pub fn reset(&mut self) {
        self.lesson.scene.reset();
    }

    pub fn readout(&self) -> Result<String, JsError> {
        Ok(serde_json::to_string(&self.lesson.scene.readout())?)
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        self.lesson.prepare(&mut self.view)?;
        self.view.draw(|| {}).map_err(Into::into)
    }
}
