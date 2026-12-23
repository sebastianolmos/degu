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
        Self::rectangle(1.5, 1.5, colors, diagonal)
    }

    /// Construct an axis-aligned rectangle centered at XY zero.
    ///
    /// Width and height are full extents. Both must be finite and have positive
    /// half-extents in `f32`, or this returns [`ViewError::InvalidRectangleSize`].
    /// Colors follow top-left, bottom-left, bottom-right, top-right order.
    /// Both triangles wind counterclockwise in XY.
    ///
    /// ```
    /// use degu_gfx::{IndexedMesh, QuadDiagonal};
    ///
    /// let mesh = IndexedMesh::rectangle(1.2, 0.6, [[0.2, 0.6, 0.8]; 4],
    ///     QuadDiagonal::TopLeftToBottomRight)?;
    /// assert_eq!(mesh.vertices()[0].position, [-0.6, 0.3]);
    /// # Ok::<(), degu_gfx::ViewError>(())
    /// ```
    pub fn rectangle(
        width: f32,
        height: f32,
        colors: [[f32; 3]; 4],
        diagonal: QuadDiagonal,
    ) -> Result<Self, ViewError> {
        let (x, y) = (width * 0.5, height * 0.5);
        if !x.is_finite() || !y.is_finite() || x <= 0.0 || y <= 0.0 {
            return Err(ViewError::InvalidRectangleSize);
        }
        let positions = [[-x, y], [-x, -y], [x, -y], [x, y]];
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

    /// Construct a regular polygon centered at XY zero. An inner radius of zero
    /// fills the polygon. A positive inner radius leaves a concentric hole.
    pub fn circle(
        radius: f32,
        inner_radius: f32,
        sides: u32,
        color: [f32; 3],
    ) -> Result<Self, ViewError> {
        if !radius.is_finite()
            || !inner_radius.is_finite()
            || inner_radius < 0.0
            || radius <= inner_radius
            || sides < 3
            || !color
                .into_iter()
                .all(|channel| (0.0..=1.0).contains(&channel))
        {
            return Err(ViewError::InvalidCircle);
        }
        let ring = inner_radius > 0.0;
        let sides64 = u64::from(sides);
        let (vertex_count, index_count) = if ring {
            (2 * sides64, 6 * sides64)
        } else {
            (1 + sides64, 3 * sides64)
        };
        let max_bytes = wgpu::Limits::default().max_buffer_size;
        if vertex_count > max_bytes / VERTEX_STRIDE as u64
            || index_count > max_bytes / size_of::<u32>() as u64
        {
            return Err(ViewError::IndexedMeshTooLarge);
        }
        let mut vertices = Vec::with_capacity(vertex_count as usize);
        let mut indices = Vec::with_capacity(index_count as usize);
        if !ring {
            vertices.push(TriangleVertex {
                position: [0.0, 0.0],
                color,
            });
        }
        for side in 0..sides {
            let angle = std::f64::consts::TAU * f64::from(side) / f64::from(sides);
            let (sin, cos) = angle.sin_cos();
            let [x, y] = [cos as f32, sin as f32];
            vertices.push(TriangleVertex {
                position: [radius * x, radius * y],
                color,
            });
            let next = (side + 1) % sides;
            if ring {
                vertices.push(TriangleVertex {
                    position: [inner_radius * x, inner_radius * y],
                    color,
                });
                let outer = 2 * side;
                let next_outer = 2 * next;
                indices.extend([
                    outer,
                    next_outer,
                    outer + 1,
                    next_outer,
                    next_outer + 1,
                    outer + 1,
                ]);
            } else {
                indices.extend([0, side + 1, next + 1]);
            }
        }
        Self::from_parts(vertices, indices)
    }

    /// Validate the vertex attributes and a nonempty list of complete indexed triangles.
    pub fn from_parts(
        vertices: impl Into<Box<[TriangleVertex]>>,
        indices: impl Into<Box<[u32]>>,
    ) -> Result<Self, ViewError> {
        let vertices = vertices.into();
        let indices = indices.into();
        validate_indexed_sizes(vertices.len(), VERTEX_STRIDE, indices.len())?;
        for (index, vertex) in vertices.iter().enumerate() {
            if let Some(attribute) = vertex.invalid_attribute() {
                return Err(ViewError::InvalidMeshVertex { index, attribute });
            }
        }
        validate_indices(vertices.len(), &indices)?;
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

pub(crate) fn validate_indexed_sizes(
    vertex_count: usize,
    stride: usize,
    index_count: usize,
) -> Result<(), ViewError> {
    if index_count == 0 || !index_count.is_multiple_of(3) {
        return Err(ViewError::InvalidIndexCount { count: index_count });
    }
    let max_bytes = wgpu::Limits::default().max_buffer_size as usize;
    if vertex_count > max_bytes / stride || index_count > max_bytes / size_of::<u32>() {
        return Err(ViewError::IndexedMeshTooLarge);
    }
    Ok(())
}

pub(crate) fn validate_indices(vertex_count: usize, indices: &[u32]) -> Result<(), ViewError> {
    for (offset, &index) in indices.iter().enumerate() {
        if index as usize >= vertex_count {
            return Err(ViewError::IndexOutOfBounds {
                offset,
                index,
                vertex_count,
            });
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rectangle_has_independent_extents_and_counterclockwise_triangles() {
        let colors = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [1.0; 3]];
        for (diagonal, indices) in [
            (QuadDiagonal::TopLeftToBottomRight, [0, 1, 2, 0, 2, 3]),
            (QuadDiagonal::BottomLeftToTopRight, [0, 1, 3, 1, 2, 3]),
        ] {
            let mesh = IndexedMesh::rectangle(1.5, 0.5, colors, diagonal).unwrap();
            let expected = [[-0.75, 0.25], [-0.75, -0.25], [0.75, -0.25], [0.75, 0.25]];
            assert_eq!(mesh.indices(), indices);
            for ((vertex, position), color) in mesh.vertices().iter().zip(expected).zip(colors) {
                assert_eq!(*vertex, TriangleVertex { position, color });
            }
            for &triangle in mesh.indices().as_chunks::<3>().0 {
                let [a, b, c] = triangle.map(|index| mesh.vertices()[index as usize].position);
                assert!((b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0]));
            }
            assert_eq!(
                IndexedMesh::rectangle(1.5, 1.5, colors, diagonal).unwrap(),
                IndexedMesh::quad(colors, diagonal).unwrap(),
            );
        }
    }

    #[test]
    fn rectangle_rejects_invalid_extents_and_colors() {
        let diagonal = QuadDiagonal::TopLeftToBottomRight;
        let mut colors = [[0.5; 3]; 4];
        for invalid in [0.0, -1.0, f32::NAN, f32::INFINITY, f32::from_bits(1)] {
            for (width, height) in [(invalid, 1.0), (1.0, invalid)] {
                assert!(matches!(
                    IndexedMesh::rectangle(width, height, colors, diagonal),
                    Err(ViewError::InvalidRectangleSize)
                ));
            }
        }
        colors[2][0] = 1.5;
        assert!(matches!(
            IndexedMesh::rectangle(1.0, 0.5, colors, diagonal),
            Err(ViewError::InvalidMeshVertex {
                index: 2,
                attribute: "color"
            })
        ));
    }

    #[test]
    fn circle_tessellation_closes_and_preserves_a_hole_when_requested() {
        let color = [0.3; 3];
        let fan = IndexedMesh::circle(1.0, 0.0, 5, color).unwrap();
        assert_eq!(fan.vertices().len(), 6);
        assert_eq!(fan.vertices()[0].position, [0.0; 2]);
        assert_eq!(&fan.indices()[12..], &[0, 5, 1]);

        let ring = IndexedMesh::circle(1.0, 0.5, 12, color).unwrap();
        assert_eq!(ring.vertices().len(), 24);
        assert_eq!(ring.indices().len(), 72);
        assert_eq!(ring.vertices()[1].position, [0.5, 0.0]);
        assert_eq!(&ring.indices()[66..], &[22, 0, 23, 0, 1, 23]);
        for &triangle in ring.indices().as_chunks::<3>().0 {
            let [a, b, c] = triangle.map(|index| ring.vertices()[index as usize].position);
            assert!((b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0]));
        }
        for (radius, inner, sides) in [
            (0.0, 0.0, 4),
            (1.0, 1.0, 4),
            (1.0, -0.5, 4),
            (1.0, 0.0, 2),
            (f32::NAN, 0.0, 4),
        ] {
            assert!(matches!(
                IndexedMesh::circle(radius, inner, sides, color),
                Err(ViewError::InvalidCircle)
            ));
        }
        assert!(matches!(
            IndexedMesh::circle(1.0, 0.5, u32::MAX, color),
            Err(ViewError::IndexedMeshTooLarge)
        ));
    }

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
