use std::collections::BTreeMap;

use crate::{
    SpriteAlpha, SpriteDraw2d, SpriteImageId, TextureAddress, TextureFilter, TextureImage,
    TextureSampling, TexturedMesh, TexturedVertex,
    sprites::{SpriteDrawList, SpriteGroup},
    texture_draw::{
        TextureBuffers, texture_layout, texture_sampler, textured_pipeline, upload_image,
    },
    vertex_color::{DrawTransform, VertexColorPipelines},
};

fn unit_quad() -> TexturedMesh {
    let vertices = [
        ([-0.5, 0.5], [0.0, 0.0]),
        ([-0.5, -0.5], [0.0, 1.0]),
        ([0.5, -0.5], [1.0, 1.0]),
        ([0.5, 0.5], [1.0, 0.0]),
    ]
    .map(|(position, uv)| TexturedVertex { position, uv });
    TexturedMesh::from_parts(vertices, [0, 1, 2, 0, 2, 3]).expect("unit sprite quad")
}

pub(crate) enum SpriteImage {
    Pending(TextureImage),
    Uploaded {
        size: [u32; 2],
        view: wgpu::TextureView,
        nearest: Option<wgpu::BindGroup>,
        linear: Option<wgpu::BindGroup>,
    },
}

impl SpriteImage {
    pub(crate) fn size(&self) -> [u32; 2] {
        match self {
            Self::Pending(image) => image.size(),
            Self::Uploaded { size, .. } => *size,
        }
    }

    fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        layout: &wgpu::BindGroupLayout,
        filter: TextureFilter,
        sampler: &wgpu::Sampler,
    ) {
        if let Self::Pending(image) = self {
            let size = image.size();
            image.premultiply_for_sprite();
            let texture = upload_image(device, queue, image);
            let view = texture.create_view(&wgpu::TextureViewDescriptor {
                format: Some(wgpu::TextureFormat::Rgba8UnormSrgb),
                ..Default::default()
            });
            *self = Self::Uploaded {
                size,
                view,
                nearest: None,
                linear: None,
            };
        }
        let Self::Uploaded {
            view,
            nearest,
            linear,
            ..
        } = self
        else {
            unreachable!()
        };
        let group = match filter {
            TextureFilter::Nearest => nearest,
            TextureFilter::Linear => linear,
        };
        group.get_or_insert_with(|| {
            device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("Sprite image and sampler"),
                layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: wgpu::BindingResource::TextureView(view),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: wgpu::BindingResource::Sampler(sampler),
                    },
                ],
            })
        });
    }

    fn binding(&self, filter: TextureFilter) -> &wgpu::BindGroup {
        let Self::Uploaded {
            nearest, linear, ..
        } = self
        else {
            unreachable!()
        };
        match filter {
            TextureFilter::Nearest => nearest,
            TextureFilter::Linear => linear,
        }
        .as_ref()
        .expect("prepared sprite material")
    }
}

// WGSL packs tint.xyz, flip_x, the normalized region origin and size, and the
// texel-center clamp bounds into three 16-byte rows.
type Parameters = [f32; 12];

struct SpriteSlot {
    transform: DrawTransform,
    buffer: wgpu::Buffer,
    binding: wgpu::BindGroup,
    previous: Option<Parameters>,
}

