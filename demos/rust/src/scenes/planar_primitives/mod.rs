//! Inspect the fan of a disk and the two triangles per sector of a ring.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;

use degu_gfx::{
    IndexedMesh, QuadDiagonal, Transform2d, Triangle, TriangleDisplay, View, ViewError,
};

pub(crate) const DATA: &str = include_str!("../../../../shared/planar-primitives.json");

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Shape {
    Triangle,
    Rectangle,
    Circle,
    Ring,
}

impl Shape {
    pub(crate) fn is_round(self) -> bool {
        matches!(self, Self::Circle | Self::Ring)
    }
}

#[derive(Clone, Copy)]
pub(crate) struct Settings {
    pub(crate) shape: Shape,
    pub(crate) segments: u32,
    pub(crate) size: u32,
    pub(crate) vertex_colors: bool,
    pub(crate) display: TriangleDisplay,
}

enum Geometry {
    Triangle(Triangle),
    Indexed(IndexedMesh),
}

pub(crate) struct PlanarDemo {
    data: serde_json::Value,
    pub(crate) settings: Settings,
    winding: String,
}

impl PlanarDemo {
    pub(crate) fn new(view: &mut View) -> Result<Self, ViewError> {
        let mut demo = Self::initial();
        view.set_clear_color(
            serde_json::from_value(demo.data["background"].clone()).expect("background"),
        )?;
        demo.replace_geometry(view, demo.settings)?;
        Ok(demo)
    }

    fn initial() -> Self {
        let data: serde_json::Value = serde_json::from_str(DATA).expect("planar primitive data");
        Self {
            settings: Settings {
                shape: Shape::Circle,
                segments: number(&data["segments"][1]),
                size: number(&data["size"][1]),
                vertex_colors: false,
                display: TriangleDisplay::Fill,
            },
            data,
            winding: String::new(),
        }
    }

    pub(crate) fn segment_bounds(&self) -> [u32; 2] {
        [
            number(&self.data["segments"][0]),
            number(&self.data["segments"][2]),
        ]
    }

