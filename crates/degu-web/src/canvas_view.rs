use std::{cell::RefCell, collections::BTreeMap, rc::Rc};

use degu_gfx::{
    ColliderOverlay2d, FragmentMaterialParameters,
    FragmentMaterialPreparation as GfxFragmentMaterialPreparation, FragmentMaterialPrepared,
    FragmentMaterialResult, Grid2d, IndexedMesh, Inspection2d, MeshId, PixelRect, PlacementId,
    QuadDiagonal, Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteGroup2d, SpriteImageId,
    TextureAddress, TextureColorSpace, TextureFilter, TextureImage, TexturePairParameters,
    TextureSampling, TextureSlot, TexturedMesh, TexturedVertex, Transform2d, Triangle,
    TriangleDisplay, TriangleVertex, UvDistortionParameters, View, ViewError, VirtualGamepadConfig,
    VirtualGamepadPalette,
};
use serde_json::json;
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

pub(crate) fn js_error(error: ViewError) -> JsValue {
    let code = match error {
        ViewError::GpuUnavailable(_) => "GPU_UNAVAILABLE",
        ViewError::InvalidClearColor => "INVALID_CLEAR_COLOR",
        ViewError::InvalidTransform2d => "INVALID_TRANSFORM_2D",
        ViewError::InvalidSceneNodeId => "INVALID_SCENE_NODE_ID",
        ViewError::WorldTransformOverflow => "WORLD_TRANSFORM_OVERFLOW",
        ViewError::InvalidCamera2d => "INVALID_CAMERA_2D",
        ViewError::InvalidSceneClip => "INVALID_SCENE_CLIP",
        ViewError::InvalidInspection2d => "INVALID_INSPECTION_2D",
        ViewError::InvalidColliderOverlay2d => "INVALID_COLLIDER_OVERLAY_2D",
        ViewError::InvalidVirtualGamepadConfig => "INVALID_VIRTUAL_GAMEPAD_CONFIG",
        ViewError::InvalidCircle => "INVALID_CIRCLE",
        ViewError::InvalidTriangleVertex { .. } => "INVALID_TRIANGLE",
        ViewError::InvalidRectangleSize
        | ViewError::InvalidMeshVertex { .. }
        | ViewError::InvalidTexturedVertex { .. }
        | ViewError::InvalidIndexCount { .. }
        | ViewError::IndexOutOfBounds { .. }
        | ViewError::IndexedMeshTooLarge => "INVALID_INDEXED_MESH",
        ViewError::InvalidTexture(_) => "INVALID_TEXTURE",
        ViewError::InvalidTextureUvScale => "INVALID_TEXTURE_UV_SCALE",
        ViewError::InvalidTexturePairParameters => "INVALID_TEXTURE_PAIR_PARAMETERS",
        ViewError::InvalidUvDistortionParameters => "INVALID_UV_DISTORTION_PARAMETERS",
        ViewError::InvalidFragmentMaterialParameters => "INVALID_FRAGMENT_MATERIAL_PARAMETERS",
        ViewError::InvalidSprite { .. } => "INVALID_SPRITE",
        ViewError::InvalidSpriteRegion { .. } => "INVALID_SPRITE_REGION",
        ViewError::InvalidSpriteGroup { .. } => "INVALID_SPRITE_GROUP",
        ViewError::InvalidSpriteImageId => "INVALID_SPRITE_IMAGE_ID",
        ViewError::SpriteImageInUse => "SPRITE_IMAGE_IN_USE",
        ViewError::InvalidMeshId => "INVALID_MESH_ID",
        ViewError::InvalidPlacementId => "INVALID_PLACEMENT_ID",
        ViewError::MeshInUse => "MESH_IN_USE",
        ViewError::SceneIdExhausted => "SCENE_ID_EXHAUSTED",
        ViewError::DeviceLost => "DEVICE_LOST",
        _ => "SURFACE_ERROR",
    };
    let result = js_sys::Error::new(&error.to_string());
    js_sys::Reflect::set(&result, &"code".into(), &code.into())
        .expect("a new JavaScript Error is extensible");
    result.into()
}

