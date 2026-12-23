use std::time::Duration;

use degu_gfx::{ControlPanel, View, ViewError};
use winit::keyboard::{Key, NamedKey};

use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};

use super::IndependentClocks;

pub(crate) const NATIVE: NativeEntry = NativeEntry {
    key: "independent-clocks",
    title: "DEGU 013 - Independent clocks",
    size: [860, 620],
    mount: |view| {
        let lesson = IndependentClocks::new(view)?;
        let panel = ControlPanel::new("Independent clocks".into(), vec![])
            .expect("read-only panel has no widget descriptors to validate");
        view.set_control_panel(Some(panel));
        Ok(Box::new(NativeClocks {
            lesson,
            title: String::new(),
            pixels_per_point: 1.0,
        }))
    },
};

struct NativeClocks {
    lesson: IndependentClocks,
    title: String,
    pixels_per_point: f32,
}

impl NativeClocks {
    fn shortcuts_and_state(&self) -> String {
        let timing = &self.lesson.timing;
        let mode = if timing.fixed { "Fixed" } else { "Delta" };
        let motion = if timing.paused { "Paused" } else { "Running" };
        let rate = if timing.draw_rate == 0 {
            "Max".into()
        } else {
            timing.draw_rate.to_string()
        };
        format!("M: {mode} | Space: {motion} | R: {rate}")
    }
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
        let title = format!(
            "Independent clocks | {} | {}",
            self.shortcuts_and_state(),
            self.lesson.timing.feedback()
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

    fn set_pixels_per_point(&mut self, scale: f32) {
        self.pixels_per_point = scale;
    }

    fn prepare_frame(&mut self, view: &mut View, size: [u32; 2], _: f32) -> Result<(), ViewError> {
        let panel = view
            .control_panel()
            .expect("the lesson attaches a status panel");
        panel.set_status_text(&format!(
            "{}\n{}",
            self.shortcuts_and_state(),
            self.lesson.timing.feedback()
        ));
        let _ = panel.update(size, self.pixels_per_point, []);
        self.lesson.prepare_draw(view, size)
    }
}
