use degu_gfx::{View, ViewError};

pub(super) struct ClearDemo {
    view: View,
    colors: [[f64; 4]; 2],
    amber: bool,
}

impl ClearDemo {
    pub(super) fn new(mut view: View) -> Result<Self, ViewError> {
        let colors: [[f64; 4]; 2] =
            serde_json::from_str(include_str!("../../shared/surface-colors.json"))
                .expect("the surface demo palette has two RGBA colors");
        view.set_clear_color(colors[0])?;
        Ok(Self {
            view,
            colors,
            amber: false,
        })
    }

    pub(super) fn resize(&mut self, width: u32, height: u32) {
        self.view.resize(width, height);
    }

    pub(super) fn toggle_color(&mut self) -> Result<(), ViewError> {
        let amber = !self.amber;
        self.view.set_clear_color(self.colors[usize::from(amber)])?;
        self.amber = amber;
        Ok(())
    }

    pub(super) fn draw(&mut self, before_present: impl FnOnce()) -> Result<(), ViewError> {
        self.view.draw(before_present)
    }
}