#[wasm_bindgen]
pub fn circle_mesh(
    radius: f32,
    inner_radius: f32,
    sides: u32,
    red: f32,
    green: f32,
    blue: f32,
) -> Result<js_sys::Array, JsValue> {
    let mesh =
        IndexedMesh::circle(radius, inner_radius, sides, [red, green, blue]).map_err(js_error)?;
    Ok(mesh_positions_and_indices(&mesh))
}

#[wasm_bindgen]
pub fn rectangle_mesh(
    width: f32,
    height: f32,
    colors: &[f32],
    alternate_diagonal: bool,
) -> Result<js_sys::Array, JsValue> {
    let mesh = IndexedMesh::rectangle(
        width,
        height,
        quad_colors(colors)?,
        quad_diagonal(alternate_diagonal),
    )
    .map_err(js_error)?;
    Ok(mesh_positions_and_indices(&mesh))
}

fn mesh_positions_and_indices(mesh: &IndexedMesh) -> js_sys::Array {
    let positions: Vec<_> = mesh
        .vertices()
        .iter()
        .flat_map(|vertex| vertex.position)
        .collect();
    let data = js_sys::Array::new();
    data.push(&js_sys::Float32Array::from(positions.as_slice()));
    data.push(&js_sys::Uint32Array::from(mesh.indices()));
    data
}

fn quad_colors(colors: &[f32]) -> Result<[[f32; 3]; 4], JsValue> {
    let (colors, remainder) = colors.as_chunks::<3>();
    colors
        .try_into()
        .ok()
        .filter(|_| remainder.is_empty())
        .ok_or_else(|| JsError::new("Expected four RGB colors").into())
}

fn quad_diagonal(alternate: bool) -> QuadDiagonal {
    if alternate {
        QuadDiagonal::BottomLeftToTopRight
    } else {
        QuadDiagonal::TopLeftToBottomRight
    }
}

fn indexed_mesh(
    positions: &[f32],
    colors: &[f32],
    indices: &[u32],
) -> Result<IndexedMesh, JsValue> {
    let (positions, position_remainder) = positions.as_chunks::<2>();
    let (colors, color_remainder) = colors.as_chunks::<3>();
    if !position_remainder.is_empty()
        || !color_remainder.is_empty()
        || positions.len() != colors.len()
    {
        return Err(JsError::new("Expected one XY position and one RGB color per vertex").into());
    }
    let vertices: Vec<_> = positions
        .iter()
        .zip(colors)
        .map(|(&position, &color)| TriangleVertex { position, color })
        .collect();
    IndexedMesh::from_parts(vertices, indices).map_err(js_error)
}

pub(crate) fn transform_2d(columns: &[f32]) -> Result<Transform2d, JsValue> {
    let &[a, b, c, d, tx, ty] = columns else {
        return Err(js_error(ViewError::InvalidTransform2d));
    };
    Ok(Transform2d::from_columns([[a, b], [c, d], [tx, ty]]))
}

fn decode_image(bytes: js_sys::Uint8Array) -> Result<TextureImage, JsValue> {
    if bytes.length() as usize > TextureImage::MAX_ENCODED_BYTES {
        return Err(js_error(ViewError::InvalidTexture(
            "encoded image exceeds 32 MiB".into(),
        )));
    }
    TextureImage::decode(&bytes.to_vec()).map_err(js_error)
}

fn textured_mesh(vertices: &[f32], indices: &[u32]) -> Result<TexturedMesh, JsValue> {
    let (vertices, remainder) = vertices.as_chunks::<4>();
    if !remainder.is_empty() {
        return Err(JsError::new("Expected XY and UV components for each vertex").into());
    }
    let vertices: Vec<_> = vertices
        .iter()
        .map(|&[x, y, u, v]| TexturedVertex {
            position: [x, y],
            uv: [u, v],
        })
        .collect();
    TexturedMesh::from_parts(vertices, indices).map_err(js_error)
}

