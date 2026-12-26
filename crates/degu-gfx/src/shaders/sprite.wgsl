struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
}

struct SpriteParameters {
    tint: vec3f,
    flip_x: f32,
}

@group(0) @binding(0) var<uniform> transform: mat3x4f;
@group(1) @binding(0) var image: texture_2d<f32>;
@group(1) @binding(1) var image_sampler: sampler;
@group(2) @binding(0) var<uniform> sprite: SpriteParameters;

@vertex
fn vertex_main(@location(0) position: vec2f, @location(1) uv: vec2f) -> VertexOutput {
    let u = select(uv.x, 1.0 - uv.x, sprite.flip_x != 0.0);
    return VertexOutput(transform * vec3f(position, 1.0), vec2f(u, uv.y));
}

// The sRGB view returns linear RGB already weighted by alpha before filtering.
@fragment
fn blend(input: VertexOutput) -> @location(0) vec4f {
    let color = textureSample(image, image_sampler, input.uv);
    return vec4f(color.rgb * sprite.tint, color.a);
}

@fragment
fn cutout(input: VertexOutput) -> @location(0) vec4f {
    let color = textureSample(image, image_sampler, input.uv);
    if color.a < 0.5 {
        discard;
    }
    return vec4f((color.rgb / color.a) * sprite.tint, 1.0);
}
