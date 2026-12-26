use wgpu::util::DeviceExt;

use crate::{
    TextureAddress, TextureColorSpace, TextureFilter, TextureImage, TextureSampling, TexturedMesh,
    ViewError,
};

/// Selects one texture and sampler pair in a two-sampler material.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TextureSlot {
    A,
    B,
}

impl TextureSlot {
    pub(crate) fn index(self) -> usize {
        match self {
            Self::A => 0,
            Self::B => 1,
        }
    }
}

/// Selects how a two-sampler material combines its two samples.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TexturePairParameters {
    /// Show texture A left of the integer drawable X column and texture B from that column on.
    Split { x: u32 },
    /// Blend A and B in linear RGB. A weight of 0 shows A and 1 shows B.
    Blend { weight: f32 },
}

impl Default for TexturePairParameters {
    fn default() -> Self {
        Self::Blend { weight: 0.0 }
    }
}

#[derive(Default)]
pub(crate) struct TexturePairSettings {
    pub(crate) sampling: [TextureSampling; 2],
    pub(crate) parameters: TexturePairParameters,
}

impl TexturePairSettings {
    pub(crate) fn set_parameters(
        &mut self,
        parameters: TexturePairParameters,
    ) -> Result<(), ViewError> {
        if let TexturePairParameters::Blend { weight } = parameters
            && (!weight.is_finite() || !(0.0..=1.0).contains(&weight))
        {
            return Err(ViewError::InvalidTexturePairParameters);
        }
        self.parameters = parameters;
        Ok(())
    }
}

/// Typed parameters for the opaque UV distortion material.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct UvDistortionParameters {
    /// Displacement strength in UV units for X and Y, each in `[0, 1]`.
    pub strength: [f32; 2],
    /// Phase in cycles for X and Y, each in `[0, 1)`.
    pub phase: [f32; 2],
    /// Average each wave with its linear noise channel when true.
    pub noise_enabled: bool,
}

impl UvDistortionParameters {
    fn validate(self) -> Result<(), ViewError> {
        if self
            .strength
            .into_iter()
            .any(|value| !value.is_finite() || !(0.0..=1.0).contains(&value))
            || self
                .phase
                .into_iter()
                .any(|value| !value.is_finite() || !(0.0..1.0).contains(&value))
        {
            return Err(ViewError::InvalidUvDistortionParameters);
        }
        Ok(())
    }
}

#[derive(Default)]
pub(crate) struct UvDistortionSettings {
    pub(crate) parameters: UvDistortionParameters,
}

impl UvDistortionSettings {
    pub(crate) fn set_parameters(
        &mut self,
        parameters: UvDistortionParameters,
    ) -> Result<(), ViewError> {
        parameters.validate()?;
        self.parameters = parameters;
        Ok(())
    }
}

pub(crate) struct TextureDrawSettings {
    pub(crate) sampling: TextureSampling,
    pub(crate) color_space: TextureColorSpace,
    uv_scale: [f32; 2],
}

impl Default for TextureDrawSettings {
    fn default() -> Self {
        Self {
            sampling: TextureSampling::default(),
            color_space: TextureColorSpace::default(),
            uv_scale: [1.0; 2],
        }
    }
}

impl TextureDrawSettings {
    pub(crate) fn set_uv_scale(&mut self, scale: [f32; 2]) -> Result<(), ViewError> {
        if !scale.into_iter().all(f32::is_finite) {
            return Err(ViewError::InvalidTextureUvScale);
        }
        self.uv_scale = scale;
        Ok(())
    }
}

pub(crate) struct TexturePipeline {
    layout: wgpu::BindGroupLayout,
    format: wgpu::TextureFormat,
    pipeline: wgpu::RenderPipeline,
}

