use crate::ViewError;

const VERTEX_STRIDE: usize = 5 * size_of::<f32>();

/// A 2D clip-space position and a linear RGB color.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TriangleVertex {
    pub position: [f32; 2],
    pub color: [f32; 3],
}

/// Three vertices in draw order, with no index buffer.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Triangle([TriangleVertex; 3]);

impl Triangle {
    /// Build the built-in triangle with colors in top, bottom-left, bottom-right order.
    pub fn primitive(colors: [[f32; 3]; 3]) -> Result<Self, ViewError> {
        let positions = [[0.0, 0.75], [-0.75, -0.65], [0.75, -0.65]];
        Self::from_vertices(std::array::from_fn(|i| TriangleVertex {
            position: positions[i],
            color: colors[i],
        }))
    }

    /// Positions must be finite. Color components must be finite and in [0, 1].
    pub fn from_vertices(vertices: [TriangleVertex; 3]) -> Result<Self, ViewError> {
        for (index, vertex) in vertices.iter().enumerate() {
            if !vertex.position.iter().all(|value| value.is_finite()) {
                return Err(ViewError::InvalidTriangleVertex {
                    index,
                    attribute: "position",
                });
            }
            if !vertex.color.iter().all(|value| (0.0..=1.0).contains(value)) {
                return Err(ViewError::InvalidTriangleVertex {
                    index,
                    attribute: "color",
                });
            }
        }
        Ok(Self(vertices))
    }

    /// Inspect the vertices submitted to the GPU.
    pub fn vertices(&self) -> &[TriangleVertex; 3] {
        &self.0
    }

    fn vertex_bytes(self) -> [u8; 3 * VERTEX_STRIDE] {
        let mut bytes = [0; 3 * VERTEX_STRIDE];
        let components = self
            .0
            .into_iter()
            .flat_map(|vertex| vertex.position.into_iter().chain(vertex.color));
        let (words, _) = bytes.as_chunks_mut::<4>();
        for (destination, component) in words.iter_mut().zip(components) {
            *destination = component.to_le_bytes();
        }
        bytes
    }
}

#[derive(Default)]
pub(crate) struct TriangleDraw {
    pending: Option<Triangle>,
    vertex_buffer: Option<wgpu::Buffer>,
    pipeline: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
}

impl TriangleDraw {
    pub(crate) fn set(&mut self, triangle: Triangle) {
        self.pending = Some(triangle);
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        format: wgpu::TextureFormat,
    ) {
        if let Some(triangle) = self.pending.take() {
            let bytes = triangle.vertex_bytes();
            let buffer = self.vertex_buffer.get_or_insert_with(|| {
                device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("Triangle vertices"),
                    size: bytes.len() as u64,
                    usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            });
            queue.write_buffer(buffer, 0, &bytes);
        }
        if self.vertex_buffer.is_some()
            && self
                .pipeline
                .as_ref()
                .is_none_or(|(current, _)| *current != format)
        {
            self.pipeline = Some((format, triangle_pipeline(device, format)));
        }
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        if let (Some(buffer), Some((_, pipeline))) = (&self.vertex_buffer, &self.pipeline) {
            pass.set_pipeline(pipeline);
            pass.set_vertex_buffer(0, buffer.slice(..));
            pass.draw(0..3, 0..1);
        }
    }
}

fn triangle_pipeline(device: &wgpu::Device, format: wgpu::TextureFormat) -> wgpu::RenderPipeline {
    let shader = device.create_shader_module(wgpu::include_wgsl!("shaders/vertex-color.wgsl"));
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("Vertex color triangle"),
        layout: None,
        vertex: wgpu::VertexState {
            module: &shader,
            entry_point: None,
            compilation_options: Default::default(),
            buffers: &[Some(wgpu::VertexBufferLayout {
                array_stride: VERTEX_STRIDE as u64,
                step_mode: wgpu::VertexStepMode::Vertex,
                attributes: &wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x3],
            })],
        },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module: &shader,
            entry_point: None,
            compilation_options: Default::default(),
            targets: &[Some(format.into())],
        }),
        multiview_mask: None,
        cache: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_positions_and_colors_before_replacement() {
        let colors = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
        let mut draw = TriangleDraw::default();
        let original = Triangle::primitive(colors).unwrap();
        draw.set(original);

        let mut bad_position = *original.vertices();
        bad_position[1].position[0] = f32::INFINITY;
        for (replacement, index, attribute) in [
            (Triangle::from_vertices(bad_position), 1, "position"),
            (
                Triangle::primitive([[1.01, 0.0, 0.0], colors[1], colors[2]]),
                0,
                "color",
            ),
            (
                Triangle::primitive([colors[0], colors[1], [f32::NAN, 0.0, 0.0]]),
                2,
                "color",
            ),
        ] {
            let result = replacement.map(|triangle| draw.set(triangle));
            assert!(matches!(result, Err(ViewError::InvalidTriangleVertex {
                index: actual_index,
                attribute: actual_attribute,
            }) if (actual_index, actual_attribute) == (index, attribute)));
            assert_eq!(draw.pending, Some(original));
        }
    }

    #[cfg(not(target_arch = "wasm32"))]
    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_interpolated_triangle() {
        let mut descriptor = wgpu::InstanceDescriptor::new_without_display_handle();
        if cfg!(target_os = "windows") {
            descriptor.backends = wgpu::Backends::DX12;
        }
        descriptor.backends = descriptor.backends.with_env();
        let instance = wgpu::Instance::new(descriptor);
        let adapter = pollster::block_on(instance.request_adapter(&Default::default()))
            .expect("a native graphics adapter is required");
        let (device, queue) =
            pollster::block_on(adapter.request_device(&Default::default())).unwrap();
        let size = wgpu::Extent3d {
            width: 64,
            height: 64,
            depth_or_array_layers: 1,
        };
        let format = wgpu::TextureFormat::Rgba8Unorm;
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("Triangle test target"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Triangle test readback"),
            size: 64 * 256,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut triangle = TriangleDraw::default();
        triangle
            .set(Triangle::primitive([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]).unwrap());
        triangle.prepare(&device, &queue, format);
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &target.create_view(&Default::default()),
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            triangle.draw(&mut pass);
        }
        encoder.copy_texture_to_buffer(
            target.as_image_copy(),
            wgpu::TexelCopyBufferInfo {
                buffer: &readback,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(256),
                    rows_per_image: None,
                },
            },
            size,
        );
        queue.submit([encoder.finish()]);
        let (send, receive) = std::sync::mpsc::channel();
        let slice = readback.slice(..);
        slice.map_async(wgpu::MapMode::Read, move |result| {
            send.send(result).unwrap()
        });
        device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
        receive.recv().unwrap().unwrap();
        let pixels = slice.get_mapped_range().unwrap();
        let pixel = |x: usize, y: usize| {
            let start = y * 256 + x * 4;
            <[u8; 4]>::try_from(&pixels[start..start + 4]).unwrap()
        };
        assert_eq!(pixel(0, 0), [0, 0, 0, 255]);
        for (channel, (x, y)) in [(32, 15), (13, 49), (50, 49)].into_iter().enumerate() {
            let rgba = pixel(x, y);
            assert!(rgba[channel] > 190, "{rgba:?} at ({x}, {y})");
            assert_eq!(rgba[3], 255);
        }
        let center = pixel(32, 37);
        assert!(
            center[..3].iter().all(|&value| (65..110).contains(&value)),
            "{center:?}"
        );
    }
}
