use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::{Lesson, Settings};

#[wasm_bindgen]
pub struct BrowserSprites {
    view: View,
    lesson: Lesson,
}

impl BrowserSprites {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserSprites {
    pub fn configure(
        &mut self,
        paused: bool,
        swapped: bool,
        flipped: bool,
        cutout: bool,
        nearest: bool,
    ) {
        self.lesson.configure(Settings {
            paused,
            swapped,
            flipped,
            cutout,
            nearest,
        });
    }

    pub fn reset(&mut self) {
        self.lesson.reset();
    }

    pub fn draw(&mut self, width: u32, height: u32, elapsed: f64) -> Result<(), JsError> {
        self.view.resize(width, height);
        let size = self.view.drawable_size();
        self.lesson.prepare(&mut self.view, size, elapsed)?;
        self.view.draw(|| {}).map_err(Into::into)
    }
}
