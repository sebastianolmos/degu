use std::collections::BTreeSet;

use crate::{
    Camera2d, CameraFrame2d, ColliderOverlay2d, PixelRect, TouchInputEvent, ViewError,
    collider_overlay_2d::ColliderOverlay2dDraw,
};

/// Linear RGBA components in `[0, 1]` with straight alpha for a gamepad palette entry.
pub type VirtualGamepadColor = [f32; 4];

/// Colors for the gamepad base, joystick knob and action button in both states.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct VirtualGamepadPalette {
    /// Joystick base disk.
    pub base: VirtualGamepadColor,
    /// Joystick knob at rest.
    pub knob: VirtualGamepadColor,
    /// Joystick knob while a contact owns the joystick.
    pub knob_active: VirtualGamepadColor,
    /// Action button at rest.
    pub button: VirtualGamepadColor,
    /// Action button while a contact owns the button.
    pub button_active: VirtualGamepadColor,
}

/// Configuration for one optional virtual gamepad on a view.
///
/// Board and control coordinates use logical units from the top left, with X
/// right and Y down. The view fits the board with one fixed scale independent
/// of the game camera and converts contact pixels with the same framing.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct VirtualGamepadConfig {
    /// Positive logical board width and height.
    pub board_size: [f32; 2],
    /// Joystick center in logical units from the top left.
    pub joystick_center: [f32; 2],
    /// Positive joystick base and touch-zone radius.
    pub joystick_radius: f32,
    /// Positive knob radius smaller than the joystick radius.
    pub knob_radius: f32,
    /// Dead zone in logical units, at least zero and below the joystick radius.
    pub dead_zone: f32,
    /// Action button center in logical units from the top left.
    pub button_center: [f32; 2],
    /// Positive action button radius.
    pub button_radius: f32,
    /// Linear RGBA colors in `[0, 1]` with straight alpha.
    pub palette: VirtualGamepadPalette,
}

/// Effective action values produced by the virtual gamepad.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct VirtualGamepadState {
    /// Continuous direction with X right and Y up, with length at most 1.
    pub direction: [f32; 2],
    /// Whether a contact currently owns and holds the action button.
    pub button_down: bool,
}

impl VirtualGamepadConfig {
    pub(crate) fn validate(&self) -> Result<(), ViewError> {
        let finite = |value: f32| value.is_finite();
        let positive = |value: f32| value.is_finite() && value > 0.0;
        let valid_color = |color: VirtualGamepadColor| {
            color
                .into_iter()
                .all(|channel| finite(channel) && (0.0..=1.0).contains(&channel))
        };
        if !self.board_size.into_iter().all(positive)
            || !self.joystick_center.into_iter().all(finite)
            || !self.button_center.into_iter().all(finite)
            || !positive(self.joystick_radius)
            || !positive(self.knob_radius)
            || self.knob_radius >= self.joystick_radius
            || !finite(self.dead_zone)
            || self.dead_zone < 0.0
            || self.dead_zone >= self.joystick_radius
            || !positive(self.button_radius)
            || !valid_color(self.palette.base)
            || !valid_color(self.palette.knob)
            || !valid_color(self.palette.knob_active)
            || !valid_color(self.palette.button)
            || !valid_color(self.palette.button_active)
        {
            return Err(ViewError::InvalidVirtualGamepadConfig);
        }
        let board = self.board_size.map(f64::from);
        let zones = [
            (
                self.joystick_center.map(f64::from),
                f64::from(self.joystick_radius),
            ),
            (
                self.button_center.map(f64::from),
                f64::from(self.button_radius),
            ),
        ];
        for ([x, y], radius) in zones {
            if x - radius < 0.0
                || y - radius < 0.0
                || x + radius > board[0]
                || y + radius > board[1]
            {
                return Err(ViewError::InvalidVirtualGamepadConfig);
            }
        }
        let dx = f64::from(self.joystick_center[0]) - f64::from(self.button_center[0]);
        let dy = f64::from(self.joystick_center[1]) - f64::from(self.button_center[1]);
        let separation = f64::from(self.joystick_radius) + f64::from(self.button_radius);
        if dx * dx + dy * dy <= separation * separation {
            return Err(ViewError::InvalidVirtualGamepadConfig);
        }
        Ok(())
    }
}