impl TexturePipeline {
    pub(crate) fn prepare<'a>(
        cached: &'a mut Option<Self>,
        device: &wgpu::Device,
        transform_layout: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
    ) -> &'a Self {
        if cached.as_ref().is_none_or(|state| state.format != format) {
            let layout = cached.as_ref().map_or_else(
                || texture_layout(device, true),
                |state| state.layout.clone(),
            );
            let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some("Unlit texture and 2D transform"),
                bind_group_layouts: &[Some(transform_layout), Some(&layout)],
                immediate_size: 0,
            });
            let shader =
                device.create_shader_module(wgpu::include_wgsl!("shaders/unlit-texture.wgsl"));
            let pipeline = textured_pipeline(
                device,
                &pipeline_layout,
                &shader,
                format,
                None,
                None,
                "Unlit texture",
            );
            *cached = Some(Self {
                layout,
                format,
                pipeline,
            });
        }
        cached.as_ref().expect("prepared texture pipeline")
    }
}

pub(crate) struct TexturePairPipeline {
    layout: wgpu::BindGroupLayout,
    format: wgpu::TextureFormat,
    pipeline: wgpu::RenderPipeline,
}

impl TexturePairPipeline {
    pub(crate) fn prepare<'a>(
        cached: &'a mut Option<Self>,
        device: &wgpu::Device,
        transform_layout: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
    ) -> &'a Self {
        if cached.as_ref().is_none_or(|state| state.format != format) {
            let layout = cached.as_ref().map_or_else(
                || {
                    two_texture_layout(
                        device,
                        "Texture pair material",
                        size_of::<PairUniform>() as u64,
                    )
                },
                |state| state.layout.clone(),
            );
            let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some("Two samplers and 2D transform"),
                bind_group_layouts: &[Some(transform_layout), Some(&layout)],
                immediate_size: 0,
            });
            let shader =
                device.create_shader_module(wgpu::include_wgsl!("shaders/two-samplers.wgsl"));
            let pipeline = textured_pipeline(
                device,
                &pipeline_layout,
                &shader,
                format,
                None,
                None,
                "Two samplers",
            );
            *cached = Some(Self {
                layout,
                format,
                pipeline,
            });
        }
        cached.as_ref().expect("prepared texture pair pipeline")
    }
}

pub(crate) struct UvDistortionPipeline {
    layout: wgpu::BindGroupLayout,
    format: wgpu::TextureFormat,
    pipeline: wgpu::RenderPipeline,
}

impl UvDistortionPipeline {
    pub(crate) fn prepare<'a>(
        cached: &'a mut Option<Self>,
        device: &wgpu::Device,
        transform_layout: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
    ) -> &'a Self {
        if cached.as_ref().is_none_or(|state| state.format != format) {
            let layout = cached.as_ref().map_or_else(
                || {
                    two_texture_layout(
                        device,
                        "UV distortion material",
                        size_of::<DistortionUniform>() as u64,
                    )
                },
                |state| state.layout.clone(),
            );
            let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some("UV distortion and 2D transform"),
                bind_group_layouts: &[Some(transform_layout), Some(&layout)],
                immediate_size: 0,
            });
            let shader =
                device.create_shader_module(wgpu::include_wgsl!("shaders/uv-distortion.wgsl"));
            let pipeline = textured_pipeline(
                device,
                &pipeline_layout,
                &shader,
                format,
                None,
                None,
                "UV distortion",
            );
            *cached = Some(Self {
                layout,
                format,
                pipeline,
            });
        }
        cached.as_ref().expect("prepared UV distortion pipeline")
    }
}

fn two_texture_layout(
    device: &wgpu::Device,
    label: &str,
    uniform_size: u64,
) -> wgpu::BindGroupLayout {
    let texture = |binding| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture {
            sample_type: wgpu::TextureSampleType::Float { filterable: true },
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    };
    let sampler = |binding| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
        count: None,
    };
    let entries = [
        texture(0),
        sampler(1),
        texture(2),
        sampler(3),
        wgpu::BindGroupLayoutEntry {
            binding: 4,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: wgpu::BufferSize::new(uniform_size),
            },
            count: None,
        },
    ];
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &entries,
    })
}

pub(crate) fn textured_pipeline(
    device: &wgpu::Device,
    pipeline_layout: &wgpu::PipelineLayout,
    shader: &wgpu::ShaderModule,
    format: wgpu::TextureFormat,
    fragment_entry: Option<&str>,
    blend: Option<wgpu::BlendState>,
    label: &str,
) -> wgpu::RenderPipeline {
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(pipeline_layout),
        vertex: wgpu::VertexState {
            module: shader,
            entry_point: None,
            compilation_options: Default::default(),
            buffers: &[Some(wgpu::VertexBufferLayout {
                array_stride: TexturedMesh::STRIDE as u64,
                step_mode: wgpu::VertexStepMode::Vertex,
                attributes: &wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x2],
            })],
        },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module: shader,
            entry_point: fragment_entry,
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend,
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

