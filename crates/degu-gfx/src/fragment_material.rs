use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use crate::{TexturedMesh, ViewError, texture_draw::TextureBuffers};

const FRAGMENT_MATERIAL_V1_VERTEX_SHADER: &str =
    include_str!("shaders/fragment-material-v1-vertex.wgsl");

/// Typed parameter set for the editable fragment material.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FragmentMaterialParameters {
    /// Normalized split position in `[0, 1]`. The default is `0.5`.
    pub split: f32,
}

impl Default for FragmentMaterialParameters {
    fn default() -> Self {
        Self { split: 0.5 }
    }
}

impl FragmentMaterialParameters {
    pub(crate) fn validate(self) -> Result<(), ViewError> {
        if !self.split.is_finite() || !(0.0..=1.0).contains(&self.split) {
            return Err(ViewError::InvalidFragmentMaterialParameters);
        }
        Ok(())
    }

    fn uniform(self) -> [u32; 4] {
        [self.split.to_bits(), 0, 0, 0]
    }
}

#[derive(Default)]
pub(crate) struct FragmentMaterialSettings {
    pub(crate) parameters: FragmentMaterialParameters,
}

impl FragmentMaterialSettings {
    pub(crate) fn set_parameters(
        &mut self,
        parameters: FragmentMaterialParameters,
    ) -> Result<(), ViewError> {
        parameters.validate()?;
        self.parameters = parameters;
        Ok(())
    }
}

/// Stage that rejected an editable fragment material.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FragmentMaterialPhase {
    /// Parsing or validating the editable fragment WGSL module.
    Module,
    /// Validating the complete vertex/fragment pipeline and its interface.
    Pipeline,
}

impl FragmentMaterialPhase {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Module => "module",
            Self::Pipeline => "pipeline",
        }
    }
}

/// Stable diagnostic code for a rejected editable fragment material.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FragmentMaterialDiagnosticCode {
    Module,
    Pipeline,
}

impl FragmentMaterialDiagnosticCode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Module => "FRAGMENT_MATERIAL_MODULE_ERROR",
            Self::Pipeline => "FRAGMENT_MATERIAL_PIPELINE_ERROR",
        }
    }
}

/// Optional one-based line and column in the editable WGSL source.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FragmentMaterialLocation {
    pub line: u32,
    pub column: u32,
}

/// Recoverable diagnostic from a rejected fragment material candidate.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FragmentMaterialDiagnostic {
    pub code: FragmentMaterialDiagnosticCode,
    pub phase: FragmentMaterialPhase,
    pub message: String,
    pub location: Option<FragmentMaterialLocation>,
}

/// Outcome of accepting a prepared editable fragment material.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FragmentMaterialResult {
    /// The validated candidate became the active main material.
    Installed,
    /// A newer request, another view, a geometry change or a target format
    /// mismatch discarded the candidate.
    Superseded,
    /// The candidate did not compile or link. The accepted material stayed active.
    Rejected(FragmentMaterialDiagnostic),
}

pub(crate) enum FragmentMaterialOutcome {
    Valid(Box<FragmentMaterialGeometry>),
    Rejected(FragmentMaterialDiagnostic),
}

/// Owned preparation that does not borrow the view while validation waits.
pub struct FragmentMaterialPreparation {
    device: wgpu::Device,
    transform_layout: wgpu::BindGroupLayout,
    format: wgpu::TextureFormat,
    view_id: u64,
    revision: u64,
    geometry_epoch: u64,
    device_lost: Arc<AtomicBool>,
    mesh: TexturedMesh,
    source: String,
}

impl FragmentMaterialPreparation {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn new(
        device: wgpu::Device,
        transform_layout: wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
        view_id: u64,
        revision: u64,
        geometry_epoch: u64,
        device_lost: Arc<AtomicBool>,
        mesh: TexturedMesh,
        source: String,
    ) -> Self {
        Self {
            device,
            transform_layout,
            format,
            view_id,
            revision,
            geometry_epoch,
            device_lost,
            mesh,
            source,
        }
    }

    /// Validate the module and complete pipeline, returning the prepared result
    /// for `View::accept_fragment_material`. Shader errors are reported as a
    /// rejected result; device loss remains a `ViewError`.
    pub async fn finish(self) -> Result<FragmentMaterialPrepared, ViewError> {
        if self.device_lost.load(Ordering::Acquire) {
            return Err(ViewError::DeviceLost);
        }
        let Self {
            device,
            transform_layout,
            format,
            view_id,
            revision,
            geometry_epoch,
            device_lost: _,
            mesh,
            source,
        } = self;

        let module_scope = device.push_error_scope(wgpu::ErrorFilter::Validation);
        let fragment_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("Fragment material v1 fragment"),
            source: wgpu::ShaderSource::Wgsl(source.as_str().into()),
        });
        let module_error = module_scope.pop();
        let compilation_info = fragment_module.get_compilation_info().await;
        let module_error = module_error.await;
        if let Some(diagnostic) = module_diagnostic(&compilation_info, module_error) {
            return Ok(FragmentMaterialPrepared {
                view_id,
                revision,
                geometry_epoch,
                format,
                outcome: FragmentMaterialOutcome::Rejected(diagnostic),
            });
        }

        let pipeline_scope = device.push_error_scope(wgpu::ErrorFilter::Validation);
        let vertex_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("Fragment material v1 vertex"),
            source: wgpu::ShaderSource::Wgsl(FRAGMENT_MATERIAL_V1_VERTEX_SHADER.into()),
        });
        let material_layout = fragment_material_layout(&device);
        let pipeline_layout =
            fragment_pipeline_layout(&device, &transform_layout, &material_layout);
        let pipeline = fragment_pipeline(
            &device,
            &pipeline_layout,
            &vertex_module,
            &fragment_module,
            format,
        );
        let parameter_buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("Fragment material parameters"),
            size: size_of::<[u32; 4]>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind_group = fragment_bind_group(&device, &material_layout, &parameter_buffer);
        let buffers = TextureBuffers::new(&device, &mesh);
        let pipeline_error = pipeline_scope.pop().await;
        if let Some(error) = pipeline_error {
            let diagnostic = FragmentMaterialDiagnostic {
                code: FragmentMaterialDiagnosticCode::Pipeline,
                phase: FragmentMaterialPhase::Pipeline,
                message: error_message(error),
                location: None,
            };
            return Ok(FragmentMaterialPrepared {
                view_id,
                revision,
                geometry_epoch,
                format,
                outcome: FragmentMaterialOutcome::Rejected(diagnostic),
            });
        }

        let geometry = FragmentMaterialGeometry {
            buffers,
            parameter_buffer,
            bind_group,
            vertex_module,
            fragment_module,
            pipeline_layout,
            pipeline,
            format,
            parameters: None,
        };
        Ok(FragmentMaterialPrepared {
            view_id,
            revision,
            geometry_epoch,
            format,
            outcome: FragmentMaterialOutcome::Valid(Box::new(geometry)),
        })
    }
}

