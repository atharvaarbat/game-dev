import { HEAD } from './shaders.js';

/**
 * Where grass has been trodden: a small picture of the ground around the hero, seen from above, that remembers for each
 * spot which way and how far the grass there is pressed over. People press it down as they pass, and it slowly stands
 * up again, so a run through a meadow leaves a trail. Models look it up in their vertex shader, which costs next to
 * nothing however much grass there is.
 *
 * The picture wraps round: a spot keeps its place in it while the hero moves, and only the strip that comes into
 * reach is wiped.
 */
export const TREAD_SIZE = 32, TREAD_MAX = 12;
const CELLS = 256;

export const TREAD_VS = `${HEAD}
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
export const TREAD_FS = `${HEAD}
uniform sampler2D uBefore;
uniform vec2 uNow, uWas;                 // middle of the picture, this time and last time
uniform float uKeep, uDt;
uniform int uCount;
uniform vec4 uFeet[${TREAD_MAX}];        // xz, reach, weight
uniform vec2 uWay[${TREAD_MAX}];         // velocity
out vec4 oColor;
void main() {
  const float SIZE = ${TREAD_SIZE.toFixed(1)};
  vec2 uv = gl_FragCoord.xy / ${CELLS.toFixed(1)}, p = uv * SIZE;
  p += SIZE * round((uNow - p) / SIZE);
  vec2 bend = texelFetch(uBefore, ivec2(gl_FragCoord.xy), 0).xy, old = abs(p - uWas);
  if (max(old.x, old.y) > SIZE * 0.5) bend = vec2(0.0);
  // Barely touched grass is up again in a moment; what was stamped flat takes its time.
  float l = length(bend);
  if (l > 0.0) bend *= max(0.0, uKeep * l - uDt * 0.018) / l;
  for (int i = 0; i < uCount; i++) {
    vec2 d = p - uFeet[i].xy;
    float away = length(d), press = (1.0 - smoothstep(uFeet[i].z * 0.45, uFeet[i].z, away)) * uFeet[i].w, speed = length(uWay[i]);
    if (press <= 0.0) continue;
    // Pushed out of the way, and along with whoever pushes.
    vec2 way = normalize(d / max(away, 0.02) + uWay[i] / max(speed, 0.4) * min(speed, 1.5) * 0.9 + 1e-4);
    if (press > length(bend)) bend = mix(bend, way * press, min(1.0, uDt * 48.0));
  }
  oColor = vec4(bend, 0.0, 1.0);
}`;

export class Tread {
  constructor(gl, prog, target, wide) {
    Object.assign(this, { gl, prog, at: [0, 0] });
    this.pair = [0, 1].map(() => target(gl, CELLS, CELLS, 1, false, true && wide));
    for (const t of this.pair) {
      gl.bindTexture(gl.TEXTURE_2D, t.colors[0]);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    }
    this.on = wide;                      // eight bits could not hold which way
    this.wipe();
  }
  get texture() { return this.pair[0].colors[0]; }
  /** Every blade upright again: a new map. */
  wipe() {
    const { gl } = this;
    for (const t of this.pair) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }

  /** walkers: [{ pos, vel, reach, weight }]. Needs an empty vertex array bound and depth testing off. */
  update(walkers, middle, dt) {
    if (!this.on || dt <= 0) return;
    const { gl, prog: { p, u } } = this, [now, next] = this.pair, was = this.at, near = walkers.filter((w) => Math.abs(w.pos[0] - middle[0]) < TREAD_SIZE / 2 && Math.abs(w.pos[2] - middle[2]) < TREAD_SIZE / 2).slice(0, TREAD_MAX);
    this.at = [middle[0], middle[2]];
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindSampler(0, null);
    gl.bindTexture(gl.TEXTURE_2D, now.colors[0]);
    gl.uniform1i(u.uBefore, 0);
    gl.uniform2fv(u.uNow, this.at);
    gl.uniform2fv(u.uWas, was);
    gl.uniform1f(u.uKeep, Math.exp(-dt / 6.5));
    gl.uniform1f(u.uDt, dt);
    gl.uniform1i(u.uCount, near.length);
    if (near.length) {
      gl.uniform4fv(u.uFeet, near.flatMap((w) => [w.pos[0], w.pos[2], w.reach ?? 0.56, w.weight ?? 0.97]));
      gl.uniform2fv(u.uWay, near.flatMap((w) => [w.vel[0], w.vel[2]]));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb);
    gl.viewport(0, 0, CELLS, CELLS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.pair = [next, now];
  }
}
