mod clear;

use std::{error::Error, sync::Arc};

use winit::{
    application::ApplicationHandler,
    dpi::LogicalSize,
    event::WindowEvent,
    event_loop::{ActiveEventLoop, EventLoop},
    window::{Window, WindowId},
};

use clear::ClearDemo;

#[derive(Default)]
struct App {
    demo: Option<(Arc<Window>, ClearDemo)>,
    error: Option<Box<dyn Error>>,
}

impl App {
    fn open(event_loop: &ActiveEventLoop) -> Result<(Arc<Window>, ClearDemo), Box<dyn Error>> {
        let window = Arc::new(
            event_loop.create_window(
                Window::default_attributes()
                    .with_title("DEGU 001a - Surface clear")
                    .with_inner_size(LogicalSize::new(640, 480))
                    .with_resizable(false),
            )?,
        );

        let mut descriptor = wgpu::InstanceDescriptor::new_with_display_handle(Box::new(
            event_loop.owned_display_handle(),
        ));
        if cfg!(target_os = "windows") {
            // Limit backend initialization to DX12 to avoid the observed Intel Vulkan driver crash.
            descriptor.backends = wgpu::Backends::DX12;
        }
        descriptor.backends = descriptor.backends.with_env();
        let instance = wgpu::Instance::new(descriptor);
        let surface = instance.create_surface(wgpu::SurfaceTarget::from_window_without_display(
            Arc::clone(&window),
        ))?;
        let size = window.inner_size();
        let demo = pollster::block_on(ClearDemo::new(&instance, surface, size.width, size.height))?;

        Ok((window, demo))
    }

    fn fail(&mut self, event_loop: &ActiveEventLoop, error: Box<dyn Error>) {
        self.error = Some(error);
        event_loop.exit();
    }
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.demo.is_some() {
            return;
        }

        match Self::open(event_loop) {
            Ok((window, demo)) => {
                window.request_redraw();
                self.demo = Some((window, demo));
            }
            Err(error) => self.fail(event_loop, error),
        }
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, id: WindowId, event: WindowEvent) {
        let Some((window, demo)) = &self.demo else {
            return;
        };
        if id != window.id() {
            return;
        }

        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::RedrawRequested => {
                if let Err(error) = demo.draw(|| window.pre_present_notify()) {
                    self.fail(event_loop, error.into());
                }
            }
            _ => {}
        }
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoop::new()?;
    let mut app = App::default();
    event_loop.run_app(&mut app)?;
    app.error.map_or(Ok(()), Err)
}
