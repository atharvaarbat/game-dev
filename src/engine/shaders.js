import { MATERIALS, MAT } from './materials.js';
import { MAX_GLYPHS } from './glyphs.js';
import { BEAMS } from './beams.js';
import { CUBE, FACES, FACE_SCALE, SHADOW_SLOTS } from './light-shadows.js';

export const MAX_LIGHTS = 12;
export const MAX_RIPPLES = 8;

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;
const MATERIAL_DEFINES = MATERIALS.map((m) => `#define M_${m.name} ${m.id}`).join('\n');

export const BAYER = `
const int BAYER4[16] = int[16](0,8,2,10, 12,4,14,6, 3,11,1,9, 15,7,13,5);
float bayer4(ivec2 p) { return (float(BAYER4[(p.y & 3) * 4 + (p.x & 3)]) + 0.5) / 16.0; }
`;

export const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1130));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 17.0);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

/** Color of the air far away, where ground and sky meet. Shared so they blend without a seam. */
const HAZE = `
vec3 haze(vec3 dir) {
  if (uBeamCount > 0) return uSky * 0.14;      // under a forest roof the distance is dark
  float toSun = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uMoonDir.x, 0.0, uMoonDir.z))), 0.0);
  float day = smoothstep(0.5, 1.2, max(uSunColor.r, uSunColor.g));
  return uSky * mix(1.25, 1.9, day) + uSunColor * (0.035 + 0.05 * day + 0.11 * toSun * toSun) * (1.0 - 0.6 * uRain) + vec3(0.42, 0.48, 0.60) * 0.02 * uMist;
}
`;

/**
 * Soft halo of damp air around a lamp. The air only glows within HALO metres of it, fading
 * smoothly to nothing, and the glow is added up along the part of the view ray inside that
 * ball. Being finite, halos stay halos however far you look: distant lamps cannot pile up
 * into fog, and there is no edge to see.
 */
const HALO = `
#define AIR (0.022 + 0.012 * uRain + 0.004 * uMist)
const float HALO = 1.7;
float lampHalo(vec3 toLamp, vec3 dir, float reach) {
  float mid = dot(toLamp, dir), h2 = dot(toLamp, toLamp) - mid * mid, k = 1.0 / (HALO * HALO), a = 1.0 - h2 * k;
  if (a <= 0.0) return 0.0;
  float half_ = sqrt(a) * HALO, from = max(-half_, -mid), to = min(half_, reach - mid);
  if (to <= from) return 0.0;
  // Integral of (a - k s^2)^2 between the two ends.
  vec2 s = vec2(from, to), s3 = s * s * s, sum = a * a * s - 2.0 * a * k * s3 / 3.0 + k * k * s3 * s * s / 5.0;
  return (sum.y - sum.x) * smoothstep(0.6, 3.0, length(toLamp));      // no glare when the lens is inside it
}
`;

const WIND = `
uniform float uTime, uGust;
vec3 wind(vec3 p) {
  float gust = sin(p.x * 0.35 + p.z * 0.22 - uTime * 1.1) * 0.6 + 0.6;
  return vec3(gust * 0.7 + sin(uTime * 2.3 + p.x * 1.7 + p.z) * 0.25, 0.0,
              gust * 0.3 + cos(uTime * 1.9 + p.z * 1.9) * 0.2) * uGust;
}
`;

// ---------------------------------------------------------------- 3D scene

