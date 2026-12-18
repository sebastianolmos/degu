//! Each consecutive triple of indices references one triangle. Both diagonals
//! cover the same square. They interpolate different corner colors at its center.

use degu_gfx::{IndexedMesh, QuadDiagonal, TriangleVertex, View, ViewError};

struct QuadData {
    positions: [[f32; 2]; 4],
    colors: [[f32; 3]; 4],
    indices: [[u32; 6]; 2],
}

impl QuadData {
    fn load() -> Self {
        let mut data: serde_json::Value =
            serde_json::from_str(include_str!("../../../shared/indexed-quad.json"))
                .expect("valid quad demo JSON");
        Self {
            positions: serde_json::from_value(data["positions"].take()).expect("four XY positions"),
            colors: serde_json::from_value(data["colors"].take()).expect("four RGB colors"),
            indices: serde_json::from_value(data["indices"].take())
                .expect("two lists of six indices"),
        }
    }

    fn vertices(&self) -> [TriangleVertex; 4] {
        std::array::from_fn(|i| TriangleVertex {
            position: self.positions[i],
            color: self.colors[i],
        })
    }

    fn mesh(&self, explicit: bool, alternate: bool) -> Result<IndexedMesh, ViewError> {
        if explicit {
            IndexedMesh::from_parts(self.vertices(), self.indices[usize::from(alternate)])
        } else {
            let diagonal = if alternate {
                QuadDiagonal::BottomLeftToTopRight
            } else {
                QuadDiagonal::TopLeftToBottomRight
            };
            IndexedMesh::quad(self.colors, diagonal)
        }
    }
}

pub(crate) struct QuadDemo {
    data: QuadData,
    pub(crate) explicit: bool,
    pub(crate) alternate: bool,
}

impl QuadDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        let demo = Self {
            data: QuadData::load(),
            explicit: false,
            alternate: false,
        };
        view.set_clear_color([0.02, 0.02, 0.02, 1.0])?;
        view.set_indexed_mesh(demo.data.mesh(false, false)?);
        Ok(demo)
    }

    pub(crate) fn set_geometry(
        &mut self,
        view: &mut View,
        explicit: bool,
        alternate: bool,
    ) -> Result<(), ViewError> {
        view.set_indexed_mesh(self.data.mesh(explicit, alternate)?);
        self.explicit = explicit;
        self.alternate = alternate;
        Ok(())
    }

    pub(crate) fn try_invalid_index(&self, view: &mut View) -> Result<String, ViewError> {
        let vertices = self.data.vertices();
        let mut indices = self.data.indices[usize::from(self.alternate)];
        indices[5] = vertices.len() as u32;
        match IndexedMesh::from_parts(vertices, indices) {
            Err(error @ ViewError::IndexOutOfBounds { .. }) => Ok(error.to_string()),
            Err(error) => Err(error),
            Ok(mesh) => {
                view.set_indexed_mesh(mesh);
                Ok("The invalid index was unexpectedly accepted".into())
            }
        }
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn title(&self) -> String {
        let source = if self.explicit {
            "Explicit mesh"
        } else {
            "Primitive"
        };
        let diagonal = if self.alternate { "BL-TR" } else { "TL-BR" };
        format!(
            "DEGU 003 - Indexed Quad | {source} | {diagonal} | Space: geometry | D: diagonal | I: invalid index"
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn primitive_matches_explicit_quad_on_both_diagonals() {
        let data = QuadData::load();
        for (alternate, indices) in [(false, [0, 1, 2, 0, 2, 3]), (true, [0, 1, 3, 1, 2, 3])] {
            let mesh = data.mesh(false, alternate).unwrap();
            assert_eq!(mesh, data.mesh(true, alternate).unwrap());
            assert_eq!(mesh.vertices().len(), 4);
            assert_eq!(mesh.indices(), indices);
        }
    }
}
