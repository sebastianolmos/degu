use super::OrthographicDemo;
use crate::native::{NativeEntry, NativeLesson, Redraw};
use degu_gfx::{InputState, View, ViewError};
use winit::keyboard::Key;

pub(crate) const ENTRY: NativeEntry = NativeEntry {
    key: "orthographic-view",
    title: "DEGU 011 | Orthographic view | Drag to pan · Wheel to zoom · R to reset",
    size: [960, 600],
    mount: |view| Ok(Box::new(OrthographicDemo::new(view)?)),
};

impl NativeLesson for OrthographicDemo {
    fn key_pressed(&mut self, _: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        Ok(None)
    }

    fn input_state(&mut self) -> Option<&mut InputState> {
        Some(&mut self.input)
    }

    fn wheel(&mut self, position: [f64; 2], steps: f64, size: [u32; 2]) -> Result<bool, ViewError> {
        OrthographicDemo::wheel(self, position, steps, size)
    }

    fn prepare_frame(&mut self, view: &mut View, size: [u32; 2], _: f32) -> Result<(), ViewError> {
        self.update(view, size)
    }
}
