//! Pan and zoom a 2D scene inside a fixed logical frame.

use degu_gfx::{
    Camera2d, CameraFrame2d, IndexedMesh, InputEvent, InputState, PixelRect, PlacementId,
    QuadDiagonal, Transform2d, TriangleVertex, View, ViewError,
};
use serde_json::Value;

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

const DATA: &str = include_str!("../../../../shared/orthographic-view.json");

struct Controls {
    logical_size: [f64; 2],
    camera: Camera2d,
    zoom: f64,
    zoom_range: [f64; 2],
    zoom_per_step: f64,
    grip: Option<[f64; 2]>,
}

impl Controls {
    fn new(data: &Value) -> Result<Self, ViewError> {
        let logical_size = xy(&data["logicalSize"]);
        Ok(Self {
            logical_size,
            camera: Camera2d::new(logical_size, [0.0; 2], 1.0)?,
            zoom: 1.0,
            zoom_range: [number(&data["zoom"]["min"]), number(&data["zoom"]["max"])],
            zoom_per_step: number(&data["zoom"]["perStep"]),
            grip: None,
        })
    }

    fn reset(&mut self) -> Result<(), ViewError> {
        self.camera = Camera2d::new(self.logical_size, [0.0; 2], 1.0)?;
        self.zoom = 1.0;
        self.grip = None;
        Ok(())
    }

    fn apply(&mut self, event: InputEvent, size: [u32; 2]) -> Result<(), ViewError> {
        match event {
            InputEvent::Focus(false) | InputEvent::Cancel | InputEvent::PointerLeft => {
                self.grip = None;
            }
            InputEvent::Key {
                code, down: true, ..
            } if code == "KeyR" => self.reset()?,
            InputEvent::Primary {
                down: true,
                position,
            } => {
                self.grip = self
                    .point_in_frame(position, size)?
                    .map(|frame| frame.pixel_to_world(position))
                    .transpose()?;
            }
            InputEvent::PointerMoved(position) => self.pan(position, size)?,
            InputEvent::Primary {
                down: false,
                position,
            } => {
                self.pan(position, size)?;
                self.grip = None;
            }
            _ => {}
        }
        Ok(())
    }

    fn point_in_frame(
        &self,
        position: [f64; 2],
        size: [u32; 2],
    ) -> Result<Option<CameraFrame2d>, ViewError> {
        Ok(self
            .camera
            .frame(size)?
            .filter(|frame| frame.clip_rect().contains(position)))
    }

    fn pan(&mut self, position: [f64; 2], size: [u32; 2]) -> Result<(), ViewError> {
        if let Some([grab_x, grab_y]) = self.grip
            && let Some(frame) = self.point_in_frame(position, size)?
        {
            let [x, y] = frame.pixel_to_world(position)?;
            let [cx, cy] = self.camera.center();
            self.camera = Camera2d::new(
                self.logical_size,
                [cx + (grab_x - x), cy + (grab_y - y)],
                self.zoom,
            )?;
        }
        Ok(())
    }

    fn wheel(&mut self, position: [f64; 2], steps: f64, size: [u32; 2]) -> Result<bool, ViewError> {
        let Some(frame) = self.point_in_frame(position, size)? else {
            return Ok(false);
        };
        let zoom = (self.zoom * self.zoom_per_step.powf(steps))
            .clamp(self.zoom_range[0], self.zoom_range[1]);
        if zoom != self.zoom {
            self.camera = frame.zoom_at(position, zoom)?;
            self.zoom = zoom;
            if self.grip.is_some() {
                self.grip = Some(frame.pixel_to_world(position)?);
            }
        }
        Ok(true)
    }
}

struct Grid {
    extent: f32,
    spacing: f32,
    world_width: f32,
    min_pixel_width: f32,
    color: [f32; 3],
    drawn_width: Option<f32>,
}

impl Grid {
    fn new(data: &Value) -> Self {
        Self {
            extent: number(&data["extent"]) as f32,
            spacing: number(&data["spacing"]) as f32,
            world_width: number(&data["lineWidth"]) as f32,
            min_pixel_width: number(&data["minPixelWidth"]) as f32,
            color: color(&data["color"]),
            drawn_width: None,
        }
    }

