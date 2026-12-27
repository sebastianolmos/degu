// parameters.x is the split in [0, 1]; UV.x increases left to right.
@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let amber = vec3f(1.0, 0.5, 0.0);
    let turquoise = vec3f(0.0, 0.5, 0.5);
    let color = mix(amber, turquoise, step(parameters.x, uv.x));
    return vec4f(color, 1.0);
}
