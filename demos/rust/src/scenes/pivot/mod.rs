//! The cross marks a movable pivot and the ring marks the fixed view origin.
//! Moving the quad away from the pivot before rotation makes it orbit.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;

use degu_gfx::{IndexedMesh, Transform2d, TriangleDisplay, TriangleVertex, View, ViewError};

use crate::quad_geometry::QuadData;

pub(crate) struct PivotDemo {
    offset: [f32; 2],
    angle: f32,
    speed: f32,
    move_step: f32,
    move_limit: f32,
    orbit_distance: f32,
    origin_ring: IndexedMesh,
    cross: IndexedMesh,
    guides_dirty: bool,
    pub(crate) paused: bool,
    pub(crate) translate_first: bool,
    pub(crate) display: TriangleDisplay,
}

impl PivotDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Self::data();
        view.set_clear_color([0.02, 0.02, 0.02, 1.0])?;
        view.set_indexed_mesh(Self::quad(&data)?);
        let mut demo = Self::from_data(&data)?;
        demo.apply(view)?;
        Ok(demo)
    }

    fn data() -> serde_json::Value {
        serde_json::from_str(include_str!("../../../../shared/pivot.json"))
            .expect("valid pivot JSON")
    }

    fn scalar(data: &serde_json::Value, key: &str) -> f32 {
        data[key].as_f64().expect("numeric pivot setting") as f32
    }

    fn from_data(data: &serde_json::Value) -> Result<Self, ViewError> {
        let origin = &data["origin"];
        let sides = serde_json::from_value(origin["sides"].clone()).expect("circle side count");
        let origin_ring = IndexedMesh::circle(
            Self::scalar(origin, "radius"),
            Self::scalar(origin, "innerRadius"),
            sides,
            [Self::scalar(origin, "gray"); 3],
        )?;
        let marker: [[f32; 2]; 8] =
            serde_json::from_value(data["markerPositions"].clone()).expect("cross XY positions");
        let marker_indices: [u32; 12] =
            serde_json::from_value(data["markerIndices"].clone()).expect("cross triangle indices");
        let cross = IndexedMesh::from_parts(
            marker.map(|position| TriangleVertex {
                position,
                color: [1.0; 3],
            }),
            marker_indices,
        )?;
        Ok(Self {
            offset: serde_json::from_value(data["initialOffset"].clone())
                .expect("initial XY offset"),
            angle: Self::scalar(data, "initialAngle"),
            speed: Self::scalar(data, "radiansPerSecond"),
            move_step: Self::scalar(data, "moveStep"),
            move_limit: Self::scalar(data, "moveLimit"),
            orbit_distance: Self::scalar(data, "orbitDistance"),
            origin_ring,
            cross,
            guides_dirty: true,
            paused: false,
            translate_first: false,
            display: TriangleDisplay::Fill,
        })
    }

    fn quad(data: &serde_json::Value) -> Result<IndexedMesh, ViewError> {
        let quad = QuadData::load().mesh(true, false)?;
        let scale = Self::scalar(data, "quadScale");
        let mut vertices = quad.vertices().to_vec();
        for vertex in &mut vertices {
            let [x, y] = vertex.position;
            vertex.position = [x * scale, y * scale];
        }
        IndexedMesh::from_parts(vertices, quad.indices())
    }

    fn guides(&self) -> Result<IndexedMesh, ViewError> {
        let mut vertices = self.origin_ring.vertices().to_vec();
        let marker_start = vertices.len() as u32;
        let [dx, dy] = self.offset;
        vertices.extend(self.cross.vertices().iter().map(|vertex| {
            let [x, y] = vertex.position;
            TriangleVertex {
                position: [x + dx, y + dy],
                color: vertex.color,
            }
        }));
        let mut indices = self.origin_ring.indices().to_vec();
        indices.extend(
            self.cross
                .indices()
                .iter()
                .map(|index| index + marker_start),
        );
        IndexedMesh::from_parts(vertices, indices)
    }

    pub(crate) fn move_by(&mut self, x: i8, y: i8) {
        let previous = self.offset;
        for (axis, direction) in self.offset.iter_mut().zip([x, y]) {
            *axis = (*axis + f32::from(direction.signum()) * self.move_step)
                .clamp(-self.move_limit, self.move_limit);
        }
        self.guides_dirty |= self.offset != previous;
    }

    pub(crate) fn advance(&mut self, seconds: f32) {
        if !self.paused && seconds.is_finite() && seconds > 0.0 {
            self.angle =
                (self.angle + seconds.min(0.1) * self.speed).rem_euclid(std::f32::consts::TAU);
        }
    }

    fn transform(&self) -> Transform2d {
        let rotate = Transform2d::from_rotation(self.angle);
        let place_pivot = Transform2d::from_translation(self.offset);
        let local = if self.translate_first {
            Transform2d::from_translation([self.orbit_distance, 0.0]).then(rotate)
        } else {
            rotate
        };
        local.then(place_pivot)
    }

    pub(crate) fn apply(&mut self, view: &mut View) -> Result<(), ViewError> {
        if self.guides_dirty {
            view.set_guide_mesh(Some(self.guides()?));
            self.guides_dirty = false;
        }
        view.set_triangle_display_override(
            (self.display == TriangleDisplay::Lines).then_some(TriangleDisplay::Lines),
        );
        view.set_transform_2d(self.transform())
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn title(&self) -> String {
        let order = if self.translate_first {
            "Shift → Rotate"
        } else {
            "Rotate → Shift"
        };
        let motion = if self.paused { "Paused" } else { "Rotating" };
        let display = self.display;
        format!(
            "DEGU 006 - Pivot | {order} | {motion} | {display:?} | Arrows: move | Space: pause | O: order | M: display"
        )
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use crate::native::{FrameMode, NativeEntry, NativeLesson, Redraw};
    use winit::keyboard::{Key, NamedKey};

    pub(crate) const ENTRY: NativeEntry = NativeEntry {
        key: "pivot",
        title: "DEGU 006 - Pivot",
        size: [640, 640],
        mount: |view| Ok(Box::new(PivotDemo::new(view)?)),
    };

    impl NativeLesson for PivotDemo {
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
                Key::Named(NamedKey::Space) => self.paused = !self.paused,
                Key::Character("o" | "O") => self.translate_first = !self.translate_first,
                Key::Character("m" | "M") => {
                    self.display = if self.display == TriangleDisplay::Fill {
                        TriangleDisplay::Lines
                    } else {
                        TriangleDisplay::Fill
                    };
                }
                _ => return Ok(None),
            }
            Ok(Some(Redraw::Title(self.title())))
        }

        fn frame_mode(&self) -> FrameMode {
            if self.paused {
                FrameMode::Paused
            } else {
                FrameMode::Running
            }
        }

        fn prepare_frame(
            &mut self,
            view: &mut View,
            _: [u32; 2],
            seconds: f32,
        ) -> Result<(), ViewError> {
            self.advance(seconds);
            self.apply(view)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pause_keeps_the_angle_while_order_and_translation_change() {
        let mut demo = PivotDemo::from_data(&PivotDemo::data()).unwrap();
        demo.advance(0.05);
        let pose = demo.transform().to_columns();
        demo.paused = true;
        demo.advance(50.0);
        assert_eq!(demo.transform().to_columns(), pose);
        demo.translate_first = true;
        let reversed = demo.transform().to_columns();
        assert_eq!(reversed[..2], pose[..2]);
        assert!((reversed[2][0] - pose[2][0] - demo.orbit_distance * pose[0][0]).abs() < 1e-6);
        assert!(reversed[2][1] > 0.1);
        let guides = demo.guides().unwrap();
        demo.move_by(0, 1);
        let moved = demo.transform().to_columns();
        assert_eq!(moved[2][0], reversed[2][0]);
        assert!((moved[2][1] - reversed[2][1] - demo.move_step).abs() < 1e-6);
        let updated_guides = demo.guides().unwrap();
        let ring_len = demo.origin_ring.vertices().len();
        assert_eq!(
            &updated_guides.vertices()[..ring_len],
            &guides.vertices()[..ring_len]
        );
        assert_eq!(
            updated_guides.vertices()[ring_len].position[0],
            guides.vertices()[ring_len].position[0]
        );
        assert!(
            (updated_guides.vertices()[ring_len].position[1]
                - guides.vertices()[ring_len].position[1]
                - demo.move_step)
                .abs()
                < 1e-6
        );
        demo.paused = false;
        demo.advance(0.05);
        assert_ne!(demo.transform().to_columns()[0], reversed[0]);
    }
}
