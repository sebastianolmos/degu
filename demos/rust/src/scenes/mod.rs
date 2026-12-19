pub(crate) mod four_clocks;
pub(crate) mod indexed_quad;
pub(crate) mod local_world_axes;
pub(crate) mod pivot;
pub(crate) mod planar_primitives;
pub(crate) mod rgb_triangle;
pub(crate) mod surface_clear;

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

#[cfg(target_arch = "wasm32")]
#[derive(Clone, Copy, Default)]
pub(crate) enum SceneKind {
    #[default]
    Clear,
    Triangle,
    Quad,
    TriangleEdges,
    Pivot,
    FourClocks,
    PlanarPrimitives,
    LocalWorldAxes,
}
