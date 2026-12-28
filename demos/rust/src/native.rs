//! Native window, input dispatch, frame scheduling and presentation for lessons.

pub(crate) mod registry;

#[path = "../../shared/branding/window.rs"]
mod branding;

use std::{
    error::Error,
    sync::Arc,
    time::{Duration, Instant},
};

use degu_gfx::{CanvasMetrics, InputEvent, InputState, TouchInputEvent, View, ViewError};
use winit::{
    application::ApplicationHandler,
    dpi::{LogicalSize, PhysicalSize},
    event::{ElementState, MouseButton, MouseScrollDelta, WindowEvent},
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop, EventLoopProxy},
    keyboard::{Key, KeyCode, PhysicalKey},
    window::{Window, WindowId},
};

pub(crate) struct NativeEntry {
    pub(crate) key: &'static str,
    pub(crate) title: &'static str,
    pub(crate) size: [u32; 2],
    pub(crate) mount: fn(&mut View) -> Result<Box<dyn NativeLesson>, ViewError>,
}

/// The lesson interprets keys and chooses when it needs frames. The host owns
/// windows, timing, view resize and presentation.
pub(crate) trait NativeLesson {
    /// Give lessons with background work a way to request an on-demand frame.
    fn start(&mut self, _view: &mut View, _wake: EventLoopProxy<()>) {}

    fn key_pressed(&mut self, key: Key<&str>, view: &mut View)
    -> Result<Option<Redraw>, ViewError>;

    fn input_state(&mut self) -> Option<&mut InputState> {
        None
    }

    /// Whether window pointer events reach the normalized input state.
    fn accepts_pointer_input(&self) -> bool {
        true
    }

    /// Route mouse presses and drags through the touch channel as one contact.
    fn uses_mouse_touch(&self) -> bool {
        false
    }

    fn set_pixels_per_point(&mut self, _scale: f32) {}

    fn wheel(
        &mut self,
        _position: [f64; 2],
        _steps: f64,
        _size: [u32; 2],
    ) -> Result<bool, ViewError> {
        Ok(false)
    }

    fn initial_title(&self) -> Option<String> {
        None
    }

    /// Report a title change caused by the input processed during this frame.
    fn frame_title(&mut self) -> Option<String> {
        None
    }

    fn frame_mode(&self) -> FrameMode {
        FrameMode::OnDemand
    }

    fn prepare_frame(
        &mut self,
        _view: &mut View,
        _size: [u32; 2],
        _seconds: f32,
    ) -> Result<(), ViewError> {
        Ok(())
    }

    fn tick_frame(&mut self, _elapsed: f64) -> bool {
        true
    }

    fn reset_timing(&mut self) {}

    fn tick_interval(&self) -> Option<Duration> {
        None
    }
}

