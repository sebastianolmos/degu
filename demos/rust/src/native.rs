//! The surface starts blue. Press Space to alternate blue and amber, then resize,
//! minimize, and restore the window to check that the selected color persists.
//! Press 1 for zero width or 2 for zero height. Change color while rendering is
//! suspended and press 0 to check that the new color appears at the window's size.
//! The last frame may remain visible while suspended. Use the close button to exit.

use std::{error::Error, sync::Arc};

use degu_gfx::{View, ViewError};
use winit::{
    application::ApplicationHandler,
    dpi::{LogicalSize, PhysicalSize},
    event::{ElementState, WindowEvent},
    event_loop::{ActiveEventLoop, EventLoop},
    keyboard::{Key, NamedKey},
    window::{Window, WindowId},
};

use crate::scenes::surface_clear::ClearDemo;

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
    extent_override: ExtentOverride,
}

impl NativeDemo {
    fn open(event_loop: &ActiveEventLoop) -> Result<Self, Box<dyn Error>> {
        let window = Arc::new(
            event_loop.create_window(
                Window::default_attributes()
                    .with_title("DEGU 001 - Surface Clear")
                    .with_inner_size(LogicalSize::new(640, 480)),
            )?,
        );

        let view = pollster::block_on(View::from_window(
            Arc::clone(&window),
            event_loop.owned_display_handle(),
        ))?;
        let clear = ClearDemo::new(view)?;
        let mut demo = Self {
            clear,
            window,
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

    fn key_pressed(&mut self, key: Key) -> Result<(), ViewError> {
        match key.as_ref() {
            Key::Named(NamedKey::Space) => {
                self.clear.toggle_color()?;
                self.window.request_redraw();
                return Ok(());
            }
            Key::Character("1") => self.extent_override = ExtentOverride::ZeroWidth,
            Key::Character("2") => self.extent_override = ExtentOverride::ZeroHeight,
            Key::Character("0") => self.extent_override = ExtentOverride::WindowSize,
            _ => return Ok(()),
        }
        self.resize(self.window.inner_size());
        Ok(())
    }

    fn draw(&mut self) -> Result<(), ViewError> {
        self.clear.draw(|| self.window.pre_present_notify())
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
                if let Err(error) = demo.key_pressed(event.logical_key) {
                    self.fail(event_loop, error.into());
                }
            }
            WindowEvent::RedrawRequested => {
                if let Err(error) = demo.draw() {
                    self.fail(event_loop, error.into());
                }
            }
            _ => {}
        }
    }
}

pub fn run() -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoop::new()?;
    let mut app = App::default();
    event_loop.run_app(&mut app)?;
    app.error.map_or(Ok(()), Err)
}
