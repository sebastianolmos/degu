//! Play six-frame sprite clips from atlas regions or separate images.

#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use degu_gfx::{
    PixelRect, Sprite2d, SpriteAlpha, SpriteDraw2d, SpriteImageId, StepMode, TextureFilter,
    TextureImage, TimeStepper, Transform2d, View, ViewError,
};
use serde::{Deserialize, Serialize};

const FRAME_COUNT: usize = 6;
const SPRITE_COUNT: usize = 2;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
enum Source {
    DeguAtlas,
    SproutAtlas,
    DeguSeparate,
}

impl Source {
    fn id(self) -> &'static str {
        match self {
            Self::DeguAtlas => "degu-atlas",
            Self::SproutAtlas => "sprout-atlas",
            Self::DeguSeparate => "degu-separate",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::DeguAtlas => "Degu atlas",
            Self::SproutAtlas => "Sprout atlas",
            Self::DeguSeparate => "Degu separate frames",
        }
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn next(self) -> Self {
        match self {
            Self::DeguAtlas => Self::SproutAtlas,
            Self::SproutAtlas => Self::DeguSeparate,
            Self::DeguSeparate => Self::DeguAtlas,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
enum Mode {
    Loop,
    Once,
}

impl Mode {
    fn id(self) -> &'static str {
        match self {
            Self::Loop => "loop",
            Self::Once => "once",
        }
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn next(self) -> Self {
        match self {
            Self::Loop => Self::Once,
            Self::Once => Self::Loop,
        }
    }
}

#[derive(Clone, Copy, Deserialize)]
struct FpsRange {
    min: u32,
    max: u32,
    step: u32,
}

#[derive(Clone, Copy, Deserialize)]
struct Grid {
    columns: u32,
    rows: u32,
    cell: [u32; 2],
}

#[derive(Clone, Copy, Deserialize)]
struct Initial {
    sources: [Source; SPRITE_COUNT],
    fps: [u32; SPRITE_COUNT],
    modes: [Mode; SPRITE_COUNT],
    paused: [bool; SPRITE_COUNT],
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Data {
    background: [f64; 4],
    board: f64,
    sprite_size: [f32; 2],
    centers: [f32; SPRITE_COUNT],
    grid: Grid,
    cells: [[u32; 2]; FRAME_COUNT],
    fps: FpsRange,
    initial: Initial,
}

impl Data {
    fn load() -> Self {
        let data: Self =
            serde_json::from_str(include_str!("../../../../shared/atlas-playback.json"))
                .expect("bundled atlas playback data");
        assert_eq!(data.cells.len(), FRAME_COUNT);
        for cell in data.cells {
            assert!(
                cell[0] < data.grid.columns && cell[1] < data.grid.rows,
                "atlas cell is outside the declared grid"
            );
        }
        data
    }

    fn frame_region(&self, frame: usize) -> [u32; 4] {
        let [column, row] = self.cells[frame];
        let [width, height] = self.grid.cell;
        [column * width, row * height, width, height]
    }
}

struct Playback {
    source: Source,
    fps: u32,
    mode: Mode,
    paused: bool,
    position: f64,
    completions: u32,
    skip_next: bool,
}

impl Playback {
    fn new(source: Source, fps: u32, mode: Mode, paused: bool) -> Self {
        Self {
            source,
            fps,
            mode,
            paused,
            position: 0.0,
            completions: 0,
            skip_next: true,
        }
    }

    fn frame_index(&self) -> usize {
        (self.position.floor() as usize).min(FRAME_COUNT - 1)
    }

    fn completed(&self) -> bool {
        self.mode == Mode::Once && self.position >= FRAME_COUNT as f64
    }

    fn status(&self) -> &'static str {
        if self.completed() {
            "completed"
        } else if self.paused {
            "paused"
        } else {
            "running"
        }
    }

    fn reset_run(&mut self) {
        self.position = 0.0;
        self.completions = 0;
        self.skip_next = true;
    }

    /// Advance one host sample in frame units. Returns true when this sample
    /// completes a Once run for the first time.
    fn advance(&mut self, seconds: f64) -> bool {
        let delta = seconds * f64::from(self.fps);
        if !delta.is_finite() || delta <= 0.0 {
            return false;
        }
        match self.mode {
            Mode::Loop => {
                self.position = (self.position + delta).rem_euclid(FRAME_COUNT as f64);
                false
            }
            Mode::Once => {
                if self.completions > 0 || self.position >= FRAME_COUNT as f64 {
                    self.position = FRAME_COUNT as f64;
                    return false;
                }
                let remaining = FRAME_COUNT as f64 - self.position;
                if delta + 1.0e-12 >= remaining {
                    self.position = FRAME_COUNT as f64;
                    self.completions = 1;
                    true
                } else {
                    self.position += delta;
                    false
                }
            }
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct SpriteReadout {
    source: &'static str,
    source_label: &'static str,
    region: Option<[u32; 4]>,
    frame: u32,
    frame_count: u32,
    fps: u32,
    mode: &'static str,
    paused: bool,
    status: &'static str,
    completions: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Readout {
    sprites: [SpriteReadout; SPRITE_COUNT],
    fps_min: u32,
    fps_max: u32,
    fps_step: u32,
}

struct Scene {
    data: Data,
    clock: TimeStepper,
    sprites: [Playback; SPRITE_COUNT],
}

impl Scene {
    fn new(data: Data) -> Self {
        let mut clock = TimeStepper::default();
        clock.set_mode(StepMode::Delta);
        let initial = data.initial;
        let sprites = std::array::from_fn(|index| {
            Playback::new(
                initial.sources[index],
                initial.fps[index],
                initial.modes[index],
                initial.paused[index],
            )
        });
        Self {
            data,
            clock,
            sprites,
        }
    }

    fn sprite_mut(&mut self, sprite: usize) -> Option<&mut Playback> {
        self.sprites.get_mut(sprite)
    }

    fn set_source(&mut self, sprite: usize, source: Source) -> bool {
        let Some(playback) = self.sprite_mut(sprite) else {
            return false;
        };
        if playback.source == source {
            return false;
        }
        playback.source = source;
        playback.reset_run();
        true
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn set_fps(&mut self, sprite: usize, fps: u32) -> bool {
        if !(self.data.fps.min..=self.data.fps.max).contains(&fps) {
            return false;
        }
        let Some(playback) = self.sprite_mut(sprite) else {
            return false;
        };
        playback.fps = fps;
        true
    }

    #[cfg(any(target_arch = "wasm32", test))]
    fn set_fps_value(&mut self, sprite: usize, value: f64) -> bool {
        if !value.is_finite()
            || value.fract() != 0.0
            || value < f64::from(self.data.fps.min)
            || value > f64::from(self.data.fps.max)
        {
            return false;
        }
        self.set_fps(sprite, value as u32)
    }

    fn set_mode(&mut self, sprite: usize, mode: Mode) -> bool {
        let Some(playback) = self.sprite_mut(sprite) else {
            return false;
        };
        if playback.mode == mode {
            return false;
        }
        playback.mode = mode;
        playback.reset_run();
        true
    }

    fn set_paused(&mut self, sprite: usize, paused: bool) -> bool {
        let Some(playback) = self.sprite_mut(sprite) else {
            return false;
        };
        if playback.paused == paused {
            return false;
        }
        playback.paused = paused;
        if !paused {
            playback.skip_next = true;
        }
        true
    }

    fn restart(&mut self, sprite: usize) -> bool {
        let Some(playback) = self.sprite_mut(sprite) else {
            return false;
        };
        playback.reset_run();
        true
    }

    fn reset(&mut self) {
        self.clock.reset();
        let initial = self.data.initial;
        for (index, playback) in self.sprites.iter_mut().enumerate() {
            *playback = Playback::new(
                initial.sources[index],
                initial.fps[index],
                initial.modes[index],
                initial.paused[index],
            );
        }
    }

    fn reset_timing(&mut self) {
        self.clock.reset();
        for playback in &mut self.sprites {
            playback.skip_next = true;
        }
    }

    fn suspend(&mut self) {
        for playback in &mut self.sprites {
            playback.skip_next = true;
        }
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn nudge_fps(&mut self, sprite: usize, direction: i64) {
        let min = i64::from(self.data.fps.min);
        let max = i64::from(self.data.fps.max);
        let Some(playback) = self.sprite_mut(sprite) else {
            return;
        };
        let current = i64::from(playback.fps);
        playback.fps = (current + direction).clamp(min, max) as u32;
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn cycle_source(&mut self, sprite: usize) -> bool {
        let Some(playback) = self.sprites.get(sprite) else {
            return false;
        };
        let next = playback.source.next();
        self.set_source(sprite, next)
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn toggle_mode(&mut self, sprite: usize) -> bool {
        let Some(playback) = self.sprites.get(sprite) else {
            return false;
        };
        let next = playback.mode.next();
        self.set_mode(sprite, next)
    }

    #[cfg(any(not(target_arch = "wasm32"), test))]
    fn any_active(&self) -> bool {
        self.sprites
            .iter()
            .any(|playback| !playback.paused && !playback.completed())
    }

    /// Advance both sprites from one shared host delta. A sprite that just
    /// started or resumed omits its first sample so an interval from the
    /// previous state does not jump it forward.
    fn advance(&mut self, elapsed: f64) -> Vec<usize> {
        let steps = self.clock.advance(elapsed);
        let mut completed = Vec::new();
        for (index, playback) in self.sprites.iter_mut().enumerate() {
            if std::mem::take(&mut playback.skip_next) || playback.paused {
                continue;
            }
            for _ in 0..steps.count {
                if playback.advance(steps.seconds) {
                    completed.push(index);
                }
            }
        }
        completed
    }

    fn region(&self, source: Source, frame_index: usize) -> Option<[u32; 4]> {
        match source {
            Source::DeguAtlas | Source::SproutAtlas => Some(self.data.frame_region(frame_index)),
            Source::DeguSeparate => None,
        }
    }

    fn readout(&self) -> Readout {
        let sprites = std::array::from_fn(|index| {
            let playback = &self.sprites[index];
            let frame_index = playback.frame_index();
            SpriteReadout {
                source: playback.source.id(),
                source_label: playback.source.label(),
                region: self.region(playback.source, frame_index),
                frame: frame_index as u32 + 1,
                frame_count: FRAME_COUNT as u32,
                fps: playback.fps,
                mode: playback.mode.id(),
                paused: playback.paused,
                status: playback.status(),
                completions: playback.completions,
            }
        });
        Readout {
            sprites,
            fps_min: self.data.fps.min,
            fps_max: self.data.fps.max,
            fps_step: self.data.fps.step,
        }
    }
}

struct Images {
    degu_atlas: SpriteImageId,
    sprout_atlas: SpriteImageId,
    separate: [SpriteImageId; FRAME_COUNT],
}

fn register_image(view: &mut View, bytes: &[u8]) -> Result<SpriteImageId, ViewError> {
    view.register_sprite_image(TextureImage::decode(bytes)?)
}

struct Lesson {
    scene: Scene,
    images: Images,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = Data::load();
        view.set_clear_color(data.background)?;
        let degu_atlas = register_image(
            view,
            include_bytes!("../../../../shared/textures/atlas-playback-degu.png"),
        )?;
        let sprout_atlas = register_image(
            view,
            include_bytes!("../../../../shared/textures/atlas-playback-sprout.png"),
        )?;
        let separate = [
            register_image(
                view,
                include_bytes!("../../../../shared/textures/atlas-playback-degu-01.png"),
            )?,
            register_image(
                view,
                include_bytes!("../../../../shared/textures/atlas-playback-degu-02.png"),
            )?,
            register_image(
                view,
                include_bytes!("../../../../shared/textures/atlas-playback-degu-03.png"),
            )?,
            register_image(
                view,
                include_bytes!("../../../../shared/textures/atlas-playback-degu-04.png"),
            )?,
            register_image(
                view,
                include_bytes!("../../../../shared/textures/atlas-playback-degu-05.png"),
            )?,
            register_image(
                view,
                include_bytes!("../../../../shared/textures/atlas-playback-degu-06.png"),
            )?,
        ];
        Ok(Self {
            scene: Scene::new(data),
            images: Images {
                degu_atlas,
                sprout_atlas,
                separate,
            },
        })
    }

    fn prepare(
        &mut self,
        view: &mut View,
        [width, height]: [u32; 2],
        elapsed: f64,
    ) -> Result<Vec<usize>, ViewError> {
        if width == 0 || height == 0 {
            self.scene.suspend();
            return Ok(Vec::new());
        }
        let completed = self.scene.advance(elapsed);
        let scene = &self.scene;
        let data = &scene.data;
        let scale = 2.0 * width.min(height) as f32 / data.board as f32;
        let fit = Transform2d::from_columns([
            [scale / width as f32, 0.0],
            [0.0, scale / height as f32],
            [0.0, 0.0],
        ]);
        let [sprite_width, sprite_height] = data.sprite_size;
        let draws: [SpriteDraw2d; SPRITE_COUNT] = std::array::from_fn(|index| {
            let playback = &scene.sprites[index];
            let frame_index = playback.frame_index();
            let (image, region) = match playback.source {
                Source::DeguAtlas => (
                    self.images.degu_atlas,
                    scene.region(playback.source, frame_index),
                ),
                Source::SproutAtlas => (
                    self.images.sprout_atlas,
                    scene.region(playback.source, frame_index),
                ),
                Source::DeguSeparate => (self.images.separate[frame_index], None),
            };
            let region = region.map(|[x, y, region_width, region_height]| PixelRect {
                origin: [x, y],
                size: [region_width, region_height],
            });
            let transform = Transform2d::from_columns([
                [sprite_width, 0.0],
                [0.0, sprite_height],
                [data.centers[index], 0.0],
            ])
            .then(fit);
            SpriteDraw2d {
                sprite: Sprite2d {
                    image,
                    transform,
                    tint: [1.0; 3],
                    flip_x: false,
                    alpha: SpriteAlpha::Blend,
                    filter: TextureFilter::Nearest,
                },
                region,
            }
        });
        view.set_sprite_draws(&draws)?;
        Ok(completed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene() -> Scene {
        Scene::new(Data::load())
    }

    fn consume_initial_skip(scene: &mut Scene) {
        assert!(scene.advance(0.0).is_empty());
    }

    fn near(actual: f64, expected: f64) {
        assert!((actual - expected).abs() < 1e-9, "{actual} != {expected}");
    }

    #[test]
    fn embedded_images_match_the_grid_and_separate_frames_match_atlas_cells() {
        let data = Data::load();
        assert_eq!(data.grid.cell, [32, 32]);
        assert_eq!(data.cells, [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]);
        let degu = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/atlas-playback-degu.png"
        ))
        .unwrap();
        let sprout = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/atlas-playback-sprout.png"
        ))
        .unwrap();
        assert_eq!(degu.size(), [96, 64]);
        assert_eq!(sprout.size(), [96, 64]);
        let degu_pixels = degu.rgba();
        let sprout_pixels = sprout.rgba();
        assert!(
            degu_pixels
                .as_chunks::<4>()
                .0
                .iter()
                .any(|pixel| pixel[3] == 0)
        );
        assert!(
            sprout_pixels
                .as_chunks::<4>()
                .0
                .iter()
                .any(|pixel| pixel[3] == 0)
        );
        let mut degu_cells = std::collections::BTreeSet::new();
        let mut sprout_cells = std::collections::BTreeSet::new();
        for frame in 0..FRAME_COUNT {
            let [x, y, width, height] = data.frame_region(frame);
            let mut degu_cell = Vec::with_capacity(width as usize * height as usize * 4);
            let mut sprout_cell = Vec::with_capacity(width as usize * height as usize * 4);
            for row in y..y + height {
                for column in x..x + width {
                    let offset = ((row * 96 + column) * 4) as usize;
                    degu_cell.extend_from_slice(&degu_pixels[offset..offset + 4]);
                    sprout_cell.extend_from_slice(&sprout_pixels[offset..offset + 4]);
                }
            }
            degu_cells.insert(degu_cell.clone());
            sprout_cells.insert(sprout_cell);
            let separate = TextureImage::decode(match frame {
                0 => include_bytes!("../../../../shared/textures/atlas-playback-degu-01.png")
                    .as_slice(),
                1 => include_bytes!("../../../../shared/textures/atlas-playback-degu-02.png")
                    .as_slice(),
                2 => include_bytes!("../../../../shared/textures/atlas-playback-degu-03.png")
                    .as_slice(),
                3 => include_bytes!("../../../../shared/textures/atlas-playback-degu-04.png")
                    .as_slice(),
                4 => include_bytes!("../../../../shared/textures/atlas-playback-degu-05.png")
                    .as_slice(),
                _ => include_bytes!("../../../../shared/textures/atlas-playback-degu-06.png")
                    .as_slice(),
            })
            .unwrap();
            assert_eq!(separate.size(), [32, 32]);
            assert_eq!(separate.rgba(), degu_cell.as_slice());
        }
        assert_eq!(degu_cells.len(), FRAME_COUNT);
        assert_eq!(sprout_cells.len(), FRAME_COUNT);
    }

    #[test]
    fn initial_state_matches_data_and_distinguishes_region_from_full_png() {
        let scene = scene();
        let readout = scene.readout();
        assert_eq!(readout.fps_min, 1);
        assert_eq!(readout.fps_max, 12);
        assert_eq!(readout.fps_step, 1);
        for (index, sprite) in readout.sprites.iter().enumerate() {
            assert_eq!(sprite.source, "degu-atlas");
            assert_eq!(sprite.source_label, "Degu atlas");
            assert_eq!(sprite.region, Some([0, 0, 32, 32]));
            assert_eq!(sprite.frame, 1);
            assert_eq!(sprite.frame_count, 6);
            assert_eq!(sprite.fps, [4, 8][index]);
            assert_eq!(sprite.mode, "loop");
            assert!(!sprite.paused);
            assert_eq!(sprite.status, "running");
            assert_eq!(sprite.completions, 0);
        }
        let mut scene = scene;
        assert!(scene.set_source(1, Source::DeguSeparate));
        let separate = scene.readout();
        assert_eq!(separate.sprites[1].source, "degu-separate");
        assert_eq!(separate.sprites[1].region, None);
        assert_eq!(separate.sprites[0].region, Some([0, 0, 32, 32]));
        assert!(scene.set_source(1, Source::SproutAtlas));
        assert_eq!(scene.readout().sprites[1].region, Some([0, 0, 32, 32]));
    }

    #[test]
    fn loop_advances_both_rates_wraps_without_completion_and_preserves_remainder() {
        let mut scene = scene();
        consume_initial_skip(&mut scene);
        for invalid in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert!(scene.advance(invalid).is_empty());
            assert_eq!(scene.readout().sprites[0].frame, 1);
            assert_eq!(scene.readout().sprites[1].frame, 1);
        }
        for _ in 0..3 {
            assert!(scene.advance(0.1).is_empty());
        }
        near(scene.sprites[0].position, 1.2);
        near(scene.sprites[1].position, 2.4);
        assert_eq!(scene.readout().sprites[0].frame, 2);
        assert_eq!(scene.readout().sprites[1].frame, 3);

        let mut scene = super::tests::scene();
        consume_initial_skip(&mut scene);
        assert!(scene.set_fps(0, 10));
        scene.sprites[0].position = 5.5;
        assert!(scene.advance(0.1).is_empty());
        near(scene.sprites[0].position, 0.5);
        assert_eq!(scene.readout().sprites[0].frame, 1);
        assert_eq!(scene.readout().sprites[0].completions, 0);
    }

    #[test]
    fn fps_changes_keep_frame_and_fractional_progress_without_changing_other_sprite() {
        let mut scene = scene();
        consume_initial_skip(&mut scene);
        scene.advance(0.1);
        near(scene.sprites[0].position, 0.4);
        near(scene.sprites[1].position, 0.8);
        let other = scene.sprites[1].position;
        assert!(scene.set_fps(0, 8));
        near(scene.sprites[0].position, 0.4);
        near(scene.sprites[1].position, other);
        for invalid in [0, 13, u32::MAX] {
            assert!(!scene.set_fps(0, invalid));
            assert_eq!(scene.readout().sprites[0].fps, 8);
        }
        assert!(!scene.set_fps(2, 4));
        for invalid in [0.0, 13.0, 1.5, f64::NAN, f64::INFINITY] {
            assert!(!scene.set_fps_value(0, invalid));
            assert_eq!(scene.readout().sprites[0].fps, 8);
        }
        scene.advance(0.05);
        near(scene.sprites[0].position, 0.8);
        assert_eq!(scene.readout().sprites[0].frame, 1);
        near(scene.sprites[1].position, 1.2);
        assert_eq!(scene.readout().sprites[1].frame, 2);
        assert!(scene.set_fps(0, 4));
        scene.advance(0.05);
        near(scene.sprites[0].position, 1.0);
        assert_eq!(scene.readout().sprites[0].frame, 2);
    }

    #[test]
    fn independent_pause_and_resume_preserve_progress_and_skip_one_delta() {
        let mut scene = scene();
        consume_initial_skip(&mut scene);
        scene.advance(0.1);
        let held = (scene.sprites[0].position, scene.sprites[0].frame_index());
        assert!(scene.set_paused(0, true));
        let other = scene.sprites[1].position;
        scene.advance(0.1);
        assert_eq!(
            (scene.sprites[0].position, scene.sprites[0].frame_index()),
            held
        );
        assert!(scene.sprites[1].position > other);
        assert_eq!(scene.readout().sprites[0].status, "paused");
        assert_eq!(scene.readout().sprites[1].status, "running");

        assert!(scene.set_paused(0, false));
        scene.advance(5.0);
        assert_eq!(scene.sprites[0].position, held.0);
        let other_after = scene.sprites[1].position;
        scene.advance(0.05);
        near(scene.sprites[0].position, held.0 + 0.2);
        assert!(scene.sprites[1].position > other_after);
        assert!(!scene.set_paused(0, false));
        assert!(!scene.set_paused(2, true));
    }

    #[test]
    fn once_completes_at_the_end_of_six_intervals_and_stays_once() {
        let mut scene = scene();
        consume_initial_skip(&mut scene);
        assert!(scene.set_fps(0, 10));
        assert!(scene.set_mode(0, Mode::Once));
        consume_initial_skip(&mut scene);
        for _ in 0..5 {
            assert!(scene.advance(0.1).is_empty());
        }
        let readout = scene.readout();
        assert_eq!(readout.sprites[0].frame, 6);
        assert_eq!(readout.sprites[0].completions, 0);
        assert_eq!(readout.sprites[0].status, "running");
        assert!(scene.advance(0.025).is_empty());
        assert_eq!(scene.readout().sprites[0].frame, 6);
        assert!(scene.advance(0.05).is_empty());
        assert_eq!(scene.readout().sprites[0].frame, 6);
        assert_eq!(scene.readout().sprites[0].completions, 0);
        assert_eq!(scene.advance(0.025), vec![0]);
        let completed = scene.readout();
        assert_eq!(completed.sprites[0].frame, 6);
        assert_eq!(completed.sprites[0].completions, 1);
        assert_eq!(completed.sprites[0].status, "completed");
        assert!(scene.advance(2.0).is_empty());
        assert_eq!(scene.readout().sprites[0].frame, 6);
        assert_eq!(scene.readout().sprites[0].completions, 1);

        assert!(scene.restart(0));
        assert_eq!(scene.readout().sprites[0].frame, 1);
        assert_eq!(scene.readout().sprites[0].completions, 0);
        assert_eq!(scene.readout().sprites[0].status, "running");
        consume_initial_skip(&mut scene);
        let mut events = 0;
        for _ in 0..6 {
            events += scene.advance(0.1).len();
        }
        assert_eq!(events, 1);
        assert_eq!(scene.readout().sprites[0].completions, 1);
    }

    #[test]
    fn source_mode_restart_and_reset_preserve_or_restore_the_contract() {
        let mut scene = scene();
        consume_initial_skip(&mut scene);
        assert!(scene.set_paused(0, true));
        assert!(scene.set_fps(0, 6));
        assert!(scene.set_source(0, Source::SproutAtlas));
        let changed = scene.readout();
        assert_eq!(changed.sprites[0].source, "sprout-atlas");
        assert_eq!(changed.sprites[0].frame, 1);
        assert_eq!(changed.sprites[0].fps, 6);
        assert_eq!(changed.sprites[0].mode, "loop");
        assert!(changed.sprites[0].paused);
        assert_eq!(changed.sprites[0].completions, 0);
        assert!(!scene.set_source(0, Source::SproutAtlas));
        assert!(scene.set_mode(0, Mode::Once));
        let once = scene.readout();
        assert_eq!(once.sprites[0].mode, "once");
        assert_eq!(once.sprites[0].frame, 1);
        assert_eq!(once.sprites[0].fps, 6);
        assert!(once.sprites[0].paused);
        assert!(!scene.set_mode(0, Mode::Once));
        assert!(scene.set_source(0, Source::DeguSeparate));
        assert_eq!(scene.readout().sprites[0].region, None);
        assert!(!scene.set_source(0, Source::DeguSeparate));
        assert!(scene.restart(0));
        assert!(!scene.set_paused(0, true));
        let paused = scene.readout();
        assert!(paused.sprites[0].paused);
        assert_eq!(paused.sprites[0].frame, 1);
        assert_eq!(paused.sprites[0].completions, 0);
        assert!(!scene.restart(2));

        scene.reset();
        let reset = scene.readout();
        for (index, sprite) in reset.sprites.iter().enumerate() {
            assert_eq!(sprite.source, "degu-atlas");
            assert_eq!(sprite.frame, 1);
            assert_eq!(sprite.fps, [4, 8][index]);
            assert_eq!(sprite.mode, "loop");
            assert!(!sprite.paused);
            assert_eq!(sprite.completions, 0);
        }
    }

    #[test]
    fn suspended_surface_and_reset_timing_discard_the_previous_delta() {
        let mut scene = scene();
        consume_initial_skip(&mut scene);
        scene.advance(0.1);
        let held = [scene.sprites[0].position, scene.sprites[1].position];
        scene.suspend();
        scene.advance(1.0);
        assert_eq!([scene.sprites[0].position, scene.sprites[1].position], held);
        scene.advance(0.1);
        assert!(scene.sprites[0].position > held[0]);
        let held = [scene.sprites[0].position, scene.sprites[1].position];
        scene.reset_timing();
        scene.advance(1.0);
        assert_eq!([scene.sprites[0].position, scene.sprites[1].position], held);
        scene.advance(0.1);
        assert!(scene.sprites[0].position > held[0]);
    }

    #[test]
    fn native_helpers_cycle_source_mode_and_clamp_fps() {
        let mut scene = scene();
        assert!(scene.cycle_source(0));
        assert_eq!(scene.readout().sprites[0].source, "sprout-atlas");
        assert!(scene.cycle_source(0));
        assert_eq!(scene.readout().sprites[0].source, "degu-separate");
        assert!(scene.cycle_source(0));
        assert_eq!(scene.readout().sprites[0].source, "degu-atlas");
        assert!(scene.toggle_mode(0));
        assert_eq!(scene.readout().sprites[0].mode, "once");
        assert!(scene.toggle_mode(0));
        assert_eq!(scene.readout().sprites[0].mode, "loop");
        for _ in 0..20 {
            scene.nudge_fps(0, 1);
        }
        assert_eq!(scene.readout().sprites[0].fps, 12);
        for _ in 0..20 {
            scene.nudge_fps(0, -1);
        }
        assert_eq!(scene.readout().sprites[0].fps, 1);
    }
}
