//! Two indexed clock faces supply four placements. Each clock's phase belongs to
//! the demo, and each placement sends its own affine transform to the renderer.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;

use std::f32::consts::TAU;

use degu_gfx::{
    IndexedMesh, PlacementId, Transform2d, TriangleDisplay, TriangleVertex, View, ViewError,
};
use serde_json::Value;

type Point = [f32; 2];
type Color = [f32; 3];

pub(super) fn data() -> Value {
    serde_json::from_str(include_str!("../../../../shared/four-clocks.json"))
        .expect("valid clock data")
}

fn point(value: &Value) -> Point {
    [number(&value[0]), number(&value[1])]
}

pub(super) fn color(value: &Value) -> Color {
    [number(&value[0]), number(&value[1]), number(&value[2])]
}

fn number(value: &Value) -> f32 {
    value.as_f64().expect("clock setting") as f32
}

fn count(value: &Value) -> u32 {
    value.as_u64().expect("clock count") as u32
}

#[derive(Default)]
pub(super) struct ClockMesh {
    vertices: Vec<TriangleVertex>,
    indices: Vec<u32>,
}

impl ClockMesh {
    fn append(&mut self, mesh: &IndexedMesh) {
        let start = self.vertices.len() as u32;
        self.vertices.extend_from_slice(mesh.vertices());
        self.indices
            .extend(mesh.indices().iter().map(|index| start + index));
    }

    pub(super) fn polygon(&mut self, points: &Value, angle: f32, color: Color) {
        let start = self.vertices.len() as u32;
        let points = points.as_array().expect("convex clock polygon");
        let rotation = Transform2d::from_rotation(angle);
        self.vertices
            .extend(points.iter().map(|value| TriangleVertex {
                position: rotation.transform_point(point(value)),
                color,
            }));
        for corner in 1..points.len() as u32 - 1 {
            self.indices
                .extend([start, start + corner, start + corner + 1]);
        }
    }

    pub(super) fn finish(self) -> Result<IndexedMesh, ViewError> {
        IndexedMesh::from_parts(self.vertices, self.indices)
    }
}

pub(super) fn clock_face(data: &Value, rim: Color) -> Result<ClockMesh, ViewError> {
    let mut mesh = ClockMesh::default();
    let radius = number(&data["radius"]);
    let face = number(&data["faceRadius"]);
    let sides = count(&data["sides"]);
    let ink = color(&data["ink"]);
    mesh.append(&IndexedMesh::circle(radius, face, sides, rim)?);
    mesh.append(&IndexedMesh::circle(
        face,
        0.0,
        sides,
        color(&data["face"]),
    )?);
    let ticks = &data["ticks"];
    let tick_count = count(&ticks["count"]);
    for tick in 0..tick_count {
        mesh.polygon(&ticks["quad"], tick as f32 * TAU / tick_count as f32, ink);
    }
    Ok(mesh)
}

fn clock_mesh(data: &Value, rim: Color) -> Result<IndexedMesh, ViewError> {
    let mut mesh = clock_face(data, rim)?;
    let ink = color(&data["ink"]);
    for (key, hand_color) in [("hour", ink), ("minute", rim)] {
        let hand = &data[key];
        mesh.polygon(&hand["outline"], number(&hand["angle"]), hand_color);
    }
    mesh.append(&IndexedMesh::circle(
        number(&data["hubRadius"]),
        0.0,
        count(&data["hubSides"]),
        ink,
    )?);
    mesh.finish()
}

struct Clock {
    center: Point,
    phase: f32,
    speed: f32,
    spin: f32,
    scale: Point,
    shear: f32,
    paused: bool,
}

impl Clock {
    fn from_data(data: &Value) -> Self {
        Self {
            center: point(&data["center"]),
            phase: number(&data["phase"]),
            speed: number(&data["speed"]),
            spin: number(&data["spin"]),
            scale: point(&data["scale"]),
            shear: number(&data["shear"]),
            paused: false,
        }
    }

    fn advance(&mut self, seconds: f32) {
        if !self.paused && seconds.is_finite() && seconds > 0.0 {
            self.phase = (self.phase + seconds.min(0.1) * self.speed).rem_euclid(TAU);
        }
    }

    fn pose(&self, width: u32, height: u32) -> Transform2d {
        let wave = self.phase.sin();
        let [sx, sy] = self.scale.map(|amplitude| 1.0 + amplitude * wave);
        let local = Transform2d::from_columns([[sx, 0.0], [self.shear * wave, sy], [0.0, 0.0]]);
        let pose = local
            .then(Transform2d::from_rotation(self.phase * self.spin))
            .then(Transform2d::from_translation(self.center));
        if width == 0 || height == 0 {
            return pose;
        }
        let side = width.min(height) as f32;
        pose.then(Transform2d::from_columns([
            [side / width as f32, 0.0],
            [0.0, side / height as f32],
            [0.0, 0.0],
        ]))
    }
}

pub(crate) struct FourClocksDemo {
    clocks: [(Clock, PlacementId); 4],
    pub(crate) lines: bool,
}

