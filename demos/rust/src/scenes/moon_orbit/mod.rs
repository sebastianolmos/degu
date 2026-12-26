#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use std::f64::consts::TAU;

use degu_gfx::{
    IndexedMesh, MeshId, PlacementId, SceneNodeId, SceneTree2d, Transform2d, View, ViewError,
};
use serde::{Deserialize, Serialize};

type Point = [f32; 2];

#[derive(Deserialize)]
struct Colors {
    guide: [f32; 3],
    planet: [f32; 3],
    marker: [f32; 3],
    moon: [f32; 3],
}

#[derive(Deserialize)]
struct ControlRange {
    min: f64,
    max: f64,
    step: f64,
    initial: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    background: [f64; 4],
    colors: Colors,
    segments: u32,
    half_extent: f32,
    orbit_radius: f32,
    planet_radius: f32,
    moon_radius: f32,
    guide_thickness: f32,
    marker_radius: f32,
    marker_offset: Point,
    angular_speed: f64,
    max_delta: f64,
    rotation: ControlRange,
    scale: ControlRange,
}

impl Data {
    fn load() -> Self {
        serde_json::from_str(include_str!("../../../../shared/moon-orbit.json"))
            .expect("bundled moon orbit data")
    }

    fn meshes(&self, view: &mut View) -> Result<[MeshId; 4], ViewError> {
        let half_thickness = self.guide_thickness / 2.0;
        let guide = view.register_mesh(IndexedMesh::circle(
            self.orbit_radius + half_thickness,
            self.orbit_radius - half_thickness,
            self.segments,
            self.colors.guide,
        )?)?;
        let planet = view.register_mesh(IndexedMesh::circle(
            self.planet_radius,
            0.0,
            self.segments,
            self.colors.planet,
        )?)?;
        let marker = view.register_mesh(IndexedMesh::circle(
            self.marker_radius,
            0.0,
            self.segments,
            self.colors.marker,
        )?)?;
        let moon = view.register_mesh(IndexedMesh::circle(
            self.moon_radius,
            0.0,
            self.segments,
            self.colors.moon,
        )?)?;
        Ok([guide, planet, marker, moon])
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    rotation: f64,
    scale: f64,
    distance: f64,
    paused: bool,
    rotation_min: f64,
    rotation_max: f64,
    rotation_step: f64,
    scale_min: f64,
    scale_max: f64,
    scale_step: f64,
}

struct Scene {
    data: Data,
    tree: SceneTree2d,
    center: SceneNodeId,
    planet: SceneNodeId,
    marker: SceneNodeId,
    orbit: SceneNodeId,
    moon: SceneNodeId,
    rotation: f64,
    scale: f64,
    paused: bool,
    phase: f64,
    restart: bool,
}

impl Scene {
    fn new(data: Data) -> Result<Self, ViewError> {
        let mut tree = SceneTree2d::new();
        let center = tree.add_node(Transform2d::IDENTITY, None)?;
        let planet = tree.add_node(Transform2d::IDENTITY, Some(center))?;
        let marker = tree.add_node(
            Transform2d::from_translation(data.marker_offset),
            Some(planet),
        )?;
        let orbit = tree.add_node(Transform2d::IDENTITY, Some(center))?;
        let moon = tree.add_node(
            Transform2d::from_translation([data.orbit_radius, 0.0]),
            Some(orbit),
        )?;
        let rotation = data.rotation.initial;
        let scale = data.scale.initial;
        let mut scene = Self {
            data,
            tree,
            center,
            planet,
            marker,
            orbit,
            moon,
            rotation,
            scale,
            paused: false,
            phase: 0.0,
            restart: true,
        };
        scene.update_planet()?;
        scene.update_orbit()?;
        Ok(scene)
    }

    fn update_planet(&mut self) -> Result<(), ViewError> {
        let radians = (self.rotation as f32).to_radians();
        let (sin, cos) = radians.sin_cos();
        let scale = self.scale as f32;
        self.tree.set_local_transform(
            self.planet,
            Transform2d::from_columns([
                [cos * scale, sin * scale],
                [-sin * scale, cos * scale],
                [0.0, 0.0],
            ]),
        )
    }

    fn update_orbit(&mut self) -> Result<(), ViewError> {
        let radians = self.phase as f32;
        let (sin, cos) = radians.sin_cos();
        self.tree.set_local_transform(
            self.orbit,
            Transform2d::from_columns([[cos, sin], [-sin, cos], [0.0, 0.0]]),
        )
    }

