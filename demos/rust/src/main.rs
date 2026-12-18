#[cfg(not(target_arch = "wasm32"))]
fn main() -> std::process::ExitCode {
    let argument = std::env::args_os().nth(1);
    let result = match argument.as_deref().and_then(std::ffi::OsStr::to_str) {
        Some("rgb-triangle") => degu_demo::run_triangle(),
        Some("indexed-quad") => degu_demo::run_indexed_quad(),
        Some("triangle-edges") => degu_demo::run_triangle_edges(),
        Some("pivot") => degu_demo::run_pivot(),
        Some("four-clocks") => degu_demo::run_four_clocks(),
        Some("planar-primitives") => degu_demo::run_planar_primitives(),
        Some("local-world-axes") => degu_demo::run_local_world_axes(),
        _ => degu_demo::run_native(),
    };
    if let Err(error) = result {
        eprintln!("{error}");
        return std::process::ExitCode::FAILURE;
    }
    std::process::ExitCode::SUCCESS
}

#[cfg(target_arch = "wasm32")]
fn main() {
    // The browser starts the library through its wasm-bindgen entry point.
}
