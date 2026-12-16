struct Vertex {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
}

// A single triangle spans the viewport. The viewport excludes the black bars.
@vertex fn vertex(@builtin(vertex_index) index: u32) -> Vertex {
    let uv = array<vec2f, 3>(vec2f(0, 0), vec2f(2, 0), vec2f(0, 2))[index];
    return Vertex(vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0, 1), uv);
}

@group(0) @binding(0) var frame: texture_2d<f32>;

@fragment fn fragment(input: Vertex) -> @location(0) vec4f {
    let pixel = vec2i(input.uv * vec2f(textureDimensions(frame)));
    return vec4f(textureLoad(frame, pixel, 0).rgb, 1.0);
}
