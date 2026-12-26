//! Distort a color texture lookup with two clocked UV waves and a linear noise map.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use degu_gfx::{
    StepMode, TextureImage, TexturedMesh, TexturedVertex, TimeStepper, Transform2d,
    UvDistortionParameters, View, ViewError,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Deserialize)]
struct ControlRange {
    min: f64,
    max: f64,
    step: f64,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Initial {
    x_strength: f64,
    y_strength: f64,
    x_speed: f64,
    y_speed: f64,
    noise_enabled: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    background: [f64; 4],
    frame_factor: f64,
    positions: [[f32; 2]; 4],
    uv: [[f32; 2]; 4],
    indices: [u32; 6],
    strength: ControlRange,
    speed: ControlRange,
    initial: Initial,
}

impl Data {
    fn load() -> Self {
        serde_json::from_str(include_str!("../../../../shared/water-on-a-quad.json"))
            .expect("bundled water on a quad data")
    }

    fn mesh(&self) -> Result<TexturedMesh, ViewError> {
        TexturedMesh::from_parts(
            std::array::from_fn::<_, 4, _>(|index| TexturedVertex {
                position: self.positions[index],
                uv: self.uv[index],
            }),
            self.indices,
        )
    }
}

#[cfg(any(not(target_arch = "wasm32"), test))]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Parameter {
    #[default]
    XStrength,
    XSpeed,
    YStrength,
    YSpeed,
}

#[cfg(any(not(target_arch = "wasm32"), test))]
impl Parameter {
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::XStrength => "X strength",
            Self::XSpeed => "X speed",
            Self::YStrength => "Y strength",
            Self::YSpeed => "Y speed",
        }
    }
}

#[cfg(any(target_arch = "wasm32", test))]
fn snap(value: f64, range: &ControlRange) -> Option<f64> {
    if !value.is_finite() || value < range.min || value > range.max {
        return None;
    }
    let snapped = (value / range.step).round() * range.step;
    if (snapped - value).abs() > 1e-9 {
        return None;
    }
    let snapped = (snapped * 1e9).round() / 1e9;
    Some(if snapped == 0.0 { 0.0 } else { snapped })
}

#[cfg(any(not(target_arch = "wasm32"), test))]
fn nudge_value(value: &mut f64, range: &ControlRange, direction: i64) {
    let steps = ((range.max - range.min) / range.step).round() as i64;
    let current = ((*value - range.min) / range.step).round() as i64;
    let next = (current + direction).clamp(0, steps);
    let snapped = (range.min + next as f64 * range.step) * 1e9;
    *value = snapped.round() / 1e9;
    if *value == 0.0 {
        *value = 0.0;
    }
}

fn wrap_phase(phase: f64) -> f64 {
    let wrapped = phase.rem_euclid(1.0);
    if wrapped == 1.0 { 0.0 } else { wrapped }
}

fn phase_for_uniform(phase: f64) -> f32 {
    let rounded = phase as f32;
    if rounded >= 1.0 { 0.0 } else { rounded }
}

fn frame_transform([width, height]: [u32; 2], factor: f64) -> Option<Transform2d> {
    if width == 0 || height == 0 {
        return None;
    }
    let short = f64::from(width.min(height));
    let side = (short * factor).round().clamp(1.0, short) as u32;
    let left = (width - side) / 2;
    let top = (height - side) / 2;
    let width = f64::from(width);
    let height = f64::from(height);
    let side = f64::from(side);
    Some(Transform2d::from_columns([
        [(side / width) as f32, 0.0],
        [0.0, (side / height) as f32],
        [
            ((2.0 * f64::from(left) + side - width) / width) as f32,
            ((height - 2.0 * f64::from(top) - side) / height) as f32,
        ],
    ]))
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    x_strength: f64,
    y_strength: f64,
    x_speed: f64,
    y_speed: f64,
    strength_min: f64,
    strength_max: f64,
    strength_step: f64,
    speed_min: f64,
    speed_max: f64,
    speed_step: f64,
    noise_enabled: bool,
    paused: bool,
}

struct Scene {
    data: Data,
    clock: TimeStepper,
    x_strength: f64,
    y_strength: f64,
    x_speed: f64,
    y_speed: f64,
    noise_enabled: bool,
    paused: bool,
    x_phase: f64,
    y_phase: f64,
    restart: bool,
}

