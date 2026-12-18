use crate::{IndexedMesh, Triangle, TriangleVertex};

pub(crate) const VERTEX_STRIDE: usize = 5 * size_of::<f32>();

/// How the view draws the current triangle or indexed triangle list.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TriangleDisplay {
    /// Draw the triangles with interpolated vertex colors.
    #[default]
    Fill,
    /// Draw only opaque white triangle edges.
    Lines,
    /// Draw the filled triangles followed by their opaque white edges.
    Overlay,
}

enum Geometry {
    Triangle(Triangle),
    Indexed(IndexedMesh),
}

impl Geometry {
    fn vertices(&self) -> &[TriangleVertex] {
        match self {
            Self::Triangle(triangle) => triangle.vertices(),
            Self::Indexed(mesh) => mesh.vertices(),
        }
    }

    fn into_indices(self) -> Option<Box<[u32]>> {
        match self {
            Self::Triangle(_) => None,
            Self::Indexed(mesh) => Some(mesh.into_indices()),
        }
    }
}

#[derive(Default)]
pub(crate) struct VertexColorDraw {
    pending: Option<Geometry>,
    pub(crate) display: TriangleDisplay,
    vertex_buffer: Option<wgpu::Buffer>,
    index_buffer: Option<wgpu::Buffer>,
    triangle_indices: Option<Box<[u32]>>,
    edge_buffers: Option<Vec<wgpu::Buffer>>,
    fill_pipeline: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    line_pipeline: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
}

impl VertexColorDraw {
    pub(crate) fn set_triangle(&mut self, triangle: Triangle) {
        self.pending = Some(Geometry::Triangle(triangle));
    }

    pub(crate) fn set_indexed_mesh(&mut self, mesh: IndexedMesh) {
        self.pending = Some(Geometry::Indexed(mesh));
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        format: wgpu::TextureFormat,
    ) {
        if let Some(geometry) = self.pending.take() {
            let vertices = geometry.vertices();
            let mut bytes = Vec::with_capacity(vertices.len() * VERTEX_STRIDE);
            for vertex in vertices {
                for component in vertex.position.into_iter().chain(vertex.color) {
                    bytes.extend_from_slice(&component.to_le_bytes());
                }
            }
            upload(
                device,
                queue,
                &mut self.vertex_buffer,
                &bytes,
                wgpu::BufferUsages::VERTEX,
                "Vertex colors and positions",
            );

            self.triangle_indices = geometry.into_indices();
            if let Some(indices) = &self.triangle_indices {
                let bytes: Vec<_> = indices
                    .iter()
                    .flat_map(|index| index.to_le_bytes())
                    .collect();
                upload(
                    device,
                    queue,
                    &mut self.index_buffer,
                    &bytes,
                    wgpu::BufferUsages::INDEX,
                    "Triangle indices",
                );
            }
            self.edge_buffers = None;
        }
        if self.vertex_buffer.is_none() {
            return;
        }
        if self.display != TriangleDisplay::Lines {
            prepare_pipeline(
                &mut self.fill_pipeline,
                device,
                format,
                wgpu::PrimitiveTopology::TriangleList,
            );
        }
        if self.display != TriangleDisplay::Fill {
            self.edge_buffers.get_or_insert_with(|| {
                let indices = self.triangle_indices.as_deref().unwrap_or(&[0, 1, 2]);
                // A triangle expands from three indices to six. Split at complete
                // triangles so even a mesh at the input buffer limit still fits.
                let triangles_per_buffer =
                    device.limits().max_buffer_size as usize / (6 * size_of::<u32>());
                indices
                    .chunks(triangles_per_buffer * 3)
                    .map(|triangles| {
                        let bytes: Vec<_> = triangles
                            .as_chunks::<3>()
                            .0
                            .iter()
                            .flat_map(|&[a, b, c]| [a, b, b, c, c, a])
                            .flat_map(u32::to_le_bytes)
                            .collect();
                        let mut buffer = None;
                        upload(
                            device,
                            queue,
                            &mut buffer,
                            &bytes,
                            wgpu::BufferUsages::INDEX,
                            "Triangle edge indices",
                        );
                        buffer.expect("uploaded edge indices")
                    })
                    .collect()
            });
            prepare_pipeline(
                &mut self.line_pipeline,
                device,
                format,
                wgpu::PrimitiveTopology::LineList,
            );
        }
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        let Some(buffer) = &self.vertex_buffer else {
            return;
        };
        pass.set_vertex_buffer(0, buffer.slice(..));
        if self.display != TriangleDisplay::Lines {
            let (_, pipeline) = self.fill_pipeline.as_ref().expect("prepared fill pipeline");
            pass.set_pipeline(pipeline);
            if let Some(triangles) = &self.triangle_indices {
                let indices = self.index_buffer.as_ref().expect("uploaded indices");
                pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                pass.draw_indexed(0..triangles.len() as u32, 0, 0..1);
            } else {
                pass.draw(0..3, 0..1);
            }
        }
        if self.display != TriangleDisplay::Fill {
            let (_, pipeline) = self.line_pipeline.as_ref().expect("prepared line pipeline");
            pass.set_pipeline(pipeline);
            for indices in self.edge_buffers.as_ref().expect("prepared edge indices") {
                pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                pass.draw_indexed(
                    0..(indices.size() / size_of::<u32>() as u64) as u32,
                    0,
                    0..1,
                );
            }
        }
    }
}

