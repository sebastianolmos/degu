use degu_gfx::{InputState, View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Readout};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "two-samplers",
    title: "DEGU 018 | Two samplers",
    size: [720, 540],
    mount: |view| {
        let lesson = Lesson::new(view)?;
        println!(
            "Two samplers: drag inside the square in Split to move the cut. M switches mode. Left/Right moves one physical column or changes blend by one percentage point. A/B toggle each filter. R resets."
        );
        let title = title(&lesson.scene.readout());
        Ok(Box::new(NativeTwoSamplers { lesson, title }))
    },
};

struct NativeTwoSamplers {
    lesson: Lesson,
    title: String,
}

fn filter_name(filter: &str) -> &'static str {
    match filter {
        "linear" => "Linear",
        _ => "Nearest",
    }
}

fn title(readout: &Readout) -> String {
    let filters = format!(
        "A {} · B {}",
        filter_name(readout.filter_a),
        filter_name(readout.filter_b)
    );
    match readout.mode {
        "split" => format!(
            "DEGU 018 | Two samplers | Split {}/{} | {filters}",
            readout.split_column, readout.quad_width
        ),
        _ => format!(
            "DEGU 018 | Two samplers | Blend {:.1}% | {filters}",
            readout.blend_weight * 100.0
        ),
    }
}

impl NativeLesson for NativeTwoSamplers {
    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn input_state(&mut self) -> Option<&mut InputState> {
        Some(&mut self.lesson.scene.input)
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        match key {
            Key::Character("m" | "M") => scene.toggle_mode(),
            Key::Named(NamedKey::ArrowLeft) => match scene.mode {
                super::Mode::Split => scene.nudge_split(-1),
                super::Mode::Blend => scene.nudge_blend(-1.0),
            },
            Key::Named(NamedKey::ArrowRight) => match scene.mode {
                super::Mode::Split => scene.nudge_split(1),
                super::Mode::Blend => scene.nudge_blend(1.0),
            },
            Key::Character("a" | "A") => scene.toggle_filter_a(),
            Key::Character("b" | "B") => scene.toggle_filter_b(),
            Key::Character("r" | "R") => scene.reset(),
            _ => return Ok(None),
        }
        self.title = title(&scene.readout());
        Ok(Some(Redraw::Title(self.title.clone())))
    }

    fn prepare_frame(&mut self, view: &mut View, _: [u32; 2], _: f32) -> Result<(), ViewError> {
        self.lesson.prepare(view)
    }

    fn frame_title(&mut self) -> Option<String> {
        let next = title(&self.lesson.scene.readout());
        if next == self.title {
            return None;
        }
        self.title.clone_from(&next);
        Some(next)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use degu_gfx::InputEvent;

    #[test]
    fn native_host_mouse_input_reaches_the_scene_split() {
        let mut lesson = NativeTwoSamplers {
            lesson: Lesson {
                scene: super::super::Scene::new(super::super::Data::load()),
            },
            title: String::new(),
        };
        {
            let input = lesson.input_state().expect("native scene input");
            assert!(input.push(InputEvent::Focus(true)));
            assert!(input.push(InputEvent::Primary {
                down: true,
                position: [100.0, 60.0],
            }));
            assert!(input.push(InputEvent::PointerMoved([150.0, 60.0])));
        }
        lesson.lesson.scene.update_layout([256, 128]);
        lesson.lesson.scene.process_input();
        assert!(lesson.lesson.scene.dragging);
        assert_eq!(lesson.lesson.scene.split_column(), 70);
        assert_eq!(lesson.lesson.scene.split_x(), 150);
    }
}