pub(crate) struct VirtualGamepad {
    config: Option<VirtualGamepadConfig>,
    camera: Option<Camera2d>,
    visible: bool,
    active_ids: BTreeSet<i32>,
    joystick_owner: Option<i32>,
    joystick_contact: Option<[f64; 2]>,
    button_owner: Option<i32>,
    state: VirtualGamepadState,
    draw: ColliderOverlay2dDraw,
}

impl Default for VirtualGamepad {
    fn default() -> Self {
        Self {
            config: None,
            camera: None,
            visible: true,
            active_ids: BTreeSet::new(),
            joystick_owner: None,
            joystick_contact: None,
            button_owner: None,
            state: VirtualGamepadState::default(),
            draw: ColliderOverlay2dDraw::default(),
        }
    }
}

impl VirtualGamepad {
    pub(crate) fn set_config(
        &mut self,
        config: Option<VirtualGamepadConfig>,
    ) -> Result<(), ViewError> {
        let Some(config) = config else {
            self.config = None;
            self.camera = None;
            self.visible = true;
            self.neutralize();
            return Ok(());
        };
        config.validate()?;
        let [width, height] = config.board_size.map(f64::from);
        let camera = Camera2d::new([width, height], [width * 0.5, height * 0.5], 1.0)
            .map_err(|_| ViewError::InvalidVirtualGamepadConfig)?;
        let was_configured = self.config.is_some();
        self.config = Some(config);
        self.camera = Some(camera);
        if !was_configured {
            self.visible = true;
        }
        self.neutralize();
        Ok(())
    }

    pub(crate) fn set_visible(&mut self, visible: bool) {
        if self.visible == visible {
            return;
        }
        self.visible = visible;
        self.neutralize();
    }

    pub(crate) fn is_active(&self) -> bool {
        self.visible && self.config.is_some()
    }

    pub(crate) fn neutralize(&mut self) {
        self.active_ids.clear();
        self.joystick_owner = None;
        self.joystick_contact = None;
        self.button_owner = None;
        self.state = VirtualGamepadState::default();
    }

    pub(crate) fn update(
        &mut self,
        changes: &[TouchInputEvent],
        drawable: [u32; 2],
    ) -> VirtualGamepadState {
        let Some(config) = self.config else {
            self.neutralize();
            return self.state;
        };
        if !self.visible || drawable.contains(&0) {
            self.neutralize();
            return self.state;
        }
        let Some(frame) = self.frame(drawable) else {
            self.neutralize();
            return self.state;
        };
        for event in changes {
            match *event {
                TouchInputEvent::Start { id, position } => {
                    if !finite_position(position) || self.active_ids.contains(&id) {
                        continue;
                    }
                    let Some(logical) = pixel_to_logical(frame, config.board_size, position) else {
                        continue;
                    };
                    self.active_ids.insert(id);
                    let [joystick_x, joystick_y] = config.joystick_center.map(f64::from);
                    let joystick_radius = f64::from(config.joystick_radius);
                    let in_joystick = {
                        let dx = logical[0] - joystick_x;
                        let dy = logical[1] - joystick_y;
                        dx * dx + dy * dy <= joystick_radius * joystick_radius
                    };
                    if self.joystick_owner.is_none() && in_joystick {
                        self.joystick_owner = Some(id);
                        self.joystick_contact = Some(logical);
                        continue;
                    }
                    let [button_x, button_y] = config.button_center.map(f64::from);
                    let button_radius = f64::from(config.button_radius);
                    let in_button = {
                        let dx = logical[0] - button_x;
                        let dy = logical[1] - button_y;
                        dx * dx + dy * dy <= button_radius * button_radius
                    };
                    if self.button_owner.is_none() && in_button {
                        self.button_owner = Some(id);
                    }
                }
                TouchInputEvent::Move { id, position } => {
                    if !finite_position(position)
                        || self.joystick_owner != Some(id)
                        || !self.active_ids.contains(&id)
                    {
                        continue;
                    }
                    if let Some(logical) = pixel_to_logical(frame, config.board_size, position) {
                        self.joystick_contact = Some(logical);
                    }
                }
                TouchInputEvent::End { id } | TouchInputEvent::Cancel { id } => {
                    if !self.active_ids.remove(&id) {
                        continue;
                    }
                    if self.joystick_owner == Some(id) {
                        self.joystick_owner = None;
                        self.joystick_contact = None;
                    }
                    if self.button_owner == Some(id) {
                        self.button_owner = None;
                    }
                }
            }
        }
        self.state = VirtualGamepadState {
            direction: joystick_direction(config, self.joystick_contact),
            button_down: self.button_owner.is_some(),
        };
        self.state
    }

