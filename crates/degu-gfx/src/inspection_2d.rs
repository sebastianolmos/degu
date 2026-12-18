use crate::{
    Transform2d, TriangleVertex, ViewError,
    vertex_color::{ColoredLines, DrawTransform, VertexColorDraw, VertexColorPipelines},
};

/// A white XY grid centered at the world origin.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grid2d {
    half_extent: f32,
    spacing: f32,
}

impl Grid2d {
    /// Set the square's half extent and line spacing in world units.
    /// The view validates both values when applying the inspection settings.
    pub const fn new(half_extent: f32, spacing: f32) -> Self {
        Self {
            half_extent,
            spacing,
        }
    }

    fn half_steps(self) -> f64 {
        (f64::from(self.half_extent) / f64::from(self.spacing)).floor()
    }

    fn is_valid(self) -> bool {
        positive(self.half_extent) && positive(self.spacing) && self.half_steps() <= 256.0
    }

    fn vertices(self) -> Vec<TriangleVertex> {
        let half_steps = self.half_steps() as i32;
        let extent = self.half_extent;
        (-half_steps..=half_steps)
            .flat_map(|step| {
                let offset = step as f32 * self.spacing;
                [
                    [offset, -extent],
                    [offset, extent],
                    [-extent, offset],
                    [extent, offset],
                ]
            })
            .map(|position| TriangleVertex {
                position,
                color: [1.0; 3],
            })
            .collect()
    }
}

/// Optional inspection of the world XY plane and the main geometry's local XY axes.
/// Defaults to hidden axes of length one, no grid and an identity world-to-clip transform.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Inspection2d {
    local_axes: bool,
    world_axes: bool,
    axis_length: f32,
    grid: Option<Grid2d>,
    world_to_clip: Transform2d,
}

impl Default for Inspection2d {
    fn default() -> Self {
        Self {
            local_axes: false,
            world_axes: false,
            axis_length: 1.0,
            grid: None,
            world_to_clip: Transform2d::IDENTITY,
        }
    }
}

impl Inspection2d {
    /// Choose each pair's visibility and length along positive X and Y in its own space.
    pub const fn with_axes(mut self, local: bool, world: bool, length: f32) -> Self {
        self.local_axes = local;
        self.world_axes = world;
        self.axis_length = length;
        self
    }

    /// Set or remove the world XY grid.
    pub const fn with_grid(mut self, grid: Option<Grid2d>) -> Self {
        self.grid = grid;
        self
    }

    /// Map the world axes and grid to clip XY. The main geometry supplies the local mapping.
    pub const fn with_world_to_clip(mut self, transform: Transform2d) -> Self {
        self.world_to_clip = transform;
        self
    }
}

fn positive(value: f32) -> bool {
    value.is_finite() && value > 0.0
}

fn axis_vertices(length: f32) -> Vec<TriangleVertex> {
    let red = [1.0, 0.0, 0.0];
    let green = [0.0, 1.0, 0.0];
    vec![
        TriangleVertex {
            position: [0.0, 0.0],
            color: red,
        },
        TriangleVertex {
            position: [length, 0.0],
            color: red,
        },
        TriangleVertex {
            position: [0.0, 0.0],
            color: green,
        },
        TriangleVertex {
            position: [0.0, length],
            color: green,
        },
    ]
}

#[derive(Default)]
pub(crate) struct InspectionDraw {
    options: Inspection2d,
    axes: ColoredLines,
    grid: ColoredLines,
    world_transform: DrawTransform,
}

impl InspectionDraw {
    pub(crate) fn set(&mut self, options: Inspection2d) -> Result<(), ViewError> {
        if !positive(options.axis_length) || options.grid.is_some_and(|grid| !grid.is_valid()) {
            return Err(ViewError::InvalidInspection2d);
        }
        self.world_transform
            .set(options.world_to_clip)
            .map_err(|_| ViewError::InvalidInspection2d)?;
        if self.options.grid != options.grid {
            self.grid.invalidate();
        }
        if self.options.axis_length != options.axis_length {
            self.axes.invalidate();
        }
        self.options = options;
        Ok(())
    }

