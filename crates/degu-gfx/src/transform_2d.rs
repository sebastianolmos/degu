/// An affine 2D transform acting on column vectors.
///
/// The columns are the transformed X axis, Y axis, and origin, in that order.
/// A view validates that all coefficients are finite before accepting the transform.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Transform2d {
    columns: [[f32; 2]; 3],
}

impl Transform2d {
    pub const IDENTITY: Self = Self::from_columns([[1.0, 0.0], [0.0, 1.0], [0.0, 0.0]]);

    pub const fn from_columns(columns: [[f32; 2]; 3]) -> Self {
        Self { columns }
    }

    pub const fn from_translation(offset: [f32; 2]) -> Self {
        Self::from_columns([[1.0, 0.0], [0.0, 1.0], offset])
    }

    /// A positive angle rotates counterclockwise in Y-up coordinates.
    pub fn from_rotation(radians: f32) -> Self {
        let (sin, cos) = radians.sin_cos();
        Self::from_columns([[cos, sin], [-sin, cos], [0.0, 0.0]])
    }

    /// Apply this transform first and `next` second (`next * self`).
    pub fn then(self, next: Self) -> Self {
        let [x, y, origin] = self.columns;
        Self::from_columns([
            next.transform_vector(x),
            next.transform_vector(y),
            next.transform_point(origin),
        ])
    }

    pub fn transform_point(self, point: [f32; 2]) -> [f32; 2] {
        let [x, y] = self.transform_vector(point);
        let [tx, ty] = self.columns[2];
        [x + tx, y + ty]
    }

    pub const fn to_columns(self) -> [[f32; 2]; 3] {
        self.columns
    }

    pub(crate) fn is_finite(self) -> bool {
        self.columns.into_iter().flatten().all(f32::is_finite)
    }

    fn transform_vector(self, [x, y]: [f32; 2]) -> [f32; 2] {
        let [[a, b], [c, d], _] = self.columns;
        [a * x + c * y, b * x + d * y]
    }
}

impl Default for Transform2d {
    fn default() -> Self {
        Self::IDENTITY
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn composition_moves_the_origin_and_preserves_the_expected_orientation() {
        let translate = Transform2d::from_translation([0.35, 0.0]);
        let rotate = Transform2d::from_rotation(std::f32::consts::FRAC_PI_2);
        let rotate_first = rotate.then(translate);
        let translate_first = translate.then(rotate);
        for (transform, point, expected) in [
            (rotate_first, [0.0, 0.0], [0.35, 0.0]),
            (translate_first, [0.0, 0.0], [0.0, 0.35]),
            (rotate_first, [0.2, 0.1], [0.25, 0.2]),
            (translate_first, [0.2, 0.1], [-0.1, 0.55]),
            (Transform2d::IDENTITY, [0.2, 0.1], [0.2, 0.1]),
        ] {
            let actual = transform.transform_point(point);
            for (actual, expected) in actual.into_iter().zip(expected) {
                assert!((actual - expected).abs() < 1e-6);
            }
        }
    }
}
