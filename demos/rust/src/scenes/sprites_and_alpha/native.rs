use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::Lesson;

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "sprites-and-alpha",
    title: "Sprites and alpha",
    size: [720, 720],
    mount: |view| Ok(Box::new(Lesson::new(view)?)),
};

impl NativeLesson for Lesson {
    fn initial_title(&self) -> Option<String> {
        let state = self.settings;
        let order = if state.swapped { "B → A" } else { "A → B" };
        let face = if state.flipped { "left" } else { "right" };
        let alpha = if state.cutout { "Cutout" } else { "Blend" };
        let filter = if state.nearest { "Nearest" } else { "Linear" };
        let motion = if state.paused { "Paused" } else { "Running" };
        Some(format!(
            "Sprites and alpha | O {order} | F A faces {face} | M {alpha} | N {filter} | Space {motion} | R Reset"
        ))
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let mut state = self.settings;
        match key {
            Key::Named(NamedKey::Space) => state.paused = !state.paused,
            Key::Character("o" | "O") => state.swapped = !state.swapped,
            Key::Character("f" | "F") => state.flipped = !state.flipped,
            Key::Character("m" | "M") => state.cutout = !state.cutout,
            Key::Character("n" | "N") => state.nearest = !state.nearest,
            Key::Character("r" | "R") => {
                self.reset();
                state = self.settings;
            }
            _ => return Ok(None),
        }
        self.configure(state);
        Ok(self.initial_title().map(Redraw::Title))
    }

    fn frame_mode(&self) -> FrameMode {
        if self.settings.paused {
            FrameMode::Paused
        } else {
            FrameMode::Running
        }
    }

    fn prepare_frame(
        &mut self,
        view: &mut View,
        _size: [u32; 2],
        seconds: f32,
    ) -> Result<(), ViewError> {
        let size = view.drawable_size();
        self.prepare(view, size, f64::from(seconds))
    }

    fn reset_timing(&mut self) {
        self.motion.restart = true;
    }
}
