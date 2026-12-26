struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
}

// WGSL uniform layout, 24 bytes: strength @ 0, phase @ 8, noise_enabled @ 16, reserved @ 20.
struct DistortionParameters {
    strength: vec2f,
    phase: vec2f,
    noise_enabled: u32,
    reserved: u32,
}

@group(0) @binding(0) var<uniform> transform: mat3x4f;
@group(1) @binding(0) var color_texture: texture_2d<f32>;
@group(1) @binding(1) var color_sampler: sampler;
@group(1) @binding(2) var noise_texture: texture_2d<f32>;
@group(1) @binding(3) var noise_sampler: sampler;
@group(1) @binding(4) var<uniform> parameters: DistortionParameters;

const TAU: f32 = 6.283185307179586;

@vertex
fn vertex_main(@location(0) position: vec2f, @location(1) uv: vec2f) -> VertexOutput {
    return VertexOutput(transform * vec3f(position, 1.0), uv);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let wave_x = sin((input.uv.y + parameters.phase.x) * TAU);
    let wave_y = sin((input.uv.x + parameters.phase.y) * TAU);
    let noise_r = textureSample(
        noise_texture,
        noise_sampler,
        input.uv + vec2f(parameters.phase.x, 0.0),
    ).r;
    let noise_g = textureSample(
        noise_texture,
        noise_sampler,
        input.uv + vec2f(0.0, parameters.phase.y),
    ).g;
    let disturbed_x = (wave_x + (noise_r * 2.0 - 1.0)) * 0.5;
    let disturbed_y = (wave_y + (noise_g * 2.0 - 1.0)) * 0.5;
    let enabled = parameters.noise_enabled != 0u;
    let offset = vec2f(
        select(wave_x, disturbed_x, enabled) * parameters.strength.x,
        select(wave_y, disturbed_y, enabled) * parameters.strength.y,
    );
    let color = textureSample(color_texture, color_sampler, input.uv + offset).rgb;
    return vec4f(color, 1.0);
}
