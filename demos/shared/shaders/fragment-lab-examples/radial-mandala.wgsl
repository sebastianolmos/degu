@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let p = uv * 2.0 - vec2f(1.0);
    let r = length(p);
    let angle = atan2(p.y, p.x);
    let petals = 0.5 + 0.5 * cos(angle * 8.0 + r * (6.0 + parameters.x * 18.0));
    let rings = 0.5 + 0.5 * sin(r * 34.0);
    let mask = smoothstep(0.02, 0.08, petals * rings);
    let dark = vec3f(0.08, 0.02, 0.14);
    let gold = vec3f(1.0, 0.70, 0.25);
    let fade = 1.0 - smoothstep(0.85, 1.05, r);
    return vec4f(mix(dark, gold, mask) * fade, 1.0);
}