export const SCENE_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in vec2 aMatSway;
uniform mat4 uViewProj, uModel;
${WIND}
out vec3 vPos, vLocal, vNormal, vColor;
flat out int vMat;
void main() {
  vec4 p = uModel * vec4(aPos, 1.0);
  if (aMatSway.y > 0.0) p.xyz += wind(p.xyz) * aMatSway.y;
  vPos = p.xyz;
  vLocal = aPos;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  vMat = int(aMatSway.x + 0.5);
  gl_Position = uViewProj * p;
}`;

/** Instanced grass and reeds: iBlade = xyz + height, iLook = rotation, width, tint, ripe. */
export const GRASS_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=4) in vec4 iBlade;
layout(location=5) in vec4 iLook;
uniform mat4 uViewProj;
uniform vec3 uHero, uBladeA, uBladeB, uRipe;
${WIND}
out vec3 vPos, vLocal, vNormal, vColor;
flat out int vMat;
void main() {
  float c = cos(iLook.x), s = sin(iLook.x), h = iBlade.w;
  vec3 q = vec3(aPos.x * iLook.y, aPos.y * h, aPos.z * iLook.y);
  vec3 p = iBlade.xyz + vec3(c * q.x + s * q.z, q.y, -s * q.x + c * q.z);
  float bend = aPos.y * aPos.y * h;
  p += wind(iBlade.xyz) * bend * 0.35;
  vec2 away = iBlade.xz - uHero.xz;
  float d = length(away);
  float push = smoothstep(1.1, 0.1, d) * step(abs(uHero.y - iBlade.y), 1.0);
  p.xz += away / max(d, 0.05) * push * bend * 0.9;
  p.y -= push * bend * 0.45;
  vPos = p;
  vLocal = p;
  vNormal = normalize(vec3(s * 0.35, 1.0, c * 0.35));
  vColor = mix(uBladeA, uBladeB, iLook.z) * (0.35 + 0.9 * aPos.y);
  vColor = mix(vColor, uRipe, iLook.w * smoothstep(0.6, 0.9, aPos.y));
  vMat = ${MAT.GRASS};
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

/** Camera-facing particle quads: iPart = xyz + size, iTint = rgb + material. */
export const PARTICLE_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=4) in vec4 iPart;
layout(location=5) in vec4 iTint;
uniform mat4 uViewProj;
uniform vec3 uCamRight, uCamUp;
out vec3 vPos, vLocal, vNormal, vColor;
flat out int vMat;
void main() {
  vec3 p = iPart.xyz + (uCamRight * aPos.x + uCamUp * aPos.y) * iPart.w;
  vPos = p; vLocal = p; vNormal = vec3(0.0, 1.0, 0.0); vColor = iTint.rgb;
  vMat = int(iTint.a + 0.5);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

/** Falling rain in a box that wraps around the hero: iSeed = three randoms + speed. */
export const RAIN_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=4) in vec4 iSeed;
uniform mat4 uViewProj;
uniform vec3 uCamRight, uHero, uCam;
uniform float uTime, uGust, uFlash;
uniform bool uFlakes;                    // snow instead of rain
uniform vec3 uSunFlake;
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
out vec3 vPos, vLocal, vNormal, vColor;
flat out int vMat;
void main() {
  const vec3 box = vec3(38.0, 9.0, 38.0);
  float speed = uFlakes ? 0.9 + iSeed.w * 0.7 : 13.0 + iSeed.w * 5.0;
  vec3 dir = normalize(vec3(uFlakes ? 0.45 : 0.10, -1.0, uFlakes ? 0.25 : 0.05) * vec3(uGust, 1.0, uGust));
  vec3 p = iSeed.xyz * box + dir * speed * uTime;
  p.xz = mod(p.xz - uHero.xz, box.xz) - box.xz * 0.5 + uHero.xz;
  p.y = mod(p.y - uHero.y, box.y) + uHero.y - 0.3;
  if (uFlakes) p.xz += vec2(sin(uTime * 1.3 + iSeed.x * 40.0), cos(uTime * 1.1 + iSeed.z * 40.0)) * 0.25;
  // Drops are nearly invisible in the dark and flare up as they fall past a lantern.
  vec3 lit = vec3(0.035, 0.045, 0.070) * (1.0 + uFlash * 6.0);
  for (int i = 0; i < uLightCount; i++) {
    vec3 d = uLightPos[i].xyz - p;
    float k = clamp(1.0 - dot(d, d) / (uLightPos[i].w * uLightPos[i].w * 0.5), 0.0, 1.0);
    lit += uLightCol[i] * k * k * 0.16 / (0.5 + dot(d, d) * 0.5);
  }
  vec2 size = uFlakes ? vec2(0.028 + iSeed.w * 0.016) : vec2(0.013, 0.13 + iSeed.w * 0.14);
  if (uFlakes) lit = lit * 1.6 + uSunFlake;
  size *= smoothstep(0.8, 3.0, length(p - uCam));       // nothing right against the lens
  p += uCamRight * aPos.x * size.x - dir * (aPos.y + 0.5) * size.y;
  vPos = p; vLocal = p; vNormal = vec3(0.0, 1.0, 0.0);
  vColor = lit * (0.6 + 0.6 * iSeed.w);
  vMat = ${MAT.RAIN};
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const SCENE_FS = `${HEAD}
${MATERIAL_DEFINES}
in vec3 vPos, vLocal, vNormal, vColor;
flat in int vMat;
uniform vec3 uCam, uHero, uMoonDir;
uniform mat4 uShadowMat;
uniform sampler2DShadow uShadow;
uniform float uTime, uRain, uWet, uFlash;
uniform vec4 uRipples[${MAX_RIPPLES}];   // xz, age, strength
uniform bool uFine;          // drawn on the small hero glyph grid
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];   // xyz + radius
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform vec3 uLightSlot[${MAX_LIGHTS}];  // shadow slot (-1 = none), shadow strength, halo
uniform vec4 uSlotPos[${SHADOW_SLOTS}];  // where each cached shadow was drawn from, radius
uniform sampler2DShadow uLampShadow;
layout(location=0) out vec4 oColor;      // perceptual (sqrt) lit color
layout(location=1) out vec4 oData;       // normal, material | fine flag

uniform vec3 uSunColor, uSky, uEarth;    // main light and ambient of this map
uniform float uMist, uSnow, uLamps;       // uLamps: how much lamps matter against the daylight
uniform float uView;                      // 0 = drone view, 1 = third person, where distance fades to haze
uniform bool uBlades;                     // drawing grass blades, not the ground
uniform bool uPainted;

${NOISE}
${BEAMS}
/** Slope of the small rings that raindrops leave on still water. */
vec2 rainRings(vec2 p) {
  vec2 sum = vec2(0.0);
  for (int l = 0; l < 2; l++) {
    p = p * 1.7 + 11.3;
    vec2 i = floor(p), f = fract(p) - 0.5;
    float t = fract(uTime * 1.2 + hash(i) * 7.0);
    vec2 d = f - (vec2(hash(i + 3.1), hash(i + 7.7)) - 0.5) * 0.5;
    float r = length(d), front = r - t * 0.42;
    sum += d / max(r, 0.01) * sin(front * 40.0) * smoothstep(0.08, 0.0, abs(front)) * (1.0 - t);
  }
  return sum * uRain;
}

const vec3 FACE_R[${FACES}] = vec3[${FACES}](${CUBE.map((c) => `vec3(${c.r})`)});
const vec3 FACE_U[${FACES}] = vec3[${FACES}](${CUBE.map((c) => `vec3(${c.u})`)});

