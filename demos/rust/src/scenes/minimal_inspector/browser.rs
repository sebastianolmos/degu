use super::InspectorDemo;
use degu_gfx::{CanvasMetrics, InputEvent, View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserInspector {
    view: View,
    demo: InspectorDemo,
}

impl BrowserInspector {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let demo = InspectorDemo::new(&mut view)?;
        Ok(Self { view, demo })
    }
}

#[wasm_bindgen]
impl BrowserInspector {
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

    pub fn reset_object(&mut self) -> Result<(), JsError> {
        let size = self.view.drawable_size();
        self.demo.update_input(&mut self.view, size)?;
        self.demo
            .reset(self.view.control_panel().expect("mounted panel"));
        Ok(())
    }

    pub fn draw(&mut self, scale: f32) -> Result<(), JsError> {
        self.demo.scale = scale;
        let size = self.view.drawable_size();
        self.demo.update(&mut self.view, size)?;
        Ok(self.view.draw(|| {})?)
    }
}
