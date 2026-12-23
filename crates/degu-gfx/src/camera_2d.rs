use crate::{Transform2d, ViewError};

/// A half-open rectangle in drawable pixels, measured from the top left.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PixelRect {
    pub origin: [u32; 2],
    pub size: [u32; 2],
}

impl PixelRect {
    /// Test a drawable position against the left/top inclusive, right/bottom exclusive edges.
    pub fn contains(self, point: [f64; 2]) -> bool {
        (0..2).all(|axis| {
            let start = f64::from(self.origin[axis]);
            start <= point[axis] && point[axis] < start + f64::from(self.size[axis])
        })
    }

    pub(crate) fn is_valid(self) -> bool {
        (0..2).all(|axis| {
            self.size[axis] > 0 && self.origin[axis].checked_add(self.size[axis]).is_some()
        })
    }

    pub(crate) fn within(self, drawable: [u32; 2]) -> Option<Self> {
        let width = drawable[0].saturating_sub(self.origin[0]).min(self.size[0]);
        let height = drawable[1].saturating_sub(self.origin[1]).min(self.size[1]);
        (width > 0 && height > 0).then_some(Self {
            size: [width, height],
            ..self
        })
    }
}

/// An orthographic 2D camera. World XY points right and up.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Camera2d {
    logical_size: [f64; 2],
    center: [f64; 2],
    zoom: f64,
}

impl Camera2d {
    /// Define the visible world size at zoom 1 and the world point at the center.
    pub fn new(logical_size: [f64; 2], center: [f64; 2], zoom: f64) -> Result<Self, ViewError> {
        if !logical_size
            .into_iter()
            .all(|axis| axis.is_finite() && axis > 0.0)
            || !center.into_iter().all(f64::is_finite)
            || !zoom.is_finite()
            || zoom <= 0.0
        {
            return Err(ViewError::InvalidCamera2d);
        }
        Ok(Self {
            logical_size,
            center,
            zoom,
        })
    }

    pub fn center(self) -> [f64; 2] {
        self.center
    }

    /// Fit the logical rectangle into the drawable, with one scale for both axes.
    /// Returns no frame for a zero extent or a fit with no covered pixel centers.
    pub fn frame(self, drawable: [u32; 2]) -> Result<Option<CameraFrame2d>, ViewError> {
        let [width, height] = drawable.map(f64::from);
        if width == 0.0 || height == 0.0 {
            return Ok(None);
        }
        let [logical_width, logical_height] = self.logical_size;
        let fit = (width / logical_width).min(height / logical_height);
        let pixels_per_unit = fit * self.zoom;
        let sx = (pixels_per_unit / width * 2.0) as f32;
        let sy = (pixels_per_unit / height * 2.0) as f32;
        let tx = (-self.center[0] * (pixels_per_unit / width * 2.0)) as f32;
        let ty = (-self.center[1] * (pixels_per_unit / height * 2.0)) as f32;
        if ![sx, sy, tx, ty].into_iter().all(f32::is_finite) || sx == 0.0 || sy == 0.0 {
            return Err(ViewError::InvalidCamera2d);
        }
        let fitted_size = [logical_width * fit, logical_height * fit];
        let mut origin = [0; 2];
        let mut size = [0; 2];
        for axis in 0..2 {
            let extent = f64::from(drawable[axis]);
            let span = fitted_size[axis].min(extent);
            let start = ((extent - span) * 0.5 - 0.5).ceil() as u32;
            let end = ((extent + span) * 0.5 - 0.5).ceil() as u32;
            origin[axis] = start;
            size[axis] = end - start;
        }
        if size.contains(&0) {
            return Ok(None);
        }
        Ok(Some(CameraFrame2d {
            camera: self,
            drawable,
            pixels_per_unit,
            clip_rect: PixelRect { origin, size },
            world_to_clip: Transform2d::from_columns([[sx, 0.0], [0.0, sy], [tx, ty]]),
        }))
    }
}

/// Projection, inverse projection and clip rectangle for one drawable extent.
#[derive(Clone, Copy, Debug)]
pub struct CameraFrame2d {
    camera: Camera2d,
    drawable: [u32; 2],
    pixels_per_unit: f64,
    clip_rect: PixelRect,
    world_to_clip: Transform2d,
}

impl CameraFrame2d {
    /// Compose a local placement with this transform using `local.then(frame.world_to_clip())`.
    pub fn world_to_clip(self) -> Transform2d {
        self.world_to_clip
    }

    /// Pixel-aligned world draw boundary. The projection retains the continuous fit.
    pub fn clip_rect(self) -> PixelRect {
        self.clip_rect
    }

    /// Project a world point to drawable pixels. Points can project outside the clip rectangle.
    pub fn world_to_pixel(self, [x, y]: [f64; 2]) -> Result<[f64; 2], ViewError> {
        let [width, height] = self.drawable.map(f64::from);
        finite_point([
            width * 0.5 + (x - self.camera.center[0]) * self.pixels_per_unit,
            height * 0.5 - (y - self.camera.center[1]) * self.pixels_per_unit,
        ])
    }

    /// Undo projection from drawable pixels, with Y increasing downward in the input.
    pub fn pixel_to_world(self, pixel: [f64; 2]) -> Result<[f64; 2], ViewError> {
        let [x, y] = self.pixel_offset(pixel);
        finite_point([self.camera.center[0] + x, self.camera.center[1] + y])
    }