/** How much of a lantern's light reaches this point, from its row of the shadow atlas. */
float lampShadow(int slot, vec3 n) {
  vec4 s = uSlotPos[slot];
  vec3 v = vPos + n * 0.05 - s.xyz, a = abs(v);
  int face = a.x >= a.y && a.x >= a.z ? (v.x > 0.0 ? 0 : 1) : a.z >= a.y ? (v.z > 0.0 ? 2 : 3) : (v.y > 0.0 ? 4 : 5);
  if (face == 4) return 1.0;
  float m = max(a.x, max(a.y, a.z)), far = s.w, near = 0.1;
  vec2 uv = vec2(dot(v, FACE_R[face]), dot(v, FACE_U[face])) / m * ${FACE_SCALE} * 0.5 + 0.5;
  float depth = ((far + near) / (far - near) - 2.0 * far * near / ((far - near) * m)) * 0.5 + 0.5;
  vec2 cells = vec2(${FACES}.0, ${SHADOW_SLOTS}.0), px = 1.0 / (vec2(textureSize(uLampShadow, 0)) / cells);
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 t = clamp(uv + (float(i) - 0.5) * 1.3 * px, px, 1.0 - px);
    sum += texture(uLampShadow, vec3((vec2(face, slot) + t) / cells, depth - 0.0006));
  }
  return sum * 0.5;
}

${HAZE}
${HALO}
float moonShadow(vec3 n) {
  vec4 s = uShadowMat * vec4(vPos + n * 0.09, 1.0);
  vec3 c = s.xyz * 0.5 + 0.5;
  if (any(lessThan(c.xy, vec2(0.0))) || any(greaterThan(c.xy, vec2(1.0)))) return 1.0;
  float t = 1.0 / float(textureSize(uShadow, 0).x), sum = 0.0;
  for (int i = 0; i < 4; i++)
    sum += texture(uShadow, vec3(c.xy + (vec2(i & 1, i >> 1) - 0.5) * 1.5 * t, c.z - 0.0012));
  return sum * 0.25;
}

