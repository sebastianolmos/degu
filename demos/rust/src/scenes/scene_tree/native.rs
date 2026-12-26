use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::Lesson;

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "scene-tree",
    title: "Scene tree",
    size: [720, 720],
    mount: |view| {
        Ok(Box::new(NativeSceneTree {
            lesson: Lesson::new(view)?,
            title_elapsed: 0.0,
        }))
    },
};

struct NativeSceneTree {
    lesson: Lesson,
    title_elapsed: f32,
}

impl NativeLesson for NativeSceneTree {
    fn initial_title(&self) -> Option<String> {
        let readout = self.lesson.scene.readout().ok()?;
        let vehicle = ["A", "B"][readout.vehicle];
        let wheel = ["Front", "Rear"][readout.wheel];
        let [lx, ly] = readout.local;
        let [wx, wy] = readout.world;
        let motion = if readout.paused { " Paused" } else { "" };
        Some(format!(
            "Scene tree | {vehicle} {wheel} · Local ({lx:.2},{ly:.2}) · World ({wx:.2},{wy:.2}) · {:.1}°{motion} | 1/2 ←/→ F Space R",
            readout.degrees
        ))
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        match key {
            Key::Character("1" | "2") => {
                scene.select(usize::from(key == Key::Character("2")), scene.wheel);
            }
            Key::Character("f" | "F") => {
                scene.select(scene.vehicle, 1 - scene.wheel);
            }
            Key::Named(NamedKey::ArrowLeft | NamedKey::ArrowRight) => {
                let step = scene.data.offset_step;
                let limit = scene.data.offset_limit;
                let delta = if key == Key::Named(NamedKey::ArrowLeft) {
                    -step
                } else {
                    step
                };
                let offset = scene.vehicles[scene.vehicle].offset;
                scene.set_offset((offset + delta).clamp(-limit, limit))?;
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