    fn update(&mut self, view: &mut View, pixels_per_unit: f32) -> Result<(), ViewError> {
        // Keep each strip centered on its world gridline while it grows wide enough to be sampled.
        let width = self.world_width.max(self.min_pixel_width / pixels_per_unit);
        if self.drawn_width != Some(width) {
            let half_line = width * 0.5;
            let extent = self.extent;
            let steps = (extent / self.spacing) as i32;
            let strips = (-steps..=steps).flat_map(|line| {
                let at = line as f32 * self.spacing;
                [
                    [-extent, at - half_line, extent, at + half_line],
                    [at - half_line, -extent, at + half_line, extent],
                ]
            });
            view.set_indexed_mesh(rectangles(strips, self.color)?);
            self.drawn_width = Some(width);
        }
        Ok(())
    }
}

struct OrthographicDemo {
    input: InputState,
    controls: Controls,
    grid: Grid,
    shapes: [(PlacementId, Transform2d); 3],
    border_color: [f32; 3],
    last_size: Option<[u32; 2]>,
}

impl OrthographicDemo {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data: Value = serde_json::from_str(DATA).expect("valid orthographic view JSON");
        view.set_clear_color(
            serde_json::from_value(data["background"].clone()).expect("clear color"),
        )?;
        let mut place_disk = |disk: &Value| {
            let mesh = IndexedMesh::circle(
                number(&data["diskRadius"]) as f32,
                0.0,
                data["diskSides"].as_u64().expect("disk side count") as u32,
                color(&disk["color"]),
            )?;
            place(view, mesh, disk)
        };
        let first = place_disk(&data["disks"][0])?;
        let second = place_disk(&data["disks"][1])?;
        let square = &data["square"];
        let side = number(&square["size"]) as f32;
        let mesh = IndexedMesh::rectangle(
            side,
            side,
            [color(&square["color"]); 4],
            QuadDiagonal::TopLeftToBottomRight,
        )?;
        let square = place(view, mesh, square)?;

        Ok(Self {
            input: InputState::default(),
            controls: Controls::new(&data)?,
            grid: Grid::new(&data["grid"]),
            shapes: [first, second, square],
            border_color: color(&data["borderColor"]),
            last_size: None,
        })
    }

    fn drain_input(&mut self, size: [u32; 2]) -> Result<(), ViewError> {
        for event in self.input.take_changes() {
            self.controls.apply(event, size)?;
        }
        Ok(())
    }

    fn wheel(&mut self, position: [f64; 2], steps: f64, size: [u32; 2]) -> Result<bool, ViewError> {
        if !self.input.focused() || !steps.is_finite() || steps == 0.0 {
            return Ok(false);
        }
        // Apply earlier pointer changes before changing the projection.
        self.drain_input(size)?;
        self.controls.wheel(position, steps, size)
    }

    fn update(&mut self, view: &mut View, size: [u32; 2]) -> Result<(), ViewError> {
        self.drain_input(size)?;
        let frame = self.controls.camera.frame(size)?;
        if self.last_size != Some(size) {
            if let Some(frame) = frame {
                let rect = frame.clip_rect();
                view.set_scene_clip(Some(rect))?;
                view.set_guide_mesh(Some(border(rect, size, self.border_color)?));
            } else {
                view.set_scene_clip(Some(PixelRect {
                    origin: size,
                    size: [1; 2],
                }))?;
                view.set_guide_mesh(None);
            }
            self.last_size = Some(size);
        }
        if let Some(frame) = frame {
            let projection = frame.world_to_clip();
            let [[sx, _], [_, sy], _] = projection.to_columns();
            let [w, h] = size.map(|axis| axis as f32);
            self.grid.update(view, (sx * w).min(sy * h) * 0.5)?;
            view.set_transform_2d(projection)?;
            for (placement, world) in self.shapes {
                view.set_placement_transform_2d(placement, world.then(projection))?;
            }
        }
        Ok(())
    }
}

fn place(
    view: &mut View,
    mesh: IndexedMesh,
    shape: &Value,
) -> Result<(PlacementId, Transform2d), ViewError> {
    let mesh = view.register_mesh(mesh)?;
    let world = Transform2d::from_translation(xy(&shape["center"]).map(|value| value as f32));
    Ok((view.add_placement(mesh, world)?, world))
}

fn rectangles(
    strips: impl IntoIterator<Item = [f32; 4]>,
    color: [f32; 3],
) -> Result<IndexedMesh, ViewError> {
    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    for [left, bottom, right, top] in strips {
        let base = vertices.len() as u32;
        vertices.extend(
            [[left, top], [left, bottom], [right, bottom], [right, top]]
                .map(|position| TriangleVertex { position, color }),
        );
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3]);
    }
    IndexedMesh::from_parts(vertices, indices)
}