void main() {
  vec3 n = normalize(vNormal), view = normalize(uCam - vPos);
  if (dot(n, view) < 0.0 && vMat != M_GRASS) n = -n;
  vec3 alb = vColor, glow = vec3(0.0);
  float gloss = 0.0;
  bool sideX = abs(n.x) > abs(n.z);
  vec3 q = vLocal;
  float along = sideX ? q.z : q.x;

  if (vMat == M_GRASS) {
    alb *= 0.55 + 0.75 * vnoise(q.xz * 0.45) + 0.45 * (vnoise(q.xz * 4.0) - 0.5);
  } else if (vMat == M_PAVING) {
    vec2 g = q.xz / vec2(1.7, 1.05);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 f = min(fract(g), 1.0 - fract(g)) * vec2(1.7, 1.05);
    alb *= (0.62 + 0.55 * hash(floor(g))) * mix(0.3, 1.0, smoothstep(0.03, 0.09, min(f.x, f.y)));
    alb *= 0.65 + 0.6 * vnoise(q.xz * 0.7);
    // Wet stone darkens; dips fill into mirrors that catch every lantern.
    float puddle = smoothstep(0.50, 0.60, vnoise(q.xz * 0.42 + 7.0)) * smoothstep(0.25, 0.8, uWet) * step(0.9, n.y);
    alb *= 1.0 - uWet * (0.22 + 0.38 * puddle);
    gloss = uWet * (0.10 + 0.75 * puddle);
    vec2 tilt = rainRings(q.xz) * 0.35 + (vnoise(q.xz * 6.0 + uTime * 0.3) - 0.5) * 0.07;
    n = normalize(n + vec3(tilt.x, 0.0, tilt.y) * puddle);
  } else if (vMat == M_STONE || vMat == M_PLASTER) {
    alb *= 0.7 + 0.55 * vnoise(vec2(along, q.y + q.z) * 2.6);
  } else if (vMat == M_WOOD || vMat == M_LACQUER) {
    alb *= 0.72 + 0.5 * vnoise(vec2(along * 7.0, q.y * 1.4));
  } else if (vMat == M_ROOF) {
    float rib = abs(fract((sideX ? q.z : q.x) * 1.25) - 0.5) * 2.0;
    float course = fract((sideX ? q.x : q.z) * 1.7);
    alb *= mix(0.45, 1.25, smoothstep(0.15, 0.75, rib)) * mix(0.65, 1.1, course);
  } else if (vMat == M_DIRT) {
    alb *= 0.62 + 0.5 * vnoise(q.xz * 1.1) + 0.35 * (vnoise(q.xz * 6.0) - 0.5);
    gloss = uWet * 0.15 * step(0.55, vnoise(q.xz * 0.9));
  } else if (vMat == M_THATCH) {
    alb *= (0.55 + 0.75 * vnoise(vec2(along * 9.0, (q.y + (sideX ? q.x : q.z)) * 1.3))) * mix(0.7, 1.05, fract(q.y * 2.2));
  } else if (vMat == M_BAMBOO) {
    alb *= mix(0.35, 1.0, smoothstep(0.02, 0.10, abs(fract(q.y * 1.7) - 0.5)));
  } else if (vMat == M_PAPER) {
    vec2 g = abs(fract(vec2(along * 3.0, q.y * 2.6)) - 0.5);
    float lattice = 1.0 - smoothstep(0.34, 0.42, max(g.x, g.y));
    float flicker = 0.9 + 0.1 * sin(uTime * 3.0 + along * 0.6) * sin(uTime * 7.1 + along);
    glow = uLamps * alb * mix(0.10, 1.25, lattice) * flicker * (0.65 + 0.5 * vnoise(vec2(along * 1.4, q.y * 1.2 - uTime * 0.25)));
    alb *= mix(0.75, 0.2, uLamps);
  } else if (vMat == M_FOLIAGE) {
    // No discard anywhere in this shader: it would switch off early depth rejection.
    alb *= uBeamCount > 0 ? 0.80 + 0.40 * vnoise(q.xz * 3.0 + q.y * 2.0) : 0.40 + 1.05 * vnoise(q.xz * 5.0 + q.y * 3.7);
  } else if (vMat == M_WATER) {
    float depth = vColor.r;
    vec2 w = vPos.xz;
    alb = mix(vec3(0.10, 0.17, 0.20), vec3(0.03, 0.06, 0.11), smoothstep(0.05, 0.6, depth));
    // Foam breathes slowly and has soft edges; hard ones pop between glyphs.
    float lap = depth + sin(uTime * 0.6 + vnoise(w * 0.8) * 9.0) * 0.018;
    alb = mix(alb, vec3(0.34, 0.43, 0.50), smoothstep(0.13, 0.0, lap) * smoothstep(0.30, 0.62, vnoise(w * 1.9 + uTime * 0.05)));
    vec2 g = vec2(sin(w.x * 2.6 + w.y * 1.3 + uTime * 1.1) + sin(w.y * 4.1 - uTime * 1.6),
                  cos(w.y * 2.9 - w.x * 1.1 + uTime * 0.9) + sin(w.x * 3.7 + uTime * 1.3));
    float dh = length(w - uHero.xz);
    float ring = sin(dh * 9.0 - uTime * 7.0) * exp(-dh * 0.9) * step(uHero.y, vPos.y + 0.15);
    vec2 slope = g * 0.07 + ring * 0.35 + rainRings(w) * 0.5;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      if (r.w <= 0.0) continue;
      vec2 d = w - r.xy;
      float l = length(d), front = l - r.z * 1.7;
      slope += d / max(l, 0.05) * sin(front * 13.0) * smoothstep(0.5, 0.0, abs(front)) * r.w * exp(-r.z * 1.5);
    }
    n = normalize(vec3(slope.x, 1.0, slope.y));
    glow = vec3(0.045, 0.06, 0.10) * pow(1.0 - max(dot(n, view), 0.0), 2.0) * 2.2;
    gloss = 1.0;
  } else if (vMat == M_FIRE || vMat == M_RAIN) {
    glow = alb;
  } else if (vMat == M_STRAW) {
    // Woven hat: spokes from the tip crossed by concentric rings.
    float r = length(q.xz), spoke = abs(fract(atan(q.z, q.x) * 2.2282) - 0.5) * 2.0;
    alb *= mix(0.28, 1.1, smoothstep(0.15, 0.5, spoke)) * mix(0.40, 1.08, smoothstep(0.15, 0.5, fract(r * 7.7)));
  } else if (vMat == M_METAL) {
    gloss = 0.6;
  }
  if (!uFine && (vMat == M_ROOF || vMat == M_STONE || vMat == M_WOOD)) { gloss = uWet * 0.22; alb *= 1.0 - uWet * 0.18; }

  // Snow settles on whatever faces up, with ragged edges.
  int mat = vMat;
  if (uSnow > 0.0 && !uFine && vMat != M_WATER && vMat != M_FIRE && vMat != M_PAPER && vMat != M_CLOTH) {
    float cover = uSnow * smoothstep(0.50, 0.72, n.y + (vnoise(q.xz * 2.3 + q.y) - 0.5) * 0.35);
    if (vMat == M_PAVING || vMat == M_DIRT) cover *= smoothstep(0.42, 0.62, vnoise(q.xz * 0.6 + 3.0));
    if (vMat == M_GRASS) cover = uBlades ? cover * 0.4 : uSnow;
    alb = mix(alb, vec3(0.70, 0.76, 0.88) * (0.78 + 0.34 * vnoise(q.xz * 0.8) + 0.16 * vnoise(q.xz * 5.0)), cover);
    if (cover > 0.5) mat = M_SNOW;
  }

  // Clouds drift across the moon; rain clouds cover most of it.
  float cloud = mix(mix(0.45, 1.15, smoothstep(0.30, 0.62, vnoise(vPos.xz * 0.07 + vec2(uTime * 0.05, uTime * 0.02)))), 0.42, uRain);
  float sun = moonShadow(n);
  vec3 light = mix(uEarth, uSky, n.y * 0.5 + 0.5);
  if (uBeamCount > 0) {
    // In a forest the sun only comes through the gaps, and shade is lit by the bright clearing:
    // whatever faces it shows, whatever turns its back is nearly black.
    // Trees that stand in a beam catch it whole; otherwise their neighbours would hide it.
    vec2 gap = sunGap(vPos + n * 0.1);
    sun = max(sun * gap.x, vMat == M_FOLIAGE ? gap.y * 0.8 : 0.0);
    if (vMat == M_GRASS && !uBlades) alb *= mix(0.45, 1.0, gap.x);
    cloud = 1.0;
    vec3 g = uBeamAt[0].xyz + vec3(0.0, 2.0, 0.0) - vPos;
    vec2 span = vec2(dot(g.xz, vec2(uBeamShape[0].x, -uBeamShape[0].y)), dot(g.xz, uBeamShape[0].yx));
    span.x = sign(span.x) * max(abs(span.x) - 0.6 / uBeamShape[0].z, 0.0);
    float away = length(vec3(span, g.y)), facing = vMat == M_GRASS ? 0.74 : dot(n, normalize(g)) * 0.5 + 0.5;
    light *= 0.05 + (vMat == M_FOLIAGE ? 4.6 : 3.0) * facing * facing * facing * exp(-away * away / 250.0);
  }
  vec3 moon = uSunColor * (cloud + uFlash * 5.0);
  light += uSky * uFlash * 5.0 + moon * max(dot(n, uMoonDir), 0.0) * sun;
  vec3 spec = vec3(0.0), air = vec3(0.0);
  if (gloss > 0.0) spec += moon * pow(max(dot(n, normalize(uMoonDir + view)), 0.0), 60.0) * 3.0 * sun;

  // Thin things glow when lit from behind.
  float thin = vMat == M_CLOTH ? 0.55 : vMat == M_FOLIAGE ? 0.45 : vMat == M_GRASS ? 0.25 : 0.0;
  // Damp stone has a broad sheen; it turns gradually into a mirror where water stands.
  float mirror = vMat == M_WATER || vMat == M_PAVING ? smoothstep(0.12, 0.65, gloss) : 0.0;
  vec3 bounce = reflect(-view, n);
  float reach = length(uCam - vPos);

  for (int i = 0; i < uLightCount; i++) {
    air += uLightCol[i] * uLightSlot[i].z * lampHalo(uLightPos[i].xyz - uCam, -view, reach);

    vec3 d = uLightPos[i].xyz - vPos;
    float dist = length(d), k = dist / uLightPos[i].w;
    if (k >= 1.0) continue;
    d /= dist;
    float fall = (1.0 - k * k); fall *= fall * 1.12 / (0.7 + dist * dist * 0.27);
    float facing = dot(n, d);
    float shade = uLightSlot[i].x < 0.0 ? 1.0 : mix(1.0, lampShadow(int(uLightSlot[i].x), facing > 0.0 ? n : -n), uLightSlot[i].y);
    // A little light always arrives indirectly, so lamp shadows are deep but not black.
    light += uLightCol[i] * fall * (max(facing, 0.0) * 0.86 * shade + max(-facing, 0.0) * thin * shade + 0.06);
    if (gloss > 0.0 && mirror < 1.0)
      spec += uLightCol[i] * fall * shade * pow(max(dot(n, normalize(d + view)), 0.0), 40.0) * 5.0 * (1.0 - mirror);
    if (mirror > 0.0) {
      // Image of the lamp in water: how near the reflected ray passes to it.
      vec3 rel = d * dist;
      float along = max(dot(rel, bounce), 0.0), miss = length(rel - bounce * along);
      spec += uLightCol[i] * (1.0 - k * k) * (exp(-miss * miss * 14.0) * 1.1 + 0.10 / (1.0 + miss * miss * 9.0)) * mix(0.35, 1.0, shade) * mirror;
    }
  }

  vec3 c = alb * light + spec * gloss + glow;
  bool unlit = vMat == M_FIRE || vMat == M_RAIN;
  if (uFine && !unlit) {
    float rim = pow(1.0 - max(dot(n, view), 0.0), 2.0);
    // Mostly lit by the world. A faint key light keeps his shape readable in full dark.
    float key = max(dot(n, normalize(vec3(0.75, 0.45, 0.10))), 0.0);
    c = c * 1.15 + alb * (0.030 + key * key * 0.20 + rim * 0.10);
  } else if (!unlit) {
    float far = length(vPos.xz - uHero.xz);
    // Low mist only tints what is there; the ground keeps its own glyphs.
    if (vMat != M_PAPER) {
      vec2 w = vPos.xz * 0.17 + vec2(uTime * 0.06, -uTime * 0.035);
      float bank = vnoise(w) * 0.65 + vnoise(w * 2.9 + uTime * 0.05) * 0.35;
      float mist = smoothstep(0.35, 0.75, bank) * exp(-max(vPos.y + 0.1, 0.0) * 1.7) * (vMat == M_PAVING ? 0.15 : 1.0) * uMist;
      c = mix(c, vec3(0.42, 0.48, 0.60) * (light * 0.8 + 0.09), min(mist * 0.38, 0.8));
    }
    float away = length(vPos - uCam), veil = 1.0 - exp(-pow(away / mix(62.0, 34.0, clamp(uMist * 0.35 + uRain * 0.3, 0.0, 1.0)), 2.0));
    c = mix(c * mix(1.0, uBeamCount > 0 ? 1.0 : 0.25, smoothstep(9.0, 30.0, far)), mix(c, haze(-view), veil), uView);
  }
  if (!unlit) c += air * AIR;
  // Tone curve that mostly keeps the hue, so lamp light stays amber instead of washing out.
  float top = max(c.r, max(c.g, c.b));
  c = mix(1.0 - exp(-c * 1.9), c / max(top, 1e-4) * (1.0 - exp(-top * 1.9)), 0.6);
  c = sqrt(c);
  vec3 glowing = vec3(0.0);
  if (!uPainted && !unlit) for (int i = 0; i < uBeamCount; i++) if (uBeamAt[i].w > 0.0) {
    vec3 band = mix(uBeamEdge * beamBand(beamSpan(i, uCam, -view, reach, 1.28)), uBeamCore, beamBand(beamSpan(i, uCam, -view, reach, 1.0)));
    glowing = max(glowing, band * uBeamAt[i].w);
  }
  c = addAir(c, glowing);
  oColor = vec4(c, 1.0);
  oData = vec4(n * 0.5 + 0.5, float(mat + (uFine ? 128 : 0)) / 255.0);
}`;

/** Drawn behind everything in the third-person view. */
export const SKY_VS = `${HEAD}
uniform vec3 uCamRight, uCamUp, uForward;
uniform vec2 uLens;                       // half width and height of the view at distance 1
out vec3 vDir;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  vDir = uForward + uCamRight * p.x * uLens.x + uCamUp * p.y * uLens.y;
  gl_Position = vec4(p, 1.0, 1.0);
}`;
export const SKY_FS = `${HEAD}
in vec3 vDir;
uniform vec3 uMoonDir, uSunColor, uSky;
uniform float uTime, uRain, uMist, uFlash;
uniform bool uPainted;
uniform vec3 uCam;
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform vec3 uLightSlot[${MAX_LIGHTS}];
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oData;
${NOISE}
${BEAMS}
${HAZE}
${HALO}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0), day = smoothstep(0.5, 1.2, max(uSunColor.r, uSunColor.g));
  vec3 c = mix(haze(d), uSky * mix(0.75, 2.0, day), smoothstep(0.0, 0.55, up));

  // Stars sit in cells of a grid wrapped around the sky; each twinkles at its own pace.
  vec2 g = vec2(atan(d.x, d.z) * 24.0, d.y * 34.0), cell = floor(g);
  float seed = hash(cell + 17.0), spot = length(fract(g) - 0.5 - (vec2(hash(cell), hash(cell + 5.0)) - 0.5) * 0.6);
  float star = step(0.80, seed) * smoothstep(0.20, 0.04, spot) * (0.55 + 0.45 * sin(uTime * (1.0 + seed * 3.0) + seed * 60.0));
  c += vec3(0.75, 0.82, 1.0) * star * 0.9 * (1.0 - day) * (1.0 - uRain) * smoothstep(0.03, 0.25, up);

  // Moon or sun, with a glow around it.
  float near = dot(d, uMoonDir);
  float disc = smoothstep(0.9982, 0.9988, near) * (0.8 + 0.2 * vnoise(d.xy * 60.0));
  c += (uSunColor * 0.6 + 0.35) * (disc * 2.2 + pow(max(near, 0.0), 90.0) * 0.30 + pow(max(near, 0.0), 12.0) * 0.06) * (1.0 - 0.85 * uRain);

  if (uBeamCount > 0) {                     // no open sky: only gloom between the trunks
    oColor = vec4(sqrt(1.0 - exp(-uSky * mix(0.14, 0.5, smoothstep(0.0, 0.7, up)) * 1.9)), 1.0);
    oData = vec4(0.5, 1.0, 0.5, float(${MAT.SKY}) / 255.0);
    return;
  }
  vec2 w = d.xz / (up + 0.18) * 1.1 + uTime * vec2(0.012, 0.007);
  float cloud = smoothstep(mix(0.50, 0.22, uRain), 0.85, vnoise(w) * 0.6 + vnoise(w * 2.3 + 4.0) * 0.3 + vnoise(w * 5.1) * 0.1);
  if (uPainted) {
    // Heaped summer clouds with crisp tops and shaded bellies, rather than haze.
    vec2 q = vec2(atan(d.x, d.z) * 2.6 + uTime * 0.006, up * 5.5);
    float heap = vnoise(q) * 0.55 + vnoise(q * 2.1 + 7.0) * 0.27 + vnoise(q * 4.6) * 0.18, below = vnoise(q + vec2(0.0, 0.35)) * 0.55 + vnoise((q + vec2(0.0, 0.35)) * 2.1 + 7.0) * 0.27 + vnoise((q + vec2(0.0, 0.35)) * 4.6) * 0.18;
    float cut = mix(0.50, 0.58, smoothstep(0.1, 0.6, up)) - 0.12 * uRain, puff = smoothstep(cut, cut + 0.035, heap);
    vec3 body = uSky * mix(1.6, 2.1, day) + mix(uSunColor, vec3(dot(uSunColor, vec3(0.333))), 0.55 * day) * mix(0.05, 0.42, day) * clamp(0.55 + (heap - below) * 4.0, 0.15, 1.0);
    c = mix(c, body, puff * smoothstep(0.0, 0.06, up) * mix(0.75, 0.95, day));
    cloud = 0.0;
  }
  vec3 lit = uSky * mix(1.5, 2.6, day) + uSunColor * (0.05 + 0.18 * pow(max(near, 0.0), 6.0)) * (1.0 - 0.5 * uRain);
  c = mix(c, lit, cloud * smoothstep(0.02, 0.2, up) * 0.85);
  c += uSky * uFlash * 6.0 * (0.4 + cloud);
  // Lamps seen against the sky carry the same halo as lamps seen against a wall.
  for (int i = 0; i < uLightCount; i++) c += uLightCol[i] * uLightSlot[i].z * lampHalo(uLightPos[i].xyz - uCam, d, 1e4) * AIR;

  float top = max(c.r, max(c.g, c.b));
  c = mix(1.0 - exp(-c * 1.9), c / max(top, 1e-4) * (1.0 - exp(-top * 1.9)), 0.6);
  oColor = vec4(sqrt(c), 1.0);
  oData = vec4(0.5, 1.0, 0.5, float(${MAT.SKY}) / 255.0);
}`;

export const SHADOW_FS = `${HEAD}
void main() {}`;

// ---------------------------------------------------------------- ASCII

export const FULLSCREEN_VS = `${HEAD}
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * One output texel per character cell. Reads the 3D image at 4x6 points inside the
 * cell, folds them into 2x3 zones, and picks the glyph whose ink is closest in both
 * density and layout. Sobel over depth + normals then swaps silhouettes for
 * directional glyphs.
 */
