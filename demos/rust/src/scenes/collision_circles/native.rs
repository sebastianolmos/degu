use degu_gfx::{InputState, View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Readout};

/// Distance units traversed per second while an arrow key is held.
const HOLD_UNITS_PER_SECOND: f64 = 60.0;

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "collision-circles",
    title: "DEGU 023 | Collision circles",
    size: [960, 540],
    mount: |view| {
        println!(
            "Collision circles: Left/Right changes distance by one unit, or hold to move continuously. B toggles sprite bounds. C toggles collision circles. 1, 2 and 3 set 70, 44 and 32 units. R resets to 112 with both aids visible."
        );
        let lesson = Lesson::new(view)?;
        let title = title(&lesson.scene.readout());
        Ok(Box::new(NativeCollision {
            lesson,
            title,
            input: InputState::default(),
            hold: HoldMotion::default(),
            hold_direction: 0,
        }))
    },
};

struct NativeCollision {
    lesson: Lesson,
    title: String,
    input: InputState,
    hold: HoldMotion,
    hold_direction: i64,
}

#[derive(Default)]
struct HoldMotion {
    accumulator: f64,
}

impl HoldMotion {
    fn advance(&mut self, seconds: f64, step: u32) -> i64 {
        if !seconds.is_finite() || seconds <= 0.0 {
            return 0;
        }
        let step = f64::from(step.max(1));
        self.accumulator += seconds * HOLD_UNITS_PER_SECOND;
        let steps = (self.accumulator / step).floor();
        if steps < 1.0 {
            return 0;
        }
        self.accumulator -= steps * step;
        steps as i64
    }

    fn reset(&mut self) {
        self.accumulator = 0.0;
    }
}

fn held_direction(input: &InputState) -> i64 {
    match (input.key_down("ArrowLeft"), input.key_down("ArrowRight")) {
        (true, false) => -1,
        (false, true) => 1,
        _ => 0,
    }
}

fn on_off(value: bool) -> &'static str {
    if value { "On" } else { "Off" }
}

fn title(readout: &Readout) -> String {
    format!(
        "DEGU 023 | Collision circles | Distance {} · Radii 26 + 18 = {} · {} | B Bounds {} · C Circles {} | ←/→ Distance · 1 70 · 2 44 · 3 32 · R Reset",
        readout.distance,
        readout.radius_sum,
        readout.contact.label(),
        on_off(readout.sprite_bounds),
        on_off(readout.collision_circles),
    )
}

impl NativeCollision {
    fn refresh_title(&mut self) -> Option<String> {
        let next = title(&self.lesson.scene.readout());
        if next == self.title {
            return None;
        }
        self.title.clone_from(&next);
        Some(next)
    }

    fn advance_held(&mut self, seconds: f64) -> bool {
        let direction = held_direction(&self.input);
        if direction == 0 {
            self.hold_direction = 0;
            self.hold.reset();
            return false;
        }
        if direction != self.hold_direction {
            self.hold_direction = direction;
            self.hold.reset();
        }
        let step = self.lesson.scene.data.distance_range.step;
        let steps = self.hold.advance(seconds, step);
        if steps == 0 {
            return false;
        }
        self.lesson
            .scene
            .move_distance(direction * steps * i64::from(step))
    }
}

impl NativeLesson for NativeCollision {
    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let scene = &mut self.lesson.scene;
        let changed = match key {
            Key::Named(NamedKey::ArrowLeft) => scene.nudge_distance(-1),
            Key::Named(NamedKey::ArrowRight) => scene.nudge_distance(1),
            Key::Character("b" | "B") => scene.toggle_sprite_bounds(),
            Key::Character("c" | "C") => scene.toggle_collision_circles(),
            Key::Character("1") => {
                let distance = scene.data.test_distances.bounds_overlap;
                scene.set_distance(distance)
            }
            Key::Character("2") => {
                let distance = scene.data.test_distances.tangent;
                scene.set_distance(distance)
            }
            Key::Character("3") => {
                let distance = scene.data.test_distances.circle_overlap;
                scene.set_distance(distance)
            }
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
        Some(&mut self.input)
    }

