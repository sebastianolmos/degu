use degu_gfx::{Triangle, TriangleVertex, View, ViewError};
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

fn js_error(error: ViewError) -> JsValue {
    let code = match error {
        ViewError::GpuUnavailable(_) => "GPU_UNAVAILABLE",
        ViewError::InvalidClearColor => "INVALID_CLEAR_COLOR",
        ViewError::InvalidTriangleVertex { .. } => "INVALID_TRIANGLE",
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

    pub fn set_triangle(
        &mut self,
        colors: &[f32],
        positions: Option<Vec<f32>>,
    ) -> Result<(), JsValue> {
        let [r0, g0, b0, r1, g1, b1, r2, g2, b2] = colors else {
            return Err(JsError::new("Expected three RGB colors").into());
        };
        let colors = [[*r0, *g0, *b0], [*r1, *g1, *b1], [*r2, *g2, *b2]];
        let triangle = match positions.as_deref() {
            None => Triangle::primitive(colors),
            Some([x0, y0, x1, y1, x2, y2]) => {
                let positions = [[*x0, *y0], [*x1, *y1], [*x2, *y2]];
                Triangle::from_vertices(std::array::from_fn(|i| TriangleVertex {
                    position: positions[i],
                    color: colors[i],
                }))
            }
            Some(_) => return Err(JsError::new("Expected three XY positions").into()),
        }
        .map_err(js_error)?;
        self.view.set_triangle(triangle);
        Ok(())
    }

    pub fn draw(&mut self) -> Result<(), JsValue> {
        self.view.draw(|| {}).map_err(js_error)
    }
}
