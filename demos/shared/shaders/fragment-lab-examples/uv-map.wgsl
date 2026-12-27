@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let split = parameters.x;
    let red = step(split, uv.x);
    let green = step(0.5, uv.y);
    let blue = 1.0 - smoothstep(0.45, 0.55, uv.x);
    let grid_x = step(0.96, fract(uv.x * 8.0));
    let grid_y = step(0.96, fract(uv.y * 8.0));
    let grid = clamp(grid_x + grid_y, 0.0, 1.0);
    let color = vec3f(red, green, blue) * 0.75 + vec3f(1.0) * grid * 0.25;
    return vec4f(color, 1.0);
}
