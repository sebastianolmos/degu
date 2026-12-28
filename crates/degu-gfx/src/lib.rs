//! Presentation on a host window or WebGPU canvas.

mod camera_2d;
mod collider_overlay_2d;
#[cfg(feature = "controls")]
mod controls;
mod fragment_material;
mod indexed_mesh;
mod input;
mod inspection_2d;
mod scene_tree_2d;
mod shared_draws;
mod sprite_draw;
mod sprites;
mod texture;
mod texture_draw;
mod time;
mod transform_2d;
mod triangle;
mod vertex_color;
mod view;
mod virtual_gamepad;

pub use camera_2d::{Camera2d, CameraFrame2d, PixelRect};
pub use collider_overlay_2d::ColliderOverlay2d;
#[cfg(feature = "controls")]
pub use controls::{
    Control, ControlChange, ControlKind, ControlPanel, ControlValue, ControlsError,
};
pub use fragment_material::{
    FragmentMaterialDiagnostic, FragmentMaterialDiagnosticCode, FragmentMaterialLocation,
    FragmentMaterialParameters, FragmentMaterialPhase, FragmentMaterialPreparation,
    FragmentMaterialPrepared, FragmentMaterialResult,
};
pub use indexed_mesh::{IndexedMesh, QuadDiagonal};
pub use input::{CanvasMetrics, InputEvent, InputState, TouchInputEvent};
pub use inspection_2d::{Grid2d, Inspection2d};
pub use scene_tree_2d::{SceneNodeId, SceneTree2d};
pub use shared_draws::{MeshId, PlacementId};
pub use sprites::{Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteGroup2d, SpriteImageId};
pub use texture::{
    TextureAddress, TextureColorSpace, TextureFilter, TextureImage, TextureLoad, TextureSampling,
    TexturedMesh, TexturedVertex,
};
pub use texture_draw::{TexturePairParameters, TextureSlot, UvDistortionParameters};
pub use time::{StepMode, TimeStepper, TimeSteps};
pub use transform_2d::Transform2d;
pub use triangle::{Triangle, TriangleVertex};
pub use vertex_color::TriangleDisplay;
pub use view::{View, ViewError};
pub use virtual_gamepad::{
    VirtualGamepadColor, VirtualGamepadConfig, VirtualGamepadPalette, VirtualGamepadState,
};
