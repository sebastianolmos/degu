pub(crate) mod atlas_playback;
pub(crate) mod collision_circles;
pub(crate) mod concurrent_touches;
pub(crate) mod four_clocks;
pub(crate) mod fragment_lab;
pub(crate) mod grayscale_transition;
pub(crate) mod independent_clocks;
pub(crate) mod indexed_quad;
pub(crate) mod input_recovery;
pub(crate) mod local_world_axes;
pub(crate) mod minimal_inspector;
pub(crate) mod moon_orbit;
pub(crate) mod orthographic_view;
pub(crate) mod pivot;
pub(crate) mod planar_primitives;
pub(crate) mod rgb_triangle;
pub(crate) mod scene_tree;
pub(crate) mod scrolling_layers;
pub(crate) mod sprites_and_alpha;
pub(crate) mod surface_clear;
pub(crate) mod texture_sampling;
pub(crate) mod two_samplers;
pub(crate) mod water_on_a_quad;

/// Size shortcuts shared by the early lessons that demonstrate suspended surfaces.
#[cfg(not(target_arch = "wasm32"))]
fn extent_shortcut(key: &winit::keyboard::Key<&str>) -> Option<crate::native::Redraw> {
    use crate::native::{ExtentOverride, Redraw};
    use winit::keyboard::Key;
    let extent = match key {
        Key::Character("0") => ExtentOverride::WindowSize,
        Key::Character("1") => ExtentOverride::ZeroWidth,
        Key::Character("2") => ExtentOverride::ZeroHeight,
        _ => return None,
    };
    Some(Redraw::Extent(extent))
}
