#[path = "../shared/branding/windows.rs"]
mod branding;

fn main() {
    branding::link_icon("../shared/branding");
}
