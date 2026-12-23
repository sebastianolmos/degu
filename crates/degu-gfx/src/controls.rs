use std::collections::BTreeSet;

use egui::{Event, Key, Modifiers, Pos2, Rect, Vec2, pos2, vec2};

use crate::InputEvent;

/// One labeled widget. Keys must be distinct and remain stable for a panel.
#[derive(Clone, Debug)]
pub struct Control {
    pub key: String,
    pub label: String,
    pub kind: ControlKind,
}

#[derive(Clone, Debug)]
pub enum ControlKind {
    Slider {
        min: f32,
        max: f32,
        value: f32,
    },
    /// Opaque sRGB bytes, in red, green, blue order.
    Color([u8; 3]),
    Checkbox(bool),
    Button,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ControlValue {
    Number(f32),
    /// Opaque sRGB bytes, in red, green, blue order.
    Color([u8; 3]),
    Checked(bool),
}

#[derive(Clone, Debug, PartialEq)]
pub enum ControlChange {
    Changed { key: String, value: ControlValue },
    Pressed { key: String },
}

#[derive(Debug, thiserror::Error)]
pub enum ControlsError {
    #[error("Control keys must be nonempty and unique, with finite increasing slider bounds")]
    InvalidDescriptor,
    #[error("Unknown control key or incompatible control value")]
    InvalidValue,
}

/// One bounded inspector with host-fed input and no platform-owned listeners.
pub struct ControlPanel {
    title: String,
    status_text: String,
    controls: Vec<Control>,
    changes: Vec<ControlChange>,
    context: egui::Context,
    focused: bool,
    owner: Option<PointerOwner>,
    size: [u32; 2],
    scale: f32,
    dirty: bool,
    shapes: Vec<egui::epaint::ClippedShape>,
    textures: egui::TexturesDelta,
}

impl Drop for ControlPanel {
    fn drop(&mut self) {
        // A view can close or replace the panel before acquiring another frame.
        self.textures.clear();
    }
}

#[derive(Clone, Copy, PartialEq)]
enum PointerOwner {
    Controls,
    Scene,
}

impl ControlPanel {
    pub fn new(title: String, controls: Vec<Control>) -> Result<Self, ControlsError> {
        let mut keys = BTreeSet::new();
        for control in &controls {
            if control.key.is_empty() || !keys.insert(&control.key) {
                return Err(ControlsError::InvalidDescriptor);
            }
            if let ControlKind::Slider { min, max, value } = control.kind
                && !(min.is_finite()
                    && max.is_finite()
                    && min < max
                    && (min..=max).contains(&value))
            {
                return Err(ControlsError::InvalidDescriptor);
            }
        }
        let context = egui::Context::default();
        context.global_style_mut(|style| style.animation_time = 0.0);
        Ok(Self {
            title,
            status_text: String::new(),
            controls,
            changes: Vec::new(),
            context,
            focused: false,
            owner: None,
            size: [0; 2],
            scale: 1.0,
            dirty: true,
            shapes: Vec::new(),
            textures: egui::TexturesDelta::default(),
        })
    }

    /// Show read-only text below the heading. An empty string hides the text.
    /// The next update refreshes the panel without emitting a widget change.
    pub fn set_status_text(&mut self, text: &str) {
        if self.status_text != text {
            text.clone_into(&mut self.status_text);
            self.dirty = true;
        }
    }

    /// Silently synchronize a widget with consumer state. Rejected values leave it unchanged.
    pub fn set(&mut self, key: &str, value: ControlValue) -> Result<(), ControlsError> {
        let control = self
            .controls
            .iter_mut()
            .find(|control| control.key == key)
            .ok_or(ControlsError::InvalidValue)?;
        match (&mut control.kind, value) {
            (
                ControlKind::Slider {
                    min,
                    max,
                    value: current,
                },
                ControlValue::Number(next),
            ) if (*min..=*max).contains(&next) => *current = next,
            (ControlKind::Color(current), ControlValue::Color(next)) => *current = next,
            (ControlKind::Checkbox(current), ControlValue::Checked(next)) => *current = next,
            _ => return Err(ControlsError::InvalidValue),
        }
        self.dirty = true;
        Ok(())
    }

    /// Consume widget edits and button presses once, in update order.
    pub fn take_changes(&mut self) -> Vec<ControlChange> {
        std::mem::take(&mut self.changes)
    }

