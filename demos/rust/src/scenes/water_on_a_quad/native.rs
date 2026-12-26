use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Parameter, Readout};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "water-on-a-quad",
    title: "DEGU 019 | Water on a quad",
    size: [720, 540],
    mount: |view| {
        let lesson = Lesson::new(view)?;
        println!(
            "Water on a quad: 1 selects X strength, 2 X speed, 3 Y strength, 4 Y speed. Left/Right adjusts the selected value. N toggles noise. Space pauses or resumes. R resets and selects X strength."
        );
        let selected = Parameter::default();
        let title = title(&lesson.scene.readout(), selected);
        Ok(Box::new(NativeWaterOnAQuad {
            lesson,
            selected,
            title,
        }))
    },
};

struct NativeWaterOnAQuad {
    lesson: Lesson,
    selected: Parameter,
    title: String,
}

fn title(readout: &Readout, selected: Parameter) -> String {
    let noise = if readout.noise_enabled {
        "Noise on"
    } else {
        "Noise off"
    };
    let motion = if readout.paused { "Paused" } else { "Running" };
    format!(
        "DEGU 019 | Water on a quad | X strength {:.0}% · X speed {:.2} cycles/s · Y strength {:.0}% · Y speed {:.2} cycles/s · {noise} · {motion} | Selected: {}",
        readout.x_strength * 100.0,
        readout.x_speed,
        readout.y_strength * 100.0,
        readout.y_speed,
        selected.label()
    )
}

impl NativeLesson for NativeWaterOnAQuad {
    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        match key {
            Key::Character("1") => self.selected = Parameter::XStrength,
            Key::Character("2") => self.selected = Parameter::XSpeed,
            Key::Character("3") => self.selected = Parameter::YStrength,
            Key::Character("4") => self.selected = Parameter::YSpeed,
            Key::Named(NamedKey::ArrowLeft) => scene.nudge(self.selected, -1),
            Key::Named(NamedKey::ArrowRight) => scene.nudge(self.selected, 1),
            Key::Character("n" | "N") => scene.set_noise_enabled(!scene.noise_enabled),
            Key::Named(NamedKey::Space) => scene.set_paused(!scene.paused),
            Key::Character("r" | "R") => {
                scene.reset();
                self.selected = Parameter::default();
            }
            _ => return Ok(None),
        }
        self.title = title(&scene.readout(), self.selected);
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
            .prepare(view, view.drawable_size(), seconds.into())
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
    use crate::scenes::water_on_a_quad::{Data, Scene};

    #[test]
    fn title_reports_selected_parameter_values_noise_and_pause() {
        let mut scene = Scene::new(Data::load());
        assert_eq!(
            title(&scene.readout(), Parameter::XStrength),
            "DEGU 019 | Water on a quad | X strength 4% · X speed 0.30 cycles/s · Y strength 3% · Y speed 0.20 cycles/s · Noise on · Running | Selected: X strength"
        );
        scene.set_paused(true);
        scene.set_noise_enabled(false);
        assert_eq!(
            title(&scene.readout(), Parameter::YSpeed),
            "DEGU 019 | Water on a quad | X strength 4% · X speed 0.30 cycles/s · Y strength 3% · Y speed 0.20 cycles/s · Noise off · Paused | Selected: Y speed"
        );
    }
}