/// Validated candidate or diagnostic carrying its request metadata.
pub struct FragmentMaterialPrepared {
    pub(crate) view_id: u64,
    pub(crate) revision: u64,
    pub(crate) geometry_epoch: u64,
    pub(crate) format: wgpu::TextureFormat,
    pub(crate) outcome: FragmentMaterialOutcome,
}

fn error_message(error: wgpu::Error) -> String {
    match error {
        wgpu::Error::Validation { description, .. } => description,
        wgpu::Error::OutOfMemory { .. } => "Out of memory".to_string(),
        wgpu::Error::Internal { description, .. } => description,
    }
}

fn module_diagnostic(
    info: &wgpu::CompilationInfo,
    error: Option<wgpu::Error>,
) -> Option<FragmentMaterialDiagnostic> {
    if let Some(message) = info
        .messages
        .iter()
        .find(|message| message.message_type == wgpu::CompilationMessageType::Error)
    {
        return Some(FragmentMaterialDiagnostic {
            code: FragmentMaterialDiagnosticCode::Module,
            phase: FragmentMaterialPhase::Module,
            message: message.message.clone(),
            location: message.location.map(|location| FragmentMaterialLocation {
                line: location.line_number,
                column: location.line_position,
            }),
        });
    }
    error.map(|error| FragmentMaterialDiagnostic {
        code: FragmentMaterialDiagnosticCode::Module,
        phase: FragmentMaterialPhase::Module,
        message: error_message(error),
        location: None,
    })
}

fn fragment_material_layout(device: &wgpu::Device) -> wgpu::BindGroupLayout {
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("Fragment material"),
        entries: &[wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: wgpu::BufferSize::new(size_of::<[u32; 4]>() as u64),
            },
            count: None,
        }],
    })
}

fn fragment_pipeline_layout(
    device: &wgpu::Device,
    transform_layout: &wgpu::BindGroupLayout,
    material_layout: &wgpu::BindGroupLayout,
) -> wgpu::PipelineLayout {
    device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("Fragment material and 2D transform"),
        bind_group_layouts: &[Some(transform_layout), Some(material_layout)],
        immediate_size: 0,
    })
}

fn fragment_bind_group(
    device: &wgpu::Device,
    material_layout: &wgpu::BindGroupLayout,
    parameter_buffer: &wgpu::Buffer,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("Fragment material"),
        layout: material_layout,
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: parameter_buffer.as_entire_binding(),
        }],
    })
}

fn fragment_pipeline(
    device: &wgpu::Device,
    pipeline_layout: &wgpu::PipelineLayout,
    vertex_module: &wgpu::ShaderModule,
    fragment_module: &wgpu::ShaderModule,
    format: wgpu::TextureFormat,
) -> wgpu::RenderPipeline {
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("Fragment material"),
        layout: Some(pipeline_layout),
        vertex: wgpu::VertexState {
            module: vertex_module,
            entry_point: Some("vertex_main"),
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
            module: fragment_module,
            entry_point: Some("fragment_main"),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend: None,
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

pub(crate) struct FragmentMaterialGeometry {
    buffers: TextureBuffers,
    parameter_buffer: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    vertex_module: wgpu::ShaderModule,
    fragment_module: wgpu::ShaderModule,
    pipeline_layout: wgpu::PipelineLayout,
    pipeline: wgpu::RenderPipeline,
    format: wgpu::TextureFormat,
    parameters: Option<[u32; 4]>,
}

impl FragmentMaterialGeometry {
    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        format: wgpu::TextureFormat,
        parameters: FragmentMaterialParameters,
    ) {
        if self.format != format {
            self.pipeline = fragment_pipeline(
                device,
                &self.pipeline_layout,
                &self.vertex_module,
                &self.fragment_module,
                format,
            );
            self.format = format;
        }
        let uniform = parameters.uniform();
        if self.parameters != Some(uniform) {
            let bytes = uniform.map(u32::to_le_bytes);
            queue.write_buffer(&self.parameter_buffer, 0, bytes.as_flattened());
            self.parameters = Some(uniform);
        }
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(1, &self.bind_group, &[]);
        self.buffers.draw(pass);
        // Later draws in this pass can use pipelines that only bind group 0.
        pass.set_bind_group(1, None, &[]);
    }
}
