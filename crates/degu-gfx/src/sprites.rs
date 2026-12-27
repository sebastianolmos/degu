use std::collections::BTreeMap;

use crate::{
    PixelRect, TextureFilter, TextureImage, Transform2d, ViewError,
    shared_draws::next_id,
    sprite_draw::{SpriteImage, SpriteRenderer},
    vertex_color::VertexColorPipelines,
};

/// An image registered in one view. Copying the ID does not extend the image's lifetime.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct SpriteImageId(u64);

/// How a sprite contributes to the pixels already drawn beneath it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SpriteAlpha {
    /// Composite premultiplied linear color over the destination.
    Blend,
    /// Discard samples below 0.5 alpha and write the remaining colors as opaque.
    Cutout,
}

/// One draw of a centered unit square with the full image, top left at UV (0, 0).
/// The view draws these in slice order without depth testing or depth writes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sprite2d {
    pub image: SpriteImageId,
    /// Maps the unit square to clip space independently of the main geometry.
    pub transform: Transform2d,
    /// Linear RGB multiplier in [0, 1]. White preserves the original color.
    pub tint: [f32; 3],
    /// Sample 1 - U instead of U without moving the quad.
    pub flip_x: bool,
    pub alpha: SpriteAlpha,
    /// Sprites always clamp to the image edges.
    pub filter: TextureFilter,
}

/// One sprite draw with an optional pixel region, top left origin and exclusive far edges.
/// `None` draws the full registered image.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SpriteDraw2d {
    pub sprite: Sprite2d,
    pub region: Option<PixelRect>,
}

#[derive(Default)]
pub(crate) struct Sprites {
    images: BTreeMap<SpriteImageId, SpriteImage>,
    draws: Vec<SpriteDraw2d>,
    renderer: Option<Box<SpriteRenderer>>,
}

impl Sprites {
    pub(crate) fn register(
        &mut self,
        image: TextureImage,
        limit: u32,
    ) -> Result<SpriteImageId, ViewError> {
        image.check_dimensions(limit)?;
        let id = SpriteImageId(next_id()?);
        self.images.insert(id, SpriteImage::Pending(image));
        Ok(id)
    }

    pub(crate) fn release(&mut self, id: SpriteImageId) -> Result<(), ViewError> {
        if self.draws.iter().any(|draw| draw.sprite.image == id) {
            return Err(ViewError::SpriteImageInUse);
        }
        self.images
            .remove(&id)
            .ok_or(ViewError::InvalidSpriteImageId)?;
        Ok(())
    }

    pub(crate) fn set(&mut self, draws: &[Sprite2d]) -> Result<(), ViewError> {
        let draws: Vec<_> = draws
            .iter()
            .map(|&sprite| SpriteDraw2d {
                sprite,
                region: None,
            })
            .collect();
        self.set_draws(&draws)
    }

    pub(crate) fn set_draws(&mut self, draws: &[SpriteDraw2d]) -> Result<(), ViewError> {
        // Validate the entire replacement before changing either order or resource users.
        for (index, draw) in draws.iter().enumerate() {
            let sprite = &draw.sprite;
            let Some(image) = self.images.get(&sprite.image) else {
                return Err(ViewError::InvalidSpriteImageId);
            };
            if !sprite.transform.is_finite() {
                return Err(ViewError::InvalidTransform2d);
            }
            if !sprite.tint.iter().all(|v| (0.0..=1.0).contains(v)) {
                return Err(ViewError::InvalidSprite { index });
            }
            if let Some(region) = draw.region {
                let size = image.size();
                let within = region.is_valid()
                    && (0..2).all(|axis| {
                        region.origin[axis]
                            .checked_add(region.size[axis])
                            .is_some_and(|end| end <= size[axis])
                    });
                if !within {
                    return Err(ViewError::InvalidSpriteRegion { index });
                }
            }
        }
        self.draws.clear();
        self.draws.extend_from_slice(draws);
        Ok(())
    }

    pub(crate) fn has_draws(&self) -> bool {
        !self.draws.is_empty()
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipelines: &VertexColorPipelines,
        format: wgpu::TextureFormat,
    ) {
        if !self.has_draws() {
            return;
        }
        let renderer = self
            .renderer
            .get_or_insert_with(|| Box::new(SpriteRenderer::new(device, &pipelines.bindings)));
        renderer.prepare(
            device,
            queue,
            pipelines,
            format,
            &mut self.images,
            &self.draws,
        );
    }

    pub(crate) fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        if self.has_draws() {
            self.renderer
                .as_ref()
                .expect("prepared sprites")
                .draw(pass, &self.images, &self.draws);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageEncoder, codecs::png::PngEncoder};

    fn image() -> TextureImage {
        let mut bytes = Vec::new();
        PngEncoder::new(&mut bytes)
            .write_image(&[255; 8], 2, 1, image::ExtendedColorType::Rgba8)
            .unwrap();
        TextureImage::decode(&bytes).unwrap()
    }

    fn full(sprite: Sprite2d) -> SpriteDraw2d {
        SpriteDraw2d {
            sprite,
            region: None,
        }
    }

