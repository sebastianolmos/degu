use std::{io::Cursor, sync::Arc};

use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits};

use crate::{
    ViewError,
    indexed_mesh::{validate_indexed_sizes, validate_indices},
};

/// CPU-side RGBA8 pixels in source row order, starting at the top left.
#[derive(Debug)]
pub struct TextureImage {
    size: [u32; 2],
    rgba: Vec<u8>,
}

impl TextureImage {
    /// Largest encoded PNG or JPEG accepted by the decoder.
    pub const MAX_ENCODED_BYTES: usize = 32 * 1024 * 1024;
    const MAX_RGBA_BYTES: u64 = 64 * 1024 * 1024;
    const MAX_DIMENSION: u32 = 8192;

    /// Decode PNG or JPEG bytes. JPEG pixels have opaque alpha. Color profile and
    /// orientation metadata do not transform the decoded samples.
    ///
    /// This is a synchronous CPU operation. A host can acquire bytes and schedule
    /// decoding independently of its drawing loop.
    pub fn decode(bytes: &[u8]) -> Result<Self, ViewError> {
        if bytes.len() > Self::MAX_ENCODED_BYTES {
            return Err(ViewError::InvalidTexture(
                "encoded image exceeds 32 MiB".into(),
            ));
        }
        let format = image::guess_format(bytes).map_err(decode_error)?;
        if !matches!(format, ImageFormat::Png | ImageFormat::Jpeg) {
            return Err(ViewError::InvalidTexture(
                "expected PNG or JPEG bytes".into(),
            ));
        }
        let mut limits = Limits::default();
        limits.max_image_width = Some(Self::MAX_DIMENSION);
        limits.max_image_height = Some(Self::MAX_DIMENSION);
        limits.max_alloc = Some(128 * 1024 * 1024);
        let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
        reader.limits(limits.clone());
        let mut decoder = reader.into_decoder().map_err(decode_error)?;
        let (width, height) = decoder.dimensions();
        limits
            .check_dimensions(width, height)
            .map_err(decode_error)?;
        let rgba_bytes = u64::from(width) * u64::from(height) * 4;
        if width == 0 || height == 0 || rgba_bytes > Self::MAX_RGBA_BYTES {
            return Err(ViewError::InvalidTexture(
                "image exceeds the RGBA8 size budget".into(),
            ));
        }
        limits
            .reserve(decoder.total_bytes())
            .map_err(decode_error)?;
        decoder.set_limits(limits).map_err(decode_error)?;
        let rgba = DynamicImage::from_decoder(decoder)
            .map_err(decode_error)?
            .into_rgba8()
            .into_raw();
        Ok(Self {
            size: [width, height],
            rgba,
        })
    }

    pub fn size(&self) -> [u32; 2] {
        self.size
    }

    pub fn rgba(&self) -> &[u8] {
        &self.rgba
    }

    #[cfg(test)]
    pub(crate) fn from_rgba_for_test(size: [u32; 2], rgba: Vec<u8>) -> Self {
        assert_eq!(size[0] as usize * size[1] as usize * 4, rgba.len());
        Self { size, rgba }
    }

    pub(crate) fn check_dimensions(&self, limit: u32) -> Result<(), ViewError> {
        let [width, height] = self.size;
        if width > limit || height > limit {
            return Err(ViewError::InvalidTexture(format!(
                "{width} × {height} exceeds the device dimension limit of {limit}"
            )));
        }
        Ok(())
    }

    // The sRGB view decodes RGB before interpolation. Associate alpha in linear
    // light first, then encode for storage. Never change the main texture path.
    pub(crate) fn premultiply_for_sprite(&mut self) {
        for [red, green, blue, alpha] in self.rgba.as_chunks_mut::<4>().0 {
            match *alpha {
                255 => continue,
                0 => (*red, *green, *blue) = (0, 0, 0),
                a => {
                    let opacity = f32::from(a) / 255.0;
                    for channel in [red, green, blue] {
                        let srgb = f32::from(*channel) / 255.0;
                        let linear = if srgb <= 0.04045 {
                            srgb / 12.92
                        } else {
                            ((srgb + 0.055) / 1.055).powf(2.4)
                        };
                        let associated = linear * opacity;
                        let encoded = if associated <= 0.0031308 {
                            associated * 12.92
                        } else {
                            1.055 * associated.powf(1.0 / 2.4) - 0.055
                        };
                        *channel = (encoded * 255.0).round() as u8;
                    }
                }
            }
        }
    }
}

fn decode_error(error: image::ImageError) -> ViewError {
    ViewError::InvalidTexture(error.to_string())
}

/// A vertex in 2D geometric space with UV coordinates in image space.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TexturedVertex {
    pub position: [f32; 2],
    /// (0, 0) is the top left. Finite coordinates outside the unit range are valid.
    pub uv: [f32; 2],
}

/// Validated XY/UV vertices and u32 indices for a triangle list.
#[derive(Clone, Debug, PartialEq)]
pub struct TexturedMesh {
    vertices: Box<[TexturedVertex]>,
    indices: Box<[u32]>,
}

impl TexturedMesh {
    pub(crate) const STRIDE: usize = 4 * size_of::<f32>();

