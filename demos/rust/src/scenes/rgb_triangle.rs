//! Draw a built-in triangle or supply the same three vertices explicitly.
//! WGSL reads XY and RGB from the vertex buffer. The rasterizer interpolates
//! the RGB values across the triangle before the fragment stage.

use degu_gfx::{Triangle, TriangleVertex, View, ViewError};

pub(crate) struct TriangleDemo {
    palette: [[[f32; 3]; 3]; 2],
    alternate: [bool; 3],
    pub(crate) explicit: bool,
}

impl TriangleDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        view.set_clear_color([0.02, 0.02, 0.02, 1.0])?;
        let demo = Self {
            palette: serde_json::from_str(include_str!("../../../shared/triangle-colors.json"))
                .expect("the triangle demo palette has two sets of three RGB colors"),
            alternate: [false; 3],
            explicit: false,
        };
        demo.update(view)?;
        Ok(demo)
    }

    pub(crate) fn toggle_vertex(&mut self, view: &mut View, index: usize) -> Result<(), ViewError> {
        self.alternate[index] = !self.alternate[index];
        self.update(view)
    }

    pub(crate) fn set_explicit(
        &mut self,
        view: &mut View,
        explicit: bool,
    ) -> Result<(), ViewError> {
        self.explicit = explicit;
        self.update(view)
    }

    fn update(&self, view: &mut View) -> Result<(), ViewError> {
        let colors = std::array::from_fn(|i| self.palette[usize::from(self.alternate[i])][i]);
        view.set_triangle(triangle(colors, self.explicit)?);
        Ok(())
    }
}

fn triangle([top, left, right]: [[f32; 3]; 3], explicit: bool) -> Result<Triangle, ViewError> {
    if explicit {
        Triangle::from_vertices([
            TriangleVertex {
                position: [0.0, 0.75],
                color: top,
            },
            TriangleVertex {
                position: [-0.75, -0.65],
                color: left,
            },
            TriangleVertex {
                position: [0.75, -0.65],
                color: right,
            },
        ])
    } else {
        Triangle::primitive([top, left, right])
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn primitive_and_explicit_vertices_match_for_distinct_colors() {
        let colors = [[0.9, 0.8, 0.7], [0.6, 0.5, 0.4], [0.3, 0.2, 0.1]];
        let primitive = super::triangle(colors, false).unwrap();
        assert_eq!(primitive, super::triangle(colors, true).unwrap());
        assert_eq!(primitive.vertices().map(|vertex| vertex.color), colors);
    }
}
