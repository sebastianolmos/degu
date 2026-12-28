use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

#[cfg(not(target_arch = "wasm32"))]
use raw_window_handle::{HasDisplayHandle, HasWindowHandle};

use crate::{
    ColliderOverlay2d, FragmentMaterialParameters, FragmentMaterialPreparation,
    FragmentMaterialPrepared, FragmentMaterialResult, IndexedMesh, Inspection2d, MeshId, PixelRect,
    PlacementId, TextureColorSpace, TextureImage, TextureLoad, TexturePairParameters,
    TextureSampling, TextureSlot, TexturedMesh, Transform2d, Triangle, TriangleDisplay,
    UvDistortionParameters, VirtualGamepadConfig, VirtualGamepadState,
    collider_overlay_2d::ColliderOverlay2dDraw,
    inspection_2d::InspectionDraw,
    shared_draws::SharedDraws,
    sprites::{Sprite2d, SpriteDraw2d, SpriteGroup2d, SpriteImageId, Sprites},
    vertex_color::{VertexColorDraw, VertexColorPipelines},
    virtual_gamepad::VirtualGamepad,
};

#[derive(Debug, thiserror::Error)]
#[non_exhaustive]
pub enum ViewError {
    #[error("Could not initialize the GPU. {0}")]
    GpuUnavailable(String),
    #[error("Surface presentation failed. {0}")]
    Surface(String),
    #[error("Clear color components must be finite and between 0 and 1")]
    InvalidClearColor,
    #[error("2D transform coefficients must be finite")]
    InvalidTransform2d,
    #[error("This scene tree has no node with that identifier")]
    InvalidSceneNodeId,
    #[error("The 2D world transform has non-finite coefficients")]
    WorldTransformOverflow,
    #[error(
        "A 2D camera requires finite coordinates, positive logical size and zoom, and a finite, nondegenerate float32 projection"
    )]
    InvalidCamera2d,
    #[error("The scene clip rectangle requires positive dimensions and u32 pixel edges")]
    InvalidSceneClip,
    #[error(
        "2D inspection requires finite transform coefficients, positive finite lengths, and at most 256 grid steps on either side of the origin"
    )]
    InvalidInspection2d,
    #[error(
        "Collider overlays require a finite transform, at most 256 entries, positive finite float32 sizes or radii with finite extents, finite centers, and linear RGBA components in [0, 1]"
    )]
    InvalidColliderOverlay2d,
    #[error(
        "A virtual gamepad requires a finite positive board, positive radii with a positive knob below the joystick radius, a dead zone in [0, joystick radius), linear RGBA colors in [0, 1], touch zones inside the board and disjoint initial zones"
    )]
    InvalidVirtualGamepadConfig,
    #[error(
        "A circle requires at least three sides, finite radii with 0 <= inner radius < radius, and RGB in [0, 1]"
    )]
    InvalidCircle,
    #[error("A rectangle requires finite width and height with positive float32 half-extents")]
    InvalidRectangleSize,
    #[error(
        "Invalid triangle vertex {index} {attribute}: positions must be finite and colors must be between 0 and 1"
    )]
    InvalidTriangleVertex {
        index: usize,
        attribute: &'static str,
    },
    #[error(
        "Invalid mesh vertex {index} {attribute}: positions must be finite and colors must be between 0 and 1"
    )]
    InvalidMeshVertex {
        index: usize,
        attribute: &'static str,
    },
    #[error("Expected a nonzero multiple of three indices, received {count}")]
    InvalidIndexCount { count: usize },
    #[error("Index {index} at offset {offset} is outside the range 0..{vertex_count}")]
    IndexOutOfBounds {
        offset: usize,
        index: u32,
        vertex_count: usize,
    },
    #[error("Indexed mesh exceeds the supported GPU buffer size")]
    IndexedMeshTooLarge,
    #[error("Invalid textured mesh vertex {index}: {attribute} must be finite")]
    InvalidTexturedVertex {
        index: usize,
        attribute: &'static str,
    },
    #[error("Invalid texture: {0}")]
    InvalidTexture(String),
    #[error("Texture UV scale components must be finite")]
    InvalidTextureUvScale,
    #[error("Texture pair blend weight must be finite and between 0 and 1")]
    InvalidTexturePairParameters,
    #[error(
        "UV distortion strengths must be finite and between 0 and 1, and phases must be finite and between 0 and 1"
    )]
    InvalidUvDistortionParameters,
    #[error("Fragment material split must be finite and between 0 and 1")]
    InvalidFragmentMaterialParameters,
    #[error("Sprite {index} requires finite linear RGB tint components in [0, 1]")]
    InvalidSprite { index: usize },
    #[error(
        "Sprite {index} region must be a positive rectangle with exclusive edges within the registered image"
    )]
    InvalidSpriteRegion { index: usize },
    #[error("Sprite group {index} requires a finite grayscale factor between 0 and 1")]
    InvalidSpriteGroup { index: usize },
    #[error("This view has no registered sprite image with that identifier")]
    InvalidSpriteImageId,
    #[error("Remove all uses of this image from the sprite list before releasing it")]
    SpriteImageInUse,
    #[error("This view has no registered mesh with that identifier")]
    InvalidMeshId,
    #[error("This view has no placement with that identifier")]
    InvalidPlacementId,
    #[error("Remove all placements of this mesh before releasing it")]
    MeshInUse,
    #[error("Scene identifiers are exhausted")]
    SceneIdExhausted,
    #[error("The graphics device was lost")]
    DeviceLost,
}

