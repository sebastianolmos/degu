use std::sync::{Arc, atomic::AtomicBool};

use crate::{
    FragmentMaterialParameters, FragmentMaterialPreparation, FragmentMaterialPrepared,
    FragmentMaterialResult, IndexedMesh, TextureImage, TextureLoad, TexturePairParameters,
    TextureSampling, TextureSlot, TexturedMesh, Transform2d, Triangle, TriangleVertex,
    UvDistortionParameters, ViewError,
    fragment_material::{
        FragmentMaterialGeometry, FragmentMaterialOutcome, FragmentMaterialSettings,
    },
    texture_draw::{
        TextureDrawSettings, TexturePairGeometry, TexturePairPipeline, TexturePairSettings,
        TexturePipeline, TexturedGeometry, UvDistortionGeometry, UvDistortionPipeline,
        UvDistortionSettings,
    },
};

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
pub(crate) struct VertexColorGeometry {
    vertex_buffer: Option<wgpu::Buffer>,
    index_buffer: Option<wgpu::Buffer>,
    triangle_indices: Option<Box<[u32]>>,
    edge_buffers: Option<Vec<wgpu::Buffer>>,
}

pub(crate) struct VertexColorPipelines {
    pub(crate) bindings: wgpu::BindGroupLayout,
    layout: wgpu::PipelineLayout,
    fill: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    lines: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    colored_lines: Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    textured: Option<TexturePipeline>,
    paired: Option<TexturePairPipeline>,
    distorted: Option<UvDistortionPipeline>,
}

impl VertexColorPipelines {
    pub(crate) fn new(device: &wgpu::Device) -> Self {
        let size = size_of::<[[f32; 4]; 3]>() as u64;
        let bindings = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("2D transform"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: wgpu::BufferSize::new(size),
                },
                count: None,
            }],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("Vertex colors and 2D transform"),
            bind_group_layouts: &[Some(&bindings)],
            immediate_size: 0,
        });
        Self {
            bindings,
            layout: pipeline_layout,
            fill: None,
            lines: None,
            colored_lines: None,
            textured: None,
            paired: None,
            distorted: None,
        }
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        format: wgpu::TextureFormat,
        display: TriangleDisplay,
    ) {
        if display != TriangleDisplay::Lines {
            prepare_pipeline(
                &mut self.fill,
                device,
                &self.layout,
                format,
                PipelineKind::Fill,
            );
        }
        if display != TriangleDisplay::Fill {
            prepare_pipeline(
                &mut self.lines,
                device,
                &self.layout,
                format,
                PipelineKind::Edges,
            );
        }
    }

    pub(crate) fn prepare_colored_lines(
        &mut self,
        device: &wgpu::Device,
        format: wgpu::TextureFormat,
    ) {
        prepare_pipeline(
            &mut self.colored_lines,
            device,
            &self.layout,
            format,
            PipelineKind::Inspection,
        );
    }
}

struct TransformBinding {
    buffer: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
}

impl TransformBinding {
    fn new(device: &wgpu::Device, layout: &wgpu::BindGroupLayout) -> Self {
        let size = size_of::<[[f32; 4]; 3]>() as u64;
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("2D transform"),
            size,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("2D transform"),
            layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: buffer.as_entire_binding(),
            }],
        });
        Self { buffer, bind_group }
    }

    fn write(&self, queue: &wgpu::Queue, transform: Transform2d) {
        let [[a, b], [c, d], [tx, ty]] = transform.to_columns();
        // WGSL columns map homogeneous XY to clip XYZW.
        let bytes = [a, b, 0.0, 0.0, c, d, 0.0, 0.0, tx, ty, 0.0, 1.0].map(f32::to_le_bytes);
        queue.write_buffer(&self.buffer, 0, bytes.as_flattened());
    }
}

#[derive(Default)]
pub(crate) struct DrawTransform {
    value: Transform2d,
    dirty: bool,
    binding: Option<TransformBinding>,
}

impl DrawTransform {
    pub(crate) fn set(&mut self, value: Transform2d) -> Result<(), ViewError> {
        if !value.is_finite() {
            return Err(ViewError::InvalidTransform2d);
        }
        self.dirty |= self.value != value;
        self.value = value;
        Ok(())
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipelines: &VertexColorPipelines,
    ) {
        self.prepare_with_layout(device, queue, &pipelines.bindings);
    }

    pub(crate) fn prepare_with_layout(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        layout: &wgpu::BindGroupLayout,
    ) {
        let binding = self.binding.get_or_insert_with(|| {
            self.dirty = true;
            TransformBinding::new(device, layout)
        });
        if std::mem::take(&mut self.dirty) {
            binding.write(queue, self.value);
        }
    }

    pub(crate) fn bind(&self, pass: &mut wgpu::RenderPass<'_>) {
        let binding = self.binding.as_ref().expect("prepared transform");
        pass.set_bind_group(0, &binding.bind_group, &[]);
    }
}

impl VertexColorGeometry {
    pub(crate) fn set_indexed_mesh(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mesh: IndexedMesh,
    ) {
        self.upload(device, queue, Geometry::Indexed(mesh));
    }

