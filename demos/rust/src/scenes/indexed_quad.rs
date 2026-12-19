//! Each consecutive triple of indices references one triangle. Both diagonals
//! cover the same square. They interpolate different corner colors at its center.
//! Triangle edges draws each triple as three line segments to expose the shared diagonal.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;

use degu_gfx::{IndexedMesh, QuadDiagonal, TriangleDisplay, TriangleVertex, View, ViewError};

pub(super) struct QuadData {
    positions: [[f32; 2]; 4],
    colors: [[f32; 3]; 4],
    indices: [[u32; 6]; 2],
}

impl QuadData {
    pub(super) fn load() -> Self {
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

    pub(super) fn mesh(&self, explicit: bool, alternate: bool) -> Result<IndexedMesh, ViewError> {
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
    pub(crate) display: Option<TriangleDisplay>,
}

impl QuadDemo {
    pub(crate) fn new(view: &mut View, show_edges: bool) -> Result<Self, ViewError> {
        let demo = Self {
            data: QuadData::load(),
            explicit: false,
            alternate: false,
            display: show_edges.then_some(TriangleDisplay::Fill),
        };
        view.set_clear_color([0.02, 0.02, 0.02, 1.0])?;
        view.set_indexed_mesh(demo.data.mesh(false, false)?);
        Ok(demo)
    }

    pub(crate) fn set_display(&mut self, view: &mut View, display: TriangleDisplay) {
        view.set_triangle_display(display);
        self.display = Some(display);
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
        let lesson = match self.display {
            Some(display) => format!("DEGU 004 - Triangle Edges | {display:?} | M: display"),
            None => "DEGU 003 - Indexed Quad".into(),
        };
        format!(
            "{lesson} | {source} | {diagonal} | Space: geometry | D: diagonal | I: invalid index"
        )
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::{ENTRY as NATIVE, TRIANGLE_EDGES as TRIANGLE_EDGES_NATIVE};

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use crate::native::{NativeEntry, NativeLesson, Redraw};
    use winit::keyboard::{Key, NamedKey};

    pub(crate) const ENTRY: NativeEntry = NativeEntry {
        key: "indexed-quad",
        title: "DEGU 003 - Indexed Quad",
        size: [640, 640],
        mount: |view| Ok(Box::new(QuadDemo::new(view, false)?)),
    };

    pub(crate) const TRIANGLE_EDGES: NativeEntry = NativeEntry {
        key: "triangle-edges",
        title: "DEGU 004 - Triangle Edges",
        size: [640, 640],
        mount: |view| Ok(Box::new(QuadDemo::new(view, true)?)),
    };

    impl NativeLesson for QuadDemo {
        fn initial_title(&self) -> Option<String> {
            Some(self.title())
        }

        fn key_pressed(
            &mut self,
            key: Key<&str>,
            view: &mut View,
        ) -> Result<Option<Redraw>, ViewError> {
            match key {
                Key::Named(NamedKey::Space) => {
                    self.set_geometry(view, !self.explicit, self.alternate)?
                }
                Key::Character("d" | "D") => {
                    self.set_geometry(view, self.explicit, !self.alternate)?
                }
                Key::Character("m" | "M") => {
                    let display = match self.display {
                        Some(TriangleDisplay::Fill) => TriangleDisplay::Lines,
                        Some(TriangleDisplay::Lines) => TriangleDisplay::Overlay,
                        Some(TriangleDisplay::Overlay) => TriangleDisplay::Fill,
                        None => return Ok(None),
                    };
                    self.set_display(view, display);
                }
                Key::Character("i" | "I") => {
                    let message = self.try_invalid_index(view)?;
                    println!("{message}");
                    return Ok(Some(Redraw::Title(format!("{message} | {}", self.title()))));
                }
                _ => return Ok(crate::scenes::extent_shortcut(&key)),
            }
            Ok(Some(Redraw::Title(self.title())))
        }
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
