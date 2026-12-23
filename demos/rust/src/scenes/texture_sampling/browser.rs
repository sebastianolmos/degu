use degu_gfx::{
    TextureAddress, TextureColorSpace, TextureFilter, TextureSampling, View, ViewError,
};
use wasm_bindgen::prelude::*;

use super::{Chart, TextureDemo, fit_square};

#[wasm_bindgen]
pub struct BrowserTextureSampling {
    view: View,
    lesson: TextureDemo,
}

impl BrowserTextureSampling {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = TextureDemo::new(&mut view)?;
        Ok(Self { view, lesson })
    }
}

#[wasm_bindgen]
impl BrowserTextureSampling {
    pub fn load_image(&mut self, jpeg: bool) -> Result<bool, JsError> {
        let chart = if jpeg { Chart::Jpeg } else { Chart::Png };
        let load = self.lesson.begin_load(&mut self.view);
        Ok(self.view.finish_texture_load(load, chart.decode())?)
    }

    pub fn set_uv_scale(&mut self, scale: f32) -> Result<(), JsError> {
        Ok(self.view.set_texture_uv_scale([scale; 2])?)
    }

    pub fn set_sampling(&mut self, repeat: bool, linear: bool) {
        self.view.set_texture_sampling(TextureSampling {
            address: if repeat {
                TextureAddress::Repeat
            } else {
                TextureAddress::Clamp
            },
            filter: if linear {
                TextureFilter::Linear
            } else {
                TextureFilter::Nearest
            },
        });
    }

    pub fn set_color_space(&mut self, linear: bool) {
        self.view.set_texture_color_space(if linear {
            TextureColorSpace::Linear
        } else {
            TextureColorSpace::Srgb
        });
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        self.view.resize(width, height);
        let size = self.view.drawable_size();
        fit_square(&mut self.view, size)?;
        Ok(self.view.draw(|| {})?)
    }
}
