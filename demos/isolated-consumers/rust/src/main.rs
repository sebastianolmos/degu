#[cfg(not(target_arch = "wasm32"))]
#[path = "../branding/window.rs"]
mod branding;

#[cfg(not(target_arch = "wasm32"))]
fn main() -> Result<(), Box<dyn std::error::Error>> {
    use degu_gfx::View;
    use isolated_degu_consumer::set_quad;
    use std::{error::Error, sync::Arc};
    use winit::{
        application::ApplicationHandler,
        dpi::LogicalSize,
        event::{ElementState, WindowEvent},
        event_loop::{ActiveEventLoop, EventLoop},
        keyboard::Key,
        window::{Window, WindowId},
    };

    #[derive(Default)]
    struct App {
        window: Option<(Arc<Window>, View)>,
        alternate: bool,
        failure: Option<Box<dyn Error>>,
    }

    impl App {
        fn open(&mut self, event_loop: &ActiveEventLoop) -> Result<(), Box<dyn Error>> {
            let window = Arc::new(
                event_loop.create_window(
                    branding::window_attributes("isolated-degu-native")
                        .with_title("DEGU 005 — Isolated Rust consumer | D: switch diagonal")
                        .with_inner_size(LogicalSize::new(480, 480)),
                )?,
            );
            let mut view = pollster::block_on(View::from_window(
                Arc::clone(&window),
                event_loop.owned_display_handle(),
            ))?;
            view.set_clear_color([0.02, 0.02, 0.02, 1.0])?;
            set_quad(&mut view, self.alternate)?;
            let size = window.inner_size();
            view.resize(size.width, size.height);
            window.request_redraw();
            self.window = Some((window, view));
            Ok(())
        }
    }

    impl ApplicationHandler for App {
        fn resumed(&mut self, event_loop: &ActiveEventLoop) {
            if self.window.is_none()
                && let Err(error) = self.open(event_loop)
            {
                self.failure = Some(error);
                event_loop.exit();
            }
        }

        fn window_event(&mut self, event_loop: &ActiveEventLoop, id: WindowId, event: WindowEvent) {
            let Some((window, view)) = self.window.as_mut().filter(|(window, _)| window.id() == id)
            else {
                return;
            };
            let result = match event {
                WindowEvent::CloseRequested => {
                    event_loop.exit();
                    Ok(())
                }
                WindowEvent::Resized(size) => {
                    view.resize(size.width, size.height);
                    window.request_redraw();
                    Ok(())
                }
                WindowEvent::RedrawRequested => view.draw(|| window.pre_present_notify()),
                WindowEvent::KeyboardInput { event, .. }
                    if event.state == ElementState::Pressed
                        && !event.repeat
                        && matches!(event.logical_key.as_ref(), Key::Character("d" | "D")) =>
                {
                    self.alternate = !self.alternate;
                    set_quad(view, self.alternate).map(|()| window.request_redraw())
                }
                _ => Ok(()),
            };
            if let Err(error) = result {
                self.failure = Some(error.into());
                event_loop.exit();
            }
        }
    }

    let mut app = App::default();
    EventLoop::new()?.run_app(&mut app)?;
    app.failure.map_or(Ok(()), Err)
}

#[cfg(target_arch = "wasm32")]
fn main() {}
