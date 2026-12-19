use super::RecoveryDemo;
use degu_gfx::{CanvasMetrics, InputEvent, View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserRecovery {
    view: View,
    demo: RecoveryDemo,
}

impl BrowserRecovery {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let demo = RecoveryDemo::new(&mut view)?;
        Ok(Self { view, demo })
    }
}

#[wasm_bindgen]
impl BrowserRecovery {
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
        self.demo.input.push(InputEvent::Focus(focused));
    }

    pub fn key(&mut self, code: String, down: bool, repeat: bool) {
        self.demo.input.push(InputEvent::Key { code, down, repeat });
    }

    pub fn move_pointer(&mut self, x: f64, y: f64) {
        self.demo.input.push(InputEvent::PointerMoved([x, y]));
    }

    pub fn primary(&mut self, down: bool, x: f64, y: f64) {
        self.demo.input.push(InputEvent::Primary {
            down,
            position: [x, y],
        });
    }

    pub fn pointer_left(&mut self) {
        self.demo.input.push(InputEvent::PointerLeft);
    }

    pub fn cancel(&mut self) {
        self.demo.input.push(InputEvent::Cancel);
    }

    pub fn reset_pointer(&mut self) {
        self.demo.input.reset_pointer();
    }

    pub fn draw(&mut self) -> Result<String, JsError> {
        let size = self.view.drawable_size();
        self.demo.update(&mut self.view, size)?;
        self.view.draw(|| {})?;
        Ok(self.demo.drag.feedback().into())
    }
}
