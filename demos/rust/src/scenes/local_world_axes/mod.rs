//! Move and turn a rectangle to compare its local axes with the fixed world XY grid.

use degu_gfx::{Grid2d, IndexedMesh, Inspection2d, QuadDiagonal, Transform2d, View, ViewError};

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;

pub(crate) const DATA: &str = include_str!("../../../../shared/local-world-axes.json");

pub(crate) struct AxesDemo {
    position: [f32; 2],
    angle: i32,
    move_step: f32,
    move_limit: f32,
    turn_step: i32,
    grid_half_extent: f32,
    local: bool,
    world: bool,
    length: u32,
    spacing: u32,
    length_range: [u32; 4],
    spacing_range: [u32; 4],
}

impl AxesDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        let data: serde_json::Value = serde_json::from_str(DATA).expect("valid axes JSON");
        let [width, height] =
            serde_json::from_value(data["rectangle"].clone()).expect("rectangle size");
        let fill = serde_json::from_value(data["fill"].clone()).expect("rectangle color");
        let mesh =
            IndexedMesh::rectangle(width, height, [fill; 4], QuadDiagonal::TopLeftToBottomRight)?;
        view.set_clear_color(
            serde_json::from_value(data["background"].clone()).expect("background color"),
        )?;
        view.set_indexed_mesh(mesh);
        Ok(Self::from_data(&data))
    }

    fn from_data(data: &serde_json::Value) -> Self {
        let controls = &data["axesControls"];
        let length_range: [u32; 4] =
            serde_json::from_value(controls["length"].clone()).expect("length range");
        let spacing_range: [u32; 4] =
            serde_json::from_value(controls["spacing"].clone()).expect("spacing range");
        Self {
            position: serde_json::from_value(data["initialPosition"].clone()).expect("position"),
            angle: serde_json::from_value(data["initialAngle"].clone()).expect("angle in degrees"),
            move_step: serde_json::from_value(data["moveStep"].clone()).expect("movement step"),
            move_limit: serde_json::from_value(data["moveLimit"].clone()).expect("movement limit"),
            turn_step: serde_json::from_value(data["turnStep"].clone()).expect("turn step"),
            grid_half_extent: serde_json::from_value(data["gridHalfExtent"].clone())
                .expect("grid half extent"),
            local: controls["local"].as_bool().expect("local axes visibility"),
            world: controls["world"].as_bool().expect("world axes visibility"),
            length: length_range[1],
            spacing: spacing_range[1],
            length_range,
            spacing_range,
        }
    }

    pub(crate) fn move_by(&mut self, x: i8, y: i8) {
        for (position, direction) in self.position.iter_mut().zip([x, y]) {
            *position = (*position + f32::from(direction.signum()) * self.move_step)
                .clamp(-self.move_limit, self.move_limit);
        }
    }

    pub(crate) fn turn(&mut self, direction: i8) {
        self.angle = (self.angle + i32::from(direction.signum()) * self.turn_step).rem_euclid(360);
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn change_length(&mut self, increase: bool) {
        self.length = step(self.length, self.length_range, increase);
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn change_spacing(&mut self, increase: bool) {
        self.spacing = step(self.spacing, self.spacing_range, increase);
    }

    #[cfg(target_arch = "wasm32")]
    pub(crate) fn set_settings(
        &mut self,
        local: bool,
        world: bool,
        length: f64,
        spacing: f64,
    ) -> bool {
        fn accepts(value: f64, [min, _, max, step]: [u32; 4]) -> bool {
            (f64::from(min)..=f64::from(max)).contains(&value)
                && (value - f64::from(min)) % f64::from(step) == 0.0
        }
        if !accepts(length, self.length_range) || !accepts(spacing, self.spacing_range) {
            return false;
        }
        self.local = local;
        self.world = world;
        self.length = length as u32;
        self.spacing = spacing as u32;
        true
    }

    fn pose(&self) -> Transform2d {
        Transform2d::from_rotation((self.angle as f32).to_radians())
            .then(Transform2d::from_translation(self.position))
    }

    pub(crate) fn apply(&self, view: &mut View, width: u32, height: u32) -> Result<(), ViewError> {
        let side = width.min(height) as f32;
        if side == 0.0 {
            return Ok(());
        }
        let world_to_clip = Transform2d::from_columns([
            [side / width as f32, 0.0],
            [0.0, side / height as f32],
            [0.0, 0.0],
        ]);
        view.set_transform_2d(self.pose().then(world_to_clip))?;
        view.set_inspection_2d(Some(
            Inspection2d::default()
                .with_axes(self.local, self.world, self.length as f32 / 100.0)
                .with_grid(Some(Grid2d::new(
                    self.grid_half_extent,
                    self.spacing as f32 / 100.0,
                )))
                .with_world_to_clip(world_to_clip),
        ))
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn title(&self) -> String {
        let visibility = |visible| if visible { "on" } else { "off" };
        format!(
            "DEGU 009 | L Local {} / W World {} | J/K Length {:.2} | U/I Grid {:.2} | Arrows Move | Q/E Turn",
            visibility(self.local),
            visibility(self.world),
            self.length as f32 / 100.0,
            self.spacing as f32 / 100.0,
        )
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn step(value: u32, [min, _, max, step]: [u32; 4], increase: bool) -> u32 {
    if increase {
        (value + step).min(max)
    } else {
        (value - step).max(min)
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use crate::native::{NativeEntry, NativeLesson, Redraw};
    use winit::keyboard::{Key, NamedKey};

    pub(crate) const ENTRY: NativeEntry = NativeEntry {
        key: "local-world-axes",
        title: "DEGU 009 - Local and world axes",
        size: [640, 640],
        mount: |view| {
            let demo = AxesDemo::new(view)?;
            println!(
                "Arrows: move | Q/E: turn left/right | L/W: toggle local/world axes | J/K: shorten/lengthen axes | U/I: decrease/increase grid spacing"
            );
            Ok(Box::new(demo))
        },
    };

    impl NativeLesson for AxesDemo {
        fn initial_title(&self) -> Option<String> {
            Some(self.title())
        }

        fn key_pressed(
            &mut self,
            key: Key<&str>,
            _: &mut View,
        ) -> Result<Option<Redraw>, ViewError> {
            match key {
                Key::Named(NamedKey::ArrowLeft) => self.move_by(-1, 0),
                Key::Named(NamedKey::ArrowRight) => self.move_by(1, 0),
                Key::Named(NamedKey::ArrowUp) => self.move_by(0, 1),
                Key::Named(NamedKey::ArrowDown) => self.move_by(0, -1),
                Key::Character("q" | "Q") => self.turn(1),
                Key::Character("e" | "E") => self.turn(-1),
                Key::Character("l" | "L") => self.local = !self.local,
                Key::Character("w" | "W") => self.world = !self.world,
                Key::Character("j" | "J") => self.change_length(false),
                Key::Character("k" | "K") => self.change_length(true),
                Key::Character("u" | "U") => self.change_spacing(false),
                Key::Character("i" | "I") => self.change_spacing(true),
                _ => return Ok(None),
            }
            Ok(Some(Redraw::Title(self.title())))
        }

        fn prepare_frame(
            &mut self,
            view: &mut View,
            [width, height]: [u32; 2],
            _: f32,
        ) -> Result<(), ViewError> {
            self.apply(view, width, height)
        }
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod tests {
    use super::*;

    #[test]
    fn moves_and_turns_in_steps_and_bounds_native_controls() {
        let data = serde_json::from_str(DATA).unwrap();
        let mut demo = AxesDemo::from_data(&data);
        demo.move_by(1, 1);
        assert_eq!(demo.pose().to_columns()[2], [0.375, -0.1875]);
        demo.turn(1);
        let [x_axis, _, origin] = demo.pose().to_columns();
        assert_eq!(origin, [0.375, -0.1875]);
        assert!((x_axis[0] - std::f32::consts::FRAC_1_SQRT_2).abs() < 1e-6);
        assert!((x_axis[1] - x_axis[0]).abs() < 1e-6);
        for _ in 0..20 {
            demo.move_by(1, -1);
            demo.change_length(true);
            demo.change_spacing(false);
        }
        assert_eq!(demo.position, [0.5, -0.5]);
        assert_eq!(demo.length, demo.length_range[2]);
        assert_eq!(demo.spacing, demo.spacing_range[0]);
    }
}
