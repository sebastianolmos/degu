use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;

use super::{Lesson, Mode, Source};

fn sprite_index(sprite: u32) -> Option<usize> {
    (sprite < 2).then_some(sprite as usize)
}

fn parse_source(value: &str) -> Option<Source> {
    match value {
        "degu-atlas" => Some(Source::DeguAtlas),
        "sprout-atlas" => Some(Source::SproutAtlas),
        "degu-separate" => Some(Source::DeguSeparate),
        _ => None,
    }
}

fn parse_mode(value: &str) -> Option<Mode> {
    match value {
        "loop" => Some(Mode::Loop),
        "once" => Some(Mode::Once),
        _ => None,
    }
}

#[wasm_bindgen]
pub struct BrowserAtlasPlayback {
    view: View,
    lesson: Lesson,
}

impl BrowserAtlasPlayback {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserAtlasPlayback {
    pub fn set_source(&mut self, sprite: u32, source: &str) -> bool {
        let (Some(sprite), Some(source)) = (sprite_index(sprite), parse_source(source)) else {
            return false;
        };
        self.lesson.scene.set_source(sprite, source)
    }

    pub fn set_fps(&mut self, sprite: u32, fps: f64) -> bool {
        let Some(sprite) = sprite_index(sprite) else {
            return false;
        };
        self.lesson.scene.set_fps_value(sprite, fps)
    }

    pub fn set_mode(&mut self, sprite: u32, mode: &str) -> bool {
        let (Some(sprite), Some(mode)) = (sprite_index(sprite), parse_mode(mode)) else {
            return false;
        };
        self.lesson.scene.set_mode(sprite, mode)
    }

    pub fn set_paused(&mut self, sprite: u32, paused: bool) -> bool {
        let Some(sprite) = sprite_index(sprite) else {
            return false;
        };
        self.lesson.scene.set_paused(sprite, paused)
    }

    pub fn restart(&mut self, sprite: u32) -> bool {
        let Some(sprite) = sprite_index(sprite) else {
            return false;
        };
        self.lesson.scene.restart(sprite)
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
