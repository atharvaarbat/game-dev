import { MAT } from './materials.js';
import { BAYER, HEAD } from './shaders.js';
import { SKYLIGHT } from './surfaces.js';

// Passes over the finished 3D picture: contact shade, mirror images, and developing it for the screen.

const PLACE = `
uniform sampler2D uData, uDepth;
uniform vec3 uForward, uCamRight, uCamUp;
uniform vec2 uNearFar, uLens;
int tag(ivec2 t) { return int(texelFetch(uData, t, 0).a * 255.0 + 0.5); }
float metres(float depth) { return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - (depth * 2.0 - 1.0) * (uNearFar.y - uNearFar.x)); }
/** Position relative to the eye, in world axes. */
vec3 place(ivec2 t, vec2 size) {
  vec2 p = ((vec2(t) + 0.5) / size * 2.0 - 1.0) * uLens;
  return (uForward + uCamRight * p.x + uCamUp * p.y) * metres(texelFetch(uDepth, t, 0).r);
}`;

/**
 * Contact shading. Corners, eaves and the ground under things get less light from the sky, which
 * is what seats an object on the ground. Worked out at half size; SPREAD_FS smooths it.
 */
export const OCCLUSION_FS = `${HEAD}
${PLACE}
out vec4 oColor;
${BAYER}
void main() {
  const float REACH = 1.1;                  // metres
  const int N = 12;
  ivec2 whole = textureSize(uDepth, 0), t = min(ivec2(gl_FragCoord.xy) * 2 + 1, whole - 1);
  int m = tag(t);
  oColor = vec4(1.0);
  if (m >= 128 || m == 0 || m == ${MAT.PAPER} || m == ${MAT.FIRE} || m == ${MAT.WATER} || m == ${MAT.SKY}) return;
  vec2 size = vec2(whole);
  vec3 at = place(t, size), n = texelFetch(uData, t, 0).xyz * 2.0 - 1.0;
  float z = dot(at, uForward), wide = min(REACH / (uLens.y * z) * size.y * 0.5, size.y * 0.14);
  if (wide < 1.5) return;
  float spin = bayer4(t / 2) * 6.2832, sum = 0.0;
  for (int i = 0; i < N; i++) {
    float k = (float(i) + 0.5) / float(N), a = spin + float(i) * 2.39996;
    ivec2 s = t + ivec2(round(vec2(cos(a), sin(a)) * wide * k));
    if (any(lessThan(s, ivec2(0))) || any(greaterThanEqual(s, whole))) continue;
    vec3 v = place(s, size) - at;
    float d2 = dot(v, v), near = max(0.0, 1.0 - d2 / (REACH * REACH));
    sum += max(0.0, dot(v, n) - 0.035) / (d2 + 0.02) * near * near;
  }
  float open = clamp(1.0 - sum / float(N) * 1.7, 0.0, 1.0);
  if (m == ${MAT.GRASS} || m == ${MAT.FOLIAGE}) open = mix(1.0, open, 0.75);
  oColor = vec4(open);
}`;

/** Lays the shade over the picture, averaging 4x4 samples that lie on the same surface. */
export const SPREAD_FS = `${HEAD}
${PLACE}
uniform sampler2D uShade;
out vec4 oColor;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy), whole = textureSize(uShade, 0) - 1;
  int m = tag(t);
  oColor = vec4(1.0);
  if (m >= 128 || m == ${MAT.SKY} || m == 0) return;
  float z = metres(texelFetch(uDepth, t, 0).r), sum = 0.0, n = 0.0;
  ivec2 b = (t - 3) / 2, most = textureSize(uDepth, 0) - 1;
  for (int i = 0; i < 16; i++) {
    ivec2 s = clamp(b + ivec2(i & 3, i >> 2), ivec2(0), whole);
    float other = metres(texelFetch(uDepth, min(s * 2 + 1, most), 0).r), w = 1.0 / (0.02 + abs(other - z) / z * 12.0);
    sum += texelFetch(uShade, s, 0).r * w; n += w;
  }
  oColor = vec4(mix(vec3(0.20, 0.20, 0.24), vec3(1.0), sum / n), 1.0);
}`;

