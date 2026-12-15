use std::error::Error;

const BLUE: wgpu::Color = wgpu::Color {
    r: 0.0,
    g: 0.0,
    b: 1.0,
    a: 1.0,
};

const AMBER: wgpu::Color = wgpu::Color {
    r: 1.0,
    g: 0.52,
    b: 0.0,
    a: 1.0,
};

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
        configure: impl FnOnce(u32, u32) -> Result<(), Box<dyn Error>>,
    ) -> Result<bool, Box<dyn Error>> {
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

pub(super) struct ClearDemo {
    surface: Option<wgpu::Surface<'static>>,
    adapter: wgpu::Adapter,
    device: wgpu::Device,
    queue: wgpu::Queue,
    size: PresentationSize,
    amber: bool,
}

impl ClearDemo {
    pub(super) async fn new(
        instance: &wgpu::Instance,
        surface: wgpu::Surface<'static>,
    ) -> Result<Self, Box<dyn Error>> {
        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                compatible_surface: Some(&surface),
                ..Default::default()
            })
            .await?;
        let (device, queue) = adapter
            .request_device(&wgpu::DeviceDescriptor::default())
            .await?;
        Ok(Self {
            surface: Some(surface),
            adapter,
            device,
            queue,
            size: PresentationSize::default(),
            amber: false,
        })
    }

    pub(super) fn resize(&mut self, width: u32, height: u32) {
        self.size.resize(width, height);
    }

    pub(super) fn toggle_color(&mut self) {
        self.amber = !self.amber;
    }

    #[cfg(target_arch = "wasm32")]
    pub(super) fn max_texture_dimension_2d(&self) -> u32 {
        self.device.limits().max_texture_dimension_2d
    }

    pub(super) fn draw(
        &mut self,
        recreate_surface: impl Fn() -> Result<wgpu::Surface<'static>, wgpu::CreateSurfaceError>,
        before_present: impl FnOnce(),
    ) -> Result<(), Box<dyn Error>> {
        use wgpu::CurrentSurfaceTexture;

        // Allow one immediate retry after repairing the surface.
        for _ in 0..2 {
            let ready = self.size.prepare_frame(|width, height| {
                let surface = match &self.surface {
                    Some(surface) => surface,
                    None => self.surface.insert(recreate_surface()?),
                };
                let config = surface
                    .get_default_config(&self.adapter, width, height)
                    .ok_or("The graphics adapter cannot configure the window surface")?;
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
                    return Err("Surface acquisition failed validation".into());
                }
            };
            self.present(frame, before_present);
            return Ok(());
        }
        Ok(())
    }

    fn present(&self, frame: wgpu::SurfaceTexture, before_present: impl FnOnce()) {
        let color = if self.amber { AMBER } else { BLUE };
        let view = frame.texture.create_view(&Default::default());
        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor::default());

        // The load operation fills the attachment when the pass begins.
        drop(encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("Surface clear"),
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
        }));

        self.queue.submit([encoder.finish()]);
        before_present();
        self.queue.present(frame);
    }
}

#[cfg(test)]
mod tests {
    use super::PresentationSize;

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
            size.prepare_frame(|_, _| Err("configuration failed".into()))
                .is_err()
        );
        assert_eq!(size.configured, None);
        assert!(size.prepare_frame(|_, _| Ok(())).unwrap());
    }
}
