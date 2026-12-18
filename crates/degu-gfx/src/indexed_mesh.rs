use crate::{TriangleVertex, ViewError, vertex_color::VERTEX_STRIDE};

/// The shared edge of the quad's two triangles.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QuadDiagonal {
    TopLeftToBottomRight,
    BottomLeftToTopRight,
}

/// A validated triangle list with XY positions, linear RGB colors and u32 indices.
#[derive(Clone, Debug, PartialEq)]
pub struct IndexedMesh {
    vertices: Box<[TriangleVertex]>,
    indices: Box<[u32]>,
}

impl IndexedMesh {
    /// Construct a quad with colors ordered top-left, bottom-left, bottom-right, top-right.
    pub fn quad(colors: [[f32; 3]; 4], diagonal: QuadDiagonal) -> Result<Self, ViewError> {
        let positions = [[-0.75, 0.75], [-0.75, -0.75], [0.75, -0.75], [0.75, 0.75]];
        let vertices: [_; 4] = std::array::from_fn(|i| TriangleVertex {
            position: positions[i],
            color: colors[i],
        });
        let indices = match diagonal {
            QuadDiagonal::TopLeftToBottomRight => [0, 1, 2, 0, 2, 3],
            QuadDiagonal::BottomLeftToTopRight => [0, 1, 3, 1, 2, 3],
        };
        Self::from_parts(vertices, indices)
    }

    /// Validate the vertex attributes and a nonempty list of complete indexed triangles.
    pub fn from_parts(
        vertices: impl Into<Box<[TriangleVertex]>>,
        indices: impl Into<Box<[u32]>>,
    ) -> Result<Self, ViewError> {
        let vertices = vertices.into();
        let indices = indices.into();
        if indices.is_empty() || !indices.len().is_multiple_of(3) {
            return Err(ViewError::InvalidIndexCount {
                count: indices.len(),
            });
        }
        let max_bytes = wgpu::Limits::default().max_buffer_size as usize;
        if vertices.len() > max_bytes / VERTEX_STRIDE
            || indices.len() > max_bytes / size_of::<u32>()
        {
            return Err(ViewError::IndexedMeshTooLarge);
        }
        for (index, vertex) in vertices.iter().enumerate() {
            if let Some(attribute) = vertex.invalid_attribute() {
                return Err(ViewError::InvalidMeshVertex { index, attribute });
            }
        }
        for (offset, &index) in indices.iter().enumerate() {
            if index as usize >= vertices.len() {
                return Err(ViewError::IndexOutOfBounds {
                    offset,
                    index,
                    vertex_count: vertices.len(),
                });
            }
        }
        Ok(Self { vertices, indices })
    }

    pub fn vertices(&self) -> &[TriangleVertex] {
        &self.vertices
    }

    pub fn indices(&self) -> &[u32] {
        &self.indices
    }

    pub(crate) fn into_indices(self) -> Box<[u32]> {
        self.indices
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_triangle_lists_and_vertex_attributes() {
        let vertex = TriangleVertex {
            position: [0.0, 0.0],
            color: [1.0, 0.0, 0.0],
        };
        for indices in [&[][..], &[0, 0][..], &[0, 0, 0, 0][..]] {
            assert!(matches!(IndexedMesh::from_parts([vertex], indices),
                Err(ViewError::InvalidIndexCount { count }) if count == indices.len()));
        }
        assert!(matches!(
            IndexedMesh::from_parts([], [0, 0, 0]),
            Err(ViewError::IndexOutOfBounds {
                offset: 0,
                index: 0,
                vertex_count: 0
            })
        ));
        for (vertex, expected) in [
            (
                TriangleVertex {
                    position: [f32::INFINITY, 0.0],
                    ..vertex
                },
                "position",
            ),
            (
                TriangleVertex {
                    color: [0.0, f32::NAN, 0.0],
                    ..vertex
                },
                "color",
            ),
        ] {
            assert!(matches!(IndexedMesh::from_parts([vertex], [0, 0, 0]),
                Err(ViewError::InvalidMeshVertex { index: 0, attribute }) if attribute == expected));
        }
    }
}
