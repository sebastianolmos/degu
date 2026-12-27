@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let p = uv * 2.0 - vec2f(1.0);
    let radius = length(p);
    let wave = 0.5 + 0.5 * sin(radius * 28.0 - parameters.x * 6.2831853);
    let deep = vec3f(0.02, 0.08, 0.18);
    let amber = vec3f(0.95, 0.55, 0.12);
    return vec4f(mix(deep, amber, wave), 1.0);
}
