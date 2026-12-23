import { BEAMS } from './beams.js';
import { MAT } from './materials.js';
import { BAYER, HEAD, NOISE } from './shaders.js';

/**
 * The painted style: the 3D image redrawn as a small gouache-and-pixel painting.
 * One output texel per chunky pixel.
 *
 *   dabs     a Kuwahara filter: each pixel takes the calmest patch around it, which
 *            flattens texture into brush marks but keeps edges crisp
 *   shafts   sunlight added up along the view ray through the shadow map
 *   grade    shadows lean to deep teal, light to warm yellow
 *   palette  few steps of brightness and hue, dithered only where two steps meet
 */
export const PAINT_FS = `${HEAD}
uniform sampler2D uColor, uData, uDepth;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMat;
uniform vec2 uCell, uOrigin, uToScene, uScreen, uNearFar, uLens;
uniform ivec2 uCellShift;
uniform vec3 uCam, uForward, uCamRight, uCamUp, uMoonDir, uSunColor, uSky;
uniform float uTime, uMist, uRain, uSnow, uPaper;
layout(location=0) out vec4 oColor;
${BAYER}
${NOISE}
${BEAMS}
uniform vec3 uPalette[32];
uniform int uPaletteSize;
const vec3 LUMA = vec3(0.30, 0.59, 0.11);

ivec2 texel(vec2 px) { return clamp(ivec2(px * uToScene), ivec2(0), textureSize(uColor, 0) - 1); }
int tag(ivec2 t) { return int(texelFetch(uData, t, 0).a * 255.0 + 0.5); }
float viewDepth(ivec2 t) {
  float d = texelFetch(uDepth, t, 0).r * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / (uNearFar.y + uNearFar.x - d * (uNearFar.y - uNearFar.x));
}

/** Calmest of the four 3x3 patches that meet at this pixel. Ignores the hero and raindrops. */
vec3 dab(vec2 mid, vec3 fallback, float size) {
  vec3 best = fallback;
  float least = 1e9;
  for (int q = 0; q < 4; q++) {
    vec2 side = vec2((q & 1) * 2 - 1, (q >> 1) * 2 - 1);
    vec3 sum = vec3(0.0);
    float lum = 0.0, lum2 = 0.0, n = 0.0;
    for (int i = 0; i < 9; i++) {
      ivec2 t = texel(mid + side * vec2(i % 3, i / 3) * uCell * size);
      if (tag(t) >= 128) continue;
      vec3 c = texelFetch(uColor, t, 0).rgb;
      float l = dot(c, LUMA);
      sum += c; lum += l; lum2 += l * l; n += 1.0;
    }
    if (n < 1.0) continue;
    float spread = lum2 / n - (lum / n) * (lum / n) + (n < 5.0 ? 0.01 : 0.0);
    if (spread < least) { least = spread; best = sum / n; }
  }
  return best;
}

/** Lit air along the ray, so sun and moon fall in shafts between trees and houses. */
float shafts(vec3 dir, float reach, float jitter) {
  const int N = 18;
  // Start where the ray dips below the treetops: the high camera spends most of it in clear air.
  float from = dir.y < -0.05 ? max(0.0, (11.0 - uCam.y) / dir.y) : 0.0, to = min(reach, from + 34.0), span = to - from;
  if (span <= 0.0) return 0.0;
  float lit = 0.0;
  for (int i = 0; i < N; i++) {
    vec3 p = uCam + dir * (from + span * (float(i) + jitter) / float(N));
    vec3 s = (uShadowMat * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (any(lessThan(s.xy, vec2(0.0))) || any(greaterThan(s.xy, vec2(1.0)))) continue;
    lit += texture(uShadow, vec3(s.xy, s.z - 0.002)) * exp(-max(p.y, 0.0) * 0.10);
  }
  return lit / float(N) * span;
}

float sunAt(vec3 p) {
  vec3 s = (uShadowMat * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(s.xy, vec2(0.0))) || any(greaterThan(s.xy, vec2(1.0)))) return 1.0;
  return texture(uShadow, vec3(s.xy, s.z - 0.002));
}
/** Light falling through gaps in the trees, thinned where a tree stands in its way. */
vec3 beams(vec3 c, vec3 dir, float reach, float jitter) {
  vec3 air = vec3(0.0);
  for (int i = 0; i < uBeamCount; i++) {
    if (uBeamAt[i].w <= 0.0) continue;
    vec3 rim = beamSpan(i, uCam, dir, reach, 1.28), core = beamSpan(i, uCam, dir, reach, 1.0);
    if (rim.y <= rim.x) continue;
    float lit = 0.0;
    for (int k = 0; k < 8; k++) lit += sunAt(uCam + dir * mix(rim.x, rim.y, (float(k) + jitter) / 8.0));
    lit = mix(0.35, 1.0, smoothstep(0.1, 0.6, lit / 8.0));
    air = max(air, mix(uBeamEdge * beamBand(rim), uBeamCore, beamBand(core)) * uBeamAt[i].w * lit);
  }
  return addAir(c, air);
}

/** Closest color of the map's own palette. Dots mix two of them only where they are nearly tied. */
vec3 toPalette(vec3 c, float dots) {
  c += (dots - 0.5) * (0.006 + 0.045 * dot(c, LUMA));
  vec3 best = c;
  float least = 1e9;
  for (int i = 0; i < uPaletteSize; i++) {
    vec3 d = c - uPalette[i];
    float y = dot(d, LUMA), k = y * y * 2.2 + dot(d, d) * 0.55;
    if (k < least) { least = k; best = uPalette[i]; }
  }
  return best;
}

/** Round to a few steps. Most of a step stays flat; dots mix only near the border with the next. */
float steps(float v, float n, float dots) {
  float f = v * n, base = floor(f);
  return (base + step(dots, smoothstep(0.26, 0.74, f - base))) / n;
}

void main() {
  ivec2 id = ivec2(gl_FragCoord.xy);
  vec2 mid = uOrigin + (vec2(id) + 0.5) * uCell;
  float dots = bayer4(id - uCellShift);
  ivec2 t0 = texel(mid);
  int m = tag(t0), kind = m & 127;
  bool rain = m == ${128 + MAT.RAIN}, hero = m >= 128 && !rain;
  vec3 c = texelFetch(uColor, t0, 0).rgb;
  if (!hero) c = dab(mid, rain ? uSky : c, uBeamCount > 0 && kind == ${MAT.FOLIAGE} ? 0.30 : 0.62);   // needles stay crisp

  vec2 ndc = mid / uScreen * 2.0 - 1.0;
  vec3 ray = uForward + uCamRight * ndc.x * uLens.x + uCamUp * ndc.y * uLens.y;
  float stretch = length(ray), depth = viewDepth(t0);
  vec3 dir = ray / stretch, at = uCam + ray * depth;
  float day = smoothstep(0.5, 1.2, max(uSunColor.r, uSunColor.g));

  // Small flowers where light falls on grass.
  if (kind == ${MAT.GRASS} && !hero && uSnow < 0.5) {
    vec2 g = floor(at.xz * 3.2);
    float pick = hash(g + 3.0), l = dot(c, LUMA);
    if (pick > 0.975 && l > mix(0.30, 0.50, day) && length(fract(at.xz * 3.2) - 0.5) < 0.34)
      c = mix(c, mix(vec3(1.0, 0.96, 0.78), vec3(1.0, 0.78, 0.80), step(0.991, pick)), 0.85);
  }

  if (uBeamCount > 0 && !hero) c = beams(c, dir, depth * stretch, dots);
  bool sky = kind == ${MAT.SKY};
  if (!hero && !sky && uBeamCount == 0) {
    float toward = 0.45 + 0.75 * pow(max(dot(dir, uMoonDir), 0.0), 3.0);
    float beam = shafts(dir, depth * stretch, dots) * toward * (1.0 - 0.75 * uRain) * (0.7 + 0.3 * uMist);
    vec3 tint = normalize(uSunColor + 0.02) * mix(vec3(0.75, 0.95, 1.1), vec3(1.10, 1.05, 0.74), day);
    c += tint * (1.0 - exp(-beam * mix(0.010, 0.012, day))) * (1.0 - c * 0.6);
  }

  if (uPaletteSize > 0 && !hero) c = toPalette(c, dots);
  else {
  // Grade.
  float l = dot(c, LUMA);
  vec3 cool = mix(vec3(0.42, 0.98, 1.02), vec3(0.62, 0.86, 1.30), 1.0 - day), warm = mix(vec3(1.05, 1.0, 0.90), vec3(1.03, 1.03, 0.90), day);
  // Leaves and grass are the greens everything else is set against; the sky keeps clear of the warm tint.
  if (sky) warm = mix(vec3(1.0), vec3(0.93, 1.0, 1.10), day);
  if (kind == ${MAT.GRASS} || (kind == ${MAT.FOLIAGE} && c.g > c.r)) c *= mix(vec3(1.0), vec3(0.88, 1.07, 0.84), day * exp(-depth * stretch / 38.0));
  c *= mix(mix(vec3(1.0), cool, 0.75), warm, smoothstep(0.12, 0.62, l));
  l = dot(c, LUMA);
  c = l + (c - l) * mix(1.25, sky ? 1.35 : 1.22, day);
  c = mix(c, smoothstep(vec3(0.0), vec3(1.0), c), mix(0.35, 0.42, day));
  c = max(c, mix(vec3(0.020, 0.035, 0.075), vec3(0.020, 0.090, 0.095), day));

  // Palette: brightness and two hue axes, each rounded on its own.
  {
    float n = hero ? 11.0 : 9.0, y = dot(c, LUMA), a = c.r - y, b = c.b - y;
    float y2 = max(steps(y, n, dots), 0.4 / n), k = y2 / max(y, 0.02);
    a = floor(a * k * 16.0 + 0.5) / 16.0;
    b = floor(b * k * 14.0 + 0.5) / 14.0;
    c = vec3(y2 + a, y2 - (a * LUMA.r + b * LUMA.b) / LUMA.g, y2 + b);
  }

  }

  // A thin dark line where the hero meets the world keeps him readable from far away.
  if (!hero) for (int i = 0; i < 4; i++) {
    ivec2 t = texel(mid + uCell * vec2(ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1))[i]));
    int o = tag(t);
    if (o >= 128 && o != ${128 + MAT.RAIN} && o != ${128 + MAT.FIRE} && viewDepth(t) < depth) { c *= 0.42; break; }
  }
  if (rain) c = mix(c, vec3(0.75, 0.88, 1.0), 0.28);
  oColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
