struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) color: vec3f,
}

@group(0) @binding(0) var<uniform> transform: mat3x4f;

@vertex
fn vertex_main(@location(0) position: vec2f, @location(1) color: vec3f) -> VertexOutput {
    return VertexOutput(transform * vec3f(position, 1.0), color);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    // The rasterizer interpolates the vertex colors across the triangle.
    return vec4f(input.color, 1.0);
}

@fragment
fn fragment_edge() -> @location(0) vec4f {
    return vec4f(1.0);
}