impl SpriteSlot {
    fn new(device: &wgpu::Device, layout: &wgpu::BindGroupLayout) -> Self {
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Sprite parameters"),
            size: size_of::<Parameters>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let binding = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Sprite parameters"),
            layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: buffer.as_entire_binding(),
            }],
        });
        Self {
            transform: DrawTransform::default(),
            buffer,
            binding,
            previous: None,
        }
    }

    fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipelines: &VertexColorPipelines,
        draw: &SpriteDraw2d,
        [width, height]: [u32; 2],
    ) {
        let sprite = &draw.sprite;
        self.transform
            .set(sprite.transform)
            .expect("validated sprite transform");
        self.transform.prepare(device, queue, pipelines);
        let [x, y, w, h] = draw.region.map_or([0, 0, width, height], |region| {
            [
                region.origin[0],
                region.origin[1],
                region.size[0],
                region.size[1],
            ]
        });
        let [width, height] = [width as f32, height as f32];
        let [x, y, w, h] = [x as f32, y as f32, w as f32, h as f32];
        let [r, g, b] = sprite.tint;
        let parameters = [
            r,
            g,
            b,
            f32::from(sprite.flip_x),
            x / width,
            y / height,
            w / width,
            h / height,
            (x + 0.5) / width,
            (y + 0.5) / height,
            (x + w - 0.5) / width,
            (y + h - 0.5) / height,
        ];
        if self.previous != Some(parameters) {
            let bytes = parameters.map(f32::to_le_bytes);
            queue.write_buffer(&self.buffer, 0, bytes.as_flattened());
            self.previous = Some(parameters);
        }
    }
}

// Matches GroupParameters in shaders/sprite.wgsl: a 16-byte vec4f whose x is grayscale.
type GroupParameters = [f32; 4];
const GROUP_PARAMETERS_SIZE: u64 = size_of::<GroupParameters>() as u64;

struct SpriteGroupUniforms {
    buffer: wgpu::Buffer,
    binding: wgpu::BindGroup,
    stride: u32,
    capacity: usize,
    previous: Vec<Option<f32>>,
}

impl SpriteGroupUniforms {
    fn new(
        device: &wgpu::Device,
        layout: &wgpu::BindGroupLayout,
        stride: u32,
        capacity: usize,
    ) -> Self {
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Sprite group parameters"),
            size: u64::from(stride) * capacity as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let binding = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("Sprite group parameters"),
            layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                    buffer: &buffer,
                    offset: 0,
                    size: std::num::NonZeroU64::new(GROUP_PARAMETERS_SIZE),
                }),
            }],
        });
        Self {
            buffer,
            binding,
            stride,
            capacity,
            previous: Vec::new(),
        }
    }

    fn prepare(&mut self, queue: &wgpu::Queue, groups: &[SpriteGroup]) {
        self.previous.resize(groups.len(), None);
        for (index, group) in groups.iter().enumerate() {
            if self.previous[index] == Some(group.grayscale) {
                continue;
            }
            let offset = u64::from(self.stride) * index as u64;
            let bytes = [group.grayscale, 0.0, 0.0, 0.0].map(f32::to_le_bytes);
            queue.write_buffer(&self.buffer, offset, bytes.as_flattened());
            self.previous[index] = Some(group.grayscale);
        }
    }
}

pub(crate) struct SpriteRenderer {
    quad: TextureBuffers,
    shader: wgpu::ShaderModule,
    layout: wgpu::PipelineLayout,
    images: wgpu::BindGroupLayout,
    parameters: wgpu::BindGroupLayout,
    group_parameters: wgpu::BindGroupLayout,
    group_uniforms: Option<SpriteGroupUniforms>,
    nearest: Option<wgpu::Sampler>,
    linear: Option<wgpu::Sampler>,
    blend: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    cutout: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    slots: Vec<SpriteSlot>,
}

