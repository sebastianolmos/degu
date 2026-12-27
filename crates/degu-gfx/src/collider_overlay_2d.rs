use crate::{IndexedMesh, QuadDiagonal, Transform2d, ViewError, vertex_color::DrawTransform};

const MAX_OVERLAYS: usize = 256;
const CIRCLE_SIDES: u32 = 64;
const VERTEX_STRIDE: usize = 6 * size_of::<f32>();
const BOUNDS_VERTEX_COUNT: usize = 4;
const CIRCLE_VERTEX_COUNT: usize = 1 + CIRCLE_SIDES as usize;
const BOUNDS_INDEX_COUNT: u32 = 8;
const CIRCLE_INDEX_COUNT: u32 = CIRCLE_SIDES * 3;

/// One application-supplied 2D collider aid drawn in world units.
///
/// Bounds draw the four edges of an axis-aligned rectangle from a center and
/// full size. Circles draw a filled 64-sided disk from a center and radius.
/// Both use linear RGBA components in `[0, 1]` with straight alpha; the view
/// premultiplies them while compositing in list order.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ColliderOverlay2d {
    Bounds {
        /// Rectangle center in world units.
        center: [f32; 2],
        /// Positive full width and height in world units.
        size: [f32; 2],
        /// Linear RGBA components in `[0, 1]` with straight alpha.
        color: [f32; 4],
    },
    Circle {
        /// Disk center in world units.
        center: [f32; 2],
        /// Positive finite radius in world units.
        radius: f32,
        /// Linear RGBA components in `[0, 1]` with straight alpha.
        color: [f32; 4],
    },
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct OverlayVertex {
    position: [f32; 2],
    color: [f32; 4],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum OverlayTopology {
    Lines,
    Triangles,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct OverlayDraw {
    topology: OverlayTopology,
    vertex_start: u32,
    first_index: u32,
    index_count: u32,
}

#[derive(Debug, PartialEq)]
struct OverlayGeometry {
    vertices: Vec<OverlayVertex>,
    draws: Vec<OverlayDraw>,
}

impl OverlayGeometry {
    pub(crate) fn build(overlays: &[ColliderOverlay2d]) -> Self {
        let unit_rectangle =
            IndexedMesh::rectangle(1.0, 1.0, [[1.0; 3]; 4], QuadDiagonal::TopLeftToBottomRight)
                .expect("unit rectangle");
        let unit_circle =
            IndexedMesh::circle(1.0, 0.0, CIRCLE_SIDES, [1.0; 3]).expect("unit collider circle");
        let rectangle_positions = unit_rectangle.vertices();
        let circle_positions = unit_circle.vertices();
        let mut vertices = Vec::new();
        let mut draws = Vec::with_capacity(overlays.len());
        for overlay in overlays {
            let vertex_start =
                u32::try_from(vertices.len()).expect("overlay vertex count fits u32");
            match *overlay {
                ColliderOverlay2d::Bounds {
                    center,
                    size,
                    color,
                } => {
                    for vertex in rectangle_positions {
                        vertices.push(OverlayVertex {
                            position: [
                                center[0] + vertex.position[0] * size[0],
                                center[1] + vertex.position[1] * size[1],
                            ],
                            color,
                        });
                    }
                    debug_assert_eq!(vertices.len() - vertex_start as usize, BOUNDS_VERTEX_COUNT);
                    draws.push(OverlayDraw {
                        topology: OverlayTopology::Lines,
                        vertex_start,
                        first_index: 0,
                        index_count: BOUNDS_INDEX_COUNT,
                    });
                }
                ColliderOverlay2d::Circle {
                    center,
                    radius,
                    color,
                } => {
                    for vertex in circle_positions {
                        vertices.push(OverlayVertex {
                            position: [
                                center[0] + vertex.position[0] * radius,
                                center[1] + vertex.position[1] * radius,
                            ],
                            color,
                        });
                    }
                    debug_assert_eq!(vertices.len() - vertex_start as usize, CIRCLE_VERTEX_COUNT);
                    draws.push(OverlayDraw {
                        topology: OverlayTopology::Triangles,
                        vertex_start,
                        first_index: BOUNDS_INDEX_COUNT,
                        index_count: CIRCLE_INDEX_COUNT,
                    });
                }
            }
        }
        Self { vertices, draws }
    }
}

fn unit_indices() -> Vec<u32> {
    let unit_circle =
        IndexedMesh::circle(1.0, 0.0, CIRCLE_SIDES, [1.0; 3]).expect("unit collider circle");
    let bounds = [0, 1, 1, 2, 2, 3, 3, 0];
    bounds
        .into_iter()
        .chain(unit_circle.indices().iter().copied())
        .collect()
}

fn valid_color(color: [f32; 4]) -> bool {
    color
        .into_iter()
        .all(|channel| channel.is_finite() && (0.0..=1.0).contains(&channel))
}

fn valid_extents(transform: Transform2d, center: [f32; 2], half: [f32; 2]) -> bool {
    if !center.into_iter().all(f32::is_finite)
        || !half
            .into_iter()
            .all(|value| value.is_finite() && value > 0.0)
    {
        return false;
    }
    let xs = [center[0] - half[0], center[0] + half[0]];
    let ys = [center[1] - half[1], center[1] + half[1]];
    if !xs.into_iter().chain(ys).all(f32::is_finite) {
        return false;
    }
    for x in xs {
        for y in ys {
            if !transform
                .transform_point([x, y])
                .into_iter()
                .all(f32::is_finite)
            {
                return false;
            }
        }
    }
    true
}

fn validate(transform: Transform2d, overlays: &[ColliderOverlay2d]) -> Result<(), ViewError> {
    if !transform.is_finite() || overlays.len() > MAX_OVERLAYS {
        return Err(ViewError::InvalidColliderOverlay2d);
    }
    for overlay in overlays {
        match *overlay {
            ColliderOverlay2d::Bounds {
                center,
                size,
                color,
            } => {
                if !valid_color(color)
                    || !size
                        .into_iter()
                        .all(|value| value.is_finite() && value > 0.0)
                {
                    return Err(ViewError::InvalidColliderOverlay2d);
                }
                let half = [size[0] * 0.5, size[1] * 0.5];
                if !valid_extents(transform, center, half) {
                    return Err(ViewError::InvalidColliderOverlay2d);
                }
            }
            ColliderOverlay2d::Circle {
                center,
                radius,
                color,
            } => {
                if !valid_color(color) || !radius.is_finite() || radius <= 0.0 {
                    return Err(ViewError::InvalidColliderOverlay2d);
                }
                if !valid_extents(transform, center, [radius, radius]) {
                    return Err(ViewError::InvalidColliderOverlay2d);
                }
            }
        }
    }
    Ok(())
}

struct ColliderPipelines {
    format: wgpu::TextureFormat,
    lines: wgpu::RenderPipeline,
    triangles: wgpu::RenderPipeline,
}

#[derive(Default)]
struct OverlayBuffers {
    vertices: Option<wgpu::Buffer>,
    indices: Option<wgpu::Buffer>,
}

impl OverlayBuffers {
    fn write_vertices(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        vertices: &[OverlayVertex],
    ) {
        let bytes: Vec<_> = vertices
            .iter()
            .flat_map(|vertex| vertex.position.into_iter().chain(vertex.color))
            .flat_map(f32::to_le_bytes)
            .collect();
        upload_buffer(
            device,
            queue,
            &mut self.vertices,
            &bytes,
            wgpu::BufferUsages::VERTEX,
            "Collider overlay vertices",
        );
    }

    fn prepare_indices(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        if self.indices.is_none() {
            let indices = unit_indices();
            let bytes: Vec<_> = indices
                .iter()
                .flat_map(|index| index.to_le_bytes())
                .collect();
            upload_buffer(
                device,
                queue,
                &mut self.indices,
                &bytes,
                wgpu::BufferUsages::INDEX,
                "Collider overlay indices",
            );
        }
    }
}

fn upload_buffer(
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

#[derive(Default)]
pub(crate) struct ColliderOverlay2dDraw {
    world_transform: DrawTransform,
    overlays: Vec<ColliderOverlay2d>,
    buffers: OverlayBuffers,
    draws: Vec<OverlayDraw>,
    geometry_dirty: bool,
    pipelines: Option<ColliderPipelines>,
}

impl ColliderOverlay2dDraw {
    pub(crate) fn set(
        &mut self,
        world_to_clip: Transform2d,
        overlays: &[ColliderOverlay2d],
    ) -> Result<(), ViewError> {
        validate(world_to_clip, overlays)?;
        if self.overlays != overlays {
            self.overlays.clear();
            self.overlays.extend_from_slice(overlays);
            self.geometry_dirty = true;
            if overlays.is_empty() {
                self.draws.clear();
            }
        }
        self.world_transform
            .set(world_to_clip)
            .map_err(|_| ViewError::InvalidColliderOverlay2d)
    }

    pub(crate) fn has_draws(&self) -> bool {
        !self.overlays.is_empty()
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        bindings: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
    ) {
        if !self.has_draws() {
            return;
        }
        self.prepare_pipelines(device, bindings, format);
        if self.geometry_dirty {
            let geometry = OverlayGeometry::build(&self.overlays);
            self.buffers
                .write_vertices(device, queue, &geometry.vertices);
            self.buffers.prepare_indices(device, queue);
            self.draws = geometry.draws;
            self.geometry_dirty = false;
        }
        self.world_transform
            .prepare_with_layout(device, queue, bindings);
    }

    fn prepare_pipelines(
        &mut self,
        device: &wgpu::Device,
        bindings: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
    ) {
        if self
            .pipelines
            .as_ref()
            .is_some_and(|pipelines| pipelines.format == format)
        {
            return;
        }
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("Collider overlays and 2D transform"),
            bind_group_layouts: &[Some(bindings)],
            immediate_size: 0,
        });
        let shader =
            device.create_shader_module(wgpu::include_wgsl!("shaders/collider-overlay-2d.wgsl"));
        let make = |topology, label| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&layout),
                vertex: wgpu::VertexState {
                    module: &shader,
                    entry_point: Some("vertex_main"),
                    compilation_options: Default::default(),
                    buffers: &[Some(wgpu::VertexBufferLayout {
                        array_stride: VERTEX_STRIDE as u64,
                        step_mode: wgpu::VertexStepMode::Vertex,
                        attributes: &wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x4],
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
                    entry_point: Some("fragment_main"),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format,
                        blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        self.pipelines = Some(ColliderPipelines {
            format,
            lines: make(wgpu::PrimitiveTopology::LineList, "Collider overlay edges"),
            triangles: make(
                wgpu::PrimitiveTopology::TriangleList,
                "Collider overlay disks",
            ),
        });
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        if !self.has_draws() || self.draws.is_empty() {
            return;
        }
        let pipelines = self
            .pipelines
            .as_ref()
            .expect("prepared collider pipelines");
        let vertices = self
            .buffers
            .vertices
            .as_ref()
            .expect("prepared collider vertices");
        let indices = self
            .buffers
            .indices
            .as_ref()
            .expect("prepared collider indices");
        self.world_transform.bind(pass);
        pass.set_vertex_buffer(0, vertices.slice(..));
        pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
        for draw in &self.draws {
            let pipeline = match draw.topology {
                OverlayTopology::Lines => &pipelines.lines,
                OverlayTopology::Triangles => &pipelines.triangles,
            };
            pass.set_pipeline(pipeline);
            pass.draw_indexed(
                draw.first_index..draw.first_index + draw.index_count,
                draw.vertex_start as i32,
                0..1,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bounds(center: [f32; 2], size: [f32; 2], color: [f32; 4]) -> ColliderOverlay2d {
        ColliderOverlay2d::Bounds {
            center,
            size,
            color,
        }
    }

    fn circle(center: [f32; 2], radius: f32, color: [f32; 4]) -> ColliderOverlay2d {
        ColliderOverlay2d::Circle {
            center,
            radius,
            color,
        }
    }

    #[test]
    fn empty_view_has_no_draws_and_clearing_is_atomic() {
        let mut overlays = ColliderOverlay2dDraw::default();
        assert!(!overlays.has_draws());
        let red = [1.0, 0.0, 0.0, 0.5];
        overlays
            .set(Transform2d::IDENTITY, &[circle([0.0, 0.0], 0.5, red)])
            .unwrap();
        assert!(overlays.has_draws());
        assert_eq!(overlays.overlays, [circle([0.0, 0.0], 0.5, red)]);
        assert!(matches!(
            overlays.set(Transform2d::from_translation([f32::NAN, 0.0]), &[]),
            Err(ViewError::InvalidColliderOverlay2d)
        ));
        assert!(overlays.has_draws());
        overlays.set(Transform2d::IDENTITY, &[]).unwrap();
        assert!(!overlays.has_draws());
        assert!(overlays.overlays.is_empty());
        assert!(overlays.draws.is_empty());
    }

    #[test]
    fn copies_a_list_bounded_to_256_entries() {
        let mut overlays = ColliderOverlay2dDraw::default();
        let red = [1.0, 0.0, 0.0, 1.0];
        let list = vec![bounds([0.0, 0.0], [1.0, 2.0], red); MAX_OVERLAYS];
        overlays.set(Transform2d::IDENTITY, &list).unwrap();
        assert_eq!(overlays.overlays.len(), MAX_OVERLAYS);
        let mut too_many = list.clone();
        too_many.push(circle([0.0, 0.0], 0.5, red));
        assert!(matches!(
            overlays.set(Transform2d::IDENTITY, &too_many),
            Err(ViewError::InvalidColliderOverlay2d)
        ));
        assert_eq!(overlays.overlays.len(), MAX_OVERLAYS);
        let replacement = [circle([0.25, 0.5], 0.75, red)];
        overlays
            .set(Transform2d::from_translation([2.0, 3.0]), &replacement)
            .unwrap();
        assert_eq!(overlays.overlays, replacement);
    }

    #[test]
    fn rejects_invalid_shapes_mixed_lists_and_f32_extremes_atomically() {
        let mut overlays = ColliderOverlay2dDraw::default();
        let red = [1.0, 0.0, 0.0, 0.5];
        let valid = circle([0.0, 0.0], 1.0, red);
        overlays.set(Transform2d::IDENTITY, &[valid]).unwrap();
        let invalid_transform =
            Transform2d::from_columns([[f32::NAN, 0.0], [0.0, 1.0], [0.0, 0.0]]);
        assert!(matches!(
            overlays.set(invalid_transform, &[valid]),
            Err(ViewError::InvalidColliderOverlay2d)
        ));
        let invalid_entries = [
            bounds([0.0, 0.0], [0.0, 1.0], red),
            bounds([0.0, 0.0], [1.0, -1.0], red),
            bounds([0.0, 0.0], [f32::NAN, 1.0], red),
            bounds([0.0, 0.0], [f32::from_bits(1), 1.0], red),
            bounds([f32::INFINITY, 0.0], [1.0, 1.0], red),
            bounds([f32::MAX, 0.0], [f32::MAX, 1.0], red),
            circle([0.0, 0.0], 0.0, red),
            circle([0.0, 0.0], -1.0, red),
            circle([0.0, 0.0], f32::INFINITY, red),
            circle([0.0, 0.0], f32::NAN, red),
            circle([f32::MAX, 0.0], f32::MAX, red),
            circle([0.0, 0.0], 1.0, [1.0, 0.0, 0.0, f32::NAN]),
            circle([0.0, 0.0], 1.0, [1.0, 0.0, 1.1, 1.0]),
            circle([0.0, 0.0], 1.0, [-0.1, 0.0, 0.0, 1.0]),
        ];
        for invalid in invalid_entries {
            assert!(matches!(
                overlays.set(Transform2d::IDENTITY, &[valid, invalid]),
                Err(ViewError::InvalidColliderOverlay2d)
            ));
            assert_eq!(overlays.overlays, [valid]);
        }
        let scale = Transform2d::from_columns([[f32::MAX, 0.0], [0.0, 1.0], [0.0, 0.0]]);
        assert!(matches!(
            overlays.set(scale, &[bounds([2.0, 0.0], [2.0, 2.0], red)]),
            Err(ViewError::InvalidColliderOverlay2d)
        ));
        assert_eq!(overlays.overlays, [valid]);
    }

    #[test]
    fn geometry_preserves_order_four_bounds_edges_and_cardinal_circle_vertices() {
        let red = [1.0, 0.0, 0.0, 1.0];
        let blue = [0.0, 0.0, 1.0, 0.5];
        let geometry = OverlayGeometry::build(&[
            bounds([2.0, 3.0], [4.0, 2.0], red),
            circle([-1.0, 4.0], 3.0, blue),
        ]);
        assert_eq!(geometry.draws.len(), 2);
        assert_eq!(
            geometry.draws[0],
            OverlayDraw {
                topology: OverlayTopology::Lines,
                vertex_start: 0,
                first_index: 0,
                index_count: 8,
            }
        );
        assert_eq!(
            geometry.draws[1],
            OverlayDraw {
                topology: OverlayTopology::Triangles,
                vertex_start: 4,
                first_index: 8,
                index_count: 192,
            }
        );
        assert_eq!(geometry.vertices.len(), 4 + 65);
        let corners = &geometry.vertices[..4];
        for (vertex, expected) in
            corners
                .iter()
                .zip([[0.0, 4.0], [0.0, 2.0], [4.0, 2.0], [4.0, 4.0]])
        {
            assert_eq!(vertex.position, expected);
            assert_eq!(vertex.color, red);
        }
        let indices = unit_indices();
        assert_eq!(&indices[..8], &[0, 1, 1, 2, 2, 3, 3, 0]);
        assert_eq!(indices.len(), 8 + 192);
        // Four axis-aligned edges only: every consecutive pair shares one coordinate.
        for &[a, b] in indices[..8].as_chunks::<2>().0 {
            let first = corners[a as usize].position;
            let second = corners[b as usize].position;
            assert_eq!(first[0] == second[0], first[1] != second[1]);
        }
        let circle_vertices = &geometry.vertices[4..];
        assert_eq!(circle_vertices.len(), 65);
        assert!(circle_vertices.iter().all(|vertex| vertex.color == blue));
        assert_eq!(circle_vertices[0].position, [-1.0, 4.0]);
        // Vertex 1 is +X, then every sixteenth step reaches a cardinal point.
        for (offset, expected) in [
            (0, [1.0, 0.0]),
            (16, [0.0, 1.0]),
            (32, [-1.0, 0.0]),
            (48, [0.0, -1.0]),
        ] {
            let position = circle_vertices[1 + offset].position;
            let dx = position[0] - (-1.0);
            let dy = position[1] - 4.0;
            assert!(
                (dx / 3.0 - expected[0]).abs() < 1e-5 && (dy / 3.0 - expected[1]).abs() < 1e-5,
                "cardinal {offset}: {position:?}"
            );
        }
    }

    #[test]
    fn camera_updates_reuse_prepared_geometry_and_list_updates_mark_it_dirty() {
        let mut overlays = ColliderOverlay2dDraw::default();
        let red = [1.0, 0.0, 0.0, 1.0];
        overlays
            .set(Transform2d::IDENTITY, &[circle([0.0, 0.0], 1.0, red)])
            .unwrap();
        assert!(overlays.geometry_dirty);
        let geometry = OverlayGeometry::build(&overlays.overlays);
        overlays.draws = geometry.draws.clone();
        overlays.geometry_dirty = false;
        overlays
            .set(
                Transform2d::from_translation([1.0, 2.0]),
                &[circle([0.0, 0.0], 1.0, red)],
            )
            .unwrap();
        assert!(!overlays.geometry_dirty);
        assert_eq!(overlays.draws, geometry.draws);
        overlays
            .set(
                Transform2d::from_translation([1.0, 2.0]),
                &[circle([0.0, 0.0], 2.0, red)],
            )
            .unwrap();
        assert!(overlays.geometry_dirty);
    }
}
