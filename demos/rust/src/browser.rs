use degu_gfx::View;
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

use crate::scenes::{
    atlas_playback::browser::BrowserAtlasPlayback,
    collision_circles::browser::BrowserCollisionCircles,
    concurrent_touches::browser::BrowserConcurrentTouches, four_clocks::browser::BrowserClocks,
    fragment_lab::browser::BrowserFragmentLab,
    grayscale_transition::browser::BrowserGrayscaleTransition,
    independent_clocks::browser::BrowserIndependentClocks, indexed_quad::browser::BrowserQuad,
    input_recovery::browser::BrowserRecovery, local_world_axes::browser::BrowserAxes,
    minimal_inspector::browser::BrowserInspector, moon_orbit::browser::BrowserMoonOrbit,
    orthographic_view::browser::BrowserOrthographic, pivot::browser::BrowserPivot,
    planar_primitives::browser::BrowserPlanar, rgb_triangle::browser::BrowserTriangle,
    scene_tree::browser::BrowserSceneTree, scrolling_layers::browser::BrowserScrollingLayers,
    sprites_and_alpha::browser::BrowserSprites, surface_clear::browser::BrowserClear,
    texture_sampling::browser::BrowserTextureSampling, two_samplers::browser::BrowserTwoSamplers,
    water_on_a_quad::browser::BrowserWaterOnAQuad,
};

/// Mount a fresh browser lesson by its semantic key.
#[wasm_bindgen]
pub async fn mount_lesson(canvas: HtmlCanvasElement, key: String) -> Result<JsValue, JsError> {
    let view = View::from_canvas(canvas).await?;
    let lesson = match key.as_str() {
        "rgb-triangle" => BrowserTriangle::new(view)?.into(),
        "indexed-quad" => BrowserQuad::new(view, false)?.into(),
        "triangle-edges" => BrowserQuad::new(view, true)?.into(),
        "pivot" => BrowserPivot::new(view)?.into(),
        "four-clocks" => BrowserClocks::new(view)?.into(),
        "planar-primitives" => BrowserPlanar::new(view)?.into(),
        "local-world-axes" => BrowserAxes::new(view)?.into(),
        "input-recovery" => BrowserRecovery::new(view)?.into(),
        "orthographic-view" => BrowserOrthographic::new(view)?.into(),
        "minimal-inspector" => BrowserInspector::new(view)?.into(),
        "independent-clocks" => BrowserIndependentClocks::new(view)?.into(),
        "texture-sampling" => BrowserTextureSampling::new(view)?.into(),
        "sprites-and-alpha" => BrowserSprites::new(view)?.into(),
        "scene-tree" => BrowserSceneTree::new(view)?.into(),
        "moon-orbit" => BrowserMoonOrbit::new(view)?.into(),
        "two-samplers" => BrowserTwoSamplers::new(view)?.into(),
        "water-on-a-quad" => BrowserWaterOnAQuad::new(view)?.into(),
        "fragment-lab" => BrowserFragmentLab::new(view).await?.into(),
        "atlas-playback" => BrowserAtlasPlayback::new(view)?.into(),
        "scrolling-layers" => BrowserScrollingLayers::new(view)?.into(),
        "collision-circles" => BrowserCollisionCircles::new(view)?.into(),
        "grayscale-transition" => BrowserGrayscaleTransition::new(view)?.into(),
        "concurrent-touches" => BrowserConcurrentTouches::new(view)?.into(),
        _ => BrowserClear::new(view)?.into(),
    };
    Ok(lesson)
}
