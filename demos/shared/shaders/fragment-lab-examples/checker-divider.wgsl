@group(1) @binding(0) var<uniform> parameters: vec4f;

@fragment
fn fragment_main(@location(0) uv: vec2f) -> @location(0) vec4f {
    let p = uv * 2.0 - vec2f(1.0);
    let cell = floor(uv * 12.0);
    let checker = fract((cell.x + cell.y) * 0.5) * 2.0;
    let amber = vec3f(1.0, 0.5, 0.0);
    let turquoise = vec3f(0.0, 0.5, 0.5);
    let base = mix(amber, turquoise, checker);
    let vignette = 1.0 - smoothstep(0.55, 1.05, length(p));
    let split_x = parameters.x * 2.0 - 1.0;
    let line = 1.0 - smoothstep(0.0, 0.035, abs(p.x - split_x));
    let color = base * (0.35 + 0.65 * vignette) + vec3f(1.0, 0.9, 0.7) * line;
    return vec4f(color, 1.0);
}