    fn upload(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, geometry: Geometry) {
        upload_vertices(
            device,
            queue,
            &mut self.vertex_buffer,
            geometry.vertices(),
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

    pub(crate) fn prepare_edges(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        display: TriangleDisplay,
    ) {
        if display != TriangleDisplay::Fill {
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
        }
    }

    pub(crate) fn draw(
        &self,
        pass: &mut wgpu::RenderPass<'_>,
        pipelines: &VertexColorPipelines,
        display: TriangleDisplay,
    ) {
        let Some(buffer) = &self.vertex_buffer else {
            return;
        };
        pass.set_vertex_buffer(0, buffer.slice(..));
        if display != TriangleDisplay::Lines {
            let (_, pipeline) = pipelines.fill.as_ref().expect("prepared fill pipeline");
            pass.set_pipeline(pipeline);
            if let Some(triangles) = &self.triangle_indices {
                let indices = self.index_buffer.as_ref().expect("uploaded indices");
                pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                pass.draw_indexed(0..triangles.len() as u32, 0, 0..1);
            } else {
                pass.draw(0..3, 0..1);
            }
        }
        if display != TriangleDisplay::Fill {
            let (_, pipeline) = pipelines.lines.as_ref().expect("prepared line pipeline");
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

#[derive(Default)]
pub(crate) struct VertexColorDraw {
    pending: Option<Geometry>,
    geometry: VertexColorGeometry,
    transform: DrawTransform,
    pub(crate) display: TriangleDisplay,
    textured: Option<TexturedGeometry>,
    paired: Option<TexturePairGeometry>,
    distortion: Option<UvDistortionGeometry>,
    fragment: Option<FragmentMaterialGeometry>,
    pending_texture: Option<Arc<()>>,
    fragment_request: Option<u64>,
    fragment_epoch: u64,
    pub(crate) texture_settings: TextureDrawSettings,
    pub(crate) pair_settings: TexturePairSettings,
    pub(crate) distortion_settings: UvDistortionSettings,
    pub(crate) fragment_settings: FragmentMaterialSettings,
}

impl VertexColorDraw {
    pub(crate) fn has_geometry(&self) -> bool {
        self.pending.is_some()
            || self.geometry.vertex_buffer.is_some()
            || self.textured.is_some()
            || self.paired.is_some()
            || self.distortion.is_some()
            || self.fragment.is_some()
    }

    fn invalidate_fragment_candidates(&mut self) {
        self.fragment = None;
        self.fragment_epoch = self.fragment_epoch.wrapping_add(1);
    }

    pub(crate) fn set_triangle(&mut self, triangle: Triangle) {
        self.textured = None;
        self.paired = None;
        self.distortion = None;
        self.invalidate_fragment_candidates();
        self.pending_texture = None;
        self.pending = Some(Geometry::Triangle(triangle));
    }

    pub(crate) fn set_indexed_mesh(&mut self, mesh: IndexedMesh) {
        self.textured = None;
        self.paired = None;
        self.distortion = None;
        self.invalidate_fragment_candidates();
        self.pending_texture = None;
        self.pending = Some(Geometry::Indexed(mesh));
    }

    pub(crate) fn set_textured_mesh(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mesh: TexturedMesh,
        image: TextureImage,
    ) -> Result<(), ViewError> {
        let candidate = TexturedGeometry::new(device, queue, mesh, image)?;
        self.pending = None;
        self.geometry = VertexColorGeometry::default();
        self.pending_texture = None;
        self.textured = Some(candidate);
        self.paired = None;
        self.distortion = None;
        self.invalidate_fragment_candidates();
        Ok(())
    }

    pub(crate) fn set_texture_pair_mesh(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mesh: TexturedMesh,
        images: [TextureImage; 2],
    ) -> Result<(), ViewError> {
        let candidate = TexturePairGeometry::new(device, queue, mesh, images)?;
        self.pending = None;
        self.geometry = VertexColorGeometry::default();
        self.pending_texture = None;
        self.textured = None;
        self.paired = Some(candidate);
        self.distortion = None;
        self.invalidate_fragment_candidates();
        Ok(())
    }

    pub(crate) fn set_uv_distortion_mesh(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mesh: TexturedMesh,
        images: [TextureImage; 2],
    ) -> Result<(), ViewError> {
        let candidate = UvDistortionGeometry::new(device, queue, mesh, images)?;
        self.pending = None;
        self.geometry = VertexColorGeometry::default();
        self.pending_texture = None;
        self.textured = None;
        self.paired = None;
        self.distortion = Some(candidate);
        self.invalidate_fragment_candidates();
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn begin_fragment_material(
        &mut self,
        view_id: u64,
        device: &wgpu::Device,
        transform_layout: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
        device_lost: Arc<AtomicBool>,
        mesh: TexturedMesh,
        source: String,
    ) -> Result<FragmentMaterialPreparation, ViewError> {
        let revision = crate::shared_draws::next_id()?;
        self.fragment_request = Some(revision);
        Ok(FragmentMaterialPreparation::new(
            device.clone(),
            transform_layout.clone(),
            format,
            view_id,
            revision,
            self.fragment_epoch,
            device_lost,
            mesh,
            source,
        ))
    }

    pub(crate) fn accept_fragment_material(
        &mut self,
        view_id: u64,
        prepared: FragmentMaterialPrepared,
        format: wgpu::TextureFormat,
    ) -> FragmentMaterialResult {
        if prepared.view_id != view_id
            || self.fragment_request != Some(prepared.revision)
            || prepared.geometry_epoch != self.fragment_epoch
            || prepared.format != format
        {
            return FragmentMaterialResult::Superseded;
        }
        match prepared.outcome {
            FragmentMaterialOutcome::Rejected(diagnostic) => {
                FragmentMaterialResult::Rejected(diagnostic)
            }
            FragmentMaterialOutcome::Valid(geometry) => {
                self.pending = None;
                self.geometry = VertexColorGeometry::default();
                self.pending_texture = None;
                self.textured = None;
                self.paired = None;
                self.distortion = None;
                self.fragment = Some(*geometry);
                self.fragment_epoch = self.fragment_epoch.wrapping_add(1);
                FragmentMaterialResult::Installed
            }
        }
    }

    pub(crate) fn set_fragment_material_parameters(
        &mut self,
        parameters: FragmentMaterialParameters,
    ) -> Result<(), ViewError> {
        self.fragment_settings.set_parameters(parameters)
    }

    pub(crate) fn set_uv_distortion_parameters(
        &mut self,
        parameters: UvDistortionParameters,
    ) -> Result<(), ViewError> {
        self.distortion_settings.set_parameters(parameters)
    }

    pub(crate) fn set_texture_pair_sampling(
        &mut self,
        slot: TextureSlot,
        sampling: TextureSampling,
    ) {
        self.pair_settings.sampling[slot.index()] = sampling;
    }

    pub(crate) fn set_texture_pair_parameters(
        &mut self,
        parameters: TexturePairParameters,
    ) -> Result<(), ViewError> {
        self.pair_settings.set_parameters(parameters)
    }

    pub(crate) fn begin_texture_load(&mut self, mesh: TexturedMesh) -> TextureLoad {
        let revision = Arc::new(());
        self.pending_texture = Some(Arc::clone(&revision));
        TextureLoad { revision, mesh }
    }

    pub(crate) fn finish_texture_load(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        load: TextureLoad,
        image: Result<TextureImage, ViewError>,
    ) -> Result<bool, ViewError> {
        if !self
            .pending_texture
            .as_ref()
            .is_some_and(|revision| Arc::ptr_eq(revision, &load.revision))
        {
            return Ok(false);
        }
        self.pending_texture = None;
        self.set_textured_mesh(device, queue, load.mesh, image?)?;
        Ok(true)
    }

    pub(crate) fn set_transform_2d(&mut self, transform: Transform2d) -> Result<(), ViewError> {
        self.transform.set(transform)
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipelines: &mut VertexColorPipelines,
        format: wgpu::TextureFormat,
    ) {
        if let Some(fragment) = &mut self.fragment {
            fragment.prepare(device, queue, format, self.fragment_settings.parameters);
            self.transform.prepare(device, queue, pipelines);
            return;
        }
        if let Some(distortion) = &mut self.distortion {
            let pipeline = UvDistortionPipeline::prepare(
                &mut pipelines.distorted,
                device,
                &pipelines.bindings,
                format,
            );
            distortion.prepare(device, queue, pipeline, &self.distortion_settings);
            self.transform.prepare(device, queue, pipelines);
            return;
        }
        if let Some(paired) = &mut self.paired {
            let pipeline = TexturePairPipeline::prepare(
                &mut pipelines.paired,
                device,
                &pipelines.bindings,
                format,
            );
            paired.prepare(device, queue, pipeline, &self.pair_settings);
            self.transform.prepare(device, queue, pipelines);
            return;
        }
        if let Some(textured) = &mut self.textured {
            let pipeline = TexturePipeline::prepare(
                &mut pipelines.textured,
                device,
                &pipelines.bindings,
                format,
            );
            textured.prepare(device, queue, pipeline, &self.texture_settings);
            self.transform.prepare(device, queue, pipelines);
            return;
        }
        if let Some(geometry) = self.pending.take() {
            self.geometry.upload(device, queue, geometry);
        }
        if self.geometry.vertex_buffer.is_some() {
            pipelines.prepare(device, format, self.display);
            self.geometry.prepare_edges(device, queue, self.display);
            self.transform.prepare(device, queue, pipelines);
        }
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>, pipelines: &VertexColorPipelines) {
        if let Some(fragment) = &self.fragment {
            self.bind_transform(pass);
            fragment.draw(pass);
        } else if let Some(distortion) = &self.distortion {
            self.bind_transform(pass);
            distortion.draw(
                pass,
                pipelines
                    .distorted
                    .as_ref()
                    .expect("prepared UV distortion pipeline"),
            );
        } else if let Some(paired) = &self.paired {
            self.bind_transform(pass);
            paired.draw(
                pass,
                pipelines
                    .paired
                    .as_ref()
                    .expect("prepared texture pair pipeline"),
            );
        } else if let Some(textured) = &self.textured {
            self.bind_transform(pass);
            textured.draw(
                pass,
                pipelines
                    .textured
                    .as_ref()
                    .expect("prepared texture pipeline"),
            );
        } else if self.geometry.vertex_buffer.is_some() {
            self.bind_transform(pass);
            self.geometry.draw(pass, pipelines, self.display);
        }
    }

    pub(crate) fn bind_transform(&self, pass: &mut wgpu::RenderPass<'_>) {
        self.transform.bind(pass);
    }
}

#[derive(Default)]
pub(crate) struct ColoredLines {
    buffer: Option<wgpu::Buffer>,
    vertex_count: u32,
}

impl ColoredLines {
    pub(crate) fn invalidate(&mut self) {
        self.vertex_count = 0;
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        vertices: impl FnOnce() -> Vec<TriangleVertex>,
    ) {
        if self.vertex_count == 0 {
            let vertices = vertices();
            upload_vertices(
                device,
                queue,
                &mut self.buffer,
                &vertices,
                "Inspection vertices",
            );
            self.vertex_count = vertices.len() as u32;
        }
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>, pipelines: &VertexColorPipelines) {
        let (_, pipeline) = pipelines
            .colored_lines
            .as_ref()
            .expect("prepared inspection pipeline");
        let buffer = self.buffer.as_ref().expect("uploaded inspection vertices");
        pass.set_pipeline(pipeline);
        pass.set_vertex_buffer(0, buffer.slice(..));
        pass.draw(0..self.vertex_count, 0..1);
    }
}

fn upload_vertices(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    buffer: &mut Option<wgpu::Buffer>,
    vertices: &[TriangleVertex],
    label: &str,
) {
    let mut bytes = Vec::with_capacity(vertices.len() * VERTEX_STRIDE);
    for vertex in vertices {
        for component in vertex.position.into_iter().chain(vertex.color) {
            bytes.extend_from_slice(&component.to_le_bytes());
        }
    }
    upload(
        device,
        queue,
        buffer,
        &bytes,
        wgpu::BufferUsages::VERTEX,
        label,
    );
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

#[derive(Clone, Copy)]
enum PipelineKind {
    Fill,
    Edges,
    Inspection,
}

fn prepare_pipeline(
    pipeline: &mut Option<(wgpu::TextureFormat, wgpu::RenderPipeline)>,
    device: &wgpu::Device,
    layout: &wgpu::PipelineLayout,
    format: wgpu::TextureFormat,
    kind: PipelineKind,
) {
    if pipeline
        .as_ref()
        .is_none_or(|(current, _)| *current != format)
    {
        *pipeline = Some((format, vertex_color_pipeline(device, layout, format, kind)));
    }
}

fn vertex_color_pipeline(
    device: &wgpu::Device,
    layout: &wgpu::PipelineLayout,
    format: wgpu::TextureFormat,
    kind: PipelineKind,
) -> wgpu::RenderPipeline {
    use wgpu::PrimitiveTopology::{LineList, TriangleList};
    let (label, topology, fragment) = match kind {
        PipelineKind::Fill => ("Vertex color triangle list", TriangleList, "fragment_main"),
        PipelineKind::Edges => ("Triangle edge line list", LineList, "fragment_edge"),
        PipelineKind::Inspection => ("Inspection line list", LineList, "fragment_main"),
    };
    let shader = device.create_shader_module(wgpu::include_wgsl!("shaders/vertex-color.wgsl"));
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(layout),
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
            entry_point: Some(fragment),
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
    use crate::{
        Camera2d, Grid2d, Inspection2d, PixelRect, QuadDiagonal,
        collider_overlay_2d::ColliderOverlay2dDraw,
        inspection_2d::InspectionDraw,
        shared_draws::SharedDraws,
        view::clip_scene,
        virtual_gamepad::{
            VirtualGamepad, VirtualGamepadConfig, VirtualGamepadPalette, VirtualGamepadState,
        },
    };

    #[derive(Default)]
    struct Layers<'a> {
        guides: Option<&'a mut VertexColorDraw>,
        shared: Option<&'a mut SharedDraws>,
        sprites: Option<&'a mut crate::sprites::Sprites>,
        colliders: Option<&'a mut ColliderOverlay2dDraw>,
        gamepad: Option<&'a mut VirtualGamepad>,
        inspection: Option<&'a mut InspectionDraw>,
        clip: Option<PixelRect>,
        #[cfg(feature = "controls")]
        controls: Option<&'a mut crate::controls::ControlDraw>,
    }

    fn test_device() -> (wgpu::Device, wgpu::Queue) {
        let mut descriptor = wgpu::InstanceDescriptor::new_without_display_handle();
        if cfg!(target_os = "windows") {
            descriptor.backends = wgpu::Backends::DX12;
        }
        descriptor.backends = descriptor.backends.with_env();
        let instance = wgpu::Instance::new(descriptor);
        let adapter = pollster::block_on(instance.request_adapter(&Default::default()))
            .expect("a native graphics adapter is required");
        eprintln!("Readback adapter: {:?}", adapter.get_info());
        let (device, queue) =
            pollster::block_on(adapter.request_device(&Default::default())).unwrap();
        (device, queue)
    }

    fn render_pixels(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        draw: &mut VertexColorDraw,
    ) -> Vec<u8> {
        render_pixels_with_guides(device, queue, draw, None)
    }

    fn render_pixels_with_guides(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        draw: &mut VertexColorDraw,
        guides: Option<&mut VertexColorDraw>,
    ) -> Vec<u8> {
        render_pixels_with_scene(device, queue, draw, guides, None)
    }

    fn render_pixels_with_scene(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        draw: &mut VertexColorDraw,
        guides: Option<&mut VertexColorDraw>,
        shared: Option<&mut SharedDraws>,
    ) -> Vec<u8> {
        read_target_pixels(
            device,
            queue,
            draw,
            Layers {
                guides,
                shared,
                ..Default::default()
            },
            wgpu::TextureFormat::Rgba8Unorm,
            wgpu::Color::BLACK,
        )
    }

    fn read_target_pixels(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        draw: &mut VertexColorDraw,
        Layers {
            mut guides,
            mut shared,
            mut sprites,
            mut colliders,
            mut gamepad,
            mut inspection,
            clip,
            #[cfg(feature = "controls")]
            controls,
        }: Layers<'_>,
        format: wgpu::TextureFormat,
        clear: wgpu::Color,
    ) -> Vec<u8> {
        let size = wgpu::Extent3d {
            width: 64,
            height: 64,
            depth_or_array_layers: 1,
        };
        let base_format = format.remove_srgb_suffix();
        let view_formats = if format == base_format {
            &[]
        } else {
            std::slice::from_ref(&format)
        };
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("Geometry test target"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: base_format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats,
        });
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Geometry test readback"),
            size: 64 * 256,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut pipelines = VertexColorPipelines::new(device);
        draw.prepare(device, queue, &mut pipelines, format);
        if let Some(shared) = &mut shared {
            shared.prepare(device, queue, &mut pipelines, format, TriangleDisplay::Fill);
        }
        if let Some(sprites) = &mut sprites {
            sprites.prepare(device, queue, &pipelines, format);
        }
        if let Some(colliders) = &mut colliders {
            colliders.prepare(device, queue, &pipelines.bindings, format);
        }
        if let Some(guides) = &mut guides {
            guides.prepare(device, queue, &mut pipelines, format);
        }
        if let Some(inspection) = &mut inspection {
            inspection.prepare(device, queue, &mut pipelines, format, draw.has_geometry());
        }
        let gamepad_clip = gamepad.as_mut().and_then(|gamepad| {
            gamepad.prepare(
                device,
                queue,
                &pipelines.bindings,
                format,
                [size.width, size.height],
            )
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        let target_view = target.create_view(&wgpu::TextureViewDescriptor {
            format: Some(format),
            ..Default::default()
        });
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &target_view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(clear),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            let drawable = [size.width, size.height];
            if clip_scene(&mut pass, clip, drawable) {
                if let Some(inspection) = &inspection {
                    inspection.draw_grid(&mut pass, &pipelines);
                }
                draw.draw(&mut pass, &pipelines);
                if let Some(shared) = shared {
                    shared.draw(&mut pass, &pipelines, TriangleDisplay::Fill);
                }
                if let Some(sprites) = sprites {
                    sprites.draw(&mut pass);
                }
                if let Some(colliders) = colliders {
                    colliders.draw(&mut pass);
                }
                if let Some(inspection) = inspection {
                    inspection.draw_axes(&mut pass, &pipelines, draw);
                }
                if clip.is_some() && guides.is_some() {
                    pass.set_scissor_rect(0, 0, size.width, size.height);
                }
            }
            if let Some(guides) = guides {
                guides.draw(&mut pass, &pipelines);
            }
            if let Some(gamepad) = gamepad
                && let Some(clip) = gamepad_clip
            {
                pass.set_scissor_rect(clip.origin[0], clip.origin[1], clip.size[0], clip.size[1]);
                gamepad.draw(&mut pass);
            }
        }
        #[cfg(feature = "controls")]
        if let Some(controls) = controls {
            controls.paint(
                device,
                queue,
                &mut encoder,
                &target_view,
                format,
                [size.width, size.height],
            );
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
    fn composites_sprites_in_order_with_clean_edges_and_cutout() {
        use crate::{Sprite2d, SpriteAlpha, TextureFilter, TexturedVertex, sprites::Sprites};
        use image::{ImageEncoder, codecs::png::PngEncoder};

        fn row(pixels: &[[u8; 4]]) -> TextureImage {
            let mut bytes = Vec::new();
            PngEncoder::new(&mut bytes)
                .write_image(
                    pixels.as_flattened(),
                    pixels.len() as u32,
                    1,
                    image::ExtendedColorType::Rgba8,
                )
                .unwrap();
            TextureImage::decode(&bytes).unwrap()
        }
        fn check(actual: [u8; 4], expected: [u8; 4]) {
            assert!(
                actual
                    .into_iter()
                    .zip(expected)
                    .all(|(a, b)| a.abs_diff(b) <= 2),
                "expected {expected:?}, read {actual:?}"
            );
        }

        let (device, queue) = test_device();
        let mut sprites = Sprites::default();
        let half = sprites.register(row(&[[255, 255, 255, 128]]), 64).unwrap();
        let fringe = sprites
            .register(row(&[[255, 0, 0, 255], [0, 255, 0, 0]]), 64)
            .unwrap();
        let ramp = sprites
            .register(row(&[0, 127, 128, 255].map(|a| [255, 255, 255, a])), 64)
            .unwrap();
        let format = wgpu::TextureFormat::Rgba8UnormSrgb;
        let mut render = |draws: &[Sprite2d]| {
            sprites.set(draws).unwrap();
            read_target_pixels(
                &device,
                &queue,
                &mut VertexColorDraw::default(),
                Layers {
                    sprites: Some(&mut sprites),
                    ..Default::default()
                },
                format,
                wgpu::Color::BLACK,
            )
        };

        let full = Transform2d::from_columns([[2.0, 0.0], [0.0, 2.0], [0.0, 0.0]]);
        let red = Sprite2d {
            image: half,
            transform: full,
            tint: [1.0, 0.0, 0.0],
            flip_x: false,
            alpha: SpriteAlpha::Blend,
            filter: TextureFilter::Nearest,
        };
        let blue = Sprite2d {
            tint: [0.0, 0.0, 1.0],
            ..red
        };
        // Over opaque black: 0.5 linear encodes to 188 and 0.25 to 137.
        check(pixel(&render(&[red]), 32, 31), [188, 0, 0, 255]);
        check(pixel(&render(&[red, blue]), 32, 31), [137, 0, 188, 255]);
        check(pixel(&render(&[blue, red]), 32, 31), [188, 0, 137, 255]);
        let green = Sprite2d {
            tint: [0.0, 1.0, 0.0],
            alpha: SpriteAlpha::Cutout,
            ..red
        };
        check(
            pixel(&render(&[red, green, blue]), 32, 31),
            [0, 187, 188, 255],
        );

        let cut = Sprite2d {
            image: ramp,
            ..green
        };
        let pixels = render(&[cut]);
        for x in [8, 24] {
            check(pixel(&pixels, x, 32), [0, 0, 0, 255]);
        }
        for x in [40, 56] {
            check(pixel(&pixels, x, 32), [0, 255, 0, 255]);
        }

        // Shift half a target pixel so the center of pixel 32 samples exactly U = 0.5.
        let edge = Sprite2d {
            image: fringe,
            tint: [1.0; 3],
            filter: TextureFilter::Linear,
            transform: full.then(Transform2d::from_translation([1.0 / 64.0, 0.0])),
            ..red
        };
        check(pixel(&render(&[edge]), 32, 31), [188, 0, 0, 255]);
        check(
            pixel(
                &render(&[Sprite2d {
                    alpha: SpriteAlpha::Cutout,
                    ..edge
                }]),
                32,
                31,
            ),
            [255, 0, 0, 255],
        );

        // Two placements of the same image must retain independent UVs and transforms.
        let left = Sprite2d {
            transform: Transform2d::from_translation([-0.5, 0.0]),
            ..cut
        };
        let right = Sprite2d {
            transform: Transform2d::from_translation([0.5, 0.0]),
            flip_x: true,
            ..cut
        };
        let pixels = render(&[left, right]);
        for x in [4, 60] {
            check(pixel(&pixels, x, 32), [0, 0, 0, 255]);
        }
        for x in [28, 36] {
            check(pixel(&pixels, x, 32), [0, 255, 0, 255]);
        }

        // A translucent PNG remains opaque in the main draw. Sprites obey the
        // scene clip, but a guide can still draw over or outside that clip.
        let mut main = VertexColorDraw::default();
        let vertices =
            [[-1.0, 1.0], [-1.0, -1.0], [1.0, -1.0], [1.0, 1.0]].map(|position| TexturedVertex {
                position,
                uv: [0.5, 0.5],
            });
        main.set_textured_mesh(
            &device,
            &queue,
            TexturedMesh::from_parts(vertices, [0, 1, 2, 0, 2, 3]).unwrap(),
            row(&[[255, 0, 0, 64]]),
        )
        .unwrap();
        let mut guide = VertexColorDraw::default();
        guide.set_indexed_mesh(
            IndexedMesh::rectangle(
                2.0,
                0.25,
                [[0.0, 1.0, 0.0]; 4],
                QuadDiagonal::TopLeftToBottomRight,
            )
            .unwrap(),
        );
        sprites.set(&[blue]).unwrap();
        let pixels = read_target_pixels(
            &device,
            &queue,
            &mut main,
            Layers {
                sprites: Some(&mut sprites),
                guides: Some(&mut guide),
                clip: Some(PixelRect {
                    origin: [32, 0],
                    size: [32, 64],
                }),
                ..Default::default()
            },
            format,
            wgpu::Color::BLACK,
        );
        check(pixel(&pixels, 8, 8), [0, 0, 0, 255]);
        check(pixel(&pixels, 48, 8), [187, 0, 188, 255]);
        for x in [8, 48] {
            check(pixel(&pixels, x, 32), [0, 255, 0, 255]);
        }
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn samples_sprite_regions_with_origin_orientation_flip_and_texel_clamping() {
        use crate::{
            PixelRect, Sprite2d, SpriteAlpha, SpriteDraw2d, TextureFilter, sprites::Sprites,
        };

        let (device, queue) = test_device();
        let mut sprites = Sprites::default();
        // Asymmetric 4 × 2 sheet: contrasting cells touch with no gutter and the last
        // cell is half-opacity red to cover premultiplied composition.
        let sheet = TextureImage::from_rgba_for_test(
            [4, 2],
            vec![
                255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 0,
                255, 0, 255, 255, 255, 255, 0, 255, 255, 255, 0, 0, 128,
            ],
        );
        let image = sprites.register(sheet, 64).unwrap();
        let format = wgpu::TextureFormat::Rgba8UnormSrgb;
        let mut render = |draws: &[SpriteDraw2d]| {
            sprites.set_draws(draws).unwrap();
            read_target_pixels(
                &device,
                &queue,
                &mut VertexColorDraw::default(),
                Layers {
                    sprites: Some(&mut sprites),
                    ..Default::default()
                },
                format,
                wgpu::Color::BLACK,
            )
        };
        let check = |actual: [u8; 4], expected: [u8; 4]| {
            assert!(
                actual
                    .into_iter()
                    .zip(expected)
                    .all(|(a, b)| a.abs_diff(b) <= 2),
                "expected {expected:?}, read {actual:?}"
            );
        };
        // Shift the 64 × 64 target by half a pixel so a 2 × 2 region aligns its texel
        // centers with the sampled pixel centers under both filters.
        let full = Transform2d::from_columns([[2.0, 0.0], [0.0, 2.0], [1.0 / 64.0, -1.0 / 64.0]]);
        let base = Sprite2d {
            image,
            transform: full,
            tint: [1.0; 3],
            flip_x: false,
            alpha: SpriteAlpha::Blend,
            filter: TextureFilter::Nearest,
        };
        let with_region = |sprite, origin, size| SpriteDraw2d {
            sprite,
            region: Some(PixelRect { origin, size }),
        };

        // Origin, row order and local extent for both filters.
        for filter in [TextureFilter::Nearest, TextureFilter::Linear] {
            let draw = with_region(Sprite2d { filter, ..base }, [0, 0], [2, 2]);
            let pixels = render(&[draw]);
            check(pixel(&pixels, 16, 16), [255, 0, 0, 255]);
            check(pixel(&pixels, 48, 16), [0, 255, 0, 255]);
            check(pixel(&pixels, 16, 48), [255, 255, 0, 255]);
            check(pixel(&pixels, 48, 48), [0, 255, 255, 255]);
        }

        // Flip mirrors within the selected region, not the full sheet.
        let flipped = with_region(
            Sprite2d {
                flip_x: true,
                ..base
            },
            [0, 0],
            [2, 2],
        );
        let pixels = render(&[flipped]);
        check(pixel(&pixels, 16, 16), [0, 255, 0, 255]);
        check(pixel(&pixels, 48, 16), [255, 0, 0, 255]);
        check(pixel(&pixels, 16, 48), [0, 255, 255, 255]);
        check(pixel(&pixels, 48, 48), [255, 255, 0, 255]);

        // A nonzero origin selects different cells by column and by row.
        let pixels = render(&[with_region(base, [2, 0], [2, 1])]);
        for y in [8, 32, 56] {
            check(pixel(&pixels, 16, y), [0, 0, 255, 255]);
            check(pixel(&pixels, 48, y), [255, 255, 255, 255]);
        }
        let pixels = render(&[with_region(base, [0, 1], [2, 1])]);
        for y in [8, 32, 56] {
            check(pixel(&pixels, 16, y), [255, 255, 0, 255]);
            check(pixel(&pixels, 48, y), [0, 255, 255, 255]);
        }

        // A one-texel region samples only its center, including with Linear filtering.
        for filter in [TextureFilter::Nearest, TextureFilter::Linear] {
            let pixels = render(&[with_region(Sprite2d { filter, ..base }, [1, 0], [1, 1])]);
            for y in [0, 1, 16, 31, 32, 47, 62, 63] {
                for x in [0, 1, 16, 31, 32, 47, 62, 63] {
                    check(pixel(&pixels, x, y), [0, 255, 0, 255]);
                }
            }
        }

        // Linear filtering clamps to the first and last texel centers of the region,
        // so adjacent red/white and bottom-row cells cannot tint the green-blue pair.
        let pixels = render(&[with_region(
            Sprite2d {
                filter: TextureFilter::Linear,
                ..base
            },
            [1, 0],
            [2, 1],
        )]);
        check(pixel(&pixels, 0, 32), [0, 255, 0, 255]);
        check(pixel(&pixels, 63, 32), [0, 0, 255, 255]);
        for x in 0..64 {
            assert_eq!(
                pixel(&pixels, x, 32)[0],
                0,
                "horizontal neighbor bleed at {x}"
            );
        }
        for x in [0, 16, 48, 63] {
            let center = pixel(&pixels, x, 32);
            assert_eq!(pixel(&pixels, x, 0), center);
            assert_eq!(pixel(&pixels, x, 63), center);
        }

        // Translucent regions compose over earlier draws in list order.
        let blue = with_region(base, [2, 0], [1, 1]);
        let half_red = with_region(base, [3, 1], [1, 1]);
        let pixels = render(&[blue, half_red]);
        for (x, y) in [(0, 0), (32, 32), (63, 63)] {
            check(pixel(&pixels, x, y), [188, 0, 188, 255]);
        }
        let pixels = render(&[half_red, blue]);
        check(pixel(&pixels, 32, 32), [0, 0, 255, 255]);
        let pixels = render(&[half_red]);
        check(pixel(&pixels, 32, 32), [188, 0, 0, 255]);

        // Full images and regions share one list, and list order decides occlusion.
        let left = Transform2d::from_columns([[1.0, 0.0], [0.0, 2.0], [-0.5, 0.0]]);
        let right = Transform2d::from_columns([[1.0, 0.0], [0.0, 2.0], [0.5, 0.0]]);
        let full_left = SpriteDraw2d {
            sprite: Sprite2d {
                transform: left,
                ..base
            },
            region: None,
        };
        let blue_left = with_region(
            Sprite2d {
                transform: left,
                ..base
            },
            [2, 0],
            [1, 1],
        );
        let region_right = with_region(
            Sprite2d {
                transform: right,
                ..base
            },
            [1, 0],
            [2, 1],
        );
        let pixels = render(&[full_left, region_right]);
        check(pixel(&pixels, 4, 16), [255, 0, 0, 255]);
        check(pixel(&pixels, 12, 16), [0, 255, 0, 255]);
        check(pixel(&pixels, 20, 16), [0, 0, 255, 255]);
        check(pixel(&pixels, 28, 16), [255, 255, 255, 255]);
        check(pixel(&pixels, 4, 48), [255, 255, 0, 255]);
        check(pixel(&pixels, 28, 48), [188, 0, 0, 255]);
        check(pixel(&pixels, 40, 32), [0, 255, 0, 255]);
        check(pixel(&pixels, 56, 32), [0, 0, 255, 255]);
        let pixels = render(&[full_left, blue_left]);
        check(pixel(&pixels, 4, 16), [0, 0, 255, 255]);
        let pixels = render(&[blue_left, full_left]);
        check(pixel(&pixels, 4, 16), [255, 0, 0, 255]);
        check(pixel(&pixels, 4, 48), [255, 255, 0, 255]);

        // The registered dimensions stay available for validation after the upload.
        assert!(matches!(
            sprites.set_draws(&[with_region(base, [3, 0], [2, 1])]),
            Err(ViewError::InvalidSpriteRegion { index: 0 })
        ));
        assert!(matches!(
            sprites.set_draws(&[with_region(base, [0, 0], [0, 1])]),
            Err(ViewError::InvalidSpriteRegion { index: 0 })
        ));
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn samples_sprite_groups_with_shared_grayscale_and_preserved_composition() {
        use crate::{
            PixelRect, Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteGroup2d, TextureFilter,
            sprites::Sprites,
        };

        fn linear(byte: u8) -> f32 {
            let srgb = f32::from(byte) / 255.0;
            if srgb <= 0.04045 {
                srgb / 12.92
            } else {
                ((srgb + 0.055) / 1.055).powf(2.4)
            }
        }
        fn encode(value: f32) -> u8 {
            let srgb = if value <= 0.0031308 {
                value * 12.92
            } else {
                1.055 * value.powf(1.0 / 2.4) - 0.055
            };
            (srgb.clamp(0.0, 1.0) * 255.0).round() as u8
        }
        fn grayscale(rgb: [f32; 3], factor: f32) -> [f32; 3] {
            let average = (rgb[0] + rgb[1] + rgb[2]) / 3.0;
            std::array::from_fn(|index| rgb[index] * (1.0 - factor) + average * factor)
        }
        fn linear_rgb(byte: [u8; 3]) -> [f32; 3] {
            byte.map(linear)
        }
        fn rgba(rgb: [f32; 3]) -> [u8; 4] {
            let [red, green, blue] = rgb.map(encode);
            [red, green, blue, 255]
        }
        fn check(actual: [u8; 4], expected: [u8; 4], label: &str) {
            assert!(
                actual
                    .into_iter()
                    .zip(expected)
                    .all(|(a, b)| a.abs_diff(b) <= 4),
                "{label}: expected {expected:?}, read {actual:?}"
            );
        }

        let (device, queue) = test_device();
        let mut sprites = Sprites::default();
        let unequal = sprites
            .register(
                TextureImage::from_rgba_for_test([1, 1], vec![220, 100, 30, 255]),
                64,
            )
            .unwrap();
        let white = sprites
            .register(
                TextureImage::from_rgba_for_test([1, 1], vec![255, 255, 255, 255]),
                64,
            )
            .unwrap();
        let translucent = sprites
            .register(
                TextureImage::from_rgba_for_test([1, 1], vec![200, 80, 40, 128]),
                64,
            )
            .unwrap();
        let cutout = sprites
            .register(
                TextureImage::from_rgba_for_test(
                    [2, 1],
                    vec![220, 100, 30, 127, 50, 180, 240, 128],
                ),
                64,
            )
            .unwrap();
        let sheet = sprites
            .register(
                TextureImage::from_rgba_for_test(
                    [2, 2],
                    vec![
                        255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 30, 180, 70, 255,
                    ],
                ),
                64,
            )
            .unwrap();
        let old_image = sprites
            .register(
                TextureImage::from_rgba_for_test([1, 1], vec![40, 200, 120, 255]),
                64,
            )
            .unwrap();
        let format = wgpu::TextureFormat::Rgba8UnormSrgb;
        let read = |sprites: &mut Sprites, clip: Option<PixelRect>, clear: wgpu::Color| {
            read_target_pixels(
                &device,
                &queue,
                &mut VertexColorDraw::default(),
                Layers {
                    sprites: Some(sprites),
                    clip,
                    ..Default::default()
                },
                format,
                clear,
            )
        };
        let full = Transform2d::from_columns([[2.0, 0.0], [0.0, 2.0], [0.0, 0.0]]);
        let right_half = Transform2d::from_columns([[1.0, 0.0], [0.0, 2.0], [0.5, 0.0]]);
        let base = Sprite2d {
            image: unequal,
            transform: full,
            tint: [1.0; 3],
            flip_x: false,
            alpha: SpriteAlpha::Blend,
            filter: TextureFilter::Nearest,
        };
        let full_draw = |sprite| SpriteDraw2d {
            sprite,
            region: None,
        };
        let black = wgpu::Color::BLACK;
        let transparent = wgpu::Color {
            r: 0.0,
            g: 0.0,
            b: 0.0,
            a: 0.0,
        };
        let source = linear_rgb([220, 100, 30]);

        for (factor, tint) in [
            (0.0, [1.0; 3]),
            (0.5, [1.0; 3]),
            (1.0, [1.0; 3]),
            (0.0, [0.25, 0.8, 0.5]),
            (0.5, [0.25, 0.8, 0.5]),
            (1.0, [0.25, 0.8, 0.5]),
        ] {
            let draw = SpriteDraw2d {
                sprite: Sprite2d { tint, ..base },
                region: None,
            };
            sprites
                .set_groups(&[SpriteGroup2d {
                    draws: &[draw],
                    grayscale: factor,
                }])
                .unwrap();
            let pixels = read(&mut sprites, None, black);
            let tinted = std::array::from_fn(|index| source[index] * tint[index]);
            check(
                pixel(&pixels, 32, 32),
                rgba(grayscale(tinted, factor)),
                "tinted grayscale",
            );
        }

        let translucent_draw = SpriteDraw2d {
            sprite: Sprite2d {
                image: translucent,
                ..base
            },
            region: None,
        };
        let alpha = 128.0 / 255.0;
        let premultiplied = linear_rgb([200, 80, 40]).map(|channel| channel * alpha);
        for factor in [0.0, 0.5, 1.0] {
            sprites
                .set_groups(&[SpriteGroup2d {
                    draws: &[translucent_draw],
                    grayscale: factor,
                }])
                .unwrap();
            let pixels = read(&mut sprites, None, transparent);
            let [red, green, blue] = grayscale(premultiplied, factor).map(encode);
            check(
                pixel(&pixels, 32, 32),
                [red, green, blue, 128],
                "premultiplied grayscale",
            );
        }

        let cutout_draw = SpriteDraw2d {
            sprite: Sprite2d {
                image: cutout,
                tint: [0.8, 0.6, 0.9],
                alpha: SpriteAlpha::Cutout,
                ..base
            },
            region: None,
        };
        let straight =
            std::array::from_fn(|index| linear_rgb([50, 180, 240])[index] * [0.8, 0.6, 0.9][index]);
        for factor in [0.0, 1.0] {
            sprites
                .set_groups(&[SpriteGroup2d {
                    draws: &[cutout_draw],
                    grayscale: factor,
                }])
                .unwrap();
            let pixels = read(&mut sprites, None, black);
            check(
                pixel(&pixels, 16, 32),
                [0, 0, 0, 255],
                "cutout below threshold",
            );
            check(
                pixel(&pixels, 48, 32),
                rgba(grayscale(straight, factor)),
                "cutout accepted",
            );
        }

        let world = Sprite2d {
            image: white,
            transform: full,
            tint: [0.8, 0.4, 0.1],
            flip_x: false,
            alpha: SpriteAlpha::Blend,
            filter: TextureFilter::Nearest,
        };
        let banner = Sprite2d {
            image: white,
            transform: right_half,
            tint: [0.1, 0.8, 0.9],
            flip_x: false,
            alpha: SpriteAlpha::Blend,
            filter: TextureFilter::Nearest,
        };
        let world_draw = full_draw(world);
        let banner_draw = full_draw(banner);
        let world_gray = (0.8_f32 + 0.4 + 0.1) / 3.0;
        let overlay_gray = premultiplied.iter().sum::<f32>() / 3.0;
        let overlap = [overlay_gray + world_gray * (1.0 - alpha); 3];
        sprites
            .set_groups(&[
                SpriteGroup2d {
                    draws: &[world_draw, translucent_draw],
                    grayscale: 1.0,
                },
                SpriteGroup2d {
                    draws: &[banner_draw],
                    grayscale: 0.0,
                },
            ])
            .unwrap();
        let pixels = read(&mut sprites, None, black);
        check(pixel(&pixels, 16, 32), rgba(overlap), "overlap grayscale");
        check(
            pixel(&pixels, 48, 32),
            rgba([0.1, 0.8, 0.9]),
            "banner color",
        );

        let cell = SpriteDraw2d {
            sprite: Sprite2d {
                image: sheet,
                tint: [0.8, 0.6, 0.9],
                ..base
            },
            region: Some(PixelRect {
                origin: [1, 1],
                size: [1, 1],
            }),
        };
        sprites
            .set_groups(&[SpriteGroup2d {
                draws: &[cell],
                grayscale: 0.5,
            }])
            .unwrap();
        let pixels = read(&mut sprites, None, black);
        let cell_rgb =
            std::array::from_fn(|index| linear_rgb([30, 180, 70])[index] * [0.8, 0.6, 0.9][index]);
        check(
            pixel(&pixels, 32, 32),
            rgba(grayscale(cell_rgb, 0.5)),
            "region grayscale",
        );

        sprites
            .set_groups(&[
                SpriteGroup2d {
                    draws: &[],
                    grayscale: 0.25,
                },
                SpriteGroup2d {
                    draws: &[world_draw],
                    grayscale: 1.0,
                },
            ])
            .unwrap();
        let pixels = read(
            &mut sprites,
            Some(PixelRect {
                origin: [32, 0],
                size: [32, 64],
            }),
            black,
        );
        check(pixel(&pixels, 16, 32), [0, 0, 0, 255], "clipped outside");
        check(
            pixel(&pixels, 48, 32),
            rgba([world_gray; 3]),
            "clipped inside",
        );

        let old_draw = SpriteDraw2d {
            sprite: Sprite2d {
                image: old_image,
                ..base
            },
            region: None,
        };
        sprites.set_draws(&[old_draw]).unwrap();
        let pixels = read(&mut sprites, None, black);
        check(
            pixel(&pixels, 32, 32),
            rgba(linear_rgb([40, 200, 120])),
            "old draw list",
        );
        sprites
            .set(&[Sprite2d {
                image: old_image,
                ..base
            }])
            .unwrap();
        let pixels = read(&mut sprites, None, black);
        check(
            pixel(&pixels, 32, 32),
            rgba(linear_rgb([40, 200, 120])),
            "old sprite list",
        );
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn samples_collider_overlays_with_order_clip_and_existing_aids() {
        use crate::ColliderOverlay2d;

        let (device, queue) = test_device();
        let clear = wgpu::Color {
            r: 0.1,
            g: 0.2,
            b: 0.3,
            a: 1.0,
        };
        let check = |actual: [u8; 4], expected: [u8; 4], label: &str| {
            assert!(
                actual
                    .into_iter()
                    .zip(expected)
                    .all(|(a, b)| a.abs_diff(b) <= 2),
                "{label}: expected {expected:?}, read {actual:?}"
            );
        };
        let render = |draw: &mut VertexColorDraw,
                      colliders: &mut ColliderOverlay2dDraw,
                      guides: Option<&mut VertexColorDraw>,
                      inspection: Option<&mut InspectionDraw>,
                      clip: Option<PixelRect>,
                      clear: wgpu::Color| {
            read_target_pixels(
                &device,
                &queue,
                draw,
                Layers {
                    colliders: Some(colliders),
                    guides,
                    inspection,
                    clip,
                    ..Default::default()
                },
                wgpu::TextureFormat::Rgba8Unorm,
                clear,
            )
        };

        // An empty overlay list leaves only the clear color.
        let mut draw = VertexColorDraw::default();
        let mut colliders = ColliderOverlay2dDraw::default();
        let empty = render(&mut draw, &mut colliders, None, None, None, clear);
        let background = [26, 51, 77, 255];
        for y in 0..64 {
            for x in 0..64 {
                check(pixel(&empty, x, y), background, "empty view");
            }
        }

        // Two translucent disks blend premultiplied in list order.
        let red = [1.0, 0.0, 0.0, 0.5];
        let blue = [0.0, 0.0, 1.0, 0.5];
        let left = ColliderOverlay2d::Circle {
            center: [-0.25, 0.0],
            radius: 0.35,
            color: red,
        };
        let right = ColliderOverlay2d::Circle {
            center: [0.25, 0.0],
            radius: 0.35,
            color: blue,
        };
        colliders
            .set(Transform2d::IDENTITY, &[left, right])
            .unwrap();
        let forward = render(&mut draw, &mut colliders, None, None, None, clear);
        check(pixel(&forward, 18, 32), [140, 26, 38, 255], "left interior");
        check(
            pixel(&forward, 46, 32),
            [13, 26, 166, 255],
            "right interior",
        );
        check(pixel(&forward, 32, 32), [70, 13, 146, 255], "red then blue");
        colliders
            .set(Transform2d::IDENTITY, &[right, left])
            .unwrap();
        let reverse = render(&mut draw, &mut colliders, None, None, None, clear);
        check(pixel(&reverse, 32, 32), [134, 13, 83, 255], "blue then red");
        check(
            pixel(&reverse, 18, 32),
            [140, 26, 38, 255],
            "left interior again",
        );
        check(pixel(&reverse, 6, 6), background, "outside disks");

        // The bounds aid draws four thin edges and never fills or crosses the interior.
        let green = [0.0, 1.0, 0.0, 1.0];
        colliders
            .set(
                Transform2d::IDENTITY,
                &[ColliderOverlay2d::Bounds {
                    center: [0.0, 0.0],
                    size: [0.5, 0.25],
                    color: green,
                }],
            )
            .unwrap();
        let black = wgpu::Color::BLACK;
        let bounds = render(&mut draw, &mut colliders, None, None, None, black);
        let green_pixel = [0, 255, 0, 255];
        let black_pixel = [0, 0, 0, 255];
        let near = |x: usize, y: usize, color: [u8; 4]| {
            (x.saturating_sub(2)..=x + 2)
                .any(|x| (y.saturating_sub(2)..=y + 2).any(|y| pixel(&bounds, x, y) == color))
        };
        assert!(near(24, 32, green_pixel), "left edge");
        assert!(near(40, 32, green_pixel), "right edge");
        assert!(near(32, 28, green_pixel), "top edge");
        assert!(near(32, 36, green_pixel), "bottom edge");
        for y in 30..=34 {
            for x in 26..=38 {
                assert_eq!(
                    pixel(&bounds, x, y),
                    black_pixel,
                    "bounds interior at ({x}, {y})"
                );
            }
        }
        assert_eq!(pixel(&bounds, 6, 6), black_pixel, "outside bounds");
        assert_eq!(pixel(&bounds, 32, 32), black_pixel, "bounds center");

        // Scene clipping hides the left half of an overlay; existing grid, axes and
        // guides keep their order and scissor behavior around the overlays.
        let mut inspection = InspectionDraw::default();
        inspection
            .set(
                Inspection2d::default()
                    .with_axes(false, true, 0.5)
                    .with_grid(Some(Grid2d::new(0.75, 0.25)))
                    .with_world_to_clip(Transform2d::IDENTITY),
            )
            .unwrap();
        let mut guide = VertexColorDraw::default();
        guide.set_indexed_mesh(
            IndexedMesh::rectangle(
                0.12,
                0.12,
                [[0.0, 0.0, 1.0]; 4],
                QuadDiagonal::TopLeftToBottomRight,
            )
            .unwrap(),
        );
        guide
            .set_transform_2d(Transform2d::from_translation([-0.9, 0.9]))
            .unwrap();
        colliders
            .set(
                Transform2d::IDENTITY,
                &[ColliderOverlay2d::Circle {
                    center: [0.0, 0.0],
                    radius: 0.45,
                    color: [0.0, 1.0, 1.0, 1.0],
                }],
            )
            .unwrap();
        let clip = Some(PixelRect {
            origin: [32, 0],
            size: [32, 64],
        });
        let scene = render(
            &mut draw,
            &mut colliders,
            Some(&mut guide),
            Some(&mut inspection),
            clip,
            black,
        );
        check(pixel(&scene, 20, 32), black_pixel, "overlay outside clip");
        check(pixel(&scene, 60, 8), black_pixel, "clip outside overlay");
        let cyan = [0, 255, 255, 255];
        check(pixel(&scene, 36, 25), cyan, "overlay inside clip");
        // The opaque disk covers the white grid beneath it at x = 40, y = 28.
        assert!(
            (39..=41).any(|x| (27..=29).any(|y| pixel(&scene, x, y) == cyan)),
            "overlay above grid"
        );
        assert!(
            (39..=41).all(|x| (27..=29).all(|y| pixel(&scene, x, y) != [255; 4])),
            "grid does not draw above overlay"
        );
        // A grid line outside the disk remains visible within the clip.
        assert!(
            (46..=50).any(|x| (14..=18).any(|y| pixel(&scene, x, y) == [255; 4])),
            "grid remains visible"
        );
        // World X axis draws red over the cyan disk after the overlay.
        assert!(
            (36..=44).any(|x| {
                (29..=34).any(|y| {
                    let value = pixel(&scene, x, y);
                    value[0] > 240 && value[2] < 10
                })
            }),
            "axis draws above overlay"
        );
        // The clip-space guide still draws blue outside the scene clip.
        check(pixel(&scene, 3, 3), [0, 0, 255, 255], "guide outside clip");
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn samples_virtual_gamepad_with_board_clip_order_and_existing_layers() {
        use crate::{ColliderOverlay2d, TouchInputEvent};

        let (device, queue) = test_device();
        let check = |actual: [u8; 4], expected: [u8; 4], label: &str| {
            assert!(
                actual
                    .into_iter()
                    .zip(expected)
                    .all(|(a, b)| a.abs_diff(b) <= 2),
                "{label}: expected {expected:?}, read {actual:?}"
            );
        };
        let color = |value: [f32; 4]| {
            [
                (value[0] * 255.0).round() as u8,
                (value[1] * 255.0).round() as u8,
                (value[2] * 255.0).round() as u8,
                (value[3] * 255.0).round() as u8,
            ]
        };
        let config = VirtualGamepadConfig {
            board_size: [64.0, 32.0],
            joystick_center: [16.0, 16.0],
            joystick_radius: 10.0,
            knob_radius: 4.0,
            dead_zone: 2.0,
            button_center: [48.0, 16.0],
            button_radius: 8.0,
            palette: VirtualGamepadPalette {
                base: [0.2, 0.4, 0.6, 1.0],
                knob: [0.8, 0.8, 0.8, 1.0],
                knob_active: [1.0, 0.0, 0.0, 1.0],
                button: [0.0, 0.8, 0.0, 1.0],
                button_active: [1.0, 0.8, 0.0, 1.0],
            },
        };
        let base = color(config.palette.base);
        let knob = color(config.palette.knob);
        let knob_active = color(config.palette.knob_active);
        let button = color(config.palette.button);
        let button_active = color(config.palette.button_active);
        let black = [0, 0, 0, 255];
        let red = [255, 0, 0, 255];
        let green = [0, 255, 0, 255];
        let blue = [0, 0, 255, 255];
        let render = |draw: &mut VertexColorDraw,
                      colliders: Option<&mut ColliderOverlay2dDraw>,
                      guides: Option<&mut VertexColorDraw>,
                      gamepad: Option<&mut VirtualGamepad>,
                      clip: Option<PixelRect>| {
            read_target_pixels(
                &device,
                &queue,
                draw,
                Layers {
                    colliders,
                    guides,
                    gamepad,
                    clip,
                    ..Default::default()
                },
                wgpu::TextureFormat::Rgba8Unorm,
                wgpu::Color::BLACK,
            )
        };

        // A view without application geometry still draws the fitted board at rest.
        // Board 64 x 32 inside 64 x 64 maps logical Y to drawable Y + 16.
        let mut empty = VertexColorDraw::default();
        let mut gamepad = VirtualGamepad::default();
        gamepad.set_config(Some(config)).unwrap();
        let idle = render(&mut empty, None, None, Some(&mut gamepad), None);
        check(pixel(&idle, 16, 32), knob, "idle knob above base");
        check(pixel(&idle, 16, 40), base, "idle base outside knob");
        check(pixel(&idle, 48, 32), button, "idle button");
        check(pixel(&idle, 32, 32), black, "between controls");
        check(pixel(&idle, 32, 8), black, "letterbox above board");
        check(pixel(&idle, 32, 56), black, "letterbox below board");

        // Both controls active: the knob moves right and changes color, the button changes color.
        assert_eq!(
            gamepad.update(
                &[
                    TouchInputEvent::Start {
                        id: 1,
                        position: [26.0, 32.0],
                    },
                    TouchInputEvent::Start {
                        id: 2,
                        position: [48.0, 32.0],
                    },
                ],
                [64, 64],
            ),
            VirtualGamepadState {
                direction: [1.0, 0.0],
                button_down: true,
            }
        );
        let active = render(&mut empty, None, None, Some(&mut gamepad), None);
        check(pixel(&active, 22, 32), knob_active, "active moved knob");
        check(pixel(&active, 16, 32), base, "base where idle knob was");
        check(pixel(&active, 16, 40), base, "base remains outside knob");
        check(pixel(&active, 48, 32), button_active, "active button");

        // Hiding removes the gamepad completely; showing restores the neutral pose.
        gamepad.set_visible(false);
        let hidden = render(&mut empty, None, None, Some(&mut gamepad), None);
        let baseline = render(&mut empty, None, None, None, None);
        assert_eq!(hidden, baseline);
        gamepad.set_visible(true);
        let shown = render(&mut empty, None, None, Some(&mut gamepad), None);
        check(pixel(&shown, 16, 32), knob, "shown neutral knob");
        check(pixel(&shown, 48, 32), button, "shown neutral button");

        // Scene, collider aid and guide coexist; the board has its own clip and draws last.
        let mut scene = VertexColorDraw::default();
        scene.set_indexed_mesh(
            IndexedMesh::rectangle(
                2.0,
                2.0,
                [[1.0, 0.0, 0.0]; 4],
                QuadDiagonal::TopLeftToBottomRight,
            )
            .unwrap(),
        );
        let mut colliders = ColliderOverlay2dDraw::default();
        colliders
            .set(
                Transform2d::IDENTITY,
                &[ColliderOverlay2d::Circle {
                    center: [-0.5, 0.75],
                    radius: 0.2,
                    color: [0.0, 1.0, 0.0, 1.0],
                }],
            )
            .unwrap();
        let mut guide = VertexColorDraw::default();
        guide.set_indexed_mesh(
            IndexedMesh::rectangle(
                0.75,
                0.2,
                [[0.0, 0.0, 1.0]; 4],
                QuadDiagonal::TopLeftToBottomRight,
            )
            .unwrap(),
        );
        guide
            .set_transform_2d(Transform2d::from_translation([0.5, 0.0]))
            .unwrap();
        gamepad.update(
            &[
                TouchInputEvent::Start {
                    id: 3,
                    position: [26.0, 32.0],
                },
                TouchInputEvent::Start {
                    id: 4,
                    position: [48.0, 32.0],
                },
            ],
            [64, 64],
        );
        let clip = Some(PixelRect {
            origin: [0, 0],
            size: [32, 64],
        });
        let composed = render(
            &mut scene,
            Some(&mut colliders),
            Some(&mut guide),
            Some(&mut gamepad),
            clip,
        );
        check(pixel(&composed, 16, 8), green, "collider above scene clip");
        check(pixel(&composed, 8, 56), red, "scene inside left clip");
        check(
            pixel(&composed, 48, 8),
            black,
            "scene clip and board exclude",
        );
        check(
            pixel(&composed, 48, 32),
            button_active,
            "gamepad above guide",
        );
        check(pixel(&composed, 58, 32), blue, "guide beside button");
        check(
            pixel(&composed, 22, 32),
            knob_active,
            "active knob above scene",
        );
        check(
            pixel(&composed, 16, 32),
            base,
            "base above scene and colliders",
        );
        check(
            pixel(&composed, 16, 40),
            base,
            "base outside knob above scene",
        );

        gamepad.set_visible(false);
        let composed_hidden = render(
            &mut scene,
            Some(&mut colliders),
            Some(&mut guide),
            Some(&mut gamepad),
            clip,
        );
        let composed_baseline = render(
            &mut scene,
            Some(&mut colliders),
            Some(&mut guide),
            None,
            clip,
        );
        assert_eq!(composed_hidden, composed_baseline);
    }

    #[test]
    #[ignore = "requires a native graphics adapter and the teaching chart from the checkout"]
    fn samples_the_texture_chart_and_preserves_rgb_replacement() {
        use crate::{TextureAddress, TextureColorSpace, TextureFilter, TexturedVertex};

        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        let mut guide = VertexColorDraw::default();
        guide.set_indexed_mesh(
            IndexedMesh::rectangle(
                0.15,
                0.15,
                [[0.0, 0.0, 1.0]; 4],
                QuadDiagonal::TopLeftToBottomRight,
            )
            .unwrap(),
        );
        guide
            .set_transform_2d(Transform2d::from_translation([0.75, -0.75]))
            .unwrap();
        let chart = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../demos/shared/textures/texture-sampling.png");
        let chart = std::fs::read(chart).unwrap();
        let mesh = TexturedMesh::from_parts(
            [
                TexturedVertex {
                    position: [-1.0, 1.0],
                    uv: [0.0, 0.0],
                },
                TexturedVertex {
                    position: [-1.0, -1.0],
                    uv: [0.0, 1.0],
                },
                TexturedVertex {
                    position: [1.0, -1.0],
                    uv: [1.0, 1.0],
                },
                TexturedVertex {
                    position: [1.0, 1.0],
                    uv: [1.0, 0.0],
                },
            ],
            [0, 1, 2, 0, 2, 3],
        )
        .unwrap();
        let rgb = IndexedMesh::rectangle(
            2.0,
            2.0,
            [[1.0, 0.0, 1.0]; 4],
            QuadDiagonal::TopLeftToBottomRight,
        )
        .unwrap();
        let mut render = |draw: &mut VertexColorDraw, x, y| {
            let pixels = read_target_pixels(
                &device,
                &queue,
                draw,
                Layers {
                    guides: Some(&mut guide),
                    ..Default::default()
                },
                wgpu::TextureFormat::Rgba8UnormSrgb,
                wgpu::Color::BLACK,
            );
            pixel(&pixels, x, y)
        };
        draw.set_indexed_mesh(rgb.clone());
        assert_eq!(render(&mut draw, 7, 7), [255, 0, 255, 255]);
        let superseded = draw.begin_texture_load(mesh.clone());
        let current = draw.begin_texture_load(mesh.clone());
        assert_eq!(render(&mut draw, 7, 7), [255, 0, 255, 255]);
        assert!(
            draw.finish_texture_load(&device, &queue, current, TextureImage::decode(&chart))
                .unwrap()
        );
        assert!(
            !draw
                .finish_texture_load(&device, &queue, superseded, TextureImage::decode(b"bad"))
                .unwrap()
        );
        assert_eq!(render(&mut draw, 7, 7), [247, 72, 78, 255]);
        assert_eq!(render(&mut draw, 47, 13), [96, 230, 116, 255]);
        assert_eq!(render(&mut draw, 51, 51), [255, 217, 64, 255]);
        assert_eq!(render(&mut draw, 7, 55), [77, 156, 255, 255]);
        assert_eq!(render(&mut draw, 55, 55), [0, 0, 255, 255]);
        assert_eq!(render(&mut draw, 31, 31), [128, 128, 128, 255]);
        draw.texture_settings.color_space = TextureColorSpace::Linear;
        let linear = render(&mut draw, 31, 31);
        assert!(
            linear[..3].iter().all(|&value| value.abs_diff(188) <= 1),
            "{linear:?}"
        );
        draw.texture_settings.color_space = TextureColorSpace::Srgb;
        assert_eq!(render(&mut draw, 24, 44), [235, 235, 235, 255]);
        draw.texture_settings.sampling.filter = TextureFilter::Linear;
        let filtered = render(&mut draw, 24, 44);
        assert!((160..220).contains(&filtered[0]), "{filtered:?}");
        draw.texture_settings.sampling.filter = TextureFilter::Nearest;
        draw.texture_settings.set_uv_scale([0.0; 2]).unwrap();
        assert_eq!(render(&mut draw, 35, 35), [160, 172, 192, 255]);
        draw.texture_settings.set_uv_scale([2.0; 2]).unwrap();
        assert_eq!(render(&mut draw, 35, 35), [246, 219, 132, 255]);
        draw.texture_settings.sampling.address = TextureAddress::Repeat;
        let failed = draw.begin_texture_load(mesh.clone());
        assert!(
            draw.finish_texture_load(&device, &queue, failed, TextureImage::decode(b"bad"))
                .is_err()
        );
        assert_eq!(render(&mut draw, 35, 35), [247, 72, 78, 255]);
        let canceled = draw.begin_texture_load(mesh);
        draw.set_indexed_mesh(rgb);
        assert!(
            !draw
                .finish_texture_load(&device, &queue, canceled, TextureImage::decode(&chart))
                .unwrap()
        );
        assert_eq!(render(&mut draw, 35, 35), [255, 0, 255, 255]);
    }

    #[cfg(feature = "controls")]
    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_controls_after_clipped_geometry_in_srgb() {
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        draw.set_indexed_mesh(
            IndexedMesh::quad([[0.2, 0.4, 0.6]; 4], QuadDiagonal::TopLeftToBottomRight).unwrap(),
        );
        let panel = crate::ControlPanel::new("Inspector".into(), Vec::new()).unwrap();
        let mut controls = crate::controls::ControlDraw::new(panel);
        let clip = Some(PixelRect {
            origin: [30, 0],
            size: [34, 64],
        });
        let format = wgpu::TextureFormat::Rgba8UnormSrgb;
        let scene = read_target_pixels(
            &device,
            &queue,
            &mut draw,
            Layers {
                clip,
                ..Default::default()
            },
            format,
            wgpu::Color::BLACK,
        );
        let composite = read_target_pixels(
            &device,
            &queue,
            &mut draw,
            Layers {
                clip,
                controls: Some(&mut controls),
                ..Default::default()
            },
            format,
            wgpu::Color::BLACK,
        );
        assert_eq!(pixel(&scene, 14, 22), [0, 0, 0, 255]);
        assert_ne!(
            pixel(&composite, 14, 22),
            pixel(&scene, 14, 22),
            "panel draws outside the scene clip"
        );
        assert_ne!(
            pixel(&composite, 40, 22),
            pixel(&scene, 40, 22),
            "panel draws above geometry"
        );
        assert_eq!(
            pixel(&composite, 40, 61),
            pixel(&scene, 40, 61),
            "overlay loads the scene color"
        );
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn orthographic_fit_keeps_a_circle_round_and_clips_the_scene() {
        let (device, queue) = test_device();
        let frame = Camera2d::new([600.0, 900.0], [0.0; 2], 1.0)
            .unwrap()
            .frame([64, 64])
            .unwrap()
            .unwrap();
        let mut draw = VertexColorDraw::default();
        draw.set_indexed_mesh(IndexedMesh::circle(112.5, 0.0, 64, [1.0, 0.0, 0.0]).unwrap());
        let mut render = |x| {
            draw.set_transform_2d(
                Transform2d::from_translation([x, 0.0]).then(frame.world_to_clip()),
            )
            .unwrap();
            read_target_pixels(
                &device,
                &queue,
                &mut draw,
                Layers {
                    clip: Some(frame.clip_rect()),
                    ..Default::default()
                },
                wgpu::TextureFormat::Rgba8Unorm,
                wgpu::Color::BLACK,
            )
        };

        let red = [255, 0, 0, 255];
        let black = [0, 0, 0, 255];
        let centered = render(0.0);
        let horizontal: Vec<_> = (0..64)
            .filter(|&x| pixel(&centered, x, 32) == red)
            .collect();
        let vertical: Vec<_> = (0..64)
            .filter(|&y| pixel(&centered, 32, y) == red)
            .collect();
        assert_eq!(horizontal, (24..40).collect::<Vec<_>>());
        assert_eq!(vertical, horizontal);
        let crossed = render(-300.0);
        assert_eq!(pixel(&crossed, 10, 32), black);
        assert_eq!(pixel(&crossed, 11, 32), red);
        assert_eq!(pixel(&crossed, 18, 32), red);
        assert_eq!(pixel(&crossed, 19, 32), black);
        assert_eq!(pixel(&crossed, 53, 32), black);
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_fixed_world_inspection_and_axes_attached_to_the_main_geometry() {
        let (device, queue) = test_device();
        let world = Transform2d::from_columns([[0.5, 0.0], [0.0, 1.0], [1.0 / 64.0, -1.0 / 64.0]]);
        let mut inspection = InspectionDraw::default();
        inspection
            .set(
                Inspection2d::default()
                    .with_axes(true, true, 0.5)
                    .with_grid(Some(Grid2d::new(1.0, 0.5)))
                    .with_world_to_clip(world),
            )
            .unwrap();
        let mut draw = VertexColorDraw::default();
        draw.set_indexed_mesh(
            IndexedMesh::rectangle(
                0.5,
                0.5,
                [[0.0, 0.0, 1.0]; 4],
                QuadDiagonal::TopLeftToBottomRight,
            )
            .unwrap(),
        );
        let mut render = |pose: Transform2d| {
            draw.set_transform_2d(pose.then(world)).unwrap();
            read_target_pixels(
                &device,
                &queue,
                &mut draw,
                Layers {
                    inspection: Some(&mut inspection),
                    ..Default::default()
                },
                wgpu::TextureFormat::Rgba8Unorm,
                wgpu::Color::BLACK,
            )
        };

        let before = render(Transform2d::from_translation([0.5, -0.25]));
        let after = render(Transform2d::from_columns([
            [0.0, 1.0],
            [-1.0, 0.0],
            [1.0, 0.25],
        ]));
        let white = [255; 4];
        let red = [255, 0, 0, 255];
        let green = [0, 255, 0, 255];
        let blue = [0, 0, 255, 255];
        for pixels in [&before, &after] {
            assert_eq!(pixel(pixels, 24, 24), white);
            assert_eq!(pixel(pixels, 36, 32), red);
            assert_eq!(pixel(pixels, 32, 24), green);
        }
        // The first pose covers a grid line. The second exposes it again.
        assert_eq!(pixel(&before, 40, 43), blue);
        assert_eq!(pixel(&after, 40, 43), white);
        // Local X starts horizontal and becomes vertical at the new pose.
        assert_eq!(pixel(&before, 42, 40), red);
        assert_eq!(pixel(&after, 42, 40), [0, 0, 0, 255]);
        assert_eq!(pixel(&after, 48, 18), red);
        assert_eq!(pixel(&after, 46, 24), green);
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn encodes_linear_clear_and_interpolated_color_through_an_srgb_view() {
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        let vertices = [
            TriangleVertex {
                position: [0.0, 31.0 / 64.0],
                color: [0.5, 0.0, 0.0],
            },
            TriangleVertex {
                position: [-0.65, -33.0 / 64.0],
                color: [0.0; 3],
            },
            TriangleVertex {
                position: [0.65, -33.0 / 64.0],
                color: [0.0; 3],
            },
        ];
        draw.set_triangle(Triangle::from_vertices(vertices).unwrap());
        let frame = read_target_pixels(
            &device,
            &queue,
            &mut draw,
            Layers::default(),
            wgpu::TextureFormat::Rgba8UnormSrgb,
            wgpu::Color {
                r: 0.0,
                g: 0.25,
                b: 0.0,
                a: 0.5,
            },
        );

        // The center is halfway up the triangle. Both the interpolated red
        // and the clear green are 0.25 linear, or about 137 in 8-bit sRGB.
        for (actual, expected) in [
            (pixel(&frame, 32, 32), [137_u8, 0, 0, 255]),
            (pixel(&frame, 0, 0), [0, 137, 0, 128]),
        ] {
            assert!(
                actual
                    .into_iter()
                    .zip(expected)
                    .all(|(a, b)| a.abs_diff(b) <= 1),
                "expected {expected:?}, read {actual:?}"
            );
        }
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_four_placements_with_independent_transforms() {
        let (device, queue) = test_device();
        let mut shared = SharedDraws::default();
        let mut legacy = VertexColorDraw::default();
        let square =
            IndexedMesh::quad([[1.0, 0.0, 0.0]; 4], QuadDiagonal::TopLeftToBottomRight).unwrap();
        let rectangle = IndexedMesh::from_parts(
            square
                .vertices()
                .iter()
                .map(|vertex| TriangleVertex {
                    position: [vertex.position[0] / 3.0, vertex.position[1]],
                    color: [0.0, 1.0, 0.0],
                })
                .collect::<Vec<_>>(),
            square.indices(),
        )
        .unwrap();
        let red = shared.register_mesh(square).unwrap();
        let green = shared.register_mesh(rectangle).unwrap();
        let scale = Transform2d::from_columns([[0.28, 0.0], [0.0, 0.28], [0.0, 0.0]]);
        let top_left = shared
            .add_placement(red, scale.then(Transform2d::from_translation([-0.5, 0.5])))
            .unwrap();
        let top_right = shared
            .add_placement(red, scale.then(Transform2d::from_translation([0.5, 0.5])))
            .unwrap();
        let bottom_left = shared
            .add_placement(
                green,
                scale.then(Transform2d::from_translation([-0.5, -0.5])),
            )
            .unwrap();
        let bottom_right = shared
            .add_placement(
                green,
                scale.then(Transform2d::from_translation([0.5, -0.5])),
            )
            .unwrap();
        let first = render_pixels_with_scene(&device, &queue, &mut legacy, None, Some(&mut shared));

        let invalid = Transform2d::from_translation([f32::NAN, 0.0]);
        assert!(matches!(
            shared.set_placement_transform_2d(top_left, invalid),
            Err(ViewError::InvalidTransform2d)
        ));
        shared
            .set_placement_transform_2d(
                top_right,
                Transform2d::from_columns([[0.1, 0.0], [0.0, 0.1], [0.5, 0.5]]),
            )
            .unwrap();
        shared
            .set_placement_transform_2d(
                bottom_left,
                scale
                    .then(Transform2d::from_rotation(std::f32::consts::FRAC_PI_2))
                    .then(Transform2d::from_translation([-0.5, -0.5])),
            )
            .unwrap();
        shared
            .set_placement_transform_2d(
                bottom_right,
                Transform2d::from_columns([[0.28, 0.0], [0.32, 0.28], [0.5, -0.5]]),
            )
            .unwrap();
        let second =
            render_pixels_with_scene(&device, &queue, &mut legacy, None, Some(&mut shared));

        let red = [255, 0, 0, 255];
        let green = [0, 255, 0, 255];
        let black = [0, 0, 0, 255];
        for (x, y, color) in [
            (16, 16, red),
            (48, 16, red),
            (16, 48, green),
            (48, 48, green),
        ] {
            assert_eq!(pixel(&first, x, y), color);
            assert_eq!(pixel(&second, x, y), color);
        }
        for y in 0..32 {
            let row = y * 256..y * 256 + 128;
            assert_eq!(first[row.clone()], second[row]);
        }
        for (x, y, before, after) in [
            (53, 16, red, black),
            (21, 48, black, green),
            (53, 43, black, green),
        ] {
            assert_eq!(pixel(&first, x, y), before);
            assert_eq!(pixel(&second, x, y), after);
        }
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn draws_filled_guides_independently_of_the_geometry_transform_and_display() {
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        let vertices = [
            [-0.125, 0.125],
            [-0.125, -0.125],
            [0.125, -0.125],
            [0.125, 0.125],
        ]
        .map(|position| TriangleVertex {
            position,
            color: [1.0, 0.0, 0.0],
        });
        draw.set_indexed_mesh(IndexedMesh::from_parts(vertices, [0, 1, 2, 0, 2, 3]).unwrap());
        draw.set_transform_2d(Transform2d::from_translation([0.45, 0.0]))
            .unwrap();
        let mut guides = VertexColorDraw::default();
        guides.set_indexed_mesh(IndexedMesh::circle(0.25, 0.125, 24, [0.5; 3]).unwrap());
        let filled = render_pixels_with_guides(&device, &queue, &mut draw, Some(&mut guides));
        draw.display = TriangleDisplay::Lines;
        let lines = render_pixels_with_guides(&device, &queue, &mut draw, Some(&mut guides));
        for frame in [&filled, &lines] {
            assert_eq!(pixel(frame, 32, 32), [0, 0, 0, 255]);
            assert_eq!(pixel(frame, 38, 32), [128, 128, 128, 255]);
        }
        assert_eq!(pixel(&filled, 48, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&lines, 48, 32), [0, 0, 0, 255]);

        guides.display = TriangleDisplay::Lines;
        let all_lines = render_pixels_with_guides(&device, &queue, &mut draw, Some(&mut guides));
        assert!(!all_lines.as_chunks::<4>().0.contains(&[128, 128, 128, 255]));
        assert!((37..=40).any(|x| (30..=33).any(|y| pixel(&all_lines, x, y) == [255; 4])));
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_the_planar_ring_closing_sector_and_preserves_its_hole() {
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        let red = [255, 0, 0, 255];
        let black = [0, 0, 0, 255];
        draw.set_indexed_mesh(IndexedMesh::circle(0.75, 0.375, 3, [1.0, 0.0, 0.0]).unwrap());
        let filled = render_pixels(&device, &queue, &mut draw);
        // This interior sample is below +X, inside the final sector of the triangular ring.
        assert_eq!(pixel(&filled, 41, 36), red);
        assert_eq!(pixel(&filled, 32, 32), black);
        draw.display = TriangleDisplay::Lines;
        let lines = render_pixels(&device, &queue, &mut draw);
        assert_eq!(pixel(&lines, 32, 32), black);
        assert!(!lines.as_chunks::<4>().0.contains(&red));
        assert!((45..54).any(|x| (31..=32).any(|y| pixel(&lines, x, y) == [255; 4])));

        draw.display = TriangleDisplay::Fill;
        draw.set_indexed_mesh(IndexedMesh::circle(0.75, 0.375, 12, [1.0, 0.0, 0.0]).unwrap());
        let finer = render_pixels(&device, &queue, &mut draw);
        assert_eq!(pixel(&finer, 41, 36), black);
        assert_eq!(pixel(&finer, 50, 36), red);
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

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn renders_both_pivot_orders_and_preserves_the_frame_on_invalid_transform() {
        let (device, queue) = test_device();
        let mut draw = VertexColorDraw::default();
        let vertices = [
            [-0.125, 0.125],
            [-0.125, -0.125],
            [0.125, -0.125],
            [0.125, 0.125],
        ]
        .map(|position| TriangleVertex {
            position,
            color: [1.0, 0.0, 0.0],
        });
        draw.set_indexed_mesh(IndexedMesh::from_parts(vertices, [0, 1, 2, 0, 2, 3]).unwrap());

        let translate = Transform2d::from_translation([0.35, 0.0]);
        let rotate = Transform2d::from_rotation(std::f32::consts::FRAC_PI_2);
        let red = [255, 0, 0, 255];
        let black = [0, 0, 0, 255];
        // The sampled centers are independently specified in the 64 × 64 target.
        for (pose, (x, y), (other_x, other_y)) in [
            (Transform2d::IDENTITY, (32, 32), (43, 32)),
            (rotate.then(translate), (43, 32), (32, 20)),
            (translate.then(rotate), (32, 20), (43, 32)),
        ] {
            draw.set_transform_2d(pose).unwrap();
            draw.display = TriangleDisplay::Fill;
            let fill = render_pixels(&device, &queue, &mut draw);
            assert_eq!(pixel(&fill, x + 1, y), red);
            assert_eq!(pixel(&fill, other_x, other_y), black);

            draw.display = TriangleDisplay::Overlay;
            let overlay = render_pixels(&device, &queue, &mut draw);
            assert!((x + 3..=x + 5).any(|edge_x| pixel(&overlay, edge_x, y) == [255; 4]));
            assert_eq!(pixel(&overlay, other_x, other_y), black);
            assert!(matches!(
                draw.set_transform_2d(Transform2d::from_translation([f32::NAN, 0.0])),
                Err(ViewError::InvalidTransform2d)
            ));
            assert_eq!(render_pixels(&device, &queue, &mut draw), overlay);
        }
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn samples_two_texture_pairs_with_split_blend_filters_and_safe_replacement() {
        use crate::{
            Sprite2d, SpriteAlpha, TextureAddress, TextureFilter, TexturePairParameters,
            TextureSampling, TextureSlot, TexturedVertex, sprites::Sprites,
        };

        let (device, queue) = test_device();
        let mesh = TexturedMesh::from_parts(
            [
                TexturedVertex {
                    position: [-1.0, 1.0],
                    uv: [0.0, 0.0],
                },
                TexturedVertex {
                    position: [-1.0, -1.0],
                    uv: [0.0, 1.0],
                },
                TexturedVertex {
                    position: [1.0, -1.0],
                    uv: [1.0, 1.0],
                },
                TexturedVertex {
                    position: [1.0, 1.0],
                    uv: [1.0, 0.0],
                },
            ],
            [0, 1, 2, 0, 2, 3],
        )
        .unwrap();
        let solid = |rgba: [u8; 4]| TextureImage::from_rgba_for_test([1, 1], rgba.to_vec());
        let red = || solid([255, 0, 0, 255]);
        let blue = || solid([0, 0, 255, 255]);
        let green = || solid([0, 255, 0, 255]);
        let limit = device.limits().max_texture_dimension_2d;
        let oversized =
            || TextureImage::from_rgba_for_test([limit + 1, 1], vec![0; (limit as usize + 1) * 4]);
        let mut draw = VertexColorDraw::default();
        let render = |draw: &mut VertexColorDraw| {
            read_target_pixels(
                &device,
                &queue,
                draw,
                Layers::default(),
                wgpu::TextureFormat::Rgba8UnormSrgb,
                wgpu::Color::BLACK,
            )
        };

        draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [red(), blue()])
            .unwrap();
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 32 })
            .unwrap();
        let split = render(&mut draw);
        assert_eq!(pixel(&split, 31, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&split, 32, 32), [0, 0, 255, 255]);
        assert_eq!(pixel(&split, 0, 0), [255, 0, 0, 255]);
        assert_eq!(pixel(&split, 63, 63), [0, 0, 255, 255]);

        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 33 })
            .unwrap();
        let moved = render(&mut draw);
        assert_eq!(pixel(&moved, 31, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&moved, 32, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&moved, 33, 32), [0, 0, 255, 255]);
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 0 })
            .unwrap();
        assert_eq!(pixel(&render(&mut draw), 0, 0), [0, 0, 255, 255]);
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 64 })
            .unwrap();
        assert_eq!(pixel(&render(&mut draw), 63, 63), [255, 0, 0, 255]);

        for (weight, expected) in [
            (0.0, [255, 0, 0, 255]),
            (0.25, [225, 0, 137, 255]),
            (0.5, [188, 0, 188, 255]),
            (1.0, [0, 0, 255, 255]),
        ] {
            draw.set_texture_pair_parameters(TexturePairParameters::Blend { weight })
                .unwrap();
            let actual = pixel(&render(&mut draw), 32, 32);
            assert!(
                actual
                    .into_iter()
                    .zip(expected)
                    .all(|(a, b)| a.abs_diff(b) <= 2),
                "weight {weight}: expected {expected:?}, read {actual:?}"
            );
        }

        let pattern_a =
            TextureImage::from_rgba_for_test([2, 1], vec![255, 0, 0, 255, 255, 255, 0, 255]);
        let pattern_b =
            TextureImage::from_rgba_for_test([2, 1], vec![0, 0, 255, 255, 0, 255, 255, 255]);
        let sampling = |filter| TextureSampling {
            address: TextureAddress::Clamp,
            filter,
        };
        draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [pattern_a, pattern_b])
            .unwrap();
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 32 })
            .unwrap();
        draw.set_texture_pair_sampling(TextureSlot::A, sampling(TextureFilter::Nearest));
        draw.set_texture_pair_sampling(TextureSlot::B, sampling(TextureFilter::Nearest));
        let nearest = render(&mut draw);
        assert_eq!(pixel(&nearest, 28, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&nearest, 36, 32), [0, 255, 255, 255]);

        draw.set_texture_pair_sampling(TextureSlot::A, sampling(TextureFilter::Linear));
        let a_linear = render(&mut draw);
        assert_ne!(pixel(&a_linear, 28, 32), pixel(&nearest, 28, 32));
        assert_eq!(pixel(&a_linear, 36, 32), pixel(&nearest, 36, 32));

        draw.set_texture_pair_sampling(TextureSlot::B, sampling(TextureFilter::Linear));
        let both_linear = render(&mut draw);
        assert_eq!(pixel(&both_linear, 28, 32), pixel(&a_linear, 28, 32));
        assert_ne!(pixel(&both_linear, 36, 32), pixel(&nearest, 36, 32));

        draw.set_texture_pair_parameters(TexturePairParameters::Blend { weight: 1.0 })
            .unwrap();
        let b_only_linear_a = render(&mut draw);
        draw.set_texture_pair_sampling(TextureSlot::A, sampling(TextureFilter::Nearest));
        assert_eq!(render(&mut draw), b_only_linear_a);

        draw.set_texture_pair_parameters(TexturePairParameters::Blend { weight: 0.0 })
            .unwrap();
        let a_only_linear_b = render(&mut draw);
        draw.set_texture_pair_sampling(TextureSlot::B, sampling(TextureFilter::Nearest));
        assert_eq!(render(&mut draw), a_only_linear_b);

        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 32 })
            .unwrap();
        let accepted = render(&mut draw);
        for weight in [f32::NAN, f32::INFINITY, -0.1, 1.1] {
            assert!(matches!(
                draw.set_texture_pair_parameters(TexturePairParameters::Blend { weight }),
                Err(ViewError::InvalidTexturePairParameters)
            ));
            assert_eq!(render(&mut draw), accepted);
        }
        assert!(matches!(
            draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [oversized(), blue()]),
            Err(ViewError::InvalidTexture(_))
        ));
        assert_eq!(render(&mut draw), accepted);
        assert!(matches!(
            draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [red(), oversized()]),
            Err(ViewError::InvalidTexture(_))
        ));
        assert_eq!(render(&mut draw), accepted);

        let pending = draw.begin_texture_load(mesh.clone());
        assert!(matches!(
            draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [red(), oversized()]),
            Err(ViewError::InvalidTexture(_))
        ));
        assert!(
            draw.finish_texture_load(&device, &queue, pending, Ok(green()))
                .unwrap()
        );
        assert_eq!(pixel(&render(&mut draw), 32, 32), [0, 255, 0, 255]);

        draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [red(), blue()])
            .unwrap();
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 32 })
            .unwrap();
        let canceled = draw.begin_texture_load(mesh.clone());
        draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [red(), blue()])
            .unwrap();
        assert!(
            !draw
                .finish_texture_load(&device, &queue, canceled, Ok(green()))
                .unwrap()
        );
        assert_eq!(pixel(&render(&mut draw), 31, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&render(&mut draw), 32, 32), [0, 0, 255, 255]);