    fn set_rotation(&mut self, rotation: f64) -> Result<bool, ViewError> {
        let Some(rotation) = snap(rotation, &self.data.rotation) else {
            return Ok(false);
        };
        self.rotation = rotation;
        self.update_planet()?;
        Ok(true)
    }

    fn set_scale(&mut self, scale: f64) -> Result<bool, ViewError> {
        let Some(scale) = snap(scale, &self.data.scale) else {
            return Ok(false);
        };
        self.scale = scale;
        self.update_planet()?;
        Ok(true)
    }

    fn set_paused(&mut self, paused: bool) {
        self.restart |= self.paused != paused;
        self.paused = paused;
    }

    fn reset(&mut self) -> Result<(), ViewError> {
        self.rotation = self.data.rotation.initial;
        self.scale = self.data.scale.initial;
        self.paused = false;
        self.phase = 0.0;
        self.restart = true;
        self.update_planet()?;
        self.update_orbit()
    }

    fn advance(&mut self, elapsed: f64) -> Result<(), ViewError> {
        let restarted = std::mem::take(&mut self.restart);
        if !restarted && !self.paused && elapsed.is_finite() && elapsed > 0.0 {
            self.phase =
                (self.phase + elapsed.min(self.data.max_delta) * self.data.angular_speed) % TAU;
            self.update_orbit()?;
        }
        Ok(())
    }

    fn distance(&self) -> Result<f64, ViewError> {
        let planet = self.tree.world_transform(self.planet)?.to_columns()[2];
        let moon = self.tree.world_transform(self.moon)?.to_columns()[2];
        let dx = f64::from(moon[0] - planet[0]);
        let dy = f64::from(moon[1] - planet[1]);
        Ok(dx.hypot(dy))
    }