#[wasm_bindgen]
pub struct MeshHandle(MeshId);

#[wasm_bindgen]
pub struct PlacementHandle(PlacementId);

#[wasm_bindgen]
pub struct FragmentMaterialPreparation {
    inner: Rc<RefCell<Option<GfxFragmentMaterialPreparation>>>,
    prepared: Rc<RefCell<Option<FragmentMaterialPrepared>>>,
}

#[wasm_bindgen]
impl FragmentMaterialPreparation {
    pub fn prepare(&mut self) -> Result<js_sys::Promise, JsValue> {
        let preparation = self
            .inner
            .borrow_mut()
            .take()
            .ok_or_else(|| JsError::new("Fragment material preparation already started"))?;
        let prepared = Rc::clone(&self.prepared);
        Ok(wasm_bindgen_futures::future_to_promise(async move {
            let result = preparation.finish().await.map_err(js_error)?;
            *prepared.borrow_mut() = Some(result);
            Ok(JsValue::UNDEFINED)
        }))
    }
}

#[wasm_bindgen]
pub struct CanvasView {
    view: View,
    // Private, view-local keys let a typed array refer to the same image repeatedly
    // without moving a wasm-bindgen handle into the array.
    sprite_images: BTreeMap<u32, SpriteImageId>,
    last_sprite_key: u32,
}

#[wasm_bindgen]
impl CanvasView {
    pub fn set_control_panel(&mut self, title: String, widgets: &str) -> Result<(), JsValue> {
        let panel = crate::controls::configure(title, widgets)?;
        self.view.set_control_panel(Some(panel));
        Ok(())
    }

    pub fn clear_control_panel(&mut self) {
        self.view.set_control_panel(None);
    }

    pub fn set_control_value(&mut self, key: &str, value: &str) -> Result<(), JsValue> {
        let panel = self
            .view
            .control_panel()
            .ok_or_else(|| crate::controls::error("No control panel is configured"))?;
        crate::controls::set(panel, key, value)
    }

    pub fn update_controls(&mut self, events: &str, scale: f32) -> Result<String, JsValue> {
        let size = self.view.drawable_size();
        let panel = self
            .view
            .control_panel()
            .ok_or_else(|| crate::controls::error("No control panel is configured"))?;
        crate::controls::update(panel, size, scale, events)
    }

    pub async fn mount(canvas: HtmlCanvasElement) -> Result<CanvasView, JsValue> {
        let view = View::from_canvas(canvas).await.map_err(js_error)?;
        Ok(Self {
            view,
            sprite_images: BTreeMap::new(),
            last_sprite_key: 0,
        })
    }

    pub fn set_clear_color(
        &mut self,
        red: f64,
        green: f64,
        blue: f64,
        alpha: f64,
    ) -> Result<(), JsValue> {
        self.view
            .set_clear_color([red, green, blue, alpha])
            .map_err(js_error)
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        self.view.resize(width, height);
    }

    pub fn drawable_size(&self) -> js_sys::Array {
        self.view
            .drawable_size()
            .into_iter()
            .map(JsValue::from)
            .collect()
    }

    pub fn set_scene_clip(
        &mut self,
        x: u32,
        y: u32,
        width: u32,
        height: u32,
    ) -> Result<(), JsValue> {
        self.view
            .set_scene_clip(Some(PixelRect {
                origin: [x, y],
                size: [width, height],
            }))
            .map_err(js_error)
    }

    pub fn clear_scene_clip(&mut self) -> Result<(), JsValue> {
        self.view.set_scene_clip(None).map_err(js_error)
    }