fn border(rect: PixelRect, size: [u32; 2], color: [f32; 3]) -> Result<IndexedMesh, ViewError> {
    let [w, h] = size.map(|n| n as f32);
    let [x, y] = rect.origin.map(|n| n as f32);
    let [rw, rh] = rect.size.map(|n| n as f32);
    let (left, right) = (2.0 * x / w - 1.0, 2.0 * (x + rw) / w - 1.0);
    let (bottom, top) = (1.0 - 2.0 * (y + rh) / h, 1.0 - 2.0 * y / h);
    let (dx, dy) = (2.0 / w, 2.0 / h);
    rectangles(
        [
            [left, bottom, left + dx, top],
            [right - dx, bottom, right, top],
            [left, bottom, right, bottom + dy],
            [left, top - dy, right, top],
        ],
        color,
    )
}

fn number(value: &Value) -> f64 {
    value.as_f64().expect("numeric lesson data")
}

fn xy(value: &Value) -> [f64; 2] {
    [number(&value[0]), number(&value[1])]
}

fn color(value: &Value) -> [f32; 3] {
    std::array::from_fn(|index| number(&value[index]) as f32)
}

#[cfg(test)]
mod tests {
    use super::*;

    const WIDE: [u32; 2] = [960, 600];
    const TALL: [u32; 2] = [600, 1000];

    fn controls() -> Controls {
        Controls::new(&serde_json::from_str(DATA).unwrap()).unwrap()
    }

    fn press(position: [f64; 2]) -> InputEvent {
        InputEvent::Primary {
            down: true,
            position,
        }
    }

    fn assert_point(actual: [f64; 2], expected: [f64; 2]) {
        for (actual, expected) in actual.into_iter().zip(expected) {
            assert!((actual - expected).abs() < 1e-9, "{actual} != {expected}");
        }
    }

    #[test]
    fn pan_wheel_and_pan_keep_the_gripped_world_point_under_the_cursor() {
        let mut controls = controls();
        controls.apply(press([500.0, 300.0]), WIDE).unwrap();
        let grabbed = controls.grip.unwrap();
        assert_point(grabbed, [30.0, 0.0]);
        let anchor = [540.0, 270.0];
        controls
            .apply(InputEvent::PointerMoved(anchor), WIDE)
            .unwrap();
        assert!(controls.wheel(anchor, 1.0, WIDE).unwrap());
        assert_eq!(controls.zoom, 1.15);
        let frame = controls.camera.frame(WIDE).unwrap().unwrap();
        assert_point(frame.world_to_pixel(grabbed).unwrap(), anchor);
        let end = [560.0, 260.0];
        controls.apply(InputEvent::PointerMoved(end), WIDE).unwrap();
        let frame = controls.camera.frame(WIDE).unwrap().unwrap();
        assert_point(frame.world_to_pixel(grabbed).unwrap(), end);
        controls
            .apply(
                InputEvent::Primary {
                    down: false,
                    position: [-1.0, 260.0],
                },
                WIDE,
            )
            .unwrap();
        assert!(controls.grip.is_none());
        assert_point(
            controls
                .camera
                .frame(WIDE)
                .unwrap()
                .unwrap()
                .world_to_pixel(grabbed)
                .unwrap(),
            end,
        );
    }

    #[test]
    fn margins_cancel_and_reset_preserve_the_expected_pose() {
        let mut controls = controls();
        controls.apply(press([100.0, 300.0]), WIDE).unwrap();
        assert!(controls.grip.is_none());
        assert!(!controls.wheel([100.0, 300.0], 1.0, WIDE).unwrap());
        assert!(controls.wheel([600.0, 150.0], 100.0, WIDE).unwrap());
        assert_eq!(controls.zoom, 4.0);
        controls.apply(press([500.0, 300.0]), WIDE).unwrap();
        controls.apply(InputEvent::Focus(false), WIDE).unwrap();
        let before = controls.camera;
        controls
            .apply(InputEvent::PointerMoved([530.0, 350.0]), TALL)
            .unwrap();
        assert_eq!(controls.camera, before);
        assert_eq!(
            controls
                .camera
                .frame(TALL)
                .unwrap()
                .unwrap()
                .clip_rect()
                .origin,
            [0, 50]
        );
        controls
            .apply(
                InputEvent::Key {
                    code: "KeyR".into(),
                    down: true,
                    repeat: false,
                },
                TALL,
            )
            .unwrap();
        assert_eq!(controls.zoom, 1.0);
        assert_point(controls.camera.center(), [0.0, 0.0]);
    }
}
