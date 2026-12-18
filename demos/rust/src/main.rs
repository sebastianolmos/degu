#[cfg(not(target_arch = "wasm32"))]
fn main() -> std::process::ExitCode {
    let result = if std::env::args_os().nth(1).as_deref() == Some("rgb-triangle".as_ref()) {
        degu_demo::run_triangle()
    } else {
        degu_demo::run_native()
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
