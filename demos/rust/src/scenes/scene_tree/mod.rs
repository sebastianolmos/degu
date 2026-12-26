#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use std::f64::consts::TAU;

use degu_gfx::{
    IndexedMesh, MeshId, PlacementId, SceneNodeId, SceneTree2d, Transform2d, TriangleVertex, View,
    ViewError,
};
use serde::{Deserialize, Serialize};

type Point = [f32; 2];

#[derive(Deserialize)]
struct Polygon {
    points: Vec<Point>,
    color: [f32; 3],
}

impl Polygon {
    fn append(&self, vertices: &mut Vec<TriangleVertex>, indices: &mut Vec<u32>) {
        let start = vertices.len() as u32;
        vertices.extend(self.points.iter().map(|&position| TriangleVertex {
            position,
            color: self.color,
        }));
        for corner in 1..self.points.len() as u32 - 1 {
            indices.extend([start, start + corner, start + corner + 1]);
        }
    }
}

#[derive(Deserialize)]
struct Wheel {
    radius: f32,
    color: [f32; 3],
    spoke: Polygon,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Marker {
    radius: f32,
    inner_radius: f32,
    color: [f32; 3],
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    background: [f64; 4],
    half_extent: f32,
    centers: [Point; 2],
    wheel_centers: [Point; 2],
    body: Polygon,
    wheel: Wheel,
    marker: Marker,
    segments: u32,
    angular_speed: f64,
    max_delta: f64,
    offset_limit: f64,
    offset_step: f64,
}

impl Data {
    fn load() -> Self {
        serde_json::from_str(include_str!("../../../../shared/scene-tree.json"))
            .expect("bundled scene tree data")
    }

    fn meshes(&self, view: &mut View) -> Result<[MeshId; 3], ViewError> {
        let mut vertices = Vec::new();
        let mut indices = Vec::new();
        self.body.append(&mut vertices, &mut indices);
        let body = view.register_mesh(IndexedMesh::from_parts(vertices, indices)?)?;

        let disc = IndexedMesh::circle(self.wheel.radius, 0.0, self.segments, self.wheel.color)?;
        let mut vertices = disc.vertices().to_vec();
        let mut indices = disc.indices().to_vec();
        self.wheel.spoke.append(&mut vertices, &mut indices);
        let wheel = view.register_mesh(IndexedMesh::from_parts(vertices, indices)?)?;
        let marker = view.register_mesh(IndexedMesh::circle(
            self.marker.radius,
            self.marker.inner_radius,
            self.segments,
            self.marker.color,
        )?)?;
        Ok([body, wheel, marker])
    }

    fn world_to_clip(&self, [width, height]: [u32; 2]) -> Transform2d {
        let scale = width.min(height) as f32 / self.half_extent;
        Transform2d::from_columns([
            [scale / width as f32, 0.0],
            [0.0, scale / height as f32],
            [0.0, 0.0],
        ])
    }
}

struct Vehicle {
    root: SceneNodeId,
    wheels: [SceneNodeId; 2],
    offset: f64,
}

impl Vehicle {
    fn new(tree: &mut SceneTree2d, center: Point, wheels: [Point; 2]) -> Result<Self, ViewError> {
        let root = tree.add_node(Transform2d::from_translation(center), None)?;
        let [front, rear] = wheels.map(Transform2d::from_translation);
        Ok(Self {
            root,
            wheels: [
                tree.add_node(front, Some(root))?,
                tree.add_node(rear, Some(root))?,
            ],
            offset: 0.0,
        })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    vehicle: usize,
    wheel: usize,
    offset: f64,
    offset_limit: f64,
    offset_step: f64,
    local: Point,
    world: Point,
    degrees: f64,
    paused: bool,
}

struct Scene {
    data: Data,
    tree: SceneTree2d,
    vehicles: [Vehicle; 2],
    vehicle: usize,
    wheel: usize,
    paused: bool,
    phase: f64,
    restart: bool,
}

impl Scene {
    fn new(data: Data) -> Result<Self, ViewError> {
        let mut tree = SceneTree2d::new();
        let vehicles = [
            Vehicle::new(&mut tree, data.centers[0], data.wheel_centers)?,
            Vehicle::new(&mut tree, data.centers[1], data.wheel_centers)?,
        ];
        Ok(Self {
            data,
            tree,
            vehicles,
            vehicle: 0,
            wheel: 0,
            paused: false,
            phase: 0.0,
            restart: true,
        })
    }