pub(crate) fn texture_layout(device: &wgpu::Device, with_uv_scale: bool) -> wgpu::BindGroupLayout {
    let entries = [
        wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        },
        wgpu::BindGroupLayoutEntry {
            binding: 1,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            count: None,
        },
        wgpu::BindGroupLayoutEntry {
            binding: 2,
            visibility: wgpu::ShaderStages::VERTEX,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: wgpu::BufferSize::new(size_of::<[f32; 2]>() as u64),
            },
            count: None,
        },
    ];
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("Texture material"),
        entries: if with_uv_scale {
            &entries
        } else {
            &entries[..2]
        },
    })
}

pub(crate) fn upload_image(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    image: &TextureImage,
) -> wgpu::Texture {
    let [width, height] = image.size();
    let size = wgpu::Extent3d {
        width,
        height,
        depth_or_array_layers: 1,
    };
    let texture = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("Texture image"),
        size,
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8Unorm,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[wgpu::TextureFormat::Rgba8UnormSrgb],
    });
    queue.write_texture(
        texture.as_image_copy(),
        image.rgba(),
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(width * 4),
            rows_per_image: Some(height),
        },
        size,
    );
    texture
}

pub(crate) fn texture_sampler(device: &wgpu::Device, sampling: TextureSampling) -> wgpu::Sampler {
    let address = match sampling.address {
        TextureAddress::Clamp => wgpu::AddressMode::ClampToEdge,
        TextureAddress::Repeat => wgpu::AddressMode::Repeat,
    };
    let filter = match sampling.filter {
        TextureFilter::Nearest => wgpu::FilterMode::Nearest,
        TextureFilter::Linear => wgpu::FilterMode::Linear,
    };
    device.create_sampler(&wgpu::SamplerDescriptor {
        label: Some("Texture sampler"),
        address_mode_u: address,
        address_mode_v: address,
        mag_filter: filter,
        min_filter: filter,
        ..Default::default()
    })
}

pub(crate) struct TextureBuffers {
    vertices: wgpu::Buffer,
    indices: wgpu::Buffer,
    index_count: u32,
}

impl TextureBuffers {
    pub(crate) fn new(device: &wgpu::Device, mesh: &TexturedMesh) -> Self {
        let vertex_bytes: Vec<_> = mesh
            .vertices()
            .iter()
            .flat_map(|vertex| vertex.position.into_iter().chain(vertex.uv))
            .flat_map(f32::to_le_bytes)
            .collect();
        let index_bytes: Vec<_> = mesh
            .indices()
            .iter()
            .flat_map(|index| index.to_le_bytes())
            .collect();
        let vertices = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("Textured vertices"),
            contents: &vertex_bytes,
            usage: wgpu::BufferUsages::VERTEX,
        });
        let indices = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("Textured triangle indices"),
            contents: &index_bytes,
            usage: wgpu::BufferUsages::INDEX,
        });
        Self {
            vertices,
            indices,
            index_count: mesh.indices().len() as u32,
        }
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        pass.set_vertex_buffer(0, self.vertices.slice(..));
        pass.set_index_buffer(self.indices.slice(..), wgpu::IndexFormat::Uint32);
        pass.draw_indexed(0..self.index_count, 0, 0..1);
    }
}

// Matches PairParameters in shaders/two-samplers.wgsl (16 bytes):
// split_x @ 0 as u32, weight @ 4 as f32 bits, mode @ 8 as u32, reserved @ 12 as u32.
type PairUniform = [u32; 4];

fn pair_uniform(parameters: TexturePairParameters) -> PairUniform {
    match parameters {
        TexturePairParameters::Split { x } => [x, 0, 0, 0],
        TexturePairParameters::Blend { weight } => [0, weight.to_bits(), 1, 0],
    }
}

