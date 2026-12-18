pub(crate) mod four_clocks;
pub(crate) mod indexed_quad;
pub(crate) mod local_world_axes;
pub(crate) mod pivot;
pub(crate) mod planar_primitives;
pub(crate) mod rgb_triangle;
pub(crate) mod surface_clear;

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
