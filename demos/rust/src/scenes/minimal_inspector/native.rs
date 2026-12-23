use super::InspectorDemo;
use crate::native::{NativeEntry, NativeLesson, Redraw};
use degu_gfx::{InputState, View, ViewError};

pub(crate) const ENTRY: NativeEntry = NativeEntry {
    key: "minimal-inspector",
    title: "DEGU 012 | Minimal inspector",
    size: [900, 600],
    mount: |view| Ok(Box::new(InspectorDemo::new(view)?)),
};

impl NativeLesson for InspectorDemo {
    fn key_pressed(
        &mut self,
        _: winit::keyboard::Key<&str>,
        _: &mut View,
    ) -> Result<Option<Redraw>, ViewError> {
        Ok(None)
    }

    fn input_state(&mut self) -> Option<&mut InputState> {
        Some(&mut self.input)
    }

    fn set_pixels_per_point(&mut self, scale: f32) {
        self.scale = scale;
    }

    fn prepare_frame(&mut self, view: &mut View, size: [u32; 2], _: f32) -> Result<(), ViewError> {
        self.update(view, size)
    }
}
