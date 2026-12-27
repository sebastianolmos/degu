use degu_gfx::{InputState, View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Readout};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "scrolling-layers",
    title: "DEGU 022 | Scrolling layers",
    size: [960, 540],
    mount: |view| {
        println!(
            "Scrolling layers: Down/Up changes speed (0.5x, 1x, 2x). D reverses direction. Space pauses or resumes. Enter advances one 1/60 s frame while paused. F1 toggles the debug camera; the mouse wheel zooms it out while active. R resets both cameras."
        );
        let lesson = Lesson::new(view)?;
        let title = title(&lesson.scene.readout());
        Ok(Box::new(NativeScrolling { lesson, title }))
    },
};

struct NativeScrolling {
    lesson: Lesson,
    title: String,
}

fn title(readout: &Readout) -> String {
    let status = if readout.paused { "Paused" } else { "Running" };
    let direction = if readout.direction == "right" {
        "Right"
    } else {
        "Left"
    };
    let camera = if readout.camera == "debug" {
        format!("Camera Debug {:.2}×", readout.zoom)
    } else {
        "Camera Scene".to_owned()
    };
    format!(
        "DEGU 022 | Scrolling layers | Speed {} · {direction} · {status} · {camera}",
        super::format_speed(readout.speed)
    )
}

impl NativeLesson for NativeScrolling {
    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        let changed = match key {
            Key::Named(NamedKey::ArrowDown) => scene.nudge_speed(-1),
            Key::Named(NamedKey::ArrowUp) => scene.nudge_speed(1),
            Key::Character("d" | "D") => scene.toggle_direction(),
            Key::Named(NamedKey::Space) => {
                let paused = scene.readout().paused;
                scene.set_paused(!paused)
            }
            Key::Named(NamedKey::Enter) => scene.step_frame(),
            Key::Named(NamedKey::F1) => scene.toggle_camera(),
            Key::Character("r" | "R") => {
                scene.reset();
                true
            }
            _ => false,
        };
        if !changed {
            return Ok(None);
        }
        self.title = title(&scene.readout());
        Ok(Some(Redraw::Title(self.title.clone())))
    }

    fn input_state(&mut self) -> Option<&mut InputState> {
        Some(&mut self.lesson.input)
    }

    fn wheel(
        &mut self,
        _position: [f64; 2],
        steps: f64,
        _size: [u32; 2],
    ) -> Result<bool, ViewError> {
        Ok(self.lesson.wheel(steps))
    }

    fn frame_mode(&self) -> FrameMode {
        if self.lesson.scene.any_active() {
            FrameMode::Running
        } else {
            FrameMode::Paused
        }
    }

    fn prepare_frame(
        &mut self,
        view: &mut View,
        _size: [u32; 2],
        seconds: f32,
    ) -> Result<(), ViewError> {
        self.lesson
            .prepare(view, view.drawable_size(), f64::from(seconds))
    }

    fn frame_title(&mut self) -> Option<String> {
        let next = title(&self.lesson.scene.readout());
        if next == self.title {
            return None;
        }
        self.title.clone_from(&next);
        Some(next)
    }

    fn reset_timing(&mut self) {
        self.lesson.scene.reset_timing();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scenes::scrolling_layers::{Data, Scene};

    #[test]
    fn title_reports_speed_direction_and_pause_state() {
        let mut scene = Scene::new(Data::load());
        assert_eq!(
            title(&scene.readout()),
            "DEGU 022 | Scrolling layers | Speed 1× · Left · Running · Camera Scene"
        );
        scene.set_speed(2.0);
        scene.toggle_direction();
        assert_eq!(
            title(&scene.readout()),
            "DEGU 022 | Scrolling layers | Speed 2× · Right · Running · Camera Scene"
        );
        scene.set_speed(0.5);
        scene.set_paused(true);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 022 | Scrolling layers | Speed 0.5× · Right · Paused · Camera Scene"
        );
        scene.toggle_camera();
        assert_eq!(
            title(&scene.readout()),
            "DEGU 022 | Scrolling layers | Speed 0.5× · Right · Paused · Camera Debug 0.50×"
        );
        scene.reset();
        assert_eq!(
            title(&scene.readout()),
            "DEGU 022 | Scrolling layers | Speed 1× · Left · Running · Camera Scene"
        );
    }
}