/**
 * What water and wet ground mirror: follow the reflected ray through the picture until it meets something,
 * or take the sky if it leaves. Added to pixels whose alpha says they are smooth enough.
 */
export const REFLECT_FS = `${HEAD}
precision highp sampler2DArray;
${PLACE}
uniform sampler2D uLit, uHalf;            // the picture, and a half-size copy to take reflections from
uniform mat4 uViewProj;
uniform vec3 uCam, uSky, uEarth;
out vec4 oColor;
${BAYER}
${SKYLIGHT}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  float k = texelFetch(uLit, t, 0).a;
  oColor = vec4(0.0);
  if (k < 0.004) return;
  vec2 size = vec2(textureSize(uDepth, 0));
  vec3 at = place(t, size), n = normalize(texelFetch(uData, t, 0).xyz * 2.0 - 1.0), dir = reflect(normalize(at), n);
  dir.y = max(dir.y, 0.01);
  dir = normalize(dir);
  vec3 seen = skyColor(dir, 1.5);
  float far = 0.0, step_ = 0.10 + length(at) * 0.012, was = 0.0, hit = -1.0;
  far = step_ * bayer4(t);
  vec2 uv;
  for (int i = 0; i < 30; i++) {
    was = far; far += step_; step_ *= 1.17;
    vec4 p = uViewProj * vec4(uCam + at + dir * far, 1.0);
    if (p.w < 0.05) break;
    uv = p.xy / p.w * 0.5 + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
    float there = metres(textureLod(uDepth, uv, 0.0).r), gap = p.w - there;
    if (gap > 0.0 && gap < step_ * 1.6 + 0.25) { hit = far; break; }
  }
  if (hit > 0.0) {
    float lo = was, hi = hit;
    for (int i = 0; i < 5; i++) {
      float mid = (lo + hi) * 0.5;
      vec4 p = uViewProj * vec4(uCam + at + dir * mid, 1.0);
      uv = p.xy / p.w * 0.5 + 0.5;
      if (p.w > metres(textureLod(uDepth, uv, 0.0).r)) hi = mid; else lo = mid;
    }
    vec2 rim = smoothstep(vec2(0.0), vec2(0.07), uv) * smoothstep(vec2(0.0), vec2(0.07), 1.0 - uv);
    seen = mix(seen, min(textureLod(uHalf, uv, 0.0).rgb, vec3(12.0)), rim.x * rim.y);
  }
  oColor = vec4(seen * k, 0.0);
}`;

/**
 * Develops linear light into what the screen shows, the way film does: highlights roll off instead of clipping, and
 * bright things bleed a little light into their surroundings. Written as the square root, close to what screens expect.
 */
export const DEVELOP_FS = `${HEAD}
uniform sampler2D uLit, uGlow;
uniform float uBloom, uExposure;
out vec4 oColor;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec3 c = max(texelFetch(uLit, t, 0).rgb, 0.0);
  if (uBloom > 0.0) {
    vec2 uv = gl_FragCoord.xy / vec2(textureSize(uLit, 0));
    vec3 g = vec3(0.0);
    for (int l = 1; l < 6; l++) {
      vec2 px = 0.75 / vec2(textureSize(uGlow, l));
      for (int i = 0; i < 4; i++) g += textureLod(uGlow, uv + (vec2(i & 1, i >> 1) - 0.5) * px * 1.4, float(l)).rgb * 0.05;
    }
    c = mix(c, g, uBloom);
  }
  c *= uExposure;
  // ACES curve (Narkowicz fit). Half of it goes by the brightest channel, so lamp light stays amber instead of washing out.
  float top = max(c.r, max(c.g, c.b));
  vec3 each = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  float whole = top * (2.51 * top + 0.03) / (top * (2.43 * top + 0.59) + 0.14);
  c = mix(each, c / max(top, 1e-4) * whole, 0.5);
  c = sqrt(clamp(c, 0.0, 1.0));
  oColor = vec4(mix(c, c * c * (3.0 - 2.0 * c), 0.22), 1.0);          // a little more contrast, as film has
}`;