fn gpu_unavailable(reason: impl std::fmt::Display) -> ViewError {
    #[cfg(not(target_arch = "wasm32"))]
    let recovery = "Check that a compatible GPU is available and update its driver. If WGPU_BACKEND is set, unset it and retry.";
    #[cfg(target_arch = "wasm32")]
    let recovery = "Enable hardware acceleration in your browser, then reload. If the issue persists, try another WebGPU-capable browser.";
    ViewError::GpuUnavailable(format!("{reason}. {recovery}"))
}

#[cfg(not(target_arch = "wasm32"))]
type SurfaceFactory = Box<
    dyn Fn(&wgpu::Instance) -> Result<wgpu::Surface<'static>, wgpu::CreateSurfaceError>
        + Send
        + Sync,
>;
#[cfg(target_arch = "wasm32")]
type SurfaceFactory =
    Box<dyn Fn(&wgpu::Instance) -> Result<wgpu::Surface<'static>, wgpu::CreateSurfaceError>>;

#[derive(Default)]
struct PresentationSize {
    requested: (u32, u32),
    configured: Option<(u32, u32)>,
}

impl PresentationSize {
    fn resize(&mut self, width: u32, height: u32) {
        self.requested = (width, height);
        if width == 0 || height == 0 {
            self.configured = None;
        }
    }

    fn prepare_frame(
        &mut self,
        configure: impl FnOnce(u32, u32) -> Result<(), ViewError>,
    ) -> Result<bool, ViewError> {
        let (width, height) = self.requested;
        if width == 0 || height == 0 {
            return Ok(false);
        }
        if self.configured != Some(self.requested) {
            configure(width, height)?;
            self.configured = Some(self.requested);
        }
        Ok(true)
    }
}

/// An independently configured window or canvas with a clear color and optional geometry.
pub struct View {
    id: u64,
    #[cfg(feature = "controls")]
    controls: Option<crate::controls::ControlDraw>,
    surface: Option<wgpu::Surface<'static>>,
    adapter: wgpu::Adapter,
    device: wgpu::Device,
    queue: wgpu::Queue,
    instance: wgpu::Instance,
    create_surface: SurfaceFactory,
    size: PresentationSize,
    clear_color: wgpu::Color,
    scene_clip: Option<PixelRect>,
    geometry: VertexColorDraw,
    inspection: InspectionDraw,
    collider_overlays: ColliderOverlay2dDraw,
    virtual_gamepad: VirtualGamepad,
    guides: VertexColorDraw,
    shared_draws: SharedDraws,
    sprites: Sprites,
    pipelines: Option<VertexColorPipelines>,
    geometry_display: TriangleDisplay,
    guide_display: TriangleDisplay,
    triangle_display_override: Option<TriangleDisplay>,
    device_lost: Arc<AtomicBool>,
}

impl View {
    /// Mount a window on the host display. The view retains the handle for surface recovery.
    #[cfg(not(target_arch = "wasm32"))]
    pub async fn from_window<W, D>(window: Arc<W>, display: D) -> Result<Self, ViewError>
    where
        W: HasWindowHandle + Send + Sync + 'static,
        D: HasDisplayHandle + std::fmt::Debug + Send + Sync + 'static,
    {
        let mut descriptor = wgpu::InstanceDescriptor::new_with_display_handle(Box::new(display));
        if cfg!(target_os = "windows") {
            // Avoid the Intel Vulkan startup failure observed in the native demo.
            descriptor.backends = wgpu::Backends::DX12;
        }
        descriptor.backends = descriptor.backends.with_env();
        Self::new(
            descriptor,
            Box::new(move |instance| {
                instance.create_surface(wgpu::SurfaceTarget::from_window_without_display(
                    Arc::clone(&window),
                ))
            }),
        )
        .await
    }

    /// Mount a canvas using the browser's WebGPU implementation.
    #[cfg(target_arch = "wasm32")]
    pub async fn from_canvas(canvas: web_sys::HtmlCanvasElement) -> Result<Self, ViewError> {
        let mut descriptor = wgpu::InstanceDescriptor::new_without_display_handle();
        descriptor.backends = wgpu::Backends::BROWSER_WEBGPU;
        Self::new(
            descriptor,
            Box::new(move |instance| {
                instance.create_surface(wgpu::SurfaceTarget::Canvas(canvas.clone()))
            }),
        )
        .await
    }