impl Scene {
    fn new(data: Data) -> Self {
        let initial = data.initial;
        let mut clock = TimeStepper::default();
        clock.set_mode(StepMode::Delta);
        Self {
            data,
            clock,
            x_strength: initial.x_strength,
            y_strength: initial.y_strength,
            x_speed: initial.x_speed,
            y_speed: initial.y_speed,
            noise_enabled: initial.noise_enabled,
            paused: false,
            x_phase: 0.0,
            y_phase: 0.0,
            restart: true,
        }
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn set_x_strength(&mut self, value: f64) -> bool {
        let Some(value) = snap(value, &self.data.strength) else {
            return false;
        };
        self.x_strength = value;
        true
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn set_y_strength(&mut self, value: f64) -> bool {
        let Some(value) = snap(value, &self.data.strength) else {
            return false;
        };
        self.y_strength = value;
        true
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn set_x_speed(&mut self, value: f64) -> bool {
        let Some(value) = snap(value, &self.data.speed) else {
            return false;
        };
        self.x_speed = value;
        true
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn set_y_speed(&mut self, value: f64) -> bool {
        let Some(value) = snap(value, &self.data.speed) else {
            return false;
        };
        self.y_speed = value;
        true
    }

    fn set_noise_enabled(&mut self, enabled: bool) {
        self.noise_enabled = enabled;
    }

    fn set_paused(&mut self, paused: bool) {
        if self.paused != paused {
            self.paused = paused;
            self.clock.set_paused(paused);
            self.restart = true;
        }
    }

    fn reset_timing(&mut self) {
        self.clock.reset();
        self.restart = true;
    }

    fn reset(&mut self) {
        let initial = self.data.initial;
        self.x_strength = initial.x_strength;
        self.y_strength = initial.y_strength;
        self.x_speed = initial.x_speed;
        self.y_speed = initial.y_speed;
        self.noise_enabled = initial.noise_enabled;
        self.paused = false;
        self.clock.set_paused(false);
        self.clock.reset();
        self.x_phase = 0.0;
        self.y_phase = 0.0;
        self.restart = true;
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn nudge(&mut self, parameter: Parameter, direction: i64) {
        match parameter {
            Parameter::XStrength => {
                nudge_value(&mut self.x_strength, &self.data.strength, direction)
            }
            Parameter::XSpeed => nudge_value(&mut self.x_speed, &self.data.speed, direction),
            Parameter::YStrength => {
                nudge_value(&mut self.y_strength, &self.data.strength, direction)
            }
            Parameter::YSpeed => nudge_value(&mut self.y_speed, &self.data.speed, direction),
        }
    }

    fn advance(&mut self, elapsed: f64) {
        let restarted = std::mem::take(&mut self.restart);
        let steps = self.clock.advance(if restarted { 0.0 } else { elapsed });
        for _ in 0..steps.count {
            self.x_phase = wrap_phase(self.x_phase + steps.seconds * self.x_speed);
            self.y_phase = wrap_phase(self.y_phase + steps.seconds * self.y_speed);
        }
    }

    fn parameters(&self) -> UvDistortionParameters {
        UvDistortionParameters {
            strength: [self.x_strength as f32, self.y_strength as f32],
            phase: [
                phase_for_uniform(self.x_phase),
                phase_for_uniform(self.y_phase),
            ],
            noise_enabled: self.noise_enabled,
        }
    }

    fn readout(&self) -> Readout {
        Readout {
            x_strength: self.x_strength,
            y_strength: self.y_strength,
            x_speed: self.x_speed,
            y_speed: self.y_speed,
            strength_min: self.data.strength.min,
            strength_max: self.data.strength.max,
            strength_step: self.data.strength.step,
            speed_min: self.data.speed.min,
            speed_max: self.data.speed.max,
            speed_step: self.data.speed.step,
            noise_enabled: self.noise_enabled,
            paused: self.paused,
        }
    }
}

struct Lesson {
    scene: Scene,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.background)?;
        let mesh = data.mesh()?;
        let color = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/water-on-a-quad-color.png"
        ))?;
        let noise = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/water-on-a-quad-noise.png"
        ))?;
        view.set_uv_distortion_mesh(mesh, [color, noise])?;
        Ok(Self {
            scene: Scene::new(data),
        })
    }

    fn prepare(&mut self, view: &mut View, size: [u32; 2], elapsed: f64) -> Result<(), ViewError> {
        let Some(transform) = frame_transform(size, self.scene.data.frame_factor) else {
            self.scene.restart = true;
            return Ok(());
        };
        self.scene.advance(elapsed);
        view.set_transform_2d(transform)?;
        view.set_uv_distortion_parameters(self.scene.parameters())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene() -> Scene {
        Scene::new(Data::load())
    }

    fn near(actual: f64, expected: f64) {
        assert!((actual - expected).abs() < 1e-9, "{actual} != {expected}");
    }

    #[test]
    fn initial_values_match_the_lesson_contract() {
        let scene = scene();
        let readout = scene.readout();
        near(readout.x_strength, 0.04);
        near(readout.y_strength, 0.03);
        near(readout.x_speed, 0.30);
        near(readout.y_speed, 0.20);
        near(readout.strength_min, 0.0);
        near(readout.strength_max, 0.12);
        near(readout.strength_step, 0.01);
        near(readout.speed_min, 0.0);
        near(readout.speed_max, 2.0);
        near(readout.speed_step, 0.05);
        assert!(readout.noise_enabled);
        assert!(!readout.paused);
        assert_eq!(
            scene.parameters(),
            UvDistortionParameters {
                strength: [0.04, 0.03],
                phase: [0.0, 0.0],
                noise_enabled: true,
            }
        );
    }

    #[test]
    fn phases_advance_by_axis_wrap_and_preserve_on_speed_and_pause_changes() {
        let mut scene = scene();
        scene.advance(10.0);
        assert_eq!((scene.x_phase, scene.y_phase), (0.0, 0.0));
        scene.advance(100.0);
        near(scene.x_phase, 0.03);
        near(scene.y_phase, 0.02);

        for invalid in [0.0, -1.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            scene.advance(invalid);
            near(scene.x_phase, 0.03);
            near(scene.y_phase, 0.02);
        }

        assert!(scene.set_x_speed(1.5));
        assert!(scene.set_y_speed(0.0));
        let y = scene.y_phase;
        scene.advance(0.1);
        near(scene.x_phase, 0.18);
        assert_eq!(scene.y_phase, y);
        scene.advance(0.1);
        near(scene.x_phase, 0.33);
        assert_eq!(scene.y_phase, y);

        assert!(scene.set_x_speed(2.0));
        for _ in 0..5 {
            scene.advance(0.1);
        }
        near(scene.x_phase, 0.33);
        assert_eq!(scene.y_phase, y);
        assert!(scene.set_x_speed(0.0));
        scene.advance(0.1);
        near(scene.x_phase, 0.33);
        assert_eq!(scene.y_phase, y);

        scene.set_paused(true);
        let paused = (scene.x_phase, scene.y_phase);
        assert!(scene.set_x_strength(0.12));
        assert!(scene.set_y_strength(0.0));
        assert!(scene.set_x_speed(1.0));
        assert!(scene.set_y_speed(0.5));
        scene.set_noise_enabled(false);
        scene.advance(0.1);
        assert_eq!((scene.x_phase, scene.y_phase), paused);
        let readout = scene.readout();
        near(readout.x_strength, 0.12);
        near(readout.y_strength, 0.0);
        near(readout.x_speed, 1.0);
        near(readout.y_speed, 0.5);
        assert!(!readout.noise_enabled);
        assert!(readout.paused);

        scene.set_paused(false);
        scene.advance(5.0);
        assert_eq!((scene.x_phase, scene.y_phase), paused);
        scene.advance(0.1);
        near(scene.x_phase, wrap_phase(paused.0 + 0.1));
        near(scene.y_phase, wrap_phase(paused.1 + 0.05));
    }

    #[test]
    fn invalid_controls_preserve_state_and_nudges_clamp_to_ranges() {
        let mut scene = scene();
        for invalid in [-0.01, 0.13, 0.045, f64::NAN, f64::INFINITY] {
            assert!(!scene.set_x_strength(invalid));
            assert!(!scene.set_y_strength(invalid));
            near(scene.x_strength, 0.04);
            near(scene.y_strength, 0.03);
        }
        for invalid in [-0.05, 2.05, 0.33, f64::NAN, f64::INFINITY] {
            assert!(!scene.set_x_speed(invalid));
            assert!(!scene.set_y_speed(invalid));
            near(scene.x_speed, 0.30);
            near(scene.y_speed, 0.20);
        }
        scene.nudge(Parameter::XStrength, 1);
        near(scene.x_strength, 0.05);
        for _ in 0..20 {
            scene.nudge(Parameter::YStrength, 1);
        }
        near(scene.y_strength, 0.12);
        scene.nudge(Parameter::XSpeed, -20);
        near(scene.x_speed, 0.0);
        scene.nudge(Parameter::YSpeed, 1);
        near(scene.y_speed, 0.25);
    }

    #[test]
    fn reset_restores_defaults_and_discards_the_first_delta() {
        let mut scene = scene();
        scene.advance(0.0);
        scene.advance(0.1);
        scene.set_paused(true);
        scene.set_x_strength(0.12);
        scene.set_y_speed(1.5);
        scene.set_noise_enabled(false);
        scene.reset();
        assert_eq!(
            scene.parameters(),
            UvDistortionParameters {
                strength: [0.04, 0.03],
                phase: [0.0, 0.0],
                noise_enabled: true,
            }
        );
        assert!(!scene.paused);
        scene.advance(1.0);
        assert_eq!((scene.x_phase, scene.y_phase), (0.0, 0.0));
        scene.advance(0.1);
        near(scene.x_phase, 0.03);
        near(scene.y_phase, 0.02);
    }

    #[test]
    fn reset_timing_and_suspended_frames_keep_the_last_phase() {
        let mut scene = scene();
        scene.advance(0.0);
        scene.advance(0.1);
        let held = (scene.x_phase, scene.y_phase);
        scene.reset_timing();
        scene.advance(0.1);
        assert_eq!((scene.x_phase, scene.y_phase), held);
        scene.advance(0.1);
        assert!(scene.x_phase > held.0);

        let held = (scene.x_phase, scene.y_phase);
        scene.restart = true;
        scene.advance(0.1);
        assert_eq!((scene.x_phase, scene.y_phase), held);

        scene.x_phase = 1.0 - 1.0e-10;
        let phase = scene.parameters().phase[0];
        assert!((0.0..1.0).contains(&phase));
    }

    #[test]
    fn frame_fits_a_centered_square_on_wide_tall_and_odd_extents() {
        let layout = frame_transform([161, 128], 0.75).unwrap();
        let columns = layout.to_columns();
        let pixel = |clip_x: f32, clip_y: f32, size: [u32; 2]| {
            [
                (clip_x + 1.0) * size[0] as f32 / 2.0,
                (1.0 - clip_y) * size[1] as f32 / 2.0,
            ]
        };
        let map = |x: f32, y: f32| {
            [
                columns[0][0] * x + columns[2][0],
                columns[1][1] * y + columns[2][1],
            ]
        };
        let [left, top] = map(-1.0, 1.0);
        let [right, bottom] = map(1.0, -1.0);
        let left_pixel = pixel(left, top, [161, 128]);
        let right_pixel = pixel(right, bottom, [161, 128]);
        assert!((left_pixel[0] - 32.0).abs() < 1e-4);
        assert!((left_pixel[1] - 16.0).abs() < 1e-4);
        assert!((right_pixel[0] - 128.0).abs() < 1e-4);
        assert!((right_pixel[1] - 112.0).abs() < 1e-4);

        for size in [[640, 320], [320, 640]] {
            let columns = frame_transform(size, 0.75).unwrap().to_columns();
            let pixels_x = columns[0][0] * size[0] as f32;
            let pixels_y = columns[1][1] * size[1] as f32;
            assert!((pixels_x - 240.0).abs() < 1e-4);
            assert!((pixels_y - 240.0).abs() < 1e-4);
            assert!(columns[2][0].abs() < 1e-6);
            assert!(columns[2][1].abs() < 1e-6);
        }
        assert!(frame_transform([0, 128], 0.75).is_none());
        assert!(frame_transform([128, 0], 0.75).is_none());
    }

    #[test]
    fn embedded_textures_have_the_lesson_dimensions_and_opaque_data() {
        let color = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/water-on-a-quad-color.png"
        ))
        .unwrap();
        let noise = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/water-on-a-quad-noise.png"
        ))
        .unwrap();
        assert_eq!(color.size(), [256, 256]);
        assert_eq!(noise.size(), [128, 128]);
        assert!(
            color
                .rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .all(|pixel| pixel[3] == 255)
        );
        assert!(
            noise
                .rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .all(|pixel| pixel[3] == 255 && pixel[2] == 0)
        );
        for channel in 0..2 {
            let values: Vec<_> = noise
                .rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .map(|pixel| pixel[channel])
                .collect();
            assert!(values.iter().any(|&value| value < 128));
            assert!(values.iter().any(|&value| value > 128));
        }
    }
}
