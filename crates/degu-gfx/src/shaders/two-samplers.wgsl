struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
}

// WGSL uniform layout, 16 bytes: split_x @ 0, weight @ 4, mode @ 8, reserved @ 12.
struct PairParameters {
    split_x: u32,
    weight: f32,
    mode: u32,
    reserved: u32,
}

@group(0) @binding(0) var<uniform> transform: mat3x4f;
@group(1) @binding(0) var texture_a: texture_2d<f32>;
@group(1) @binding(1) var sampler_a: sampler;
@group(1) @binding(2) var texture_b: texture_2d<f32>;
@group(1) @binding(3) var sampler_b: sampler;
@group(1) @binding(4) var<uniform> parameters: PairParameters;

@vertex
fn vertex_main(@location(0) position: vec2f, @location(1) uv: vec2f) -> VertexOutput {
    return VertexOutput(transform * vec3f(position, 1.0), uv);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let sample_a = textureSample(texture_a, sampler_a, input.uv);
    let sample_b = textureSample(texture_b, sampler_b, input.uv);
    let blended = mix(sample_a.rgb, sample_b.rgb, parameters.weight);
    let split = select(sample_b.rgb, sample_a.rgb, input.position.x < f32(parameters.split_x));
    let color = select(blended, split, parameters.mode == 0u);
    return vec4f(color, 1.0);
}
