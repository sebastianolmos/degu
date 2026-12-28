use degu_gfx::{InputState, View, ViewError};
use winit::keyboard::Key;

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::{Lesson, Readout};

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "concurrent-touches",
    title: "DEGU 025 | Concurrent touches",
    size: [960, 540],
    mount: |view| {
        println!(
            "Concurrent touches: Arrow keys move the marker (diagonals are normalized and opposite keys cancel per axis). Space holds Action. M toggles the virtual gamepad. With multitouch, drag the joystick and hold Action together."
        );
        let lesson = Lesson::new(view)?;
        let title = title(&lesson.scene.readout);
        Ok(Box::new(NativeConcurrent {
            lesson,
            input: InputState::default(),
            title,
        }))
    },
};

struct NativeConcurrent {
    lesson: Lesson,
    input: InputState,
    title: String,
}

pub(super) fn title(readout: &Readout) -> String {
    let visibility = if readout.gamepad_visible {
        "Gamepad shown"
    } else {
        "Gamepad hidden"
    };
    let joystick = if readout.joystick_held {
        "Joystick held"
    } else {
        "Joystick idle"
    };
    let button = if readout.button_held {
        "Button held"
    } else {
        "Button idle"
    };
    let action = if readout.action {
        "Action on"
    } else {
        "Action off"
    };
    format!(
        "DEGU 025 | Concurrent touches | {visibility} \u{00b7} {joystick} \u{00b7} {button} | Direction {:.2}, {:.2} | {action}",
        readout.direction[0], readout.direction[1]
    )
}

impl NativeLesson for NativeConcurrent {
    fn key_pressed(&mut self, _: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        Ok(None)
    }

    fn input_state(&mut self) -> Option<&mut InputState> {
        Some(&mut self.input)
    }

    fn accepts_pointer_input(&self) -> bool {
        false
    }

    fn uses_mouse_touch(&self) -> bool {
        true
    }

    fn initial_title(&self) -> Option<String> {
        Some(self.title.clone())
    }

    fn frame_mode(&self) -> FrameMode {
        FrameMode::OnDemand
    }

    fn prepare_frame(
        &mut self,
        view: &mut View,
        size: [u32; 2],
        _seconds: f32,
    ) -> Result<(), ViewError> {
        self.lesson.update(view, &mut self.input, size)
    }

    fn frame_title(&mut self) -> Option<String> {
        let next = title(&self.lesson.scene.readout);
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

    fn readout() -> Readout {
        Readout {
            gamepad_visible: true,
            joystick_held: false,
            button_held: false,
            keyboard_move: false,
            keyboard_action: false,
            direction: [0.0, 0.0],
            action: false,
        }
    }

    #[test]
    fn title_reports_visibility_controls_direction_and_action() {
        assert_eq!(
            title(&readout()),
            "DEGU 025 | Concurrent touches | Gamepad shown \u{00b7} Joystick idle \u{00b7} Button idle | Direction 0.00, 0.00 | Action off"
        );
        assert_eq!(
            title(&Readout {
                gamepad_visible: false,
                joystick_held: false,
                button_held: false,
                keyboard_move: true,
                keyboard_action: true,
                direction: [1.0, 0.0],
                action: true,
            }),
            "DEGU 025 | Concurrent touches | Gamepad hidden \u{00b7} Joystick idle \u{00b7} Button idle | Direction 1.00, 0.00 | Action on"
        );
        assert_eq!(
            title(&Readout {
                gamepad_visible: true,
                joystick_held: true,
                button_held: true,
                keyboard_move: false,
                keyboard_action: false,
                direction: [0.0, -1.0],
                action: true,
            }),
            "DEGU 025 | Concurrent touches | Gamepad shown \u{00b7} Joystick held \u{00b7} Button held | Direction 0.00, -1.00 | Action on"
        );
    }
}
