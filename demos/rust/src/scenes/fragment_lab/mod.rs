//! Edit a WGSL fragment stage, move a uniform split and keep the last valid material.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use degu_gfx::{
    FragmentMaterialDiagnostic, FragmentMaterialParameters, FragmentMaterialPreparation,
    FragmentMaterialPrepared, FragmentMaterialResult, TexturedMesh, TexturedVertex, Transform2d,
    View, ViewError,
};
use serde::{Deserialize, Serialize};

const STARTER_SOURCE: &str = include_str!("../../../../shared/shaders/fragment-lab-v1.wgsl");

#[cfg(any(target_arch = "wasm32", test))]
const EXAMPLE_METADATA: &str = include_str!("../../../../shared/fragment-lab-examples.json");

#[cfg(any(target_arch = "wasm32", test))]
#[derive(Deserialize)]
struct ExampleMetadata {
    id: String,
    title: String,
    description: String,
}

#[cfg(any(target_arch = "wasm32", test))]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExampleReadout {
    id: String,
    title: String,
    description: String,
    source: &'static str,
}

#[cfg(any(target_arch = "wasm32", test))]
fn example_source(id: &str) -> Option<&'static str> {
    Some(match id {
        "concentric-waves" => {
            include_str!("../../../../shared/shaders/fragment-lab-examples/concentric-waves.wgsl")
        }
        "checker-divider" => {
            include_str!("../../../../shared/shaders/fragment-lab-examples/checker-divider.wgsl")
        }
        "dual-plasma" => {
            include_str!("../../../../shared/shaders/fragment-lab-examples/dual-plasma.wgsl")
        }
        "radial-mandala" => {
            include_str!("../../../../shared/shaders/fragment-lab-examples/radial-mandala.wgsl")
        }
        "tunnel" => include_str!("../../../../shared/shaders/fragment-lab-examples/tunnel.wgsl"),
        "uv-map" => include_str!("../../../../shared/shaders/fragment-lab-examples/uv-map.wgsl"),
        _ => return None,
    })
}

#[cfg(any(target_arch = "wasm32", test))]
fn examples_readout() -> Vec<ExampleReadout> {
    let metadata: Vec<ExampleMetadata> =
        serde_json::from_str(EXAMPLE_METADATA).expect("bundled fragment lab examples");
    metadata
        .into_iter()
        .map(|example| ExampleReadout {
            source: example_source(&example.id).expect("fragment lab example source"),
            id: example.id,
            title: example.title,
            description: example.description,
        })
        .collect()
}

