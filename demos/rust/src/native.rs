//! The surface starts blue. Press Space to alternate blue and amber, then resize,
//! minimize, and restore the window to check that the selected color persists.
//! Press 1 for zero width or 2 for zero height. Change color while rendering is
//! suspended and press 0 to check that the new color appears at the window's size.
//! The last frame may remain visible while suspended. Use the close button to exit.

use std::{error::Error, sync::Arc, time::Instant};

use degu_gfx::{TriangleDisplay, View, ViewError};
use winit::{
    application::ApplicationHandler,
    dpi::{LogicalSize, PhysicalSize},
    event::{ElementState, WindowEvent},
    event_loop::{ActiveEventLoop, EventLoop},
    keyboard::{Key, NamedKey},
    window::{Window, WindowId},
};

use crate::scenes::{
    SceneKind,
    four_clocks::FourClocksDemo,
    indexed_quad::QuadDemo,
    local_world_axes::AxesDemo,
    pivot::PivotDemo,
    planar_primitives::{PlanarDemo, Shape},
    rgb_triangle::TriangleDemo,
    surface_clear::ClearDemo,
};

#[derive(Default)]
struct App {
    demo: Option<NativeDemo>,
    error: Option<Box<dyn Error>>,
    scene: SceneKind,
}

#[derive(Default)]
enum ExtentOverride {
    #[default]
    WindowSize,
    ZeroWidth,
    ZeroHeight,
}

struct NativeDemo {
    view: View,
    scene: Scene,
    window: Arc<Window>,
    extent_override: ExtentOverride,
    drawable_size: PhysicalSize<u32>,
    occluded: bool,
    previous_frame: Option<Instant>,
}

enum Scene {
    Clear(ClearDemo),
    Triangle(TriangleDemo),
    Quad(QuadDemo),
    Pivot(PivotDemo),
    FourClocks(FourClocksDemo),
    PlanarPrimitives(PlanarDemo),
    LocalWorldAxes(AxesDemo),
}