        let mut sprites = Sprites::default();
        let image = sprites.register(green(), limit).unwrap();
        sprites
            .set(&[Sprite2d {
                image,
                transform: Transform2d::from_columns([[1.0, 0.0], [0.0, 2.0], [-0.5, 0.0]]),
                tint: [1.0; 3],
                flip_x: false,
                alpha: SpriteAlpha::Blend,
                filter: TextureFilter::Nearest,
            }])
            .unwrap();
        let overlaid = read_target_pixels(
            &device,
            &queue,
            &mut draw,
            Layers {
                sprites: Some(&mut sprites),
                ..Default::default()
            },
            wgpu::TextureFormat::Rgba8UnormSrgb,
            wgpu::Color::BLACK,
        );
        assert_eq!(pixel(&overlaid, 16, 32), [0, 255, 0, 255]);
        assert_eq!(pixel(&overlaid, 48, 32), [0, 0, 255, 255]);

        draw.set_indexed_mesh(
            IndexedMesh::quad([[0.0, 1.0, 0.0]; 4], QuadDiagonal::TopLeftToBottomRight).unwrap(),
        );
        assert_eq!(pixel(&render(&mut draw), 32, 32), [0, 255, 0, 255]);
        draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [red(), blue()])
            .unwrap();
        draw.set_textured_mesh(&device, &queue, mesh, solid([128, 128, 128, 255]))
            .unwrap();
        let simple = pixel(&render(&mut draw), 32, 32);
        assert!(
            simple[..3].iter().all(|&value| value.abs_diff(128) <= 1),
            "{simple:?}"
        );
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn samples_uv_distortion_with_linear_noise_and_fixed_coverage() {
        use crate::{
            TextureAddress, TextureFilter, TextureImage, TextureSampling, TextureSlot,
            TexturedVertex, UvDistortionParameters,
        };

        fn decode_srgb(byte: u8) -> f32 {
            let srgb = f32::from(byte) / 255.0;
            if srgb <= 0.04045 {
                srgb / 12.92
            } else {
                ((srgb + 0.055) / 1.055).powf(2.4)
            }
        }

        fn encode_srgb(value: f32) -> u8 {
            let value = value.clamp(0.0, 1.0);
            let encoded = if value <= 0.0031308 {
                value * 12.92
            } else {
                1.055 * value.powf(1.0 / 2.4) - 0.055
            };
            (encoded * 255.0).round() as u8
        }

        fn texel(image: &TextureImage, x: i64, y: i64) -> [u8; 4] {
            let [width, height] = image.size();
            let x = x.rem_euclid(i64::from(width)) as usize;
            let y = y.rem_euclid(i64::from(height)) as usize;
            let start = (y * width as usize + x) * 4;
            image.rgba()[start..start + 4].try_into().unwrap()
        }

        fn bilinear(image: &TextureImage, u: f32, v: f32, srgb: bool) -> [f32; 4] {
            let [width, height] = image.size();
            let x = u.rem_euclid(1.0) * width as f32 - 0.5;
            let y = v.rem_euclid(1.0) * height as f32 - 0.5;
            let x0 = x.floor();
            let y0 = y.floor();
            let tx = x - x0;
            let ty = y - y0;
            let (x0, y0) = (x0 as i64, y0 as i64);
            let samples = [
                (texel(image, x0, y0), (1.0 - tx) * (1.0 - ty)),
                (texel(image, x0 + 1, y0), tx * (1.0 - ty)),
                (texel(image, x0, y0 + 1), (1.0 - tx) * ty),
                (texel(image, x0 + 1, y0 + 1), tx * ty),
            ];
            let mut out = [0.0_f32; 4];
            for (rgba, weight) in samples {
                for channel in 0..4 {
                    let value = if srgb {
                        decode_srgb(rgba[channel])
                    } else {
                        f32::from(rgba[channel]) / 255.0
                    };
                    out[channel] += value * weight;
                }
            }
            out
        }

        fn expected_pixel(
            color: &TextureImage,
            noise: &TextureImage,
            x: usize,
            y: usize,
            parameters: UvDistortionParameters,
        ) -> [u8; 4] {
            let u = (x as f32 - 15.5) / 32.0;
            let v = (y as f32 - 15.5) / 32.0;
            let mut wave_x = ((v + parameters.phase[0]) * std::f32::consts::TAU).sin();
            let mut wave_y = ((u + parameters.phase[1]) * std::f32::consts::TAU).sin();
            if parameters.noise_enabled {
                let noise_r = bilinear(noise, u + parameters.phase[0], v, false)[0];
                let noise_g = bilinear(noise, u, v + parameters.phase[1], false)[1];
                wave_x = (wave_x + (noise_r * 2.0 - 1.0)) * 0.5;
                wave_y = (wave_y + (noise_g * 2.0 - 1.0)) * 0.5;
            }
            let color_sample = bilinear(
                color,
                u + wave_x * parameters.strength[0],
                v + wave_y * parameters.strength[1],
                true,
            );
            [
                encode_srgb(color_sample[0]),
                encode_srgb(color_sample[1]),
                encode_srgb(color_sample[2]),
                255,
            ]
        }

        let (device, queue) = test_device();
        let mesh = TexturedMesh::from_parts(
            [
                TexturedVertex {
                    position: [-0.5, 0.5],
                    uv: [0.0, 0.0],
                },
                TexturedVertex {
                    position: [-0.5, -0.5],
                    uv: [0.0, 1.0],
                },
                TexturedVertex {
                    position: [0.5, -0.5],
                    uv: [1.0, 1.0],
                },
                TexturedVertex {
                    position: [0.5, 0.5],
                    uv: [1.0, 0.0],
                },
            ],
            [0, 1, 2, 0, 2, 3],
        )
        .unwrap();
        let color_image = || {
            let mut bytes = Vec::with_capacity(32 * 32 * 4);
            for y in 0..32_u8 {
                for x in 0..32_u8 {
                    let red = x * 8;
                    let green = y * 8;
                    let blue = ((x as usize * 5 + y as usize * 3) % 32) as u8 * 8;
                    bytes.extend_from_slice(&[red, green, blue, 255]);
                }
            }
            TextureImage::from_rgba_for_test([32, 32], bytes)
        };
        let noise_image = || {
            let mut bytes = Vec::with_capacity(8 * 8 * 4);
            for y in 0..8_u8 {
                for x in 0..8_u8 {
                    let red = 20 + x * 25 + y * 7;
                    let green = 220 - y * 22 + x * 5;
                    bytes.extend_from_slice(&[red, green, 0, 255]);
                }
            }
            TextureImage::from_rgba_for_test([8, 8], bytes)
        };
        let solid = |rgba: [u8; 4]| TextureImage::from_rgba_for_test([1, 1], rgba.to_vec());
        let limit = device.limits().max_texture_dimension_2d;
        let oversized =
            || TextureImage::from_rgba_for_test([limit + 1, 1], vec![0; (limit as usize + 1) * 4]);

        let clear = [0.02_f64, 0.04, 0.06, 1.0];
        let background = [
            encode_srgb(clear[0] as f32),
            encode_srgb(clear[1] as f32),
            encode_srgb(clear[2] as f32),
            255,
        ];
        let mut draw = VertexColorDraw::default();
        let render = |draw: &mut VertexColorDraw| {
            read_target_pixels(
                &device,
                &queue,
                draw,
                Layers::default(),
                wgpu::TextureFormat::Rgba8UnormSrgb,
                wgpu::Color {
                    r: clear[0],
                    g: clear[1],
                    b: clear[2],
                    a: clear[3],
                },
            )
        };
        let check_variant = |pixels: &[u8], parameters: UvDistortionParameters, label: &str| {
            let color = color_image();
            let noise = noise_image();
            for y in 0..64_usize {
                for x in 0..64_usize {
                    let actual = pixel(pixels, x, y);
                    let expected = if (16..48).contains(&x) && (16..48).contains(&y) {
                        expected_pixel(&color, &noise, x, y, parameters)
                    } else {
                        background
                    };
                    assert!(
                        actual
                            .into_iter()
                            .zip(expected)
                            .all(|(a, b)| a.abs_diff(b) <= 2),
                        "{label} at ({x}, {y}): expected {expected:?}, read {actual:?}"
                    );
                }
            }
        };

        draw.set_uv_distortion_mesh(
            &device,
            &queue,
            mesh.clone(),
            [color_image(), noise_image()],
        )
        .unwrap();
        let initial = UvDistortionParameters::default();
        let default_pixels = render(&mut draw);
        check_variant(&default_pixels, initial, "default");

        let cases = [
            (
                "zero strength",
                UvDistortionParameters {
                    strength: [0.0, 0.0],
                    phase: [0.25, 0.75],
                    noise_enabled: true,
                },
            ),
            (
                "x displacement",
                UvDistortionParameters {
                    strength: [0.04, 0.0],
                    phase: [0.0, 0.0],
                    noise_enabled: false,
                },
            ),
            (
                "y displacement",
                UvDistortionParameters {
                    strength: [0.0, 0.03],
                    phase: [0.0, 0.0],
                    noise_enabled: false,
                },
            ),
            (
                "phase a",
                UvDistortionParameters {
                    strength: [0.04, 0.03],
                    phase: [0.25, 0.5],
                    noise_enabled: false,
                },
            ),
            (
                "phase b",
                UvDistortionParameters {
                    strength: [0.04, 0.03],
                    phase: [0.75, 0.125],
                    noise_enabled: false,
                },
            ),
            (
                "noise off",
                UvDistortionParameters {
                    strength: [0.04, 0.03],
                    phase: [0.2, 0.35],
                    noise_enabled: false,
                },
            ),
            (
                "noise on",
                UvDistortionParameters {
                    strength: [0.04, 0.03],
                    phase: [0.2, 0.35],
                    noise_enabled: true,
                },
            ),
            (
                "repeat boundary",
                UvDistortionParameters {
                    strength: [0.12, 0.12],
                    phase: [0.75, 0.75],
                    noise_enabled: false,
                },
            ),
            (
                "repeat boundary noise",
                UvDistortionParameters {
                    strength: [0.12, 0.12],
                    phase: [0.75, 0.75],
                    noise_enabled: true,
                },
            ),
        ];
        let mut rendered = Vec::new();
        for (label, parameters) in cases {
            draw.set_uv_distortion_parameters(parameters).unwrap();
            let pixels = render(&mut draw);
            check_variant(&pixels, parameters, label);
            rendered.push((label, pixels));
        }
        let zero = &rendered[0].1;
        assert_eq!(
            zero, &default_pixels,
            "zero strength ignores phase and noise"
        );
        let lookup = |label: &str| &rendered.iter().find(|(name, _)| *name == label).unwrap().1;
        assert_ne!(lookup("x displacement"), &default_pixels);
        assert_ne!(lookup("y displacement"), &default_pixels);
        assert_ne!(lookup("phase a"), lookup("phase b"));
        assert_ne!(lookup("noise off"), lookup("noise on"));
        let repeat_parameters = UvDistortionParameters {
            strength: [0.12, 0.12],
            phase: [0.75, 0.75],
            noise_enabled: false,
        };
        let probe_u = (17.0_f32 - 15.5) / 32.0;
        let probe_v = (17.0_f32 - 15.5) / 32.0;
        let probe_x = probe_u
            + ((probe_v + repeat_parameters.phase[0]) * std::f32::consts::TAU).sin()
                * repeat_parameters.strength[0];
        let probe_y = probe_v
            + ((probe_u + repeat_parameters.phase[1]) * std::f32::consts::TAU).sin()
                * repeat_parameters.strength[1];
        assert!(
            !(0.0..1.0).contains(&probe_x) || !(0.0..1.0).contains(&probe_y),
            "repeat case must sample outside the unit square"
        );

        draw.set_uv_distortion_parameters(UvDistortionParameters {
            strength: [0.04, 0.03],
            phase: [0.2, 0.35],
            noise_enabled: true,
        })
        .unwrap();
        let accepted = render(&mut draw);
        for parameters in [
            UvDistortionParameters {
                strength: [-0.01, 0.0],
                ..initial
            },
            UvDistortionParameters {
                strength: [1.01, 0.0],
                ..initial
            },
            UvDistortionParameters {
                strength: [f32::NAN, 0.0],
                ..initial
            },
            UvDistortionParameters {
                strength: [0.0, f32::INFINITY],
                ..initial
            },
            UvDistortionParameters {
                phase: [0.0, -0.01],
                ..initial
            },
            UvDistortionParameters {
                phase: [1.0, 0.0],
                ..initial
            },
            UvDistortionParameters {
                phase: [f32::NAN, 0.0],
                ..initial
            },
            UvDistortionParameters {
                phase: [0.0, f32::INFINITY],
                ..initial
            },
        ] {
            assert!(matches!(
                draw.set_uv_distortion_parameters(parameters),
                Err(ViewError::InvalidUvDistortionParameters)
            ));
        }
        assert_eq!(render(&mut draw), accepted);
        assert!(matches!(
            draw.set_uv_distortion_mesh(
                &device,
                &queue,
                mesh.clone(),
                [color_image(), oversized()]
            ),
            Err(ViewError::InvalidTexture(_))
        ));
        assert_eq!(render(&mut draw), accepted);

        let pending = draw.begin_texture_load(mesh.clone());
        assert!(matches!(
            draw.set_uv_distortion_mesh(
                &device,
                &queue,
                mesh.clone(),
                [color_image(), oversized()]
            ),
            Err(ViewError::InvalidTexture(_))
        ));
        assert!(
            draw.finish_texture_load(&device, &queue, pending, Ok(solid([0, 255, 0, 255])))
                .unwrap()
        );
        assert_eq!(pixel(&render(&mut draw), 32, 32), [0, 255, 0, 255]);

        let pattern_a =
            TextureImage::from_rgba_for_test([2, 1], vec![255, 0, 0, 255, 255, 255, 0, 255]);
        let pattern_b =
            TextureImage::from_rgba_for_test([2, 1], vec![0, 0, 255, 255, 0, 255, 255, 255]);
        let sampling = |filter| TextureSampling {
            address: TextureAddress::Clamp,
            filter,
        };
        draw.set_texture_pair_sampling(TextureSlot::A, sampling(TextureFilter::Nearest));
        draw.set_texture_pair_sampling(TextureSlot::B, sampling(TextureFilter::Nearest));
        draw.set_texture_pair_mesh(&device, &queue, mesh.clone(), [pattern_a, pattern_b])
            .unwrap();
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 32 })
            .unwrap();
        let nearest = render(&mut draw);
        assert_eq!(pixel(&nearest, 28, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&nearest, 36, 32), [0, 255, 255, 255]);
        draw.set_texture_pair_sampling(TextureSlot::A, sampling(TextureFilter::Linear));
        draw.set_texture_pair_sampling(TextureSlot::B, sampling(TextureFilter::Nearest));
        let independent = render(&mut draw);
        assert_ne!(pixel(&independent, 28, 32), pixel(&nearest, 28, 32));
        assert_eq!(pixel(&independent, 36, 32), pixel(&nearest, 36, 32));

        draw.set_texture_pair_mesh(
            &device,
            &queue,
            mesh.clone(),
            [solid([255, 0, 0, 255]), solid([0, 0, 255, 255])],
        )
        .unwrap();
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 32 })
            .unwrap();
        let split = render(&mut draw);
        assert_eq!(pixel(&split, 31, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&split, 32, 32), [0, 0, 255, 255]);
        draw.set_texture_pair_parameters(TexturePairParameters::Blend { weight: 0.5 })
            .unwrap();
        let blend = pixel(&render(&mut draw), 32, 32);
        for (actual, expected) in blend.into_iter().zip([188, 0, 188, 255]) {
            assert!(actual.abs_diff(expected) <= 2, "{blend:?}");
        }

        draw.set_uv_distortion_mesh(
            &device,
            &queue,
            mesh.clone(),
            [color_image(), noise_image()],
        )
        .unwrap();
        assert_eq!(render(&mut draw), accepted);

        let canceled = draw.begin_texture_load(mesh.clone());
        draw.set_uv_distortion_mesh(&device, &queue, mesh, [color_image(), noise_image()])
            .unwrap();
        assert!(
            !draw
                .finish_texture_load(&device, &queue, canceled, Ok(solid([0, 255, 0, 255])))
                .unwrap()
        );
        assert_eq!(render(&mut draw), accepted);
    }

    #[test]
    #[ignore = "requires a native graphics adapter"]
    fn samples_editable_fragment_material_with_parameter_updates_rejections_and_replacement() {
        use crate::{
            FragmentMaterialDiagnosticCode, FragmentMaterialParameters, FragmentMaterialPhase,
            FragmentMaterialResult, TexturePairParameters, TexturedVertex, UvDistortionParameters,
        };
        use std::sync::{Arc, atomic::AtomicBool};

        const STARTER: &str = "\
@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let color = select(vec3f(0.0, 0.5, 0.5), vec3f(1.0, 0.5, 0.0), uv.x < parameters.x);
    return vec4f(color, 1.0);
}
";
        const SWAPPED: &str = "\
@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let color = select(vec3f(1.0, 0.5, 0.0), vec3f(0.0, 0.5, 0.5), uv.x < parameters.x);
    return vec4f(color, 1.0);
}
";
        const BAD_SYNTAX: &str = "\
@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let color = select(vec3f(0.0, 0.5, 0.5), vec3f(1.0, 0.5, 0.0), uv.x < parameters.x);
    return vec4f(color, 1.0)
}
";
        const BAD_INPUT: &str = "\
@fragment
fn fragment_main(@location(0) value: vec3f) -> @location(0) vec4f {
    return vec4f(value, 1.0);
}
";
        const BAD_BINDING: &str = "\
@group(1) @binding(1) var<uniform> missing: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    return vec4f(uv, missing.x, 1.0);
}
";

        fn encode_srgb(value: f32) -> u8 {
            let value = value.clamp(0.0, 1.0);
            let encoded = if value <= 0.0031308 {
                value * 12.92
            } else {
                1.055 * value.powf(1.0 / 2.4) - 0.055
            };
            (encoded * 255.0).round() as u8
        }
        fn encode_channel(value: f32, srgb: bool) -> u8 {
            if srgb {
                encode_srgb(value)
            } else {
                (value.clamp(0.0, 1.0) * 255.0).round() as u8
            }
        }
        fn expected_pixel(x: usize, y: usize, split: f32, swapped: bool, srgb: bool) -> [u8; 4] {
            let clear = [0.02_f32, 0.04, 0.06];
            let background = [
                encode_channel(clear[0], srgb),
                encode_channel(clear[1], srgb),
                encode_channel(clear[2], srgb),
                255,
            ];
            if !(16..48).contains(&x) || !(16..48).contains(&y) {
                return background;
            }
            let amber = [1.0_f32, 0.5, 0.0];
            let turquoise = [0.0_f32, 0.5, 0.5];
            let (left, right) = if swapped {
                (turquoise, amber)
            } else {
                (amber, turquoise)
            };
            let u = (x as f32 - 15.5) / 32.0;
            let color = if u < split { left } else { right };
            [
                encode_channel(color[0], srgb),
                encode_channel(color[1], srgb),
                encode_channel(color[2], srgb),
                255,
            ]
        }

        let (device, queue) = test_device();
        let mesh = TexturedMesh::from_parts(
            [
                TexturedVertex {
                    position: [-0.5, 0.5],
                    uv: [0.0, 0.0],
                },
                TexturedVertex {
                    position: [-0.5, -0.5],
                    uv: [0.0, 1.0],
                },
                TexturedVertex {
                    position: [0.5, -0.5],
                    uv: [1.0, 1.0],
                },
                TexturedVertex {
                    position: [0.5, 0.5],
                    uv: [1.0, 0.0],
                },
            ],
            [0, 1, 2, 0, 2, 3],
        )
        .unwrap();
        let solid = |rgba: [u8; 4]| TextureImage::from_rgba_for_test([1, 1], rgba.to_vec());
        let format = wgpu::TextureFormat::Rgba8UnormSrgb;
        let view_id = 7_u64;
        let pipelines = VertexColorPipelines::new(&device);
        let mut draw = VertexColorDraw::default();
        let render = |draw: &mut VertexColorDraw, target: wgpu::TextureFormat| {
            read_target_pixels(
                &device,
                &queue,
                draw,
                Layers::default(),
                target,
                wgpu::Color {
                    r: 0.02,
                    g: 0.04,
                    b: 0.06,
                    a: 1.0,
                },
            )
        };
        let check_pixels = |pixels: &[u8], split: f32, swapped: bool, srgb: bool, label: &str| {
            for y in 0..64_usize {
                for x in 0..64_usize {
                    let actual = pixel(pixels, x, y);
                    let expected = expected_pixel(x, y, split, swapped, srgb);
                    assert!(
                        actual
                            .into_iter()
                            .zip(expected)
                            .all(|(a, b)| a.abs_diff(b) <= 2),
                        "{label} at ({x}, {y}): expected {expected:?}, read {actual:?}"
                    );
                }
            }
        };
        let prepare = |draw: &mut VertexColorDraw, source: &str| -> FragmentMaterialResult {
            let preparation = draw
                .begin_fragment_material(
                    view_id,
                    &device,
                    &pipelines.bindings,
                    format,
                    Arc::new(AtomicBool::new(false)),
                    mesh.clone(),
                    source.to_string(),
                )
                .unwrap();
            let prepared = pollster::block_on(preparation.finish()).unwrap();
            draw.accept_fragment_material(view_id, prepared, format)
        };

        assert_eq!(
            prepare(&mut draw, STARTER),
            FragmentMaterialResult::Installed
        );
        let initial = render(&mut draw, format);
        check_pixels(&initial, 0.5, false, true, "starter default split");

        draw.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.25 })
            .unwrap();
        let quarter = render(&mut draw, format);
        check_pixels(&quarter, 0.25, false, true, "split 0.25");
        assert_ne!(quarter, initial);
        draw.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.0 })
            .unwrap();
        check_pixels(&render(&mut draw, format), 0.0, false, true, "split 0");
        draw.set_fragment_material_parameters(FragmentMaterialParameters { split: 1.0 })
            .unwrap();
        check_pixels(&render(&mut draw, format), 1.0, false, true, "split 1");
        draw.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.75 })
            .unwrap();
        let accepted = render(&mut draw, format);
        check_pixels(&accepted, 0.75, false, true, "split 0.75");
        for split in [f32::NAN, f32::INFINITY, -0.01, 1.01] {
            assert!(matches!(
                draw.set_fragment_material_parameters(FragmentMaterialParameters { split }),
                Err(ViewError::InvalidFragmentMaterialParameters)
            ));
        }
        assert_eq!(render(&mut draw, format), accepted);

        let syntax = match prepare(&mut draw, BAD_SYNTAX) {
            FragmentMaterialResult::Rejected(diagnostic) => diagnostic,
            other => panic!("expected syntax rejection, got {other:?}"),
        };
        assert_eq!(syntax.code, FragmentMaterialDiagnosticCode::Module);
        assert_eq!(syntax.phase, FragmentMaterialPhase::Module);
        assert!(!syntax.message.is_empty());
        let location = syntax.location.expect("naga supplies a parse location");
        let return_line = BAD_SYNTAX
            .lines()
            .position(|line| line.trim_start().starts_with("return"))
            .unwrap() as u32
            + 1;
        assert!((return_line..=return_line + 1).contains(&location.line));
        assert!(location.column >= 1);
        assert_eq!(render(&mut draw, format), accepted);

        for (label, source) in [("input", BAD_INPUT), ("binding", BAD_BINDING)] {
            let diagnostic = match prepare(&mut draw, source) {
                FragmentMaterialResult::Rejected(diagnostic) => diagnostic,
                other => panic!("expected {label} rejection, got {other:?}"),
            };
            assert_eq!(
                diagnostic.code,
                FragmentMaterialDiagnosticCode::Pipeline,
                "{label}"
            );
            assert_eq!(diagnostic.phase, FragmentMaterialPhase::Pipeline);
            assert!(!diagnostic.message.is_empty(), "{label}");
            assert_eq!(render(&mut draw, format), accepted, "{label}");
        }

        let pending = draw.begin_texture_load(mesh.clone());
        assert!(matches!(
            prepare(&mut draw, BAD_SYNTAX),
            FragmentMaterialResult::Rejected(_)
        ));
        assert!(
            draw.finish_texture_load(&device, &queue, pending, Ok(solid([0, 255, 0, 255])))
                .unwrap()
        );
        assert_eq!(pixel(&render(&mut draw, format), 32, 32), [0, 255, 0, 255]);

        draw.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.25 })
            .unwrap();
        assert_eq!(
            prepare(&mut draw, SWAPPED),
            FragmentMaterialResult::Installed
        );
        let swapped = render(&mut draw, format);
        check_pixels(&swapped, 0.25, true, true, "swapped source");

        let pending = draw.begin_texture_load(mesh.clone());
        assert_eq!(
            prepare(&mut draw, STARTER),
            FragmentMaterialResult::Installed
        );
        assert!(
            !draw
                .finish_texture_load(&device, &queue, pending, Ok(solid([0, 255, 0, 255])))
                .unwrap()
        );
        check_pixels(
            &render(&mut draw, format),
            0.25,
            false,
            true,
            "recovered starter",
        );

        // Parameter changes while a candidate waits are taken on acceptance.
        draw.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.5 })
            .unwrap();
        let waiting = draw
            .begin_fragment_material(
                view_id,
                &device,
                &pipelines.bindings,
                format,
                Arc::new(AtomicBool::new(false)),
                mesh.clone(),
                SWAPPED.to_string(),
            )
            .unwrap();
        draw.set_fragment_material_parameters(FragmentMaterialParameters { split: 0.75 })
            .unwrap();
        let prepared = pollster::block_on(waiting.finish()).unwrap();
        assert_eq!(
            draw.accept_fragment_material(view_id, prepared, format),
            FragmentMaterialResult::Installed
        );
        check_pixels(
            &render(&mut draw, format),
            0.75,
            true,
            true,
            "waiting parameter",
        );

        // The latest request wins even when it ends in an error.
        let older = draw
            .begin_fragment_material(
                view_id,
                &device,
                &pipelines.bindings,
                format,
                Arc::new(AtomicBool::new(false)),
                mesh.clone(),
                STARTER.to_string(),
            )
            .unwrap();
        let newer = draw
            .begin_fragment_material(
                view_id,
                &device,
                &pipelines.bindings,
                format,
                Arc::new(AtomicBool::new(false)),
                mesh.clone(),
                BAD_SYNTAX.to_string(),
            )
            .unwrap();
        let newer = pollster::block_on(newer.finish()).unwrap();
        assert!(matches!(
            draw.accept_fragment_material(view_id, newer, format),
            FragmentMaterialResult::Rejected(_)
        ));
        let older = pollster::block_on(older.finish()).unwrap();
        assert_eq!(
            draw.accept_fragment_material(view_id, older, format),
            FragmentMaterialResult::Superseded
        );
        check_pixels(
            &render(&mut draw, format),
            0.75,
            true,
            true,
            "older superseded",
        );

        // Foreign views, stale geometry and mismatched formats are superseded.
        let foreign = draw
            .begin_fragment_material(
                view_id,
                &device,
                &pipelines.bindings,
                format,
                Arc::new(AtomicBool::new(false)),
                mesh.clone(),
                STARTER.to_string(),
            )
            .unwrap();
        let foreign = pollster::block_on(foreign.finish()).unwrap();
        assert_eq!(
            draw.accept_fragment_material(view_id + 1, foreign, format),
            FragmentMaterialResult::Superseded
        );
        let stale = draw
            .begin_fragment_material(
                view_id,
                &device,
                &pipelines.bindings,
                format,
                Arc::new(AtomicBool::new(false)),
                mesh.clone(),
                STARTER.to_string(),
            )
            .unwrap();
        let stale = pollster::block_on(stale.finish()).unwrap();
        draw.set_indexed_mesh(
            IndexedMesh::quad([[0.0, 1.0, 0.0]; 4], QuadDiagonal::TopLeftToBottomRight).unwrap(),
        );
        assert_eq!(
            draw.accept_fragment_material(view_id, stale, format),
            FragmentMaterialResult::Superseded
        );
        assert_eq!(pixel(&render(&mut draw, format), 32, 32), [0, 255, 0, 255]);
        let target = draw
            .begin_fragment_material(
                view_id,
                &device,
                &pipelines.bindings,
                format,
                Arc::new(AtomicBool::new(false)),
                mesh.clone(),
                STARTER.to_string(),
            )
            .unwrap();
        let target = pollster::block_on(target.finish()).unwrap();
        assert_eq!(
            draw.accept_fragment_material(view_id, target, wgpu::TextureFormat::Rgba8Unorm),
            FragmentMaterialResult::Superseded
        );

        // A target format change rebuilds the accepted pipeline before drawing.
        assert_eq!(
            prepare(&mut draw, STARTER),
            FragmentMaterialResult::Installed
        );
        check_pixels(
            &render(&mut draw, wgpu::TextureFormat::Rgba8Unorm),
            0.75,
            false,
            false,
            "unorm target",
        );
        check_pixels(
            &render(&mut draw, format),
            0.75,
            false,
            true,
            "sRGB target again",
        );

        // Existing 018 and 019 materials replace the editable fragment material.
        draw.set_texture_pair_mesh(
            &device,
            &queue,
            mesh.clone(),
            [solid([255, 0, 0, 255]), solid([0, 0, 255, 255])],
        )
        .unwrap();
        draw.set_texture_pair_parameters(TexturePairParameters::Split { x: 32 })
            .unwrap();
        let pair = render(&mut draw, format);
        assert_eq!(pixel(&pair, 31, 32), [255, 0, 0, 255]);
        assert_eq!(pixel(&pair, 32, 32), [0, 0, 255, 255]);
        draw.set_uv_distortion_mesh(
            &device,
            &queue,
            mesh.clone(),
            [
                TextureImage::from_rgba_for_test([1, 1], vec![0, 128, 128, 255]),
                TextureImage::from_rgba_for_test([1, 1], vec![0, 0, 0, 255]),
            ],
        )
        .unwrap();
        draw.set_uv_distortion_parameters(UvDistortionParameters::default())
            .unwrap();
        let distortion = pixel(&render(&mut draw, format), 32, 32);
        assert!(
            distortion[0] == 0
                && distortion[1].abs_diff(128) <= 1
                && distortion[2].abs_diff(128) <= 1,
            "{distortion:?}"
        );
    }
}
