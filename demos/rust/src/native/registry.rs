use std::error::Error;

use super::{NativeEntry, run_scene};
use crate::scenes::{
    atlas_playback, collision_circles, concurrent_touches, four_clocks, fragment_lab,
    grayscale_transition, independent_clocks, indexed_quad, input_recovery, local_world_axes,
    minimal_inspector, moon_orbit, orthographic_view, pivot, planar_primitives, rgb_triangle,
    scene_tree, scrolling_layers, sprites_and_alpha, surface_clear, texture_sampling, two_samplers,
    water_on_a_quad,
};

const ENTRIES: &[&NativeEntry] = &[
    &surface_clear::NATIVE,
    &rgb_triangle::NATIVE,
    &indexed_quad::NATIVE,
    &indexed_quad::TRIANGLE_EDGES_NATIVE,
    &pivot::NATIVE,
    &four_clocks::NATIVE,
    &planar_primitives::NATIVE,
    &local_world_axes::NATIVE,
    &input_recovery::NATIVE,
    &orthographic_view::NATIVE,
    &minimal_inspector::NATIVE,
    &independent_clocks::NATIVE,
    &texture_sampling::NATIVE,
    &sprites_and_alpha::NATIVE,
    &scene_tree::NATIVE,
    &moon_orbit::NATIVE,
    &two_samplers::NATIVE,
    &water_on_a_quad::NATIVE,
    &fragment_lab::NATIVE,
    &atlas_playback::NATIVE,
    &scrolling_layers::NATIVE,
    &collision_circles::NATIVE,
    &grayscale_transition::NATIVE,
    &concurrent_touches::NATIVE,
];

fn lookup(key: Option<&str>) -> &'static NativeEntry {
    ENTRIES
        .iter()
        .copied()
        .find(|entry| Some(entry.key) == key)
        .unwrap_or(&surface_clear::NATIVE)
}

pub fn run_native_lesson(key: Option<&str>) -> Result<(), Box<dyn Error>> {
    run_scene(lookup(key))
}

pub fn run_native() -> Result<(), Box<dyn Error>> {
    run_native_lesson(None)
}

pub fn run_triangle() -> Result<(), Box<dyn Error>> {
    run_scene(&rgb_triangle::NATIVE)
}

pub fn run_indexed_quad() -> Result<(), Box<dyn Error>> {
    run_scene(&indexed_quad::NATIVE)
}

pub fn run_triangle_edges() -> Result<(), Box<dyn Error>> {
    run_scene(&indexed_quad::TRIANGLE_EDGES_NATIVE)
}

pub fn run_pivot() -> Result<(), Box<dyn Error>> {
    run_scene(&pivot::NATIVE)
}

pub fn run_four_clocks() -> Result<(), Box<dyn Error>> {
    run_scene(&four_clocks::NATIVE)
}

pub fn run_planar_primitives() -> Result<(), Box<dyn Error>> {
    run_scene(&planar_primitives::NATIVE)
}

pub fn run_local_world_axes() -> Result<(), Box<dyn Error>> {
    run_scene(&local_world_axes::NATIVE)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn every_catalog_lesson_for_native_has_one_registry_entry() {
        let catalog: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("../../../shared/catalog.json")).unwrap();
        let expected: BTreeSet<_> = catalog
            .iter()
            .filter(|lesson| {
                lesson["clients"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|c| c == "rust-native")
            })
            .map(|lesson| lesson["key"].as_str().unwrap())
            .collect();
        let actual: BTreeSet<_> = ENTRIES.iter().map(|entry| entry.key).collect();
        assert_eq!(actual.len(), ENTRIES.len());
        assert_eq!(actual, expected);
        for key in expected {
            assert_eq!(lookup(Some(key)).key, key);
        }
        assert_eq!(lookup(None).key, "surface-clear");
        assert_eq!(lookup(Some("unknown")).key, "surface-clear");
    }
}
