use degu_gfx::{CanvasMetrics, InputEvent, InputState, TouchInputEvent, View, ViewError};
use wasm_bindgen::prelude::*;

use super::Lesson;

#[wasm_bindgen]
pub struct BrowserConcurrentTouches {
    view: View,
    lesson: Lesson,
    input: InputState,
}

impl BrowserConcurrentTouches {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self {
            view,
            lesson,
            input: InputState::default(),
        })
    }
}

#[wasm_bindgen]
impl BrowserConcurrentTouches {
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

    pub fn focus(&mut self, focused: bool) -> bool {
        self.input.push(InputEvent::Focus(focused))
    }

    pub fn key(&mut self, code: String, down: bool, repeat: bool) -> bool {
        self.input.push(InputEvent::Key { code, down, repeat })
    }

    pub fn move_pointer(&mut self, x: f64, y: f64) -> bool {
        self.input.push(InputEvent::PointerMoved([x, y]))
    }

    pub fn primary(&mut self, down: bool, x: f64, y: f64) -> bool {
        self.input.push(InputEvent::Primary {
            down,
            position: [x, y],
        })
    }

    pub fn pointer_left(&mut self) -> bool {
        self.input.push(InputEvent::PointerLeft)
    }

    pub fn cancel(&mut self) -> bool {
        self.input.push(InputEvent::Cancel)
    }

    pub fn reset_pointer(&mut self) -> bool {
        self.input.reset_pointer()
    }

    pub fn touch_start(&mut self, id: i32, x: f64, y: f64) -> bool {
        self.input.push_touch(TouchInputEvent::Start {
            id,
            position: [x, y],
        })
    }

    pub fn touch_move(&mut self, id: i32, x: f64, y: f64) -> bool {
        self.input.push_touch(TouchInputEvent::Move {
            id,
            position: [x, y],
        })
    }

    pub fn touch_end(&mut self, id: i32) -> bool {
        self.input.push_touch(TouchInputEvent::End { id })
    }

    pub fn touch_cancel(&mut self, id: i32) -> bool {
        self.input.push_touch(TouchInputEvent::Cancel { id })
    }

    pub fn reset_touches(&mut self) -> bool {
        self.input.reset_touches()
    }

    pub fn set_gamepad_visible(&mut self, visible: bool) -> bool {
        self.lesson
            .set_gamepad_visible(&mut self.view, &mut self.input, visible)
    }

    pub fn readout(&self) -> Result<String, JsError> {
        Ok(serde_json::to_string(&self.lesson.scene.readout)?)
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        let size = self.view.drawable_size();
        self.lesson
            .update(&mut self.view, &mut self.input, size)
            .map_err(js_error)?;
        self.view.draw(|| {}).map_err(js_error)
    }
}

fn js_error(error: ViewError) -> JsError {
    JsError::new(&error.to_string())
}