    pub fn from_parts(
        vertices: impl Into<Box<[TexturedVertex]>>,
        indices: impl Into<Box<[u32]>>,
    ) -> Result<Self, ViewError> {
        let vertices = vertices.into();
        let indices = indices.into();
        validate_indexed_sizes(vertices.len(), Self::STRIDE, indices.len())?;
        for (index, vertex) in vertices.iter().enumerate() {
            for (attribute, values) in [("XY position", vertex.position), ("UV", vertex.uv)] {
                if !values.into_iter().all(f32::is_finite) {
                    return Err(ViewError::InvalidTexturedVertex { index, attribute });
                }
            }
        }
        validate_indices(vertices.len(), &indices)?;
        Ok(Self { vertices, indices })
    }

    pub fn vertices(&self) -> &[TexturedVertex] {
        &self.vertices
    }

    pub fn indices(&self) -> &[u32] {
        &self.indices
    }
}

/// Interprets the RGB channels of the same RGBA8 pixels at sampling time.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TextureColorSpace {
    #[default]
    Srgb,
    Linear,
}

/// Addressing outside the unit UV range, applied to both axes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TextureAddress {
    #[default]
    Clamp,
    Repeat,
}

/// Filtering used for both magnification and minification of the base level.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TextureFilter {
    #[default]
    Nearest,
    Linear,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct TextureSampling {
    pub address: TextureAddress,
    pub filter: TextureFilter,
}

/// A pending replacement owned by the view that issued it. Move it through the
/// host's loading task and return it with the result. Dropping it discards the load.
#[must_use]
pub struct TextureLoad {
    pub(crate) revision: Arc<()>,
    pub(crate) mesh: TexturedMesh,
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{
        ImageEncoder,
        codecs::{jpeg::JpegEncoder, png::PngEncoder},
    };

    #[test]
    fn sprite_rgb_is_associated_in_linear_light_before_filtering() {
        let mut image = TextureImage {
            size: [3, 1],
            rgba: vec![255, 128, 8, 128, 0, 255, 0, 0, 42, 17, 9, 255],
        };
        image.premultiply_for_sprite();
        assert_eq!(image.rgba(), [188, 93, 4, 128, 0, 0, 0, 0, 42, 17, 9, 255]);
    }

    #[test]
    fn decodes_png_and_jpeg_to_rgba_in_source_row_order() {
        let mut png = Vec::new();
        PngEncoder::new(&mut png)
            .write_image(
                &[140, 20, 60, 73, 30, 90, 200, 255],
                1,
                2,
                image::ExtendedColorType::Rgba8,
            )
            .unwrap();
        let image = TextureImage::decode(&png).unwrap();
        assert_eq!(image.size(), [1, 2]);
        assert_eq!(image.rgba(), [140, 20, 60, 73, 30, 90, 200, 255]);

        let mut jpg = Vec::new();
        JpegEncoder::new_with_quality(&mut jpg, 100)
            .encode(
                &[48, 48, 48, 208, 208, 208],
                1,
                2,
                image::ExtendedColorType::Rgb8,
            )
            .unwrap();
        let image = TextureImage::decode(&jpg).unwrap();
        assert_eq!(image.size(), [1, 2]);
        for (pixel, expected) in image.rgba().as_chunks::<4>().0.iter().zip([48, 208]) {
            assert!(
                pixel[..3]
                    .iter()
                    .all(|&value| value.abs_diff(expected) <= 2)
            );
            assert_eq!(pixel[3], 255);
        }
    }

    #[test]
    fn rejects_unsupported_corrupt_and_oversized_images() {
        for bytes in [
            &b"GIF89a"[..],
            &b"\x89PNG\r\n\x1a\n"[..],
            &b"\xff\xd8\xff"[..],
        ] {
            assert!(matches!(
                TextureImage::decode(bytes),
                Err(ViewError::InvalidTexture(_))
            ));
        }
        let mut png = Vec::new();
        let width = TextureImage::MAX_DIMENSION + 1;
        PngEncoder::new(&mut png)
            .write_image(
                &vec![0; width as usize],
                width,
                1,
                image::ExtendedColorType::L8,
            )
            .unwrap();
        assert!(matches!(
            TextureImage::decode(&png),
            Err(ViewError::InvalidTexture(_))
        ));
    }

    #[test]
    fn validates_texture_vertices_and_triangle_indices() {
        let vertex = TexturedVertex {
            position: [0.0, 0.0],
            uv: [-1.0, 2.0],
        };
        assert!(TexturedMesh::from_parts([vertex], [0, 0, 0]).is_ok());
        assert!(matches!(
            TexturedMesh::from_parts([vertex], [0, 0, 1]),
            Err(ViewError::IndexOutOfBounds { offset: 2, .. })
        ));
        assert!(matches!(
            TexturedMesh::from_parts([vertex], [0]),
            Err(ViewError::InvalidIndexCount { .. })
        ));
        let invalid = TexturedVertex {
            uv: [f32::NAN, 0.0],
            ..vertex
        };
        assert!(matches!(
            TexturedMesh::from_parts([invalid], [0, 0, 0]),
            Err(ViewError::InvalidTexturedVertex {
                index: 0,
                attribute: "UV"
            })
        ));
    }
}