    /// Route normalized events before updating the scene. Coordinates and size are drawable
    /// pixels. The scale is physical pixels per panel point. Cancellation goes to both owners.
    #[must_use]
    pub fn update(
        &mut self,
        size: [u32; 2],
        pixels_per_point: f32,
        events: impl IntoIterator<Item = InputEvent>,
    ) -> Vec<InputEvent> {
        let scale = if pixels_per_point.is_finite() && pixels_per_point > 0.0 {
            pixels_per_point
        } else {
            1.0
        };
        let mut remaining = Vec::new();
        if self.size != size || self.scale != scale {
            if self.owner.is_some() {
                self.cancel();
                remaining.push(InputEvent::Cancel);
            }
            self.size = size;
            self.scale = scale;
            self.dirty = true;
        }
        self.refresh();
        for event in events {
            if !self.route(&event) {
                remaining.push(event);
            }
        }
        remaining
    }

    fn refresh(&mut self) {
        if self.dirty && !self.size.contains(&0) {
            self.frame(Vec::new());
        }
    }

    fn point(&self, [x, y]: [f64; 2]) -> Pos2 {
        pos2(
            (x / f64::from(self.scale)) as f32,
            (y / f64::from(self.scale)) as f32,
        )
    }

    fn route(&mut self, event: &InputEvent) -> bool {
        match *event {
            InputEvent::Focus(focused) => {
                self.focused = focused;
                if !focused {
                    self.cancel();
                    egui::Popup::close_all(&self.context);
                }
                self.frame(vec![Event::WindowFocused(focused)]);
            }
            InputEvent::Cancel | InputEvent::PointerLeft => self.cancel(),
            InputEvent::Primary { down, position } if !self.size.contains(&0) => {
                let pos = self.point(position);
                if down {
                    let over_panel = self.context.layer_id_at(pos).is_some_and(|layer| {
                        matches!(layer.order, egui::Order::Middle | egui::Order::Foreground)
                    });
                    self.owner = Some(if over_panel {
                        PointerOwner::Controls
                    } else {
                        PointerOwner::Scene
                    });
                }
                let captured = self.owner == Some(PointerOwner::Controls);
                if captured {
                    self.frame(vec![button(pos, down)]);
                } else if down {
                    egui::Popup::close_all(&self.context);
                    self.frame(vec![Event::PointerGone]);
                }
                if !down {
                    self.owner = None;
                }
                return captured;
            }
            InputEvent::PointerMoved(position) if self.owner != Some(PointerOwner::Scene) => {
                self.frame(vec![Event::PointerMoved(self.point(position))]);
                return self.owner == Some(PointerOwner::Controls);
            }
            InputEvent::Key {
                ref code,
                down,
                repeat,
            } if self.context.egui_wants_keyboard_input() || code == "Tab" || code == "Escape" => {
                let key = match code.as_str() {
                    "ArrowLeft" => Key::ArrowLeft,
                    "ArrowRight" => Key::ArrowRight,
                    "ArrowUp" => Key::ArrowUp,
                    "ArrowDown" => Key::ArrowDown,
                    "Enter" => Key::Enter,
                    "Space" => Key::Space,
                    "Tab" => Key::Tab,
                    "Escape" => Key::Escape,
                    _ => return false,
                };
                self.frame(vec![Event::Key {
                    key,
                    physical_key: Some(key),
                    pressed: down,
                    repeat,
                    modifiers: Modifiers::NONE,
                }]);
                return true;
            }
            _ => {}
        }
        false
    }

    fn cancel(&mut self) {
        let owner = self.owner.take();
        if owner == Some(PointerOwner::Controls) {
            // Clear the held button outside all widgets without converting cancellation into a click.
            self.context.stop_dragging();
            let outside = pos2(-1000.0, -1000.0);
            self.frame(vec![
                Event::PointerMoved(outside),
                button(outside, false),
                Event::PointerGone,
            ]);
        } else {
            self.frame(vec![Event::PointerGone]);
        }
    }

    fn frame(&mut self, events: Vec<Event>) {
        if self.size.contains(&0) {
            return;
        }
        if self.run_frame(events) {
            // egui measures new areas and popups on an invisible pass. The host
            // draws on demand, so finish that layout before the next event or present.
            self.run_frame(Vec::new());
        }
    }

