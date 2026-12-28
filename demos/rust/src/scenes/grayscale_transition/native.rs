use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Readout};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "grayscale-transition",
    title: "DEGU 024 | Grayscale transition",
    size: [960, 540],
    mount: |view| {
        println!(
            "Grayscale transition: G plays or repeats the transition. Space pauses or resumes. Left/Right adjusts grayscale by 1%; Home and End select 0% and 100%. R resets the scene."
        );
        let lesson = Lesson::new(view)?;
        let title = title(&lesson.scene.readout());
        Ok(Box::new(NativeGrayscale { lesson, title }))
    },
};

struct NativeGrayscale {
    lesson: Lesson,
    title: String,
}

fn state_label(state: &str) -> &'static str {
    match state {
        "ready" => "Ready",
        "running" => "Running",
        "paused" => "Paused",
        "complete" => "Complete",
        _ => "Unknown",
    }
}

fn title(readout: &Readout) -> String {
    format!(
        "DEGU 024 | Grayscale transition | Grayscale {}% \u{00b7} {}",
        readout.grayscale,
        state_label(readout.state)
    )
}

impl NativeLesson for NativeGrayscale {
    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        let max = scene.data.transition.controls.grayscale_max;
        let changed = match key {
            Key::Character("g" | "G") => scene.play_transition(),
            Key::Named(NamedKey::Space) => {
                let paused = scene.readout().paused;
                scene.set_paused(!paused)
            }
            Key::Named(NamedKey::ArrowLeft) => scene.nudge_grayscale(-1),
            Key::Named(NamedKey::ArrowRight) => scene.nudge_grayscale(1),
            Key::Named(NamedKey::Home) => scene.set_grayscale(0),
            Key::Named(NamedKey::End) => scene.set_grayscale(max),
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
    use crate::scenes::grayscale_transition::{Data, Scene};

    fn advance_by(scene: &mut Scene, seconds: f64) {
        let mut remaining = seconds;
        while remaining > 1e-12 {
            let step = remaining.min(0.1);
            scene.advance(step);
            remaining -= step;
        }
    }

    #[test]
    fn title_reports_percentage_and_transition_state() {
        let mut scene = Scene::new(Data::load());
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 0% \u{00b7} Ready"
        );
        scene.play_transition();
        advance_by(&mut scene, 0.1);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 10% \u{00b7} Running"
        );
        advance_by(&mut scene, 0.15);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 25% \u{00b7} Running"
        );
        advance_by(&mut scene, 0.25);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 50% \u{00b7} Running"
        );
        advance_by(&mut scene, 0.5);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 100% \u{00b7} Complete"
        );
        scene.set_paused(true);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 100% \u{00b7} Paused"
        );
        scene.set_grayscale(50);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 50% \u{00b7} Paused"
        );
        scene.reset();
        assert_eq!(
            title(&scene.readout()),
            "DEGU 024 | Grayscale transition | Grayscale 0% \u{00b7} Ready"
        );
    }
}
