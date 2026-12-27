//! Recycle three landscape layers, interleave two actors and anchor indicators.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use std::f64::consts::TAU;

use degu_gfx::{
    Camera2d, CameraFrame2d, IndexedMesh, InputState, PixelRect, SceneNodeId, SceneTree2d,
    Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteImageId, StepMode, TextureFilter, TextureImage,
    TimeStepper, Transform2d, TriangleVertex, View, ViewError,
};
use serde::{Deserialize, Serialize};

const LAYER_COUNT: usize = 3;
const LAYER_COPIES: usize = 3;
const ACTOR_COUNT: usize = 2;
const FRAME_COUNT: usize = 6;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(super) enum Direction {
    Left,
    Right,
}

impl Direction {
    fn id(self) -> &'static str {
        match self {
            Self::Left => "left",
            Self::Right => "right",
        }
    }

    #[cfg(target_arch = "wasm32")]
    pub(super) fn parse(value: &str) -> Option<Self> {
        match value {
            "left" => Some(Self::Left),
            "right" => Some(Self::Right),
            _ => None,
        }
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn flip(self) -> Self {
        match self {
            Self::Left => Self::Right,
            Self::Right => Self::Left,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(super) enum CameraMode {
    Scene,
    Debug,
}

impl CameraMode {
    fn id(self) -> &'static str {
        match self {
            Self::Scene => "scene",
            Self::Debug => "debug",
        }
    }

    #[cfg(target_arch = "wasm32")]
    pub(super) fn parse(value: &str) -> Option<Self> {
        match value {
            "scene" => Some(Self::Scene),
            "debug" => Some(Self::Debug),
            _ => None,
        }
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn toggle(self) -> Self {
        match self {
            Self::Scene => Self::Debug,
            Self::Debug => Self::Scene,
        }
    }
}

#[derive(Clone, Copy, Deserialize)]
struct LayerData {
    speed: f64,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActorData {
    start_x: f64,
    feet_y: f64,
    amplitude: f64,
    period: f64,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AtlasData {
    columns: u32,
    rows: u32,
    cell: [u32; 2],
    draw_size: f64,
    sole_row: u32,
    fps: f64,
}

#[derive(Clone, Copy, Deserialize)]
struct IndicatorItem {
    color: [f32; 3],
    size: [f64; 2],
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Indicators {
    margin: f64,
    padding: f64,
    gap: f64,
    backdrop_color: [f32; 3],
    items: [IndicatorItem; LAYER_COUNT],
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Controls {
    speeds: [f64; 3],
    initial_speed: f64,
    initial_direction: Direction,
    initial_paused: bool,
    step_seconds: f64,
}

#[derive(Clone, Copy, Deserialize)]
struct Tile {
    width: f64,
    height: f64,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DebugCamera {
    initial_zoom: f64,
    min_zoom: f64,
    max_zoom: f64,
    zoom_per_step: f64,
    border_color: [f32; 3],
    border_width: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    background: [f64; 4],
    logical_size: [f64; 2],
    tile: Tile,
    layers: [LayerData; LAYER_COUNT],
    actors: [ActorData; ACTOR_COUNT],
    atlas: AtlasData,
    cells: [[u32; 2]; FRAME_COUNT],
    indicators: Indicators,
    controls: Controls,
    debug_camera: DebugCamera,
}

impl Data {
    fn load() -> Self {
        let data: Self =
            serde_json::from_str(include_str!("../../../../shared/scrolling-layers.json"))
                .expect("bundled scrolling layers data");
        assert!(
            data.logical_size
                .into_iter()
                .all(|axis| axis.is_finite() && axis > 0.0),
            "logical frame must be positive and finite"
        );
        assert!(
            data.tile.width.is_finite()
                && data.tile.width > 0.0
                && data.tile.height.is_finite()
                && data.tile.height > 0.0,
            "tile size must be positive and finite"
        );
        assert!(
            data.layers
                .iter()
                .all(|layer| layer.speed.is_finite() && layer.speed > 0.0),
            "layer speeds must be positive and finite"
        );
        assert!(
            data.actors.iter().all(|actor| {
                actor.start_x.is_finite()
                    && actor.feet_y.is_finite()
                    && actor.amplitude.is_finite()
                    && actor.period.is_finite()
                    && actor.period > 0.0
            }),
            "actor paths must be finite with a positive period"
        );
        assert!(
            data.atlas.columns > 0
                && data.atlas.rows > 0
                && data.atlas.cell[0] > 0
                && data.atlas.cell[1] > 0
                && data.atlas.draw_size.is_finite()
                && data.atlas.draw_size > 0.0
                && data.atlas.sole_row <= data.atlas.cell[1]
                && data.atlas.fps.is_finite()
                && data.atlas.fps > 0.0,
            "atlas geometry and cadence must be valid"
        );
        for cell in data.cells {
            assert!(
                cell[0] < data.atlas.columns && cell[1] < data.atlas.rows,
                "atlas cell is outside the declared grid"
            );
        }
        assert!(
            data.indicators.margin.is_finite()
                && data.indicators.margin >= 0.0
                && data.indicators.padding.is_finite()
                && data.indicators.padding >= 0.0
                && data.indicators.gap.is_finite()
                && data.indicators.gap >= 0.0
                && data.indicators.items.iter().all(|item| {
                    item.size[0].is_finite()
                        && item.size[0] > 0.0
                        && item.size[1].is_finite()
                        && item.size[1] > 0.0
                }),
            "indicator layout must be positive and finite"
        );
        assert!(
            data.controls
                .speeds
                .iter()
                .all(|speed| speed.is_finite() && *speed > 0.0)
                && data.controls.speeds.contains(&data.controls.initial_speed)
                && data.controls.step_seconds.is_finite()
                && data.controls.step_seconds > 0.0,
            "control speeds and step must be valid"
        );
        let debug = data.debug_camera;
        assert!(
            debug.min_zoom.is_finite()
                && debug.min_zoom > 0.0
                && debug.max_zoom.is_finite()
                && debug.max_zoom >= debug.min_zoom
                && debug.initial_zoom.is_finite()
                && (debug.min_zoom..=debug.max_zoom).contains(&debug.initial_zoom)
                && debug.zoom_per_step.is_finite()
                && debug.zoom_per_step > 1.0
                && debug.border_width.is_finite()
                && debug.border_width > 0.0,
            "debug camera zoom and border must be valid"
        );
        data
    }

    fn frame_region(&self, frame_index: usize) -> PixelRect {
        let [column, row] = self.cells[frame_index];
        let [width, height] = self.atlas.cell;
        PixelRect {
            origin: [column * width, row * height],
            size: [width, height],
        }
    }
}

struct Scene {
    data: Data,
    clock: TimeStepper,
    speed: f64,
    direction: Direction,
    paused: bool,
    phases: [f64; LAYER_COUNT],
    path_time: f64,
    frame_position: f64,
    discard_next: bool,
    camera: CameraMode,
    debug_zoom: f64,
}

impl Scene {
    fn new(data: Data) -> Self {
        let mut clock = TimeStepper::default();
        clock.set_mode(StepMode::Delta);
        let controls = data.controls;
        clock.set_paused(controls.initial_paused);
        let debug_zoom = data.debug_camera.initial_zoom;
        Self {
            data,
            clock,
            speed: controls.initial_speed,
            direction: controls.initial_direction,
            paused: controls.initial_paused,
            phases: [0.0; LAYER_COUNT],
            path_time: 0.0,
            frame_position: 0.0,
            discard_next: false,
            camera: CameraMode::Scene,
            debug_zoom,
        }
    }

    fn set_speed(&mut self, speed: f64) -> bool {
        if !speed.is_finite() || !self.data.controls.speeds.contains(&speed) || speed == self.speed
        {
            return false;
        }
        self.speed = speed;
        true
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn nudge_speed(&mut self, direction: i64) -> bool {
        let choices = self.data.controls.speeds;
        let Some(index) = choices.iter().position(|&speed| speed == self.speed) else {
            return false;
        };
        let next = (index as i64 + direction).clamp(0, choices.len() as i64 - 1) as usize;
        self.set_speed(choices[next])
    }

    fn set_direction(&mut self, direction: Direction) -> bool {
        if direction == self.direction {
            return false;
        }
        self.direction = direction;
        true
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn toggle_direction(&mut self) -> bool {
        self.set_direction(self.direction.flip())
    }

    fn set_paused(&mut self, paused: bool) -> bool {
        if paused == self.paused {
            return false;
        }
        self.paused = paused;
        self.clock.set_paused(paused);
        if !paused {
            self.discard_next = true;
        }
        true
    }

    fn step_frame(&mut self) -> bool {
        if !self.paused {
            return false;
        }
        let step = self.data.controls.step_seconds;
        self.simulate(step);
        true
    }

    fn set_camera(&mut self, camera: CameraMode) -> bool {
        if camera == self.camera {
            return false;
        }
        self.camera = camera;
        true
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn toggle_camera(&mut self) -> bool {
        self.set_camera(self.camera.toggle())
    }

    /// Steps zoom in the debug camera only. Positive wheel steps zoom in
    /// toward 1x and negative steps zoom out toward the declared minimum.
    fn zoom_by(&mut self, steps: f64) -> bool {
        if self.camera != CameraMode::Debug || !steps.is_finite() || steps == 0.0 {
            return false;
        }
        let debug = self.data.debug_camera;
        let zoom = (self.debug_zoom * debug.zoom_per_step.powf(steps))
            .clamp(debug.min_zoom, debug.max_zoom);
        if zoom == self.debug_zoom {
            return false;
        }
        self.debug_zoom = zoom;
        true
    }

    fn active_zoom(&self) -> f64 {
        match self.camera {
            CameraMode::Scene => 1.0,
            CameraMode::Debug => self.debug_zoom,
        }
    }

    fn reset(&mut self) {
        let controls = self.data.controls;
        self.clock.reset();
        self.clock.set_paused(controls.initial_paused);
        self.speed = controls.initial_speed;
        self.direction = controls.initial_direction;
        self.paused = controls.initial_paused;
        self.phases = [0.0; LAYER_COUNT];
        self.path_time = 0.0;
        self.frame_position = 0.0;
        self.discard_next = false;
        self.camera = CameraMode::Scene;
        self.debug_zoom = self.data.debug_camera.initial_zoom;
    }

    fn reset_timing(&mut self) {
        self.clock.reset();
        self.discard_next = true;
    }

    fn suspend(&mut self) {
        self.clock.reset();
        self.discard_next = true;
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn any_active(&self) -> bool {
        !self.paused
    }

    fn simulate(&mut self, delta: f64) {
        let sign = match self.direction {
            Direction::Left => 1.0,
            Direction::Right => -1.0,
        };
        let scaled = delta * self.speed;
        let period = self.data.tile.width;
        for (index, layer) in self.data.layers.iter().enumerate() {
            self.phases[index] =
                (self.phases[index] + sign * layer.speed * scaled).rem_euclid(period);
        }
        self.path_time += scaled;
        self.frame_position =
            (self.frame_position + delta * self.data.atlas.fps).rem_euclid(FRAME_COUNT as f64);
    }

    /// Advance from one shared host delta. Paused, invalid and discarded samples leave
    /// all phases, paths and frames untouched.
    fn advance(&mut self, elapsed: f64) {
        if self.paused {
            return;
        }
        let steps = self.clock.advance(elapsed);
        if self.discard_next {
            self.discard_next = false;
            return;
        }
        for _ in 0..steps.count {
            self.simulate(steps.seconds);
        }
    }

    fn frame_index(&self) -> usize {
        (self.frame_position.floor() as usize).min(FRAME_COUNT - 1)
    }

    fn actor_positions(&self) -> [[f64; 2]; ACTOR_COUNT] {
        let [logical_width, logical_height] = self.data.logical_size;
        let atlas = self.data.atlas;
        let cell_height = f64::from(atlas.cell[1]);
        let sole_units = atlas.draw_size * f64::from(atlas.sole_row) / cell_height;
        std::array::from_fn(|index| {
            let actor = self.data.actors[index];
            let offset = actor.amplitude * (TAU * self.path_time / actor.period).sin();
            let center_from_top = actor.feet_y - sole_units + atlas.draw_size * 0.5;
            [
                actor.start_x + offset - logical_width * 0.5,
                logical_height * 0.5 - center_from_top,
            ]
        })
    }

    fn readout(&self) -> Readout {
        Readout {
            speed: self.speed,
            speed_choices: self.data.controls.speeds,
            direction: self.direction.id(),
            paused: self.paused,
            phases: self.phases,
            layer_speeds: self.data.layers.map(|layer| layer.speed * self.speed),
            frame: self.frame_index() as u32 + 1,
            frame_count: FRAME_COUNT as u32,
            step_seconds: self.data.controls.step_seconds,
            camera: self.camera.id(),
            zoom: self.active_zoom(),
            copies: [LAYER_COPIES as u32; LAYER_COUNT],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    speed: f64,
    speed_choices: [f64; 3],
    direction: &'static str,
    paused: bool,
    phases: [f64; 3],
    layer_speeds: [f64; 3],
    frame: u32,
    frame_count: u32,
    step_seconds: f64,
    camera: &'static str,
    zoom: f64,
    copies: [u32; 3],
}

#[cfg(any(not(target_arch = "wasm32"), test))]
fn format_speed(speed: f64) -> String {
    format!("{speed}×")
}

struct Images {
    far: SpriteImageId,
    middle: SpriteImageId,
    near: SpriteImageId,
    indicator: SpriteImageId,
    atlas: SpriteImageId,
}

fn register_image(view: &mut View, bytes: &[u8]) -> Result<SpriteImageId, ViewError> {
    view.register_sprite_image(TextureImage::decode(bytes)?)
}

/// Return the three fixed pool tiles for one layer in drawable pixels. The
/// tiles cover the normal 480 x 270 camera and one extra tile ahead. Boundaries
/// are computed once and shared by adjacent copies, and both axes follow the
/// active camera projection so debug zoom never stretches the layer. The pool
/// wraps by phase instead of growing with the debug viewport.
fn layer_copies(
    phase: f64,
    tile_width: f64,
    tile_height: f64,
    frame: CameraFrame2d,
) -> Result<[[f64; 4]; LAYER_COPIES], ViewError> {
    let mut boundaries = [0.0; LAYER_COPIES + 1];
    for (slot, boundary) in boundaries.iter_mut().enumerate() {
        let k = slot as i64 - 1;
        *boundary = frame.world_to_pixel([k as f64 * tile_width - phase, 0.0])?[0];
    }
    let top = frame.world_to_pixel([0.0, tile_height * 0.5])?[1];
    let bottom = frame.world_to_pixel([0.0, -tile_height * 0.5])?[1];
    Ok(std::array::from_fn(|slot| {
        [boundaries[slot], top, boundaries[slot + 1], bottom]
    }))
}

fn pixel_rect_transform(
    [left, top, right, bottom]: [f64; 4],
    [width, height]: [u32; 2],
) -> Transform2d {
    let width = f64::from(width);
    let height = f64::from(height);
    let x0 = (2.0 * left / width - 1.0) as f32;
    let x1 = (2.0 * right / width - 1.0) as f32;
    let y_top = (1.0 - 2.0 * top / height) as f32;
    let y_bottom = (1.0 - 2.0 * bottom / height) as f32;
    Transform2d::from_columns([
        [x1 - x0, 0.0],
        [0.0, y_top - y_bottom],
        [(x0 + x1) * 0.5, (y_top + y_bottom) * 0.5],
    ])
}

/// Return the fixed backdrop and indicator rectangles in drawable pixels,
/// anchored to the reference camera's top-left corner.
fn indicator_pixel_rects(
    data: &Data,
    reference_origin: [f64; 2],
    pixels_per_unit: f64,
) -> Vec<[f64; 4]> {
    let indicators = &data.indicators;
    let content_width: f64 = indicators
        .items
        .iter()
        .map(|item| item.size[0])
        .sum::<f64>()
        + indicators.gap * (indicators.items.len() - 1) as f64;
    let content_height = indicators
        .items
        .iter()
        .map(|item| item.size[1])
        .fold(0.0_f64, f64::max);
    let backdrop_width = 2.0 * indicators.padding + content_width;
    let backdrop_height = 2.0 * indicators.padding + content_height;
    let left = reference_origin[0] + indicators.margin * pixels_per_unit;
    let top = reference_origin[1] + indicators.margin * pixels_per_unit;
    let mut rects = vec![[
        left,
        top,
        left + backdrop_width * pixels_per_unit,
        top + backdrop_height * pixels_per_unit,
    ]];
    let mut cursor = left + indicators.padding * pixels_per_unit;
    for item in &indicators.items {
        let width = item.size[0] * pixels_per_unit;
        let height = item.size[1] * pixels_per_unit;
        let item_top =
            top + (indicators.padding + (content_height - item.size[1]) * 0.5) * pixels_per_unit;
        rects.push([cursor, item_top, cursor + width, item_top + height]);
        cursor += width + indicators.gap * pixels_per_unit;
    }
    rects
}

fn push_layer_sprites(
    draws: &mut Vec<SpriteDraw2d>,
    phase: f64,
    image: SpriteImageId,
    data: &Data,
    frame: CameraFrame2d,
    drawable: [u32; 2],
) -> Result<(), ViewError> {
    for rect in layer_copies(phase, data.tile.width, data.tile.height, frame)? {
        let transform = pixel_rect_transform(rect, drawable);
        draws.push(SpriteDraw2d {
            sprite: Sprite2d {
                image,
                transform,
                tint: [1.0; 3],
                flip_x: false,
                alpha: SpriteAlpha::Blend,
                filter: TextureFilter::Nearest,
            },
            region: None,
        });
    }
    Ok(())
}

fn border_mesh(
    [left, top, right, bottom]: [f64; 4],
    [width, height]: [u32; 2],
    line_width: f64,
    color: [f32; 3],
) -> Result<IndexedMesh, ViewError> {
    let width = f64::from(width);
    let height = f64::from(height);
    let x0 = (2.0 * left / width - 1.0) as f32;
    let x1 = (2.0 * right / width - 1.0) as f32;
    let y_top = (1.0 - 2.0 * top / height) as f32;
    let y_bottom = (1.0 - 2.0 * bottom / height) as f32;
    let dx = (2.0 * line_width / width) as f32;
    let dy = (2.0 * line_width / height) as f32;
    let strips = [
        [x0, y_bottom, x0 + dx, y_top],
        [x1 - dx, y_bottom, x1, y_top],
        [x0, y_bottom, x1, y_bottom + dy],
        [x0, y_top - dy, x1, y_top],
    ];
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

struct Lesson {
    scene: Scene,
    images: Images,
    tree: SceneTree2d,
    actors: [SceneNodeId; ACTOR_COUNT],
    input: InputState,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.background)?;
        let far = register_image(
            view,
            include_bytes!("../../../../shared/textures/scrolling-layers-far.png"),
        )?;
        let middle = register_image(
            view,
            include_bytes!("../../../../shared/textures/scrolling-layers-middle.png"),
        )?;
        let near = register_image(
            view,
            include_bytes!("../../../../shared/textures/scrolling-layers-near.png"),
        )?;
        let indicator = register_image(
            view,
            include_bytes!("../../../../shared/textures/scrolling-layers-indicator.png"),
        )?;
        let atlas = register_image(
            view,
            include_bytes!("../../../../shared/textures/atlas-playback-degu.png"),
        )?;
        let mut tree = SceneTree2d::new();
        let group = tree.add_node(Transform2d::IDENTITY, None)?;
        let actors = [
            tree.add_node(Transform2d::IDENTITY, Some(group))?,
            tree.add_node(Transform2d::IDENTITY, Some(group))?,
        ];
        Ok(Self {
            scene: Scene::new(data),
            images: Images {
                far,
                middle,
                near,
                indicator,
                atlas,
            },
            tree,
            actors,
            input: InputState::default(),
        })
    }

    /// Consume wheel steps over the focused canvas while the debug camera is
    /// active. Returns false in the scene camera or when unfocused so the page
    /// keeps its normal scroll.
    fn wheel(&mut self, steps: f64) -> bool {
        self.input.take_changes();
        if !self.input.focused()
            || self.scene.camera != CameraMode::Debug
            || !steps.is_finite()
            || steps == 0.0
        {
            return false;
        }
        self.scene.zoom_by(steps);
        true
    }

    fn prepare(
        &mut self,
        view: &mut View,
        [width, height]: [u32; 2],
        elapsed: f64,
    ) -> Result<(), ViewError> {
        self.input.take_changes();
        if width == 0 || height == 0 {
            self.scene.suspend();
            return Ok(());
        }
        self.scene.advance(elapsed);
        let camera = Camera2d::new(
            self.scene.data.logical_size,
            [0.0; 2],
            self.scene.active_zoom(),
        )?;
        let Some(frame) = camera.frame([width, height])? else {
            self.scene.suspend();
            return Ok(());
        };
        let clip = frame.clip_rect();
        view.set_scene_clip(Some(clip))?;
        let positions = self.scene.actor_positions();
        for (index, node) in self.actors.iter().enumerate() {
            self.tree.set_local_transform(
                *node,
                Transform2d::from_translation([
                    positions[index][0] as f32,
                    positions[index][1] as f32,
                ]),
            )?;
        }
        let data = &self.scene.data;
        let drawable = [width, height];
        let draw_size = data.atlas.draw_size as f32;
        let local_sprite =
            Transform2d::from_columns([[draw_size, 0.0], [0.0, draw_size], [0.0, 0.0]]);
        let world_to_clip = frame.world_to_clip();
        let region = self.scene.data.frame_region(self.scene.frame_index());
        let actor_sprite = |draws: &mut Vec<SpriteDraw2d>, index: usize| -> Result<(), ViewError> {
            let world = self.tree.world_transform(self.actors[index])?;
            let transform = local_sprite.then(world).then(world_to_clip);
            draws.push(SpriteDraw2d {
                sprite: Sprite2d {
                    image: self.images.atlas,
                    transform,
                    tint: [1.0; 3],
                    flip_x: false,
                    alpha: SpriteAlpha::Blend,
                    filter: TextureFilter::Nearest,
                },
                region: Some(region),
            });
            Ok(())
        };

        let mut draws = Vec::with_capacity(16);
        push_layer_sprites(
            &mut draws,
            self.scene.phases[0],
            self.images.far,
            data,
            frame,
            drawable,
        )?;
        actor_sprite(&mut draws, 0)?;
        push_layer_sprites(
            &mut draws,
            self.scene.phases[1],
            self.images.middle,
            data,
            frame,
            drawable,
        )?;
        actor_sprite(&mut draws, 1)?;
        push_layer_sprites(
            &mut draws,
            self.scene.phases[2],
            self.images.near,
            data,
            frame,
            drawable,
        )?;
        let pixels_per_unit =
            frame.world_to_pixel([1.0, 0.0])?[0] - frame.world_to_pixel([0.0, 0.0])?[0];
        let debug = self.scene.camera == CameraMode::Debug;
        let reference_origin = if debug {
            let [logical_width, logical_height] = data.logical_size;
            let top_left = frame.world_to_pixel([-logical_width * 0.5, logical_height * 0.5])?;
            let bottom_right =
                frame.world_to_pixel([logical_width * 0.5, -logical_height * 0.5])?;
            view.set_guide_mesh(Some(border_mesh(
                [top_left[0], top_left[1], bottom_right[0], bottom_right[1]],
                drawable,
                data.debug_camera.border_width,
                data.debug_camera.border_color,
            )?));
            top_left
        } else {
            view.set_guide_mesh(None);
            [f64::from(clip.origin[0]), f64::from(clip.origin[1])]
        };
        let rects = indicator_pixel_rects(data, reference_origin, pixels_per_unit);
        for (index, rect) in rects.into_iter().enumerate() {
            let tint = if index == 0 {
                data.indicators.backdrop_color
            } else {
                data.indicators.items[index - 1].color
            };
            draws.push(SpriteDraw2d {
                sprite: Sprite2d {
                    image: self.images.indicator,
                    transform: pixel_rect_transform(rect, drawable),
                    tint,
                    flip_x: false,
                    alpha: SpriteAlpha::Blend,
                    filter: TextureFilter::Nearest,
                },
                region: None,
            });
        }
        view.set_sprite_draws(&draws)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene() -> Scene {
        Scene::new(Data::load())
    }

    fn near(actual: f64, expected: f64) {
        assert!((actual - expected).abs() < 1e-9, "{actual} != {expected}");
    }

    fn camera_frame(size: [u32; 2]) -> CameraFrame2d {
        camera_frame_zoom(size, 1.0)
    }

    fn camera_frame_zoom(size: [u32; 2], zoom: f64) -> CameraFrame2d {
        Camera2d::new(Data::load().logical_size, [0.0; 2], zoom)
            .unwrap()
            .frame(size)
            .unwrap()
            .unwrap()
    }

    #[test]
    fn embedded_images_match_the_declared_layout_and_repeat_without_seams() {
        let data = Data::load();
        assert_eq!(data.logical_size, [480.0, 270.0]);
        assert_eq!(data.tile.width, 240.0);
        assert_eq!(data.tile.height, 270.0);
        assert_eq!(data.layers.map(|layer| layer.speed), [12.0, 36.0, 72.0]);
        assert_eq!(data.atlas.cell, [32, 32]);
        assert_eq!(data.atlas.columns, 3);
        assert_eq!(data.atlas.rows, 2);
        assert_eq!(data.atlas.fps, 6.0);
        assert_eq!(data.atlas.draw_size, 64.0);
        assert_eq!(data.atlas.sole_row, 28);
        assert_eq!(data.debug_camera.initial_zoom, 0.5);
        assert_eq!(data.debug_camera.min_zoom, 0.25);
        assert_eq!(data.debug_camera.max_zoom, 1.0);
        assert_eq!(data.cells, [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]);
        for name in ["far", "middle", "near"] {
            let image = match name {
                "far" => TextureImage::decode(include_bytes!(
                    "../../../../shared/textures/scrolling-layers-far.png"
                )),
                "middle" => TextureImage::decode(include_bytes!(
                    "../../../../shared/textures/scrolling-layers-middle.png"
                )),
                _ => TextureImage::decode(include_bytes!(
                    "../../../../shared/textures/scrolling-layers-near.png"
                )),
            }
            .unwrap();
            assert_eq!(image.size(), [240, 270], "{name}");
            let pixels = image.rgba();
            let width = 240usize;
            let height = 270usize;
            let pixel = |x: usize, y: usize| {
                let offset = (y * width + x) * 4;
                &pixels[offset..offset + 4]
            };
            let mut max_difference = 0u8;
            for y in 0..height {
                let left = pixel(0, y);
                let right = pixel(width - 1, y);
                for channel in 0..4 {
                    max_difference = max_difference.max(left[channel].abs_diff(right[channel]));
                }
            }
            assert!(
                max_difference <= 8,
                "{name} seam has a visible jump of {max_difference}"
            );
            if name == "far" {
                assert!(
                    pixels
                        .as_chunks::<4>()
                        .0
                        .iter()
                        .all(|pixel| pixel[3] == 255)
                );
            } else {
                assert!(pixels.as_chunks::<4>().0.iter().any(|pixel| pixel[3] == 0));
                assert!(
                    pixels
                        .as_chunks::<4>()
                        .0
                        .iter()
                        .any(|pixel| pixel[3] == 255)
                );
            }
        }
        let indicator = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/scrolling-layers-indicator.png"
        ))
        .unwrap();
        assert_eq!(indicator.size(), [1, 1]);
        assert_eq!(indicator.rgba(), [255, 255, 255, 255]);
        let atlas = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/atlas-playback-degu.png"
        ))
        .unwrap();
        assert_eq!(atlas.size(), [96, 64]);
        assert!(
            atlas
                .rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .any(|pixel| pixel[3] == 0)
        );
    }

    #[test]
    fn initial_state_controls_validate_and_reset_restores_everything() {
        let mut scene = scene();
        let initial = scene.readout();
        assert_eq!(initial.speed, 1.0);
        assert_eq!(initial.speed_choices, [0.5, 1.0, 2.0]);
        assert_eq!(initial.direction, "left");
        assert!(!initial.paused);
        assert_eq!(initial.phases, [0.0; 3]);
        assert_eq!(initial.layer_speeds, [12.0, 36.0, 72.0]);
        assert_eq!(initial.frame, 1);
        assert_eq!(initial.frame_count, 6);
        near(initial.step_seconds, 1.0 / 60.0);
        assert_eq!(initial.camera, "scene");
        assert_eq!(initial.zoom, 1.0);
        assert_eq!(initial.copies, [3, 3, 3]);

        for invalid in [0.0, 0.25, 3.0, -1.0, f64::NAN, f64::INFINITY] {
            assert!(!scene.set_speed(invalid));
            assert_eq!(scene.readout(), initial);
        }
        assert!(!scene.set_speed(1.0));
        assert!(!scene.set_direction(Direction::Left));
        assert!(!scene.set_paused(false));
        assert!(!scene.step_frame());
        assert_eq!(scene.readout(), initial);

        assert!(scene.set_speed(2.0));
        assert!(scene.set_direction(Direction::Right));
        assert!(scene.set_paused(true));
        assert!(scene.step_frame());
        scene.reset();
        assert_eq!(scene.readout(), initial);
        scene.advance(0.1);
        let moved = scene.readout();
        near(moved.phases[0], 1.2);
        near(moved.phases[1], 3.6);
        near(moved.phases[2], 7.2);
    }

    #[test]
    fn speed_changes_preserve_phase_and_scale_scroll_without_changing_atlas_cadence() {
        let mut scene = scene();
        scene.advance(0.1);
        near(scene.phases[0], 1.2);
        near(scene.phases[1], 3.6);
        near(scene.phases[2], 7.2);
        near(scene.frame_position, 0.6);
        assert_eq!(scene.frame_index(), 0);
        let path = scene.path_time;
        near(path, 0.1);

        let held = scene.phases;
        assert!(scene.set_speed(2.0));
        assert_eq!(scene.phases, held);
        scene.advance(0.1);
        near(scene.phases[0] - held[0], 2.4);
        near(scene.phases[1] - held[1], 7.2);
        near(scene.phases[2] - held[2], 14.4);
        near(scene.path_time - path, 0.2);
        near(scene.frame_position, 1.2);

        let held = scene.phases;
        let path = scene.path_time;
        assert!(scene.set_speed(0.5));
        scene.advance(0.1);
        near(scene.phases[0] - held[0], 0.6);
        near(scene.phases[1] - held[1], 1.8);
        near(scene.phases[2] - held[2], 3.6);
        near(scene.path_time - path, 0.05);
        near(scene.frame_position, 1.8);
    }

    fn advance_period(scene: &mut Scene) {
        let sample = 240.0 / 72.0 / 100.0;
        for _ in 0..100 {
            scene.advance(sample);
        }
    }

    #[test]
    fn direction_reverses_scroll_and_wraps_with_euclidean_phases() {
        let mut scene = scene();
        assert!(scene.set_direction(Direction::Right));
        advance_period(&mut scene);
        near(scene.phases[2].min(240.0 - scene.phases[2]), 0.0);
        near(scene.phases[1], 120.0);
        near(scene.phases[0], 200.0);
        assert_eq!(scene.direction, Direction::Right);

        let mut scene = self::scene();
        advance_period(&mut scene);
        near(scene.phases[2].min(240.0 - scene.phases[2]), 0.0);
        near(scene.phases[1], 120.0);
        near(scene.phases[0], 40.0);
        scene.advance(0.1);
        near(scene.phases[2], 7.2);
        assert!(scene.toggle_direction());
        assert_eq!(scene.direction, Direction::Right);
        scene.advance(0.1);
        near(scene.phases[2], 0.0);
        scene.advance(0.1);
        near(scene.phases[2], 240.0 - 7.2);
    }

    #[test]
    fn pause_freezes_everything_and_step_advances_exactly_one_sixtieth() {
        let mut scene = scene();
        scene.advance(0.1);
        scene.advance(0.1);
        let held = (scene.phases, scene.path_time, scene.frame_position);
        assert!(scene.set_paused(true));
        scene.advance(5.0);
        assert_eq!(scene.phases, held.0);
        assert_eq!((scene.path_time, scene.frame_position), (held.1, held.2));
        assert_eq!(scene.readout().frame, 2);

        assert!(scene.step_frame());
        near(scene.phases[0], held.0[0] + 12.0 / 60.0);
        near(scene.phases[1], held.0[1] + 36.0 / 60.0);
        near(scene.phases[2], held.0[2] + 72.0 / 60.0);
        near(scene.path_time, held.1 + 1.0 / 60.0);
        near(scene.frame_position, 1.3);
        assert!(scene.paused);
        assert!(!scene.set_paused(true));

        assert!(scene.set_speed(2.0));
        assert!(scene.set_direction(Direction::Right));
        let before = (scene.phases, scene.path_time, scene.frame_position);
        assert!(scene.step_frame());
        near(scene.phases[0], before.0[0] - 24.0 / 60.0);
        near(scene.phases[1], before.0[1] - 72.0 / 60.0);
        near(scene.phases[2], before.0[2] - 144.0 / 60.0);
        near(scene.path_time - before.1, 2.0 / 60.0);
        near(scene.frame_position - before.2, 0.1);

        let held = (scene.phases, scene.path_time, scene.frame_position);
        assert!(scene.set_paused(false));
        scene.advance(10.0);
        assert_eq!(scene.phases, held.0);
        assert_eq!((scene.path_time, scene.frame_position), (held.1, held.2));
        scene.advance(0.1);
        assert_ne!(scene.phases, held.0);
        assert!(!scene.step_frame());
    }

    #[test]
    fn timing_reset_and_suspension_discard_the_next_elapsed_sample() {
        let mut scene = scene();
        scene.advance(0.1);
        let held = scene.phases;
        scene.reset_timing();
        scene.advance(10.0);
        assert_eq!(scene.phases, held);
        scene.advance(0.1);
        assert_ne!(scene.phases, held);

        let held = scene.phases;
        scene.suspend();
        scene.advance(10.0);
        assert_eq!(scene.phases, held);
        scene.advance(0.1);
        assert_ne!(scene.phases, held);

        let mut fresh = self::tests::scene();
        for invalid in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            fresh.advance(invalid);
            assert_eq!(fresh.phases, [0.0; 3]);
            assert_eq!(fresh.frame_position, 0.0);
        }
    }

    #[test]
    fn layer_pool_keeps_three_tiles_covering_the_normal_frame_without_stretch() {
        let data = Data::load();
        let tile_width = data.tile.width;
        let tile_height = data.tile.height;
        let logical = data.logical_size;
        for size in [[480, 270], [800, 300], [300, 600], [481, 271], [960, 540]] {
            for zoom in [1.0, 0.5, 0.25] {
                let frame = camera_frame_zoom(size, zoom);
                let ppu = frame.world_to_pixel([1.0, 0.0]).unwrap()[0]
                    - frame.world_to_pixel([0.0, 0.0]).unwrap()[0];
                let center = [f64::from(size[0]) * 0.5, f64::from(size[1]) * 0.5];
                let normal_left = center[0] - logical[0] * 0.5 * ppu;
                let normal_right = center[0] + logical[0] * 0.5 * ppu;
                let tile_top = center[1] - tile_height * 0.5 * ppu;
                let tile_bottom = center[1] + tile_height * 0.5 * ppu;
                for phase in [0.0, 0.25, 60.0, 120.0, 180.0, 239.5, 239.999] {
                    let copies = layer_copies(phase, tile_width, tile_height, frame).unwrap();
                    assert_eq!(copies.len(), LAYER_COPIES, "{size:?} {zoom} {phase}");
                    for (slot, rect) in copies.iter().enumerate() {
                        assert!(rect[2] > rect[0], "positive tile width");
                        near(rect[1], tile_top);
                        near(rect[3], tile_bottom);
                        if slot > 0 {
                            near(rect[0], copies[slot - 1][2]);
                        }
                    }
                    assert!(copies[0][0] <= normal_left + 1e-9);
                    assert!(copies[2][2] >= normal_right - 1e-9);
                }
            }
        }
        // Known pool at 480 x 270: at 0.5x the normal frame is [120, 67.5] to
        // [360, 202.5], with two covering tiles and one ahead.
        let frame = camera_frame_zoom([480, 270], 0.5);
        assert_eq!(
            layer_copies(0.0, tile_width, tile_height, frame).unwrap(),
            [
                [120.0, 67.5, 240.0, 202.5],
                [240.0, 67.5, 360.0, 202.5],
                [360.0, 67.5, 480.0, 202.5],
            ]
        );
        assert_eq!(
            layer_copies(120.0, tile_width, tile_height, frame).unwrap(),
            [
                [60.0, 67.5, 180.0, 202.5],
                [180.0, 67.5, 300.0, 202.5],
                [300.0, 67.5, 420.0, 202.5],
            ]
        );
        let almost = layer_copies(239.5, tile_width, tile_height, frame).unwrap();
        assert!(almost[0][0] < 1.0);
        assert!(almost[2][2] > 360.0);
        let wrapped = layer_copies(0.0, tile_width, tile_height, frame).unwrap();
        assert!(wrapped[0][0] > almost[0][0] + 100.0);
        assert!(wrapped[2][2] > almost[2][2] + 100.0);
    }

    #[test]
    fn indicators_stay_inside_the_clip_corner_and_scale_with_framing() {
        let data = Data::load();
        for size in [[480, 270], [800, 300], [300, 600], [481, 271]] {
            let frame = camera_frame(size);
            let clip = frame.clip_rect();
            let ppu = frame.world_to_pixel([1.0, 0.0]).unwrap()[0]
                - frame.world_to_pixel([0.0, 0.0]).unwrap()[0];
            let rects = indicator_pixel_rects(
                &data,
                [f64::from(clip.origin[0]), f64::from(clip.origin[1])],
                ppu,
            );
            assert_eq!(rects.len(), 4);
            let margin = data.indicators.margin * ppu;
            near(rects[0][0], f64::from(clip.origin[0]) + margin);
            near(rects[0][1], f64::from(clip.origin[1]) + margin);
            assert!(rects[0][2] <= f64::from(clip.origin[0] + clip.size[0]));
            assert!(rects[0][3] <= f64::from(clip.origin[1] + clip.size[1]));
            for pair in rects[1..].windows(2) {
                assert!(pair[0][2] <= pair[1][0] + 1e-9);
            }
            for rect in &rects[1..] {
                assert!(rect[0] >= rects[0][0] && rect[2] <= rects[0][2]);
                assert!(rect[1] >= rects[0][1] && rect[3] <= rects[0][3]);
            }
        }
    }

    #[test]
    fn actors_start_at_the_declared_positions_and_share_the_six_frame_cadence() {
        let mut scene = scene();
        let positions = scene.actor_positions();
        near(positions[0][0], 144.0 - 240.0);
        near(positions[0][1], 135.0 - 166.0 + 56.0 - 32.0);
        near(positions[1][0], 336.0 - 240.0);
        near(positions[1][1], 135.0 - 212.0 + 56.0 - 32.0);
        assert_eq!(scene.frame_index(), 0);
        scene.advance(0.1);
        scene.advance(0.1);
        assert_eq!(scene.frame_index(), 1);
        let moved = scene.actor_positions();
        assert!(moved[0][0] > positions[0][0]);
        assert!(moved[1][0] > positions[1][0]);
        scene.advance(0.1);
        assert_eq!(scene.frame_index(), 1);
        let later = scene.actor_positions();
        assert!(later[0][0] > moved[0][0]);
        assert!(later[1][0] > moved[1][0]);
        scene.set_paused(true);
        for _ in 0..4 {
            assert!(scene.step_frame());
        }
        near(scene.frame_position, 2.2);
        assert_eq!(scene.frame_index(), 2);
    }

    #[test]
    fn debug_camera_toggles_zooms_clamps_and_resets_without_touching_playback() {
        let mut scene = scene();
        let initial = scene.readout();
        assert!(!scene.zoom_by(-1.0), "scene camera ignores wheel zoom");
        assert!(scene.toggle_camera());
        let debug = scene.readout();
        assert_eq!(debug.camera, "debug");
        assert_eq!(debug.zoom, 0.5);
        assert_eq!(debug.copies, [3, 3, 3]);
        assert_eq!(debug.phases, initial.phases);
        assert_eq!(debug.paused, initial.paused);
        assert!(!scene.set_camera(CameraMode::Debug));

        scene.advance(0.1);
        let moved = scene.readout();
        assert!(scene.zoom_by(-1.0));
        let zoomed = scene.readout();
        assert!(zoomed.zoom < 0.5 && zoomed.zoom >= 0.25);
        assert_eq!(zoomed.copies, [3, 3, 3]);
        assert_eq!(zoomed.phases, moved.phases);
        for _ in 0..40 {
            scene.zoom_by(-10.0);
        }
        near(scene.readout().zoom, 0.25);
        assert!(!scene.zoom_by(-1.0));
        for _ in 0..40 {
            scene.zoom_by(10.0);
        }
        near(scene.readout().zoom, 1.0);
        assert!(!scene.zoom_by(1.0));
        assert!(!scene.zoom_by(f64::NAN));
        assert!(!scene.zoom_by(0.0));
        assert_eq!(scene.readout().copies, [3, 3, 3]);

        scene.set_paused(true);
        assert!(scene.toggle_camera());
        assert_eq!(scene.readout().camera, "scene");
        assert_eq!(scene.readout().zoom, 1.0);
        assert!(!scene.zoom_by(-1.0));
        assert!(scene.toggle_camera());
        near(scene.readout().zoom, 1.0);
        scene.reset();
        let reset = scene.readout();
        assert_eq!(reset, initial);
        assert!(scene.toggle_camera());
        assert_eq!(scene.readout().zoom, 0.5);
    }

    #[test]
    fn native_speed_nudges_and_direction_toggle_stay_within_choices() {
        let mut scene = scene();
        assert!(scene.nudge_speed(1));
        assert_eq!(scene.readout().speed, 2.0);
        assert!(!scene.nudge_speed(1));
        assert!(scene.nudge_speed(-1));
        assert_eq!(scene.readout().speed, 1.0);
        assert!(scene.nudge_speed(-1));
        assert_eq!(scene.readout().speed, 0.5);
        assert!(!scene.nudge_speed(-1));
        assert!(scene.toggle_direction());
        assert_eq!(scene.readout().direction, "right");
        assert!(scene.toggle_direction());
        assert_eq!(scene.readout().direction, "left");
        assert!(scene.any_active());
        scene.set_paused(true);
        assert!(!scene.any_active());
        assert_eq!(format_speed(0.5), "0.5×");
        assert_eq!(format_speed(1.0), "1×");
        assert_eq!(format_speed(2.0), "2×");
    }
}