pub(crate) enum Redraw {
    Frame,
    Title(String),
    Extent(ExtentOverride),
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum FrameMode {
    OnDemand,
    Paused,
    Running,
    Independent,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum ExtentOverride {
    #[default]
    WindowSize,
    ZeroWidth,
    ZeroHeight,
}

impl ExtentOverride {
    fn drawable_size(self, size: PhysicalSize<u32>) -> PhysicalSize<u32> {
        match self {
            Self::WindowSize => size,
            Self::ZeroWidth => PhysicalSize::new(0, size.height),
            Self::ZeroHeight => PhysicalSize::new(size.width, 0),
        }
    }
}

const MOUSE_TOUCH_ID: i32 = -1;

#[derive(Default)]
struct MouseTouch {
    active: bool,
}

impl MouseTouch {
    fn down(&mut self, position: Option<[f64; 2]>) -> Option<TouchInputEvent> {
        if self.active {
            return None;
        }
        let position = position?;
        self.active = true;
        Some(TouchInputEvent::Start {
            id: MOUSE_TOUCH_ID,
            position,
        })
    }

    fn moved(&mut self, position: Option<[f64; 2]>) -> Option<TouchInputEvent> {
        if !self.active {
            return None;
        }
        match position {
            Some(position) => Some(TouchInputEvent::Move {
                id: MOUSE_TOUCH_ID,
                position,
            }),
            None => {
                self.active = false;
                Some(TouchInputEvent::Cancel { id: MOUSE_TOUCH_ID })
            }
        }
    }

    fn up(&mut self) -> Option<TouchInputEvent> {
        self.active.then(|| {
            self.active = false;
            TouchInputEvent::End { id: MOUSE_TOUCH_ID }
        })
    }

    fn cancel(&mut self) -> Option<TouchInputEvent> {
        self.active.then(|| {
            self.active = false;
            TouchInputEvent::Cancel { id: MOUSE_TOUCH_ID }
        })
    }

    fn reset(&mut self) {
        self.active = false;
    }
}

struct App {
    entry: &'static NativeEntry,
    wake: EventLoopProxy<()>,
    demo: Option<NativeDemo>,
    error: Option<Box<dyn Error>>,
}

struct NativeDemo {
    view: View,
    lesson: Box<dyn NativeLesson>,
    window: Arc<Window>,
    extent_override: ExtentOverride,
    drawable_size: PhysicalSize<u32>,
    cursor: Option<[f64; 2]>,
    mouse_touch: MouseTouch,
    occluded: bool,
    suspended: bool,
    previous_frame: Option<Instant>,
}

impl NativeDemo {
    fn open(
        event_loop: &ActiveEventLoop,
        entry: &NativeEntry,
        wake: EventLoopProxy<()>,
    ) -> Result<Self, Box<dyn Error>> {
        let [width, height] = entry.size;
        let window = Arc::new(
            event_loop.create_window(
                branding::window_attributes("degu-demos")
                    .with_title(entry.title)
                    .with_inner_size(LogicalSize::new(width, height)),
            )?,
        );
        let mut view = pollster::block_on(View::from_window(
            Arc::clone(&window),
            event_loop.owned_display_handle(),
        ))?;
        let mut lesson = (entry.mount)(&mut view)?;
        lesson.start(&mut view, wake);
        if let Some(title) = lesson.initial_title() {
            window.set_title(&title);
        }
        let mut demo = Self {
            view,
            lesson,
            window,
            extent_override: ExtentOverride::default(),
            drawable_size: PhysicalSize::new(0, 0),
            cursor: None,
            mouse_touch: MouseTouch::default(),
            occluded: false,
            suspended: false,
            previous_frame: None,
        };
        demo.resize(demo.window.inner_size());
        demo.set_input_focus(demo.window.has_focus());
        Ok(demo)
    }

    fn resize(&mut self, size: PhysicalSize<u32>) {
        let size = self.extent_override.drawable_size(size);
        if size != self.drawable_size {
            self.reset_input_geometry();
        }
        self.view.resize(size.width, size.height);
        self.drawable_size = size;
        if size.width == 0 || size.height == 0 {
            self.reset_timing();
        }
        self.window.request_redraw();
    }

    fn input(&mut self, event: InputEvent) {
        if let Some(input) = self.lesson.input_state()
            && input.push(event)
        {
            self.window.request_redraw();
        }
    }

    fn input_touch(&mut self, event: TouchInputEvent) {
        if let Some(input) = self.lesson.input_state()
            && input.push_touch(event)
        {
            self.window.request_redraw();
        }
    }

    fn set_input_focus(&mut self, focused: bool) {
        if !focused {
            self.mouse_touch.reset();
        }
        self.input(InputEvent::Focus(focused));
    }

    fn reset_input_geometry(&mut self) {
        self.cursor = None;
        self.mouse_touch.reset();
        if let Some(input) = self.lesson.input_state() {
            input.reset_pointer();
        }
    }

    fn pointer_at_cursor(&self) -> Option<[f64; 2]> {
        let cursor = self.cursor?;
        self.pointer_position(cursor)
    }

    fn pointer_position(&self, cursor: [f64; 2]) -> Option<[f64; 2]> {
        let [width, height] = self.view.drawable_size();
        let position = CanvasMetrics {
            origin: [0.0; 2],
            css_size: [
                self.drawable_size.width.into(),
                self.drawable_size.height.into(),
            ],
            drawable_size: [width, height],
        }
        .position(cursor)?;
        (position[0] >= 0.0
            && position[0] < f64::from(width)
            && position[1] >= 0.0
            && position[1] < f64::from(height))
        .then_some(position)
    }

    fn move_pointer(&mut self, cursor: [f64; 2]) {
        self.cursor = Some(cursor);
        self.input(
            self.pointer_position(cursor)
                .map_or(InputEvent::PointerLeft, InputEvent::PointerMoved),
        );
    }

    fn primary(&mut self, down: bool) {
        let position = self.cursor.and_then(|cursor| self.pointer_position(cursor));
        match position {
            Some(position) => self.input(InputEvent::Primary { down, position }),
            None => self.input(InputEvent::PointerLeft),
        }
    }

    fn wheel(&mut self, delta: MouseScrollDelta) -> Result<(), ViewError> {
        let Some(point) = self.cursor.and_then(|cursor| self.pointer_position(cursor)) else {
            return Ok(());
        };
        let steps = match delta {
            MouseScrollDelta::LineDelta(_, y) => f64::from(y),
            MouseScrollDelta::PixelDelta(point) => point.y / (40.0 * self.window.scale_factor()),
        };
        if self.lesson.wheel(point, steps, self.view.drawable_size())? {
            self.window.request_redraw();
        }
        Ok(())
    }

    fn physical_key(&mut self, key: PhysicalKey, down: bool, repeat: bool) {
        if let PhysicalKey::Code(code) = key {
            let code = match code {
                KeyCode::SuperLeft => "MetaLeft".into(),
                KeyCode::SuperRight => "MetaRight".into(),
                _ => format!("{code:?}"),
            };
            self.input(InputEvent::Key { code, down, repeat });
        }
    }

    fn key_pressed(&mut self, key: Key<&str>) -> Result<(), ViewError> {
        let Some(redraw) = self.lesson.key_pressed(key, &mut self.view)? else {
            return Ok(());
        };
        if matches!(
            self.lesson.frame_mode(),
            FrameMode::OnDemand | FrameMode::Paused
        ) {
            self.previous_frame = None;
        }
        match redraw {
            Redraw::Frame => {}
            Redraw::Title(title) => self.window.set_title(&title),
            Redraw::Extent(extent) => {
                self.extent_override = extent;
                self.resize(self.window.inner_size());
                return Ok(());
            }
        }
        self.window.request_redraw();
        Ok(())
    }

    fn draw(&mut self) -> Result<(), ViewError> {
        if self.lesson.frame_mode() == FrameMode::Independent {
            return self.tick_independent();
        }
        let Some((seconds, continue_drawing)) = frame_timing(
            self.lesson.frame_mode(),
            self.drawable_size,
            self.occluded,
            &mut self.previous_frame,
            Instant::now(),
        ) else {
            return Ok(());
        };
        let size = if self.lesson.input_state().is_some() {
            self.view.drawable_size()
        } else {
            [self.drawable_size.width, self.drawable_size.height]
        };
        let scale = self.window.scale_factor() as f32;
        self.lesson
            .set_pixels_per_point(scale * size[0] as f32 / self.drawable_size.width as f32);
        self.lesson.prepare_frame(&mut self.view, size, seconds)?;
        if let Some(title) = self.lesson.frame_title() {
            self.window.set_title(&title);
        }
        self.view.draw(|| self.window.pre_present_notify())?;
        if continue_drawing {
            self.window.request_redraw();
        }
        Ok(())
    }

    fn drawable(&self) -> bool {
        !self.occluded
            && !self.suspended
            && self.drawable_size.width != 0
            && self.drawable_size.height != 0
    }

    fn reset_timing(&mut self) {
        self.previous_frame = None;
        self.lesson.reset_timing();
    }

    fn tick_independent(&mut self) -> Result<(), ViewError> {
        if !self.drawable() {
            return Ok(());
        }
        let now = Instant::now();
        let elapsed = self
            .previous_frame
            .replace(now)
            .map_or(0.0, |previous| now.duration_since(previous).as_secs_f64());
        if self.lesson.tick_frame(elapsed) {
            let size = self.view.drawable_size();
            let scale = self.window.scale_factor() as f32;
            self.lesson
                .set_pixels_per_point(scale * size[0] as f32 / self.drawable_size.width as f32);
            self.lesson.prepare_frame(&mut self.view, size, 0.0)?;
            self.view.draw(|| self.window.pre_present_notify())?;
        }
        if let Some(title) = self.lesson.frame_title() {
            self.window.set_title(&title);
        }
        if self.lesson.tick_interval().is_none() {
            self.window.request_redraw();
        }
        Ok(())
    }
}

fn frame_timing(
    mode: FrameMode,
    size: PhysicalSize<u32>,
    occluded: bool,
    previous_frame: &mut Option<Instant>,
    now: Instant,
) -> Option<(f32, bool)> {
    if mode == FrameMode::Running && !occluded && size.width != 0 && size.height != 0 {
        let seconds = previous_frame
            .replace(now)
            .map_or(0.0, |previous| now.duration_since(previous).as_secs_f32());
        return Some((seconds, true));
    }
    *previous_frame = None;
    if occluded && mode != FrameMode::OnDemand {
        return None;
    }
    Some((0.0, false))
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
            demo.suspended = false;
            demo.resize(demo.window.inner_size());
            demo.set_input_focus(demo.window.has_focus());
            return;
        }
        match NativeDemo::open(event_loop, self.entry, self.wake.clone()) {
            Ok(demo) => self.demo = Some(demo),
            Err(error) => self.fail(event_loop, error),
        }
    }

