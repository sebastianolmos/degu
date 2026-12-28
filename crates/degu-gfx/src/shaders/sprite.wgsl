struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
}

struct SpriteParameters {
    tint: vec3f,
    flip_x: f32,
    uv_origin: vec2f,
    uv_size: vec2f,
    uv_min: vec2f,
    uv_max: vec2f,
}

@group(0) @binding(0) var<uniform> transform: mat3x4f;
@group(1) @binding(0) var image: texture_2d<f32>;
@group(1) @binding(1) var image_sampler: sampler;
@group(2) @binding(0) var<uniform> sprite: SpriteParameters;
// Each sprite group selects an aligned range of this uniform. x is grayscale in [0, 1].
@group(3) @binding(0) var<uniform> group_parameters: vec4f;

@vertex
fn vertex_main(@location(0) position: vec2f, @location(1) uv: vec2f) -> VertexOutput {
    let u = select(uv.x, 1.0 - uv.x, sprite.flip_x != 0.0);
    let mapped = sprite.uv_origin + vec2f(u, uv.y) * sprite.uv_size;
    return VertexOutput(transform * vec3f(position, 1.0), mapped);
}

fn sample(uv: vec2f) -> vec4f {
    // Clamp after interpolation so the quad still spans region edges, while filtering
    // stays within the centers of the first and last texels of the region.
    let clamped = clamp(uv, sprite.uv_min, sprite.uv_max);
    return textureSample(image, image_sampler, clamped);
}

fn apply_grayscale(rgb: vec3f) -> vec3f {
    let average = (rgb.r + rgb.g + rgb.b) / 3.0;
    return mix(rgb, vec3f(average), group_parameters.x);
}

// The sRGB view returns linear RGB already weighted by alpha before filtering.
@fragment
fn blend(input: VertexOutput) -> @location(0) vec4f {
    let color = sample(input.uv);
    let rgb = color.rgb * sprite.tint;
    return vec4f(apply_grayscale(rgb), color.a);
}

@fragment
fn cutout(input: VertexOutput) -> @location(0) vec4f {
    let color = sample(input.uv);
    if color.a < 0.5 {
        discard;
    }
    let rgb = (color.rgb / color.a) * sprite.tint;
    return vec4f(apply_grayscale(rgb), 1.0);
}
