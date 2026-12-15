mod clear;

use std::{error::Error, sync::Arc};

use winit::{
    application::ApplicationHandler,
    dpi::{LogicalSize, PhysicalSize},
    event::{ElementState, WindowEvent},
    event_loop::{ActiveEventLoop, EventLoop},
    keyboard::{Key, NamedKey},
    window::{Window, WindowId},
};

use clear::ClearDemo;

#[derive(Default)]
struct App {
    demo: Option<NativeDemo>,
    error: Option<Box<dyn Error>>,
}

#[derive(Default)]
enum ExtentOverride {
    #[default]
    WindowSize,
    ZeroWidth,
    ZeroHeight,
}

struct NativeDemo {
    clear: ClearDemo,
    window: Arc<Window>,
    instance: wgpu::Instance,
    extent_override: ExtentOverride,
}

fn window_surface(
    instance: &wgpu::Instance,
    window: &Arc<Window>,
) -> Result<wgpu::Surface<'static>, wgpu::CreateSurfaceError> {
    instance.create_surface(wgpu::SurfaceTarget::from_window_without_display(
        Arc::clone(window),
    ))
}

impl NativeDemo {
    fn open(event_loop: &ActiveEventLoop) -> Result<Self, Box<dyn Error>> {
        let window = Arc::new(
            event_loop.create_window(
                Window::default_attributes()
                    .with_title("DEGU 001b - Surface clear")
                    .with_inner_size(LogicalSize::new(640, 480)),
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
        let surface = window_surface(&instance, &window)?;
        let clear = pollster::block_on(ClearDemo::new(&instance, surface))?;
        let mut demo = Self {
            clear,
            window,
            instance,
            extent_override: ExtentOverride::default(),
        };
        demo.resize(demo.window.inner_size());
        Ok(demo)
    }

    fn resize(&mut self, size: PhysicalSize<u32>) {
        let (width, height) = match self.extent_override {
            ExtentOverride::WindowSize => (size.width, size.height),
            ExtentOverride::ZeroWidth => (0, size.height),
            ExtentOverride::ZeroHeight => (size.width, 0),
        };
        self.clear.resize(width, height);
        self.window.request_redraw();
    }

    fn key_pressed(&mut self, key: Key) {
        match key.as_ref() {
            Key::Named(NamedKey::Space) => {
                self.clear.toggle_color();
                self.window.request_redraw();
                return;
            }
            Key::Character("1") => self.extent_override = ExtentOverride::ZeroWidth,
            Key::Character("2") => self.extent_override = ExtentOverride::ZeroHeight,
            Key::Character("0") => self.extent_override = ExtentOverride::WindowSize,
            _ => return,
        }
        self.resize(self.window.inner_size());
    }

    fn draw(&mut self) -> Result<(), Box<dyn Error>> {
        self.clear.draw(
            || window_surface(&self.instance, &self.window),
            || self.window.pre_present_notify(),
        )
    }
}

impl App {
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

        match NativeDemo::open(event_loop) {
            Ok(demo) => self.demo = Some(demo),
            Err(error) => self.fail(event_loop, error),
        }
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, id: WindowId, event: WindowEvent) {
        let Some(demo) = &mut self.demo else {
            return;
        };
        if id != demo.window.id() {
            return;
        }

        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::Resized(size) => demo.resize(size),
            WindowEvent::Occluded(false) => demo.resize(demo.window.inner_size()),
            WindowEvent::KeyboardInput { event, .. }
                if event.state == ElementState::Pressed && !event.repeat =>
            {
                demo.key_pressed(event.logical_key);
            }
            WindowEvent::RedrawRequested => {
                if let Err(error) = demo.draw() {
                    self.fail(event_loop, error);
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