export const CELLS_FS = `${HEAD}
uniform sampler2D uColor, uData, uDepth, uShapes;
uniform vec2 uCell, uOrigin, uToScene;   // pixels, pixels, screen->scene scale
uniform ivec2 uCellShift;                // keeps the dither pattern glued to the world
uniform vec2 uNearFar;
uniform bool uFine, uFlakes;
layout(location=0) out vec4 oInk;        // rgb ink, a = cell is filled
layout(location=1) out vec4 oGlyph;      // glyph column, material row, luminance
${BAYER}
const int EDGE_MASK = ${MATERIALS.reduce((m, x) => m | (x.edges ? 1 << x.id : 0), 0)};

ivec2 texel(vec2 px) {
  return clamp(ivec2(px * uToScene), ivec2(0), textureSize(uColor, 0) - 1);
}
/** 1/z is linear in screen space on any plane, so flat ground never reads as an edge. */
float invZ(ivec2 t) {
  float d = texelFetch(uDepth, t, 0).r * 2.0 - 1.0;
  return (uNearFar.y + uNearFar.x - d * (uNearFar.y - uNearFar.x)) / (2.0 * uNearFar.x * uNearFar.y);
}

/** Part of the hero or an effect, not counting raindrops. */
bool isHero(ivec2 t) {
  int m = int(texelFetch(uData, t, 0).a * 255.0 + 0.5);
  return m >= 128 && m != ${128 + MAT.RAIN};
}

void main() {
  ivec2 id = ivec2(gl_FragCoord.xy);
  vec2 base = uOrigin + vec2(id) * uCell;
  vec3 sum = vec3(0.0);
  float zone[6] = float[6](0.0, 0.0, 0.0, 0.0, 0.0, 0.0), hits[6] = zone;
  int count = 0, mat = 0, lead = 0, drops = 0;
  vec3 rain = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    int x = i & 3, y = i >> 2;
    ivec2 t = texel(base + (vec2(x, y) + 0.5) * vec2(0.25, 1.0 / 6.0) * uCell);
    int m = int(texelFetch(uData, t, 0).a * 255.0 + 0.5);
    if ((m >= 128) != uFine) continue;
    m &= 127;
    vec3 c = texelFetch(uColor, t, 0).rgb;
    if (m == ${MAT.RAIN}) { drops++; rain = max(rain, c); continue; }
    sum += c * c;
    int z = (2 - (y >> 1)) * 2 + (x >> 1);          // zones count from the top, pixels from the bottom
    zone[z] += dot(c, vec3(0.30, 0.59, 0.11));
    hits[z] += 1.0;
    count++;
    // Boyer-Moore vote: whatever covers most of the cell wins.
    if (lead == 0) { mat = m; lead = 1; } else lead += m == mat ? 1 : -1;
  }
  oInk = vec4(0.0);
  oGlyph = vec4(0.0);
  if (count < (uFine ? 9 : 1)) {
    // Mark a dark halo around the hero, but only on things that are behind the hero.
    if (uFine) {
      float here = invZ(texel(base + uCell * 0.5));
      for (int i = 0; i < 4; i++) {
        ivec2 t = texel(base + uCell * (0.5 + vec2(ivec2[4](ivec2(1,0), ivec2(-1,0), ivec2(0,1), ivec2(0,-1))[i])));
        if (isHero(t) && invZ(t) > here) oGlyph.a = 0.5;
      }
    }
    // A raindrop is far thinner than a cell, so it is drawn as a faint stroke over the world.
    if (uFine && drops > 1) {
      oInk = vec4(rain * min(1.0, float(drops) / 5.0), 0.25);
      oGlyph.rg = vec2(float(uFlakes ? (drops > 6 ? 2 : 1) : drops > 4 ? ${[...MATERIALS[MAT.RAIN].chars].length} : 2) / 255.0, float(${MAT.RAIN}) / 255.0);
    }
    return;
  }

  vec3 color = sqrt(sum / float(count));
  float peak = max(color.r, max(color.g, color.b));
  if (uFine && mat != ${MAT.FIRE} && mat != ${MAT.RAIN}) {
    // Contour shading: darken whatever sits just behind a nearer part (arm over robe, hat over shoulders).
    vec2 mid = base + uCell * 0.5;
    float z0 = invZ(texel(mid)), gap = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 t = texel(mid + uCell * vec2(ivec2[4](ivec2(1,0), ivec2(-1,0), ivec2(0,1), ivec2(0,-1))[i]));
      if (isHero(t)) gap = max(gap, (invZ(t) - z0) / (z0 * z0));
    }
    color *= mix(1.0, 0.42, smoothstep(0.05, 0.14, gap));
    peak = max(color.r, max(color.g, color.b));
  }
  float lum = clamp(dot(color, vec3(0.30, 0.59, 0.11)), 0.0, 1.0);
  lum = clamp(mix(lum, peak, 0.35), 0.0, 1.0);

  // How bright each zone is compared with the whole cell.
  float mean = 0.0, seen = 0.0, contrast = 0.0;
  for (int z = 0; z < 6; z++) { mean += zone[z]; seen += hits[z]; }
  mean /= seen;
  float want[6];
  for (int z = 0; z < 6; z++) {
    want[z] = hits[z] > 0.0 ? clamp((zone[z] / hits[z] - mean) / max(mean, 0.06) * 2.6, -1.0, 1.5) : 0.0;
    contrast += want[z] * want[z] / 6.0;
  }

  // Dither the density, plus a random offset per cell so natural surfaces do not look combed.
  int glyphs = int(texelFetch(uShapes, ivec2(1, mat), 0).a + 0.5);
  float notch = 1.0 / float(glyphs - 1);
  bool plant = mat == ${MAT.GRASS} || mat == ${MAT.FOLIAGE} || mat == ${MAT.SNOW} || mat == ${MAT.DIRT};
  uvec2 h = uvec2(id - uCellShift + 65536) * uvec2(1597334673u, 3812015801u);
  float r = float(((h.x ^ h.y) * 1597334673u) >> 8) / 16777216.0;
  float level = pow(lum, 1.05) + (bayer4(id - uCellShift) - 0.5) * notch;
  level += (r - 0.5) * (plant ? min(lum * 1.2, 0.5) : mat == ${MAT.PAVING} || mat == ${MAT.WATER} || mat == ${MAT.SKY} ? min(lum, 0.30) : uFine ? 0.0 : notch * 1.5);

  // Closest glyph. Layout matters more the more structure the cell has.
  float layout_ = 0.006 + 0.05 * min(contrast, 1.0), closest = 1e9;
  int glyph = 0;
  for (int k = 0; k < glyphs; k++) {
    vec4 a = texelFetch(uShapes, ivec2(k * 2, mat), 0), b = texelFetch(uShapes, ivec2(k * 2 + 1, mat), 0);
    vec3 top = a.xyz - vec3(want[0], want[1], want[2]), low = b.xyz - vec3(want[3], want[4], want[5]);
    float miss = (a.w - level) * (a.w - level) + layout_ * (dot(top, top) + dot(low, low)) / 6.0;
    if (miss < closest) { closest = miss; glyph = k; }
  }

  if (!uFine && ((EDGE_MASK >> mat) & 1) == 1) {
    vec2 mid = base + uCell * 0.5;
    float z0 = invZ(texel(mid));
    vec3 n0 = texelFetch(uData, texel(mid), 0).xyz * 2.0 - 1.0;
    float f[9];
    float farthest = 0.0;
    for (int i = 0; i < 9; i++) {
      ivec2 t = texel(mid + vec2(i % 3 - 1, i / 3 - 1) * uCell);
      vec4 d = texelFetch(uData, t, 0);
      bool other = int(d.a * 255.0 + 0.5) >= 128;
      float gap = other ? 0.0 : (z0 - invZ(t)) / (z0 * z0);       // metres behind this cell
      float turn = other ? 0.0 : 1.0 - dot(n0, d.xyz * 2.0 - 1.0);
      f[i] = clamp(gap, -1.5, 1.5) + turn * 0.8;
      farthest = max(farthest, gap);
    }
    vec2 g = vec2((f[2] + 2.0 * f[5] + f[8]) - (f[0] + 2.0 * f[3] + f[6]),
                  (f[6] + 2.0 * f[7] + f[8]) - (f[0] + 2.0 * f[1] + f[2]));
    float bendX = abs(f[3] + f[5] - 2.0 * f[4]), bendY = abs(f[1] + f[7] - 2.0 * f[4]);
    if (length(g) > 1.5 && max(bendX, bendY) > 0.7 && farthest > 0.3 && lum > 0.10) {
      // The edge runs perpendicular to the gradient; fold the angle to 0..pi, then 4 sectors.
      float a = atan(g.y, g.x) / 3.14159265;
      int sector = int(floor(fract(a + 1.0) * 4.0 + 0.5)) & 3;
      glyph = ${MAX_GLYPHS} + int[4](0, 3, 2, 1)[sector];
      lum = min(1.0, lum * 1.25 + 0.05);
    }
  }

  vec3 hue = color / max(peak, 0.001);
  oInk = vec4(hue * (0.16 + 0.84 * pow(lum, 0.8)), 1.0);
  oGlyph = vec4(float(glyph) / 255.0, float(mat) / 255.0, lum, max(peak, 1.0 / 255.0));   // ink * peak = true color
}`;