    pub fn set_triangle(
        &mut self,
        colors: &[f32],
        positions: Option<Vec<f32>>,
    ) -> Result<(), JsValue> {
        let [r0, g0, b0, r1, g1, b1, r2, g2, b2] = colors else {
            return Err(JsError::new("Expected three RGB colors").into());
        };
        let colors = [[*r0, *g0, *b0], [*r1, *g1, *b1], [*r2, *g2, *b2]];
        let triangle = match positions.as_deref() {
            None => Triangle::primitive(colors),
            Some([x0, y0, x1, y1, x2, y2]) => {
                let positions = [[*x0, *y0], [*x1, *y1], [*x2, *y2]];
                Triangle::from_vertices(std::array::from_fn(|i| TriangleVertex {
                    position: positions[i],
                    color: colors[i],
                }))
            }
            Some(_) => return Err(JsError::new("Expected three XY positions").into()),
        }
        .map_err(js_error)?;
        self.view.set_triangle(triangle);
        Ok(())
    }

    pub fn set_quad(&mut self, colors: &[f32], alternate_diagonal: bool) -> Result<(), JsValue> {
        let mesh = IndexedMesh::quad(quad_colors(colors)?, quad_diagonal(alternate_diagonal))
            .map_err(js_error)?;
        self.view.set_indexed_mesh(mesh);
        Ok(())
    }

    pub fn set_indexed_mesh(
        &mut self,
        positions: &[f32],
        colors: &[f32],
        indices: &[u32],
    ) -> Result<(), JsValue> {
        self.view
            .set_indexed_mesh(indexed_mesh(positions, colors, indices)?);
        Ok(())
    }

    pub fn set_textured_mesh(
        &mut self,
        vertices: &[f32],
        indices: &[u32],
        bytes: js_sys::Uint8Array,
    ) -> Result<(), JsValue> {
        let mesh = textured_mesh(vertices, indices)?;
        let image = decode_image(bytes)?;
        self.view.set_textured_mesh(mesh, image).map_err(js_error)
    }

    pub fn set_texture_pair_mesh(
        &mut self,
        vertices: &[f32],
        indices: &[u32],
        a: js_sys::Uint8Array,
        b: js_sys::Uint8Array,
    ) -> Result<(), JsValue> {
        let mesh = textured_mesh(vertices, indices)?;
        let images = [decode_image(a)?, decode_image(b)?];
        self.view
            .set_texture_pair_mesh(mesh, images)
            .map_err(js_error)
    }

    pub fn set_uv_distortion_mesh(
        &mut self,
        vertices: &[f32],
        indices: &[u32],
        color: js_sys::Uint8Array,
        noise: js_sys::Uint8Array,
    ) -> Result<(), JsValue> {
        let mesh = textured_mesh(vertices, indices)?;
        let images = [decode_image(color)?, decode_image(noise)?];
        self.view
            .set_uv_distortion_mesh(mesh, images)
            .map_err(js_error)
    }

    pub fn set_uv_distortion_parameters(
        &mut self,
        strength_x: f32,
        strength_y: f32,
        phase_x: f32,
        phase_y: f32,
        noise_enabled: bool,
    ) -> Result<(), JsValue> {
        self.view
            .set_uv_distortion_parameters(UvDistortionParameters {
                strength: [strength_x, strength_y],
                phase: [phase_x, phase_y],
                noise_enabled,
            })
            .map_err(js_error)
    }

    pub fn register_sprite_image(&mut self, bytes: js_sys::Uint8Array) -> Result<u32, JsValue> {
        let key = self
            .last_sprite_key
            .checked_add(1)
            .ok_or_else(|| js_error(ViewError::SceneIdExhausted))?;
        let image = self
            .view
            .register_sprite_image(decode_image(bytes)?)
            .map_err(js_error)?;
        self.sprite_images.insert(key, image);
        self.last_sprite_key = key;
        Ok(key)
    }

