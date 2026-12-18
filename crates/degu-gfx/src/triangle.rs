use crate::ViewError;

/// A 2D clip-space position and a linear RGB color.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TriangleVertex {
    pub position: [f32; 2],
    pub color: [f32; 3],
}

/// Three vertices in draw order, with no index buffer.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Triangle([TriangleVertex; 3]);

impl Triangle {
    /// Build the built-in triangle with colors in top, bottom-left, bottom-right order.
    pub fn primitive(colors: [[f32; 3]; 3]) -> Result<Self, ViewError> {
        let positions = [[0.0, 0.75], [-0.75, -0.65], [0.75, -0.65]];
        Self::from_vertices(std::array::from_fn(|i| TriangleVertex {
            position: positions[i],
            color: colors[i],
        }))
    }

    /// Positions must be finite. Color components must be finite and in [0, 1].
    pub fn from_vertices(vertices: [TriangleVertex; 3]) -> Result<Self, ViewError> {
        for (index, vertex) in vertices.iter().enumerate() {
            if let Some(attribute) = vertex.invalid_attribute() {
                return Err(ViewError::InvalidTriangleVertex { index, attribute });
            }
        }
        Ok(Self(vertices))
    }

    /// Inspect the vertices submitted to the GPU.
    pub fn vertices(&self) -> &[TriangleVertex; 3] {
        &self.0
    }
}

impl TriangleVertex {
    pub(crate) fn invalid_attribute(&self) -> Option<&'static str> {
        if !self.position.iter().all(|value| value.is_finite()) {
            return Some("position");
        }
        if !self.color.iter().all(|value| (0.0..=1.0).contains(value)) {
            return Some("color");
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_positions_and_colors_before_replacement() {
        let colors = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
        let original = Triangle::primitive(colors).unwrap();

        let mut current = original;
        let mut bad_position = *original.vertices();
        bad_position[1].position[0] = f32::INFINITY;
        for (replacement, index, attribute) in [
            (Triangle::from_vertices(bad_position), 1, "position"),
            (
                Triangle::primitive([[1.01, 0.0, 0.0], colors[1], colors[2]]),
                0,
                "color",
            ),
            (
                Triangle::primitive([colors[0], colors[1], [f32::NAN, 0.0, 0.0]]),
                2,
                "color",
            ),
        ] {
            let result = replacement.map(|triangle| current = triangle);
            assert!(matches!(result, Err(ViewError::InvalidTriangleVertex {
                index: actual_index,
                attribute: actual_attribute,
            }) if (actual_index, actual_attribute) == (index, attribute)));
            assert_eq!(current, original);
        }
    }
}