export const COMPOSITE_FS = `${HEAD}
uniform sampler2D uInkA, uGlyphA, uAtlasA;   // world grid
uniform sampler2D uInkB, uGlyphB, uAtlasB;   // hero grid
uniform vec2 uCellA, uOriginA, uCellB, uOriginB;
uniform sampler2D uColor;
uniform bool uRaw, uPainted;
uniform sampler2D uPaint;
uniform vec2 uDab, uDabOrigin;            // size and offset of the painted style's pixels
uniform vec2 uToScene;
out vec4 oColor;

float ink(sampler2D atlas, vec4 g, vec2 inCell, vec2 cell) {
  ivec2 tile = ivec2(g.xy * 255.0 + 0.5);
  ivec2 c = ivec2(cell), p = ivec2(inCell);
  return texelFetch(atlas, tile * c + ivec2(p.x, c.y - 1 - p.y), 0).a;
}

uniform float uPaper;      // 0 = glyphs glow on black, 1 = glyphs printed on paper of the scene's own color

/**
 * Night is a dark terminal: the gaps between glyphs are black, and that is the mood.
 * In daylight those gaps would be holes in the picture, so the cell is filled with its
 * true color instead. Glyphs become texture on top, and outlines turn into dark ink.
 */
vec3 cell(vec4 inkColor, vec4 g, float a, float halo) {
  const vec3 black = vec3(0.012, 0.014, 0.024);
  vec3 glow = black + halo * inkColor.rgb * (a + 0.20 * g.b);
  vec3 real = inkColor.rgb / max(max(inkColor.r, max(inkColor.g, inkColor.b)), 0.004) * g.a;
  bool outline = int(g.r * 255.0 + 0.5) >= ${MAX_GLYPHS};
  vec3 print = real * mix(0.80, outline ? 0.40 : 1.27, a) * mix(0.55, 1.0, halo);
  // Windows and flames are bright enough to fill their cell even at night.
  float k = max(uPaper, 0.55 * smoothstep(0.80, 0.97, g.a) * smoothstep(0.62, 0.85, g.b));
  return mix(glow, print, k);
}

void main() {
  vec2 px = floor(gl_FragCoord.xy);
  if (uRaw) { oColor = vec4(texelFetch(uColor, ivec2(px * uToScene), 0).rgb, 1.0); return; }

  if (uPainted) { oColor = vec4(texelFetch(uPaint, ivec2((px - uDabOrigin) / uDab), 0).rgb, 1.0); return; }

  vec2 b = px - uOriginB;
  ivec2 ib = ivec2(floor(b / uCellB));
  vec4 inkB = texelFetch(uInkB, ib, 0);
  if (inkB.a > 0.5) {
    vec4 g = texelFetch(uGlyphB, ib, 0);
    oColor = vec4(cell(inkB, g, ink(uAtlasB, g, b - vec2(ib) * uCellB, uCellB), 1.0), 1.0);
    return;
  }
  vec2 a = px - uOriginA;
  ivec2 ia = ivec2(floor(a / uCellA));
  vec4 inkA = texelFetch(uInkA, ia, 0);
  vec4 g = texelFetch(uGlyphA, ia, 0);
  vec4 gB = texelFetch(uGlyphB, ib, 0);
  float halo = gB.a > 0.25 ? 0.15 : 1.0;
  oColor = vec4(cell(inkA, g, ink(uAtlasA, g, a - vec2(ia) * uCellA, uCellA), halo), 1.0);
  if (inkB.a > 0.1) oColor.rgb += inkB.rgb * ink(uAtlasB, gB, b - vec2(ib) * uCellB, uCellB) * 0.8;
}`;

