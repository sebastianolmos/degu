use degu_gfx::{TriangleDisplay, View};
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

use crate::scenes::{
    four_clocks::FourClocksDemo,
    indexed_quad::QuadDemo,
    local_world_axes::browser::BrowserAxes,
    pivot::PivotDemo,
    planar_primitives::{DATA as PLANAR_DATA, PlanarDemo, Settings, Shape},
    rgb_triangle::TriangleDemo,
    surface_clear::browser::BrowserClear,
};

enum Scene {
    Triangle(TriangleDemo),
    Quad(QuadDemo),
    Pivot(PivotDemo),
    FourClocks(FourClocksDemo),
    PlanarPrimitives(PlanarDemo),
}

#[wasm_bindgen]
pub struct BrowserDemo {
    view: View,
    scene: Scene,
}

/// Select a lesson by its semantic key. The remaining legacy lessons share
/// BrowserDemo until their individual browser adapters are migrated.
#[wasm_bindgen]
pub async fn mount_lesson(canvas: HtmlCanvasElement, key: String) -> Result<JsValue, JsError> {
    let mut view = View::from_canvas(canvas).await?;
    let scene = match key.as_str() {
        "rgb-triangle" => TriangleDemo::new(&mut view).map(Scene::Triangle),
        "indexed-quad" => QuadDemo::new(&mut view, false).map(Scene::Quad),
        "triangle-edges" => QuadDemo::new(&mut view, true).map(Scene::Quad),
        "pivot" => PivotDemo::new(&mut view).map(Scene::Pivot),
        "four-clocks" => FourClocksDemo::new(&mut view).map(Scene::FourClocks),
        "planar-primitives" => PlanarDemo::new(&mut view).map(Scene::PlanarPrimitives),
        "local-world-axes" => return Ok(BrowserAxes::new(view)?.into()),
        _ => return Ok(BrowserClear::new(view)?.into()),
    }?;
    Ok(BrowserDemo { view, scene }.into())
}

#[wasm_bindgen]
impl BrowserDemo {
    pub fn planar_controls() -> String {
        PLANAR_DATA.to_owned()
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
        if let Scene::PlanarPrimitives(demo) = &self.scene {
            demo.fit(&mut self.view, width, height)
                .map_err(|error| JsError::new(&error.to_string()))?;
        }
        self.view
            .draw(|| {})
            .map_err(|error| JsError::new(&error.to_string()).into())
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

    fn four_clocks(&mut self) -> Result<&mut FourClocksDemo, JsValue> {
        match &mut self.scene {
            Scene::FourClocks(demo) => Ok(demo),
            _ => Err(JsError::new("The Four clocks scene is not active").into()),
        }
    }
}