    async fn new(
        descriptor: wgpu::InstanceDescriptor,
        create_surface: SurfaceFactory,
    ) -> Result<Self, ViewError> {
        if !descriptor
            .backends
            .intersects(wgpu::Instance::enabled_backend_features())
        {
            return Err(gpu_unavailable(format_args!(
                "No graphics backend available for the requested selection ({:?})",
                descriptor.backends
            )));
        }
        let instance = wgpu::Instance::new(descriptor);
        let surface =
            create_surface(&instance).map_err(|error| ViewError::Surface(error.to_string()))?;
        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                compatible_surface: Some(&surface),
                ..Default::default()
            })
            .await
            .map_err(|error| {
                gpu_unavailable(format_args!(
                    "Could not find a compatible graphics adapter ({error})"
                ))
            })?;
        let (device, queue) = adapter
            .request_device(&wgpu::DeviceDescriptor::default())
            .await
            .map_err(|error| {
                gpu_unavailable(format_args!("Could not open the graphics device ({error})"))
            })?;
        let device_lost = Arc::new(AtomicBool::new(false));
        let lost = Arc::clone(&device_lost);
        device.set_device_lost_callback(move |_, _| lost.store(true, Ordering::Release));
        let id = crate::shared_draws::next_id()?;
        Ok(Self {
            id,
            #[cfg(feature = "controls")]
            controls: None,
            surface: Some(surface),
            adapter,
            device,
            queue,
            instance,
            create_surface,
            size: PresentationSize::default(),
            clear_color: wgpu::Color::BLACK,
            scene_clip: None,
            geometry: VertexColorDraw::default(),
            inspection: InspectionDraw::default(),
            collider_overlays: ColliderOverlay2dDraw::default(),
            virtual_gamepad: VirtualGamepad::default(),
            guides: VertexColorDraw::default(),
            shared_draws: SharedDraws::default(),
            sprites: Sprites::default(),
            pipelines: None,
            geometry_display: TriangleDisplay::Fill,
            guide_display: TriangleDisplay::Fill,
            triangle_display_override: None,
            device_lost,
        })
    }

    /// Set the physical pixel dimensions. Either zero dimension suspends acquisition.
    pub fn resize(&mut self, width: u32, height: u32) {
        let limit = self.device.limits().max_texture_dimension_2d;
        let width = width.min(limit);
        let height = height.min(limit);
        if width == 0 || height == 0 {
            self.virtual_gamepad.neutralize();
        }
        self.size.resize(width, height);
    }

    /// Physical extent for the next draw, including the device's size limit.
    pub fn drawable_size(&self) -> [u32; 2] {
        let (width, height) = self.size.requested;
        [width, height]
    }

    /// Restrict world draws to a drawable-pixel rectangle. Pass `None` to use the full view.
    ///
    /// The clear color and clip-space guides still cover the full drawable. The rectangle
    /// persists across resizes and is intersected with the effective drawable on each draw.
    /// A rejected update keeps the previous rectangle.
    pub fn set_scene_clip(&mut self, rect: Option<PixelRect>) -> Result<(), ViewError> {
        if rect.is_some_and(|rect| !rect.is_valid()) {
            return Err(ViewError::InvalidSceneClip);
        }
        self.scene_clip = rect;
        Ok(())
    }

    /// Set the linear RGBA clear color used by the next draw.
    pub fn set_clear_color(&mut self, [r, g, b, a]: [f64; 4]) -> Result<(), ViewError> {
        if [r, g, b, a]
            .into_iter()
            .any(|channel| !(0.0..=1.0).contains(&channel))
        {
            return Err(ViewError::InvalidClearColor);
        }
        self.clear_color = wgpu::Color { r, g, b, a };
        Ok(())
    }

    /// Replace the geometry used by the next draw with a triangle.
    pub fn set_triangle(&mut self, triangle: Triangle) {
        self.geometry.set_triangle(triangle);
    }

    /// Replace the geometry used by the next draw with a validated indexed mesh.
    pub fn set_indexed_mesh(&mut self, mesh: IndexedMesh) {
        self.geometry.set_indexed_mesh(mesh);
    }

    /// Replace the main geometry with an opaque, unlit textured triangle list.
    /// Success supersedes pending texture loads. Failure keeps the accepted geometry.
    pub fn set_textured_mesh(
        &mut self,
        mesh: TexturedMesh,
        image: TextureImage,
    ) -> Result<(), ViewError> {
        self.geometry
            .set_textured_mesh(&self.device, &self.queue, mesh, image)
    }

    /// Reserve the latest replacement while the host acquires and decodes its image.
    /// Keep drawing the last accepted geometry during the load.
    pub fn begin_texture_load(&mut self, mesh: TexturedMesh) -> TextureLoad {
        self.geometry.begin_texture_load(mesh)
    }

    /// Commit the latest load, or report its error while preserving the accepted geometry.
    /// Returns false for a superseded or foreign load. Closing the view discards pending loads.
    pub fn finish_texture_load(
        &mut self,
        load: TextureLoad,
        image: Result<TextureImage, ViewError>,
    ) -> Result<bool, ViewError> {
        self.geometry
            .finish_texture_load(&self.device, &self.queue, load, image)
    }

    /// Register straight-alpha sRGB pixels for reuse by sprites in this view.
    /// The image is uploaded once on first use, independently of the main texture.
    pub fn register_sprite_image(
        &mut self,
        image: TextureImage,
    ) -> Result<SpriteImageId, ViewError> {
        self.sprites
            .register(image, self.device.limits().max_texture_dimension_2d)
    }

    /// Replace the sprite list, drawn back to front after placements and before axes.
    /// A rejected list leaves the previous one intact. An empty slice clears only sprites.
    /// Equivalent to one group with grayscale `0.0`.
    ///
    /// ```
    /// use degu_gfx::{Sprite2d, SpriteAlpha, TextureFilter, TextureImage, Transform2d, View, ViewError};
    ///
    /// fn overlay(view: &mut View, bytes: &[u8]) -> Result<(), ViewError> {
    ///     let image = view.register_sprite_image(TextureImage::decode(bytes)?)?;
    ///     let left = Sprite2d {
    ///         image, transform: Transform2d::from_translation([-0.2, 0.0]),
    ///         tint: [0.0, 0.8, 1.0], flip_x: false,
    ///         alpha: SpriteAlpha::Blend, filter: TextureFilter::Linear,
    ///     };
    ///     let right = Sprite2d {
    ///         transform: Transform2d::from_translation([0.2, 0.0]),
    ///         tint: [1.0, 0.5, 0.0], flip_x: true, ..left
    ///     };
    ///     view.set_sprites(&[left, right])?;
    ///     view.draw(|| {})?;
    ///     view.set_sprites(&[])?;
    ///     view.release_sprite_image(image)
    /// }
    /// ```
    pub fn set_sprites(&mut self, draws: &[Sprite2d]) -> Result<(), ViewError> {
        self.sprites.set(draws)
    }

    /// Replace the sprite list with draws that each use the full image or an optional
    /// pixel region. `PixelRect` uses a top-left origin and exclusive right and bottom
    /// edges. Regions must be positive and fit within the registered image. A rejected
    /// list leaves the previous order and image uses intact. Changing only regions
    /// updates draw parameters without recreating the texture, sampler, quad or pipelines.
    /// Equivalent to one group with grayscale `0.0`.
    ///
    /// ```
    /// use degu_gfx::{
    ///     PixelRect, Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteImageId, TextureFilter,
    ///     TextureImage, Transform2d, View, ViewError,
    /// };
    ///
    /// fn draw_frame(view: &mut View, image: SpriteImageId, frame: u32) -> Result<(), ViewError> {
    ///     let transform = Transform2d::IDENTITY;
    ///     let sprite = Sprite2d {
    ///         image, transform,
    ///         tint: [1.0; 3], flip_x: false,
    ///         alpha: SpriteAlpha::Blend, filter: TextureFilter::Nearest,
    ///     };
    ///     let region = PixelRect { origin: [frame * 32, 0], size: [32, 32] };
    ///     view.set_sprite_draws(&[
    ///         SpriteDraw2d { sprite, region: None },
    ///         SpriteDraw2d { sprite, region: Some(region) },
    ///     ])
    /// }
    /// ```
    pub fn set_sprite_draws(&mut self, draws: &[SpriteDraw2d]) -> Result<(), ViewError> {
        self.sprites.set_draws(draws)
    }

    /// Replace sprites with ordered groups that share one grayscale factor per group.
    ///
    /// Each group's draws are appended in slice order, so group and draw order
    /// determine compositing. Empty groups draw nothing and an empty slice clears
    /// only sprites. `grayscale` must be finite and in `[0, 1]`: `0` keeps tinted
    /// linear RGB, while `1` replaces each channel with their average and preserves
    /// alpha. Blend averages tinted premultiplied color; Cutout averages straight
    /// color after tint and keeps its alpha threshold and opaque output. A rejected
    /// update reports [`ViewError::InvalidSpriteGroup`] or an existing sprite error
    /// with the draw's index in the flattened list, and leaves the previous list
    /// and image uses intact. Changing only a group's grayscale with the same draws
    /// updates that group's uniform without recreating textures, buffers for draws,
    /// shaders or pipelines. Regions follow [`View::set_sprite_draws`].
    ///
    /// ```
    /// use degu_gfx::{
    ///     Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteGroup2d, TextureFilter,
    ///     TextureImage, Transform2d, View, ViewError,
    /// };
    ///
    /// fn draw_groups(view: &mut View, bytes: &[u8]) -> Result<(), ViewError> {
    ///     let image = view.register_sprite_image(TextureImage::decode(bytes)?)?;
    ///     let sprite = Sprite2d {
    ///         image, transform: Transform2d::IDENTITY,
    ///         tint: [1.0; 3], flip_x: false,
    ///         alpha: SpriteAlpha::Blend, filter: TextureFilter::Linear,
    ///     };
    ///     let draw = SpriteDraw2d { sprite, region: None };
    ///     view.set_sprite_groups(&[
    ///         SpriteGroup2d { draws: &[draw], grayscale: 1.0 },
    ///         SpriteGroup2d { draws: &[draw], grayscale: 0.0 },
    ///     ])?;
    ///     view.draw(|| {})?;
    ///     view.set_sprite_groups(&[])?;
    ///     view.release_sprite_image(image)
    /// }
    /// ```
    pub fn set_sprite_groups(&mut self, groups: &[SpriteGroup2d<'_>]) -> Result<(), ViewError> {
        self.sprites.set_groups(groups)
    }

    /// Release a registered sprite image after removing its last use from the list.
    pub fn release_sprite_image(&mut self, image: SpriteImageId) -> Result<(), ViewError> {
        self.sprites.release(image)
    }

    /// Set the address and filter modes for the current and later main textured draws.
    pub fn set_texture_sampling(&mut self, sampling: TextureSampling) {
        self.geometry.texture_settings.sampling = sampling;
    }

    /// Select how RGB bytes are sampled. This reuses the current texture upload.
    pub fn set_texture_color_space(&mut self, color_space: TextureColorSpace) {
        self.geometry.texture_settings.color_space = color_space;
    }

    /// Multiply each interpolated UV component by its corresponding finite scale.
    /// The default is [1, 1]. A rejected value leaves the previous scale intact.
    pub fn set_texture_uv_scale(&mut self, scale: [f32; 2]) -> Result<(), ViewError> {
        self.geometry.texture_settings.set_uv_scale(scale)
    }

    /// Replace the main geometry with an opaque mesh that samples two sRGB images
    /// through independent samplers. Validation checks both images before replacing
    /// the accepted geometry. Success cancels pending single-texture loads.
    pub fn set_texture_pair_mesh(
        &mut self,
        mesh: TexturedMesh,
        images: [TextureImage; 2],
    ) -> Result<(), ViewError> {
        self.geometry
            .set_texture_pair_mesh(&self.device, &self.queue, mesh, images)
    }

    /// Set Clamp or Repeat and Nearest or Linear for one slot of the texture pair.
    /// Both slots read sRGB color. Settings persist across geometry replacements.
    pub fn set_texture_pair_sampling(&mut self, slot: TextureSlot, sampling: TextureSampling) {
        self.geometry.set_texture_pair_sampling(slot, sampling);
    }

    /// Split at an integer drawable X column or blend by weight in linear RGB.
    /// A rejected blend weight leaves the previous mode and value intact.
    pub fn set_texture_pair_parameters(
        &mut self,
        parameters: TexturePairParameters,
    ) -> Result<(), ViewError> {
        self.geometry.set_texture_pair_parameters(parameters)
    }

    /// Replace the main geometry with an opaque XY/UV mesh that shifts color
    /// lookups using two waves and an optional linear noise map. The first image
    /// is read as sRGB color and the second as linear `Rgba8Unorm` noise data.
    /// Both use Repeat and Linear sampling. Validation checks both images before
    /// replacing the accepted geometry. Success cancels pending single-texture loads.
    pub fn set_uv_distortion_mesh(
        &mut self,
        mesh: TexturedMesh,
        images: [TextureImage; 2],
    ) -> Result<(), ViewError> {
        self.geometry
            .set_uv_distortion_mesh(&self.device, &self.queue, mesh, images)
    }

    /// Set displacement strengths in `[0, 1]` UV units, phases in `[0, 1)`
    /// cycles and whether noise perturbs both waves. Rejected values preserve
    /// the accepted parameters. Settings persist across geometry replacements.
    pub fn set_uv_distortion_parameters(
        &mut self,
        parameters: UvDistortionParameters,
    ) -> Result<(), ViewError> {
        self.geometry.set_uv_distortion_parameters(parameters)
    }

    /// Start preparing an opaque editable fragment material for this view's
    /// current target format. The returned preparation owns its GPU work and
    /// does not borrow the view while validation waits. Only the latest request
    /// for the same view, geometry revision and target format can be accepted.
    pub fn prepare_fragment_material(
        &mut self,
        mesh: TexturedMesh,
        source: impl Into<String>,
    ) -> Result<FragmentMaterialPreparation, ViewError> {
        if self.device_lost.load(Ordering::Acquire) {
            return Err(ViewError::DeviceLost);
        }
        let format = self.target_format()?;
        let pipelines = self
            .pipelines
            .get_or_insert_with(|| VertexColorPipelines::new(&self.device));
        self.geometry.begin_fragment_material(
            self.id,
            &self.device,
            &pipelines.bindings,
            format,
            Arc::clone(&self.device_lost),
            mesh,
            source.into(),
        )
    }

    /// Accept a prepared candidate if it is still the latest request for this
    /// view, geometry and target format. Shader rejections leave the accepted
    /// material, geometry, parameters and pending texture load intact.
    pub fn accept_fragment_material(
        &mut self,
        prepared: FragmentMaterialPrepared,
    ) -> Result<FragmentMaterialResult, ViewError> {
        let format = self.target_format()?;
        Ok(self
            .geometry
            .accept_fragment_material(self.id, prepared, format))
    }

    /// Set the typed split parameter for the editable fragment material. The
    /// split must be a finite float32 in `[0, 1]`. Settings persist across
    /// geometry replacements and rejected candidates.
    pub fn set_fragment_material_parameters(
        &mut self,
        parameters: FragmentMaterialParameters,
    ) -> Result<(), ViewError> {
        self.geometry.set_fragment_material_parameters(parameters)
    }

    /// Register an indexed mesh that can be used by multiple placements in this view.
    /// The view uploads the mesh when it first draws a placement that uses it.
    pub fn register_mesh(&mut self, mesh: IndexedMesh) -> Result<MeshId, ViewError> {
        self.shared_draws.register_mesh(mesh)
    }

    /// Release a mesh after all its placements have been removed.
    pub fn release_mesh(&mut self, mesh: MeshId) -> Result<(), ViewError> {
        self.shared_draws.release_mesh(mesh)
    }

    /// Add an independently transformed placement of a mesh registered in this view.
    /// Placements draw in insertion order, after the main geometry and before the guide.
    pub fn add_placement(
        &mut self,
        mesh: MeshId,
        transform: Transform2d,
    ) -> Result<PlacementId, ViewError> {
        self.shared_draws.add_placement(mesh, transform)
    }

    /// Change this placement's affine transform for the next acquired frame.
    /// A rejected transform leaves its previous value intact.
    pub fn set_placement_transform_2d(
        &mut self,
        placement: PlacementId,
        transform: Transform2d,
    ) -> Result<(), ViewError> {
        self.shared_draws
            .set_placement_transform_2d(placement, transform)
    }

    /// Remove a placement. Its mesh stays registered until explicitly released.
    pub fn remove_placement(&mut self, placement: PlacementId) -> Result<(), ViewError> {
        self.shared_draws.remove_placement(placement)
    }

    /// Replace the optional guide mesh drawn over the main geometry in clip space.
    /// Guide positions are independent of the main geometry transform.
    pub fn set_guide_mesh(&mut self, mesh: Option<IndexedMesh>) {
        if let Some(mesh) = mesh {
            self.guides.set_indexed_mesh(mesh);
        } else {
            self.guides = VertexColorDraw::default();
        }
    }

    /// Map geometry XY coordinates into clip space. The default is identity.
    ///
    /// The transform applies to the next drawn frame and persists across
    /// geometry changes and resizes. Non-finite input leaves it unchanged.
    pub fn set_transform_2d(&mut self, transform: Transform2d) -> Result<(), ViewError> {
        self.geometry.set_transform_2d(transform)
    }

    /// Replace the optional 2D inspection settings for the next frame.
    /// Pass `None` to hide all aids. An invalid update keeps the previous settings.
    pub fn set_inspection_2d(&mut self, options: Option<Inspection2d>) -> Result<(), ViewError> {
        self.inspection.set(options.unwrap_or_default())
    }

    /// Replace the ordered collider overlays drawn in world space for the next frame.
    ///
    /// Each overlay uses the supplied world-to-clip transform and the scene clip,
    /// draws after sprites and before inspection axes, guides and controls, and
    /// blends premultiplied linear color in list order without depth. Bounds draw
    /// four rectangle edges; circles draw a 64-sided disk. Colors are linear RGBA
    /// with straight alpha. The view copies the list, accepts at most 256 entries
    /// and starts empty. A valid empty list clears the overlays. An invalid
    /// transform, list or shape reports [`ViewError::InvalidColliderOverlay2d`]
    /// and leaves the previous transform and list intact. The state persists
    /// across resizes and zero-size suspension.
    ///
    /// ```
    /// use degu_gfx::{ColliderOverlay2d, Transform2d, View, ViewError};
    ///
    /// fn draw_aids(view: &mut View, world_to_clip: Transform2d) -> Result<(), ViewError> {
    ///     view.set_collider_overlays_2d(
    ///         world_to_clip,
    ///         &[
    ///             ColliderOverlay2d::Bounds {
    ///                 center: [0.0, 0.0],
    ///                 size: [1.0, 0.5],
    ///                 color: [0.2, 0.9, 1.0, 1.0],
    ///             },
    ///             ColliderOverlay2d::Circle {
    ///                 center: [0.0, 0.0],
    ///                 radius: 0.25,
    ///                 color: [1.0, 0.7, 0.1, 0.5],
    ///             },
    ///         ],
    ///     )?;
    ///     view.draw(|| {})?;
    ///     view.set_collider_overlays_2d(world_to_clip, &[])
    /// }
    /// ```
    pub fn set_collider_overlays_2d(
        &mut self,
        world_to_clip: Transform2d,
        overlays: &[ColliderOverlay2d],
    ) -> Result<(), ViewError> {
        self.collider_overlays.set(world_to_clip, overlays)
    }

    /// Configure or remove the optional virtual gamepad for this view.
    ///
    /// The board and controls use logical top-left coordinates fitted uniformly
    /// to the drawable, independently of the game camera. A valid configuration
    /// starts visible when first attached, neutralizes any active contacts and is
    /// drawn after the scene, sprites, collider overlays and guides but before the
    /// controls panel, clipped to its own fitted board. An invalid configuration
    /// reports [`ViewError::InvalidVirtualGamepadConfig`] and preserves drawing,
    /// configuration and values. Pass `None` to remove it.
    ///
    /// ```
    /// use degu_gfx::{
    ///     View, ViewError, VirtualGamepadConfig, VirtualGamepadPalette,
    /// };
    ///
    /// fn attach(view: &mut View) -> Result<(), ViewError> {
    ///     let config = VirtualGamepadConfig {
    ///         board_size: [480.0, 270.0],
    ///         joystick_center: [72.0, 202.0],
    ///         joystick_radius: 40.0,
    ///         knob_radius: 18.0,
    ///         dead_zone: 6.0,
    ///         button_center: [408.0, 202.0],
    ///         button_radius: 36.0,
    ///         palette: VirtualGamepadPalette {
    ///             base: [0.1, 0.14, 0.18, 1.0],
    ///             knob: [0.75, 0.8, 0.85, 1.0],
    ///             knob_active: [0.2, 0.75, 1.0, 1.0],
    ///             button: [0.2, 0.55, 0.35, 1.0],
    ///             button_active: [1.0, 0.55, 0.15, 1.0],
    ///         },
    ///     };
    ///     view.set_virtual_gamepad(Some(config))
    /// }
    /// ```
    pub fn set_virtual_gamepad(
        &mut self,
        config: Option<VirtualGamepadConfig>,
    ) -> Result<(), ViewError> {
        self.virtual_gamepad.set_config(config)
    }

    /// Show or hide the virtual gamepad. Hiding removes its drawing and
    /// neutralizes active contacts; showing it again starts at rest. A rejected
    /// configuration is not affected by this flag.
    pub fn set_virtual_gamepad_visible(&mut self, visible: bool) {
        self.virtual_gamepad.set_visible(visible);
    }

    /// Apply accepted touch changes in order and return the effective gamepad values.
    ///
    /// Contacts acquire a free control only when a start falls inside its initial
    /// touch zone. An owner retains its control until that identifier ends or is
    /// cancelled. The direction uses X right and Y up with length at most 1; the
    /// dead zone remaps the remaining radius linearly and saturates beyond the
    /// edge. Invalid positions, duplicate starts, inactive moves and unknown
    /// terminals are ignored. Hidden gamepads, removed configurations and empty
    /// drawables neutralize contacts and return a neutral state. Touch changes
    /// come from [`crate::InputState::take_touch_changes`] or the facade's
    /// `readTouches`.
    pub fn update_virtual_gamepad(
        &mut self,
        changes: &[crate::TouchInputEvent],
    ) -> VirtualGamepadState {
        self.virtual_gamepad.update(changes, self.drawable_size())
    }

    /// Select the main geometry display. The default is filled.
    pub fn set_triangle_display(&mut self, display: TriangleDisplay) {
        self.geometry_display = display;
    }

    /// Select the guide mesh display. The default is filled.
    pub fn set_guide_display(&mut self, display: TriangleDisplay) {
        self.guide_display = display;
    }

    /// Select a display mode for all geometry, including guides.
    /// Pass `None` to use the individual modes again.
    pub fn set_triangle_display_override(&mut self, display: Option<TriangleDisplay>) {
        self.triangle_display_override = display;
    }

    fn render_target_format(surface_format: wgpu::TextureFormat) -> wgpu::TextureFormat {
        if cfg!(target_arch = "wasm32") {
            surface_format.add_srgb_suffix()
        } else {
            surface_format
        }
    }

    fn target_format(&self) -> Result<wgpu::TextureFormat, ViewError> {
        let surface = self.surface.as_ref().ok_or_else(|| {
            ViewError::Surface("The surface is unavailable until it is recreated".into())
        })?;
        let config = surface
            .get_default_config(&self.adapter, 1, 1)
            .ok_or_else(|| {
                ViewError::Surface("The graphics adapter cannot configure the surface".into())
            })?;
        Ok(Self::render_target_format(config.format))
    }

    /// Replace or remove the optional overlay. The panel belongs to this view when attached.
    #[cfg(feature = "controls")]
    pub fn set_control_panel(&mut self, panel: Option<crate::ControlPanel>) {
        self.controls = panel.map(crate::controls::ControlDraw::new);
    }

    /// Access the configured overlay before drawing the scene.
    #[cfg(feature = "controls")]
    pub fn control_panel(&mut self) -> Option<&mut crate::ControlPanel> {
        self.controls
            .as_mut()
            .map(crate::controls::ControlDraw::panel)
    }

    /// Render and present a frame when ready. The host callback runs just before presentation.
    pub fn draw(&mut self, before_present: impl FnOnce()) -> Result<(), ViewError> {
        use wgpu::CurrentSurfaceTexture;

        // Allow one immediate retry after repairing the surface.
        for _ in 0..2 {
            if self.device_lost.load(Ordering::Acquire) {
                return Err(ViewError::DeviceLost);
            }
            let ready = self.size.prepare_frame(|width, height| {
                let surface = match &self.surface {
                    Some(surface) => surface,
                    None => self.surface.insert(
                        (self.create_surface)(&self.instance)
                            .map_err(|error| ViewError::Surface(error.to_string()))?,
                    ),
                };
                let mut config = surface
                    .get_default_config(&self.adapter, width, height)
                    .ok_or_else(|| {
                        ViewError::Surface(
                            "The graphics adapter cannot configure the surface".into(),
                        )
                    })?;
                let render_format = Self::render_target_format(config.format);
                if render_format != config.format {
                    // WebGPU canvases require the unorm base format. The sRGB view
                    // encodes linear fragment output and clear colors on write.
                    config.view_formats.push(render_format);
                }
                surface.configure(&self.device, &config);
                Ok(())
            })?;
            if !ready {
                return Ok(());
            }

            let surface = self.surface.as_ref().expect("a configured surface exists");
            let frame = match surface.get_current_texture() {
                CurrentSurfaceTexture::Success(frame) => frame,
                CurrentSurfaceTexture::Suboptimal(frame) => {
                    self.size.configured = None;
                    frame
                }
                CurrentSurfaceTexture::Timeout | CurrentSurfaceTexture::Occluded => return Ok(()),
                CurrentSurfaceTexture::Outdated => {
                    self.size.configured = None;
                    continue;
                }
                CurrentSurfaceTexture::Lost => {
                    self.surface = None;
                    self.size.configured = None;
                    continue;
                }
                CurrentSurfaceTexture::Validation => {
                    return Err(ViewError::Surface(
                        "Surface acquisition failed validation".into(),
                    ));
                }
            };
            self.present(frame, before_present);
            return Ok(());
        }
        Ok(())
    }

    fn present(&mut self, frame: wgpu::SurfaceTexture, before_present: impl FnOnce()) {
        self.geometry.display = self
            .triangle_display_override
            .unwrap_or(self.geometry_display);
        self.guides.display = self.triangle_display_override.unwrap_or(self.guide_display);
        let placement_display = self.triangle_display_override.unwrap_or_default();
        let format = Self::render_target_format(frame.texture.format());
        let has_geometry = self.geometry.has_geometry();
        if has_geometry
            || self.guides.has_geometry()
            || self.shared_draws.has_placements()
            || self.sprites.has_draws()
            || self.inspection.has_draws(has_geometry)
            || self.collider_overlays.has_draws()
            || self.virtual_gamepad.is_active()
        {
            let pipelines = self
                .pipelines
                .get_or_insert_with(|| VertexColorPipelines::new(&self.device));
            self.geometry
                .prepare(&self.device, &self.queue, pipelines, format);
            self.shared_draws.prepare(
                &self.device,
                &self.queue,
                pipelines,
                format,
                placement_display,
            );
            self.sprites
                .prepare(&self.device, &self.queue, pipelines, format);
            self.collider_overlays
                .prepare(&self.device, &self.queue, &pipelines.bindings, format);
            self.guides
                .prepare(&self.device, &self.queue, pipelines, format);
            self.inspection
                .prepare(&self.device, &self.queue, pipelines, format, has_geometry);
        }
        let drawable = self.drawable_size();
        let gamepad_clip = if let Some(pipelines) = &self.pipelines {
            self.virtual_gamepad.prepare(
                &self.device,
                &self.queue,
                &pipelines.bindings,
                format,
                drawable,
            )
        } else {
            None
        };
        let color = self.clear_color;
        let view = frame.texture.create_view(&wgpu::TextureViewDescriptor {
            format: Some(format),
            ..Default::default()
        });
        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor::default());

        // The load operation fills the attachment when the pass begins.
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("View"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &view,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(color),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        if let Some(pipelines) = &self.pipelines {
            let drawable = self.drawable_size();
            if clip_scene(&mut pass, self.scene_clip, drawable) {
                self.inspection.draw_grid(&mut pass, pipelines);
                self.geometry.draw(&mut pass, pipelines);
                self.shared_draws
                    .draw(&mut pass, pipelines, placement_display);
                self.sprites.draw(&mut pass);
                self.collider_overlays.draw(&mut pass);
                self.inspection
                    .draw_axes(&mut pass, pipelines, &self.geometry);
                if self.scene_clip.is_some() && self.guides.has_geometry() {
                    pass.set_scissor_rect(0, 0, drawable[0], drawable[1]);
                }
            }
            self.guides.draw(&mut pass, pipelines);
            if let Some(clip) = gamepad_clip {
                pass.set_scissor_rect(clip.origin[0], clip.origin[1], clip.size[0], clip.size[1]);
                self.virtual_gamepad.draw(&mut pass);
            }
        }
        drop(pass);

        #[cfg(feature = "controls")]
        {
            let size = self.drawable_size();
            if let Some(controls) = &mut self.controls {
                controls.paint(&self.device, &self.queue, &mut encoder, &view, format, size);
            }
        }

        self.queue.submit([encoder.finish()]);
        before_present();
        self.queue.present(frame);
    }
}