    fn run_frame(&mut self, events: Vec<Event>) -> bool {
        let size = vec2(self.size[0] as f32, self.size[1] as f32) / self.scale;
        let mut input = egui::RawInput {
            screen_rect: Some(Rect::from_min_size(Pos2::ZERO, size)),
            events,
            focused: self.focused,
            ..Default::default()
        };
        input
            .viewports
            .entry(egui::ViewportId::ROOT)
            .or_default()
            .native_pixels_per_point = Some(self.scale);
        let output = self.context.run_ui(input, |root| {
            egui::Area::new(egui::Id::unique("degu-controls"))
                .fixed_pos(pos2(8.0, 8.0))
                .default_size(Vec2::new(220.0, 150.0))
                .constrain(false)
                .fade_in(false)
                .show(root.ctx(), |ui| {
                    egui::Frame::window(ui.style()).show(ui, |ui| {
                        ui.heading(&self.title);
                        if !self.status_text.is_empty() {
                            ui.add(egui::Label::new(&self.status_text).selectable(false));
                        }
                        for control in &mut self.controls {
                            ui.push_id(&control.key, |ui| {
                                if let Some(change) = show_control(
                                    ui,
                                    &control.key,
                                    &control.label,
                                    &mut control.kind,
                                ) {
                                    self.changes.push(change);
                                }
                            });
                        }
                    });
                });
        });
        let repaint = output
            .viewport_output
            .get(&egui::ViewportId::ROOT)
            .is_some_and(|viewport| viewport.repaint_delay.is_zero());
        self.shapes = output.shapes;
        self.textures.append(output.textures_delta);
        self.dirty = false;
        repaint
    }
}

fn button(pos: Pos2, pressed: bool) -> Event {
    Event::PointerButton {
        pos,
        button: egui::PointerButton::Primary,
        pressed,
        modifiers: Modifiers::NONE,
    }
}

fn show_control(
    ui: &mut egui::Ui,
    key: &str,
    label: &str,
    kind: &mut ControlKind,
) -> Option<ControlChange> {
    let value = match kind {
        ControlKind::Slider { min, max, value } => ui
            .add(
                egui::Slider::new(value, *min..=*max)
                    .text(label)
                    .show_value(false),
            )
            .changed()
            .then_some(ControlValue::Number(*value)),
        ControlKind::Color(rgb) => {
            let changed = ui
                .horizontal(|ui| {
                    ui.label(label);
                    ui.color_edit_button_srgb(rgb)
                })
                .inner
                .changed();
            changed.then_some(ControlValue::Color(*rgb))
        }
        ControlKind::Checkbox(value) => ui
            .checkbox(value, label)
            .changed()
            .then_some(ControlValue::Checked(*value)),
        ControlKind::Button => {
            return ui
                .button(label)
                .clicked()
                .then(|| ControlChange::Pressed { key: key.into() });
        }
    };
    value.map(|value| ControlChange::Changed {
        key: key.into(),
        value,
    })
}

pub(crate) struct ControlDraw {
    panel: ControlPanel,
    renderer: Option<(wgpu::TextureFormat, egui_wgpu::Renderer)>,
}

impl ControlDraw {
    pub(crate) fn new(panel: ControlPanel) -> Self {
        Self {
            panel,
            renderer: None,
        }
    }

    pub(crate) fn panel(&mut self) -> &mut ControlPanel {
        &mut self.panel
    }

