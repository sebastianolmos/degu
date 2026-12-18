use degu_gfx::{TriangleDisplay, View};
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

use crate::scenes::{
    SceneKind,
    four_clocks::FourClocksDemo,
    indexed_quad::QuadDemo,
    local_world_axes::{AxesDemo, DATA as AXES_DATA},
    pivot::PivotDemo,
    planar_primitives::{DATA as PLANAR_DATA, PlanarDemo, Settings, Shape},
    rgb_triangle::TriangleDemo,
    surface_clear::ClearDemo,
};

enum Scene {
    Clear(ClearDemo),
    Triangle(TriangleDemo),
    Quad(QuadDemo),
    Pivot(PivotDemo),
    FourClocks(FourClocksDemo),
    PlanarPrimitives(PlanarDemo),
    LocalWorldAxes(AxesDemo),
}

#[wasm_bindgen]
pub struct BrowserDemo {
    view: View,
    scene: Scene,
}

#[wasm_bindgen]
impl BrowserDemo {
    pub async fn mount(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::Clear).await
    }

    pub async fn mount_triangle(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::Triangle).await
    }

    pub async fn mount_indexed_quad(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::Quad).await
    }

    pub async fn mount_triangle_edges(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::TriangleEdges).await
    }

    pub async fn mount_pivot(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::Pivot).await
    }

    pub async fn mount_four_clocks(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::FourClocks).await
    }

    pub async fn mount_planar_primitives(
        canvas: HtmlCanvasElement,
    ) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::PlanarPrimitives).await
    }

    pub fn planar_controls() -> String {
        PLANAR_DATA.to_owned()
    }

    pub async fn mount_local_world_axes(canvas: HtmlCanvasElement) -> Result<BrowserDemo, JsValue> {
        Self::mount_scene(canvas, SceneKind::LocalWorldAxes).await
    }

    pub fn local_world_axes_data() -> String {
        AXES_DATA.to_owned()
    }

    async fn mount_scene(
        canvas: HtmlCanvasElement,
        kind: SceneKind,
    ) -> Result<BrowserDemo, JsValue> {
        let mut view = View::from_canvas(canvas)
            .await
            .map_err(|error| JsError::new(&error.to_string()))?;
        let scene = match kind {
            SceneKind::Clear => ClearDemo::new(&mut view).map(Scene::Clear),
            SceneKind::Triangle => TriangleDemo::new(&mut view).map(Scene::Triangle),
            SceneKind::Quad => QuadDemo::new(&mut view, false).map(Scene::Quad),
            SceneKind::TriangleEdges => QuadDemo::new(&mut view, true).map(Scene::Quad),
            SceneKind::Pivot => PivotDemo::new(&mut view).map(Scene::Pivot),
            SceneKind::FourClocks => FourClocksDemo::new(&mut view).map(Scene::FourClocks),
            SceneKind::PlanarPrimitives => PlanarDemo::new(&mut view).map(Scene::PlanarPrimitives),
            SceneKind::LocalWorldAxes => AxesDemo::new(&mut view).map(Scene::LocalWorldAxes),
        }
        .map_err(|error| JsError::new(&error.to_string()))?;
        Ok(Self { view, scene })
    }

    pub fn toggle_color(&mut self) -> Result<(), JsValue> {
        let Scene::Clear(demo) = &mut self.scene else {
            return Err(JsError::new("The surface clear scene is not active").into());
        };
        demo.toggle_color(&mut self.view)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn toggle_vertex(&mut self, index: usize) -> Result<(), JsValue> {
        let Scene::Triangle(demo) = &mut self.scene else {
            return Err(JsError::new("The RGB triangle scene is not active").into());
        };
        if index >= 3 {
            return Err(JsError::new("Expected a vertex index from 0 to 2").into());
        }
        demo.toggle_vertex(&mut self.view, index)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn set_explicit(&mut self, explicit: bool) -> Result<(), JsValue> {
        let Scene::Triangle(demo) = &mut self.scene else {
            return Err(JsError::new("The RGB triangle scene is not active").into());
        };
        demo.set_explicit(&mut self.view, explicit)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn set_quad_geometry(&mut self, explicit: bool, alternate: bool) -> Result<(), JsValue> {
        let Scene::Quad(demo) = &mut self.scene else {
            return Err(JsError::new("The indexed quad scene is not active").into());
        };
        demo.set_geometry(&mut self.view, explicit, alternate)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn try_invalid_index(&mut self) -> Result<String, JsValue> {
        let Scene::Quad(demo) = &self.scene else {
            return Err(JsError::new("The indexed quad scene is not active").into());
        };
        demo.try_invalid_index(&mut self.view)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn set_triangle_display(&mut self, display: &str) -> Result<(), JsValue> {
        let Scene::Quad(demo) = &mut self.scene else {
            return Err(JsError::new("The triangle edges scene is not active").into());
        };
        if demo.display.is_none() {
            return Err(JsError::new("The triangle edges scene is not active").into());
        }
        let display = match display {
            "fill" => TriangleDisplay::Fill,
            "lines" => TriangleDisplay::Lines,
            "overlay" => TriangleDisplay::Overlay,
            _ => return Err(JsError::new("Expected fill, lines or overlay").into()),
        };
        demo.set_display(&mut self.view, display);
        Ok(())
    }

    pub fn draw(&mut self, width: u32, height: u32) -> Result<(), JsValue> {
        self.view.resize(width, height);
        match &self.scene {
            Scene::PlanarPrimitives(demo) => demo.fit(&mut self.view, width, height),
            Scene::LocalWorldAxes(demo) => demo.apply(&mut self.view, width, height),
            _ => Ok(()),
        }
        .map_err(|error| JsError::new(&error.to_string()))?;
        self.view
            .draw(|| {})
            .map_err(|error| JsError::new(&error.to_string()).into())
    }

    pub fn move_axes_figure(&mut self, x: i8, y: i8) -> Result<(), JsValue> {
        self.axes()?.move_by(x, y);
        Ok(())
    }

    pub fn turn_axes_figure(&mut self, direction: i8) -> Result<(), JsValue> {
        self.axes()?.turn(direction);
        Ok(())
    }

    pub fn set_axes_settings(
        &mut self,
        local: bool,
        world: bool,
        length: f64,
        spacing: f64,
    ) -> Result<(), JsValue> {
        if self.axes()?.set_settings(local, world, length, spacing) {
            Ok(())
        } else {
            Err(JsError::new("Axis length or grid spacing out of range").into())
        }
    }

    pub fn set_planar(
        &mut self,
        shape: &str,
        segments: f64,
        size: f64,
        vertex_colors: bool,
        display: &str,
    ) -> Result<String, JsValue> {
        let Scene::PlanarPrimitives(demo) = &mut self.scene else {
            return Err(JsError::new("The Planar primitives scene is not active").into());
        };
        let shape = match shape {
            "triangle" => Shape::Triangle,
            "rectangle" => Shape::Rectangle,
            "circle" => Shape::Circle,
            "ring" => Shape::Ring,
            _ => return Err(JsError::new("Expected triangle, rectangle, circle or ring").into()),
        };
        let display = match display {
            "fill" => TriangleDisplay::Fill,
            "lines" => TriangleDisplay::Lines,
            "overlay" => TriangleDisplay::Overlay,
            _ => return Err(JsError::new("Expected fill, lines or overlay").into()),
        };
        let [min_segments, max_segments] = demo.segment_bounds();
        let [min_size, max_size] = demo.size_bounds();
        if segments.fract() != 0.0
            || !(f64::from(min_segments)..=f64::from(max_segments)).contains(&segments)
            || size.fract() != 0.0
            || !(f64::from(min_size)..=f64::from(max_size)).contains(&size)
        {
            return Err(JsError::new("Segments or size out of range").into());
        }
        demo.update(
            &mut self.view,
            Settings {
                shape,
                segments: segments as u32,
                size: size as u32,
                vertex_colors,
                display,
            },
        )
        .map_err(|error| JsError::new(&error.to_string()))?;
        Ok(demo.readout().to_owned())
    }

    pub fn move_pivot(&mut self, x: i8, y: i8) -> Result<(), JsValue> {
        self.pivot()?.move_by(x, y);
        Ok(())
    }

    pub fn set_pivot_paused(&mut self, paused: bool) -> Result<(), JsValue> {
        self.pivot()?.paused = paused;
        Ok(())
    }

    pub fn set_pivot_translate_first(&mut self, translate_first: bool) -> Result<(), JsValue> {
        self.pivot()?.translate_first = translate_first;
        Ok(())
    }

    pub fn set_pivot_lines(&mut self, lines: bool) -> Result<(), JsValue> {
        self.pivot()?.display = if lines {
            TriangleDisplay::Lines
        } else {
            TriangleDisplay::Fill
        };
        Ok(())
    }

    pub fn draw_pivot(&mut self, width: u32, height: u32, seconds: f32) -> Result<(), JsValue> {
        let Scene::Pivot(demo) = &mut self.scene else {
            return Err(JsError::new("The pivot scene is not active").into());
        };
        if width != 0 && height != 0 {
            demo.advance(seconds);
        }
        demo.apply(&mut self.view)
            .map_err(|error| JsError::new(&error.to_string()))?;
        self.draw(width, height)
    }

    pub fn set_clock_paused(&mut self, index: usize, paused: bool) -> Result<(), JsValue> {
        self.four_clocks()?
            .set_paused(index, paused)
            .ok_or_else(|| JsError::new("Expected a clock index from 0 to 3").into())
    }

    pub fn set_clock_lines(&mut self, lines: bool) -> Result<(), JsValue> {
        self.four_clocks()?.lines = lines;
        Ok(())
    }

    pub fn draw_four_clocks(
        &mut self,
        width: u32,
        height: u32,
        seconds: f32,
    ) -> Result<(), JsValue> {
        let Scene::FourClocks(demo) = &mut self.scene else {
            return Err(JsError::new("The Four clocks scene is not active").into());
        };
        demo.apply(&mut self.view, width, height, seconds)
            .map_err(|error| JsError::new(&error.to_string()))?;
        self.draw(width, height)
    }

    fn pivot(&mut self) -> Result<&mut PivotDemo, JsValue> {
        match &mut self.scene {
            Scene::Pivot(demo) => Ok(demo),
            _ => Err(JsError::new("The pivot scene is not active").into()),
        }
    }

    fn axes(&mut self) -> Result<&mut AxesDemo, JsValue> {
        match &mut self.scene {
            Scene::LocalWorldAxes(demo) => Ok(demo),
            _ => Err(JsError::new("The Local and world axes scene is not active").into()),
        }
    }

    fn four_clocks(&mut self) -> Result<&mut FourClocksDemo, JsValue> {
        match &mut self.scene {
            Scene::FourClocks(demo) => Ok(demo),
            _ => Err(JsError::new("The Four clocks scene is not active").into()),
        }
    }
}