    fn readout(&self) -> Result<Readout, ViewError> {
        Ok(Readout {
            rotation: self.rotation,
            scale: self.scale,
            distance: self.distance()?,
            paused: self.paused,
            rotation_min: self.data.rotation.min,
            rotation_max: self.data.rotation.max,
            rotation_step: self.data.rotation.step,
            scale_min: self.data.scale.min,
            scale_max: self.data.scale.max,
            scale_step: self.data.scale.step,
        })
    }
}

struct Lesson {
    scene: Scene,
    // Draw the guide, planet, marker and moon in that order.
    placements: [PlacementId; 4],
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.background)?;
        let [guide, planet, marker, moon] = data.meshes(view)?;
        let identity = Transform2d::IDENTITY;
        let placements = [
            view.add_placement(guide, identity)?,
            view.add_placement(planet, identity)?,
            view.add_placement(marker, identity)?,
            view.add_placement(moon, identity)?,
        ];
        Ok(Self {
            scene: Scene::new(data)?,
            placements,
        })
    }

    fn prepare(&mut self, view: &mut View, size: [u32; 2], elapsed: f64) -> Result<(), ViewError> {
        if size.contains(&0) {
            self.scene.restart = true;
            return Ok(());
        }
        self.scene.advance(elapsed)?;
        let world_to_clip = self.scene.data.world_to_clip(size);
        let nodes = [
            self.scene.center,
            self.scene.planet,
            self.scene.marker,
            self.scene.moon,
        ];
        for (node, placement) in nodes.into_iter().zip(self.placements) {
            let world = self.scene.tree.world_transform(node)?;
            view.set_placement_transform_2d(placement, world.then(world_to_clip))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point_near(actual: Point, expected: Point) {
        for (actual, expected) in actual.into_iter().zip(expected) {
            assert!((actual - expected).abs() < 1e-5, "{actual} != {expected}");
        }
    }

    fn transform_near(actual: Transform2d, expected: Transform2d) {
        for (actual, expected) in actual.to_columns().into_iter().zip(expected.to_columns()) {
            point_near(actual, expected);
        }
    }

    fn origin(scene: &Scene, node: SceneNodeId) -> Result<Point, ViewError> {
        Ok(scene.tree.world_transform(node)?.to_columns()[2])
    }

    #[test]
    fn planet_pose_changes_leave_the_moon_orbit_and_guide_fixed() -> Result<(), ViewError> {
        let mut scene = Scene::new(Data::load())?;
        let radius = scene.data.orbit_radius;
        let quarter = std::f64::consts::FRAC_PI_2;
        for (phase, expected) in [
            (0.0, [radius, 0.0]),
            (quarter, [0.0, radius]),
            (2.0 * quarter, [-radius, 0.0]),
            (3.0 * quarter, [0.0, -radius]),
        ] {
            scene.phase = phase;
            scene.update_orbit()?;
            point_near(origin(&scene, scene.planet)?, [0.0, 0.0]);
            point_near(origin(&scene, scene.moon)?, expected);
            assert!((scene.distance()? - f64::from(radius)).abs() < 1e-5);
        }

        scene.phase = quarter;
        scene.update_orbit()?;
        let moon_before = scene.tree.world_transform(scene.moon)?;
        let guide_before = scene.tree.world_transform(scene.center)?;
        assert!(scene.set_rotation(90.0)?);
        for scale in [0.5, 1.5] {
            assert!(scene.set_scale(scale)?);
            transform_near(scene.tree.world_transform(scene.moon)?, moon_before);
            transform_near(scene.tree.world_transform(scene.center)?, guide_before);
            point_near(origin(&scene, scene.planet)?, [0.0, 0.0]);
            point_near(origin(&scene, scene.marker)?, [0.0, 0.15 * scale as f32]);
            let marker = scene.tree.world_transform(scene.marker)?.to_columns();
            assert!(marker[0][0].abs() < 1e-5);
            assert!((marker[0][1] - scale as f32).abs() < 1e-5);
            assert!((marker[1][0] + scale as f32).abs() < 1e-5);
            assert!(marker[1][1].abs() < 1e-5);
        }
        Ok(())
    }

    #[test]
    fn invalid_controls_preserve_the_last_accepted_state() -> Result<(), ViewError> {
        let mut scene = Scene::new(Data::load())?;
        assert!(scene.set_rotation(45.0)?);
        assert!(scene.set_scale(1.2)?);
        let planet_before = scene.tree.world_transform(scene.planet)?;
        let marker_before = scene.tree.world_transform(scene.marker)?;
        for invalid in [
            181.0,
            -181.0,
            7.0,
            f64::NAN,
            f64::INFINITY,
            f64::NEG_INFINITY,
        ] {
            assert!(!scene.set_rotation(invalid)?);
            assert_eq!(scene.rotation, 45.0);
        }
        for invalid in [
            0.49,
            1.51,
            0.55,
            1.05,
            f64::NAN,
            f64::INFINITY,
            f64::NEG_INFINITY,
        ] {
            assert!(!scene.set_scale(invalid)?);
            assert_eq!(scene.scale, 1.2);
        }
        assert_eq!(scene.tree.world_transform(scene.planet)?, planet_before);
        assert_eq!(scene.tree.world_transform(scene.marker)?, marker_before);
        for rotation in [-180.0, 180.0] {
            assert!(scene.set_rotation(rotation)?);
        }
        for scale in [0.5, 1.5] {
            assert!(scene.set_scale(scale)?);
        }
        Ok(())
    }

    #[test]
    fn time_is_capped_and_pause_resume_and_reset_do_not_jump() -> Result<(), ViewError> {
        let mut scene = Scene::new(Data::load())?;
        scene.advance(10.0)?;
        assert_eq!(scene.phase, 0.0);
        for _ in 0..10 {
            scene.advance(3.0)?;
        }
        assert!((scene.phase - std::f64::consts::FRAC_PI_2).abs() < 1e-12);
        point_near(origin(&scene, scene.moon)?, [0.0, 0.75]);

        let angle = scene.phase;
        scene.set_paused(true);
        scene.advance(4.0)?;
        scene.advance(4.0)?;
        assert_eq!(scene.phase, angle);
        scene.set_paused(false);
        scene.advance(4.0)?;
        assert_eq!(scene.phase, angle);
        scene.advance(0.05)?;
        assert!(scene.phase > angle);

        assert!(scene.set_rotation(90.0)?);
        assert!(scene.set_scale(0.5)?);
        scene.set_paused(true);
        scene.reset()?;
        assert_eq!(scene.rotation, 0.0);
        assert_eq!(scene.scale, 1.0);
        assert!(!scene.paused);
        assert_eq!(scene.phase, 0.0);
        assert_eq!(
            scene.tree.world_transform(scene.planet)?,
            Transform2d::IDENTITY
        );
        point_near(origin(&scene, scene.moon)?, [0.75, 0.0]);
        scene.advance(0.5)?;
        assert_eq!(scene.phase, 0.0);
        Ok(())
    }

    #[test]
    fn fit_keeps_equal_pixel_scale_on_wide_and_tall_surfaces() {
        let data = Data::load();
        for size in [[600, 300], [300, 600]] {
            let [[sx, _], [_, sy], _] = data.world_to_clip(size).to_columns();
            let pixels = sx * size[0] as f32;
            assert!((pixels - sy * size[1] as f32).abs() < 1e-4);
            let side = size[0].min(size[1]) as f32;
            assert!((pixels - side).abs() < 1e-4);
        }
    }
}
