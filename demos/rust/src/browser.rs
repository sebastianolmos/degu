use degu_gfx::View;
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

use crate::scenes::surface_clear::ClearDemo;

#[wasm_bindgen]
pub struct BrowserDemo {
    clear: ClearDemo,
}

#[wasm_bindgen]
impl BrowserDemo {
    pub async fn mount(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        let view = View::from_canvas(canvas)
            .await
            .map_err(|error| JsError::new(&error.to_string()))?;
        let clear = ClearDemo::new(view).map_err(|error| JsError::new(&error.to_string()))?;
        Ok(Self { clear })
    }

    pub fn toggle_color(&mut self) -> Result<(), JsValue> {
        self.clear
            .toggle_color()
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsValue> {
        self.clear.resize(width, height);
        self.clear
            .draw(|| {})
            .map_err(|error| JsError::new(&error.to_string()).into())
    }
}
