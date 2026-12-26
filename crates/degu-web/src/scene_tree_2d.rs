use crate::canvas_view::{js_error, transform_2d};
use degu_gfx::{SceneNodeId, SceneTree2d};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct SceneNodeHandle(SceneNodeId);

#[wasm_bindgen]
pub struct BrowserSceneTree2d(SceneTree2d);

#[wasm_bindgen]
impl BrowserSceneTree2d {
    pub fn create() -> Self {
        Self(SceneTree2d::new())
    }

    pub fn add_root(&mut self, local: &[f32]) -> Result<SceneNodeHandle, JsValue> {
        self.add_node(local, None)
    }

    pub fn add_child(
        &mut self,
        local: &[f32],
        parent: &SceneNodeHandle,
    ) -> Result<SceneNodeHandle, JsValue> {
        self.add_node(local, Some(parent.0))
    }

    pub fn set_local_transform(
        &mut self,
        node: &SceneNodeHandle,
        local: &[f32],
    ) -> Result<(), JsValue> {
        self.0
            .set_local_transform(node.0, transform_2d(local)?)
            .map_err(js_error)
    }

    pub fn world_transform(&self, node: &SceneNodeHandle) -> Result<Vec<f32>, JsValue> {
        let world = self.0.world_transform(node.0).map_err(js_error)?;
        Ok(world.to_columns().as_flattened().to_vec())
    }
}

impl BrowserSceneTree2d {
    fn add_node(
        &mut self,
        local: &[f32],
        parent: Option<SceneNodeId>,
    ) -> Result<SceneNodeHandle, JsValue> {
        self.0
            .add_node(transform_2d(local)?, parent)
            .map(SceneNodeHandle)
            .map_err(js_error)
    }
}
