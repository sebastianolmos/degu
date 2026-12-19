//! Presentation on a host window or WebGPU canvas.

mod indexed_mesh;
mod input;
mod inspection_2d;
mod shared_draws;
mod transform_2d;
mod triangle;
mod vertex_color;
mod view;

pub use indexed_mesh::{IndexedMesh, QuadDiagonal};
pub use input::{CanvasMetrics, InputEvent, InputState};
pub use inspection_2d::{Grid2d, Inspection2d};
pub use shared_draws::{MeshId, PlacementId};
pub use transform_2d::Transform2d;
pub use triangle::{Triangle, TriangleVertex};
pub use vertex_color::TriangleDisplay;
pub use view::{View, ViewError};
