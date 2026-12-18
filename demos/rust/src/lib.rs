mod scenes;

#[cfg(target_arch = "wasm32")]
mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;

#[cfg(not(target_arch = "wasm32"))]
pub use native::{
    run as run_native, run_four_clocks, run_indexed_quad, run_local_world_axes, run_pivot,
    run_planar_primitives, run_triangle, run_triangle_edges,
};
