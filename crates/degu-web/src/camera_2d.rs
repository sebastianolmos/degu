use crate::canvas_view::js_error;
use degu_gfx::{Camera2d, CameraFrame2d, ViewError};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserCameraFrame(CameraFrame2d);

#[wasm_bindgen]
pub fn frame_camera_2d(
    logical_size: &[f64],
    drawable: &[u32],
    center: &[f64],
    zoom: f64,
) -> Result<Option<BrowserCameraFrame>, JsValue> {
    let (&[width, height], &[dw, dh], &[x, y]) = (logical_size, drawable, center) else {
        return Err(js_error(ViewError::InvalidCamera2d));
    };
    Camera2d::new([width, height], [x, y], zoom)
        .and_then(|camera| camera.frame([dw, dh]))
        .map(|frame| frame.map(BrowserCameraFrame))
        .map_err(js_error)
}

#[wasm_bindgen]
impl BrowserCameraFrame {
    pub fn clip_rect(&self) -> Vec<u32> {
        let rect = self.0.clip_rect();
        [rect.origin, rect.size].concat()
    }

    pub fn world_to_clip(&self) -> Vec<f32> {
        self.0.world_to_clip().to_columns().as_flattened().to_vec()
    }

    pub fn world_to_pixel(&self, x: f64, y: f64) -> Result<Vec<f64>, JsValue> {
        self.0
            .world_to_pixel([x, y])
            .map(Vec::from)
            .map_err(js_error)
    }

    pub fn pixel_to_world(&self, x: f64, y: f64) -> Result<Vec<f64>, JsValue> {
        self.0
            .pixel_to_world([x, y])
            .map(Vec::from)
            .map_err(js_error)
    }

    pub fn zoom_at(&self, x: f64, y: f64, zoom: f64) -> Result<Vec<f64>, JsValue> {
        self.0
            .zoom_at([x, y], zoom)
            .map(|camera| camera.center().to_vec())
            .map_err(js_error)
    }
}