pub(crate) fn clip_scene(
    pass: &mut wgpu::RenderPass<'_>,
    rect: Option<PixelRect>,
    drawable: [u32; 2],
) -> bool {
    if let Some(rect) = rect {
        let Some(rect) = rect.within(drawable) else {
            return false;
        };
        pass.set_scissor_rect(rect.origin[0], rect.origin[1], rect.size[0], rect.size[1]);
    }
    true
}

#[cfg(test)]
mod tests {
    use super::{PresentationSize, ViewError};

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    fn unavailable_backend_fails_before_creating_a_surface() {
        let mut descriptor = wgpu::InstanceDescriptor::new_without_display_handle();
        descriptor.backends = wgpu::Backends::BROWSER_WEBGPU;
        let result = pollster::block_on(super::View::new(
            descriptor,
            Box::new(|_| panic!("created a surface without a supported backend")),
        ));
        let Err(error @ ViewError::GpuUnavailable(_)) = result else {
            panic!("expected GpuUnavailable for a browser-only backend on native");
        };
        let message = error.to_string();
        assert!(message.contains("No graphics backend available"));
        assert!(message.contains("unset it and retry"));
    }

    #[test]
    fn suspends_at_either_zero_dimension_and_reconfigures_on_restore() {
        for (width, height) in [(0, 480), (640, 0)] {
            let mut size = PresentationSize::default();
            size.resize(640, 480);
            assert!(size.prepare_frame(|_, _| Ok(())).unwrap());
            size.resize(width, height);
            assert!(
                !size
                    .prepare_frame(|_, _| panic!("configured at zero size"))
                    .unwrap()
            );
            size.resize(640, 480);
            let mut restored = None;
            assert!(
                size.prepare_frame(|w, h| {
                    restored = Some((w, h));
                    Ok(())
                })
                .unwrap()
            );
            assert_eq!(restored, Some((640, 480)));
        }
    }

    #[test]
    fn coalesces_resizes_and_reconfigures_after_invalidation() {
        let mut size = PresentationSize::default();
        size.resize(640, 480);
        size.resize(800, 600);
        assert!(
            size.prepare_frame(|w, h| {
                assert_eq!((w, h), (800, 600));
                Ok(())
            })
            .unwrap()
        );
        assert!(
            size.prepare_frame(|_, _| panic!("configured twice"))
                .unwrap()
        );
        size.configured = None;
        assert!(
            size.prepare_frame(|_, _| Err(ViewError::Surface("configuration failed".into())))
                .is_err()
        );
        assert_eq!(size.configured, None);
        assert!(size.prepare_frame(|_, _| Ok(())).unwrap());
    }
}
