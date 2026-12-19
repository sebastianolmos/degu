use super::RecoveryDemo;
use crate::native::{NativeEntry, NativeLesson, Redraw};
use degu_gfx::{InputState, View, ViewError};
use winit::keyboard::Key;

pub(crate) const ENTRY: NativeEntry = NativeEntry {
    key: "input-recovery",
    title: "DEGU 010 | Input recovery",
    size: [720, 540],
    mount: |view| {
        let demo = RecoveryDemo::new(view)?;
        println!(
            "Drag the square with the primary button. Hold Shift for horizontal movement. Switch windows during a drag and release outside."
        );
        Ok(Box::new(NativeRecovery {
            feedback: demo.drag.feedback(),
            demo,
        }))
    },
};

struct NativeRecovery {
    demo: RecoveryDemo,
    feedback: &'static str,
}

fn title(feedback: &str) -> String {
    format!("DEGU 010 | Input recovery | {feedback} | Drag square, hold Shift")
}

impl NativeLesson for NativeRecovery {
    fn key_pressed(&mut self, _: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        Ok(None)
    }

    fn input_state(&mut self) -> Option<&mut InputState> {
        Some(&mut self.demo.input)
    }

    fn initial_title(&self) -> Option<String> {
        Some(title(self.feedback))
    }

    fn frame_title(&mut self) -> Option<String> {
        let next = self.demo.drag.feedback();
        let previous = std::mem::replace(&mut self.feedback, next);
        (next != previous).then(|| title(next))
    }

    fn prepare_frame(&mut self, view: &mut View, size: [u32; 2], _: f32) -> Result<(), ViewError> {
        self.demo.update(view, size)
    }
}