    pub fn release_sprite_image(&mut self, key: u32) -> Result<(), JsValue> {
        let image = self
            .sprite_images
            .get(&key)
            .ok_or_else(|| js_error(ViewError::InvalidSpriteImageId))?;
        self.view.release_sprite_image(*image).map_err(js_error)?;
        self.sprite_images.remove(&key);
        Ok(())
    }

    fn sprite_draws(&self, options: &[u32], values: &[f32]) -> Result<Vec<SpriteDraw2d>, JsValue> {
        // One options row (image, flip, cutout, linear, has region, x, y, width, height)
        // and one XY/XY/XY/RGB row per draw.
        let (options, trailing_options) = options.as_chunks::<9>();
        let (values, trailing_values) = values.as_chunks::<9>();
        if !trailing_options.is_empty()
            || !trailing_values.is_empty()
            || options.len() != values.len()
        {
            return Err(
                JsError::new("Expected options and transform/tint rows for each sprite").into(),
            );
        }
        let mut draws = Vec::with_capacity(options.len());
        for (&[key, flip, cutout, linear, has_region, x, y, width, height], row) in
            options.iter().zip(values)
        {
            let image = self
                .sprite_images
                .get(&key)
                .ok_or_else(|| js_error(ViewError::InvalidSpriteImageId))?;
            if flip > 1 || cutout > 1 || linear > 1 || has_region > 1 {
                return Err(JsError::new("Expected binary sprite options").into());
            }
            let region = if has_region == 1 {
                Some(PixelRect {
                    origin: [x, y],
                    size: [width, height],
                })
            } else {
                None
            };
            draws.push(SpriteDraw2d {
                sprite: Sprite2d {
                    image: *image,
                    transform: transform_2d(&row[..6])?,
                    tint: [row[6], row[7], row[8]],
                    flip_x: flip == 1,
                    alpha: if cutout == 1 {
                        SpriteAlpha::Cutout
                    } else {
                        SpriteAlpha::Blend
                    },
                    filter: if linear == 1 {
                        TextureFilter::Linear
                    } else {
                        TextureFilter::Nearest
                    },
                },
                region,
            });
        }
        Ok(draws)
    }

    pub fn set_sprites(&mut self, options: &[u32], values: &[f32]) -> Result<(), JsValue> {
        let draws = self.sprite_draws(options, values)?;
        self.view.set_sprite_draws(&draws).map_err(js_error)
    }

    pub fn set_sprite_groups(
        &mut self,
        counts: &[u32],
        grayscale: &[f32],
        options: &[u32],
        values: &[f32],
    ) -> Result<(), JsValue> {
        if counts.len() != grayscale.len() {
            return Err(js_error(ViewError::InvalidSpriteGroup {
                index: counts.len().min(grayscale.len()),
            }));
        }
        for (index, &value) in grayscale.iter().enumerate() {
            if !value.is_finite() || !(0.0..=1.0).contains(&value) {
                return Err(js_error(ViewError::InvalidSpriteGroup { index }));
            }
        }
        let draws = self.sprite_draws(options, values)?;
        let mut groups = Vec::with_capacity(counts.len());
        let mut start = 0usize;
        for (index, &count) in counts.iter().enumerate() {
            let Some(end) = start.checked_add(count as usize) else {
                return Err(js_error(ViewError::InvalidSpriteGroup { index }));
            };
            if end > draws.len() {
                return Err(js_error(ViewError::InvalidSpriteGroup { index }));
            }
            groups.push(SpriteGroup2d {
                draws: &draws[start..end],
                grayscale: grayscale[index],
            });
            start = end;
        }
        if start != draws.len() {
            return Err(js_error(ViewError::InvalidSpriteGroup {
                index: counts.len().saturating_sub(1),
            }));
        }
        self.view.set_sprite_groups(&groups).map_err(js_error)
    }

