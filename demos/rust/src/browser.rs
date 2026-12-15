use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

use crate::clear::ClearDemo;

#[wasm_bindgen]
pub struct BrowserDemo {
    clear: ClearDemo,
    canvas: HtmlCanvasElement,
    instance: wgpu::Instance,
}

fn canvas_surface(
    instance: &wgpu::Instance,
    canvas: &HtmlCanvasElement,
) -> Result<wgpu::Surface<'static>, wgpu::CreateSurfaceError> {
    instance.create_surface(wgpu::SurfaceTarget::Canvas(canvas.clone()))
}

#[wasm_bindgen]
impl BrowserDemo {
    pub async fn mount(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        let mut descriptor = wgpu::InstanceDescriptor::new_without_display_handle();
        descriptor.backends = wgpu::Backends::BROWSER_WEBGPU;
        let instance = wgpu::Instance::new(descriptor);
        let surface =
            canvas_surface(&instance, &canvas).map_err(|error| JsError::new(&error.to_string()))?;
        let clear = ClearDemo::new(&instance, surface)
            .await
            .map_err(|error| JsError::new(&error.to_string()))?;
        Ok(Self {
            clear,
            canvas,
            instance,
        })
    }

    pub fn toggle_color(&mut self) {
        self.clear.toggle_color();
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsValue> {
        let limit = self.clear.max_texture_dimension_2d();
        self.clear.resize(width.min(limit), height.min(limit));
        self.clear
            .draw(|| canvas_surface(&self.instance, &self.canvas), || {})
            .map_err(|error| JsError::new(&error.to_string()).into())
    }
}
