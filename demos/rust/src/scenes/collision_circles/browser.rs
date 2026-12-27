use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::Lesson;

#[wasm_bindgen]
pub struct BrowserCollisionCircles {
    view: View,
    lesson: Lesson,
}

impl BrowserCollisionCircles {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserCollisionCircles {
    pub fn set_distance(&mut self, distance: f64) -> bool {
        let Some(distance) = self.lesson.scene.parse_distance(distance) else {
            return false;
        };
        self.lesson.scene.set_distance(distance)
    }

    pub fn set_sprite_bounds(&mut self, visible: bool) -> bool {
        self.lesson.scene.set_sprite_bounds(visible)
    }

    pub fn set_collision_circles(&mut self, visible: bool) -> bool {
        self.lesson.scene.set_collision_circles(visible)
    }

    pub fn reset(&mut self) {
        self.lesson.scene.reset();
    }

    pub fn readout(&self) -> Result<String, JsError> {
        Ok(serde_json::to_string(&self.lesson.scene.readout())?)
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        let size = self.view.drawable_size();
        self.lesson
            .prepare(&mut self.view, size)
            .map_err(js_error)?;
        self.view.draw(|| {}).map_err(js_error)
    }
}

fn js_error(error: ViewError) -> JsError {
    JsError::new(&error.to_string())
}
