//! Presentation on a host window or WebGPU canvas.

mod camera_2d;
mod indexed_mesh;
mod input;
mod inspection_2d;
mod shared_draws;
mod transform_2d;
mod triangle;
mod vertex_color;
mod view;

pub use camera_2d::{Camera2d, CameraFrame2d, PixelRect};
pub use indexed_mesh::{IndexedMesh, QuadDiagonal};
pub use input::{CanvasMetrics, InputEvent, InputState};
pub use inspection_2d::{Grid2d, Inspection2d};
pub use shared_draws::{MeshId, PlacementId};
pub use transform_2d::Transform2d;
pub use triangle::{Triangle, TriangleVertex};
pub use vertex_color::TriangleDisplay;
pub use view::{View, ViewError};