    pub(crate) fn paint(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        format: wgpu::TextureFormat,
        size: [u32; 2],
    ) {
        if self.panel.size != size {
            let _ = self.panel.update(size, self.panel.scale, []);
        }
        self.panel.refresh();
        let panel = &mut self.panel;
        let delta = &mut panel.textures;
        if self
            .renderer
            .as_ref()
            .is_none_or(|(current, _)| *current != format)
        {
            let mut renderer = egui_wgpu::Renderer::new(device, format, Default::default());
            // A replacement surface can have another format. Seed its new renderer with
            // the full current atlas so recovery doesn't depend on a pending partial upload.
            let atlas = panel.context.fonts(|fonts| fonts.image());
            renderer.update_texture(
                device,
                queue,
                egui::TextureId::default(),
                &egui::epaint::ImageDelta::full(atlas, egui::TextureOptions::LINEAR),
            );
            self.renderer = Some((format, renderer));
        } else if let Some((_, renderer)) = &mut self.renderer {
            for (id, images) in &delta.set {
                for image in images {
                    renderer.update_texture(device, queue, *id, image);
                }
            }
        }

        let (_, renderer) = self
            .renderer
            .as_mut()
            .expect("controls renderer initialized");
        let screen = egui_wgpu::ScreenDescriptor {
            size_in_pixels: size,
            pixels_per_point: panel.scale,
        };
        let primitives = panel.context.tessellate(panel.shapes.clone(), panel.scale);
        let commands = renderer.update_buffers(device, queue, encoder, &primitives, &screen);
        // The bounded widgets never emit custom GPU paint callbacks.
        debug_assert!(commands.is_empty());
        let pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("Controls"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Load,
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        renderer.render(&mut pass.forget_lifetime(), &primitives, &screen);
        for id in &delta.free {
            renderer.free_texture(id);
        }
        delta.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIZE: [u32; 2] = [600, 400];

    fn inspector() -> ControlPanel {
        ControlPanel::new(
            "Inspector".into(),
            vec![
                Control {
                    key: "position".into(),
                    label: "Position X".into(),
                    kind: ControlKind::Slider {
                        min: -4.0,
                        max: 4.0,
                        value: 0.0,
                    },
                },
                Control {
                    key: "reset".into(),
                    label: "Reset object".into(),
                    kind: ControlKind::Button,
                },
            ],
        )
        .unwrap()
    }

    fn primary(down: bool, position: [f64; 2]) -> InputEvent {
        InputEvent::Primary { down, position }
    }

    #[test]
    fn panel_fonts_cover_the_inspector_labels() {
        let mut panel = inspector();
        let _ = panel.update(SIZE, 1.0, []);
        panel.context.fonts_mut(|fonts| {
            let font = egui::FontId::proportional(14.0);
            for label in [
                "Inspector",
                "Position X",
                "Tint",
                "Wireframe",
                "Reset object",
            ] {
                assert!(
                    fonts.has_glyphs(&font, label),
                    "Missing glyphs in {label:?}"
                );
            }
        });
    }

    #[test]
    fn read_only_status_refreshes_visible_text_at_high_density() {
        const STATUS: &str = "M: Fixed | Space: Paused | R: 15\n0.0 steps/s · 15.0 FPS · 66.7 ms/draw · 0 steps last draw";
        let mut panel = ControlPanel::new("Independent clocks".into(), vec![]).unwrap();
        panel.set_status_text("0.0 steps/s · 0.0 FPS · — ms/draw · 0 steps last draw");
        let _ = panel.update([860, 620], 2.0, []);
        panel.context.fonts_mut(|fonts| {
            let font = egui::FontId::proportional(14.0);
            assert!(fonts.has_glyphs(&font, "0123456789.·—"));
        });
        let size = [860, 620];
        panel.set_status_text(STATUS);
        assert!(panel.update(size, 2.0, []).is_empty());
        assert!(panel.take_changes().is_empty());
        let text = panel
            .shapes
            .iter()
            .find_map(|shape| match &shape.shape {
                egui::Shape::Text(text) if text.galley.text() == STATUS => Some(text),
                _ => None,
            })
            .expect("egui paints the current status");
        let bounds = text.galley.rect.translate(text.pos.to_vec2());
        assert!(Rect::from_min_size(Pos2::ZERO, vec2(430.0, 310.0)).contains_rect(bounds));
        panel.set_status_text("");
        let _ = panel.update(size, 2.0, []);
        assert!(!panel.shapes.iter().any(|shape| {
            matches!(&shape.shape, egui::Shape::Text(text) if text.galley.text() == STATUS)
        }));
    }

    #[test]
    fn panel_drag_stays_owned_outside_and_cancel_requires_a_new_press() {
        let mut panel = inspector();
        let _ = panel.update(SIZE, 1.0, [InputEvent::Focus(true)]);
        let slider = [55.0, 48.0];
        let scene = [330.0, 220.0];
        assert_eq!(
            panel.update(
                SIZE,
                1.0,
                [
                    primary(true, slider),
                    InputEvent::PointerMoved(scene),
                    primary(false, scene),
                ]
            ),
            []
        );
        assert!(panel.take_changes().iter().any(|change| matches!(change,
            ControlChange::Changed { key, value: ControlValue::Number(value) }
                if key == "position" && *value > 0.0
        )));
        assert!(panel.take_changes().is_empty());

        let after_blur = InputEvent::PointerMoved(scene);
        assert_eq!(
            panel.update(
                SIZE,
                1.0,
                [
                    primary(true, slider),
                    InputEvent::Focus(false),
                    InputEvent::Focus(true),
                    after_blur.clone(),
                ]
            ),
            [
                InputEvent::Focus(false),
                InputEvent::Focus(true),
                after_blur
            ]
        );
        let scene_drag = [
            primary(true, scene),
            InputEvent::PointerMoved(slider),
            primary(false, slider),
        ];
        assert_eq!(panel.update(SIZE, 1.0, scene_drag.clone()), scene_drag);
    }

    #[test]
    fn programmatic_updates_are_silent_and_button_presses_drain_once() {
        let mut panel = inspector();
        let _ = panel.update(SIZE, 1.0, [InputEvent::Focus(true)]);
        panel.set("position", ControlValue::Number(3.0)).unwrap();
        assert!(
            panel
                .set("position", ControlValue::Number(f32::NAN))
                .is_err()
        );
        assert!(panel.set("position", ControlValue::Checked(true)).is_err());
        assert!(matches!(
            panel.controls[0].kind,
            ControlKind::Slider { value: 3.0, .. }
        ));
        let _ = panel.update(SIZE, 1.0, []);
        assert!(panel.take_changes().is_empty());

        let button = [48.0, 68.0];
        assert!(
            panel
                .update(SIZE, 1.0, [primary(true, button), primary(false, button)])
                .is_empty()
        );
        assert_eq!(
            panel.take_changes(),
            [ControlChange::Pressed {
                key: "reset".into()
            }]
        );
        assert!(panel.take_changes().is_empty());
        assert!(inspector().take_changes().is_empty());
    }
}
