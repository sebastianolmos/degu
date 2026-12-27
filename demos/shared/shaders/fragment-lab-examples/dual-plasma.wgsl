@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let p = uv * 2.0 - vec2f(1.0);
    let a = sin(p.x * 5.0 + sin(p.y * 4.0) * 1.5);
    let b = sin(p.y * 6.0 + cos(p.x * 3.0) * 1.8);
    let v = 0.5 + 0.5 * sin((a + b) * 3.14159265);
    let left = mix(vec3f(0.02, 0.12, 0.25), vec3f(0.0, 0.75, 0.65), v);
    let right = mix(vec3f(0.30, 0.04, 0.10), vec3f(1.0, 0.45, 0.05), v);
    let side = step(parameters.x, uv.x);
    return vec4f(mix(left, right, side), 1.0);
}