fn upload(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    buffer: &mut Option<wgpu::Buffer>,
    bytes: &[u8],
    usage: wgpu::BufferUsages,
    label: &str,
) {
    let size = bytes.len() as u64;
    if buffer.as_ref().is_none_or(|buffer| buffer.size() < size) {
        *buffer = Some(device.create_buffer(&wgpu::BufferDescriptor {
            label: Some(label),
            size,
            usage: usage | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        }));
    }
    queue.write_buffer(buffer.as_ref().expect("allocated buffer"), 0, bytes);
}

fn prepare_pipeline(
    pipeline: &mut Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    device: &wgpu::Device,
    format: wgpu::TextureFormat,
    topology: wgpu::PrimitiveTopology,
) {
    if pipeline
        .as_ref()
        .is_none_or(|(current, _)| *current != format)
    {
        *pipeline = Some((format, vertex_color_pipeline(device, format, topology)));
    }
}

fn vertex_color_pipeline(
    device: &wgpu::Device,
    format: wgpu::TextureFormat,
    topology: wgpu::PrimitiveTopology,
) -> wgpu::RenderPipeline {
    let lines = topology == wgpu::PrimitiveTopology::LineList;
    let shader = device.create_shader_module(wgpu::include_wgsl!("shaders/vertex-color.wgsl"));
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(if lines {
            "Triangle edge line list"
        } else {
            "Vertex color triangle list"
        }),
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
        primitive: wgpu::PrimitiveState {
            topology,
            ..Default::default()
        },
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module: &shader,
            entry_point: Some(if lines {
                "fragment_edge"
            } else {
                "fragment_main"
            }),
            compilation_options: Default::default(),
            targets: &[Some(format.into())],
        }),
        multiview_mask: None,
        cache: None,
    })
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod tests {
    use super::*;

    fn test_device() -> (wgpu::Device, wgpu::Queue) {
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
        (device, queue)
    }

    fn render_pixels(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        draw: &mut VertexColorDraw,
    ) -> Vec<u8> {
        let size = wgpu::Extent3d {
            width: 64,
            height: 64,
            depth_or_array_layers: 1,
        };
        let format = wgpu::TextureFormat::Rgba8Unorm;
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("Geometry test target"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Geometry test readback"),
            size: 64 * 256,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        draw.prepare(device, queue, format);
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
            draw.draw(&mut pass);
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
        pixels.to_vec()
    }

    fn pixel(pixels: &[u8], x: usize, y: usize) -> [u8; 4] {
        let start = y * 256 + x * 4;
        pixels[start..start + 4].try_into().unwrap()
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_interpolated_triangle() {
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        draw.set_triangle(
            Triangle::primitive([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]).unwrap(),
        );
        let pixels = render_pixels(&device, &queue, &mut draw);
        assert_eq!(pixel(&pixels, 0, 0), [0, 0, 0, 255]);
        for (channel, (x, y)) in [(32, 15), (13, 49), (50, 49)].into_iter().enumerate() {
            let rgba = pixel(&pixels, x, y);
            assert!(rgba[channel] > 190, "{rgba:?} at ({x}, {y})");
            assert_eq!(rgba[3], 255);
        }
        let center = pixel(&pixels, 32, 37);
        assert!(
            center[..3].iter().all(|&value| (65..110).contains(&value)),
            "{center:?}"
        );
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_both_quad_diagonals_and_preserves_the_frame_on_invalid_input() {
        use crate::QuadDiagonal::*;
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        let colors = [
            [1.0, 0.0, 0.0],
            [0.0, 1.0, 0.0],
            [0.0, 0.0, 1.0],
            [1.0, 1.0, 1.0],
        ];
        let first = IndexedMesh::quad(colors, TopLeftToBottomRight).unwrap();
        let alternate = IndexedMesh::quad(colors, BottomLeftToTopRight).unwrap();
        draw.set_indexed_mesh(first.clone());
        let frame = render_pixels(&device, &queue, &mut draw);
        let center = pixel(&frame, 32, 32);
        assert!(
            center[0] > 110 && center[1] < 10 && center[2] > 110,
            "{center:?}"
        );

        let invalid = IndexedMesh::from_parts(first.vertices(), [0, 1, 2, 0, 2, 4])
            .map(|mesh| draw.set_indexed_mesh(mesh));
        assert!(matches!(
            invalid,
            Err(crate::ViewError::IndexOutOfBounds {
                offset: 5,
                index: 4,
                vertex_count: 4
            })
        ));
        assert_eq!(render_pixels(&device, &queue, &mut draw), frame);

        draw.set_indexed_mesh(alternate);
        let swapped = render_pixels(&device, &queue, &mut draw);
        let center = pixel(&swapped, 32, 32);
        assert!(
            center[0] > 110 && center[1] > 240 && center[2] > 110,
            "{center:?}"
        );
        for pixels in [&frame, &swapped] {
            assert_eq!(pixel(pixels, 0, 0), [0, 0, 0, 255]);
            for (x, y) in [(10, 10), (10, 53), (53, 53), (53, 10)] {
                assert!(pixel(pixels, x, y)[..3].iter().any(|&value| value > 190));
            }
        }

        draw.set_triangle(Triangle::primitive(colors[..3].try_into().unwrap()).unwrap());
        let triangle = render_pixels(&device, &queue, &mut draw);
        assert_eq!(pixel(&triangle, 10, 10), [0, 0, 0, 255]);
        assert_ne!(pixel(&triangle, 32, 32), [0, 0, 0, 255]);
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_triangle_edges_in_lines_and_overlay() {
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        let colors = [[0.25, 0.5, 0.75]; 4];
        let first = IndexedMesh::quad(colors, crate::QuadDiagonal::TopLeftToBottomRight).unwrap();
        draw.set_indexed_mesh(first.clone());
        let filled = render_pixels(&device, &queue, &mut draw);
        let interior = (20, 32);
        let first_diagonal = (20, 20);
        let second_diagonal = (20, 43);
        let border = (8, 32);
        let has_edge = |pixels: &[u8], (x, y): (usize, usize)| {
            (x - 1..=x + 1).any(|x| (y - 1..=y + 1).any(|y| pixel(pixels, x, y) == [255; 4]))
        };
        assert!(!has_edge(&filled, first_diagonal));

        draw.display = TriangleDisplay::Lines;
        let lines = render_pixels(&device, &queue, &mut draw);
        assert!(has_edge(&lines, first_diagonal));
        assert!(has_edge(&lines, border));
        assert!(!has_edge(&lines, second_diagonal));
        assert_eq!(pixel(&lines, interior.0, interior.1), [0, 0, 0, 255]);

        draw.display = TriangleDisplay::Overlay;
        let overlay = render_pixels(&device, &queue, &mut draw);
        assert!(has_edge(&overlay, first_diagonal));
        assert_eq!(
            pixel(&overlay, interior.0, interior.1),
            pixel(&filled, interior.0, interior.1)
        );
        assert!(
            IndexedMesh::from_parts(first.vertices(), [0, 1, 4])
                .map(|mesh| draw.set_indexed_mesh(mesh))
                .is_err()
        );
        assert_eq!(render_pixels(&device, &queue, &mut draw), overlay);

        draw.set_indexed_mesh(
            IndexedMesh::quad(colors, crate::QuadDiagonal::BottomLeftToTopRight).unwrap(),
        );
        let swapped = render_pixels(&device, &queue, &mut draw);
        assert!(has_edge(&swapped, second_diagonal));
        assert!(has_edge(&swapped, border));
        assert!(!has_edge(&swapped, first_diagonal));

        draw.display = TriangleDisplay::Fill;
        assert_eq!(render_pixels(&device, &queue, &mut draw), filled);

        draw.set_triangle(Triangle::primitive([colors[0]; 3]).unwrap());
        draw.display = TriangleDisplay::Lines;
        let triangle = render_pixels(&device, &queue, &mut draw);
        assert!(!has_edge(&triangle, border));
        assert!(triangle.as_chunks::<4>().0.contains(&[255; 4]));
    }
}
