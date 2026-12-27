struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) color: vec4f,
}

@group(0) @binding(0) var<uniform> transform: mat3x4f;

@vertex
fn vertex_main(@location(0) position: vec2f, @location(1) color: vec4f) -> VertexOutput {
    return VertexOutput(transform * vec3f(position, 1.0), color);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    // Straight-alpha input; output premultiplied linear color for the blend state.
    return vec4f(input.color.rgb * input.color.a, input.color.a);
}