    pub(crate) fn has_draws(&self, has_geometry: bool) -> bool {
        self.options.grid.is_some() || self.options.world_axes || self.local_visible(has_geometry)
    }

    fn local_visible(&self, has_geometry: bool) -> bool {
        self.options.local_axes && has_geometry
    }

    pub(crate) fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        pipelines: &mut VertexColorPipelines,
        format: wgpu::TextureFormat,
        has_geometry: bool,
    ) {
        if !self.has_draws(has_geometry) {
            return;
        }
        pipelines.prepare_colored_lines(device, format);
        if self.options.grid.is_some() || self.options.world_axes {
            self.world_transform.prepare(device, queue, pipelines);
        }
        if let Some(grid) = self.options.grid {
            self.grid.prepare(device, queue, || grid.vertices());
        }
        if self.options.world_axes || self.local_visible(has_geometry) {
            self.axes
                .prepare(device, queue, || axis_vertices(self.options.axis_length));
        }
    }

    pub(crate) fn draw_grid(
        &self,
        pass: &mut wgpu::RenderPass<'_>,
        pipelines: &VertexColorPipelines,
    ) {
        if self.options.grid.is_some() {
            self.world_transform.bind(pass);
            self.grid.draw(pass, pipelines);
        }
    }

    pub(crate) fn draw_axes(
        &self,
        pass: &mut wgpu::RenderPass<'_>,
        pipelines: &VertexColorPipelines,
        geometry: &VertexColorDraw,
    ) {
        if self.options.world_axes {
            self.world_transform.bind(pass);
            self.axes.draw(pass, pipelines);
        }
        if self.local_visible(geometry.has_geometry()) {
            geometry.bind_transform(pass);
            self.axes.draw(pass, pipelines);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nests_positive_axes_and_centered_grid_in_their_respective_spaces() {
        let axes = axis_vertices(0.5);
        assert_eq!(axes[1].position, [0.5, 0.0]);
        assert_eq!(axes[1].color, [1.0, 0.0, 0.0]);
        assert_eq!(axes[3].position, [0.0, 0.5]);
        assert_eq!(axes[3].color, [0.0, 1.0, 0.0]);
        let grid = Grid2d::new(0.7, 0.25).vertices();
        assert_eq!(grid.len(), 20);
        assert_eq!(grid[0].position, [-0.5, -0.7]);
        assert_eq!(grid[8].position, [0.0, -0.7]);
        assert_eq!(grid[11].position, [0.7, 0.0]);
        assert_eq!(grid[19].position, [0.7, 0.5]);
        assert!(grid.iter().all(|vertex| vertex.color == [1.0; 3]));
    }

    #[test]
    fn rejects_invalid_updates_atomically_and_bounds_grid_density() {
        let mut draw = InspectionDraw::default();
        assert!(!draw.has_draws(true));
        let local = Inspection2d::default().with_axes(true, false, 0.5);
        draw.set(local).unwrap();
        assert!(draw.has_draws(true));
        assert!(!draw.has_draws(false));

        let maximum = Grid2d::new(1.0, 1.0 / 256.0);
        assert!(maximum.is_valid());
        assert_eq!(maximum.vertices().len(), 2052);
        let valid = local.with_grid(Some(maximum));
        draw.set(valid).unwrap();
        assert!(draw.has_draws(false));
        for invalid in [
            valid.with_axes(false, true, 0.0),
            valid.with_axes(false, true, f32::NAN),
            valid.with_grid(Some(Grid2d::new(f32::INFINITY, 0.5))),
            valid.with_grid(Some(Grid2d::new(-1.0, 0.5))),
            valid.with_grid(Some(Grid2d::new(1.0, 0.0))),
            valid.with_grid(Some(Grid2d::new(1.0, 1.0 / 257.0))),
            valid.with_grid(Some(Grid2d::new(1.0, f32::from_bits(1)))),
            valid.with_world_to_clip(Transform2d::from_translation([f32::NAN, 0.0])),
        ] {
            assert!(matches!(
                draw.set(invalid),
                Err(ViewError::InvalidInspection2d)
            ));
            assert_eq!(draw.options, valid);
        }
    }
}
