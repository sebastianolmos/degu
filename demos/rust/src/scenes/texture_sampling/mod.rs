//! Keep the square fixed while UV scale, addressing, filtering and interpretation change.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

use degu_gfx::{
    IndexedMesh, TextureImage, TextureLoad, TexturedMesh, TexturedVertex, Transform2d,
    TriangleVertex, View, ViewError,
};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum Chart {
    #[default]
    Png,
    Jpeg,
}

impl Chart {
    fn decode(self) -> Result<TextureImage, ViewError> {
        let bytes: &[u8] = match self {
            Self::Png => include_bytes!("../../../../shared/textures/texture-sampling.png"),
            Self::Jpeg => include_bytes!("../../../../shared/textures/texture-sampling.jpg"),
        };
        TextureImage::decode(bytes)
    }
}

#[derive(serde::Deserialize)]
struct SceneData {
    background: [f64; 4],
    placeholder: [f32; 3],
    positions: [[f32; 2]; 4],
    uv: [[f32; 2]; 4],
    indices: [u32; 6],
}

struct TextureDemo {
    mesh: TexturedMesh,
}

impl TextureDemo {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data: SceneData =
            serde_json::from_str(include_str!("../../../../shared/texture-sampling.json"))
                .expect("bundled texture sampling geometry");
        let mesh = TexturedMesh::from_parts(
            std::array::from_fn::<_, 4, _>(|i| TexturedVertex {
                position: data.positions[i],
                uv: data.uv[i],
            }),
            data.indices,
        )?;
        let placeholder = IndexedMesh::from_parts(
            data.positions.map(|position| TriangleVertex {
                position,
                color: data.placeholder,
            }),
            data.indices,
        )?;
        view.set_clear_color(data.background)?;
        view.set_indexed_mesh(placeholder);
        Ok(Self { mesh })
    }

    fn begin_load(&self, view: &mut View) -> TextureLoad {
        view.begin_texture_load(self.mesh.clone())
    }
}

fn fit_square(view: &mut View, [width, height]: [u32; 2]) -> Result<(), ViewError> {
    if width == 0 || height == 0 {
        return Ok(());
    }
    let side = width.min(height) as f32;
    view.set_transform_2d(Transform2d::from_columns([
        [side / width as f32, 0.0],
        [0.0, side / height as f32],
        [0.0; 2],
    ]))
}