    fn frame(&self, drawable: [u32; 2]) -> Option<CameraFrame2d> {
        self.camera?.frame(drawable).ok().flatten()
    }

    fn overlays(&self) -> Vec<ColliderOverlay2d> {
        let Some(config) = self.config else {
            return Vec::new();
        };
        let height = f64::from(config.board_size[1]);
        let joystick = [
            f64::from(config.joystick_center[0]),
            height - f64::from(config.joystick_center[1]),
        ];
        let travel = f64::from(config.joystick_radius) - f64::from(config.knob_radius);
        let knob = [
            joystick[0] + f64::from(self.state.direction[0]) * travel,
            joystick[1] + f64::from(self.state.direction[1]) * travel,
        ];
        let button = [
            f64::from(config.button_center[0]),
            height - f64::from(config.button_center[1]),
        ];
        let base_color = config.palette.base;
        let knob_color = if self.joystick_owner.is_some() {
            config.palette.knob_active
        } else {
            config.palette.knob
        };
        let button_color = if self.button_owner.is_some() {
            config.palette.button_active
        } else {
            config.palette.button
        };
        let disk = |center: [f64; 2], radius: f32, color| ColliderOverlay2d::Circle {
            center: [center[0] as f32, center[1] as f32],
            radius,
            color,
        };
        vec![
            disk(joystick, config.joystick_radius, base_color),
            disk(knob, config.knob_radius, knob_color),
            disk(button, config.button_radius, button_color),
        ]
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        bindings: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
        drawable: [u32; 2],
    ) -> Option<PixelRect> {
        if !self.is_active() {
            return None;
        }
        let frame = self.frame(drawable)?;
        let overlays = self.overlays();
        self.draw.set(frame.world_to_clip(), &overlays).ok()?;
        self.draw.prepare(device, queue, bindings, format);
        Some(frame.clip_rect())
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        self.draw.draw(pass);
    }
}

fn finite_position(position: [f64; 2]) -> bool {
    position.into_iter().all(f64::is_finite)
}

fn pixel_to_logical(
    frame: CameraFrame2d,
    board_size: [f32; 2],
    pixel: [f64; 2],
) -> Option<[f64; 2]> {
    let world = frame.pixel_to_world(pixel).ok()?;
    let logical = [world[0], f64::from(board_size[1]) - world[1]];
    logical.into_iter().all(f64::is_finite).then_some(logical)
}

