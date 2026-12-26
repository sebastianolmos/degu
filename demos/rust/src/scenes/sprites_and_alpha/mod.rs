#[cfg(target_arch = "wasm32")]
pub(crate) mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod native;
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use native::NATIVE;

use degu_gfx::{
    Sprite2d, SpriteAlpha, SpriteImageId, TextureAddress, TextureFilter, TextureImage,
    TextureSampling, TexturedMesh, TexturedVertex, TimeStepper, Transform2d, View, ViewError,
};
use serde::Deserialize;

#[derive(Clone, Copy, Deserialize)]
struct Settings {
    paused: bool,
    swapped: bool,
    flipped: bool,
    cutout: bool,
    nearest: bool,
}

#[derive(Deserialize)]
struct Data {
    board: f32,
    positions: [[f32; 2]; 4],
    uv: [[f32; 2]; 4],
    indices: [u32; 6],
    repeat: f32,
    fish_size: [f32; 2],
    centers: [f32; 2],
    tints: [[f32; 3]; 2],
    amplitude: f64,
    period: f64,
    background: [f64; 4],
    initial: Settings,
}

fn data() -> Data {
    serde_json::from_str(include_str!("../../../../shared/sprites-and-alpha.json"))
        .expect("bundled sprites and alpha data")
}

struct Motion {
    clock: TimeStepper,
    time: f64,
    restart: bool,
}

impl Default for Motion {
    fn default() -> Self {
        Self {
            clock: TimeStepper::default(),
            time: 0.0,
            restart: true,
        }
    }
}

impl Motion {
    fn advance(&mut self, elapsed: f64, period: f64) {
        if !std::mem::take(&mut self.restart) {
            self.time = (self.time + self.clock.advance(elapsed).seconds) % period;
        }
    }
}

struct Lesson {
    data: Data,
    image: SpriteImageId,
    settings: Settings,
    motion: Motion,
}

impl Lesson {
    fn new(view: &mut View) -> Result<Self, ViewError> {
        let data = data();
        let ground = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/sprites-and-alpha-ground.png"
        ))?;
        let fish = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/sprites-and-alpha-fish.png"
        ))?;
        let mesh = TexturedMesh::from_parts(
            std::array::from_fn::<_, 4, _>(|i| TexturedVertex {
                position: data.positions[i],
                uv: data.uv[i],
            }),
            data.indices,
        )?;
        view.set_clear_color(data.background)?;
        view.set_textured_mesh(mesh, ground)?;
        view.set_texture_sampling(TextureSampling {
            address: TextureAddress::Repeat,
            filter: TextureFilter::Nearest,
        });
        view.set_texture_uv_scale([data.repeat; 2])?;
        let image = view.register_sprite_image(fish)?;
        let settings = data.initial;
        Ok(Self {
            data,
            image,
            settings,
            motion: Motion::default(),
        })
    }

    fn configure(&mut self, settings: Settings) {
        if settings.paused != self.settings.paused {
            self.motion.restart = true;
        }
        self.motion.clock.set_paused(settings.paused);
        self.settings = settings;
    }

    fn reset(&mut self) {
        self.motion = Motion::default();
        self.configure(self.data.initial);
    }

    fn prepare(
        &mut self,
        view: &mut View,
        [width, height]: [u32; 2],
        elapsed: f64,
    ) -> Result<(), ViewError> {
        if width == 0 || height == 0 {
            self.motion.restart = true;
            return Ok(());
        }
        self.motion.advance(elapsed, self.data.period);
        let scale = 2.0 * width.min(height) as f32 / self.data.board;
        let fit = transform(scale / width as f32, scale / height as f32, [0.0; 2]);
        view.set_transform_2d(fit)?;
        let y = (self.data.amplitude
            * (std::f64::consts::TAU * self.motion.time / self.data.period).sin())
            as f32;
        let [sx, sy] = self.data.fish_size;
        let mut fish = std::array::from_fn::<_, 2, _>(|i| Sprite2d {
            image: self.image,
            transform: transform(sx, sy, [self.data.centers[i], if i == 0 { y } else { -y }])
                .then(fit),
            tint: self.data.tints[i],
            flip_x: i == 0 && self.settings.flipped,
            alpha: if self.settings.cutout {
                SpriteAlpha::Cutout
            } else {
                SpriteAlpha::Blend
            },
            filter: if self.settings.nearest {
                TextureFilter::Nearest
            } else {
                TextureFilter::Linear
            },
        });
        if self.settings.swapped {
            fish.swap(0, 1);
        }
        view.set_sprites(&fish)
    }
}

fn transform(sx: f32, sy: f32, origin: [f32; 2]) -> Transform2d {
    Transform2d::from_columns([[sx, 0.0], [0.0, sy], origin])
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn embedded_pngs_have_the_dimensions_and_alpha_needed_for_comparison() {
        let ground = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/sprites-and-alpha-ground.png"
        ))
        .unwrap();
        assert_eq!(ground.size(), [64, 64]);
        let pixels = ground.rgba().as_chunks::<4>().0;
        assert!(pixels.iter().all(|pixel| pixel[3] == 255));
        for i in 0..64 {
            assert_eq!(pixels[i], pixels[63 * 64 + i]);
            assert_eq!(pixels[i * 64], pixels[i * 64 + 63]);
        }
        let fish = TextureImage::decode(include_bytes!(
            "../../../../shared/textures/sprites-and-alpha-fish.png"
        ))
        .unwrap();
        assert_eq!(fish.size(), [160, 96]);
        let levels: BTreeSet<_> = fish
            .rgba()
            .as_chunks::<4>()
            .0
            .iter()
            .map(|pixel| pixel[3])
            .collect();
        assert!([0, 64, 160, 255].iter().all(|level| levels.contains(level)));
        assert!(levels.len() > 4);
    }

    #[test]
    fn motion_starts_at_zero_and_keeps_phase_across_pause_and_resume() {
        let period = data().period;
        let mut motion = Motion::default();
        motion.advance(0.1, period);
        assert_eq!(motion.time, 0.0);
        for _ in 0..10 {
            motion.advance(0.1, period);
        }
        assert!((motion.time - 1.0).abs() < 1e-12);
        motion.clock.set_paused(true);
        motion.advance(0.1, period);
        assert!((motion.time - 1.0).abs() < 1e-12);
        motion.clock.set_paused(false);
        motion.restart = true;
        motion.advance(5.0, period);
        motion.advance(f64::NAN, period);
        assert!((motion.time - 1.0).abs() < 1e-12);
        motion.advance(0.1, period);
        assert!((motion.time - 1.1).abs() < 1e-12);
    }
}
