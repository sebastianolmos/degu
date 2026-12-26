use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::Lesson;

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "moon-orbit",
    title: "Moon orbit",
    size: [720, 720],
    mount: |view| {
        Ok(Box::new(NativeMoonOrbit {
            lesson: Lesson::new(view)?,
            title_elapsed: 0.0,
        }))
    },
};

struct NativeMoonOrbit {
    lesson: Lesson,
    title_elapsed: f32,
}

impl NativeLesson for NativeMoonOrbit {
    fn initial_title(&self) -> Option<String> {
        let readout = self.lesson.scene.readout().ok()?;
        let motion = if readout.paused { "Paused" } else { "Running" };
        Some(format!(
            "Moon orbit | Planet {:.0}° · Scale {:.2}× · Distance {:.2} · {motion} | Q/E ↓/↑ Space R",
            readout.rotation, readout.scale, readout.distance
        ))
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        match key {
            Key::Character("q" | "Q") => {
                let min = scene.data.rotation.min;
                let max = scene.data.rotation.max;
                let step = scene.data.rotation.step;
                scene.set_rotation((scene.rotation - step).clamp(min, max))?;
            }
            Key::Character("e" | "E") => {
                let min = scene.data.rotation.min;
                let max = scene.data.rotation.max;
                let step = scene.data.rotation.step;
                scene.set_rotation((scene.rotation + step).clamp(min, max))?;
            }
            Key::Named(NamedKey::ArrowDown) => {
                let min = scene.data.scale.min;
                let max = scene.data.scale.max;
                let step = scene.data.scale.step;
                scene.set_scale((scene.scale - step).clamp(min, max))?;
            }
            Key::Named(NamedKey::ArrowUp) => {
                let min = scene.data.scale.min;
                let max = scene.data.scale.max;
                let step = scene.data.scale.step;
                scene.set_scale((scene.scale + step).clamp(min, max))?;
            }
            Key::Named(NamedKey::Space) => scene.set_paused(!scene.paused),
            Key::Character("r" | "R") => scene.reset()?,
            _ => return Ok(None),
        }
        self.title_elapsed = 0.0;
        Ok(self.initial_title().map(Redraw::Title))
    }

    fn frame_mode(&self) -> FrameMode {
        if self.lesson.scene.paused {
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
        self.title_elapsed += seconds;
        self.lesson
            .prepare(view, view.drawable_size(), seconds.into())
    }

    fn frame_title(&mut self) -> Option<String> {
        if self.title_elapsed < 0.1 {
            return None;
        }
        self.title_elapsed = 0.0;
        self.initial_title()
    }

    fn reset_timing(&mut self) {
        self.lesson.scene.restart = true;
        self.title_elapsed = 0.0;
    }
}