    /// Return a camera at the requested absolute zoom with the anchor fixed in drawable pixels.
    /// The caller chooses whether to accept an anchor outside the clip rectangle.
    pub fn zoom_at(self, anchor: [f64; 2], zoom: f64) -> Result<Camera2d, ViewError> {
        let mut camera = Camera2d::new(self.camera.logical_size, [0.0; 2], zoom)?;
        let frame = camera
            .frame(self.drawable)?
            .ok_or(ViewError::InvalidCamera2d)?;
        let [old_x, old_y] = self.pixel_offset(anchor);
        let [new_x, new_y] = frame.pixel_offset(anchor);
        camera.center = finite_point([
            self.camera.center[0] + (old_x - new_x),
            self.camera.center[1] + (old_y - new_y),
        ])?;
        camera.frame(self.drawable)?;
        Ok(camera)
    }

    fn pixel_offset(self, [x, y]: [f64; 2]) -> [f64; 2] {
        let [width, height] = self.drawable.map(f64::from);
        [
            (x - width * 0.5) / self.pixels_per_unit,
            (height * 0.5 - y) / self.pixels_per_unit,
        ]
    }
}

fn finite_point(point: [f64; 2]) -> Result<[f64; 2], ViewError> {
    if point.into_iter().all(f64::is_finite) {
        Ok(point)
    } else {
        Err(ViewError::InvalidCamera2d)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_point(actual: [f64; 2], expected: [f64; 2]) {
        for (actual, expected) in actual.into_iter().zip(expected) {
            assert!((actual - expected).abs() < 1e-9, "{actual} != {expected}");
        }
    }

    #[test]
    fn fits_wide_tall_and_odd_extents_with_one_scale() {
        let camera = Camera2d::new([600.0, 900.0], [0.0; 2], 1.0).unwrap();
        for (drawable, origin, size, corner) in [
            ([960, 600], [280, 0], [400, 600], [280.0, 0.0]),
            ([600, 1000], [0, 50], [600, 900], [0.0, 50.0]),
            ([961, 600], [280, 0], [400, 600], [280.5, 0.0]),
        ] {
            let frame = camera.frame(drawable).unwrap().unwrap();
            let rect = frame.clip_rect();
            assert_eq!(rect, PixelRect { origin, size });
            assert!(rect.contains(origin.map(f64::from)));
            assert!(!rect.contains([f64::from(origin[0] + size[0]), f64::from(origin[1])]));
            assert_point(frame.world_to_pixel([-300.0, 450.0]).unwrap(), corner);
            assert_point(frame.pixel_to_world(corner).unwrap(), [-300.0, 450.0]);
            let clip = frame.world_to_clip().transform_point([-300.0, 450.0]);
            let rendered = [
                (f64::from(clip[0]) + 1.0) * f64::from(drawable[0]) / 2.0,
                (1.0 - f64::from(clip[1])) * f64::from(drawable[1]) / 2.0,
            ];
            assert!((rendered[0] - corner[0]).abs() < 1e-4);
            assert!((rendered[1] - corner[1]).abs() < 1e-4);
        }
    }

    #[test]
    fn keeps_an_off_center_zoom_anchor_fixed_after_pan_and_resize() {
        let camera = Camera2d::new([600.0, 900.0], [75.0, -40.0], 1.0).unwrap();
        let anchor = [600.0, 150.0];
        let drawable = [960, 600];
        let frame = camera.frame(drawable).unwrap().unwrap();
        assert_point(frame.world_to_pixel([75.0, -40.0]).unwrap(), [480.0, 300.0]);
        let world = frame.pixel_to_world(anchor).unwrap();
        assert_point(world, [255.0, 185.0]);
        let zoomed = frame.zoom_at(anchor, 2.0).unwrap();
        assert_point(zoomed.center(), [165.0, 72.5]);
        let next = zoomed.frame(drawable).unwrap().unwrap();
        assert_eq!(next.clip_rect(), frame.clip_rect());
        assert_point(next.world_to_pixel(world).unwrap(), anchor);
        let resized = zoomed.frame([600, 1000]).unwrap().unwrap();
        assert_point(
            resized.world_to_pixel(zoomed.center()).unwrap(),
            [300.0, 500.0],
        );
        assert_point(resized.world_to_pixel(world).unwrap(), [480.0, 275.0]);
    }

    #[test]
    fn rejects_invalid_projection_and_points_and_handles_empty_frames() {
        assert!(Camera2d::new([0.0, 900.0], [0.0; 2], 1.0).is_err());
        assert!(Camera2d::new([600.0, 900.0], [f64::NAN, 0.0], 1.0).is_err());
        let camera = Camera2d::new([600.0, 900.0], [0.0; 2], 1.0).unwrap();
        for drawable in [[0, 600], [960, 0], [2, 1]] {
            assert!(camera.frame(drawable).unwrap().is_none());
        }
        let frame = camera.frame([960, 600]).unwrap().unwrap();
        assert!(frame.world_to_pixel([f64::INFINITY, 0.0]).is_err());
        assert!(frame.pixel_to_world([0.0, f64::NAN]).is_err());
        for zoom in [0.0, -1.0, f64::INFINITY, f64::MIN_POSITIVE, f64::MAX] {
            assert!(matches!(
                frame.zoom_at([600.0, 150.0], zoom),
                Err(ViewError::InvalidCamera2d)
            ));
        }
        assert_point(frame.world_to_pixel([0.0; 2]).unwrap(), [480.0, 300.0]);
    }
}
