use degu_gfx::View;
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

use crate::scenes::{
    SceneKind, indexed_quad::QuadDemo, rgb_triangle::TriangleDemo, surface_clear::ClearDemo,
};

enum Scene {
    Clear(ClearDemo),
    Triangle(TriangleDemo),
    Quad(QuadDemo),
}

#[wasm_bindgen]
pub struct BrowserDemo {
    view: View,
    scene: Scene,
}

#[wasm_bindgen]
impl BrowserDemo {
    pub async fn mount(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::Clear).await
    }

    pub async fn mount_triangle(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::Triangle).await
    }

    pub async fn mount_indexed_quad(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::Quad).await
    }

    async fn mount_scene(
        canvas: HtmlCanvasElement,
        kind: SceneKind,
    ) -> Result<BrowserDemo, JsValue> {
        let mut view = View::from_canvas(canvas)
            .await
            .map_err(|error| JsError::new(&error.to_string()))?;
        let scene = match kind {
            SceneKind::Clear => ClearDemo::new(&mut view).map(Scene::Clear),
            SceneKind::Triangle => TriangleDemo::new(&mut view).map(Scene::Triangle),
            SceneKind::Quad => QuadDemo::new(&mut view).map(Scene::Quad),
        }
        .map_err(|error| JsError::new(&error.to_string()))?;
        Ok(Self { view, scene })
    }

    pub fn toggle_color(&mut self) -> Result<(), JsValue> {
        let Scene::Clear(demo) = &mut self.scene else {
            return Err(JsError::new("The surface clear scene is not active").into());
        };
        demo.toggle_color(&mut self.view)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn toggle_vertex(&mut self, index: usize) -> Result<(), JsValue> {
        let Scene::Triangle(demo) = &mut self.scene else {
            return Err(JsError::new("The RGB triangle scene is not active").into());
        };
        if index >= 3 {
            return Err(JsError::new("Expected a vertex index from 0 to 2").into());
        }
        demo.toggle_vertex(&mut self.view, index)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn set_explicit(&mut self, explicit: bool) -> Result<(), JsValue> {
        let Scene::Triangle(demo) = &mut self.scene else {
            return Err(JsError::new("The RGB triangle scene is not active").into());
        };
        demo.set_explicit(&mut self.view, explicit)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn set_quad_geometry(&mut self, explicit: bool, alternate: bool) -> Result<(), JsValue> {
        let Scene::Quad(demo) = &mut self.scene else {
            return Err(JsError::new("The indexed quad scene is not active").into());
        };
        demo.set_geometry(&mut self.view, explicit, alternate)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn try_invalid_index(&mut self) -> Result<String, JsValue> {
        let Scene::Quad(demo) = &self.scene else {
            return Err(JsError::new("The indexed quad scene is not active").into());
        };
        demo.try_invalid_index(&mut self.view)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsValue> {
        self.view.resize(width, height);
        self.view
            .draw(|| {})
            .map_err(|error| JsError::new(&error.to_string()).into())
    }
}