pub(crate) struct TexturePairGeometry {
    buffers: TextureBuffers,
    srgb: [wgpu::TextureView; 2],
    parameter_buffer: wgpu::Buffer,
    parameters: Option<PairUniform>,
    material: Option<([TextureSampling; 2], wgpu::BindGroup)>,
}

impl TexturePairGeometry {
    pub(crate) fn new(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mesh: TexturedMesh,
        images: [TextureImage; 2],
    ) -> Result<Self, ViewError> {
        let limit = device.limits().max_texture_dimension_2d;
        for image in &images {
            image.check_dimensions(limit)?;
        }
        let srgb = images.map(|image| {
            let texture = upload_image(device, queue, &image);
            texture.create_view(&wgpu::TextureViewDescriptor {
                format: Some(wgpu::TextureFormat::Rgba8UnormSrgb),
                ..Default::default()
            })
        });
        let parameter_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Texture pair parameters"),
            size: size_of::<PairUniform>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Ok(Self {
            buffers: TextureBuffers::new(device, &mesh),
            srgb,
            parameter_buffer,
            parameters: None,
            material: None,
        })
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipeline: &TexturePairPipeline,
        settings: &TexturePairSettings,
    ) {
        let uniform = pair_uniform(settings.parameters);
        if self.parameters != Some(uniform) {
            let bytes = uniform.map(u32::to_le_bytes);
            queue.write_buffer(&self.parameter_buffer, 0, bytes.as_flattened());
            self.parameters = Some(uniform);
        }
        let sampling = settings.sampling;
        if self
            .material
            .as_ref()
            .is_some_and(|(current, _)| *current == sampling)
        {
            return;
        }
        let samplers = sampling.map(|sampling| texture_sampler(device, sampling));
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Texture pair material"),
            layout: &pipeline.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(&self.srgb[0]),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&samplers[0]),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::TextureView(&self.srgb[1]),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: wgpu::BindingResource::Sampler(&samplers[1]),
                },
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: self.parameter_buffer.as_entire_binding(),
                },
            ],
        });
        self.material = Some((sampling, bind_group));
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>, pipeline: &TexturePairPipeline) {
        let (_, material) = self
            .material
            .as_ref()
            .expect("prepared texture pair material");
        pass.set_pipeline(&pipeline.pipeline);
        pass.set_bind_group(1, material, &[]);
        self.buffers.draw(pass);
        // Later draws in this pass can use pipelines that only bind group 0.
        pass.set_bind_group(1, None, &[]);
    }
}

// Matches DistortionParameters in shaders/uv-distortion.wgsl (24 bytes):
// strength @ 0 as vec2f, phase @ 8 as vec2f, noise_enabled @ 16 as u32, reserved @ 20.
type DistortionUniform = [u32; 6];

fn distortion_uniform(parameters: UvDistortionParameters) -> DistortionUniform {
    [
        parameters.strength[0].to_bits(),
        parameters.strength[1].to_bits(),
        parameters.phase[0].to_bits(),
        parameters.phase[1].to_bits(),
        u32::from(parameters.noise_enabled),
        0,
    ]
}

pub(crate) struct UvDistortionGeometry {
    buffers: TextureBuffers,
    color: wgpu::TextureView,
    noise: wgpu::TextureView,
    parameter_buffer: wgpu::Buffer,
    parameters: Option<DistortionUniform>,
    material: Option<wgpu::BindGroup>,
}