    pub fn set_virtual_gamepad(&mut self, values: &[f32]) -> Result<(), JsValue> {
        let [
            board_width,
            board_height,
            joystick_x,
            joystick_y,
            joystick_radius,
            knob_radius,
            dead_zone,
            button_x,
            button_y,
            button_radius,
            palette @ ..,
        ] = values
        else {
            return Err(js_error(ViewError::InvalidVirtualGamepadConfig));
        };
        if palette.len() != 20 {
            return Err(js_error(ViewError::InvalidVirtualGamepadConfig));
        }
        let color = |index: usize| {
            let start = index * 4;
            [
                palette[start],
                palette[start + 1],
                palette[start + 2],
                palette[start + 3],
            ]
        };
        let config = VirtualGamepadConfig {
            board_size: [*board_width, *board_height],
            joystick_center: [*joystick_x, *joystick_y],
            joystick_radius: *joystick_radius,
            knob_radius: *knob_radius,
            dead_zone: *dead_zone,
            button_center: [*button_x, *button_y],
            button_radius: *button_radius,
            palette: VirtualGamepadPalette {
                base: color(0),
                knob: color(1),
                knob_active: color(2),
                button: color(3),
                button_active: color(4),
            },
        };
        self.view
            .set_virtual_gamepad(Some(config))
            .map_err(js_error)
    }

    pub fn clear_virtual_gamepad(&mut self) -> Result<(), JsValue> {
        self.view.set_virtual_gamepad(None).map_err(js_error)
    }

    pub fn set_virtual_gamepad_visible(&mut self, visible: bool) {
        self.view.set_virtual_gamepad_visible(visible);
    }

    pub fn update_virtual_gamepad(
        &mut self,
        kinds: &[u32],
        ids: &[i32],
        positions: &[f64],
    ) -> Result<js_sys::Array, JsValue> {
        if kinds.len() != ids.len() || positions.len() != kinds.len().saturating_mul(2) {
            return Err(JsError::new(
                "Expected one kind and ID and two positions for each touch change",
            )
            .into());
        }
        let mut changes = Vec::with_capacity(kinds.len());
        for (index, (&kind, &id)) in kinds.iter().zip(ids).enumerate() {
            let position = [positions[index * 2], positions[index * 2 + 1]];
            let event = match kind {
                0 => degu_gfx::TouchInputEvent::Start { id, position },
                1 => degu_gfx::TouchInputEvent::Move { id, position },
                2 => degu_gfx::TouchInputEvent::End { id },
                3 => degu_gfx::TouchInputEvent::Cancel { id },
                _ => return Err(JsError::new("Expected touch change kind 0..3").into()),
            };
            changes.push(event);
        }
        let state = self.view.update_virtual_gamepad(&changes);
        let [x, y] = state.direction;
        Ok([
            JsValue::from(f64::from(x)),
            JsValue::from(f64::from(y)),
            state.button_down.into(),
        ]
        .into_iter()
        .collect())
    }

    pub fn set_collider_overlays_2d(
        &mut self,
        columns: &[f32],
        shapes: &[u32],
        values: &[f32],
    ) -> Result<(), JsValue> {
        let world_to_clip =
            transform_2d(columns).map_err(|_| js_error(ViewError::InvalidColliderOverlay2d))?;
        let (values, trailing) = values.as_chunks::<8>();
        if !trailing.is_empty() || shapes.len() != values.len() {
            return Err(js_error(ViewError::InvalidColliderOverlay2d));
        }
        let mut overlays = Vec::with_capacity(shapes.len());
        for (&shape, &[x, y, width, height, red, green, blue, alpha]) in shapes.iter().zip(values) {
            let color = [red, green, blue, alpha];
            let overlay = match shape {
                0 => ColliderOverlay2d::Bounds {
                    center: [x, y],
                    size: [width, height],
                    color,
                },
                1 => ColliderOverlay2d::Circle {
                    center: [x, y],
                    radius: width,
                    color,
                },
                _ => return Err(js_error(ViewError::InvalidColliderOverlay2d)),
            };
            overlays.push(overlay);
        }
        self.view
            .set_collider_overlays_2d(world_to_clip, &overlays)
            .map_err(js_error)
    }

