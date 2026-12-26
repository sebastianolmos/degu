//! Compare a per-pixel split with two texture-sampler pairs against a continuous linear blend.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use degu_gfx::{
    InputEvent, InputState, TextureAddress, TextureFilter, TextureImage, TexturePairParameters,
    TextureSampling, TextureSlot, TexturedMesh, TexturedVertex, Transform2d, View, ViewError,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    Split,
    Blend,
}

impl Mode {
    fn as_str(self) -> &'static str {
        match self {
            Self::Split => "split",
            Self::Blend => "blend",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Filter {
    Nearest,
    Linear,
}

impl Filter {
    fn as_str(self) -> &'static str {
        match self {
            Self::Nearest => "nearest",
            Self::Linear => "linear",
        }
    }

    fn from_linear(linear: bool) -> Self {
        if linear { Self::Linear } else { Self::Nearest }
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn toggled(self) -> Self {
        match self {
            Self::Nearest => Self::Linear,
            Self::Linear => Self::Nearest,
        }
    }

    fn sampling(self) -> TextureSampling {
        TextureSampling {
            address: TextureAddress::Clamp,
            filter: match self {
                Self::Nearest => TextureFilter::Nearest,
                Self::Linear => TextureFilter::Linear,
            },
        }
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Initial {
    mode: Mode,
    split: f64,
    blend: f64,
    filter_a: Filter,
    filter_b: Filter,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    background: [f64; 4],
    frame_factor: f64,
    positions: [[f32; 2]; 4],
    uv: [[f32; 2]; 4],
    indices: [u32; 6],
    initial: Initial,
}

impl Data {
    fn load() -> Self {
        serde_json::from_str(include_str!("../../../../shared/two-samplers.json"))
            .expect("bundled two samplers data")
    }

    fn mesh(&self) -> Result<TexturedMesh, ViewError> {
        TexturedMesh::from_parts(
            std::array::from_fn::<_, 4, _>(|index| TexturedVertex {
                position: self.positions[index],
                uv: self.uv[index],
            }),
            self.indices,
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct QuadLayout {
    left: u32,
    top: u32,
    width: u32,
    height: u32,
}

impl QuadLayout {
    fn new([width, height]: [u32; 2], factor: f64) -> Option<Self> {
        if width == 0 || height == 0 {
            return None;
        }
        let side = f64::from(width.min(height));
        let side = (side * factor).round().clamp(1.0, side) as u32;
        Some(Self {
            left: (width - side) / 2,
            top: (height - side) / 2,
            width: side,
            height: side,
        })
    }

    fn contains(self, [x, y]: [f64; 2]) -> bool {
        let right = f64::from(self.left + self.width);
        let bottom = f64::from(self.top + self.height);
        x >= f64::from(self.left) && x < right && y >= f64::from(self.top) && y < bottom
    }

    fn transform(self, [width, height]: [u32; 2]) -> Transform2d {
        let width = f64::from(width);
        let height = f64::from(height);
        let side = f64::from(self.width);
        let a = (side / width) as f32;
        let d = (f64::from(self.height) / height) as f32;
        let tx = ((2.0 * f64::from(self.left) + side - width) / width) as f32;
        let ty = ((height - 2.0 * f64::from(self.top) - f64::from(self.height)) / height) as f32;
        Transform2d::from_columns([[a, 0.0], [0.0, d], [tx, ty]])
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    mode: &'static str,
    split_column: u32,
    quad_width: u32,
    blend_weight: f64,
    filter_a: &'static str,
    filter_b: &'static str,
}

struct Scene {
    data: Data,
    input: InputState,
    layout: Option<QuadLayout>,
    mode: Mode,
    split_fraction: f64,
    blend_weight: f64,
    filter_a: Filter,
    filter_b: Filter,
    dragging: bool,
}

impl Scene {
    fn new(data: Data) -> Self {
        let initial = data.initial;
        Self {
            data,
            input: InputState::default(),
            layout: None,
            mode: initial.mode,
            split_fraction: initial.split,
            blend_weight: initial.blend,
            filter_a: initial.filter_a,
            filter_b: initial.filter_b,
            dragging: false,
        }
    }

    fn update_layout(&mut self, size: [u32; 2]) {
        let layout = QuadLayout::new(size, self.data.frame_factor);
        if layout != self.layout {
            self.layout = layout;
            self.dragging = false;
        }
    }

    fn process_input(&mut self) {
        for event in self.input.take_changes() {
            self.apply_input(event);
        }
    }

    fn apply_input(&mut self, event: InputEvent) {
        match event {
            InputEvent::Focus(false) | InputEvent::Cancel | InputEvent::PointerLeft => {
                self.dragging = false;
            }
            InputEvent::Primary {
                down: true,
                position,
            } => {
                if self.mode == Mode::Split
                    && let Some(layout) = self.layout
                    && layout.contains(position)
                {
                    self.dragging = true;
                    self.set_split_x(position[0]);
                }
            }
            InputEvent::Primary {
                down: false,
                position,
            } => {
                if self.dragging {
                    if self.mode == Mode::Split {
                        self.set_split_x(position[0]);
                    }
                    self.dragging = false;
                }
            }
            InputEvent::PointerMoved(position) if self.dragging && self.mode == Mode::Split => {
                self.set_split_x(position[0]);
            }
            _ => {}
        }
    }

    fn set_split_x(&mut self, x: f64) {
        let Some(layout) = self.layout else {
            return;
        };
        let left = f64::from(layout.left);
        let clamped = x.clamp(left, f64::from(layout.left + layout.width));
        self.split_fraction = (clamped - left) / f64::from(layout.width);
    }

    fn split_column(&self) -> u32 {
        self.layout.map_or(0, |layout| {
            (self.split_fraction.clamp(0.0, 1.0) * f64::from(layout.width)).round() as u32
        })
    }

    fn split_x(&self) -> u32 {
        self.layout
            .map_or(0, |layout| layout.left + self.split_column())
    }

    fn set_mode(&mut self, mode: Mode) {
        if self.mode != mode {
            self.mode = mode;
            self.dragging = false;
        }
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn toggle_mode(&mut self) {
        self.set_mode(match self.mode {
            Mode::Split => Mode::Blend,
            Mode::Blend => Mode::Split,
        });
    }

    fn set_split_column(&mut self, column: f64) -> bool {
        let Some(layout) = self.layout else {
            return false;
        };
        if !column.is_finite()
            || column.fract() != 0.0
            || column < 0.0
            || column > f64::from(layout.width)
        {
            return false;
        }
        self.split_fraction = column / f64::from(layout.width);
        true
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn nudge_split(&mut self, delta: i64) {
        let Some(layout) = self.layout else {
            return;
        };
        let current = i64::from(self.split_column());
        let next = (current + delta).clamp(0, i64::from(layout.width));
        self.set_split_column(next as f64);
    }

    fn set_blend_weight(&mut self, weight: f64) -> bool {
        if !weight.is_finite() || !(0.0..=1.0).contains(&weight) {
            return false;
        }
        self.blend_weight = if weight == 0.0 { 0.0 } else { weight };
        true
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn nudge_blend(&mut self, percentage_points: f64) {
        let percent = (self.blend_weight * 100.0 + percentage_points).clamp(0.0, 100.0);
        let percent = (percent * 1e9).round() / 1e9;
        self.set_blend_weight(percent / 100.0);
    }

    fn set_filter_a(&mut self, linear: bool) {
        self.filter_a = Filter::from_linear(linear);
    }

    fn set_filter_b(&mut self, linear: bool) {
        self.filter_b = Filter::from_linear(linear);
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn toggle_filter_a(&mut self) {
        self.set_filter_a(self.filter_a.toggled() == Filter::Linear);
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn toggle_filter_b(&mut self) {
        self.set_filter_b(self.filter_b.toggled() == Filter::Linear);
    }

    fn reset(&mut self) {
        let initial = self.data.initial;
        self.mode = initial.mode;
        self.split_fraction = initial.split;
        self.blend_weight = initial.blend;
        self.filter_a = initial.filter_a;
        self.filter_b = initial.filter_b;
        self.dragging = false;
    }

    fn parameters(&self) -> TexturePairParameters {
        match self.mode {
            Mode::Split => TexturePairParameters::Split { x: self.split_x() },
            Mode::Blend => TexturePairParameters::Blend {
                weight: self.blend_weight as f32,
            },
        }
    }

    fn readout(&self) -> Readout {
        Readout {
            mode: self.mode.as_str(),
            split_column: self.split_column(),
            quad_width: self.layout.map_or(0, |layout| layout.width),
            blend_weight: self.blend_weight,
            filter_a: self.filter_a.as_str(),
            filter_b: self.filter_b.as_str(),
        }
    }
}

struct Lesson {
    scene: Scene,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.background)?;
        let mesh = data.mesh()?;
        let image_a = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/two-samplers-a.png"
        ))?;
        let image_b = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/two-samplers-b.png"
        ))?;
        view.set_texture_pair_mesh(mesh, [image_a, image_b])?;
        Ok(Self {
            scene: Scene::new(data),
        })
    }

    fn prepare(&mut self, view: &mut View) -> Result<(), ViewError> {
        let size = view.drawable_size();
        self.scene.update_layout(size);
        self.scene.process_input();
        if let Some(layout) = self.scene.layout {
            view.set_transform_2d(layout.transform(size))?;
            view.set_texture_pair_sampling(TextureSlot::A, self.scene.filter_a.sampling());
            view.set_texture_pair_sampling(TextureSlot::B, self.scene.filter_b.sampling());
            view.set_texture_pair_parameters(self.scene.parameters())?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIZE: [u32; 2] = [256, 128];

    fn scene() -> Scene {
        let mut scene = Scene::new(Data::load());
        scene.input.push(InputEvent::Focus(true));
        scene.update_layout(SIZE);
        scene.process_input();
        scene
    }

    fn push(scene: &mut Scene, event: InputEvent) {
        scene.input.push(event);
        scene.process_input();
    }

    #[test]
    fn split_drag_follows_pointer_and_clamps_to_quad_edges() {
        let mut scene = scene();
        assert_eq!((scene.layout.unwrap().left, scene.split_column()), (80, 48));

        push(
            &mut scene,
            InputEvent::Primary {
                down: true,
                position: [100.0, 60.0],
            },
        );
        assert!(scene.dragging);
        assert_eq!((scene.split_column(), scene.split_x()), (20, 100));

        push(&mut scene, InputEvent::PointerMoved([150.0, 60.0]));
        assert_eq!((scene.split_column(), scene.split_x()), (70, 150));
        push(&mut scene, InputEvent::PointerMoved([260.0, 60.0]));
        assert_eq!((scene.split_column(), scene.split_x()), (96, 176));
        push(&mut scene, InputEvent::PointerMoved([-10.0, 60.0]));
        assert_eq!((scene.split_column(), scene.split_x()), (0, 80));
        push(&mut scene, InputEvent::PointerMoved([120.0, 60.0]));
        assert_eq!((scene.split_column(), scene.split_x()), (40, 120));
        push(
            &mut scene,
            InputEvent::Primary {
                down: false,
                position: [130.0, 60.0],
            },
        );
        assert!(!scene.dragging);
        assert_eq!((scene.split_column(), scene.split_x()), (50, 130));

        push(&mut scene, InputEvent::PointerMoved([160.0, 60.0]));
        assert_eq!(scene.split_column(), 50);
        push(
            &mut scene,
            InputEvent::Primary {
                down: true,
                position: [10.0, 60.0],
            },
        );
        assert!(!scene.dragging);
        push(&mut scene, InputEvent::PointerMoved([110.0, 60.0]));
        assert_eq!(scene.split_column(), 50);
    }

    #[test]
    fn focus_cancel_and_new_press_retain_split_until_a_fresh_gesture() {
        let mut scene = scene();
        push(
            &mut scene,
            InputEvent::Primary {
                down: true,
                position: [120.0, 60.0],
            },
        );
        push(&mut scene, InputEvent::PointerMoved([140.0, 60.0]));
        assert_eq!(scene.split_column(), 60);
        push(&mut scene, InputEvent::Focus(false));
        assert!(!scene.dragging);
        assert_eq!(scene.split_column(), 60);
        push(&mut scene, InputEvent::Focus(true));
        push(&mut scene, InputEvent::PointerMoved([160.0, 60.0]));
        assert_eq!(scene.split_column(), 60);

        push(
            &mut scene,
            InputEvent::Primary {
                down: true,
                position: [130.0, 60.0],
            },
        );
        push(&mut scene, InputEvent::PointerMoved([150.0, 60.0]));
        assert_eq!(scene.split_column(), 70);
        push(&mut scene, InputEvent::Cancel);
        assert!(!scene.dragging);
        assert_eq!(scene.split_column(), 70);
        push(&mut scene, InputEvent::PointerMoved([110.0, 60.0]));
        assert_eq!(scene.split_column(), 70);

        push(
            &mut scene,
            InputEvent::Primary {
                down: true,
                position: [110.0, 60.0],
            },
        );
        assert!(scene.dragging);
        assert_eq!(scene.split_column(), 30);
    }

    #[test]
    fn resize_preserves_the_normalized_split_and_ends_the_gesture() {
        let mut scene = scene();
        assert!(scene.set_split_column(56.0));
        scene.update_layout([384, 192]);
        let wide = scene.layout.unwrap();
        assert_eq!((wide.left, wide.top, wide.width), (120, 24, 144));
        assert_eq!((scene.split_column(), scene.split_x()), (84, 204));

        push(
            &mut scene,
            InputEvent::Primary {
                down: true,
                position: [150.0, 100.0],
            },
        );
        assert!(scene.dragging);
        assert_eq!(scene.split_column(), 30);
        scene.update_layout(SIZE);
        assert!(!scene.dragging);
        assert_eq!((scene.split_column(), scene.split_x()), (20, 100));
        push(&mut scene, InputEvent::PointerMoved([160.0, 60.0]));
        assert_eq!(scene.split_column(), 20);

        scene.update_layout([0, 128]);
        assert_eq!(scene.readout().quad_width, 0);
        assert_eq!(scene.readout().split_column, 0);
        scene.update_layout(SIZE);
        assert_eq!((scene.split_column(), scene.split_x()), (20, 100));
    }

    #[test]
    fn blend_weight_mode_filters_and_reset_keep_independent_state() {
        let mut scene = scene();
        assert_eq!(scene.readout().mode, "split");
        assert_eq!(scene.readout().split_column, 48);
        assert_eq!(scene.readout().blend_weight, 0.5);
        assert_eq!(scene.readout().filter_a, "nearest");
        assert_eq!(scene.readout().filter_b, "linear");
        assert!(scene.set_split_column(24.0));
        for invalid in [-1.0, 1.5, 97.0, f64::NAN, f64::INFINITY] {
            assert!(!scene.set_split_column(invalid));
            assert_eq!(scene.split_column(), 24);
        }

        scene.set_mode(Mode::Blend);
        assert!(scene.set_blend_weight(0.25));
        for invalid in [-0.01, 1.01, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert!(!scene.set_blend_weight(invalid));
            assert_eq!(scene.blend_weight, 0.25);
        }
        scene.nudge_blend(-1.0);
        assert_eq!(scene.blend_weight, 0.24);
        scene.nudge_blend(1.0);
        assert_eq!(scene.blend_weight, 0.25);
        assert!(scene.set_blend_weight(0.0));
        assert!(scene.set_blend_weight(1.0));

        scene.set_mode(Mode::Split);
        assert_eq!(scene.split_column(), 24);
        scene.nudge_split(1);
        assert_eq!(scene.split_column(), 25);
        scene.set_mode(Mode::Blend);
        assert_eq!(scene.blend_weight, 1.0);
        scene.set_filter_a(true);
        scene.set_filter_b(false);
        assert_eq!(
            (scene.readout().filter_a, scene.readout().filter_b),
            ("linear", "nearest")
        );
        scene.toggle_filter_a();
        scene.toggle_filter_b();
        assert_eq!(
            (scene.readout().filter_a, scene.readout().filter_b),
            ("nearest", "linear")
        );

        scene.set_mode(Mode::Split);
        scene.set_filter_a(true);
        assert!(scene.set_split_column(60.0));
        push(
            &mut scene,
            InputEvent::Primary {
                down: true,
                position: [150.0, 60.0],
            },
        );
        assert!(scene.dragging);
        scene.reset();
        assert!(!scene.dragging);
        assert_eq!(scene.readout().mode, "split");
        assert_eq!(scene.readout().split_column, 48);
        assert_eq!(scene.readout().blend_weight, 0.5);
        assert_eq!(scene.readout().filter_a, "nearest");
        assert_eq!(scene.readout().filter_b, "linear");
        assert_eq!(scene.parameters(), TexturePairParameters::Split { x: 128 });
        push(&mut scene, InputEvent::PointerMoved([90.0, 60.0]));
        assert_eq!(scene.split_column(), 48);
    }

    #[test]
    fn layout_frames_a_square_with_integer_edges_and_handles_odd_margins() {
        let layout = QuadLayout::new([161, 128], 0.75).unwrap();
        assert_eq!(
            (layout.left, layout.top, layout.width, layout.height),
            (32, 16, 96, 96)
        );
        let columns = layout.transform([161, 128]).to_columns();
        let map = |x: f32, y: f32| {
            [
                columns[0][0] * x + columns[2][0],
                columns[1][1] * y + columns[2][1],
            ]
        };
        let [left, top] = map(-1.0, 1.0);
        let [right, bottom] = map(1.0, -1.0);
        let pixel = |clip_x: f32, clip_y: f32, size: [u32; 2]| {
            [
                (clip_x + 1.0) * size[0] as f32 / 2.0,
                (1.0 - clip_y) * size[1] as f32 / 2.0,
            ]
        };
        let left_pixel = pixel(left, top, [161, 128]);
        let right_pixel = pixel(right, bottom, [161, 128]);
        assert!((left_pixel[0] - 32.0).abs() < 1e-4);
        assert!((left_pixel[1] - 16.0).abs() < 1e-4);
        assert!((right_pixel[0] - 128.0).abs() < 1e-4);
        assert!((right_pixel[1] - 112.0).abs() < 1e-4);
    }

    #[test]
    fn embedded_textures_are_opaque_32_pixel_patterns_with_distinct_markers() {
        let a = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/two-samplers-a.png"
        ))
        .unwrap();
        let b = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/two-samplers-b.png"
        ))
        .unwrap();
        assert_eq!(a.size(), [32, 32]);
        assert_eq!(b.size(), [32, 32]);
        assert!(
            a.rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .all(|pixel| pixel[3] == 255)
        );
        assert!(
            b.rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .all(|pixel| pixel[3] == 255)
        );
        assert_ne!(&a.rgba()[..4], &b.rgba()[..4]);
        assert_ne!(&a.rgba()[4 * 31..4 * 32], &b.rgba()[4 * 31..4 * 32]);
    }
}
