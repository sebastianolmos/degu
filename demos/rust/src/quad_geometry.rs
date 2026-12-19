use degu_gfx::{IndexedMesh, QuadDiagonal, TriangleVertex, ViewError};

pub(crate) struct QuadData {
    positions: [[f32; 2]; 4],
    colors: [[f32; 3]; 4],
    indices: [[u32; 6]; 2],
}

impl QuadData {
    pub(crate) fn load() -> Self {
        let mut data: serde_json::Value =
            serde_json::from_str(include_str!("../../shared/indexed-quad.json"))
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

    pub(crate) fn parts(&self, alternate: bool) -> ([TriangleVertex; 4], [u32; 6]) {
        (self.vertices(), self.indices[usize::from(alternate)])
    }

    pub(crate) fn mesh(&self, explicit: bool, alternate: bool) -> Result<IndexedMesh, ViewError> {
        if explicit {
            let (vertices, indices) = self.parts(alternate);
            IndexedMesh::from_parts(vertices, indices)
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
