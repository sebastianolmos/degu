//! Drag a square, interrupt the gesture, and recover with a fresh press.

use degu_gfx::{
    IndexedMesh, InputEvent, InputState, PlacementId, QuadDiagonal, Transform2d, TriangleVertex,
    View, ViewError,
};

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

const DATA: &str = include_str!("../../../../shared/input-recovery.json");

struct Artwork {
    background: [f64; 4],
    grid_color: [f32; 3],
    square_color: [f32; 3],
    half_grid: f64,
    lines: usize,
    line_width: f64,
    half_square: f64,
}

impl Artwork {
    fn load() -> Self {
        let data: serde_json::Value =
            serde_json::from_str(DATA).expect("valid input recovery JSON");
        Self {
            background: serde_json::from_value(data["background"].clone()).expect("clear color"),
            grid_color: serde_json::from_value(data["gridColor"].clone()).expect("grid color"),
            square_color: serde_json::from_value(data["squareColor"].clone())
                .expect("square color"),
            half_grid: data["gridHalfExtent"].as_f64().expect("grid extent"),
            lines: data["gridLines"].as_u64().expect("grid line count") as usize,
            line_width: data["lineWidth"].as_f64().expect("grid line width"),
            half_square: data["squareHalfExtent"].as_f64().expect("square extent"),
        }
    }

    fn grid(&self) -> Result<IndexedMesh, ViewError> {
        let mut vertices = Vec::new();
        let mut indices = Vec::new();
        let extent = self.half_grid;
        let half_line = self.line_width / 2.0;
        for line in 0..self.lines {
            let at = -extent + 2.0 * extent * line as f64 / (self.lines - 1) as f64;
            for ([left, bottom], [right, top]) in [
                ([-extent, at - half_line], [extent, at + half_line]),
                ([at - half_line, -extent], [at + half_line, extent]),
            ] {
                let base = vertices.len() as u32;
                vertices.extend(
                    [[left, top], [left, bottom], [right, bottom], [right, top]].map(|[x, y]| {
                        TriangleVertex {
                            position: [x as f32, y as f32],
                            color: self.grid_color,
                        }
                    }),
                );
                indices.extend([base, base + 1, base + 2, base, base + 2, base + 3]);
            }
        }
        IndexedMesh::from_parts(vertices, indices)
    }
}

struct Grip {
    offset: [f64; 2],
    pointer_y: f64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Status {
    Waiting,
    Dragging,
    Cancelled,
}

struct Drag {
    center: [f64; 2],
    half_square: f64,
    limit: f64,
    grip: Option<Grip>,
    shift: [bool; 2],
    status: Status,
}

impl Drag {
    fn new(art: &Artwork) -> Self {
        Self {
            center: [0.0; 2],
            half_square: art.half_square,
            limit: art.half_grid - art.half_square,
            grip: None,
            shift: [false; 2],
            status: Status::Waiting,
        }
    }

    fn apply(&mut self, event: InputEvent, size: [u32; 2]) {
        match event {
            InputEvent::Focus(false) | InputEvent::Cancel => {
                self.shift = [false; 2];
                if self.grip.take().is_some() {
                    self.status = Status::Cancelled;
                }
            }
            InputEvent::Key { code, down, .. } => match code.as_str() {
                "ShiftLeft" => self.set_shift(0, down),
                "ShiftRight" => self.set_shift(1, down),
                _ => {}
            },
            InputEvent::Primary { down, position } => {
                if let Some(point) = world_position(position, size) {
                    if down {
                        self.grab(point);
                    } else if self.grip.is_some() {
                        self.move_grip(point);
                        self.grip = None;
                        self.status = Status::Waiting;
                    }
                }
            }
            InputEvent::PointerMoved(position) => {
                if let Some(point) = world_position(position, size) {
                    self.move_grip(point);
                }
            }
            _ => {}
        }
    }

    fn grab(&mut self, [x, y]: [f64; 2]) {
        let offset = [x - self.center[0], y - self.center[1]];
        if offset.iter().all(|value| value.abs() <= self.half_square) {
            self.grip = Some(Grip {
                offset,
                pointer_y: y,
            });
            self.status = Status::Dragging;
        }
    }

    fn move_grip(&mut self, [x, y]: [f64; 2]) {
        if let Some(grip) = self.grip.as_mut() {
            self.center[0] = (x - grip.offset[0]).clamp(-self.limit, self.limit);
            if !self.shift.contains(&true) {
                self.center[1] = (y - grip.offset[1]).clamp(-self.limit, self.limit);
            }
            grip.pointer_y = y;
        }
    }

    fn set_shift(&mut self, side: usize, down: bool) {
        let constrained = self.shift.contains(&true);
        self.shift[side] = down;
        if constrained
            && !self.shift.contains(&true)
            && let Some(grip) = self.grip.as_mut()
        {
            // Resume from the current height, even if the pointer moved vertically with Shift.
            grip.offset[1] = grip.pointer_y - self.center[1];
        }
    }