#[derive(Clone, Copy, Deserialize)]
struct ControlRange {
    min: f64,
    max: f64,
    step: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    background: [f64; 4],
    frame_factor: f64,
    split: ControlRange,
    initial: Initial,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Initial {
    split: f64,
}

impl Data {
    fn load() -> Self {
        serde_json::from_str(include_str!("../../../../shared/fragment-lab.json"))
            .expect("bundled fragment lab data")
    }
}

fn mesh() -> Result<TexturedMesh, ViewError> {
    TexturedMesh::from_parts(
        [
            TexturedVertex {
                position: [-1.0, 1.0],
                uv: [0.0, 0.0],
            },
            TexturedVertex {
                position: [-1.0, -1.0],
                uv: [0.0, 1.0],
            },
            TexturedVertex {
                position: [1.0, -1.0],
                uv: [1.0, 1.0],
            },
            TexturedVertex {
                position: [1.0, 1.0],
                uv: [1.0, 0.0],
            },
        ],
        [0, 1, 2, 0, 2, 3],
    )
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum State {
    Applied,
    Pending,
    Rejected,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
struct LocationReadout {
    line: u32,
    column: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct DiagnosticReadout {
    code: &'static str,
    phase: &'static str,
    message: String,
    location: Option<LocationReadout>,
}

impl From<&FragmentMaterialDiagnostic> for DiagnosticReadout {
    fn from(diagnostic: &FragmentMaterialDiagnostic) -> Self {
        Self {
            code: diagnostic.code.as_str(),
            phase: diagnostic.phase.as_str(),
            message: diagnostic.message.clone(),
            location: diagnostic.location.map(|location| LocationReadout {
                line: location.line,
                column: location.column,
            }),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    split: f64,
    split_min: f64,
    split_max: f64,
    split_step: f64,
    state: State,
    starter_source: &'static str,
    applied_source: String,
    diagnostic: Option<DiagnosticReadout>,
}

struct Scene {
    data: Data,
    split: f64,
    state: State,
    applied_source: String,
    diagnostic: Option<FragmentMaterialDiagnostic>,
    request: u64,
}

impl Scene {
    fn new(data: Data, starter_source: &str) -> Self {
        let split = data.initial.split;
        Self {
            data,
            split,
            state: State::Applied,
            applied_source: starter_source.to_string(),
            diagnostic: None,
            request: 0,
        }
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn set_split(&mut self, value: f64) -> bool {
        let Some(split) = snap(value, &self.data.split) else {
            return false;
        };
        self.split = split;
        true
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn nudge_split(&mut self, direction: i64) {
        let range = self.data.split;
        let steps = ((range.max - range.min) / range.step).round() as i64;
        let current = ((self.split - range.min) / range.step).round() as i64;
        let next = (current + direction).clamp(0, steps);
        let snapped = (range.min + next as f64 * range.step) * 1e9;
        self.split = snapped.round() / 1e9;
        if self.split == 0.0 {
            self.split = 0.0;
        }
    }

    fn begin_apply(&mut self) -> u64 {
        self.request = self.request.wrapping_add(1);
        self.state = State::Pending;
        self.diagnostic = None;
        self.request
    }

    fn finish_apply(&mut self, request: u64, source: String, result: &FragmentMaterialResult) {
        if request != self.request {
            return;
        }
        match result {
            FragmentMaterialResult::Installed => {
                self.applied_source = source;
                self.state = State::Applied;
                self.diagnostic = None;
            }
            FragmentMaterialResult::Rejected(diagnostic) => {
                self.state = State::Rejected;
                self.diagnostic = Some(diagnostic.clone());
            }
            FragmentMaterialResult::Superseded => {
                self.state = State::Applied;
            }
        }
    }

    fn cancel_apply(&mut self, request: u64) {
        if request == self.request {
            self.state = State::Applied;
        }
    }

    fn parameters(&self) -> FragmentMaterialParameters {
        FragmentMaterialParameters {
            split: self.split as f32,
        }
    }

    fn readout(&self) -> Readout {
        Readout {
            split: self.split,
            split_min: self.data.split.min,
            split_max: self.data.split.max,
            split_step: self.data.split.step,
            state: self.state,
            starter_source: STARTER_SOURCE,
            applied_source: self.applied_source.clone(),
            diagnostic: self.diagnostic.as_ref().map(DiagnosticReadout::from),
        }
    }
}

#[cfg(any(target_arch = "wasm32", test))]
fn snap(value: f64, range: &ControlRange) -> Option<f64> {
    if !value.is_finite() || value < range.min || value > range.max {
        return None;
    }
    let snapped = (value / range.step).round() * range.step;
    if (snapped - value).abs() > 1e-9 {
        return None;
    }
    let snapped = (snapped * 1e9).round() / 1e9;
    Some(if snapped == 0.0 { 0.0 } else { snapped })
}

fn frame_transform([width, height]: [u32; 2], factor: f64) -> Option<Transform2d> {
    if width == 0 || height == 0 {
        return None;
    }
    let short = f64::from(width.min(height));
    let side = (short * factor).round().clamp(1.0, short) as u32;
    let left = (width - side) / 2;
    let top = (height - side) / 2;
    let width = f64::from(width);
    let height = f64::from(height);
    let side = f64::from(side);
    Some(Transform2d::from_columns([
        [(side / width) as f32, 0.0],
        [0.0, (side / height) as f32],
        [
            ((2.0 * f64::from(left) + side - width) / width) as f32,
            ((height - 2.0 * f64::from(top) - side) / height) as f32,
        ],
    ]))
}

#[cfg(any(target_arch = "wasm32", test))]
fn result_json(result: &FragmentMaterialResult) -> String {
    let value = match result {
        FragmentMaterialResult::Installed => serde_json::json!({"status": "installed"}),
        FragmentMaterialResult::Superseded => serde_json::json!({"status": "superseded"}),
        FragmentMaterialResult::Rejected(diagnostic) => serde_json::json!({
            "status": "rejected",
            "diagnostic": {
                "code": diagnostic.code.as_str(),
                "phase": diagnostic.phase.as_str(),
                "message": diagnostic.message,
                "location": diagnostic.location.map(|location| serde_json::json!({
                    "line": location.line,
                    "column": location.column,
                })),
            },
        }),
    };
    value.to_string()
}

struct Lesson {
    scene: Scene,
    mesh: TexturedMesh,
}

impl Lesson {
    async fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.background)?;
        let mesh = mesh()?;
        let mut lesson = Self {
            scene: Scene::new(data, STARTER_SOURCE),
            mesh,
        };
        let request = lesson.scene.begin_apply();
        let preparation =
            match view.prepare_fragment_material(lesson.mesh.clone(), STARTER_SOURCE.to_string()) {
                Ok(preparation) => preparation,
                Err(error) => {
                    lesson.scene.cancel_apply(request);
                    return Err(error);
                }
            };
        let prepared = match preparation.finish().await {
            Ok(prepared) => prepared,
            Err(error) => {
                lesson.scene.cancel_apply(request);
                return Err(error);
            }
        };
        let result = match view.accept_fragment_material(prepared) {
            Ok(result) => result,
            Err(error) => {
                lesson.scene.cancel_apply(request);
                return Err(error);
            }
        };
        lesson
            .scene
            .finish_apply(request, STARTER_SOURCE.to_string(), &result);
        if !matches!(result, FragmentMaterialResult::Installed) {
            return Err(ViewError::Surface(
                "The bundled fragment lab starter shader could not be installed".into(),
            ));
        }
        Ok(lesson)
    }

    fn begin_apply(
        &mut self,
        view: &mut View,
        source: String,
    ) -> Result<(u64, FragmentMaterialPreparation), ViewError> {
        let request = self.scene.begin_apply();
        match view.prepare_fragment_material(self.mesh.clone(), source) {
            Ok(preparation) => Ok((request, preparation)),
            Err(error) => {
                self.scene.cancel_apply(request);
                Err(error)
            }
        }
    }

    fn finish_apply(
        &mut self,
        view: &mut View,
        request: u64,
        source: String,
        prepared: FragmentMaterialPrepared,
    ) -> Result<FragmentMaterialResult, ViewError> {
        let result = match view.accept_fragment_material(prepared) {
            Ok(result) => result,
            Err(error) => {
                self.scene.cancel_apply(request);
                return Err(error);
            }
        };
        self.scene.finish_apply(request, source, &result);
        Ok(result)
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn apply_source_now(
        &mut self,
        view: &mut View,
        source: String,
    ) -> Result<FragmentMaterialResult, ViewError> {
        let (request, preparation) = self.begin_apply(view, source.clone())?;
        let prepared = match pollster::block_on(preparation.finish()) {
            Ok(prepared) => prepared,
            Err(error) => {
                self.scene.cancel_apply(request);
                return Err(error);
            }
        };
        self.finish_apply(view, request, source, prepared)
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn apply_starter_now(&mut self, view: &mut View) -> Result<FragmentMaterialResult, ViewError> {
        self.apply_source_now(view, STARTER_SOURCE.to_string())
    }

    fn prepare(&mut self, view: &mut View) -> Result<(), ViewError> {
        let size = view.drawable_size();
        if let Some(transform) = frame_transform(size, self.scene.data.frame_factor) {
            view.set_transform_2d(transform)?;
            view.set_fragment_material_parameters(self.scene.parameters())?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use degu_gfx::{
        FragmentMaterialDiagnosticCode, FragmentMaterialLocation, FragmentMaterialPhase,
    };

    fn scene() -> Scene {
        Scene::new(Data::load(), STARTER_SOURCE)
    }

    fn rejection() -> FragmentMaterialDiagnostic {
        FragmentMaterialDiagnostic {
            code: FragmentMaterialDiagnosticCode::Module,
            phase: FragmentMaterialPhase::Module,
            message: "expected `;`".into(),
            location: Some(FragmentMaterialLocation { line: 8, column: 5 }),
        }
    }

    #[test]
    fn initial_values_and_readout_match_the_lesson_contract() {
        let scene = scene();
        let readout = scene.readout();
        assert_eq!(readout.split, 0.5);
        assert_eq!(readout.split_min, 0.0);
        assert_eq!(readout.split_max, 1.0);
        assert_eq!(readout.split_step, 0.01);
        assert_eq!(readout.state, State::Applied);
        assert_eq!(readout.starter_source, STARTER_SOURCE);
        assert_eq!(readout.applied_source, STARTER_SOURCE);
        assert_eq!(readout.diagnostic, None);
        assert!(STARTER_SOURCE.contains("fn fragment_main"));
        assert!(STARTER_SOURCE.contains("mix(amber, turquoise"));
        assert_eq!(
            scene.parameters(),
            FragmentMaterialParameters { split: 0.5 }
        );
        let mesh = mesh().unwrap();
        assert_eq!(mesh.vertices().len(), 4);
        assert_eq!(mesh.indices(), &[0, 1, 2, 0, 2, 3]);
        assert_eq!(mesh.vertices()[0].uv, [0.0, 0.0]);
        assert_eq!(mesh.vertices()[2].uv, [1.0, 1.0]);
    }

    #[test]
    fn split_snaps_rejects_and_nudges_within_the_control_range() {
        let mut scene = scene();
        assert!(scene.set_split(0.33));
        assert_eq!(scene.split, 0.33);
        for invalid in [-0.01, 1.01, 0.045, f64::NAN, f64::INFINITY] {
            assert!(!scene.set_split(invalid));
            assert_eq!(scene.split, 0.33);
        }
        assert!(scene.set_split(0.0));
        assert!(scene.set_split(1.0));
        assert!(scene.set_split(0.5));

        scene.nudge_split(-1);
        assert_eq!(scene.split, 0.49);
        for _ in 0..100 {
            scene.nudge_split(1);
        }
        assert_eq!(scene.split, 1.0);
        for _ in 0..150 {
            scene.nudge_split(-1);
        }
        assert_eq!(scene.split, 0.0);
    }

    #[test]
    fn state_transitions_distinguish_pending_rejected_and_latest_request() {
        let mut scene = scene();
        let first = scene.begin_apply();
        assert_eq!(scene.readout().state, State::Pending);
        assert_eq!(scene.readout().diagnostic, None);
        scene.finish_apply(
            first,
            "broken".into(),
            &FragmentMaterialResult::Rejected(rejection()),
        );
        let readout = scene.readout();
        assert_eq!(readout.state, State::Rejected);
        assert_eq!(readout.applied_source, STARTER_SOURCE);
        assert_eq!(
            readout.diagnostic.unwrap().code,
            "FRAGMENT_MATERIAL_MODULE_ERROR"
        );
        let json = serde_json::to_value(scene.readout()).unwrap();
        assert_eq!(json["state"], "rejected");
        assert_eq!(json["diagnostic"]["phase"], "module");
        assert_eq!(json["diagnostic"]["location"]["line"], 8);
        assert_eq!(json["diagnostic"]["location"]["column"], 5);
        assert!(
            json["starterSource"]
                .as_str()
                .unwrap()
                .contains("fragment_main")
        );
        assert!(
            json["appliedSource"]
                .as_str()
                .unwrap()
                .contains("fragment_main")
        );

        let older = scene.begin_apply();
        let newer = scene.begin_apply();
        scene.finish_apply(older, "older".into(), &FragmentMaterialResult::Installed);
        assert_eq!(scene.readout().state, State::Pending);
        assert_eq!(scene.readout().applied_source, STARTER_SOURCE);
        assert_eq!(scene.readout().split, 0.5);
        scene.finish_apply(newer, "newer".into(), &FragmentMaterialResult::Installed);
        assert_eq!(scene.readout().state, State::Applied);
        assert_eq!(scene.readout().applied_source, "newer");

        let request = scene.begin_apply();
        scene.cancel_apply(request);
        assert_eq!(scene.readout().state, State::Applied);
        assert_eq!(scene.readout().applied_source, "newer");
        let superseded = scene.begin_apply();
        scene.finish_apply(
            superseded,
            "discarded".into(),
            &FragmentMaterialResult::Superseded,
        );
        assert_eq!(scene.readout().state, State::Applied);
        assert_eq!(scene.readout().applied_source, "newer");
    }

    #[test]
    fn frame_fits_a_centered_square_on_wide_tall_and_odd_extents() {
        let layout = frame_transform([161, 128], 0.75).unwrap();
        let columns = layout.to_columns();
        let pixel = |clip_x: f32, clip_y: f32, size: [u32; 2]| {
            [
                (clip_x + 1.0) * size[0] as f32 / 2.0,
                (1.0 - clip_y) * size[1] as f32 / 2.0,
            ]
        };
        let map = |x: f32, y: f32| {
            [
                columns[0][0] * x + columns[2][0],
                columns[1][1] * y + columns[2][1],
            ]
        };
        let [left, top] = map(-1.0, 1.0);
        let [right, bottom] = map(1.0, -1.0);
        let left_pixel = pixel(left, top, [161, 128]);
        let right_pixel = pixel(right, bottom, [161, 128]);
        assert!((left_pixel[0] - 32.0).abs() < 1e-4);
        assert!((left_pixel[1] - 16.0).abs() < 1e-4);
        assert!((right_pixel[0] - 128.0).abs() < 1e-4);
        assert!((right_pixel[1] - 112.0).abs() < 1e-4);
        for size in [[640, 320], [320, 640]] {
            let columns = frame_transform(size, 0.75).unwrap().to_columns();
            let pixels_x = columns[0][0] * size[0] as f32;
            let pixels_y = columns[1][1] * size[1] as f32;
            assert!((pixels_x - 240.0).abs() < 1e-4);
            assert!((pixels_y - 240.0).abs() < 1e-4);
            assert!(columns[2][0].abs() < 1e-6);
            assert!(columns[2][1].abs() < 1e-6);
        }
        assert!(frame_transform([0, 128], 0.75).is_none());
        assert!(frame_transform([128, 0], 0.75).is_none());
    }

    #[test]
    fn examples_metadata_and_sources_are_complete_and_target_the_template() {
        let examples = examples_readout();
        assert_eq!(examples.len(), 6);
        assert_eq!(examples[0].id, "concentric-waves");
        assert_eq!(examples[5].id, "uv-map");
        for example in &examples {
            assert!(!example.title.is_empty(), "{} title", example.id);
            assert!(
                !example.description.is_empty(),
                "{} description",
                example.id
            );
            assert!(
                example
                    .source
                    .contains("@group(1) @binding(0) var<uniform> parameters: vec4f;"),
                "{} binding",
                example.id
            );
            assert!(
                example.source.contains("fn fragment_main"),
                "{} entry point",
                example.id
            );
            assert!(
                example.source.contains("parameters.x"),
                "{} split parameter",
                example.id
            );
        }
        assert!(example_source("missing").is_none());
        let json = serde_json::to_value(&examples).unwrap();
        assert_eq!(json[0]["id"], "concentric-waves");
        assert_eq!(json[0]["title"], "Concentric waves");
        assert!(json[0]["description"].as_str().unwrap().contains("phase"));
        assert!(
            json[0]["source"]
                .as_str()
                .unwrap()
                .contains("radius * 28.0")
        );
    }

    #[test]
    fn result_json_encodes_statuses_and_optional_location() {
        assert_eq!(
            result_json(&FragmentMaterialResult::Installed),
            r#"{"status":"installed"}"#
        );
        assert_eq!(
            result_json(&FragmentMaterialResult::Superseded),
            r#"{"status":"superseded"}"#
        );
        let value: serde_json::Value =
            serde_json::from_str(&result_json(&FragmentMaterialResult::Rejected(rejection())))
                .unwrap();
        assert_eq!(value["status"], "rejected");
        assert_eq!(
            value["diagnostic"]["code"],
            "FRAGMENT_MATERIAL_MODULE_ERROR"
        );
        assert_eq!(value["diagnostic"]["phase"], "module");
        assert_eq!(value["diagnostic"]["location"]["line"], 8);
        let no_location = FragmentMaterialDiagnostic {
            location: None,
            ..rejection()
        };
        let value: serde_json::Value =
            serde_json::from_str(&result_json(&FragmentMaterialResult::Rejected(no_location)))
                .unwrap();
        assert!(value["diagnostic"]["location"].is_null());
    }
}
