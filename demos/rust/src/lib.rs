mod quad_geometry;
mod scenes;

#[cfg(target_arch = "wasm32")]
mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;

#[cfg(not(target_arch = "wasm32"))]
pub use native::registry::{
    run_four_clocks, run_indexed_quad, run_local_world_axes, run_native, run_native_lesson,
    run_pivot, run_planar_primitives, run_triangle, run_triangle_edges,
};
