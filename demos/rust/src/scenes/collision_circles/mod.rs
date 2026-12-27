//! Compare sprite bounds and physical circles with demo-computed contact.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use degu_gfx::{
    Camera2d, CameraFrame2d, ColliderOverlay2d, IndexedMesh, QuadDiagonal, Sprite2d, SpriteAlpha,
    SpriteImageId, TextureFilter, TextureImage, Transform2d, View, ViewError,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DistanceRange {
    min: u32,
    max: u32,
    step: u32,
}

impl DistanceRange {
    fn accepts(self, distance: u32) -> bool {
        (self.min..=self.max).contains(&distance) && (distance - self.min).is_multiple_of(self.step)
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn parse(self, distance: f64) -> Option<u32> {
        if !distance.is_finite()
            || distance.fract() != 0.0
            || distance < f64::from(self.min)
            || distance > f64::from(self.max)
        {
            return None;
        }
        let distance = distance as u32;
        self.accepts(distance).then_some(distance)
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TestDistances {
    bounds_overlap: u32,
    tangent: u32,
    circle_overlap: u32,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Colors {
    background: [f64; 4],
    board: [f32; 3],
    bounds: [f32; 4],
    separated_disk: [f32; 4],
    contact_disk: [f32; 4],
    tints: [[f32; 3]; 2],
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Initial {
    distance: u32,
    sprite_bounds: bool,
    collision_circles: bool,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    logical_size: [f64; 2],
    left_center: [f64; 2],
    distance_range: DistanceRange,
    test_distances: TestDistances,
    sprite_sizes: [[f64; 2]; 2],
    radii: [f64; 2],
    colors: Colors,
    initial: Initial,
}

impl Data {
    fn load() -> Self {
        let data: Self =
            serde_json::from_str(include_str!("../../../../shared/collision-circles.json"))
                .expect("bundled collision circles data");
        assert!(
            data.logical_size
                .into_iter()
                .all(|axis| axis.is_finite() && axis > 0.0),
            "logical board size must be positive and finite"
        );
        assert!(
            data.left_center.into_iter().all(f64::is_finite),
            "left fish center must be finite"
        );
        assert!(
            data.distance_range.step > 0
                && data.distance_range.min <= data.distance_range.max
                && data.distance_range.accepts(data.initial.distance),
            "distance range and initial distance must be valid"
        );
        assert!(
            [
                data.test_distances.bounds_overlap,
                data.test_distances.tangent,
                data.test_distances.circle_overlap,
            ]
            .into_iter()
            .all(|distance| data.distance_range.accepts(distance)),
            "test distances must lie on the declared range"
        );
        assert!(
            data.sprite_sizes
                .iter()
                .flatten()
                .all(|extent| extent.is_finite() && *extent > 0.0)
                && data
                    .radii
                    .into_iter()
                    .all(|radius| radius.is_finite() && radius > 0.0),
            "sprite sizes and radii must be positive and finite"
        );
        let valid_rgb = |rgb: [f32; 3]| {
            rgb.into_iter()
                .all(|channel| channel.is_finite() && (0.0..=1.0).contains(&channel))
        };
        let valid_rgba = |rgba: [f32; 4]| {
            rgba.into_iter()
                .all(|channel| channel.is_finite() && (0.0..=1.0).contains(&channel))
        };
        assert!(
            data.colors
                .background
                .into_iter()
                .all(|channel| channel.is_finite() && (0.0..=1.0).contains(&channel))
                && valid_rgb(data.colors.board)
                && valid_rgba(data.colors.bounds)
                && valid_rgba(data.colors.separated_disk)
                && valid_rgba(data.colors.contact_disk)
                && data.colors.tints.into_iter().all(valid_rgb),
            "colors must be finite and in range"
        );
        data
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Contact {
    Separated,
    Tangent,
    Overlapping,
}

impl Contact {
    #[cfg(any(not(target_arch = "wasm32"), test))]
    pub(super) fn label(self) -> &'static str {
        match self {
            Self::Separated => "Separated",
            Self::Tangent => "Tangent",
            Self::Overlapping => "Overlapping",
        }
    }
}

struct Scene {
    data: Data,
    distance: u32,
    sprite_bounds: bool,
    collision_circles: bool,
}

impl Scene {
    fn new(data: Data) -> Self {
        Self {
            distance: data.initial.distance,
            sprite_bounds: data.initial.sprite_bounds,
            collision_circles: data.initial.collision_circles,
            data,
        }
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn parse_distance(&self, distance: f64) -> Option<u32> {
        self.data.distance_range.parse(distance)
    }

    fn set_distance(&mut self, distance: u32) -> bool {
        if !self.data.distance_range.accepts(distance) || distance == self.distance {
            return false;
        }
        self.distance = distance;
        true
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn move_distance(&mut self, delta: i64) -> bool {
        let range = self.data.distance_range;
        let next =
            (i64::from(self.distance) + delta).clamp(i64::from(range.min), i64::from(range.max));
        self.set_distance(next as u32)
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn nudge_distance(&mut self, direction: i64) -> bool {
        let step = i64::from(self.data.distance_range.step);
        self.move_distance(direction.signum() * step)
    }

    fn set_sprite_bounds(&mut self, visible: bool) -> bool {
        if visible == self.sprite_bounds {
            return false;
        }
        self.sprite_bounds = visible;
        true
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn toggle_sprite_bounds(&mut self) -> bool {
        self.set_sprite_bounds(!self.sprite_bounds)
    }

    fn set_collision_circles(&mut self, visible: bool) -> bool {
        if visible == self.collision_circles {
            return false;
        }
        self.collision_circles = visible;
        true
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn toggle_collision_circles(&mut self) -> bool {
        self.set_collision_circles(!self.collision_circles)
    }

    fn reset(&mut self) -> bool {
        let initial = self.data.initial;
        let changed = self.distance != initial.distance
            || self.sprite_bounds != initial.sprite_bounds
            || self.collision_circles != initial.collision_circles;
        self.distance = initial.distance;
        self.sprite_bounds = initial.sprite_bounds;
        self.collision_circles = initial.collision_circles;
        changed
    }

    fn centers(&self) -> [[f64; 2]; 2] {
        let left = self.data.left_center;
        [left, [left[0] + f64::from(self.distance), left[1]]]
    }

    fn radius_sum(&self) -> f64 {
        self.data.radii.iter().sum()
    }

    fn contact(&self) -> Contact {
        let [left, right] = self.centers();
        let dx = right[0] - left[0];
        let dy = right[1] - left[1];
        let distance_squared = dx * dx + dy * dy;
        let sum = self.radius_sum();
        let threshold = sum * sum;
        if distance_squared > threshold {
            Contact::Separated
        } else if distance_squared < threshold {
            Contact::Overlapping
        } else {
            Contact::Tangent
        }
    }

    fn camera_frame(&self, drawable: [u32; 2]) -> Result<Option<CameraFrame2d>, ViewError> {
        Camera2d::new(self.data.logical_size, [0.0; 2], 1.0)?.frame(drawable)
    }

    fn sprite_transform(
        center: [f64; 2],
        size: [f64; 2],
        world_to_clip: Transform2d,
    ) -> Transform2d {
        Transform2d::from_columns([[size[0] as f32, 0.0], [0.0, size[1] as f32], [0.0, 0.0]])
            .then(Transform2d::from_translation([
                center[0] as f32,
                center[1] as f32,
            ]))
            .then(world_to_clip)
    }

    fn sprites(
        &self,
        image: SpriteImageId,
        world_to_clip: Transform2d,
    ) -> Result<Vec<Sprite2d>, ViewError> {
        let centers = self.centers();
        let mut sprites = Vec::with_capacity(2);
        for index in 0..2 {
            sprites.push(Sprite2d {
                image,
                transform: Self::sprite_transform(
                    centers[index],
                    self.data.sprite_sizes[index],
                    world_to_clip,
                ),
                tint: self.data.colors.tints[index],
                flip_x: index == 1,
                alpha: SpriteAlpha::Blend,
                filter: TextureFilter::Linear,
            });
        }
        Ok(sprites)
    }

    fn overlays(&self) -> Vec<ColliderOverlay2d> {
        let centers = self.centers();
        let mut overlays = Vec::with_capacity(4);
        if self.collision_circles {
            let color = match self.contact() {
                Contact::Separated => self.data.colors.separated_disk,
                Contact::Tangent | Contact::Overlapping => self.data.colors.contact_disk,
            };
            for index in 0..2 {
                overlays.push(ColliderOverlay2d::Circle {
                    center: [centers[index][0] as f32, centers[index][1] as f32],
                    radius: self.data.radii[index] as f32,
                    color,
                });
            }
        }
        if self.sprite_bounds {
            for index in 0..2 {
                let [width, height] = self.data.sprite_sizes[index];
                overlays.push(ColliderOverlay2d::Bounds {
                    center: [centers[index][0] as f32, centers[index][1] as f32],
                    size: [width as f32, height as f32],
                    color: self.data.colors.bounds,
                });
            }
        }
        overlays
    }

    fn readout(&self) -> Readout {
        let range = self.data.distance_range;
        Readout {
            distance: self.distance,
            radius_sum: self.radius_sum(),
            contact: self.contact(),
            sprite_bounds: self.sprite_bounds,
            collision_circles: self.collision_circles,
            distance_min: range.min,
            distance_max: range.max,
            distance_step: range.step,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    distance: u32,
    radius_sum: f64,
    contact: Contact,
    sprite_bounds: bool,
    collision_circles: bool,
    distance_min: u32,
    distance_max: u32,
    distance_step: u32,
}

struct Lesson {
    scene: Scene,
    image: SpriteImageId,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.colors.background)?;
        let board = IndexedMesh::rectangle(
            data.logical_size[0] as f32,
            data.logical_size[1] as f32,
            [data.colors.board; 4],
            QuadDiagonal::TopLeftToBottomRight,
        )?;
        view.set_indexed_mesh(board);
        let image = view.register_sprite_image(TextureImage::decode(include_bytes!(
            "../../../../shared/textures/sprites-and-alpha-fish.png"
        ))?)?;
        Ok(Self {
            scene: Scene::new(data),
            image,
        })
    }

    fn prepare(&mut self, view: &mut View, [width, height]: [u32; 2]) -> Result<(), ViewError> {
        if width == 0 || height == 0 {
            return Ok(());
        }
        let Some(frame) = self.scene.camera_frame([width, height])? else {
            return Ok(());
        };
        let world_to_clip = frame.world_to_clip();
        view.set_scene_clip(Some(frame.clip_rect()))?;
        view.set_transform_2d(world_to_clip)?;
        let sprites = self.scene.sprites(self.image, world_to_clip)?;
        view.set_sprites(&sprites)?;
        view.set_collider_overlays_2d(world_to_clip, &self.scene.overlays())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene() -> Scene {
        Scene::new(Data::load())
    }

    #[test]
    fn data_matches_the_shared_lesson_layout_and_colors() {
        let data = Data::load();
        assert_eq!(data.logical_size, [480.0, 270.0]);
        assert_eq!(data.left_center, [-72.0, 0.0]);
        assert_eq!(data.distance_range.min, 0);
        assert_eq!(data.distance_range.max, 160);
        assert_eq!(data.distance_range.step, 1);
        assert_eq!(data.test_distances.bounds_overlap, 70);
        assert_eq!(data.test_distances.tangent, 44);
        assert_eq!(data.test_distances.circle_overlap, 32);
        assert_eq!(data.sprite_sizes, [[100.0, 60.0], [80.0, 48.0]]);
        assert_eq!(data.radii, [26.0, 18.0]);
        assert_eq!(data.initial.distance, 112);
        assert!(data.initial.sprite_bounds);
        assert!(data.initial.collision_circles);
        let fish = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/sprites-and-alpha-fish.png"
        ))
        .unwrap();
        assert_eq!(fish.size(), [160, 96]);
    }

    #[test]
    fn contact_uses_squared_distance_and_exact_tangency() {
        let mut scene = scene();
        assert_eq!(scene.contact(), Contact::Separated);
        assert_eq!(scene.radius_sum(), 44.0);
        assert_eq!(scene.centers(), [[-72.0, 0.0], [40.0, 0.0]]);
        for (distance, expected) in [
            (112, Contact::Separated),
            (70, Contact::Separated),
            (45, Contact::Separated),
            (44, Contact::Tangent),
            (43, Contact::Overlapping),
            (32, Contact::Overlapping),
            (0, Contact::Overlapping),
        ] {
            if distance != scene.distance {
                assert!(scene.set_distance(distance));
            }
            assert_eq!(scene.contact(), expected, "distance {distance}");
            assert_eq!(scene.centers()[1][0], -72.0 + f64::from(distance));
        }
        assert!(scene.nudge_distance(1));
        assert_eq!(scene.distance, 1);
        assert!(scene.nudge_distance(-1));
        assert_eq!(scene.distance, 0);
        assert!(!scene.nudge_distance(-1));
        assert!(!scene.set_distance(161));
        assert_eq!(scene.distance, 0, "invalid distance preserves selection");
    }

    #[test]
    fn browser_distance_validation_rejects_invalid_or_fractional_values() {
        let scene = scene();
        assert_eq!(scene.parse_distance(112.0), Some(112));
        assert_eq!(scene.parse_distance(0.0), Some(0));
        assert_eq!(scene.parse_distance(160.0), Some(160));
        for invalid in [f64::NAN, f64::INFINITY, -1.0, 161.0, 44.5, -0.0 + 0.5] {
            assert_eq!(scene.parse_distance(invalid), None, "{invalid}");
        }
    }

    #[test]
    fn overlays_follow_visibility_and_contact_and_sprite_geometry_stays_in_world_units() {
        let mut scene = scene();
        let sizes = scene.data.sprite_sizes;
        let colors = scene.data.colors.tints;
        let frame = scene.camera_frame([480, 270]).unwrap().unwrap();
        let world = frame.world_to_clip();
        let centers = scene.centers();
        let left = Scene::sprite_transform(centers[0], sizes[0], world);
        let right = Scene::sprite_transform(centers[1], sizes[1], world);
        let same_point = |actual: [f32; 2], expected: [f32; 2]| {
            assert!(
                (actual[0] - expected[0]).abs() < 1e-5 && (actual[1] - expected[1]).abs() < 1e-5,
                "{actual:?} != {expected:?}"
            );
        };
        same_point(
            left.transform_point([0.0, 0.0]),
            world.transform_point([-72.0, 0.0]),
        );
        same_point(
            right.transform_point([0.0, 0.0]),
            world.transform_point([40.0, 0.0]),
        );
        same_point(
            left.transform_point([0.5, 0.3]),
            world.transform_point([-22.0, 18.0]),
        );
        same_point(
            right.transform_point([-0.4, 0.24]),
            world.transform_point([8.0, 11.52]),
        );
        assert_eq!(sizes[0][0] / sizes[0][1], 100.0 / 60.0);
        assert_eq!(sizes[1][0] / sizes[1][1], 80.0 / 48.0);
        assert_ne!(colors[0], colors[1]);

        let overlays = scene.overlays();
        assert_eq!(overlays.len(), 4);
        assert!(matches!(overlays[0], ColliderOverlay2d::Circle { .. }));
        assert!(matches!(overlays[1], ColliderOverlay2d::Circle { .. }));
        assert!(matches!(overlays[2], ColliderOverlay2d::Bounds { .. }));
        assert!(matches!(overlays[3], ColliderOverlay2d::Bounds { .. }));
        match overlays[0] {
            ColliderOverlay2d::Circle {
                center,
                radius,
                color,
            } => {
                assert_eq!(center, [-72.0, 0.0]);
                assert_eq!(radius, 26.0);
                assert_eq!(color, scene.data.colors.separated_disk);
            }
            _ => unreachable!(),
        }
        match overlays[3] {
            ColliderOverlay2d::Bounds { center, size, .. } => {
                assert_eq!(center, [40.0, 0.0]);
                assert_eq!(size, [80.0, 48.0]);
            }
            _ => unreachable!(),
        }

        assert!(scene.set_distance(44));
        match scene.overlays()[0] {
            ColliderOverlay2d::Circle { color, .. } => {
                assert_eq!(color, scene.data.colors.contact_disk);
            }
            _ => unreachable!(),
        }

        assert!(scene.set_sprite_bounds(false));
        assert_eq!(scene.overlays().len(), 2);
        assert!(
            scene
                .overlays()
                .iter()
                .all(|overlay| matches!(overlay, ColliderOverlay2d::Circle { .. }))
        );
        assert!(scene.set_collision_circles(false));
        assert!(scene.overlays().is_empty());
        assert_eq!(scene.contact(), Contact::Tangent);
        assert!(scene.set_distance(32));
        assert_eq!(scene.contact(), Contact::Overlapping);
        assert!(scene.reset());
        assert_eq!(scene.distance, 112);
        assert!(scene.sprite_bounds);
        assert!(scene.collision_circles);
        assert_eq!(scene.contact(), Contact::Separated);
        assert!(!scene.reset());
    }

    #[test]
    fn uniform_camera_framing_matches_wide_tall_and_zero_extents() {
        let scene = scene();
        assert!(scene.camera_frame([0, 270]).unwrap().is_none());
        assert!(scene.camera_frame([480, 0]).unwrap().is_none());
        for (size, expected_clip, expected_ppu) in [
            ([960, 600], [0, 30, 960, 540], 2.0),
            ([480, 270], [0, 0, 480, 270], 1.0),
            ([800, 270], [160, 0, 480, 270], 1.0),
            ([270, 960], [0, 404, 270, 152], 0.5625),
        ] {
            let frame = scene.camera_frame(size).unwrap().unwrap();
            let clip = frame.clip_rect();
            assert_eq!(
                [clip.origin[0], clip.origin[1], clip.size[0], clip.size[1]],
                expected_clip,
                "{size:?}"
            );
            let left = frame.world_to_pixel([-72.0, 0.0]).unwrap();
            let right = frame.world_to_pixel([40.0, 0.0]).unwrap();
            assert!((right[0] - left[0] - 112.0 * expected_ppu).abs() < 1e-9);
            let top = frame.world_to_pixel([0.0, 135.0]).unwrap();
            let bottom = frame.world_to_pixel([0.0, -135.0]).unwrap();
            assert!((bottom[1] - top[1] - 270.0 * expected_ppu).abs() < 1e-9);
            let world = frame.world_to_clip();
            let columns = world.to_columns();
            let sx = columns[0][0];
            let sy = columns[1][1];
            assert!((sx * size[0] as f32 / 2.0 - expected_ppu as f32).abs() < 1e-5);
            assert!((sy * size[1] as f32 / 2.0 - expected_ppu as f32).abs() < 1e-5);
        }
    }
}