    fn select(&mut self, vehicle: usize, wheel: usize) -> bool {
        if vehicle >= self.vehicles.len() || wheel >= self.data.wheel_centers.len() {
            return false;
        }
        self.vehicle = vehicle;
        self.wheel = wheel;
        true
    }

    fn set_offset(&mut self, offset: f64) -> Result<bool, ViewError> {
        let snapped = (offset / self.data.offset_step).round() * self.data.offset_step;
        if !offset.is_finite()
            || offset.abs() > self.data.offset_limit
            || (snapped - offset).abs() > 1e-9
        {
            return Ok(false);
        }
        self.move_vehicle(self.vehicle, snapped)?;
        Ok(true)
    }

    fn move_vehicle(&mut self, index: usize, offset: f64) -> Result<(), ViewError> {
        let vehicle = &mut self.vehicles[index];
        let [x, y] = self.data.centers[index];
        self.tree.set_local_transform(
            vehicle.root,
            Transform2d::from_translation([x + offset as f32, y]),
        )?;
        vehicle.offset = offset;
        Ok(())
    }

    fn set_paused(&mut self, paused: bool) {
        self.restart |= self.paused != paused;
        self.paused = paused;
    }

    fn reset(&mut self) -> Result<(), ViewError> {
        for index in 0..self.vehicles.len() {
            self.move_vehicle(index, 0.0)?;
        }
        self.select(0, 0);
        self.paused = false;
        self.phase = 0.0;
        self.restart = true;
        self.update_wheels()
    }

    fn advance(&mut self, elapsed: f64) -> Result<(), ViewError> {
        let restarted = std::mem::take(&mut self.restart);
        if !restarted && !self.paused && elapsed.is_finite() && elapsed > 0.0 {
            self.phase =
                (self.phase + elapsed.min(self.data.max_delta) * self.data.angular_speed) % TAU;
            self.update_wheels()?;
        }
        Ok(())
    }

    fn update_wheels(&mut self) -> Result<(), ViewError> {
        let rotation = Transform2d::from_rotation(self.phase as f32);
        for vehicle in &self.vehicles {
            for (node, center) in vehicle.wheels.into_iter().zip(self.data.wheel_centers) {
                let local = rotation.then(Transform2d::from_translation(center));
                self.tree.set_local_transform(node, local)?;
            }
        }
        Ok(())
    }

    fn selected_origin(&self) -> Result<Point, ViewError> {
        let node = self.vehicles[self.vehicle].wheels[self.wheel];
        Ok(self.tree.world_transform(node)?.to_columns()[2])
    }

    fn readout(&self) -> Result<Readout, ViewError> {
        Ok(Readout {
            vehicle: self.vehicle,
            wheel: self.wheel,
            offset: self.vehicles[self.vehicle].offset,
            offset_limit: self.data.offset_limit,
            offset_step: self.data.offset_step,
            local: self.data.wheel_centers[self.wheel],
            world: self.selected_origin()?,
            degrees: self.phase.to_degrees(),
            paused: self.paused,
        })
    }
}

struct Lesson {
    scene: Scene,
    // Draw two groups in order, then draw the selection ring on top.
    placements: [[PlacementId; 3]; 2],
    marker: PlacementId,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.background)?;
        let [body, wheel, marker_mesh] = data.meshes(view)?;
        let identity = Transform2d::IDENTITY;
        let mut place_vehicle = || {
            Ok::<_, ViewError>([
                view.add_placement(body, identity)?,
                view.add_placement(wheel, identity)?,
                view.add_placement(wheel, identity)?,
            ])
        };
        let placements = [place_vehicle()?, place_vehicle()?];
        let marker = view.add_placement(marker_mesh, identity)?;
        Ok(Self {
            scene: Scene::new(data)?,
            placements,
            marker,
        })
    }