    pub(crate) fn size_bounds(&self) -> [u32; 2] {
        [number(&self.data["size"][0]), number(&self.data["size"][2])]
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn size_step(&self) -> u32 {
        number(&self.data["size"][3])
    }

    fn geometry(&self, settings: Settings) -> Result<Geometry, ViewError> {
        let solid = color(&self.data["solid"]);
        let corners: [[f32; 3]; 4] = if settings.vertex_colors {
            serde_json::from_value(self.data["corners"].clone()).expect("four corner colors")
        } else {
            [solid; 4]
        };
        if settings.shape == Shape::Triangle {
            return Triangle::primitive([corners[0], corners[1], corners[2]])
                .map(Geometry::Triangle);
        }
        if settings.shape == Shape::Rectangle {
            let [width, height] = serde_json::from_value(self.data["rectangle"].clone())
                .expect("rectangle dimensions");
            return IndexedMesh::rectangle(
                width,
                height,
                corners,
                QuadDiagonal::TopLeftToBottomRight,
            )
            .map(Geometry::Indexed);
        }
        let ring = settings.shape == Shape::Ring;
        let radius = self.data["radius"].as_f64().expect("radius") as f32;
        let inner_radius = if ring {
            self.data["innerRadius"].as_f64().expect("inner radius") as f32
        } else {
            0.0
        };
        let mesh = IndexedMesh::circle(radius, inner_radius, settings.segments, solid)?;
        if !settings.vertex_colors {
            return Ok(Geometry::Indexed(mesh));
        }
        let center = color(&self.data["center"]);
        let inner = color(&self.data["innerEdge"]);
        let vertices = mesh
            .vertices()
            .iter()
            .copied()
            .enumerate()
            .map(|(index, mut vertex)| {
                // The disk starts with its center. The ring alternates outer and inner vertices.
                vertex.color = if ring {
                    if index % 2 == 0 {
                        corners[(index / 2) * 3 / settings.segments as usize]
                    } else {
                        inner
                    }
                } else if index == 0 {
                    center
                } else {
                    corners[(index - 1) * 3 / settings.segments as usize]
                };
                vertex
            })
            .collect::<Vec<_>>();
        IndexedMesh::from_parts(vertices, mesh.indices()).map(Geometry::Indexed)
    }

    fn replace_geometry(&mut self, view: &mut View, settings: Settings) -> Result<(), ViewError> {
        self.winding = match self.geometry(settings)? {
            Geometry::Triangle(triangle) => {
                view.set_triangle(triangle);
                String::new()
            }
            Geometry::Indexed(mesh) => {
                let readout = winding(&mesh, settings.shape);
                view.set_indexed_mesh(mesh);
                readout
            }
        };
        Ok(())
    }

    pub(crate) fn update(&mut self, view: &mut View, settings: Settings) -> Result<(), ViewError> {
        let previous = self.settings;
        if settings.shape != previous.shape
            || settings.vertex_colors != previous.vertex_colors
            || (settings.shape.is_round() && settings.segments != previous.segments)
        {
            self.replace_geometry(view, settings)?;
        }
        view.set_triangle_display(settings.display);
        self.settings = settings;
        Ok(())
    }

    pub(crate) fn readout(&self) -> &str {
        match self.settings.display {
            TriangleDisplay::Fill => "",
            TriangleDisplay::Lines | TriangleDisplay::Overlay => &self.winding,
        }
    }

    pub(crate) fn fit(&self, view: &mut View, width: u32, height: u32) -> Result<(), ViewError> {
        if let Some(transform) = fitted_size(self.settings.size, width, height) {
            view.set_transform_2d(transform)?;
        }
        Ok(())
    }

    #[cfg(not(target_arch = "wasm32"))]
    pub(crate) fn title(&self) -> String {
        let Settings {
            shape,
            segments,
            size,
            vertex_colors,
            display,
        } = self.settings;
        let color_mode = if vertex_colors {
            "Vertex colors"
        } else {
            "Solid"
        };
        let sides = if shape.is_round() {
            format!(" / {segments} segments")
        } else {
            String::new()
        };
        format!(
            "DEGU 008 - Planar primitives | {shape:?}{sides} / {size}% / {color_mode} / {display:?}"
        )
    }
}

fn fitted_size(size: u32, width: u32, height: u32) -> Option<Transform2d> {
    let side = width.min(height);
    if side == 0 {
        return None;
    }
    let scale = size as f32 / 100.0;
    Some(Transform2d::from_columns([
        [scale * (side as f32 / width as f32), 0.0],
        [0.0, scale * (side as f32 / height as f32)],
        [0.0, 0.0],
    ]))
}

fn winding(mesh: &IndexedMesh, shape: Shape) -> String {
    let (triangles, _) = mesh.indices().as_chunks::<3>();
    let counterclockwise = triangles
        .iter()
        .filter(|indices| {
            let [a, b, c] = indices.map(|index| mesh.vertices()[index as usize].position);
            (b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0])
        })
        .count();
    let mut readout = format!(
        "{counterclockwise}/{} triangles counterclockwise",
        triangles.len()
    );
    if shape.is_round() {
        let closing = if shape == Shape::Ring { 2 } else { 1 };
        let triplets = triangles[triangles.len() - closing..]
            .iter()
            .map(|[a, b, c]| format!("{a} → {b} → {c}"))
            .collect::<Vec<_>>()
            .join(", ");
        readout.push_str(&format!(" · Closing sector: {triplets}"));
    }
    readout
}

fn number(value: &serde_json::Value) -> u32 {
    u32::try_from(value.as_u64().expect("integer setting")).expect("small setting")
}

