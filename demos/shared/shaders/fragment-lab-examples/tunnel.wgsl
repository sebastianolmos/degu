@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let p = uv * 2.0 - vec2f(1.0);
    let angle = atan2(p.y, p.x);
    let r = max(length(p), 0.001);
    let depth = 0.15 + parameters.x * 1.85;
    let rings = sin(12.0 / (r + 0.15) + depth * 8.0);
    let spokes = 0.5 + 0.5 * sin(angle * 10.0);
    let glow = smoothstep(0.0, 1.0, 0.5 + 0.5 * rings) * (0.35 + 0.65 * spokes);
    let dark = vec3f(0.02, 0.02, 0.05);
    let cyan = vec3f(0.1, 0.85, 1.0);
    return vec4f(mix(dark, cyan, glow), 1.0);
}