impl NativeDemo {
    fn open(event_loop: &ActiveEventLoop, kind: SceneKind) -> Result<Self, Box<dyn Error>> {
        let (title, size) = match kind {
            SceneKind::Clear => (
                "DEGU 001 - Surface Clear".into(),
                LogicalSize::new(640, 480),
            ),
            SceneKind::Triangle => (triangle_title(false), LogicalSize::new(640, 640)),
            SceneKind::Quad => ("DEGU 003 - Indexed Quad".into(), LogicalSize::new(640, 640)),
            SceneKind::TriangleEdges => (
                "DEGU 004 - Triangle Edges".into(),
                LogicalSize::new(640, 640),
            ),
            SceneKind::Pivot => ("DEGU 006 - Pivot".into(), LogicalSize::new(640, 640)),
            SceneKind::FourClocks => ("DEGU 007 - Four clocks".into(), LogicalSize::new(720, 720)),
            SceneKind::PlanarPrimitives => (
                "DEGU 008 - Planar primitives".into(),
                LogicalSize::new(640, 640),
            ),
            SceneKind::LocalWorldAxes => (
                "DEGU 009 - Local and world axes".into(),
                LogicalSize::new(640, 640),
            ),
        };
        let window = Arc::new(
            event_loop.create_window(
                Window::default_attributes()
                    .with_title(title)
                    .with_inner_size(size),
            )?,
        );

        let mut view = pollster::block_on(View::from_window(
            Arc::clone(&window),
            event_loop.owned_display_handle(),
        ))?;
        let scene = match kind {
            SceneKind::Clear => Scene::Clear(ClearDemo::new(&mut view)?),
            SceneKind::Triangle => Scene::Triangle(TriangleDemo::new(&mut view)?),
            SceneKind::Quad | SceneKind::TriangleEdges => {
                let demo = QuadDemo::new(&mut view, matches!(kind, SceneKind::TriangleEdges))?;
                window.set_title(&demo.title());
                Scene::Quad(demo)
            }
            SceneKind::Pivot => {
                let demo = PivotDemo::new(&mut view)?;
                window.set_title(&demo.title());
                Scene::Pivot(demo)
            }
            SceneKind::FourClocks => {
                let demo = FourClocksDemo::new(&mut view)?;
                window.set_title(&demo.title());
                Scene::FourClocks(demo)
            }
            SceneKind::PlanarPrimitives => {
                let demo = PlanarDemo::new(&mut view)?;
                window.set_title(&demo.title());
                println!(
                    "1–4: Triangle, Rectangle, Circle, Ring | Left/Right: size | Down/Up: segments | C: color | M: display"
                );
                Scene::PlanarPrimitives(demo)
            }
            SceneKind::LocalWorldAxes => {
                let demo = AxesDemo::new(&mut view)?;
                window.set_title(&demo.title());
                println!(
                    "Arrows: move | Q/E: turn left/right | L/W: toggle local/world axes | J/K: shorten/lengthen axes | U/I: decrease/increase grid spacing"
                );
                Scene::LocalWorldAxes(demo)
            }
        };
        let mut demo = Self {
            view,
            scene,
            window,
            extent_override: ExtentOverride::default(),
            drawable_size: PhysicalSize::new(0, 0),
            occluded: false,
            previous_frame: None,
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
        self.view.resize(width, height);
        self.drawable_size = PhysicalSize::new(width, height);
        if width == 0 || height == 0 {
            self.previous_frame = None;
        }
        self.window.request_redraw();
    }

    fn key_pressed(&mut self, key: Key) -> Result<(), ViewError> {
        let has_size_controls = matches!(
            self.scene,
            Scene::Clear(_) | Scene::Triangle(_) | Scene::Quad(_)
        );
        match key.as_ref() {
            Key::Character("1") if has_size_controls => {
                self.extent_override = ExtentOverride::ZeroWidth
            }
            Key::Character("2") if has_size_controls => {
                self.extent_override = ExtentOverride::ZeroHeight
            }
            Key::Character("0") if has_size_controls => {
                self.extent_override = ExtentOverride::WindowSize
            }
            _ => {
                match (&mut self.scene, key.as_ref()) {
                    (Scene::Clear(demo), Key::Named(NamedKey::Space)) => {
                        demo.toggle_color(&mut self.view)?
                    }
                    (Scene::Triangle(demo), Key::Named(NamedKey::Space)) => {
                        demo.set_explicit(&mut self.view, !demo.explicit)?;
                        self.window.set_title(&triangle_title(demo.explicit));
                    }
                    (Scene::Triangle(demo), Key::Character("r" | "R")) => {
                        demo.toggle_vertex(&mut self.view, 0)?
                    }
                    (Scene::Triangle(demo), Key::Character("g" | "G")) => {
                        demo.toggle_vertex(&mut self.view, 1)?
                    }
                    (Scene::Triangle(demo), Key::Character("b" | "B")) => {
                        demo.toggle_vertex(&mut self.view, 2)?
                    }
                    (Scene::Quad(demo), Key::Named(NamedKey::Space)) => {
                        demo.set_geometry(&mut self.view, !demo.explicit, demo.alternate)?;
                        self.window.set_title(&demo.title());
                    }
                    (Scene::Quad(demo), Key::Character("d" | "D")) => {
                        demo.set_geometry(&mut self.view, demo.explicit, !demo.alternate)?;
                        self.window.set_title(&demo.title());
                    }
                    (Scene::Quad(demo), Key::Character("m" | "M")) => {
                        let display = match demo.display {
                            Some(TriangleDisplay::Fill) => TriangleDisplay::Lines,
                            Some(TriangleDisplay::Lines) => TriangleDisplay::Overlay,
                            Some(TriangleDisplay::Overlay) => TriangleDisplay::Fill,
                            None => return Ok(()),
                        };
                        demo.set_display(&mut self.view, display);
                        self.window.set_title(&demo.title());
                    }
                    (Scene::Quad(demo), Key::Character("i" | "I")) => {
                        let message = demo.try_invalid_index(&mut self.view)?;
                        self.window
                            .set_title(&format!("{message} | {}", demo.title()));
                        println!("{message}");
                    }
                    (Scene::Pivot(demo), key) => {
                        match key {
                            Key::Named(NamedKey::ArrowLeft) => demo.move_by(-1, 0),
                            Key::Named(NamedKey::ArrowRight) => demo.move_by(1, 0),
                            Key::Named(NamedKey::ArrowUp) => demo.move_by(0, 1),
                            Key::Named(NamedKey::ArrowDown) => demo.move_by(0, -1),
                            Key::Named(NamedKey::Space) => {
                                demo.paused = !demo.paused;
                                self.previous_frame = None;
                            }
                            Key::Character("o" | "O") => {
                                demo.translate_first = !demo.translate_first
                            }
                            Key::Character("m" | "M") => {
                                demo.display = if demo.display == TriangleDisplay::Fill {
                                    TriangleDisplay::Lines
                                } else {
                                    TriangleDisplay::Fill
                                };
                            }
                            _ => return Ok(()),
                        }
                        self.window.set_title(&demo.title());
                    }
                    (Scene::FourClocks(demo), key) => {
                        match key {
                            Key::Character("1") => demo.toggle_pause(0),
                            Key::Character("2") => demo.toggle_pause(1),
                            Key::Character("3") => demo.toggle_pause(2),
                            Key::Character("4") => demo.toggle_pause(3),
                            Key::Character("m" | "M") => demo.lines = !demo.lines,
                            _ => return Ok(()),
                        }
                        if !demo.is_animating() {
                            self.previous_frame = None;
                        }
                        self.window.set_title(&demo.title());
                    }
                    (Scene::PlanarPrimitives(demo), key) => {
                        let before = demo.settings;
                        let mut settings = before;
                        match key {
                            Key::Character("1") => settings.shape = Shape::Triangle,
                            Key::Character("2") => settings.shape = Shape::Rectangle,
                            Key::Character("3") => settings.shape = Shape::Circle,
                            Key::Character("4") => settings.shape = Shape::Ring,
                            Key::Named(NamedKey::ArrowLeft) => {
                                settings.size =
                                    (settings.size - demo.size_step()).max(demo.size_bounds()[0]);
                            }
                            Key::Named(NamedKey::ArrowRight) => {
                                settings.size =
                                    (settings.size + demo.size_step()).min(demo.size_bounds()[1]);
                            }
                            Key::Named(NamedKey::ArrowDown) if settings.shape.is_round() => {
                                settings.segments =
                                    (settings.segments - 1).max(demo.segment_bounds()[0]);
                            }
                            Key::Named(NamedKey::ArrowUp) if settings.shape.is_round() => {
                                settings.segments =
                                    (settings.segments + 1).min(demo.segment_bounds()[1]);
                            }
                            Key::Character("c" | "C") => {
                                settings.vertex_colors = !settings.vertex_colors
                            }
                            Key::Character("m" | "M") => {
                                settings.display = match settings.display {
                                    TriangleDisplay::Fill => TriangleDisplay::Lines,
                                    TriangleDisplay::Lines => TriangleDisplay::Overlay,
                                    TriangleDisplay::Overlay => TriangleDisplay::Fill,
                                };
                            }
                            _ => return Ok(()),
                        }
                        demo.update(&mut self.view, settings)?;
                        if !demo.readout().is_empty()
                            && (before.display == TriangleDisplay::Fill
                                || before.shape != settings.shape
                                || before.segments != settings.segments)
                        {
                            println!("{}", demo.readout());
                        }
                        self.window.set_title(&demo.title());
                    }
                    (Scene::LocalWorldAxes(demo), key) => {
                        match key {
                            Key::Named(NamedKey::ArrowLeft) => demo.move_by(-1, 0),
                            Key::Named(NamedKey::ArrowRight) => demo.move_by(1, 0),
                            Key::Named(NamedKey::ArrowUp) => demo.move_by(0, 1),
                            Key::Named(NamedKey::ArrowDown) => demo.move_by(0, -1),
                            Key::Character("q" | "Q") => demo.turn(1),
                            Key::Character("e" | "E") => demo.turn(-1),
                            Key::Character("l" | "L") => demo.local = !demo.local,
                            Key::Character("w" | "W") => demo.world = !demo.world,
                            Key::Character("j" | "J") => demo.change_length(false),
                            Key::Character("k" | "K") => demo.change_length(true),
                            Key::Character("u" | "U") => demo.change_spacing(false),
                            Key::Character("i" | "I") => demo.change_spacing(true),
                            _ => return Ok(()),
                        }
                        self.window.set_title(&demo.title());
                    }
                    _ => return Ok(()),
                }
                self.window.request_redraw();
                return Ok(());
            }
        }
        self.resize(self.window.inner_size());
        Ok(())
    }

    fn draw(&mut self) -> Result<(), ViewError> {
        if self.occluded && matches!(self.scene, Scene::Pivot(_) | Scene::FourClocks(_)) {
            return Ok(());
        }
        let running = match &self.scene {
            Scene::Pivot(demo) => !demo.paused,
            Scene::FourClocks(demo) => demo.is_animating(),
            _ => false,
        };
        let PhysicalSize { width, height } = self.drawable_size;
        let animate = running && width != 0 && height != 0;
        let seconds = if animate {
            let now = Instant::now();
            self.previous_frame
                .replace(now)
                .map_or(0.0, |previous| now.duration_since(previous).as_secs_f32())
        } else {
            self.previous_frame = None;
            0.0
        };
        match &mut self.scene {
            Scene::Pivot(demo) => {
                demo.advance(seconds);
                demo.apply(&mut self.view)?;
            }
            Scene::FourClocks(demo) => demo.apply(&mut self.view, width, height, seconds)?,
            Scene::PlanarPrimitives(demo) => demo.fit(&mut self.view, width, height)?,
            Scene::LocalWorldAxes(demo) => demo.apply(&mut self.view, width, height)?,
            _ => {}
        }
        self.view.draw(|| self.window.pre_present_notify())?;
        if animate {
            self.window.request_redraw();
        }
        Ok(())
    }
}

fn triangle_title(explicit: bool) -> String {
    let source = if explicit {
        "Explicit vertices"
    } else {
        "Primitive"
    };
    format!("DEGU 002 - RGB Triangle | {source} | R/G/B: colors | Space: geometry")
}

impl App {
    fn fail(&mut self, event_loop: &ActiveEventLoop, error: Box<dyn Error>) {
        self.error = Some(error);
        event_loop.exit();
    }
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if let Some(demo) = &mut self.demo {
            demo.resize(demo.window.inner_size());
            return;
        }

