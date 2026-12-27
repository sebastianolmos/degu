use degu_gfx::{CanvasMetrics, InputEvent, View, ViewError};
use wasm_bindgen::prelude::*;

use super::{CameraMode, Direction, Lesson};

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
        .map(Vec::from)
    }

    pub fn focus(&mut self, focused: bool) {
        self.lesson.input.push(InputEvent::Focus(focused));
    }

    pub fn key(&mut self, code: String, down: bool, repeat: bool) {
        self.lesson
            .input
            .push(InputEvent::Key { code, down, repeat });
    }

    pub fn move_pointer(&mut self, x: f64, y: f64) {
        self.lesson.input.push(InputEvent::PointerMoved([x, y]));
    }

    pub fn primary(&mut self, down: bool, x: f64, y: f64) {
        self.lesson.input.push(InputEvent::Primary {
            down,
            position: [x, y],
        });
    }

    pub fn pointer_left(&mut self) {
        self.lesson.input.push(InputEvent::PointerLeft);
    }

    pub fn cancel(&mut self) {
        self.lesson.input.push(InputEvent::Cancel);
    }

    pub fn reset_pointer(&mut self) {
        self.lesson.input.reset_pointer();
    }

    pub fn wheel(&mut self, _x: f64, _y: f64, steps: f64) -> bool {
        self.lesson.wheel(steps)
    }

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

    pub fn set_camera(&mut self, camera: &str) -> bool {
        let Some(camera) = CameraMode::parse(camera) else {
            return false;
        };
        self.lesson.scene.set_camera(camera)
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