    fn user_event(&mut self, _: &ActiveEventLoop, (): ()) {
        if let Some(demo) = &self.demo {
            demo.window.request_redraw();
        }
    }

    fn suspended(&mut self, _: &ActiveEventLoop) {
        if let Some(demo) = &mut self.demo {
            demo.suspended = true;
            demo.reset_timing();
            demo.set_input_focus(false);
        }
    }

    fn about_to_wait(&mut self, event_loop: &ActiveEventLoop) {
        let Some(demo) = &self.demo else { return };
        if demo.lesson.frame_mode() != FrameMode::Independent {
            return;
        }
        event_loop.set_control_flow(ControlFlow::Wait);
        if demo.drawable()
            && let Some(interval) = demo.lesson.tick_interval()
            && let Some(previous) = demo.previous_frame
        {
            let deadline = previous + interval;
            if deadline > Instant::now() {
                event_loop.set_control_flow(ControlFlow::WaitUntil(deadline));
            } else {
                demo.window.request_redraw();
            }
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
            WindowEvent::ScaleFactorChanged { .. } => {
                demo.reset_input_geometry();
                demo.resize(demo.window.inner_size());
            }
            WindowEvent::Focused(focused) => demo.set_input_focus(focused),
            WindowEvent::Occluded(occluded) => {
                demo.occluded = occluded;
                demo.reset_timing();
                if !occluded {
                    demo.resize(demo.window.inner_size());
                }
                demo.set_input_focus(!occluded && demo.window.has_focus());
            }
            WindowEvent::CursorMoved { position, .. } => {
                if demo.lesson.uses_mouse_touch() {
                    demo.cursor = Some([position.x, position.y]);
                    let point = demo.pointer_at_cursor();
                    if let Some(event) = demo.mouse_touch.moved(point) {
                        demo.input_touch(event);
                    }
                } else if demo.lesson.accepts_pointer_input() {
                    demo.move_pointer([position.x, position.y]);
                }
            }
            WindowEvent::CursorLeft { .. } => {
                if demo.lesson.uses_mouse_touch() {
                    demo.cursor = None;
                    if let Some(event) = demo.mouse_touch.cancel() {
                        demo.input_touch(event);
                    }
                } else if demo.lesson.accepts_pointer_input() {
                    demo.cursor = None;
                    demo.input(InputEvent::PointerLeft);
                }
            }
            WindowEvent::MouseInput {
                state,
                button: MouseButton::Left,
                ..
            } => {
                if demo.lesson.uses_mouse_touch() {
                    let event = if state == ElementState::Pressed {
                        let point = demo.pointer_at_cursor();
                        demo.mouse_touch.down(point)
                    } else {
                        demo.mouse_touch.up()
                    };
                    if let Some(event) = event {
                        demo.input_touch(event);
                    }
                } else if demo.lesson.accepts_pointer_input() {
                    demo.primary(state == ElementState::Pressed);
                }
            }
            WindowEvent::MouseWheel { delta, .. } => {
                if let Err(error) = demo.wheel(delta) {
                    self.fail(event_loop, error.into());
                }
            }
            WindowEvent::KeyboardInput {
                event,
                is_synthetic,
                ..
            } => {
                let down = event.state == ElementState::Pressed;
                if !is_synthetic {
                    demo.physical_key(event.physical_key, down, event.repeat);
                }
                if down
                    && !event.repeat
                    && let Err(error) = demo.key_pressed(event.logical_key.as_ref())
                {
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

fn run_scene(entry: &'static NativeEntry) -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoop::new()?;
    let mut app = App {
        entry,
        wake: event_loop.create_proxy(),
        demo: None,
        error: None,
    };
    event_loop.run_app(&mut app)?;
    app.error.map_or(Ok(()), Err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn only_running_lessons_schedule_successive_frames() {
        let size = PhysicalSize::new(640, 480);
        let start = Instant::now();
        let next = start + Duration::from_millis(50);
        let mut clock = None;
        assert_eq!(
            frame_timing(FrameMode::OnDemand, size, false, &mut clock, start),
            Some((0.0, false))
        );
        assert_eq!(
            frame_timing(FrameMode::Running, size, false, &mut clock, start),
            Some((0.0, true))
        );
        assert_eq!(
            frame_timing(FrameMode::Running, size, false, &mut clock, next),
            Some((0.05, true))
        );
        assert_eq!(
            frame_timing(FrameMode::Paused, size, false, &mut clock, next),
            Some((0.0, false))
        );
        assert_eq!(
            frame_timing(FrameMode::Running, size, false, &mut clock, next),
            Some((0.0, true))
        );
    }

    #[test]
    fn animation_resumes_without_elapsed_time_from_zero_size_or_occlusion() {
        let size = PhysicalSize::new(640, 480);
        let start = Instant::now();
        let restore = start + Duration::from_secs(30);
        for (inactive_size, occluded, expected) in [
            (PhysicalSize::new(0, 480), false, Some((0.0, false))),
            (PhysicalSize::new(640, 0), false, Some((0.0, false))),
            (size, true, None),
        ] {
            let mut clock = Some(start);
            assert_eq!(
                frame_timing(
                    FrameMode::Running,
                    inactive_size,
                    occluded,
                    &mut clock,
                    restore
                ),
                expected
            );
            assert_eq!(
                frame_timing(FrameMode::Running, size, false, &mut clock, restore),
                Some((0.0, true))
            );
        }
    }

    #[test]
    fn mouse_touch_maps_one_contact_and_preserves_held_keys() {
        let mut mouse = MouseTouch::default();
        assert_eq!(mouse.down(None), None);
        assert_eq!(
            mouse.down(Some([10.0, 20.0])),
            Some(TouchInputEvent::Start {
                id: MOUSE_TOUCH_ID,
                position: [10.0, 20.0],
            })
        );
        assert_eq!(mouse.down(Some([30.0, 40.0])), None);
        assert_eq!(
            mouse.moved(Some([12.0, 22.0])),
            Some(TouchInputEvent::Move {
                id: MOUSE_TOUCH_ID,
                position: [12.0, 22.0],
            })
        );
        assert_eq!(
            mouse.moved(None),
            Some(TouchInputEvent::Cancel { id: MOUSE_TOUCH_ID })
        );
        assert_eq!(mouse.moved(Some([1.0, 2.0])), None);
        assert_eq!(mouse.up(), None);
        mouse.reset();
        assert_eq!(mouse.moved(Some([1.0, 2.0])), None);
        assert!(mouse.down(Some([0.0, 0.0])).is_some());
        assert_eq!(
            mouse.up(),
            Some(TouchInputEvent::End { id: MOUSE_TOUCH_ID })
        );
        assert_eq!(mouse.up(), None);
        assert!(mouse.down(Some([0.0, 0.0])).is_some());
        assert_eq!(
            mouse.cancel(),
            Some(TouchInputEvent::Cancel { id: MOUSE_TOUCH_ID })
        );
        assert_eq!(mouse.cancel(), None);

        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        input.push(InputEvent::Key {
            code: "ArrowRight".into(),
            down: true,
            repeat: false,
        });
        assert!(input.push_touch(TouchInputEvent::Start {
            id: MOUSE_TOUCH_ID,
            position: [1.0, 2.0],
        }));
        assert!(input.push_touch(TouchInputEvent::Cancel { id: MOUSE_TOUCH_ID }));
        assert!(input.key_down("ArrowRight"));
        assert_eq!(input.touches().count(), 0);
    }

    #[test]
    fn extent_overrides_keep_the_other_window_dimension() {
        let size = PhysicalSize::new(720, 640);
        assert_eq!(ExtentOverride::WindowSize.drawable_size(size), size);
        assert_eq!(
            ExtentOverride::ZeroWidth.drawable_size(size),
            PhysicalSize::new(0, 640)
        );
        assert_eq!(
            ExtentOverride::ZeroHeight.drawable_size(size),
            PhysicalSize::new(720, 0)
        );
    }
}
