// The liquid itself: React Bits "LiquidDrag", https://reactbits.dev/components/liquid-drag. Licence: REACT_BITS_LICENSE.md.
// The formulas for the edge, lens, ripples, bow, colour split and shine, and their strengths, are the original ones.
// Changed here: it runs along y instead of x, and each slide is a picture of a whole page instead of a title and a product.
// The site's lines lie behind both pages. They are painted here once more: copying them from their own canvas is slow in Firefox.
// They keep moving, and the liquid bends them as it does the pages.
import { link, type Paint, type Shader } from './LineWaves.jsx'

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 fragColor;
uniform sampler2D pageA, pageB, lines;
uniform vec3 effects, ground;
uniform float share;
uniform float aspect, progress, velocity, pointerX;

float bell(float x) { return exp(-x * x); }

vec3 behind(vec2 p) {
  vec4 line = textureLod(lines, vec2(p.x, 1.0 - p.y * share), 0.0);
  return ground * (1.0 - line.a) + line.rgb;
}
vec3 at(sampler2D page, vec2 p, vec2 q, vec2 dx, vec2 dy) {
  vec4 c = textureGrad(page, p, dx, dy);
  return c.rgb + behind(q) * (1.0 - c.a);
}

vec3 slide(sampler2D page, vec2 p, float offset, float amount, float split) {
  vec2 light = (p - vec2(0.5, 0.30 - offset * 0.2)) * vec2(aspect, 1.0);
  vec2 q = p;
  p.y += offset * 0.26;
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec3 c = at(page, p, q, dx, dy);
  if (split >= 0.00005) {
    vec2 s = vec2(0.0, split);
    c.r = at(page, p - s, q - s, dx, dy).r;
    c.b = at(page, p + s, q + s, dx, dy).b;
  }
  return c + 0.094 * amount * exp(-2.55 * dot(light, light));
}

void main() {
  float amount = smoothstep(0.0, 0.18, min(progress, 1.0 - progress));
  float speed = clamp(velocity, -3.0, 3.0);
  float y = uv.x - pointerX;
  float bow = bell(y * 3.45);
  float curl = cos(uv.x * 6.28 - 0.45) * 0.017;
  float edge = 1.125 - 1.25 * progress + amount * (curl + 0.035 * speed - 0.185 * tanh(speed * 0.62) * bow);
  float d = uv.y - edge;
  float w = 1.0 + 0.08 * sin(uv.x * 5.4 - progress * 4.0) - 0.16 * bow;
  float x = d / w;
  float lens = bell(x * (14.0 + 2.0 * bow));
  float band = bell(x * 6.2);
  vec2 p = uv;
  p.y += (x * 1.22 * lens - 0.004 * sin(x * 48.0) * band + 0.012 * speed * band) * amount * effects.x;
  p.x += (y * 0.023 * lens + 0.013 * sin(uv.x * 7.5 + x * 21.0) * band) * amount * effects.x;
  float split = (0.006 * lens + 0.0018 * band) * effects.y * amount;
  float mixEdge = smoothstep(-0.014, 0.014, d);
  vec3 color;
  if (mixEdge < 1.0) color = slide(pageA, p, progress, amount, split);
  if (mixEdge > 0.0) {
    vec3 other = slide(pageB, p, progress - 1.0, amount, split);
    color = mixEdge == 1.0 ? other : mix(color, other, mixEdge);
  }
  float ridge = x + 0.023 * cos(uv.x * 6.28) + 0.008 + 0.008 * sin(uv.x * 14.0);
  float glint = smoothstep(-1.25, 1.25, speed);
  float gleam = 0.19 * bell(ridge * 63.0) + 0.095 * bell(ridge * 34.0);
  gleam += mix(0.23, 0.035, glint) * bell((ridge + 0.083) * 90.0);
  gleam += mix(0.052, 0.223, glint) * bell((ridge - 0.134) * 92.0);
  gleam += 0.075 * bell((ridge - 0.207) * 52.0) + 0.061 * bell((ridge + 0.174) * 44.0);
  color += amount * effects.z * (gleam * (1.0 - color * 0.62) + 0.13 * band * (0.53 - color));
  fragColor = vec4(color, 1.0);
}`
const [DISTORTION, DISPERSION, SHINE] = [1, 1, 1]

export type Liquid = { load(slot: 0 | 1, page: HTMLCanvasElement): void; behind(lines: { paint: Paint; wide: number; high: number; share: number }, light: boolean, ground: string): void; draw(progress: number, velocity: number, pointerX: number): void; readonly lost: boolean }
export function createLiquid(canvas: HTMLCanvasElement): Liquid | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  const at = Object.fromEntries(['aspect', 'progress', 'velocity', 'pointerX', 'effects', 'pageA', 'pageB', 'lines', 'ground', 'share'].map((k) => [k, gl.getUniformLocation(program, k)]))
  gl.uniform1i(at.pageA, 0)
  gl.uniform1i(at.pageB, 1)
  gl.uniform1i(at.lines, 2)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.uniform3f(at.effects, DISTORTION, DISPERSION, SHINE)
  const slots = [0, 1, 2].map((i) => {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i === 2 ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR)
    return null as HTMLCanvasElement | null
  })
  let size = ''
  const picture = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture // the third one, for the lines
  let waves: Shader | null | undefined
  const target = gl.createFramebuffer()
  return {
    get lost() { return gl.isContextLost() },
    load(slot, page) {
      if (slots[slot] === page) return
      slots[slot] = page
      gl.activeTexture(gl.TEXTURE0 + slot)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page)
      gl.generateMipmap(gl.TEXTURE_2D)
      if (canvas.width !== page.width || canvas.height !== page.height) [canvas.width, canvas.height] = [page.width, page.height]
    },
    behind({ paint, wide, high, share }, light, ground) {
      if (waves === undefined) waves = link(gl)
      if (waves) {
        if (size !== `${wide}x${high}`) {
          size = `${wide}x${high}`
          gl.activeTexture(gl.TEXTURE2)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, wide, high, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
          gl.bindFramebuffer(gl.FRAMEBUFFER, target)
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0)
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, target)
        paint(gl, waves, [0, 0], light, wide, high)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.useProgram(program)
      }
      gl.uniform1f(at.share, share)
      const n = parseInt(ground.slice(1), 16)
      gl.uniform3f(at.ground, (n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
    },
    draw(progress, velocity, pointerX) {
      gl.uniform1f(at.aspect, canvas.width / canvas.height)
      gl.uniform1f(at.progress, progress)
      gl.uniform1f(at.velocity, velocity)
      gl.uniform1f(at.pointerX, pointerX)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
  }
}
