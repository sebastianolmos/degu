use degu_gfx::{
    ColliderOverlay2d, FragmentMaterialParameters, FragmentMaterialResult, IndexedMesh, PixelRect,
    Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteGroup2d, SpriteImageId, TextureFilter, TextureImage,
    TexturePairParameters, TextureSampling, TextureSlot, TexturedMesh, TouchInputEvent,
    Transform2d, TriangleVertex, UvDistortionParameters, View, ViewError, VirtualGamepadConfig,
    VirtualGamepadPalette, VirtualGamepadState,
};

#[derive(serde::Deserialize)]
struct QuadData {
    positions: [[f32; 2]; 4],
    colors: [[f32; 3]; 4],
    indices: [[u32; 6]; 2],
}

pub fn set_quad(view: &mut View, alternate: bool) -> Result<(), ViewError> {
    let data: QuadData = serde_json::from_str(include_str!("../indexed-quad.json"))
        .expect("valid bundled quad JSON");
    let vertices: [_; 4] = std::array::from_fn(|index| TriangleVertex {
        position: data.positions[index],
        color: data.colors[index],
    });
    let mesh = IndexedMesh::from_parts(vertices, data.indices[usize::from(alternate)])?;
    view.set_indexed_mesh(mesh);
    Ok(())
}

pub fn configure_texture_pair(
    view: &mut View,
    mesh: TexturedMesh,
    images: [TextureImage; 2],
) -> Result<(), ViewError> {
    view.set_texture_pair_mesh(mesh, images)?;
    view.set_texture_pair_sampling(TextureSlot::A, TextureSampling::default());
    view.set_texture_pair_parameters(TexturePairParameters::Split { x: 1 })?;
    view.set_texture_pair_parameters(TexturePairParameters::Blend { weight: 0.5 })
}

pub fn configure_uv_distortion(
    view: &mut View,
    mesh: TexturedMesh,
    images: [TextureImage; 2],
) -> Result<(), ViewError> {
    view.set_uv_distortion_mesh(mesh, images)?;
    view.set_uv_distortion_parameters(UvDistortionParameters {
        strength: [0.04, 0.03],
        phase: [0.25, 0.5],
        noise_enabled: true,
    })
}

pub async fn configure_fragment_material(
    view: &mut View,
    mesh: TexturedMesh,
    source: &str,
) -> Result<FragmentMaterialResult, ViewError> {
    view.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.25 })?;
    let preparation = view.prepare_fragment_material(mesh, source)?;
    let prepared = preparation.finish().await?;
    view.accept_fragment_material(prepared)
}

pub fn configure_sprite_region(
    view: &mut View,
    bytes: &[u8],
    region: PixelRect,
) -> Result<SpriteImageId, ViewError> {
    let image = view.register_sprite_image(TextureImage::decode(bytes)?)?;
    let sprite = Sprite2d {
        image,
        transform: Transform2d::IDENTITY,
        tint: [1.0; 3],
        flip_x: false,
        alpha: SpriteAlpha::Blend,
        filter: TextureFilter::Nearest,
    };
    view.set_sprites(&[sprite])?;
    view.set_sprite_draws(&[
        SpriteDraw2d {
            sprite,
            region: Some(region),
        },
        SpriteDraw2d {
            sprite,
            region: None,
        },
    ])?;
    Ok(image)
}

pub fn configure_sprite_groups(
    view: &mut View,
    bytes: &[u8],
) -> Result<SpriteImageId, ViewError> {
    let image = view.register_sprite_image(TextureImage::decode(bytes)?)?;
    let sprite = Sprite2d {
        image,
        transform: Transform2d::IDENTITY,
        tint: [1.0; 3],
        flip_x: false,
        alpha: SpriteAlpha::Blend,
        filter: TextureFilter::Nearest,
    };
    let draw = SpriteDraw2d { sprite, region: None };
    view.set_sprite_groups(&[
        SpriteGroup2d {
            draws: &[draw],
            grayscale: 1.0,
        },
        SpriteGroup2d {
            draws: &[draw],
            grayscale: 0.0,
        },
    ])?;
    Ok(image)
}

pub fn configure_collider_overlays(
    view: &mut View,
    world_to_clip: Transform2d,
) -> Result<(), ViewError> {
    view.set_collider_overlays_2d(
        world_to_clip,
        &[
            ColliderOverlay2d::Bounds {
                center: [0.0, 0.0],
                size: [1.0, 0.5],
                color: [0.2, 0.9, 1.0, 1.0],
            },
            ColliderOverlay2d::Circle {
                center: [0.0, 0.0],
                radius: 0.25,
                color: [1.0, 0.7, 0.1, 0.5],
            },
        ],
    )?;
    view.set_collider_overlays_2d(world_to_clip, &[])
}

pub fn configure_virtual_gamepad(view: &mut View) -> Result<VirtualGamepadState, ViewError> {
    view.set_virtual_gamepad(Some(VirtualGamepadConfig {
        board_size: [480.0, 270.0],
        joystick_center: [72.0, 202.0],
        joystick_radius: 40.0,
        knob_radius: 18.0,
        dead_zone: 6.0,
        button_center: [408.0, 202.0],
        button_radius: 36.0,
        palette: VirtualGamepadPalette {
            base: [0.1, 0.14, 0.18, 1.0],
            knob: [0.75, 0.8, 0.85, 1.0],
            knob_active: [0.2, 0.75, 1.0, 1.0],
            button: [0.2, 0.55, 0.35, 1.0],
            button_active: [1.0, 0.55, 0.15, 1.0],
        },
    }))?;
    let state = view.update_virtual_gamepad(&[
        TouchInputEvent::Start {
            id: 1,
            position: [112.0, 202.0],
        },
        TouchInputEvent::Start {
            id: 2,
            position: [408.0, 202.0],
        },
    ]);
    view.draw(|| {})?;
    view.set_virtual_gamepad_visible(false);
    view.draw(|| {})?;
    view.set_virtual_gamepad_visible(true);
    Ok(state)
}

#[cfg(target_arch = "wasm32")]
mod browser {
    use super::*;
    use wasm_bindgen::prelude::*;

    fn js_error(error: ViewError) -> JsError {
        JsError::new(&error.to_string())
    }

    #[wasm_bindgen]
    pub struct CanvasQuad(View);

    #[wasm_bindgen]
    impl CanvasQuad {
        pub async fn mount(canvas: web_sys::HtmlCanvasElement) -> Result<CanvasQuad, JsError> {
            let mut view = View::from_canvas(canvas).await.map_err(js_error)?;
            view.set_clear_color([0.02, 0.02, 0.02, 1.0])
                .map_err(js_error)?;
            Ok(Self(view))
        }

        pub fn draw(&mut self, width: u32, height: u32, alternate: bool) -> Result<(), JsError> {
            set_quad(&mut self.0, alternate).map_err(js_error)?;
            self.0.resize(width, height);
            self.0.draw(|| {}).map_err(js_error)
        }
    }
}
