use std::{cell::RefCell, rc::Rc};

use degu_gfx::{FragmentMaterialResult, View, ViewError};
use wasm_bindgen::prelude::*;

use super::{Lesson, result_json};

struct BrowserState {
    view: View,
    lesson: Lesson,
    disposed: bool,
}

#[wasm_bindgen]
pub struct BrowserFragmentLab {
    state: Rc<RefCell<BrowserState>>,
}

impl BrowserFragmentLab {
    pub(crate) async fn new(mut view: View) -> Result<Self, ViewError> {
        let lesson = Lesson::new(&mut view).await?;
        Ok(Self {
            state: Rc::new(RefCell::new(BrowserState {
                view,
                lesson,
                disposed: false,
            })),
        })
    }
}

impl Drop for BrowserFragmentLab {
    fn drop(&mut self) {
        if let Ok(mut state) = self.state.try_borrow_mut() {
            state.disposed = true;
        }
    }
}

fn js_error(error: ViewError) -> JsValue {
    JsError::new(&error.to_string()).into()
}

fn superseded_promise() -> JsValue {
    wasm_bindgen_futures::future_to_promise(async move {
        Ok(JsValue::from_str(&result_json(
            &FragmentMaterialResult::Superseded,
        )))
    })
    .into()
}

#[wasm_bindgen]
impl BrowserFragmentLab {
    pub fn set_split(&mut self, value: f64) -> bool {
        let mut state = self.state.borrow_mut();
        if state.disposed {
            return false;
        }
        state.lesson.scene.set_split(value)
    }

    pub fn apply_fragment_source(&mut self, source: String) -> JsValue {
        let state = Rc::clone(&self.state);
        let started = {
            let mut current = state.borrow_mut();
            let BrowserState {
                view,
                lesson,
                disposed,
            } = &mut *current;
            if *disposed {
                return superseded_promise();
            }
            lesson.begin_apply(view, source.clone())
        };
        wasm_bindgen_futures::future_to_promise(async move {
            let (request, preparation) = match started {
                Ok(started) => started,
                Err(error) => return Err(js_error(error)),
            };
            let prepared = match preparation.finish().await {
                Ok(prepared) => prepared,
                Err(error) => {
                    if let Ok(mut current) = state.try_borrow_mut() {
                        let BrowserState {
                            lesson, disposed, ..
                        } = &mut *current;
                        if !*disposed {
                            lesson.scene.cancel_apply(request);
                        }
                    }
                    return Err(js_error(error));
                }
            };
            let mut current = state.borrow_mut();
            let BrowserState {
                view,
                lesson,
                disposed,
            } = &mut *current;
            if *disposed {
                return Ok(JsValue::from_str(&result_json(
                    &FragmentMaterialResult::Superseded,
                )));
            }
            let result = lesson
                .finish_apply(view, request, source, prepared)
                .map_err(js_error)?;
            Ok(JsValue::from_str(&result_json(&result)))
        })
        .into()
    }

    pub fn readout(&self) -> Result<String, JsError> {
        let state = self.state.borrow();
        Ok(serde_json::to_string(&state.lesson.scene.readout())?)
    }

    pub fn examples(&self) -> Result<String, JsError> {
        Ok(serde_json::to_string(&super::examples_readout())?)
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsError> {
        let mut state = self.state.borrow_mut();
        let BrowserState {
            view,
            lesson,
            disposed,
        } = &mut *state;
        if *disposed {
            return Ok(());
        }
        view.resize(width, height);
        lesson.prepare(view)?;
        view.draw(|| {})?;
        Ok(())
    }
}
