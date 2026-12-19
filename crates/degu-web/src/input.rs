use degu_gfx::{CanvasMetrics, InputEvent, InputState};
use js_sys::Array;
use wasm_bindgen::prelude::*;

fn point(position: [f64; 2]) -> JsValue {
    position
        .into_iter()
        .map(JsValue::from)
        .collect::<Array>()
        .into()
}

#[wasm_bindgen]
pub fn canvas_position(
    client: &[f64],
    origin: &[f64],
    css_size: &[f64],
    width: u32,
    height: u32,
) -> JsValue {
    let (Ok(client), Ok(origin), Ok(css_size)) =
        (client.try_into(), origin.try_into(), css_size.try_into())
    else {
        return JsValue::UNDEFINED;
    };
    CanvasMetrics {
        origin,
        css_size,
        drawable_size: [width, height],
    }
    .position(client)
    .map_or(JsValue::UNDEFINED, point)
}

#[wasm_bindgen]
pub struct BrowserInput(InputState);

#[wasm_bindgen]
impl BrowserInput {
    pub fn create() -> Self {
        Self(InputState::default())
    }

    pub fn focus(&mut self, focused: bool) -> bool {
        self.0.push(InputEvent::Focus(focused))
    }

    pub fn key(&mut self, code: String, down: bool, repeat: bool) -> bool {
        self.0.push(InputEvent::Key { code, down, repeat })
    }

    pub fn pointer_moved(&mut self, x: f64, y: f64) -> bool {
        self.0.push(InputEvent::PointerMoved([x, y]))
    }

    pub fn primary(&mut self, down: bool, x: f64, y: f64) -> bool {
        self.0.push(InputEvent::Primary {
            down,
            position: [x, y],
        })
    }

    pub fn pointer_left(&mut self) -> bool {
        self.0.push(InputEvent::PointerLeft)
    }

    pub fn cancel(&mut self) -> bool {
        self.0.push(InputEvent::Cancel)
    }

    pub fn reset_pointer(&mut self) -> bool {
        self.0.reset_pointer()
    }

    pub fn read(&mut self) -> Array {
        let keys: Array = self.0.held_keys().map(JsValue::from).collect();
        let position = self.0.position().map_or(JsValue::UNDEFINED, point);
        let changes: Array = self.0.take_changes().into_iter().map(change).collect();
        [
            self.0.focused().into(),
            keys.into(),
            position,
            self.0.primary_down().into(),
            changes.into(),
        ]
        .into_iter()
        .collect()
    }
}

fn change(event: InputEvent) -> Array {
    let fields = match event {
        InputEvent::Focus(focused) => vec!["focus".into(), focused.into()],
        InputEvent::Key { code, down, repeat } => {
            vec!["key".into(), code.into(), down.into(), repeat.into()]
        }
        InputEvent::PointerMoved(position) => vec!["pointer-moved".into(), point(position)],
        InputEvent::Primary { down, position } => {
            vec!["primary".into(), down.into(), point(position)]
        }
        InputEvent::PointerLeft => vec!["pointer-left".into()],
        InputEvent::Cancel => vec!["cancel".into()],
    };
    fields.into_iter().collect()
}