    #[test]
    fn sprite_replacement_validates_every_draw_before_changing_order_or_image_users() {
        let mut sprites = Sprites::default();
        assert!(matches!(
            sprites.register(image(), 1),
            Err(ViewError::InvalidTexture(_))
        ));
        let first = sprites.register(image(), 2).unwrap();
        let next = sprites.register(image(), 2).unwrap();
        let foreign = Sprites::default().register(image(), 2).unwrap();
        let a = Sprite2d {
            image: first,
            transform: Transform2d::IDENTITY,
            tint: [1.0; 3],
            flip_x: false,
            alpha: SpriteAlpha::Blend,
            filter: TextureFilter::Linear,
        };
        let b = Sprite2d {
            flip_x: true,
            tint: [0.0, 0.5, 1.0],
            ..a
        };
        let mut input = [a, b];
        sprites.set(&input).unwrap();
        input.reverse();
        assert_eq!(sprites.draws, [full(a), full(b)]);
        sprites.set(&input).unwrap();
        let new = Sprite2d { image: next, ..a };
        for v in [-0.1, 1.1, f32::NAN, f32::INFINITY] {
            let invalid = Sprite2d {
                tint: [1.0, v, 0.0],
                ..a
            };
            assert!(matches!(
                sprites.set(&[new, invalid]),
                Err(ViewError::InvalidSprite { index: 1 })
            ));
        }
        let invalid = Sprite2d {
            transform: Transform2d::from_translation([0.0, f32::NAN]),
            ..a
        };
        assert!(matches!(
            sprites.set(&[new, invalid]),
            Err(ViewError::InvalidTransform2d)
        ));
        assert!(matches!(
            sprites.set(&[
                new,
                Sprite2d {
                    image: foreign,
                    ..a
                }
            ]),
            Err(ViewError::InvalidSpriteImageId)
        ));
        assert_eq!(sprites.draws, [full(b), full(a)]);
        assert!(matches!(
            sprites.release(first),
            Err(ViewError::SpriteImageInUse)
        ));
        assert!(matches!(
            sprites.release(foreign),
            Err(ViewError::InvalidSpriteImageId)
        ));
        sprites.release(next).unwrap();
        assert!(matches!(
            sprites.set(&[new]),
            Err(ViewError::InvalidSpriteImageId)
        ));
        assert_eq!(sprites.draws, [full(b), full(a)]);
        sprites.set(&[]).unwrap();
        assert!(!sprites.has_draws());
        sprites.release(first).unwrap();
        assert_ne!(sprites.register(image(), 2).unwrap(), first);
        assert!(matches!(
            sprites.release(first),
            Err(ViewError::InvalidSpriteImageId)
        ));
    }

    #[test]
    fn sprite_regions_validate_bounds_overflow_and_preserve_previous_draws() {
        let mut sprites = Sprites::default();
        let image_id = sprites.register(image(), 2).unwrap();
        let next = sprites.register(image(), 2).unwrap();
        let foreign = Sprites::default().register(image(), 2).unwrap();
        let sprite = Sprite2d {
            image: image_id,
            transform: Transform2d::IDENTITY,
            tint: [1.0; 3],
            flip_x: false,
            alpha: SpriteAlpha::Blend,
            filter: TextureFilter::Nearest,
        };
        let with_region = |sprite, origin, size| SpriteDraw2d {
            sprite,
            region: Some(PixelRect { origin, size }),
        };
        let full = full(sprite);
        let left = with_region(sprite, [0, 0], [1, 1]);
        let right = with_region(sprite, [1, 0], [1, 1]);
        sprites.set_draws(&[full, left, right]).unwrap();
        assert_eq!(sprites.draws, [full, left, right]);

        for region in [
            PixelRect {
                origin: [0, 0],
                size: [0, 1],
            },
            PixelRect {
                origin: [0, 0],
                size: [1, 0],
            },
            PixelRect {
                origin: [0, 0],
                size: [3, 1],
            },
            PixelRect {
                origin: [1, 0],
                size: [2, 1],
            },
            PixelRect {
                origin: [2, 0],
                size: [1, 1],
            },
            PixelRect {
                origin: [0, 1],
                size: [1, 1],
            },
            PixelRect {
                origin: [u32::MAX, 0],
                size: [1, 1],
            },
            PixelRect {
                origin: [0, u32::MAX],
                size: [1, 1],
            },
        ] {
            assert!(matches!(
                sprites.set_draws(&[
                    full,
                    SpriteDraw2d {
                        sprite,
                        region: Some(region),
                    }
                ]),
                Err(ViewError::InvalidSpriteRegion { index: 1 })
            ));
            assert_eq!(sprites.draws, [full, left, right]);
        }
        assert!(matches!(
            sprites.set_draws(&[
                full,
                SpriteDraw2d {
                    sprite: Sprite2d {
                        image: foreign,
                        ..sprite
                    },
                    region: None,
                }
            ]),
            Err(ViewError::InvalidSpriteImageId)
        ));
        assert_eq!(sprites.draws, [full, left, right]);

        sprites.set_draws(&[right, full]).unwrap();
        assert_eq!(sprites.draws, [right, full]);
        assert!(matches!(
            sprites.release(image_id),
            Err(ViewError::SpriteImageInUse)
        ));
        sprites
            .set(&[Sprite2d {
                image: next,
                ..sprite
            }])
            .unwrap();
        sprites.set(&[]).unwrap();
        sprites.release(image_id).unwrap();
        sprites.release(next).unwrap();
        assert!(matches!(
            sprites.release(foreign),
            Err(ViewError::InvalidSpriteImageId)
        ));
    }
}
