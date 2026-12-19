#[path = "branding/windows.rs"]
mod branding;

fn main() {
    branding::link_icon("branding");
}
