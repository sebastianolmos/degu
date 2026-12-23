use std::time::Duration;

use degu_gfx::{View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::IndependentClocks;

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "independent-clocks",
    title: "DEGU 013 - Independent clocks",
    size: [860, 620],
    mount: |view| {
        Ok(Box::new(NativeClocks {
            lesson: IndependentClocks::new(view)?,
            title: String::new(),
        }))
    },
};

struct NativeClocks {
    lesson: IndependentClocks,
    title: String,
}

impl NativeLesson for NativeClocks {
    fn key_pressed(&mut self, key: Key<&str>, _: &mut View) -> Result<Option<Redraw>, ViewError> {
        let timing = &mut self.lesson.timing;
        match key {
            Key::Character("m" | "M") => timing.set_fixed(!timing.fixed),
            Key::Named(NamedKey::Space) => timing.set_paused(!timing.paused),
            Key::Character("r" | "R") => timing.set_draw_rate(match timing.draw_rate {
                0 => 30,
                30 => 15,
                _ => 0,
            }),
            _ => return Ok(None),
        }
        Ok(Some(Redraw::Frame))
    }

    fn frame_title(&mut self) -> Option<String> {
        let timing = &self.lesson.timing;
        let mode = if timing.fixed { "Fixed" } else { "Delta" };
        let motion = if timing.paused { "Paused" } else { "Running" };
        let rate = if timing.draw_rate == 0 {
            "Max".into()
        } else {
            timing.draw_rate.to_string()
        };
        let title = format!(
            "Independent clocks | M: {mode} | Space: {motion} | R: {rate} | {}",
            timing.feedback()
        );
        if title == self.title {
            return None;
        }
        self.title = title.clone();
        Some(title)
    }

    fn frame_mode(&self) -> FrameMode {
        FrameMode::Independent
    }

    fn tick_frame(&mut self, elapsed: f64) -> bool {
        self.lesson.timing.tick(elapsed)
    }

    fn tick_interval(&self) -> Option<Duration> {
        // Keep sampling simulation while the lesson skips draws.
        (self.lesson.timing.draw_rate != 0).then(|| Duration::from_secs_f64(1.0 / 120.0))
    }

    fn reset_timing(&mut self) {
        self.lesson.timing.reset();
    }

    fn prepare_frame(&mut self, view: &mut View, size: [u32; 2], _: f32) -> Result<(), ViewError> {
        self.lesson.prepare_draw(view, size)
    }
}
