import { HEAD } from './shaders.js';

/**
 * Bloom: light brighter than the picture can show spills over its edges, as it does in an eye or a lens.
 *
 * The bright part of the picture is halved again and again, each time through a wide soft filter, and then added
 * back together from small to large. The small steps give a tight glow round a flame, the large ones a haze that
 * fills the street. Working in steps is what makes it both smooth and cheap: the widest glow is a few dozen pixels.
 */
const LEVELS = 7;
/** How much each step adds, from the tight glow to the widest haze. */
const SPREAD = [0.90, 0.95, 1.0, 1.0, 0.95, 0.85];

const IO = `${HEAD}
uniform sampler2D uFrom;
uniform vec2 uStep;            // one pixel of uFrom
in vec2 vAt;
out vec4 oColor;
`;
export const BLOOM_VS = `${HEAD}
out vec2 vAt;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vAt = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
/** What is bright enough to glow. A soft knee lets things grow into it, so that a flickering lamp does not pop. */
export const BRIGHT_FS = `${IO}
uniform float uExposure, uFrom_, uKnee;
vec3 take(vec2 d) {
  vec3 c = min(textureLod(uFrom, vAt + d * uStep, 0.0).rgb * uExposure, vec3(40.0));
  float top = max(c.r, max(c.g, c.b)), soft = clamp(top - uFrom_ + uKnee, 0.0, 2.0 * uKnee);
  return c * max(soft * soft / (4.0 * uKnee), top - uFrom_) / max(top, 1e-4);
}
void main() {
  // Averaged so that one glinting pixel counts for little: wet stones would sparkle and swim otherwise.
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 5; i++) {
    vec3 c = take(vec2[5](vec2(0.0), vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0))[i]);
    float w = (i == 0 ? 2.0 : 1.0) / (1.0 + max(c.r, max(c.g, c.b)));
    sum += vec4(c * w, w);
  }
  oColor = vec4(sum.rgb / sum.a, 1.0);
}`;
/** Half the size: 13 samples in five overlapping squares, which neither shimmers nor turns blocky. */
export const SHRINK_FS = `${IO}
vec3 at(float x, float y) { return textureLod(uFrom, vAt + vec2(x, y) * uStep, 0.0).rgb; }
void main() {
  vec3 c = at(0.0, 0.0) * 0.125;
  c += (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.125;
  c += (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0)) * 0.0625;
  c += (at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0)) * 0.03125;
  oColor = vec4(c, 1.0);
}`;
/** Twice the size, through a tent. `uTint`: the widest glow has crossed the most air and is the warmest. */
export const GROW_FS = `${IO}
uniform vec3 uTint;
vec3 at(float x, float y) { return textureLod(uFrom, vAt + vec2(x, y) * uStep, 0.0).rgb; }
void main() {
  vec3 c = at(0.0, 0.0) * 4.0 + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0 + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  oColor = vec4(c / 16.0 * uTint, 1.0);
}`;
export const BLOOM_PROGRAMS = { bright: [BLOOM_VS, BRIGHT_FS], shrink: [BLOOM_VS, SHRINK_FS], grow: [BLOOM_VS, GROW_FS] };

export class Bloom {
  constructor(gl, progs, target, wide) { Object.assign(this, { gl, progs, target, wide, steps: [] }); }

  resize(w, h) {
    const { gl } = this;
    for (const s of this.steps) s.dispose();
    this.steps = [];
    for (let i = 0; i < LEVELS && Math.min(w, h) > 8; i++) {
      w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));
      const t = this.target(gl, w, h, 1, false, this.wide);
      gl.bindTexture(gl.TEXTURE_2D, t.colors[0]);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      this.steps.push(t);
    }
  }
  get texture() { return this.steps[0].colors[0]; }

  pass(prog, from, w, h, to, uniforms = {}) {
    const { gl } = this, { p, u } = this.progs[prog];
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from);
    gl.uniform1i(u.uFrom, 0);
    gl.uniform2f(u.uStep, 1 / w, 1 / h);
    for (const [name, v] of Object.entries(uniforms)) if (Array.isArray(v)) gl.uniform3fv(u[name], v); else gl.uniform1f(u[name], v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, to.w, to.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Works out the glow of `source`. Needs an empty vertex array bound and depth testing off. */
  draw(source, w, h, { exposure, from = 1.0, knee = 0.55 }) {
    const { gl, steps } = this;
    this.pass('bright', source, w, h, steps[0], { uExposure: exposure, uFrom_: from, uKnee: knee });
    for (let i = 1; i < steps.length; i++) this.pass('shrink', steps[i - 1].colors[0], steps[i - 1].w, steps[i - 1].h, steps[i]);
    // Each step is weighted where it stands and the wider one is added on top, so no extra images are needed.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.CONSTANT_ALPHA);
    for (let i = steps.length - 2; i >= 0; i--) {
      gl.blendColor(0, 0, 0, SPREAD[i] ?? 0.8);
      const k = i / (steps.length - 1);
      this.pass('grow', steps[i + 1].colors[0], steps[i + 1].w, steps[i + 1].h, steps[i], { uTint: [1, 1 - 0.10 * k, 1 - 0.24 * k] });
    }
    gl.disable(gl.BLEND);
  }
}
