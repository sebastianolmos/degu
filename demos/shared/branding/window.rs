use winit::window::{Icon, Window, WindowAttributes};

pub fn window_attributes(_app_id: &str) -> WindowAttributes {
    const SIZE: u32 = 48;
    const RGBA: &[u8; (SIZE * SIZE * 4) as usize] = include_bytes!("degu.rgba");

    let icon = Icon::from_rgba(RGBA.to_vec(), SIZE, SIZE).expect("valid DEGU window icon");
    let attributes = Window::default_attributes().with_window_icon(Some(icon));
    #[cfg(target_os = "linux")]
    let attributes = {
        use winit::platform::wayland::WindowAttributesExtWayland;
        attributes.with_name(_app_id, _app_id)
    };
    attributes
}