impl UvDistortionGeometry {
    pub(crate) fn new(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mesh: TexturedMesh,
        images: [TextureImage; 2],
    ) -> Result<Self, ViewError> {
        let limit = device.limits().max_texture_dimension_2d;
        for image in &images {
            image.check_dimensions(limit)?;
        }
        let [color_image, noise_image] = images;
        let color_texture = upload_image(device, queue, &color_image);
        let color = color_texture.create_view(&wgpu::TextureViewDescriptor {
            format: Some(wgpu::TextureFormat::Rgba8UnormSrgb),
            ..Default::default()
        });
        let noise_texture = upload_image(device, queue, &noise_image);
        let noise = noise_texture.create_view(&wgpu::TextureViewDescriptor {
            format: Some(wgpu::TextureFormat::Rgba8Unorm),
            ..Default::default()
        });
        let parameter_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("UV distortion parameters"),
            size: size_of::<DistortionUniform>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Ok(Self {
            buffers: TextureBuffers::new(device, &mesh),
            color,
            noise,
            parameter_buffer,
            parameters: None,
            material: None,
        })
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipeline: &UvDistortionPipeline,
        settings: &UvDistortionSettings,
    ) {
        let uniform = distortion_uniform(settings.parameters);
        if self.parameters != Some(uniform) {
            let bytes = uniform.map(u32::to_le_bytes);
            queue.write_buffer(&self.parameter_buffer, 0, bytes.as_flattened());
            self.parameters = Some(uniform);
        }
        if self.material.is_some() {
            return;
        }
        let sampling = TextureSampling {
            address: TextureAddress::Repeat,
            filter: TextureFilter::Linear,
        };
        let samplers = [
            texture_sampler(device, sampling),
            texture_sampler(device, sampling),
        ];
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("UV distortion material"),
            layout: &pipeline.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(&self.color),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&samplers[0]),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::TextureView(&self.noise),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: wgpu::BindingResource::Sampler(&samplers[1]),
                },
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: self.parameter_buffer.as_entire_binding(),
                },
            ],
        });
        self.material = Some(bind_group);
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>, pipeline: &UvDistortionPipeline) {
        let material = self
            .material
            .as_ref()
            .expect("prepared UV distortion material");
        pass.set_pipeline(&pipeline.pipeline);
        pass.set_bind_group(1, material, &[]);
        self.buffers.draw(pass);
        // Later draws in this pass can use pipelines that only bind group 0.
        pass.set_bind_group(1, None, &[]);
    }
}

pub(crate) struct TexturedGeometry {
    buffers: TextureBuffers,
    srgb: wgpu::TextureView,
    linear: wgpu::TextureView,
    uv_buffer: wgpu::Buffer,
    uv_scale: Option<[f32; 2]>,
    material: Option<(TextureSampling, TextureColorSpace, wgpu::BindGroup)>,
}

impl TexturedGeometry {
    pub(crate) fn new(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mesh: TexturedMesh,
        image: TextureImage,
    ) -> Result<Self, ViewError> {
        image.check_dimensions(device.limits().max_texture_dimension_2d)?;
        let texture = upload_image(device, queue, &image);
        let linear = texture.create_view(&Default::default());
        let srgb = texture.create_view(&wgpu::TextureViewDescriptor {
            format: Some(wgpu::TextureFormat::Rgba8UnormSrgb),
            ..Default::default()
        });
        let uv_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Texture UV scale"),
            size: size_of::<[f32; 2]>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Ok(Self {
            buffers: TextureBuffers::new(device, &mesh),
            srgb,
            linear,
            uv_buffer,
            uv_scale: None,
            material: None,
        })
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipeline: &TexturePipeline,
        settings: &TextureDrawSettings,
    ) {
        if self.uv_scale != Some(settings.uv_scale) {
            let bytes = settings.uv_scale.map(f32::to_le_bytes);
            queue.write_buffer(&self.uv_buffer, 0, bytes.as_flattened());
            self.uv_scale = Some(settings.uv_scale);
        }
        let TextureDrawSettings {
            sampling,
            color_space,
            ..
        } = *settings;
        if self
            .material
            .as_ref()
            .is_some_and(|(current, space, _)| (*current, *space) == (sampling, color_space))
        {
            return;
        }
        let sampler = texture_sampler(device, sampling);
        let view = match color_space {
            TextureColorSpace::Srgb => &self.srgb,
            TextureColorSpace::Linear => &self.linear,
        };
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Texture material"),
            layout: &pipeline.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(view),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(&sampler),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: self.uv_buffer.as_entire_binding(),
                },
            ],
        });
        self.material = Some((sampling, color_space, bind_group));
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>, pipeline: &TexturePipeline) {
        let (_, _, material) = self.material.as_ref().expect("prepared texture material");
        pass.set_pipeline(&pipeline.pipeline);
        pass.set_bind_group(1, material, &[]);
        self.buffers.draw(pass);
        // Later draws in this pass can use pipelines that only bind group 0.
        pass.set_bind_group(1, None, &[]);
    }
}
