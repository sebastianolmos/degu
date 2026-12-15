#[cfg(not(target_arch = "wasm32"))]
fn main() -> Result<(), Box<dyn std::error::Error>> {
    degu_demo::run_native()
}

#[cfg(target_arch = "wasm32")]
fn main() {
    // The browser starts the library through its wasm-bindgen entry point.
}
