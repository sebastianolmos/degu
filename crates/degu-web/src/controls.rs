use degu_gfx::{Control, ControlChange, ControlKind, ControlPanel, ControlValue, InputEvent};
use serde::Deserialize;
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
struct Widget {
    key: String,
    label: String,
    #[serde(flatten)]
    kind: WidgetKind,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum WidgetKind {
    Slider { min: f32, max: f32, value: f32 },
    Color { value: [u8; 3] },
    Checkbox { value: bool },
    Button,
}

pub(crate) fn configure(title: String, widgets: &str) -> Result<ControlPanel, JsValue> {
    let widgets: Vec<Widget> = serde_json::from_str(widgets).map_err(error)?;
    ControlPanel::new(
        title,
        widgets
            .into_iter()
            .map(|widget| Control {
                key: widget.key,
                label: widget.label,
                kind: match widget.kind {
                    WidgetKind::Slider { min, max, value } => {
                        ControlKind::Slider { min, max, value }
                    }
                    WidgetKind::Color { value } => ControlKind::Color(value),
                    WidgetKind::Checkbox { value } => ControlKind::Checkbox(value),
                    WidgetKind::Button => ControlKind::Button,
                },
            })
            .collect(),
    )
    .map_err(error)
}

#[derive(Deserialize)]
#[serde(untagged)]
enum WidgetValue {
    Number(f32),
    Color([u8; 3]),
    Checked(bool),
}

pub(crate) fn set(panel: &mut ControlPanel, key: &str, value: &str) -> Result<(), JsValue> {
    let value = match serde_json::from_str(value).map_err(error)? {
        WidgetValue::Number(value) => ControlValue::Number(value),
        WidgetValue::Color(value) => ControlValue::Color(value),
        WidgetValue::Checked(value) => ControlValue::Checked(value),
    };
    panel.set(key, value).map_err(error)
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
enum Event {
    Focus {
        focused: bool,
    },
    Key {
        code: String,
        down: bool,
        repeat: bool,
    },
    PointerMoved {
        position: [f64; 2],
    },
    Primary {
        down: bool,
        position: [f64; 2],
    },
    PointerLeft,
    Cancel,
}

impl From<Event> for InputEvent {
    fn from(event: Event) -> Self {
        match event {
            Event::Focus { focused } => Self::Focus(focused),
            Event::Key { code, down, repeat } => Self::Key { code, down, repeat },
            Event::PointerMoved { position } => Self::PointerMoved(position),
            Event::Primary { down, position } => Self::Primary { down, position },
            Event::PointerLeft => Self::PointerLeft,
            Event::Cancel => Self::Cancel,
        }
    }
}

fn event_value(event: InputEvent) -> Value {
    match event {
        InputEvent::Focus(focused) => json!({ "type": "focus", "focused": focused }),
        InputEvent::Key { code, down, repeat } => {
            json!({ "type": "key", "code": code, "down": down, "repeat": repeat })
        }
        InputEvent::PointerMoved(position) => {
            json!({ "type": "pointer-moved", "position": position })
        }
        InputEvent::Primary { down, position } => {
            json!({ "type": "primary", "down": down, "position": position })
        }
        InputEvent::PointerLeft => json!({ "type": "pointer-left" }),
        InputEvent::Cancel => json!({ "type": "cancel" }),
    }
}

fn change_value(change: ControlChange) -> Value {
    match change {
        ControlChange::Pressed { key } => json!({ "type": "pressed", "key": key }),
        ControlChange::Changed { key, value } => {
            let value = match value {
                ControlValue::Number(value) => json!(value),
                ControlValue::Color(value) => json!(value),
                ControlValue::Checked(value) => json!(value),
            };
            json!({ "type": "changed", "key": key, "value": value })
        }
    }
}

pub(crate) fn update(
    panel: &mut ControlPanel,
    size: [u32; 2],
    scale: f32,
    events: &str,
) -> Result<String, JsValue> {
    let events: Vec<Event> = serde_json::from_str(events).map_err(error)?;
    let scene: Vec<Value> = panel
        .update(size, scale, events.into_iter().map(InputEvent::from))
        .into_iter()
        .map(event_value)
        .collect();
    let changes: Vec<Value> = panel.take_changes().into_iter().map(change_value).collect();
    Ok(json!({ "scene": scene, "changes": changes }).to_string())
}

pub(crate) fn error(reason: impl std::fmt::Display) -> JsValue {
    let error = js_sys::Error::new(&reason.to_string());
    js_sys::Reflect::set(&error, &"code".into(), &"INVALID_CONTROLS".into())
        .expect("a new JavaScript Error is extensible");
    error.into()
}
