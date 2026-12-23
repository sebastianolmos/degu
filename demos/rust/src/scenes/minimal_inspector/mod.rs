//! Edit one object's pose, tint and triangle display while keeping camera gestures independent.

use degu_gfx::{
    Camera2d, CameraFrame2d, Control, ControlChange, ControlKind, ControlPanel, ControlValue,
    Grid2d, IndexedMesh, InputEvent, InputState, Inspection2d, QuadDiagonal, Transform2d,
    TriangleDisplay, View, ViewError,
};

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::ENTRY as NATIVE;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    logical_size: [f64; 2],
    background: [f64; 4],
    rectangle: [f32; 2],
    position_range: [f32; 2],
    initial_position: f32,
    initial_tint: [u8; 3],
    grid: GridSettings,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct GridSettings {
    half_extent: f32,
    spacing: f32,
}

#[derive(Clone, Copy, PartialEq)]
struct Object {
    x: f32,
    tint: [u8; 3],
    wireframe: bool,
}

struct InspectorDemo {
    settings: Settings,
    initial: Object,
    object: Object,
    uploaded_tint: Option<[u8; 3]>,
    camera: Camera2d,
    grip: Option<[f64; 2]>,
    input: InputState,
    scale: f32,
}

impl InspectorDemo {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let settings: Settings =
            serde_json::from_str(include_str!("../../../../shared/minimal-inspector.json"))
                .expect("valid inspector settings");
        let initial = Object {
            x: settings.initial_position,
            tint: settings.initial_tint,
            wireframe: false,
        };
        let [min, max] = settings.position_range;
        let panel = ControlPanel::new(
            "Inspector".into(),
            vec![
                widget(
                    "position-x",
                    "Position X",
                    ControlKind::Slider {
                        min,
                        max,
                        value: initial.x,
                    },
                ),
                widget("tint", "Tint", ControlKind::Color(initial.tint)),
                widget(
                    "wireframe",
                    "Wireframe",
                    ControlKind::Checkbox(initial.wireframe),
                ),
                widget("reset", "Reset object", ControlKind::Button),
            ],
        )
        .expect("valid inspector widgets");
        view.set_control_panel(Some(panel));
        view.set_clear_color(settings.background)?;
        Ok(Self {
            camera: Camera2d::new(settings.logical_size, [0.0; 2], 1.0)?,
            settings,
            initial,
            object: initial,
            uploaded_tint: None,
            grip: None,
            input: InputState::default(),
            scale: 1.0,
        })
    }

    #[cfg(target_arch = "wasm32")]
    fn reset(&mut self, panel: &mut ControlPanel) {
        self.object = self.initial;
        self.sync_controls(panel);
    }

    fn sync_controls(&self, panel: &mut ControlPanel) {
        for (key, value) in [
            ("position-x", ControlValue::Number(self.object.x)),
            ("tint", ControlValue::Color(self.object.tint)),
            ("wireframe", ControlValue::Checked(self.object.wireframe)),
        ] {
            panel
                .set(key, value)
                .expect("reset value matches inspector widget");
        }
    }

    fn update_input(&mut self, view: &mut View, size: [u32; 2]) -> Result<(), ViewError> {
        let panel = view.control_panel().expect("inspector mounted a panel");
        let scene_events = panel.update(size, self.scale, self.input.take_changes());
        for event in scene_events {
            self.update_camera(event, size)?;
        }
        let mut sync = false;
        for change in panel.take_changes() {
            match change {
                ControlChange::Changed { key, value } => match (key.as_str(), value) {
                    ("position-x", ControlValue::Number(x))
                        if (self.settings.position_range[0]..=self.settings.position_range[1])
                            .contains(&x) =>
                    {
                        self.object.x = x
                    }
                    ("tint", ControlValue::Color(tint)) => self.object.tint = tint,
                    ("wireframe", ControlValue::Checked(enabled)) => {
                        self.object.wireframe = enabled
                    }
                    _ => {}
                },
                ControlChange::Pressed { key } if key == "reset" => {
                    self.object = self.initial;
                    sync = true;
                }
                _ => {}
            }
        }
        if sync {
            self.sync_controls(panel);
        }
        Ok(())
    }

    fn update_camera(&mut self, event: InputEvent, size: [u32; 2]) -> Result<(), ViewError> {
        match event {
            InputEvent::Primary {
                down: true,
                position,
            } => {
                self.grip = self
                    .frame_at(position, size)?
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
            InputEvent::Cancel | InputEvent::PointerLeft | InputEvent::Focus(false) => {
                self.grip = None
            }
            _ => {}
        }
        Ok(())
    }

    fn frame_at(
        &self,
        point: [f64; 2],
        size: [u32; 2],
    ) -> Result<Option<CameraFrame2d>, ViewError> {
        Ok(self
            .camera
            .frame(size)?
            .filter(|frame| frame.clip_rect().contains(point)))
    }

    fn pan(&mut self, point: [f64; 2], size: [u32; 2]) -> Result<(), ViewError> {
        if let Some(grip) = self.grip
            && let Some(frame) = self.frame_at(point, size)?
        {
            let world = frame.pixel_to_world(point)?;
            let [x, y] = self.camera.center();
            self.camera = Camera2d::new(
                self.settings.logical_size,
                [x + (grip[0] - world[0]), y + (grip[1] - world[1])],
                1.0,
            )?;
        }
        Ok(())
    }

    fn update(&mut self, view: &mut View, size: [u32; 2]) -> Result<(), ViewError> {
        self.update_input(view, size)?;
        let Some(frame) = self.camera.frame(size)? else {
            return Ok(());
        };
        if self.uploaded_tint != Some(self.object.tint) {
            let color = self.object.tint.map(linear_channel);
            let [width, height] = self.settings.rectangle;
            view.set_indexed_mesh(IndexedMesh::rectangle(
                width,
                height,
                [color; 4],
                QuadDiagonal::TopLeftToBottomRight,
            )?);
            self.uploaded_tint = Some(self.object.tint);
        }
        let projection = frame.world_to_clip();
        view.set_scene_clip(Some(frame.clip_rect()))?;
        view.set_inspection_2d(Some(
            Inspection2d::default()
                .with_grid(Some(Grid2d::new(
                    self.settings.grid.half_extent,
                    self.settings.grid.spacing,
                )))
                .with_world_to_clip(projection),
        ))?;
        view.set_transform_2d(
            Transform2d::from_translation([self.object.x, 0.0]).then(projection),
        )?;
        view.set_triangle_display(if self.object.wireframe {
            TriangleDisplay::Overlay
        } else {
            TriangleDisplay::Fill
        });
        Ok(())
    }
}

fn widget(key: &str, label: &str, kind: ControlKind) -> Control {
    Control {
        key: key.into(),
        label: label.into(),
        kind,
    }
}

fn linear_channel(byte: u8) -> f32 {
    let srgb = f64::from(byte) / 255.0;
    let linear = if srgb <= 0.04045 {
        srgb / 12.92
    } else {
        ((srgb + 0.055) / 1.055).powf(2.4)
    };
    linear as f32
}
