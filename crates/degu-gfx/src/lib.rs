//! Presentation on a host window or WebGPU canvas.

mod indexed_mesh;
mod triangle;
mod vertex_color;
mod view;

pub use indexed_mesh::{IndexedMesh, QuadDiagonal};
pub use triangle::{Triangle, TriangleVertex};
pub use view::{View, ViewError};
