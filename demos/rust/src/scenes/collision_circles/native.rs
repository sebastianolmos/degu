use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Readout};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "collision-circles",
    title: "DEGU 023 | Collision circles",
    size: [960, 540],
    mount: |view| {
        println!(
            "Collision circles: Left/Right changes distance by one unit. B toggles sprite bounds. C toggles collision circles. 1, 2 and 3 set 70, 44 and 32 units. R resets to 112 with both aids visible."
        );
        let lesson = Lesson::new(view)?;
        let title = title(&lesson.scene.readout());
        Ok(Box::new(NativeCollision { lesson, title }))
    },
};

struct NativeCollision {
    lesson: Lesson,
    title: String,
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

    fn prepare_frame(
        &mut self,
        view: &mut View,
        _size: [u32; 2],
        _seconds: f32,
    ) -> Result<(), ViewError> {
        self.lesson.prepare(view, view.drawable_size())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scenes::collision_circles::{Contact, Data, Scene};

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
