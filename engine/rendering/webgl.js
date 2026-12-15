import { capacity, stride } from './batch.js'

// The colour canvas stays in 2D. Only the small water atlas crosses into a
// texture. All the other passes use one instanced draw per visible space.
const vertex = `#version 300 es
layout(location=0) in vec4 bounds;
layout(location=1) in vec4 color;
layout(location=2) in vec4 brush;
uniform vec2 resolution;
flat out vec4 tint;
flat out vec3 kind;
flat out vec2 size;
out vec2 local;
void main(){
  vec2 corner=vec2(gl_VertexID & 1, gl_VertexID >> 1);
  size=bounds.zw;
  local=corner*size;
  vec2 p=(bounds.xy+local)/resolution;
  gl_Position=vec4(p*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  tint=vec4(color.rgb/255.,color.a);
  kind=brush.xyz;
}`

const fragment = `#version 300 es
precision highp float;
flat in vec4 tint;
flat in vec3 kind;
flat in vec2 size;
in vec2 local;
uniform sampler2D reflected;
out vec4 pixel;
void main(){
  vec4 c=tint;
  if(kind.x==1.){
    vec2 p=(floor(local)+.5)*2./size-1.;
    float band=floor(length(p)*7.);
    float level=max(0.,7.-band)/7.;
    c.a*=level*level;
  }else if(kind.x==2.){
    c*=texelFetch(reflected,ivec2(kind.yz+floor(local)),0);
  }
  pixel=vec4(c.rgb*c.a,c.a);
}`

export function webgl(target) {
  const gl = target.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  })
  if (!gl) return
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return
  }
  gl.useProgram(program)
  gl.disable(gl.DITHER)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  const resolution = gl.getUniformLocation(program, 'resolution')
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, capacity * stride * 4, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, stride * 4, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }
  const texture = gl.TEXTURE_2D
  gl.bindTexture(texture, gl.createTexture())
  gl.texParameteri(texture, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(texture, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texImage2D(texture, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  let width = 1,
    height = 1
  return (batch, source, clip) => {
    const { width: w, height: h, count, data } = batch
    gl.viewport(0, 0, w, h)
    gl.uniform2f(resolution, w, h)
    if (clip) {
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(clip.x, h - clip.y - clip.h, clip.w, clip.h)
    } else gl.disable(gl.SCISSOR_TEST)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (!count) return
    if (batch.mirrored) {
      if (width !== source.width || height !== source.height) {
        width = source.width
        height = source.height
        gl.texImage2D(texture, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      }
      gl.texSubImage2D(texture, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source)
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * stride)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
  }
}