    fn frame_mode(&self) -> FrameMode {
        let range = self.lesson.scene.data.distance_range;
        let active = match held_direction(&self.input) {
            -1 => self.lesson.scene.distance > range.min,
            1 => self.lesson.scene.distance < range.max,
            _ => false,
        };
        if active {
            FrameMode::Running
        } else {
            FrameMode::OnDemand
        }
    }

    fn prepare_frame(
        &mut self,
        view: &mut View,
        _size: [u32; 2],
        seconds: f32,
    ) -> Result<(), ViewError> {
        self.input.take_changes();
        self.advance_held(f64::from(seconds));
        self.lesson.prepare(view, view.drawable_size())
    }

    fn frame_title(&mut self) -> Option<String> {
        self.refresh_title()
    }

    fn reset_timing(&mut self) {
        self.hold.reset();
        self.hold_direction = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scenes::collision_circles::{Contact, Data, Scene};
    use degu_gfx::InputEvent;

    fn input_with_key(code: &str) -> InputState {
        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        input.push(InputEvent::Key {
            code: code.into(),
            down: true,
            repeat: false,
        });
        input
    }

    #[test]
    fn held_arrows_report_direction_and_accumulate_continuous_steps() {
        assert_eq!(held_direction(&InputState::default()), 0);
        assert_eq!(held_direction(&input_with_key("ArrowLeft")), -1);
        assert_eq!(held_direction(&input_with_key("ArrowRight")), 1);
        let mut both = input_with_key("ArrowLeft");
        both.push(InputEvent::Key {
            code: "ArrowRight".into(),
            down: true,
            repeat: false,
        });
        assert_eq!(held_direction(&both), 0);
        both.push(InputEvent::Key {
            code: "ArrowLeft".into(),
            down: false,
            repeat: false,
        });
        assert_eq!(held_direction(&both), 1);

        let mut hold = HoldMotion::default();
        assert_eq!(hold.advance(f64::NAN, 1), 0);
        assert_eq!(hold.advance(-1.0, 1), 0);
        assert_eq!(hold.advance(0.0, 1), 0);
        assert_eq!(hold.advance(1.0 / 120.0, 1), 0);
        assert_eq!(hold.advance(1.0 / 120.0, 1), 1);
        assert_eq!(hold.advance(0.25, 1), 15);
        hold.reset();
        assert_eq!(hold.advance(0.25, 1), 15);
    }

    #[test]
    fn hold_movement_clamps_at_distance_bounds() {
        let mut scene = Scene::new(Data::load());
        assert!(scene.move_distance(10));
        assert_eq!(scene.distance, 122);
        assert!(scene.move_distance(-200));
        assert_eq!(scene.distance, 0);
        assert!(!scene.move_distance(-1));
        assert_eq!(scene.distance, 0);
        assert!(scene.move_distance(1000));
        assert_eq!(scene.distance, 160);
        assert!(!scene.move_distance(1));
    }

    #[test]
    fn title_reports_distance_radii_contact_and_aids() {
        let mut scene = Scene::new(Data::load());
        assert_eq!(
            title(&scene.readout()),
            "DEGU 023 | Collision circles | Distance 112 · Radii 26 + 18 = 44 · Separated | B Bounds On · C Circles On | ←/→ Distance · 1 70 · 2 44 · 3 32 · R Reset"
        );
        scene.set_distance(44);
        scene.set_sprite_bounds(false);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 023 | Collision circles | Distance 44 · Radii 26 + 18 = 44 · Tangent | B Bounds Off · C Circles On | ←/→ Distance · 1 70 · 2 44 · 3 32 · R Reset"
        );
        scene.set_distance(32);
        scene.set_collision_circles(false);
        assert_eq!(scene.readout().contact, Contact::Overlapping);
        assert_eq!(
            title(&scene.readout()),
            "DEGU 023 | Collision circles | Distance 32 · Radii 26 + 18 = 44 · Overlapping | B Bounds Off · C Circles Off | ←/→ Distance · 1 70 · 2 44 · 3 32 · R Reset"
        );
        scene.reset();
        assert_eq!(
            title(&scene.readout()),
            "DEGU 023 | Collision circles | Distance 112 · Radii 26 + 18 = 44 · Separated | B Bounds On · C Circles On | ←/→ Distance · 1 70 · 2 44 · 3 32 · R Reset"
        );
    }
}