impl SpriteRenderer {
    pub(crate) fn new(device: &wgpu::Device, transforms: &wgpu::BindGroupLayout) -> Self {
        let images = texture_layout(device, false);
        let parameters = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("Sprite parameters"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: wgpu::BufferSize::new(size_of::<Parameters>() as u64),
                },
                count: None,
            }],
        });
        let group_parameters = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("Sprite group parameters"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: true,
                    min_binding_size: wgpu::BufferSize::new(GROUP_PARAMETERS_SIZE),
                },
                count: None,
            }],
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("Sprite"),
            bind_group_layouts: &[
                Some(transforms),
                Some(&images),
                Some(&parameters),
                Some(&group_parameters),
            ],
            immediate_size: 0,
        });
        Self {
            quad: TextureBuffers::new(device, &unit_quad()),
            shader: device.create_shader_module(wgpu::include_wgsl!("shaders/sprite.wgsl")),
            layout,
            images,
            parameters,
            group_parameters,
            group_uniforms: None,
            nearest: None,
            linear: None,
            blend: None,
            cutout: None,
            slots: Vec::new(),
        }
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipelines: &VertexColorPipelines,
        format: wgpu::TextureFormat,
        images: &mut BTreeMap<SpriteImageId, SpriteImage>,
        list: SpriteDrawList<'_>,
    ) {
        let SpriteDrawList { draws, groups } = list;
        if groups.is_empty() {
            return;
        }
        let capacity = self
            .group_uniforms
            .as_ref()
            .map_or(0, |uniforms| uniforms.capacity);
        if capacity < groups.len() {
            let stride = device
                .limits()
                .min_uniform_buffer_offset_alignment
                .max(GROUP_PARAMETERS_SIZE as u32);
            self.group_uniforms = Some(SpriteGroupUniforms::new(
                device,
                &self.group_parameters,
                stride,
                groups.len().max(capacity),
            ));
        }
        self.group_uniforms
            .as_mut()
            .expect("prepared sprite group uniforms")
            .prepare(queue, groups);
        self.slots
            .resize_with(draws.len(), || SpriteSlot::new(device, &self.parameters));
        for (slot, draw) in self.slots.iter_mut().zip(draws) {
            let sprite = &draw.sprite;
            let (pipeline, entry, blend) = match sprite.alpha {
                SpriteAlpha::Blend => (
                    &mut self.blend,
                    "blend",
                    Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                ),
                SpriteAlpha::Cutout => (&mut self.cutout, "cutout", None),
            };
            if pipeline
                .as_ref()
                .is_none_or(|(current, _)| *current != format)
            {
                *pipeline = Some((
                    format,
                    textured_pipeline(
                        device,
                        &self.layout,
                        &self.shader,
                        format,
                        Some(entry),
                        blend,
                        entry,
                    ),
                ));
            }
            let sampler = match sprite.filter {
                TextureFilter::Nearest => &mut self.nearest,
                TextureFilter::Linear => &mut self.linear,
            }
            .get_or_insert_with(|| {
                texture_sampler(
                    device,
                    TextureSampling {
                        address: TextureAddress::Clamp,
                        filter: sprite.filter,
                    },
                )
            });
            let image = images
                .get_mut(&sprite.image)
                .expect("registered sprite image");
            image.prepare(device, queue, &self.images, sprite.filter, sampler);
            let size = image.size();
            slot.prepare(device, queue, pipelines, draw, size);
        }
    }

    pub(crate) fn draw(
        &self,
        pass: &mut wgpu::RenderPass<'_>,
        images: &BTreeMap<SpriteImageId, SpriteImage>,
        list: SpriteDrawList<'_>,
    ) {
        let SpriteDrawList { draws, groups } = list;
        let uniforms = self
            .group_uniforms
            .as_ref()
            .expect("prepared sprite group uniforms");
        // Groups and draws keep their input order, even across pipeline changes.
        for (group_index, group) in groups.iter().enumerate() {
            let offset = u32::try_from(u64::from(uniforms.stride) * group_index as u64)
                .expect("sprite group uniform offset");
            pass.set_bind_group(3, &uniforms.binding, &[offset]);
            for index in group.start..group.start + group.len {
                let draw = &draws[index];
                let slot = &self.slots[index];
                let sprite = &draw.sprite;
                let pipeline = match sprite.alpha {
                    SpriteAlpha::Blend => &self.blend,
                    SpriteAlpha::Cutout => &self.cutout,
                };
                pass.set_pipeline(&pipeline.as_ref().expect("prepared sprite pipeline").1);
                slot.transform.bind(pass);
                pass.set_bind_group(1, images[&sprite.image].binding(sprite.filter), &[]);
                pass.set_bind_group(2, &slot.binding, &[]);
                self.quad.draw(pass);
            }
        }
        pass.set_bind_group(3, None, &[]);
        pass.set_bind_group(2, None, &[]);
        pass.set_bind_group(1, None, &[]);
    }
}