fn joystick_direction(config: VirtualGamepadConfig, contact: Option<[f64; 2]>) -> [f32; 2] {
    let Some([x, y]) = contact else {
        return [0.0, 0.0];
    };
    let dx = x - f64::from(config.joystick_center[0]);
    let dy = f64::from(config.joystick_center[1]) - y;
    let distance = dx.hypot(dy);
    let dead_zone = f64::from(config.dead_zone);
    let radius = f64::from(config.joystick_radius);
    if distance <= dead_zone || distance == 0.0 {
        return [0.0, 0.0];
    }
    let amount = ((distance - dead_zone) / (radius - dead_zone)).clamp(0.0, 1.0);
    [
        (dx / distance * amount) as f32,
        (dy / distance * amount) as f32,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> VirtualGamepadConfig {
        VirtualGamepadConfig {
            board_size: [480.0, 270.0],
            joystick_center: [72.0, 202.0],
            joystick_radius: 40.0,
            knob_radius: 18.0,
            dead_zone: 6.0,
            button_center: [408.0, 202.0],
            button_radius: 36.0,
            palette: VirtualGamepadPalette {
                base: [0.1, 0.14, 0.18, 1.0],
                knob: [0.75, 0.8, 0.85, 1.0],
                knob_active: [0.2, 0.75, 1.0, 1.0],
                button: [0.2, 0.55, 0.35, 1.0],
                button_active: [1.0, 0.55, 0.15, 1.0],
            },
        }
    }

    fn logical_pixel(
        config: VirtualGamepadConfig,
        drawable: [u32; 2],
        logical: [f64; 2],
    ) -> [f64; 2] {
        let [width, height] = config.board_size.map(f64::from);
        let camera = Camera2d::new([width, height], [width * 0.5, height * 0.5], 1.0).unwrap();
        camera
            .frame(drawable)
            .unwrap()
            .unwrap()
            .world_to_pixel([logical[0], height - logical[1]])
            .unwrap()
    }

    fn start(id: i32, position: [f64; 2]) -> TouchInputEvent {
        TouchInputEvent::Start { id, position }
    }

    fn moved(id: i32, position: [f64; 2]) -> TouchInputEvent {
        TouchInputEvent::Move { id, position }
    }

    fn close(actual: [f32; 2], expected: [f32; 2]) {
        assert!(
            actual
                .into_iter()
                .zip(expected)
                .all(|(a, b)| (a - b).abs() < 1e-6),
            "expected {expected:?}, read {actual:?}"
        );
    }

    #[test]
    fn virtual_gamepad_validates_config_and_preserves_state_on_rejection() {
        let valid = config();
        valid.validate().unwrap();
        let mut gamepad = VirtualGamepad::default();
        gamepad.set_config(Some(valid)).unwrap();
        let touches = [
            start(1, logical_pixel(valid, [480, 270], [112.0, 202.0])),
            start(2, logical_pixel(valid, [480, 270], [408.0, 202.0])),
        ];
        let active = gamepad.update(&touches, [480, 270]);
        assert_eq!(
            active,
            VirtualGamepadState {
                direction: [1.0, 0.0],
                button_down: true,
            }
        );

        let invalid_configs = [
            VirtualGamepadConfig {
                board_size: [0.0, 270.0],
                ..valid
            },
            VirtualGamepadConfig {
                board_size: [-480.0, 270.0],
                ..valid
            },
            VirtualGamepadConfig {
                board_size: [f32::NAN, 270.0],
                ..valid
            },
            VirtualGamepadConfig {
                board_size: [480.0, f32::INFINITY],
                ..valid
            },
            VirtualGamepadConfig {
                joystick_center: [f32::NAN, 202.0],
                ..valid
            },
            VirtualGamepadConfig {
                button_center: [f32::INFINITY, 202.0],
                ..valid
            },
            VirtualGamepadConfig {
                joystick_radius: 0.0,
                ..valid
            },
            VirtualGamepadConfig {
                joystick_radius: -40.0,
                ..valid
            },
            VirtualGamepadConfig {
                joystick_radius: f32::NAN,
                ..valid
            },
            VirtualGamepadConfig {
                knob_radius: 0.0,
                ..valid
            },
            VirtualGamepadConfig {
                knob_radius: 40.0,
                ..valid
            },
            VirtualGamepadConfig {
                knob_radius: 41.0,
                ..valid
            },
            VirtualGamepadConfig {
                button_radius: -36.0,
                ..valid
            },
            VirtualGamepadConfig {
                button_radius: f32::INFINITY,
                ..valid
            },
            VirtualGamepadConfig {
                dead_zone: -1.0,
                ..valid
            },
            VirtualGamepadConfig {
                dead_zone: 40.0,
                ..valid
            },
            VirtualGamepadConfig {
                dead_zone: f32::NAN,
                ..valid
            },
            VirtualGamepadConfig {
                palette: VirtualGamepadPalette {
                    base: [1.0, 0.0, 0.0, 1.1],
                    ..valid.palette
                },
                ..valid
            },
            VirtualGamepadConfig {
                palette: VirtualGamepadPalette {
                    knob: [f32::NAN, 0.0, 0.0, 1.0],
                    ..valid.palette
                },
                ..valid
            },
            VirtualGamepadConfig {
                palette: VirtualGamepadPalette {
                    knob_active: [0.0, 0.0, 0.0, -0.1],
                    ..valid.palette
                },
                ..valid
            },
            VirtualGamepadConfig {
                palette: VirtualGamepadPalette {
                    button: [0.0, 0.0, f32::INFINITY, 1.0],
                    ..valid.palette
                },
                ..valid
            },
            VirtualGamepadConfig {
                palette: VirtualGamepadPalette {
                    button_active: [0.0, 0.0, 0.0, 2.0],
                    ..valid.palette
                },
                ..valid
            },
            VirtualGamepadConfig {
                joystick_center: [30.0, 202.0],
                ..valid
            },
            VirtualGamepadConfig {
                joystick_center: [72.0, 30.0],
                ..valid
            },
            VirtualGamepadConfig {
                button_center: [450.0, 202.0],
                ..valid
            },
            VirtualGamepadConfig {
                button_center: [408.0, 245.0],
                ..valid
            },
            VirtualGamepadConfig {
                button_center: [148.0, 202.0],
                ..valid
            },
        ];
        for invalid in invalid_configs {
            assert!(matches!(
                invalid.validate(),
                Err(ViewError::InvalidVirtualGamepadConfig)
            ));
            assert!(matches!(
                gamepad.set_config(Some(invalid)),
                Err(ViewError::InvalidVirtualGamepadConfig)
            ));
            assert_eq!(gamepad.update(&[], [480, 270]), active);
        }
        let tangent = VirtualGamepadConfig {
            button_center: [148.0, 202.0],
            ..valid
        };
        assert!(matches!(
            tangent.validate(),
            Err(ViewError::InvalidVirtualGamepadConfig)
        ));
        let separated = VirtualGamepadConfig {
            button_center: [149.0, 202.0],
            ..valid
        };
        separated.validate().unwrap();
    }

    #[test]
    fn virtual_gamepad_assigns_both_controls_in_either_order_and_ignores_extra_touches() {
        let config = config();
        let drawable = [480, 270];
        let joystick = logical_pixel(config, drawable, [112.0, 202.0]);
        let joystick_up = logical_pixel(config, drawable, [72.0, 162.0]);
        let button = logical_pixel(config, drawable, [408.0, 202.0]);
        let joystick_center = logical_pixel(config, drawable, [72.0, 202.0]);

        let mut gamepad = VirtualGamepad::default();
        gamepad.set_config(Some(config)).unwrap();
        assert_eq!(
            gamepad.update(&[], drawable),
            VirtualGamepadState::default()
        );
        let both = gamepad.update(&[start(1, joystick), start(2, button)], drawable);
        assert_eq!(
            both,
            VirtualGamepadState {
                direction: [1.0, 0.0],
                button_down: true,
            }
        );
        assert_eq!(
            gamepad.update(&[TouchInputEvent::Cancel { id: 1 }], drawable),
            VirtualGamepadState {
                direction: [0.0, 0.0],
                button_down: true,
            }
        );
        assert_eq!(
            gamepad.update(&[start(3, joystick_up)], drawable),
            VirtualGamepadState {
                direction: [0.0, 1.0],
                button_down: true,
            }
        );
        assert_eq!(
            gamepad.update(&[TouchInputEvent::End { id: 2 }], drawable),
            VirtualGamepadState {
                direction: [0.0, 1.0],
                button_down: false,
            }
        );
        assert_eq!(
            gamepad.update(&[TouchInputEvent::End { id: 3 }], drawable),
            VirtualGamepadState::default()
        );

        let mut reversed = VirtualGamepad::default();
        reversed.set_config(Some(config)).unwrap();
        assert_eq!(
            reversed.update(&[start(2, button), start(1, joystick)], drawable),
            both
        );
        assert_eq!(
            reversed.update(&[TouchInputEvent::Cancel { id: 2 }], drawable),
            VirtualGamepadState {
                direction: [1.0, 0.0],
                button_down: false,
            }
        );
        assert_eq!(
            reversed.update(&[TouchInputEvent::Cancel { id: 1 }], drawable),
            VirtualGamepadState::default()
        );

        let mut extra = VirtualGamepad::default();
        extra.set_config(Some(config)).unwrap();
        extra.update(&[start(1, joystick), start(2, button)], drawable);
        // A duplicate start cannot steal a control or reacquire another one.
        assert_eq!(
            extra.update(
                &[
                    start(1, button),
                    start(2, joystick_center),
                    start(3, joystick_center),
                    start(4, button),
                    moved(3, button),
                    moved(4, joystick_center),
                ],
                drawable,
            ),
            both
        );
        // A touch that starts outside both zones never acquires later by crossing them.
        let outside = logical_pixel(config, drawable, [240.0, 20.0]);
        extra.update(
            &[
                TouchInputEvent::End { id: 1 },
                TouchInputEvent::End { id: 2 },
                start(5, outside),
            ],
            drawable,
        );
        assert_eq!(
            extra.update(&[moved(5, joystick_center), moved(5, button)], drawable),
            VirtualGamepadState::default()
        );
        assert_eq!(
            extra.update(&[start(6, joystick_center)], drawable),
            VirtualGamepadState::default()
        );
        assert_eq!(
            extra.update(&[moved(6, joystick)], drawable),
            VirtualGamepadState {
                direction: [1.0, 0.0],
                button_down: false,
            }
        );
    }

    #[test]
    fn virtual_gamepad_keeps_zone_ownership_and_cancels_contacts_independently() {
        let config = config();
        let drawable = [480, 270];
        let joystick = logical_pixel(config, drawable, [112.0, 202.0]);
        let button = logical_pixel(config, drawable, [408.0, 202.0]);
        let mut gamepad = VirtualGamepad::default();
        gamepad.set_config(Some(config)).unwrap();
        gamepad.update(&[start(1, joystick)], drawable);
        // Crossing into the button zone keeps the joystick direction updated.
        assert_eq!(
            gamepad.update(&[moved(1, button)], drawable),
            VirtualGamepadState {
                direction: [1.0, 0.0],
                button_down: false,
            }
        );
        // The button can still be acquired by a second contact.
        assert_eq!(
            gamepad.update(&[start(2, button), moved(2, joystick)], drawable),
            VirtualGamepadState {
                direction: [1.0, 0.0],
                button_down: true,
            }
        );
        // Cancelling the joystick keeps the held button; ending the button then clears it.
        assert_eq!(
            gamepad.update(&[TouchInputEvent::Cancel { id: 1 }], drawable),
            VirtualGamepadState {
                direction: [0.0, 0.0],
                button_down: true,
            }
        );
        assert_eq!(
            gamepad.update(
                &[
                    TouchInputEvent::Cancel { id: 2 },
                    TouchInputEvent::End { id: 2 },
                    TouchInputEvent::End { id: 99 },
                    moved(99, joystick),
                    start(99, [f64::NAN, 0.0]),
                ],
                drawable
            ),
            VirtualGamepadState::default()
        );
    }

    #[test]
    fn virtual_gamepad_remaps_dead_zone_saturates_and_orients_y_up() {
        let config = config();
        let drawable = [480, 270];
        let pixel = |logical| logical_pixel(config, drawable, logical);
        let mut gamepad = VirtualGamepad::default();
        gamepad.set_config(Some(config)).unwrap();
        gamepad.update(&[start(1, pixel([72.0, 202.0]))], drawable);
        assert_eq!(
            gamepad
                .update(&[moved(1, pixel([78.0, 202.0]))], drawable)
                .direction,
            [0.0, 0.0]
        );
        let just_outside = gamepad
            .update(&[moved(1, pixel([78.5, 202.0]))], drawable)
            .direction;
        assert!(just_outside[0] > 0.0 && just_outside[0] < 0.02);
        assert_eq!(just_outside[1], 0.0);
        close(
            gamepad
                .update(&[moved(1, pixel([95.0, 202.0]))], drawable)
                .direction,
            [0.5, 0.0],
        );
        close(
            gamepad
                .update(&[moved(1, pixel([112.0, 202.0]))], drawable)
                .direction,
            [1.0, 0.0],
        );
        close(
            gamepad
                .update(&[moved(1, pixel([172.0, 202.0]))], drawable)
                .direction,
            [1.0, 0.0],
        );
        close(
            gamepad
                .update(&[moved(1, pixel([96.0, 184.0]))], drawable)
                .direction,
            [24.0 / 30.0 * 12.0 / 17.0, 18.0 / 30.0 * 12.0 / 17.0],
        );
        close(
            gamepad
                .update(&[moved(1, pixel([72.0, 225.0]))], drawable)
                .direction,
            [0.0, -0.5],
        );
        let before_invalid = gamepad.update(&[], drawable);
        assert_eq!(
            gamepad.update(&[moved(1, [f64::NAN, 0.0])], drawable),
            before_invalid
        );
        assert_eq!(
            gamepad.update(&[moved(1, [0.0, f64::INFINITY])], drawable),
            before_invalid
        );
    }

    #[test]
    fn virtual_gamepad_renders_idle_and_active_disk_poses_from_the_palette() {
        let config = config();
        let drawable = [480, 270];
        let mut gamepad = VirtualGamepad::default();
        assert!(gamepad.overlays().is_empty());
        gamepad.set_config(Some(config)).unwrap();
        gamepad.update(&[], drawable);
        let idle = gamepad.overlays();
        assert_eq!(idle.len(), 3);
        assert_eq!(
            idle[0],
            ColliderOverlay2d::Circle {
                center: [72.0, 68.0],
                radius: 40.0,
                color: config.palette.base,
            }
        );
        assert_eq!(
            idle[1],
            ColliderOverlay2d::Circle {
                center: [72.0, 68.0],
                radius: 18.0,
                color: config.palette.knob,
            }
        );
        assert_eq!(
            idle[2],
            ColliderOverlay2d::Circle {
                center: [408.0, 68.0],
                radius: 36.0,
                color: config.palette.button,
            }
        );
        let joystick = logical_pixel(config, drawable, [112.0, 202.0]);
        let button = logical_pixel(config, drawable, [408.0, 202.0]);
        gamepad.update(&[start(1, joystick), start(2, button)], drawable);
        let active = gamepad.overlays();
        assert_eq!(
            active[0],
            ColliderOverlay2d::Circle {
                center: [72.0, 68.0],
                radius: 40.0,
                color: config.palette.base,
            }
        );
        assert_eq!(
            active[1],
            ColliderOverlay2d::Circle {
                center: [94.0, 68.0],
                radius: 18.0,
                color: config.palette.knob_active,
            }
        );
        assert_eq!(
            active[2],
            ColliderOverlay2d::Circle {
                center: [408.0, 68.0],
                radius: 36.0,
                color: config.palette.button_active,
            }
        );
        gamepad.update(
            &[moved(1, logical_pixel(config, drawable, [72.0, 202.0]))],
            drawable,
        );
        assert_eq!(
            gamepad.overlays()[1],
            ColliderOverlay2d::Circle {
                center: [72.0, 68.0],
                radius: 18.0,
                color: config.palette.knob_active,
            }
        );
    }

    #[test]
    fn virtual_gamepad_hiding_config_changes_and_empty_drawables_require_fresh_starts() {
        let config = config();
        let drawable = [480, 270];
        let joystick = logical_pixel(config, drawable, [112.0, 202.0]);
        let button = logical_pixel(config, drawable, [408.0, 202.0]);
        let both = VirtualGamepadState {
            direction: [1.0, 0.0],
            button_down: true,
        };

        let mut gamepad = VirtualGamepad::default();
        gamepad.set_config(Some(config)).unwrap();
        gamepad.update(&[start(1, joystick), start(2, button)], drawable);
        gamepad.set_visible(true);
        assert_eq!(gamepad.update(&[], drawable), both);
        gamepad.set_visible(false);
        assert_eq!(
            gamepad.update(&[], drawable),
            VirtualGamepadState::default()
        );
        assert_eq!(
            gamepad.update(&[start(3, joystick), moved(1, joystick)], drawable),
            VirtualGamepadState::default()
        );
        gamepad.set_visible(true);
        assert_eq!(
            gamepad.update(
                &[moved(1, joystick), TouchInputEvent::End { id: 1 }],
                drawable
            ),
            VirtualGamepadState::default()
        );
        assert_eq!(
            gamepad.update(&[start(1, joystick)], drawable).direction,
            [1.0, 0.0]
        );

        // A valid replacement neutralizes values and requires a new start.
        gamepad.set_config(Some(config)).unwrap();
        assert_eq!(
            gamepad.update(&[moved(1, joystick)], drawable),
            VirtualGamepadState::default()
        );
        assert_eq!(
            gamepad.update(&[start(4, button)], drawable).button_down,
            true
        );

        // Hiding changes no control on its own; rejecting a config preserves both.
        gamepad.set_visible(false);
        assert!(matches!(
            gamepad.set_config(Some(VirtualGamepadConfig {
                board_size: [0.0, 0.0],
                ..config
            })),
            Err(ViewError::InvalidVirtualGamepadConfig)
        ));
        assert_eq!(
            gamepad.update(&[], drawable),
            VirtualGamepadState::default()
        );
        gamepad.set_visible(true);
        assert_eq!(
            gamepad.update(&[start(4, button)], drawable).button_down,
            true
        );

        // Removing the gamepad neutralizes it and a later configuration starts visible.
        gamepad.set_config(None).unwrap();
        assert_eq!(
            gamepad.update(&[start(5, joystick)], drawable),
            VirtualGamepadState::default()
        );
        gamepad.set_config(Some(config)).unwrap();
        assert_eq!(
            gamepad.update(&[start(5, joystick)], drawable).direction,
            [1.0, 0.0]
        );

        // An empty drawable neutralizes active owners even without a touch change.
        assert_eq!(
            gamepad.update(&[], [0, 270]),
            VirtualGamepadState::default()
        );
        assert_eq!(
            gamepad.update(&[moved(5, joystick)], drawable),
            VirtualGamepadState::default()
        );
        assert_eq!(
            gamepad.update(&[start(6, joystick)], drawable).direction,
            [1.0, 0.0]
        );
    }

    #[test]
    fn virtual_gamepad_uses_one_fixed_board_fit_for_wide_tall_odd_and_empty_extents() {
        let config = config();
        for (drawable, clip) in [
            (
                [960, 270],
                PixelRect {
                    origin: [240, 0],
                    size: [480, 270],
                },
            ),
            (
                [480, 540],
                PixelRect {
                    origin: [0, 135],
                    size: [480, 270],
                },
            ),
            (
                [481, 271],
                PixelRect {
                    origin: [0, 0],
                    size: [481, 271],
                },
            ),
        ] {
            let mut gamepad = VirtualGamepad::default();
            gamepad.set_config(Some(config)).unwrap();
            assert_eq!(gamepad.frame(drawable).unwrap().clip_rect(), clip);
            let center = logical_pixel(config, drawable, [112.0, 202.0]);
            let state = gamepad.update(&[start(1, center)], drawable);
            close(state.direction, [1.0, 0.0]);
            assert!(!state.button_down);
            assert!(gamepad.frame([0, 270]).is_none());
        }

        let mut wide = VirtualGamepad::default();
        wide.set_config(Some(config)).unwrap();
        let outside_board = logical_pixel(config, [960, 270], [-10.0, 202.0]);
        assert_eq!(
            wide.update(&[start(1, outside_board)], [960, 270]),
            VirtualGamepadState::default()
        );
        assert_eq!(
            wide.update(
                &[start(2, logical_pixel(config, [960, 270], [112.0, 202.0]))],
                [960, 270]
            )
            .direction,
            [1.0, 0.0]
        );
    }
}
