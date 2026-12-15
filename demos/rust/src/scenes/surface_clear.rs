//! The scene chooses the clear color while the host supplies physical pixel sizes.
//! `View` configures the latest nonzero size before acquiring a frame. It refreshes
//! an outdated configuration and recreates a lost surface. The render pass fills
//! the acquired image with `LoadOp::Clear` and keeps it with `StoreOp::Store` for
//! presentation.

use degu_gfx::{View, ViewError};

pub(crate) struct ClearDemo {
    view: View,
    colors: [[f64; 4]; 2],
    amber: bool,
}

impl ClearDemo {
    pub(crate) fn new(mut view: View) -> Result<Self, ViewError> {
        let colors: [[f64; 4]; 2] =
            serde_json::from_str(include_str!("../../../shared/surface-colors.json"))
                .expect("the surface demo palette has two RGBA colors");
        view.set_clear_color(colors[0])?;
        Ok(Self {
            view,
            colors,
            amber: false,
        })
    }

    pub(crate) fn resize(&mut self, width: u32, height: u32) {
        self.view.resize(width, height);
    }

    pub(crate) fn toggle_color(&mut self) -> Result<(), ViewError> {
        let amber = !self.amber;
        self.view.set_clear_color(self.colors[usize::from(amber)])?;
        self.amber = amber;
        Ok(())
    }

    pub(crate) fn draw(&mut self, before_present: impl FnOnce()) -> Result<(), ViewError> {
        self.view.draw(before_present)
    }
}