    fn prepare(&mut self, view: &mut View, size: [u32; 2], elapsed: f64) -> Result<(), ViewError> {
        if size.contains(&0) {
            self.scene.restart = true;
            return Ok(());
        }
        self.scene.advance(elapsed)?;
        let world_to_clip = self.scene.data.world_to_clip(size);
        for (vehicle, placements) in self.scene.vehicles.iter().zip(self.placements) {
            let [front, rear] = vehicle.wheels;
            for (node, placement) in [vehicle.root, front, rear].into_iter().zip(placements) {
                let world = self.scene.tree.world_transform(node)?;
                view.set_placement_transform_2d(placement, world.then(world_to_clip))?;
            }
        }
        let marker = Transform2d::from_translation(self.scene.selected_origin()?);
        view.set_placement_transform_2d(self.marker, marker.then(world_to_clip))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point(actual: Point, expected: Point) {
        for (actual, expected) in actual.into_iter().zip(expected) {
            assert!((actual - expected).abs() < 1e-6, "{actual} != {expected}");
        }
    }

    #[test]
    fn moving_and_selecting_keep_local_centers_and_independent_offsets() -> Result<(), ViewError> {
        let mut scene = Scene::new(Data::load())?;
        point(scene.selected_origin()?, [-0.37, -0.13]);
        scene.set_paused(true);
        assert!(scene.set_offset(0.05)?);
        point(scene.readout()?.local, [0.18, -0.13]);
        point(scene.selected_origin()?, [-0.32, -0.13]);
        assert!(scene.select(1, 0));
        point(scene.selected_origin()?, [0.73, -0.13]);
        assert!(scene.set_offset(-0.1)?);
        assert!(!scene.select(2, 0));
        assert!(!scene.set_offset(f64::NAN)?);
        assert!(!scene.set_offset(0.025)?);
        assert!(!scene.set_offset(0.25)?);
        point(scene.selected_origin()?, [0.63, -0.13]);
        assert!(scene.select(0, 1));
        assert_eq!(scene.readout()?.offset, 0.05);
        point(scene.selected_origin()?, [-0.68, -0.13]);
        scene.reset()?;
        point(scene.selected_origin()?, [-0.37, -0.13]);
        assert!(!scene.paused);
        assert_eq!(scene.vehicles.map(|vehicle| vehicle.offset), [0.0, 0.0]);
        Ok(())
    }

    #[test]
    fn four_wheels_share_a_phase_and_resume_without_a_jump() -> Result<(), ViewError> {
        let mut scene = Scene::new(Data::load())?;
        scene.advance(10.0)?;
        assert_eq!(scene.phase, 0.0);
        // Ten capped deltas of 0.1 s advance by one quarter turn.
        for _ in 0..10 {
            scene.advance(3.0)?;
        }
        for vehicle in &scene.vehicles {
            for node in vehicle.wheels {
                let pose = scene.tree.world_transform(node)?;
                point(pose.to_columns()[0], [0.0, 1.0]);
            }
        }
        point(scene.selected_origin()?, [-0.37, -0.13]);
        let angle = scene.phase;
        scene.set_paused(true);
        scene.advance(4.0)?;
        scene.advance(4.0)?;
        scene.set_paused(false);
        scene.advance(4.0)?;
        assert_eq!(scene.phase, angle);
        scene.advance(0.05)?;
        assert!(scene.phase > angle);
        scene.reset()?;
        let wheel = scene.tree.world_transform(scene.vehicles[0].wheels[0])?;
        point(wheel.to_columns()[0], [1.0, 0.0]);
        Ok(())
    }

    #[test]
    fn fit_scales_each_axis_by_the_same_number_of_pixels() {
        let data = Data::load();
        let [[sx, _], [_, sy], _] = data.world_to_clip([600, 300]).to_columns();
        assert_eq!(sx * 600.0, sy * 300.0);
        assert!((1.0 / sy - 1.1).abs() < 1e-6);
    }
}