    pub fn set_texture_sampling(&mut self, repeat: bool, linear: bool) {
        let address = if repeat {
            TextureAddress::Repeat
        } else {
            TextureAddress::Clamp
        };
        let filter = if linear {
            TextureFilter::Linear
        } else {
            TextureFilter::Nearest
        };
        self.view
            .set_texture_sampling(TextureSampling { address, filter });
    }

    pub fn set_texture_color_space(&mut self, srgb: bool) {
        let color_space = if srgb {
            TextureColorSpace::Srgb
        } else {
            TextureColorSpace::Linear
        };
        self.view.set_texture_color_space(color_space);
    }

    pub fn set_texture_uv_scale(&mut self, u: f32, v: f32) -> Result<(), JsValue> {
        self.view.set_texture_uv_scale([u, v]).map_err(js_error)
    }

    pub fn set_texture_pair_sampling(
        &mut self,
        slot: &str,
        repeat: bool,
        linear: bool,
    ) -> Result<(), JsValue> {
        let slot = match slot {
            "a" => TextureSlot::A,
            "b" => TextureSlot::B,
            _ => return Err(JsError::new("Expected texture slot a or b").into()),
        };
        let address = if repeat {
            TextureAddress::Repeat
        } else {
            TextureAddress::Clamp
        };
        let filter = if linear {
            TextureFilter::Linear
        } else {
            TextureFilter::Nearest
        };
        self.view
            .set_texture_pair_sampling(slot, TextureSampling { address, filter });
        Ok(())
    }

    pub fn set_texture_pair_split(&mut self, x: u32) {
        self.view
            .set_texture_pair_parameters(TexturePairParameters::Split { x })
            .expect("valid texture pair split");
    }

    pub fn set_texture_pair_blend(&mut self, weight: f32) -> Result<(), JsValue> {
        self.view
            .set_texture_pair_parameters(TexturePairParameters::Blend { weight })
            .map_err(js_error)
    }

    pub fn begin_fragment_material_preparation(
        &mut self,
        vertices: &[f32],
        indices: &[u32],
        source: String,
    ) -> Result<FragmentMaterialPreparation, JsValue> {
        let mesh = textured_mesh(vertices, indices)?;
        let preparation = self
            .view
            .prepare_fragment_material(mesh, source)
            .map_err(js_error)?;
        Ok(FragmentMaterialPreparation {
            inner: Rc::new(RefCell::new(Some(preparation))),
            prepared: Rc::new(RefCell::new(None)),
        })
    }

    pub fn accept_fragment_material(
        &mut self,
        preparation: &FragmentMaterialPreparation,
    ) -> Result<String, JsValue> {
        let prepared = preparation.prepared.borrow_mut().take().ok_or_else(|| {
            JsError::new("Fragment material preparation has not finished successfully")
        })?;
        let result = self
            .view
            .accept_fragment_material(prepared)
            .map_err(js_error)?;
        let value = match result {
            FragmentMaterialResult::Installed => json!({"status": "installed"}),
            FragmentMaterialResult::Superseded => json!({"status": "superseded"}),
            FragmentMaterialResult::Rejected(diagnostic) => json!({
                "status": "rejected",
                "diagnostic": {
                    "code": diagnostic.code.as_str(),
                    "phase": diagnostic.phase.as_str(),
                    "message": diagnostic.message,
                    "location": diagnostic.location.map(|location| json!({
                        "line": location.line,
                        "column": location.column,
                    })),
                },
            }),
        };
        Ok(value.to_string())
    }

    pub fn set_fragment_material_parameters(&mut self, split: f32) -> Result<(), JsValue> {
        self.view
            .set_fragment_material_parameters(FragmentMaterialParameters { split })
            .map_err(js_error)
    }

    pub fn set_guide_mesh(
        &mut self,
        positions: &[f32],
        colors: &[f32],
        indices: &[u32],
    ) -> Result<(), JsValue> {
        self.view
            .set_guide_mesh(Some(indexed_mesh(positions, colors, indices)?));
        Ok(())
    }

