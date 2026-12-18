//! The cross marks the local origin. Applying the translation first makes
//! that origin orbit the center of the view when the rotation comes second.

use degu_gfx::{IndexedMesh, Transform2d, TriangleVertex, View, ViewError};

use super::indexed_quad::QuadData;

pub(crate) struct PivotDemo {
    offset: [f32; 2],
    angle: f32,
    speed: f32,
    move_step: f32,
    move_limit: f32,
    pub(crate) paused: bool,
    pub(crate) translate_first: bool,
}

impl PivotDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Self::data();
        view.set_clear_color([0.02, 0.02, 0.02, 1.0])?;
        view.set_indexed_mesh(Self::mesh(&data)?);
        let demo = Self::from_data(&data);
        view.set_transform_2d(demo.transform())?;
        Ok(demo)
    }

    fn data() -> serde_json::Value {
        serde_json::from_str(include_str!("../../../shared/pivot.json")).expect("valid pivot JSON")
    }

    fn scalar(data: &serde_json::Value, key: &str) -> f32 {
        data[key].as_f64().expect("numeric pivot setting") as f32
    }

    fn from_data(data: &serde_json::Value) -> Self {
        Self {
            offset: serde_json::from_value(data["initialOffset"].clone())
                .expect("initial XY offset"),
            angle: Self::scalar(data, "initialAngle"),
            speed: Self::scalar(data, "radiansPerSecond"),
            move_step: Self::scalar(data, "moveStep"),
            move_limit: Self::scalar(data, "moveLimit"),
            paused: false,
            translate_first: false,
        }
    }

    fn mesh(data: &serde_json::Value) -> Result<IndexedMesh, ViewError> {
        let quad = QuadData::load().mesh(true, false)?;
        let scale = Self::scalar(data, "quadScale");
        let offset = Self::scalar(data, "quadOffset");
        let mut vertices = quad.vertices().to_vec();
        for vertex in &mut vertices {
            let [x, y] = vertex.position;
            vertex.position = [x * scale + offset, y * scale];
        }
        let marker_start = vertices.len() as u32;
        let marker: [[f32; 2]; 8] =
            serde_json::from_value(data["markerPositions"].clone()).expect("cross XY positions");
        vertices.extend(marker.map(|position| TriangleVertex {
            position,
            color: [1.0; 3],
        }));
        let mut indices = quad.indices().to_vec();
        let marker_indices: [u32; 12] =
            serde_json::from_value(data["markerIndices"].clone()).expect("cross triangle indices");
        indices.extend(marker_indices.map(|index| index + marker_start));
        IndexedMesh::from_parts(vertices, indices)
    }

    pub(crate) fn move_by(&mut self, x: i8, y: i8) {
        for (axis, direction) in self.offset.iter_mut().zip([x, y]) {
            *axis = (*axis + f32::from(direction.signum()) * self.move_step)
                .clamp(-self.move_limit, self.move_limit);
        }
    }

    pub(crate) fn advance(&mut self, seconds: f32) {
        if !self.paused && seconds.is_finite() && seconds > 0.0 {
            self.angle =
                (self.angle + seconds.min(0.1) * self.speed).rem_euclid(std::f32::consts::TAU);
        }
    }

    pub(crate) fn transform(&self) -> Transform2d {
        let rotate = Transform2d::from_rotation(self.angle);
        let translate = Transform2d::from_translation(self.offset);
        if self.translate_first {
            translate.then(rotate)
        } else {
            rotate.then(translate)
        }
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn title(&self) -> String {
        let order = if self.translate_first {
            "Shift → Rotate"
        } else {
            "Rotate → Shift"
        };
        let motion = if self.paused { "Paused" } else { "Rotating" };
        format!("DEGU 006 - Pivot | {order} | {motion} | Arrows: move | Space: pause | O: order")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pause_keeps_the_angle_while_order_and_translation_change() {
        let mut demo = PivotDemo::from_data(&PivotDemo::data());
        demo.advance(0.05);
        let pose = demo.transform().to_columns();
        demo.paused = true;
        demo.advance(50.0);
        assert_eq!(demo.transform().to_columns(), pose);
        demo.translate_first = true;
        let reversed = demo.transform().to_columns();
        assert_eq!(reversed[..2], pose[..2]);
        assert!(reversed[2][1] > 0.1);
        demo.move_by(0, 1);
        assert!(demo.transform().to_columns()[2][1] > reversed[2][1]);
        demo.paused = false;
        demo.advance(0.05);
        assert_ne!(demo.transform().to_columns()[0], reversed[0]);
    }
}
