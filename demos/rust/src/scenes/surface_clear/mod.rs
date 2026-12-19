//! The scene chooses the clear color while the host supplies physical pixel sizes.
//! `View` configures the latest nonzero size before acquiring a frame. It refreshes
//! an outdated configuration and recreates a lost surface. The render pass fills
//! the acquired image with `LoadOp::Clear` and keeps it with `StoreOp::Store` for
//! presentation.

use degu_gfx::{View, ViewError};

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;

pub(crate) struct ClearDemo {
    colors: [[f64; 4]; 2],
    amber: bool,
}

impl ClearDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        let colors: [[f64; 4]; 2] =
            serde_json::from_str(include_str!("../../../../shared/surface-colors.json"))
                .expect("the surface demo palette has two RGBA colors");
        view.set_clear_color(colors[0])?;
        Ok(Self {
            colors,
            amber: false,
        })
    }

    pub(crate) fn toggle_color(&mut self, view: &mut View) -> Result<(), ViewError> {
        let amber = !self.amber;
        view.set_clear_color(self.colors[usize::from(amber)])?;
        self.amber = amber;
        Ok(())
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use crate::native::{NativeEntry, NativeLesson, Redraw};
    use winit::keyboard::{Key, NamedKey};

    pub(crate) const ENTRY: NativeEntry = NativeEntry {
        key: "surface-clear",
        title: "DEGU 001 - Surface Clear",
        size: [640, 480],
        mount: |view| Ok(Box::new(ClearDemo::new(view)?)),
    };

    impl NativeLesson for ClearDemo {
        fn key_pressed(
            &mut self,
            key: Key<&str>,
            view: &mut View,
        ) -> Result<Option<Redraw>, ViewError> {
            if key == Key::Named(NamedKey::Space) {
                self.toggle_color(view)?;
                return Ok(Some(Redraw::Frame));
            }
            Ok(crate::scenes::extent_shortcut(&key))
        }
    }
}
