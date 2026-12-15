use degu_gfx::{View, ViewError};
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

fn js_error(error: ViewError) -> JsValue {
    let code = match error {
        ViewError::GpuUnavailable(_) => "GPU_UNAVAILABLE",
        ViewError::InvalidClearColor => "INVALID_CLEAR_COLOR",
        ViewError::DeviceLost => "DEVICE_LOST",
        _ => "SURFACE_ERROR",
    };
    let result = js_sys::Error::new(&error.to_string());
    js_sys::Reflect::set(&result, &"code".into(), &code.into())
        .expect("a new JavaScript Error is extensible");
    result.into()
}

#[wasm_bindgen]
pub struct CanvasView {
    view: View,
}

#[wasm_bindgen]
impl CanvasView {
    pub async fn mount(canvas: HtmlCanvasElement) -> Result<CanvasView, JsValue> {
        let view = View::from_canvas(canvas).await.map_err(js_error)?;
        Ok(Self { view })
    }

    pub fn set_clear_color(
        &mut self,
        red: f64,
        green: f64,
        blue: f64,
        alpha: f64,
    ) -> Result<(), JsValue> {
        self.view
            .set_clear_color([red, green, blue, alpha])
            .map_err(js_error)
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        self.view.resize(width, height);
    }

    pub fn draw(&mut self) -> Result<(), JsValue> {
        self.view.draw(|| {}).map_err(js_error)
    }
}