    fn feedback(&self) -> &'static str {
        match (self.status, self.shift.contains(&true)) {
            (Status::Waiting, false) => "Waiting · Shift off",
            (Status::Waiting, true) => "Waiting · Shift on",
            (Status::Dragging, false) => "Dragging · Shift off",
            (Status::Dragging, true) => "Dragging · Shift on",
            (Status::Cancelled, false) => "Drag cancelled · Shift off",
            (Status::Cancelled, true) => "Drag cancelled · Shift on",
        }
    }
}

fn world_position([x, y]: [f64; 2], [width, height]: [u32; 2]) -> Option<[f64; 2]> {
    let side = f64::from(width.min(height));
    (side > 0.0).then(|| {
        [
            (2.0 * x - f64::from(width)) / side,
            (f64::from(height) - 2.0 * y) / side,
        ]
    })
}

struct RecoveryDemo {
    input: InputState,
    drag: Drag,
    square: PlacementId,
}

impl RecoveryDemo {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let art = Artwork::load();
        let size = (art.half_square * 2.0) as f32;
        view.set_clear_color(art.background)?;
        view.set_indexed_mesh(art.grid()?);
        let mesh = view.register_mesh(IndexedMesh::rectangle(
            size,
            size,
            [art.square_color; 4],
            QuadDiagonal::TopLeftToBottomRight,
        )?)?;
        let square = view.add_placement(mesh, Transform2d::default())?;
        Ok(Self {
            input: InputState::default(),
            drag: Drag::new(&art),
            square,
        })
    }

    fn update(&mut self, view: &mut View, size: [u32; 2]) -> Result<(), ViewError> {
        for event in self.input.take_changes() {
            self.drag.apply(event, size);
        }
        let [width, height] = size;
        let side = width.min(height) as f32;
        if side > 0.0 {
            let fit = Transform2d::from_columns([
                [side / width as f32, 0.0],
                [0.0, side / height as f32],
                [0.0, 0.0],
            ]);
            // Use the same fit for the grid, the figure and (in reverse) the hit test.
            view.set_transform_2d(fit)?;
            let pose = Transform2d::from_translation(self.drag.center.map(|value| value as f32));
            view.set_placement_transform_2d(self.square, pose.then(fit))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shift(code: &str, down: bool) -> InputEvent {
        InputEvent::Key {
            code: code.into(),
            down,
            repeat: false,
        }
    }

    const SIZE: [u32; 2] = [160, 128];

    #[test]
    fn input_recovery_grip_uses_both_shifts_and_rebases_without_a_jump() {
        let mut drag = Drag::new(&Artwork::load());
        drag.apply(
            InputEvent::Primary {
                down: true,
                position: [88.0, 60.0],
            },
            SIZE,
        );
        drag.apply(InputEvent::PointerMoved([96.0, 52.0]), SIZE);
        assert_eq!(drag.center, [0.125, 0.125]);
        drag.apply(shift("ShiftLeft", true), SIZE);
        drag.apply(shift("ShiftRight", true), SIZE);
        drag.apply(shift("ShiftLeft", false), SIZE);
        drag.apply(InputEvent::PointerMoved([104.0, 36.0]), SIZE);
        assert_eq!(drag.center, [0.25, 0.125]);
        drag.apply(shift("ShiftRight", false), SIZE);
        drag.apply(InputEvent::PointerMoved([104.0, 36.0]), SIZE);
        assert_eq!(drag.center, [0.25, 0.125]);
        drag.apply(
            InputEvent::Primary {
                down: false,
                position: [104.0, 28.0],
            },
            SIZE,
        );
        assert_eq!(drag.center, [0.25, 0.25]);
        assert_eq!(drag.feedback(), "Waiting · Shift off");
    }

    #[test]
    fn input_recovery_blur_holds_pose_until_a_fresh_hit_after_resize() {
        let mut drag = Drag::new(&Artwork::load());
        for event in [
            shift("ShiftLeft", true),
            InputEvent::Primary {
                down: true,
                position: [80.0, 64.0],
            },
            InputEvent::PointerMoved([96.0, 48.0]),
            InputEvent::Focus(false),
            InputEvent::PointerMoved([112.0, 32.0]),
        ] {
            drag.apply(event, SIZE);
        }
        assert_eq!(drag.center, [0.25, 0.0]);
        assert_eq!(drag.feedback(), "Drag cancelled · Shift off");
        for event in [
            InputEvent::Primary {
                down: true,
                position: [0.0, 32.0],
            },
            InputEvent::PointerMoved([100.0, 8.0]),
            InputEvent::Primary {
                down: false,
                position: [100.0, 8.0],
            },
            InputEvent::Primary {
                down: true,
                position: [88.0, 32.0],
            },
            InputEvent::PointerMoved([88.0, 24.0]),
        ] {
            drag.apply(event, [160, 64]);
        }
        assert_eq!(drag.center, [0.25, 0.25]);
        assert_eq!(drag.feedback(), "Dragging · Shift off");
    }
}