fn color(value: &serde_json::Value) -> [f32; 3] {
    serde_json::from_value(value.clone()).expect("RGB color")
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use crate::native::{NativeEntry, NativeLesson, Redraw};
    use winit::keyboard::{Key, NamedKey};

    pub(crate) const ENTRY: NativeEntry = NativeEntry {
        key: "planar-primitives",
        title: "DEGU 008 - Planar primitives",
        size: [640, 640],
        mount: |view| {
            let demo = PlanarDemo::new(view)?;
            println!(
                "1–4: Triangle, Rectangle, Circle, Ring | Left/Right: size | Down/Up: segments | C: color | M: display"
            );
            Ok(Box::new(demo))
        },
    };

    impl NativeLesson for PlanarDemo {
        fn initial_title(&self) -> Option<String> {
            Some(self.title())
        }

        fn key_pressed(
            &mut self,
            key: Key<&str>,
            view: &mut View,
        ) -> Result<Option<Redraw>, ViewError> {
            let before = self.settings;
            let mut settings = before;
            match key {
                Key::Character("1") => settings.shape = Shape::Triangle,
                Key::Character("2") => settings.shape = Shape::Rectangle,
                Key::Character("3") => settings.shape = Shape::Circle,
                Key::Character("4") => settings.shape = Shape::Ring,
                Key::Named(NamedKey::ArrowLeft) => {
                    settings.size = (settings.size - self.size_step()).max(self.size_bounds()[0]);
                }
                Key::Named(NamedKey::ArrowRight) => {
                    settings.size = (settings.size + self.size_step()).min(self.size_bounds()[1]);
                }
                Key::Named(NamedKey::ArrowDown) if settings.shape.is_round() => {
                    settings.segments = (settings.segments - 1).max(self.segment_bounds()[0]);
                }
                Key::Named(NamedKey::ArrowUp) if settings.shape.is_round() => {
                    settings.segments = (settings.segments + 1).min(self.segment_bounds()[1]);
                }
                Key::Character("c" | "C") => settings.vertex_colors = !settings.vertex_colors,
                Key::Character("m" | "M") => {
                    settings.display = match settings.display {
                        TriangleDisplay::Fill => TriangleDisplay::Lines,
                        TriangleDisplay::Lines => TriangleDisplay::Overlay,
                        TriangleDisplay::Overlay => TriangleDisplay::Fill,
                    };
                }
                _ => return Ok(None),
            }
            self.update(view, settings)?;
            if !self.readout().is_empty()
                && (before.display == TriangleDisplay::Fill
                    || before.shape != settings.shape
                    || before.segments != settings.segments)
            {
                println!("{}", self.readout());
            }
            Ok(Some(Redraw::Title(self.title())))
        }

        fn prepare_frame(
            &mut self,
            view: &mut View,
            [width, height]: [u32; 2],
            _: f32,
        ) -> Result<(), ViewError> {
            self.fit(view, width, height)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn planar_radial_meshes_close_and_wind_counterclockwise_at_segment_limits() {
        let demo = PlanarDemo::initial();
        let [min, max] = demo.segment_bounds();
        for segments in [min, demo.settings.segments, max] {
            for shape in [Shape::Circle, Shape::Ring] {
                let settings = Settings {
                    shape,
                    segments,
                    ..demo.settings
                };
                let Geometry::Indexed(mesh) = demo.geometry(settings).unwrap() else {
                    panic!("expected an indexed mesh");
                };
                let Geometry::Indexed(colored) = demo
                    .geometry(Settings {
                        vertex_colors: true,
                        ..settings
                    })
                    .unwrap()
                else {
                    panic!("expected an indexed mesh");
                };
                assert_eq!(mesh.indices(), colored.indices());
                assert!(
                    mesh.vertices()
                        .iter()
                        .zip(colored.vertices())
                        .all(|(a, b)| a.position == b.position)
                );
                assert!(
                    mesh.vertices()
                        .iter()
                        .zip(colored.vertices())
                        .any(|(a, b)| a.color != b.color)
                );
                let count = if shape == Shape::Ring {
                    2 * segments
                } else {
                    segments
                };
                assert!(winding(&mesh, shape).starts_with(&format!("{count}/{count} ")));
                if shape == Shape::Circle {
                    assert_eq!(mesh.vertices().len(), (segments + 1) as usize);
                    assert_eq!(mesh.indices().last_chunk::<3>().unwrap(), &[0, segments, 1]);
                } else {
                    let last_outer = 2 * (segments - 1);
                    assert_eq!(mesh.vertices().len(), (2 * segments) as usize);
                    assert_eq!(
                        mesh.indices().last_chunk::<6>().unwrap(),
                        &[last_outer, 0, last_outer + 1, 0, 1, last_outer + 1]
                    );
                    assert!(
                        mesh.vertices()
                            .iter()
                            .all(|vertex| vertex.position != [0.0, 0.0])
                    );
                }
            }
        }
    }

    #[test]
    fn planar_size_fits_the_shorter_drawable_axis() {
        let expected = Transform2d::from_columns([[0.25, 0.0], [0.0, 0.5], [0.0, 0.0]]);
        assert_eq!(fitted_size(50, 640, 320), Some(expected));
        assert_eq!(fitted_size(50, 0, 320), None);
        assert_eq!(fitted_size(50, 640, 0), None);
    }
}
