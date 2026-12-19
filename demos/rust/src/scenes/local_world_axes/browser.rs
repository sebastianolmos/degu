use super::{AxesDemo, DATA};
use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserAxes {
    view: View,
    lesson: AxesDemo,
}

impl BrowserAxes {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = AxesDemo::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserAxes {
    pub fn controls(&self) -> String {
        let data: serde_json::Value = serde_json::from_str(DATA).expect("valid axes JSON");
        data["axesControls"].to_string()
    }

    pub fn move_figure(&mut self, x: i8, y: i8) {
        self.lesson.move_by(x, y);
    }

    pub fn turn_figure(&mut self, direction: i8) {
        self.lesson.turn(direction);
    }

    pub fn set_settings(
        &mut self,
        local: bool,
        world: bool,
        length: f64,
        spacing: f64,
    ) -> Result<(), JsError> {
        if self.lesson.set_settings(local, world, length, spacing) {
            Ok(())
        } else {
            Err(JsError::new("Axis length or grid spacing out of range"))
        }
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        self.lesson.apply(&mut self.view, width, height)?;
        self.view.draw(|| {}).map_err(Into::into)
    }
}
