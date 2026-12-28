//! Desaturate a scrolling landscape, actor and HUD while a colored banner enters.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use std::f64::consts::TAU;

use degu_gfx::{
    Camera2d, CameraFrame2d, PixelRect, Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteGroup2d,
    SpriteImageId, StepMode, TextureFilter, TextureImage, TimeStepper, Transform2d, View,
    ViewError,
};
use serde::{Deserialize, Serialize};

const LAYER_COUNT: usize = 3;
const LAYER_COPIES: usize = 3;
const FRAME_COUNT: usize = 6;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChoiceRange {
    grayscale_min: u32,
    grayscale_max: u32,
    grayscale_step: u32,
    initial_grayscale: u32,
    initial_paused: bool,
}

impl ChoiceRange {
    fn accepts(self, value: u32) -> bool {
        (self.grayscale_min..=self.grayscale_max).contains(&value)
            && (value - self.grayscale_min).is_multiple_of(self.grayscale_step)
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn parse(self, value: f64) -> Option<u32> {
        if !value.is_finite()
            || value.fract() != 0.0
            || value < f64::from(self.grayscale_min)
            || value > f64::from(self.grayscale_max)
        {
            return None;
        }
        let value = value as u32;
        self.accepts(value).then_some(value)
    }
}

#[derive(Clone, Copy, Deserialize)]
struct StripeData {
    color: [f32; 3],
    center: [f64; 2],
    size: [f64; 2],
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BannerData {
    width: f64,
    height: f64,
    bottom_margin: f64,
    entry_seconds: f64,
    oscillation_amplitude: f64,
    oscillation_period_seconds: f64,
    backdrop_color: [f32; 3],
    stripes: [StripeData; 2],
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TransitionData {
    duration_seconds: f64,
    banner: BannerData,
    controls: ChoiceRange,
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
struct Tile {
    width: f64,
    height: f64,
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
struct LandscapeData {
    background: [f64; 4],
    logical_size: [f64; 2],
    tile: Tile,
    layers: [LayerData; LAYER_COUNT],
    actors: [ActorData; 2],
    atlas: AtlasData,
    cells: [[u32; 2]; FRAME_COUNT],
    indicators: Indicators,
}

impl LandscapeData {
    fn frame_region(&self, frame_index: usize) -> PixelRect {
        let [column, row] = self.cells[frame_index];
        let [width, height] = self.atlas.cell;
        PixelRect {
            origin: [column * width, row * height],
            size: [width, height],
        }
    }
}

#[derive(Clone, Copy)]
struct Data {
    transition: TransitionData,
    landscape: LandscapeData,
}

impl Data {
    fn load() -> Self {
        let transition: TransitionData =
            serde_json::from_str(include_str!("../../../../shared/grayscale-transition.json"))
                .expect("bundled grayscale transition data");
        let landscape: LandscapeData =
            serde_json::from_str(include_str!("../../../../shared/scrolling-layers.json"))
                .expect("bundled scrolling layers data");
        let data = Self {
            transition,
            landscape,
        };
        let transition = data.transition;
        let banner = transition.banner;
        let valid_rgb = |rgb: [f32; 3]| {
            rgb.into_iter()
                .all(|channel| channel.is_finite() && (0.0..=1.0).contains(&channel))
        };
        assert!(
            transition.duration_seconds.is_finite() && transition.duration_seconds > 0.0,
            "transition duration must be positive and finite"
        );
        assert!(
            banner.width.is_finite()
                && banner.width > 0.0
                && banner.height.is_finite()
                && banner.height > 0.0
                && banner.bottom_margin.is_finite()
                && banner.bottom_margin >= 0.0
                && banner.entry_seconds.is_finite()
                && banner.entry_seconds > 0.0
                && banner.entry_seconds <= transition.duration_seconds
                && banner.oscillation_amplitude.is_finite()
                && banner.oscillation_amplitude >= 0.0
                && banner.oscillation_period_seconds.is_finite()
                && banner.oscillation_period_seconds > 0.0,
            "banner geometry, entry and oscillation must be valid"
        );
        assert!(
            valid_rgb(banner.backdrop_color)
                && banner.stripes.iter().all(|stripe| {
                    valid_rgb(stripe.color)
                        && stripe.center.into_iter().all(f64::is_finite)
                        && stripe
                            .size
                            .into_iter()
                            .all(|extent| extent.is_finite() && extent > 0.0)
                }),
            "banner colors and stripes must be valid"
        );
        let controls = transition.controls;
        assert!(
            controls.grayscale_step > 0
                && controls.grayscale_min < controls.grayscale_max
                && controls.accepts(controls.grayscale_min)
                && controls.accepts(controls.grayscale_max)
                && controls.accepts(controls.initial_grayscale)
                && controls.initial_grayscale == controls.grayscale_min,
            "grayscale range and initial value must be valid"
        );

        let landscape = data.landscape;
        assert!(
            landscape
                .background
                .into_iter()
                .all(|channel| channel.is_finite() && (0.0..=1.0).contains(&channel)),
            "background must be finite RGBA in [0, 1]"
        );
        assert!(
            landscape
                .logical_size
                .into_iter()
                .all(|axis| axis.is_finite() && axis > 0.0),
            "logical frame must be positive and finite"
        );
        assert!(
            landscape.tile.width.is_finite()
                && landscape.tile.width > 0.0
                && landscape.tile.height.is_finite()
                && landscape.tile.height > 0.0,
            "tile size must be positive and finite"
        );
        assert!(
            landscape
                .layers
                .iter()
                .all(|layer| layer.speed.is_finite() && layer.speed > 0.0),
            "layer speeds must be positive and finite"
        );
        assert!(
            landscape.actors.iter().all(|actor| {
                actor.start_x.is_finite()
                    && actor.feet_y.is_finite()
                    && actor.amplitude.is_finite()
                    && actor.period.is_finite()
                    && actor.period > 0.0
            }),
            "actor paths must be finite with a positive period"
        );
        let atlas = landscape.atlas;
        assert!(
            atlas.columns > 0
                && atlas.rows > 0
                && atlas.cell[0] > 0
                && atlas.cell[1] > 0
                && atlas.draw_size.is_finite()
                && atlas.draw_size > 0.0
                && atlas.sole_row <= atlas.cell[1]
                && atlas.fps.is_finite()
                && atlas.fps > 0.0,
            "atlas geometry and cadence must be valid"
        );
        for cell in landscape.cells {
            assert!(
                cell[0] < atlas.columns && cell[1] < atlas.rows,
                "atlas cell is outside the declared grid"
            );
        }
        let indicators = landscape.indicators;
        assert!(
            indicators.margin.is_finite()
                && indicators.margin >= 0.0
                && indicators.padding.is_finite()
                && indicators.padding >= 0.0
                && indicators.gap.is_finite()
                && indicators.gap >= 0.0
                && valid_rgb(indicators.backdrop_color)
                && indicators.items.iter().all(|item| {
                    valid_rgb(item.color)
                        && item.size[0].is_finite()
                        && item.size[0] > 0.0
                        && item.size[1].is_finite()
                        && item.size[1] > 0.0
                }),
            "indicator layout and colors must be valid"
        );
        data
    }
}

struct Scene {
    data: Data,
    clock: TimeStepper,
    paused: bool,
    discard_next: bool,
    active: bool,
    transition_time: f64,
    completion_announced: bool,
    completions: u32,
    phases: [f64; LAYER_COUNT],
    path_time: f64,
    frame_position: f64,
}

impl Scene {
    fn new(data: Data) -> Self {
        let controls = data.transition.controls;
        let mut clock = TimeStepper::default();
        clock.set_mode(StepMode::Delta);
        clock.set_paused(controls.initial_paused);
        Self {
            data,
            clock,
            paused: controls.initial_paused,
            discard_next: false,
            active: false,
            transition_time: 0.0,
            completion_announced: false,
            completions: 0,
            phases: [0.0; LAYER_COUNT],
            path_time: 0.0,
            frame_position: 0.0,
        }
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn parse_grayscale(&self, value: f64) -> Option<u32> {
        self.data.transition.controls.parse(value)
    }

    fn grayscale_progress(&self) -> f64 {
        (self.transition_time / self.data.transition.duration_seconds).clamp(0.0, 1.0)
    }

    fn grayscale_factor(&self) -> f32 {
        self.grayscale_progress() as f32
    }

    fn grayscale_percent(&self) -> u32 {
        let controls = self.data.transition.controls;
        let span = f64::from(controls.grayscale_max - controls.grayscale_min);
        (f64::from(controls.grayscale_min) + self.grayscale_progress() * span).round() as u32
    }

    fn time_for_grayscale(&self, value: u32) -> f64 {
        let controls = self.data.transition.controls;
        let span = f64::from(controls.grayscale_max - controls.grayscale_min);
        (f64::from(value - controls.grayscale_min) / span) * self.data.transition.duration_seconds
    }

    fn set_grayscale(&mut self, value: u32) -> bool {
        let controls = self.data.transition.controls;
        if !controls.accepts(value) {
            return false;
        }
        let target = self.time_for_grayscale(value);
        let changed = !self.paused
            || !self.active
            || (self.transition_time - target).abs() > 1e-12
            || self.grayscale_percent() != value;
        self.paused = true;
        self.clock.set_paused(true);
        self.active = true;
        self.transition_time = target;
        self.completion_announced = value >= controls.grayscale_max;
        changed
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn nudge_grayscale(&mut self, delta: i64) -> bool {
        let controls = self.data.transition.controls;
        let current = i64::from(self.grayscale_percent());
        let next = (current + delta).clamp(
            i64::from(controls.grayscale_min),
            i64::from(controls.grayscale_max),
        ) as u32;
        if next == self.grayscale_percent() || !controls.accepts(next) {
            return false;
        }
        self.set_grayscale(next)
    }

    fn play_transition(&mut self) -> bool {
        let changed =
            !self.active || self.transition_time != 0.0 || self.completion_announced || self.paused;
        let was_paused = self.paused;
        self.active = true;
        self.transition_time = 0.0;
        self.completion_announced = false;
        if was_paused {
            self.paused = false;
            self.clock.set_paused(false);
            self.discard_next = true;
        }
        changed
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

    fn reset(&mut self) {
        let initial_paused = self.data.transition.controls.initial_paused;
        self.clock.reset();
        self.clock.set_paused(initial_paused);
        self.paused = initial_paused;
        self.discard_next = false;
        self.active = false;
        self.transition_time = 0.0;
        self.completion_announced = false;
        self.completions = 0;
        self.phases = [0.0; LAYER_COUNT];
        self.path_time = 0.0;
        self.frame_position = 0.0;
    }

    fn reset_timing(&mut self) {
        self.clock.reset();
        self.discard_next = true;
    }

    fn suspend(&mut self) {
        self.clock.reset();
        self.discard_next = true;
    }

    fn simulate(&mut self, delta: f64) {
        let landscape = &self.data.landscape;
        for (index, layer) in landscape.layers.iter().enumerate() {
            self.phases[index] =
                (self.phases[index] + layer.speed * delta).rem_euclid(landscape.tile.width);
        }
        self.path_time += delta;
        self.frame_position =
            (self.frame_position + delta * landscape.atlas.fps).rem_euclid(FRAME_COUNT as f64);
        if self.active {
            self.transition_time += delta;
            if !self.completion_announced
                && self.transition_time + 1e-9 >= self.data.transition.duration_seconds
            {
                self.completions = self.completions.saturating_add(1);
                self.completion_announced = true;
            }
        }
    }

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

    fn state(&self) -> &'static str {
        if self.paused {
            "paused"
        } else if !self.active {
            "ready"
        } else if self.transition_time + 1e-9 >= self.data.transition.duration_seconds {
            "complete"
        } else {
            "running"
        }
    }

    fn banner_center_y(&self) -> f64 {
        let [_, logical_height] = self.data.landscape.logical_size;
        let banner = self.data.transition.banner;
        let rest = -logical_height * 0.5 + banner.bottom_margin + banner.height * 0.5;
        let start = -logical_height * 0.5 - banner.height * 0.5;
        let elapsed = self.transition_time;
        if elapsed < banner.entry_seconds {
            let progress = (elapsed / banner.entry_seconds).clamp(0.0, 1.0);
            start + (rest - start) * progress
        } else {
            let phase = TAU * (elapsed - banner.entry_seconds) / banner.oscillation_period_seconds;
            rest + banner.oscillation_amplitude * phase.sin()
        }
    }

    fn actor_center(&self) -> [f64; 2] {
        let landscape = &self.data.landscape;
        let actor = landscape.actors[0];
        let [logical_width, logical_height] = landscape.logical_size;
        let cell_height = f64::from(landscape.atlas.cell[1]);
        let sole_units =
            landscape.atlas.draw_size * f64::from(landscape.atlas.sole_row) / cell_height;
        let offset = actor.amplitude * (TAU * self.path_time / actor.period).sin();
        let center_from_top = actor.feet_y - sole_units + landscape.atlas.draw_size * 0.5;
        [
            actor.start_x + offset - logical_width * 0.5,
            logical_height * 0.5 - center_from_top,
        ]
    }

    fn readout(&self) -> Readout {
        let controls = self.data.transition.controls;
        Readout {
            grayscale: self.grayscale_percent(),
            state: self.state(),
            paused: self.paused,
            completions: self.completions,
            duration_seconds: self.data.transition.duration_seconds,
            grayscale_min: controls.grayscale_min,
            grayscale_max: controls.grayscale_max,
            grayscale_step: controls.grayscale_step,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    grayscale: u32,
    state: &'static str,
    paused: bool,
    completions: u32,
    duration_seconds: f64,
    grayscale_min: u32,
    grayscale_max: u32,
    grayscale_step: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum ImageSlot {
    Far,
    Middle,
    Near,
    Indicator,
    Atlas,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct DrawPart {
    image: ImageSlot,
    transform: Transform2d,
    tint: [f32; 3],
    filter: TextureFilter,
    region: Option<PixelRect>,
}

struct Images {
    far: SpriteImageId,
    middle: SpriteImageId,
    near: SpriteImageId,
    indicator: SpriteImageId,
    atlas: SpriteImageId,
}

impl Images {
    fn get(&self, slot: ImageSlot) -> SpriteImageId {
        match slot {
            ImageSlot::Far => self.far,
            ImageSlot::Middle => self.middle,
            ImageSlot::Near => self.near,
            ImageSlot::Indicator => self.indicator,
            ImageSlot::Atlas => self.atlas,
        }
    }
}

fn register_image(view: &mut View, bytes: &[u8]) -> Result<SpriteImageId, ViewError> {
    view.register_sprite_image(TextureImage::decode(bytes)?)
}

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

fn indicator_pixel_rects(
    landscape: &LandscapeData,
    reference_origin: [f64; 2],
    pixels_per_unit: f64,
) -> Vec<[f64; 4]> {
    let indicators = &landscape.indicators;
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

fn banner_parts(
    banner: &BannerData,
    center_y: f64,
    clip: PixelRect,
    pixels_per_unit: f64,
) -> Vec<([f64; 4], [f32; 3])> {
    let frame_center_x = f64::from(clip.origin[0]) + f64::from(clip.size[0]) * 0.5;
    let frame_center_y = f64::from(clip.origin[1]) + f64::from(clip.size[1]) * 0.5;
    let banner_center_x = frame_center_x;
    let banner_center_y = frame_center_y - center_y * pixels_per_unit;
    let part = |center: [f64; 2], size: [f64; 2]| {
        let x = banner_center_x + center[0] * pixels_per_unit;
        let y = banner_center_y - center[1] * pixels_per_unit;
        let half_width = size[0] * pixels_per_unit * 0.5;
        let half_height = size[1] * pixels_per_unit * 0.5;
        [
            x - half_width,
            y - half_height,
            x + half_width,
            y + half_height,
        ]
    };
    let mut parts = vec![(
        part([0.0, 0.0], [banner.width, banner.height]),
        banner.backdrop_color,
    )];
    for stripe in &banner.stripes {
        parts.push((part(stripe.center, stripe.size), stripe.color));
    }
    parts
}

fn frame_parts(
    data: &Data,
    scene: &Scene,
    frame: CameraFrame2d,
    drawable: [u32; 2],
) -> Result<(Vec<DrawPart>, Vec<DrawPart>), ViewError> {
    let landscape = &data.landscape;
    let clip = frame.clip_rect();
    let pixels_per_unit =
        frame.world_to_pixel([1.0, 0.0])?[0] - frame.world_to_pixel([0.0, 0.0])?[0];
    let world_to_clip = frame.world_to_clip();
    let mut world = Vec::with_capacity(16);
    let push_layer =
        |world: &mut Vec<DrawPart>, phase: f64, image: ImageSlot| -> Result<(), ViewError> {
            for rect in layer_copies(phase, landscape.tile.width, landscape.tile.height, frame)? {
                world.push(DrawPart {
                    image,
                    transform: pixel_rect_transform(rect, drawable),
                    tint: [1.0; 3],
                    filter: TextureFilter::Nearest,
                    region: None,
                });
            }
            Ok(())
        };
    push_layer(&mut world, scene.phases[0], ImageSlot::Far)?;
    push_layer(&mut world, scene.phases[1], ImageSlot::Middle)?;
    let actor_center = scene.actor_center();
    let draw_size = landscape.atlas.draw_size as f32;
    let actor_local = Transform2d::from_columns([[draw_size, 0.0], [0.0, draw_size], [0.0, 0.0]]);
    let actor_transform = actor_local
        .then(Transform2d::from_translation([
            actor_center[0] as f32,
            actor_center[1] as f32,
        ]))
        .then(world_to_clip);
    world.push(DrawPart {
        image: ImageSlot::Atlas,
        transform: actor_transform,
        tint: [1.0; 3],
        filter: TextureFilter::Linear,
        region: Some(landscape.frame_region(scene.frame_index())),
    });
    push_layer(&mut world, scene.phases[2], ImageSlot::Near)?;
    let rects = indicator_pixel_rects(
        landscape,
        [f64::from(clip.origin[0]), f64::from(clip.origin[1])],
        pixels_per_unit,
    );
    for (index, rect) in rects.into_iter().enumerate() {
        let tint = if index == 0 {
            landscape.indicators.backdrop_color
        } else {
            landscape.indicators.items[index - 1].color
        };
        world.push(DrawPart {
            image: ImageSlot::Indicator,
            transform: pixel_rect_transform(rect, drawable),
            tint,
            filter: TextureFilter::Nearest,
            region: None,
        });
    }
    let banner = banner_parts(
        &data.transition.banner,
        scene.banner_center_y(),
        clip,
        pixels_per_unit,
    )
    .into_iter()
    .map(|(rect, tint)| DrawPart {
        image: ImageSlot::Indicator,
        transform: pixel_rect_transform(rect, drawable),
        tint,
        filter: TextureFilter::Nearest,
        region: None,
    })
    .collect();
    Ok((world, banner))
}

fn to_draws(parts: &[DrawPart], images: &Images) -> Vec<SpriteDraw2d> {
    parts
        .iter()
        .map(|part| SpriteDraw2d {
            sprite: Sprite2d {
                image: images.get(part.image),
                transform: part.transform,
                tint: part.tint,
                flip_x: false,
                alpha: SpriteAlpha::Blend,
                filter: part.filter,
            },
            region: part.region,
        })
        .collect()
}

struct Lesson {
    scene: Scene,
    images: Images,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.landscape.background)?;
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
        Ok(Self {
            scene: Scene::new(data),
            images: Images {
                far,
                middle,
                near,
                indicator,
                atlas,
            },
        })
    }

    fn prepare(
        &mut self,
        view: &mut View,
        [width, height]: [u32; 2],
        elapsed: f64,
    ) -> Result<(), ViewError> {
        if width == 0 || height == 0 {
            self.scene.suspend();
            return Ok(());
        }
        self.scene.advance(elapsed);
        let camera = Camera2d::new(self.scene.data.landscape.logical_size, [0.0; 2], 1.0)?;
        let Some(frame) = camera.frame([width, height])? else {
            self.scene.suspend();
            return Ok(());
        };
        view.set_scene_clip(Some(frame.clip_rect()))?;
        let (world, banner) = frame_parts(&self.scene.data, &self.scene, frame, [width, height])?;
        let world = to_draws(&world, &self.images);
        let banner = to_draws(&banner, &self.images);
        view.set_sprite_groups(&[
            SpriteGroup2d {
                draws: &world,
                grayscale: self.scene.grayscale_factor(),
            },
            SpriteGroup2d {
                draws: &banner,
                grayscale: 0.0,
            },
        ])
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

    fn advance_frames(scene: &mut Scene, seconds: f64) {
        let mut remaining = seconds;
        while remaining > 1e-12 {
            let step = remaining.min(0.1);
            scene.advance(step);
            remaining -= step;
        }
    }

    #[test]
    fn data_and_embedded_images_match_the_lesson_resources() {
        let data = Data::load();
        assert_eq!(data.transition.duration_seconds, 1.0);
        let banner = data.transition.banner;
        assert_eq!(banner.width, 192.0);
        assert_eq!(banner.height, 32.0);
        assert_eq!(banner.bottom_margin, 20.0);
        assert_eq!(banner.entry_seconds, 0.25);
        assert_eq!(banner.oscillation_amplitude, 4.0);
        assert_eq!(banner.oscillation_period_seconds, 1.0);
        assert_eq!(banner.stripes[0].color, [0.1, 0.82, 0.92]);
        assert_eq!(banner.stripes[1].color, [0.9, 0.18, 0.64]);
        let controls = data.transition.controls;
        assert_eq!(controls.grayscale_min, 0);
        assert_eq!(controls.grayscale_max, 100);
        assert_eq!(controls.grayscale_step, 1);
        assert_eq!(controls.initial_grayscale, 0);
        assert!(!controls.initial_paused);

        let landscape = data.landscape;
        assert_eq!(landscape.logical_size, [480.0, 270.0]);
        assert_eq!(landscape.tile.width, 240.0);
        assert_eq!(landscape.tile.height, 270.0);
        assert_eq!(
            landscape.layers.map(|layer| layer.speed),
            [12.0, 36.0, 72.0]
        );
        assert_eq!(landscape.actors[0].start_x, 144.0);
        assert_eq!(landscape.actors[0].feet_y, 166.0);
        assert_eq!(landscape.actors[0].amplitude, 32.0);
        assert_eq!(landscape.actors[0].period, 8.0);
        assert_eq!(landscape.atlas.cell, [32, 32]);
        assert_eq!(landscape.atlas.columns, 3);
        assert_eq!(landscape.atlas.rows, 2);
        assert_eq!(landscape.atlas.fps, 6.0);
        assert_eq!(landscape.atlas.draw_size, 64.0);
        assert_eq!(landscape.atlas.sole_row, 28);
        assert_eq!(
            landscape.cells,
            [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]
        );

        for bytes in [
            include_bytes!("../../../../shared/textures/scrolling-layers-far.png").as_slice(),
            include_bytes!("../../../../shared/textures/scrolling-layers-middle.png").as_slice(),
            include_bytes!("../../../../shared/textures/scrolling-layers-near.png").as_slice(),
        ] {
            let image = TextureImage::decode(bytes).unwrap();
            assert_eq!(image.size(), [240, 270]);
            if image.rgba()[3] == 255 {
                assert!(
                    image
                        .rgba()
                        .as_chunks::<4>()
                        .0
                        .iter()
                        .all(|pixel| pixel[3] == 255)
                );
            } else {
                assert!(
                    image
                        .rgba()
                        .as_chunks::<4>()
                        .0
                        .iter()
                        .any(|pixel| pixel[3] == 0)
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
    fn initial_world_moves_while_transition_waits_at_zero() {
        let mut scene = scene();
        let initial = scene.readout();
        assert_eq!(initial.grayscale, 0);
        assert_eq!(initial.state, "ready");
        assert!(!initial.paused);
        assert_eq!(initial.completions, 0);
        near(initial.duration_seconds, 1.0);
        assert_eq!(initial.grayscale_min, 0);
        assert_eq!(initial.grayscale_max, 100);
        assert_eq!(initial.grayscale_step, 1);
        near(scene.banner_center_y(), -151.0);

        for invalid in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            scene.advance(invalid);
            assert_eq!(scene.readout(), initial);
        }
        scene.advance(0.1);
        near(scene.phases[0], 1.2);
        near(scene.phases[1], 3.6);
        near(scene.phases[2], 7.2);
        near(scene.path_time, 0.1);
        near(scene.frame_position, 0.6);
        assert_eq!(scene.readout(), initial);
        near(scene.banner_center_y(), -151.0);
        assert_eq!(scene.frame_index(), 0);
    }

    #[test]
    fn playback_reaches_25_50_100_percent_and_keeps_banner_oscillating() {
        let mut scene = scene();
        scene.advance(0.1);
        let phases = scene.phases;
        let frame = scene.frame_position;
        assert!(scene.play_transition());
        assert_eq!(scene.readout().state, "running");
        assert_eq!(scene.readout().grayscale, 0);
        assert_eq!(scene.phases, phases);
        near(scene.frame_position, frame);

        advance_frames(&mut scene, 0.25);
        assert_eq!(scene.readout().grayscale, 25);
        assert_eq!(scene.readout().state, "running");
        near(f64::from(scene.grayscale_factor()), 0.25);
        near(scene.banner_center_y(), -99.0);

        advance_frames(&mut scene, 0.25);
        assert_eq!(scene.readout().grayscale, 50);
        near(f64::from(scene.grayscale_factor()), 0.5);
        near(scene.banner_center_y(), -95.0);

        advance_frames(&mut scene, 0.5);
        assert_eq!(scene.readout().grayscale, 100);
        assert_eq!(scene.readout().state, "complete");
        assert_eq!(scene.readout().completions, 1);
        near(f64::from(scene.grayscale_factor()), 1.0);
        near(scene.banner_center_y(), -103.0);

        let completed_pose = scene.banner_center_y();
        advance_frames(&mut scene, 0.25);
        assert_eq!(scene.readout().grayscale, 100);
        assert_eq!(scene.readout().completions, 1);
        near(f64::from(scene.grayscale_factor()), 1.0);
        assert!((scene.banner_center_y() - completed_pose).abs() > 1.0);
        advance_frames(&mut scene, 0.75);
        near(scene.banner_center_y(), completed_pose);
        assert_eq!(scene.readout().completions, 1);

        let before = scene.readout();
        scene.advance(0.5);
        assert_eq!(scene.readout().grayscale, 100);
        assert_eq!(scene.readout().completions, before.completions);
        near(scene.transition_time, 2.1);
    }

    #[test]
    fn pause_edit_resume_repeat_and_reset_preserve_state() {
        let mut scene = scene();
        assert!(scene.play_transition());
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 10);
        assert!(scene.set_paused(true));
        let held = scene.phases;
        scene.advance(0.5);
        assert_eq!(scene.readout().grayscale, 10);
        assert_eq!(scene.phases, held);
        assert_eq!(scene.readout().state, "paused");
        assert!(scene.set_paused(false));
        assert_eq!(scene.readout().state, "running");
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 10, "resume discards one sample");
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 20);

        for invalid in [-1.0, 101.0, 50.5, f64::NAN, f64::INFINITY] {
            assert_eq!(scene.parse_grayscale(invalid), None);
        }
        assert_eq!(scene.parse_grayscale(0.0), Some(0));
        assert_eq!(scene.parse_grayscale(100.0), Some(100));
        assert!(scene.set_grayscale(50));
        assert!(scene.readout().paused);
        assert_eq!(scene.readout().grayscale, 50);
        assert_eq!(scene.readout().state, "paused");
        near(scene.banner_center_y(), -95.0);
        let world_phase = scene.phases;
        scene.advance(0.5);
        assert_eq!(scene.phases, world_phase);

        assert!(scene.set_paused(false));
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 50);
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 60);
        assert_ne!(scene.phases, world_phase);

        assert!(scene.set_grayscale(0));
        assert_eq!(scene.readout().grayscale, 0);
        assert!(scene.readout().paused);
        near(scene.banner_center_y(), -151.0);
        assert!(scene.set_grayscale(100));
        assert_eq!(scene.readout().grayscale, 100);
        assert_eq!(scene.readout().state, "paused");
        assert_eq!(scene.readout().completions, 0);
        near(scene.banner_center_y(), -103.0);
        assert!(scene.set_paused(false));
        assert_eq!(scene.readout().state, "complete");
        assert_eq!(scene.readout().completions, 0);

        let phase = scene.phases;
        assert!(scene.play_transition());
        assert_eq!(scene.readout().grayscale, 0);
        assert_eq!(scene.readout().state, "running");
        assert_eq!(scene.phases, phase);
        near(scene.banner_center_y(), -151.0);
        assert!(scene.nudge_grayscale(1));
        assert_eq!(scene.readout().grayscale, 1);
        assert!(scene.nudge_grayscale(-1));
        assert_eq!(scene.readout().grayscale, 0);
        assert!(!scene.nudge_grayscale(-1));
        assert!(scene.nudge_grayscale(100));
        assert_eq!(scene.readout().grayscale, 100);
        assert!(!scene.nudge_grayscale(1));

        scene.reset();
        let reset = scene.readout();
        assert_eq!(reset.grayscale, 0);
        assert_eq!(reset.state, "ready");
        assert!(!reset.paused);
        assert_eq!(reset.completions, 0);
        assert_eq!(scene.phases, [0.0; 3]);
        near(scene.path_time, 0.0);
        near(scene.frame_position, 0.0);
        near(scene.banner_center_y(), -151.0);
        scene.advance(0.1);
        near(scene.phases[0], 1.2);
        assert_eq!(scene.readout().grayscale, 0);

        assert!(scene.play_transition());
        scene.advance(0.1);
        scene.reset_timing();
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 10);
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 20);
        scene.advance(0.1);
        assert_eq!(scene.readout().grayscale, 30);
    }

    #[test]
    fn decoded_frame_parts_keep_groups_order_seams_clip_and_anchors() {
        let data = Data::load();
        let scene = scene();
        let sizes = [[480, 270], [800, 270], [270, 960], [481, 271], [300, 200]];
        for [width, height] in sizes {
            let frame = Camera2d::new(data.landscape.logical_size, [0.0; 2], 1.0)
                .unwrap()
                .frame([width, height])
                .unwrap()
                .unwrap();
            let clip = frame.clip_rect();
            let (world, banner) = frame_parts(&data, &scene, frame, [width, height]).unwrap();
            assert_eq!(world.len(), 14);
            assert_eq!(banner.len(), 3);
            let slots: Vec<_> = world.iter().map(|part| part.image).collect();
            assert_eq!(
                &slots[..10],
                &[
                    ImageSlot::Far,
                    ImageSlot::Far,
                    ImageSlot::Far,
                    ImageSlot::Middle,
                    ImageSlot::Middle,
                    ImageSlot::Middle,
                    ImageSlot::Atlas,
                    ImageSlot::Near,
                    ImageSlot::Near,
                    ImageSlot::Near,
                ]
            );
            assert!(slots[10..].iter().all(|slot| *slot == ImageSlot::Indicator));
            assert!(banner.iter().all(|part| part.image == ImageSlot::Indicator));
            assert_eq!(world[6].filter, TextureFilter::Linear);
            assert_eq!(world[6].region, Some(data.landscape.frame_region(0)));
            assert!(
                world[..6]
                    .iter()
                    .all(|part| part.filter == TextureFilter::Nearest)
            );
            assert!(
                world[7..]
                    .iter()
                    .all(|part| part.filter == TextureFilter::Nearest)
            );

            let pixel_rect = |transform: Transform2d| {
                let [[sx, _], [_, sy], [tx, ty]] = transform.to_columns();
                [
                    (tx - sx * 0.5 + 1.0) * width as f32 / 2.0,
                    (1.0 - ty - sy * 0.5) * height as f32 / 2.0,
                    (tx + sx * 0.5 + 1.0) * width as f32 / 2.0,
                    (1.0 - ty + sy * 0.5) * height as f32 / 2.0,
                ]
            };
            let ppu = frame.world_to_pixel([1.0, 0.0]).unwrap()[0]
                - frame.world_to_pixel([0.0, 0.0]).unwrap()[0];
            for start in [0, 3, 7] {
                let copies = &world[start..start + 3];
                let rects: Vec<_> = copies
                    .iter()
                    .map(|part| pixel_rect(part.transform))
                    .collect();
                for pair in rects.windows(2) {
                    assert!((pair[0][2] - pair[1][0]).abs() < 0.05);
                }
                for rect in &rects {
                    let top = height as f64 * 0.5 - data.landscape.tile.height * ppu * 0.5;
                    let bottom = height as f64 * 0.5 + data.landscape.tile.height * ppu * 0.5;
                    assert!((f64::from(rect[1]) - top).abs() < 0.5);
                    assert!((f64::from(rect[3]) - bottom).abs() < 0.5);
                }
                assert!(f64::from(rects[0][0]) <= f64::from(clip.origin[0]) + 0.05);
                assert!(f64::from(rects[2][2]) >= f64::from(clip.origin[0] + clip.size[0]) - 0.05);
            }
            let indicators = &world[10..];
            let backdrop = pixel_rect(indicators[0].transform);
            let expected_left = clip.origin[0] as f64 + data.landscape.indicators.margin * ppu;
            let expected_top = clip.origin[1] as f64 + data.landscape.indicators.margin * ppu;
            assert!((f64::from(backdrop[0]) - expected_left).abs() < 0.5);
            assert!((f64::from(backdrop[1]) - expected_top).abs() < 0.5);
            assert_eq!(indicators[0].tint, data.landscape.indicators.backdrop_color);
            assert_eq!(indicators[1].tint, data.landscape.indicators.items[0].color);

            let banner_rects: Vec<_> = banner
                .iter()
                .map(|part| pixel_rect(part.transform))
                .collect();
            let backdrop = banner_rects[0];
            let background_center_x = clip.origin[0] as f32 + clip.size[0] as f32 * 0.5;
            let frame_bottom = (clip.origin[1] + clip.size[1]) as f32;
            assert!((f32::midpoint(backdrop[0], backdrop[2]) - background_center_x).abs() < 1.0);
            let expected_height = data.transition.banner.height as f32 * ppu as f32;
            assert!(
                (backdrop[1] - frame_bottom).abs() < 0.5
                    && (backdrop[3] - (frame_bottom + expected_height)).abs() < 0.5,
                "banner below frame"
            );
            assert_eq!(banner[0].tint, data.transition.banner.backdrop_color);
            assert_eq!(banner[1].tint, data.transition.banner.stripes[0].color);
            assert_eq!(banner[2].tint, data.transition.banner.stripes[1].color);
        }
    }
}