        match NativeDemo::open(event_loop, self.scene) {
            Ok(demo) => self.demo = Some(demo),
            Err(error) => self.fail(event_loop, error),
        }
    }

    fn suspended(&mut self, _: &ActiveEventLoop) {
        if let Some(demo) = &mut self.demo {
            demo.previous_frame = None;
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
            WindowEvent::Occluded(occluded) => {
                demo.occluded = occluded;
                demo.previous_frame = None;
                if !occluded {
                    demo.resize(demo.window.inner_size());
                }
            }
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
    run_scene(SceneKind::Clear)
}

pub fn run_triangle() -> Result<(), Box<dyn Error>> {
    run_scene(SceneKind::Triangle)
}

pub fn run_indexed_quad() -> Result<(), Box<dyn Error>> {
    run_scene(SceneKind::Quad)
}

pub fn run_triangle_edges() -> Result<(), Box<dyn Error>> {
    run_scene(SceneKind::TriangleEdges)
}

pub fn run_pivot() -> Result<(), Box<dyn Error>> {
    run_scene(SceneKind::Pivot)
}

pub fn run_four_clocks() -> Result<(), Box<dyn Error>> {
    run_scene(SceneKind::FourClocks)
}

pub fn run_planar_primitives() -> Result<(), Box<dyn Error>> {
    run_scene(SceneKind::PlanarPrimitives)
}

pub fn run_local_world_axes() -> Result<(), Box<dyn Error>> {
    run_scene(SceneKind::LocalWorldAxes)
}

fn run_scene(scene: SceneKind) -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoop::new()?;
    let mut app = App {
        scene,
        ..App::default()
    };
    event_loop.run_app(&mut app)?;
    app.error.map_or(Ok(()), Err)
}