impl FourClocksDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = data();
        let background = &data["background"];
        view.set_clear_color(std::array::from_fn(|i| {
            background[i].as_f64().expect("background")
        }))?;
        let rims = &data["rims"];
        let meshes = [
            view.register_mesh(clock_mesh(&data, color(&rims[0]))?)?,
            view.register_mesh(clock_mesh(&data, color(&rims[1]))?)?,
        ];
        let mut clocks = Vec::with_capacity(4);
        for setting in data["clocks"].as_array().expect("clock placements") {
            let clock = Clock::from_data(setting);
            let placement =
                view.add_placement(meshes[count(&setting["mesh"]) as usize], clock.pose(1, 1))?;
            clocks.push((clock, placement));
        }
        let Ok(clocks) = clocks.try_into() else {
            unreachable!("four clock placements")
        };
        Ok(Self {
            clocks,
            lines: false,
        })
    }

    pub(crate) fn set_paused(&mut self, index: usize, paused: bool) -> Option<()> {
        self.clocks.get_mut(index)?.0.paused = paused;
        Some(())
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn toggle_pause(&mut self, index: usize) {
        let _ = self.set_paused(index, !self.clocks[index].0.paused);
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn is_animating(&self) -> bool {
        self.clocks.iter().any(|(clock, _)| !clock.paused)
    }

    pub(crate) fn apply(
        &mut self,
        view: &mut View,
        width: u32,
        height: u32,
        seconds: f32,
    ) -> Result<(), ViewError> {
        view.set_triangle_display_override(self.lines.then_some(TriangleDisplay::Lines));
        if width != 0 && height != 0 {
            for (clock, placement) in &mut self.clocks {
                clock.advance(seconds);
                view.set_placement_transform_2d(*placement, clock.pose(width, height))?;
            }
        }
        Ok(())
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn title(&self) -> String {
        let paused = self
            .clocks
            .iter()
            .enumerate()
            .filter_map(|(index, (clock, _))| clock.paused.then_some((index + 1).to_string()))
            .collect::<Vec<_>>()
            .join(", ");
        let paused = if paused.is_empty() { "none" } else { &paused };
        let display = if self.lines { "Lines" } else { "Fill" };
        format!("DEGU 007 - Four clocks | 1-4: pause / resume | M: {display} | Paused: {paused}")
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};
    use winit::keyboard::Key;

    pub(crate) const ENTRY: NativeEntry = NativeEntry {
        key: "four-clocks",
        title: "DEGU 007 - Four clocks",
        size: [720, 720],
        mount: |view| Ok(Box::new(FourClocksDemo::new(view)?)),
    };

    impl NativeLesson for FourClocksDemo {
        fn initial_title(&self) -> Option<String> {
            Some(self.title())
        }

        fn key_pressed(
            &mut self,
            key: Key<&str>,
            _: &mut View,
        ) -> Result<Option<Redraw>, ViewError> {
            match key {
                Key::Character("1") => self.toggle_pause(0),
                Key::Character("2") => self.toggle_pause(1),
                Key::Character("3") => self.toggle_pause(2),
                Key::Character("4") => self.toggle_pause(3),
                Key::Character("m" | "M") => self.lines = !self.lines,
                _ => return Ok(None),
            }
            Ok(Some(Redraw::Title(self.title())))
        }

        fn frame_mode(&self) -> FrameMode {
            if self.is_animating() {
                FrameMode::Running
            } else {
                FrameMode::Paused
            }
        }

        fn prepare_frame(
            &mut self,
            view: &mut View,
            [width, height]: [u32; 2],
            seconds: f32,
        ) -> Result<(), ViewError> {
            self.apply(view, width, height, seconds)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_paused_clock_preserves_its_pose_while_its_partner_moves() {
        let data = data();
        let settings = data["clocks"].as_array().unwrap();
        let mut first = Clock::from_data(&settings[0]);
        let mut second = Clock::from_data(&settings[1]);
        let first_pose = first.pose(720, 720);
        let second_pose = second.pose(720, 720);
        first.paused = true;
        first.advance(0.05);
        second.advance(0.05);
        assert_eq!(first.pose(720, 720), first_pose);
        assert_ne!(second.pose(720, 720), second_pose);
        first.paused = false;
        first.advance(0.0);
        assert_eq!(first.pose(720, 720), first_pose);
        first.advance(0.05);
        assert_ne!(first.pose(720, 720), first_pose);
        assert!((first.phase - (0.32 + 0.85 * 0.05)).abs() < 1e-6);
    }

    #[test]
    fn the_native_composition_fits_a_square_in_a_rectangular_surface() {
        let data = data();
        let clock = Clock::from_data(&data["clocks"][0]);
        let position = [0.1, 0.2];
        let [x, y] = clock.pose(720, 720).transform_point(position);
        assert_eq!(
            clock.pose(1440, 720).transform_point(position),
            [x * 0.5, y]
        );
        assert_eq!(
            clock.pose(720, 1440).transform_point(position),
            [x, y * 0.5]
        );
    }
}
