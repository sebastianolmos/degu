//! Hold a virtual joystick and action button together and compare them with the keyboard.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use degu_gfx::{
    Camera2d, IndexedMesh, InputEvent, InputState, PlacementId, QuadDiagonal, Transform2d, View,
    ViewError, VirtualGamepadConfig, VirtualGamepadPalette, VirtualGamepadState,
};
use serde::{Deserialize, Serialize};

const SIDES: u32 = 32;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Colors {
    background: [f64; 4],
    board: [f32; 3],
    marker: [f32; 3],
    ring: [f32; 3],
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PaletteData {
    base: [f32; 4],
    knob: [f32; 4],
    knob_active: [f32; 4],
    button: [f32; 4],
    button_active: [f32; 4],
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GamepadData {
    board_size: [f32; 2],
    joystick_center: [f32; 2],
    joystick_radius: f32,
    knob_radius: f32,
    dead_zone: f32,
    button_center: [f32; 2],
    button_radius: f32,
    palette: PaletteData,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MarkerData {
    neutral: [f64; 2],
    radius: f32,
    max_offset: f64,
    ring_inner_radius: f32,
    ring_outer_radius: f32,
    sides: u32,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InitialData {
    gamepad_visible: bool,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    logical_size: [f64; 2],
    colors: Colors,
    gamepad: GamepadData,
    marker: MarkerData,
    initial: InitialData,
}

impl Data {
    fn load() -> Self {
        let data: Self =
            serde_json::from_str(include_str!("../../../../shared/concurrent-touches.json"))
                .expect("bundled concurrent touches data");
        let valid_rgb = |rgb: [f32; 3]| {
            rgb.into_iter()
                .all(|c| c.is_finite() && (0.0..=1.0).contains(&c))
        };
        let valid_rgba = |rgba: [f32; 4]| {
            rgba.into_iter()
                .all(|c| c.is_finite() && (0.0..=1.0).contains(&c))
        };
        assert!(
            data.logical_size
                .into_iter()
                .all(|axis| axis.is_finite() && axis > 0.0)
                && data
                    .colors
                    .background
                    .into_iter()
                    .all(|c| c.is_finite() && (0.0..=1.0).contains(&c))
                && valid_rgb(data.colors.board)
                && valid_rgb(data.colors.marker)
                && valid_rgb(data.colors.ring),
            "logical size and colors must be finite and in range"
        );
        let gamepad = data.gamepad;
        assert_eq!(
            data.logical_size,
            [
                f64::from(gamepad.board_size[0]),
                f64::from(gamepad.board_size[1])
            ],
            "gamepad board must match the logical board"
        );
        assert!(
            gamepad.joystick_center.into_iter().all(f32::is_finite)
                && gamepad.button_center.into_iter().all(f32::is_finite)
                && gamepad.joystick_radius.is_finite()
                && gamepad.joystick_radius > 0.0
                && gamepad.knob_radius.is_finite()
                && gamepad.knob_radius > 0.0
                && gamepad.knob_radius < gamepad.joystick_radius
                && gamepad.dead_zone.is_finite()
                && gamepad.dead_zone >= 0.0
                && gamepad.dead_zone < gamepad.joystick_radius
                && gamepad.button_radius.is_finite()
                && gamepad.button_radius > 0.0
                && valid_rgba(gamepad.palette.base)
                && valid_rgba(gamepad.palette.knob)
                && valid_rgba(gamepad.palette.knob_active)
                && valid_rgba(gamepad.palette.button)
                && valid_rgba(gamepad.palette.button_active),
            "gamepad geometry and palette must be valid"
        );
        let marker = data.marker;
        assert!(
            marker.neutral.into_iter().all(f64::is_finite)
                && marker.neutral[0] >= 0.0
                && marker.neutral[0] <= data.logical_size[0]
                && marker.neutral[1] >= 0.0
                && marker.neutral[1] <= data.logical_size[1]
                && marker.radius.is_finite()
                && marker.radius > 0.0
                && marker.max_offset.is_finite()
                && marker.max_offset > 0.0
                && marker.ring_inner_radius.is_finite()
                && marker.ring_outer_radius.is_finite()
                && marker.ring_inner_radius > marker.radius
                && marker.ring_outer_radius > marker.ring_inner_radius
                && marker.sides == SIDES,
            "marker geometry and offsets must be valid"
        );
        data
    }

    fn gamepad_config(&self) -> VirtualGamepadConfig {
        let gamepad = self.gamepad;
        VirtualGamepadConfig {
            board_size: gamepad.board_size,
            joystick_center: gamepad.joystick_center,
            joystick_radius: gamepad.joystick_radius,
            knob_radius: gamepad.knob_radius,
            dead_zone: gamepad.dead_zone,
            button_center: gamepad.button_center,
            button_radius: gamepad.button_radius,
            palette: VirtualGamepadPalette {
                base: gamepad.palette.base,
                knob: gamepad.palette.knob,
                knob_active: gamepad.palette.knob_active,
                button: gamepad.palette.button,
                button_active: gamepad.palette.button_active,
            },
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    gamepad_visible: bool,
    joystick_held: bool,
    button_held: bool,
    keyboard_move: bool,
    keyboard_action: bool,
    direction: [f32; 2],
    action: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct ControlOutput {
    joystick_held: bool,
    button_held: bool,
    keyboard_move: bool,
    keyboard_action: bool,
    direction: [f32; 2],
    action: bool,
}

fn combine(input: &InputState, gamepad: VirtualGamepadState) -> ControlOutput {
    let left = input.key_down("ArrowLeft");
    let right = input.key_down("ArrowRight");
    let up = input.key_down("ArrowUp");
    let down = input.key_down("ArrowDown");
    let keyboard_move = left || right || up || down;
    let keyboard_action = input.key_down("Space");
    let direction = if keyboard_move {
        let x = f64::from(i32::from(right) - i32::from(left));
        let y = f64::from(i32::from(up) - i32::from(down));
        let length = x.hypot(y);
        if length > 0.0 {
            [(x / length) as f32, (y / length) as f32]
        } else {
            [0.0, 0.0]
        }
    } else {
        gamepad.direction
    };
    ControlOutput {
        joystick_held: gamepad.direction != [0.0, 0.0],
        button_held: gamepad.button_down,
        keyboard_move,
        keyboard_action,
        direction,
        action: gamepad.button_down || keyboard_action,
    }
}

struct Scene {
    data: Data,
    visible: bool,
    readout: Readout,
}

impl Scene {
    fn new(data: Data) -> Self {
        let visible = data.initial.gamepad_visible;
        Self {
            readout: Readout {
                gamepad_visible: visible,
                joystick_held: false,
                button_held: false,
                keyboard_move: false,
                keyboard_action: false,
                direction: [0.0, 0.0],
                action: false,
            },
            visible,
            data,
        }
    }

    fn set_visible(&mut self, visible: bool) -> bool {
        if visible == self.visible {
            return false;
        }
        self.visible = visible;
        self.readout.gamepad_visible = visible;
        if !visible {
            self.readout.joystick_held = false;
            self.readout.button_held = false;
            if !self.readout.keyboard_move {
                self.readout.direction = [0.0, 0.0];
            }
            self.readout.action = self.readout.keyboard_action;
        }
        true
    }

    fn update(&mut self, input: &InputState, gamepad: VirtualGamepadState) {
        let gamepad = if self.visible {
            gamepad
        } else {
            VirtualGamepadState::default()
        };
        let output = combine(input, gamepad);
        self.readout = Readout {
            gamepad_visible: self.visible,
            joystick_held: output.joystick_held,
            button_held: output.button_held,
            keyboard_move: output.keyboard_move,
            keyboard_action: output.keyboard_action,
            direction: output.direction,
            action: output.action,
        };
    }

    fn marker_world(&self) -> [f64; 2] {
        let direction = self.readout.direction;
        let max_offset = self.data.marker.max_offset;
        [
            self.data.marker.neutral[0] - self.data.logical_size[0] * 0.5
                + f64::from(direction[0]) * max_offset,
            self.data.logical_size[1] * 0.5 - self.data.marker.neutral[1]
                + f64::from(direction[1]) * max_offset,
        ]
    }
}

struct Lesson {
    scene: Scene,
    marker_placement: PlacementId,
    ring_placement: PlacementId,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.colors.background)?;
        view.set_indexed_mesh(IndexedMesh::rectangle(
            data.logical_size[0] as f32,
            data.logical_size[1] as f32,
            [data.colors.board; 4],
            QuadDiagonal::TopLeftToBottomRight,
        )?);
        let marker = view.register_mesh(IndexedMesh::circle(
            data.marker.radius,
            0.0,
            data.marker.sides,
            data.colors.marker,
        )?)?;
        let ring = view.register_mesh(IndexedMesh::circle(
            data.marker.ring_outer_radius,
            data.marker.ring_inner_radius,
            data.marker.sides,
            data.colors.ring,
        )?)?;
        let marker_placement = view.add_placement(marker, Transform2d::default())?;
        let ring_placement = view.add_placement(ring, Transform2d::default())?;
        view.set_virtual_gamepad(Some(data.gamepad_config()))?;
        view.set_virtual_gamepad_visible(data.initial.gamepad_visible);
        Ok(Self {
            scene: Scene::new(data),
            marker_placement,
            ring_placement,
        })
    }

    fn set_gamepad_visible(
        &mut self,
        view: &mut View,
        input: &mut InputState,
        visible: bool,
    ) -> bool {
        if !self.scene.set_visible(visible) {
            return false;
        }
        view.set_virtual_gamepad_visible(visible);
        if !visible {
            input.reset_touches();
        }
        true
    }

    fn update(
        &mut self,
        view: &mut View,
        input: &mut InputState,
        drawable: [u32; 2],
    ) -> Result<(), ViewError> {
        for event in input.take_changes() {
            if let InputEvent::Key {
                code,
                down: true,
                repeat: false,
            } = event
                && code == "KeyM"
            {
                let next = !self.scene.visible;
                self.set_gamepad_visible(view, input, next);
            }
        }
        let touches = input.take_touch_changes();
        let gamepad = view.update_virtual_gamepad(&touches);
        self.scene.update(input, gamepad);
        self.prepare(view, drawable)
    }

    fn prepare(&mut self, view: &mut View, drawable: [u32; 2]) -> Result<(), ViewError> {
        if drawable.contains(&0) {
            return Ok(());
        }
        let camera = Camera2d::new(self.scene.data.logical_size, [0.0, 0.0], 1.0)?;
        let Some(frame) = camera.frame(drawable)? else {
            return Ok(());
        };
        let world = frame.world_to_clip();
        view.set_scene_clip(Some(frame.clip_rect()))?;
        view.set_transform_2d(world)?;
        let marker = self.scene.marker_world();
        let translation =
            Transform2d::from_translation([marker[0] as f32, marker[1] as f32]).then(world);
        view.set_placement_transform_2d(self.marker_placement, translation)?;
        let ring = if self.scene.readout.action {
            translation
        } else {
            Transform2d::from_columns([[0.0, 0.0], [0.0, 0.0], [0.0, 0.0]])
        };
        view.set_placement_transform_2d(self.ring_placement, ring)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(keys: &[&str]) -> InputState {
        let mut input = InputState::default();
        input.push(InputEvent::Focus(true));
        for code in keys {
            input.push(InputEvent::Key {
                code: (*code).into(),
                down: true,
                repeat: false,
            });
        }
        input
    }

    #[test]
    fn data_matches_the_shared_lesson_geometry_and_colors() {
        let data = Data::load();
        assert_eq!(data.logical_size, [480.0, 270.0]);
        assert_eq!(data.gamepad.joystick_center, [72.0, 202.0]);
        assert_eq!(data.gamepad.joystick_radius, 40.0);
        assert_eq!(data.gamepad.dead_zone, 6.0);
        assert_eq!(data.gamepad.button_center, [408.0, 202.0]);
        assert_eq!(data.gamepad.button_radius, 36.0);
        assert_eq!(data.marker.neutral, [240.0, 101.0]);
        assert_eq!(data.marker.max_offset, 64.0);
        assert!(data.initial.gamepad_visible);
        let config = data.gamepad_config();
        assert_eq!(config.board_size, [480.0, 270.0]);
    }

    #[test]
    fn keyboard_arrows_take_precedence_with_normalized_diagonals_and_space_action() {
        let gamepad = VirtualGamepadState {
            direction: [0.0, -1.0],
            button_down: true,
        };
        let idle = combine(&input(&[]), gamepad);
        assert_eq!(idle.direction, [0.0, -1.0]);
        assert!(idle.joystick_held && idle.button_held && idle.action);
        assert!(!idle.keyboard_move && !idle.keyboard_action);

        let right = combine(&input(&["ArrowRight"]), gamepad);
        assert_eq!(right.direction, [1.0, 0.0]);
        assert!(right.keyboard_move && right.joystick_held && right.action);
        let up = combine(&input(&["ArrowUp"]), gamepad);
        assert_eq!(up.direction, [0.0, 1.0]);
        let diagonal = combine(&input(&["ArrowRight", "ArrowUp"]), gamepad);
        assert!((diagonal.direction[0] - std::f32::consts::FRAC_1_SQRT_2).abs() < 1e-6);
        assert!((diagonal.direction[1] - std::f32::consts::FRAC_1_SQRT_2).abs() < 1e-6);
        let cancelled = combine(&input(&["ArrowLeft", "ArrowRight"]), gamepad);
        assert_eq!(cancelled.direction, [0.0, 0.0]);
        assert!(cancelled.keyboard_move);
        let space = combine(&input(&["Space"]), VirtualGamepadState::default());
        assert_eq!(space.direction, [0.0, 0.0]);
        assert!(space.keyboard_action && space.action);
        assert!(!space.button_held && !space.joystick_held);
        let both = combine(
            &input(&["Space", "ArrowDown"]),
            VirtualGamepadState::default(),
        );
        assert_eq!(both.direction, [0.0, -1.0]);
        assert!(both.action && both.keyboard_move && both.keyboard_action);
    }

    #[test]
    fn marker_offset_ring_visibility_and_readout_follow_effective_actions() {
        let data = Data::load();
        let mut scene = Scene::new(data);
        scene.update(
            &input(&[]),
            VirtualGamepadState {
                direction: [0.6, 0.8],
                button_down: true,
            },
        );
        assert_eq!(scene.readout.direction, [0.6, 0.8]);
        assert!(scene.readout.joystick_held);
        assert!(scene.readout.button_held);
        assert!(scene.readout.action);
        let marker = scene.marker_world();
        assert!((marker[0] - 0.6 * 64.0).abs() < 1e-5);
        assert!((marker[1] - (34.0 + 0.8 * 64.0)).abs() < 1e-5);

        scene.update(
            &input(&["ArrowLeft"]),
            VirtualGamepadState {
                direction: [0.6, 0.8],
                button_down: false,
            },
        );
        assert_eq!(scene.readout.direction, [-1.0, 0.0]);
        assert!(scene.readout.keyboard_move);
        assert!(!scene.readout.action);
        let marker = scene.marker_world();
        assert!((marker[0] + 64.0).abs() < 1e-5);
        assert!((marker[1] - 34.0).abs() < 1e-5);

        assert!(scene.set_visible(false));
        assert!(!scene.readout.gamepad_visible);
        assert!(!scene.readout.joystick_held);
        assert!(!scene.readout.button_held);
        assert_eq!(scene.readout.direction, [-1.0, 0.0]);
        assert!(scene.set_visible(true));
        assert!(scene.readout.gamepad_visible);
        assert!(scene.set_visible(false));
        assert!(!scene.readout.gamepad_visible);
        scene.update(
            &input(&["Space"]),
            VirtualGamepadState {
                direction: [0.0, 1.0],
                button_down: true,
            },
        );
        assert_eq!(scene.readout.direction, [0.0, 0.0]);
        assert!(
            scene.readout.action,
            "Space still acts while the gamepad is hidden"
        );
        assert!(!scene.readout.button_held);
    }
}
