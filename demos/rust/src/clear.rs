use std::error::Error;

const BLUE: wgpu::Color = wgpu::Color {
    r: 0.0,
    g: 0.0,
    b: 1.0,
    a: 1.0,
};

pub(super) struct ClearDemo {
    surface: wgpu::Surface<'static>,
    device: wgpu::Device,
    queue: wgpu::Queue,
}

impl ClearDemo {
    pub(super) async fn new(
        instance: &wgpu::Instance,
        surface: wgpu::Surface<'static>,
        width: u32,
        height: u32,
    ) -> Result<Self, Box<dyn Error>> {
        if width == 0 || height == 0 {
            return Err("The initial window size must be nonzero".into());
        }

        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                compatible_surface: Some(&surface),
                ..Default::default()
            })
            .await?;
        let (device, queue) = adapter
            .request_device(&wgpu::DeviceDescriptor::default())
            .await?;
        let config = surface
            .get_default_config(&adapter, width, height)
            .ok_or("The graphics adapter cannot configure the window surface")?;
        surface.configure(&device, &config);

        Ok(Self {
            surface,
            device,
            queue,
        })
    }

    pub(super) fn draw(&self, before_present: impl FnOnce()) -> Result<(), &'static str> {
        use wgpu::CurrentSurfaceTexture;

        let frame = match self.surface.get_current_texture() {
            CurrentSurfaceTexture::Success(frame) | CurrentSurfaceTexture::Suboptimal(frame) => {
                frame
            }
            CurrentSurfaceTexture::Timeout | CurrentSurfaceTexture::Occluded => return Ok(()),
            CurrentSurfaceTexture::Outdated => return Err("The window surface is outdated"),
            CurrentSurfaceTexture::Lost => return Err("The window surface was lost"),
            CurrentSurfaceTexture::Validation => {
                return Err("Surface acquisition failed validation");
            }
        };
        let view = frame.texture.create_view(&Default::default());
        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor::default());

        // The load operation fills the attachment when the pass begins.
        drop(encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("Clear to blue"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &view,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(BLUE),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        }));

        self.queue.submit([encoder.finish()]);
        before_present();
        self.queue.present(frame);
        Ok(())
    }
}