    pub fn register_mesh(
        &mut self,
        positions: &[f32],
        colors: &[f32],
        indices: &[u32],
    ) -> Result<MeshHandle, JsValue> {
        self.view
            .register_mesh(indexed_mesh(positions, colors, indices)?)
            .map(MeshHandle)
            .map_err(js_error)
    }

    pub fn release_mesh(&mut self, mesh: &MeshHandle) -> Result<(), JsValue> {
        self.view.release_mesh(mesh.0).map_err(js_error)
    }

    pub fn add_placement(
        &mut self,
        mesh: &MeshHandle,
        columns: &[f32],
    ) -> Result<PlacementHandle, JsValue> {
        self.view
            .add_placement(mesh.0, transform_2d(columns)?)
            .map(PlacementHandle)
            .map_err(js_error)
    }

    pub fn set_placement_transform_2d(
        &mut self,
        placement: &PlacementHandle,
        columns: &[f32],
    ) -> Result<(), JsValue> {
        self.view
            .set_placement_transform_2d(placement.0, transform_2d(columns)?)
            .map_err(js_error)
    }

    pub fn remove_placement(&mut self, placement: &PlacementHandle) -> Result<(), JsValue> {
        self.view.remove_placement(placement.0).map_err(js_error)
    }

    pub fn clear_guide_mesh(&mut self) {
        self.view.set_guide_mesh(None);
    }

    pub fn draw(&mut self) -> Result<(), JsValue> {
        self.view.draw(|| {}).map_err(js_error)
    }

    pub fn set_transform_2d(&mut self, columns: &[f32]) -> Result<(), JsValue> {
        self.view
            .set_transform_2d(transform_2d(columns)?)
            .map_err(js_error)
    }

    pub fn set_inspection_2d(
        &mut self,
        columns: &[f32],
        local_axes: bool,
        world_axes: bool,
        axis_length: f32,
        grid_half_extent: Option<f32>,
        grid_spacing: Option<f32>,
    ) -> Result<(), JsValue> {
        let world_to_clip =
            transform_2d(columns).map_err(|_| js_error(ViewError::InvalidInspection2d))?;
        let grid = match (grid_half_extent, grid_spacing) {
            (None, None) => None,
            (Some(half_extent), Some(spacing)) => Some(Grid2d::new(half_extent, spacing)),
            _ => return Err(js_error(ViewError::InvalidInspection2d)),
        };
        let options = Inspection2d::default()
            .with_axes(local_axes, world_axes, axis_length)
            .with_grid(grid)
            .with_world_to_clip(world_to_clip);
        self.view.set_inspection_2d(Some(options)).map_err(js_error)
    }

    pub fn clear_inspection_2d(&mut self) -> Result<(), JsValue> {
        self.view.set_inspection_2d(None).map_err(js_error)
    }

    pub fn set_triangle_display(&mut self, display: &str) -> Result<(), JsValue> {
        self.view.set_triangle_display(triangle_display(display)?);
        Ok(())
    }

    pub fn set_guide_display(&mut self, display: &str) -> Result<(), JsValue> {
        self.view.set_guide_display(triangle_display(display)?);
        Ok(())
    }

    pub fn set_triangle_display_override(
        &mut self,
        display: Option<String>,
    ) -> Result<(), JsValue> {
        self.view
            .set_triangle_display_override(display.as_deref().map(triangle_display).transpose()?);
        Ok(())
    }
}

fn triangle_display(display: &str) -> Result<TriangleDisplay, JsValue> {
    match display {
        "fill" => Ok(TriangleDisplay::Fill),
        "lines" => Ok(TriangleDisplay::Lines),
        "overlay" => Ok(TriangleDisplay::Overlay),
        _ => Err(JsError::new("Expected fill, lines or overlay").into()),
    }
}
