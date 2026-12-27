use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Readout, SpriteReadout};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "atlas-playback",
    title: "DEGU 021 | Atlas playback",
    size: [720, 480],
    mount: |view| {
        println!(
            "Atlas playback: 1 selects sprite A, 2 selects sprite B. S cycles the selected source. Left/Right changes frames per second. M toggles Loop/Once. Space pauses or resumes. Enter restarts the selected sprite. R resets both and selects A."
        );
        let lesson = Lesson::new(view)?;
        let title = title(&lesson.scene.readout(), 0);
        Ok(Box::new(NativeAtlas {
            lesson,
            selected: 0,
            title,
        }))
    },
};

struct NativeAtlas {
    lesson: Lesson,
    selected: usize,
    title: String,
}

fn sprite_summary(label: &str, sprite: &SpriteReadout) -> String {
    let source = match sprite.region {
        Some([x, y, width, height]) => {
            format!("{} ({x}, {y}, {width}, {height})", sprite.source_label)
        }
        None => format!("{} full PNG", sprite.source_label),
    };
    let mode = match sprite.mode {
        "once" => "Once",
        _ => "Loop",
    };
    let status = match sprite.status {
        "completed" => "Completed",
        "paused" => "Paused",
        _ => "Running",
    };
    format!(
        "{label}: {source} · {}/{} · {} fps · {mode} · {status} · completions {}",
        sprite.frame, sprite.frame_count, sprite.fps, sprite.completions
    )
}

fn title(readout: &Readout, selected: usize) -> String {
    let selected = match selected {
        0 => "A",
        _ => "B",
    };
    format!(
        "DEGU 021 | Atlas playback | {} | {} | Selected: {selected}",
        sprite_summary("A", &readout.sprites[0]),
        sprite_summary("B", &readout.sprites[1]),
    )
}

impl NativeLesson for NativeAtlas {
    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        match key {
            Key::Character("1") => self.selected = 0,
            Key::Character("2") => self.selected = 1,
            Key::Character("s" | "S") => {
                scene.cycle_source(self.selected);
            }
            Key::Named(NamedKey::ArrowLeft) => scene.nudge_fps(self.selected, -1),
            Key::Named(NamedKey::ArrowRight) => scene.nudge_fps(self.selected, 1),
            Key::Character("m" | "M") => {
                scene.toggle_mode(self.selected);
            }
            Key::Named(NamedKey::Space) => {
                let paused = scene.readout().sprites[self.selected].paused;
                scene.set_paused(self.selected, !paused);
            }
            Key::Named(NamedKey::Enter) => {
                scene.restart(self.selected);
            }
            Key::Character("r" | "R") => {
                scene.reset();
                self.selected = 0;
            }
            _ => return Ok(None),
        }
        self.title = title(&scene.readout(), self.selected);
        Ok(Some(Redraw::Title(self.title.clone())))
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
        let completed = self
            .lesson
            .prepare(view, view.drawable_size(), f64::from(seconds))?;
        if !completed.is_empty() {
            let readout = self.lesson.scene.readout();
            for index in completed {
                let label = if index == 0 { "A" } else { "B" };
                let sprite = &readout.sprites[index];
                println!(
                    "Atlas playback: {label} completed Once after {} frames at {} fps ({}).",
                    sprite.frame_count, sprite.fps, sprite.status
                );
            }
        }
        Ok(())
    }

    fn frame_title(&mut self) -> Option<String> {
        let next = title(&self.lesson.scene.readout(), self.selected);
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
    use crate::scenes::atlas_playback::{Data, Mode, Scene, Source};

    #[test]
    fn title_reports_source_frame_rate_mode_status_count_and_selection() {
        let mut scene = Scene::new(Data::load());
        assert_eq!(
            title(&scene.readout(), 0),
            "DEGU 021 | Atlas playback | A: Degu atlas (0, 0, 32, 32) · 1/6 · 4 fps · Loop · Running · completions 0 | B: Degu atlas (0, 0, 32, 32) · 1/6 · 8 fps · Loop · Running · completions 0 | Selected: A"
        );
        scene.set_source(0, Source::DeguSeparate);
        scene.set_mode(0, Mode::Once);
        scene.set_paused(0, true);
        assert_eq!(
            title(&scene.readout(), 1),
            "DEGU 021 | Atlas playback | A: Degu separate frames full PNG · 1/6 · 4 fps · Once · Paused · completions 0 | B: Degu atlas (0, 0, 32, 32) · 1/6 · 8 fps · Loop · Running · completions 0 | Selected: B"
        );
    }
}
