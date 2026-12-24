import { MAT } from './materials.js';
import { BEAMS } from './beams.js';
import { CUBE, FACES, FACE_SCALE, SHADOW_SLOTS } from './light-shadows.js';
import { FAST_NOISE, HALO, HAZE, HEAD, MATERIAL_DEFINES, MAX_LIGHTS, MAX_RIPPLES } from './shaders.js';
import { SKYLIGHT, SURFACES } from './surfaces.js';

/**
 * Lights every surface. Colors leave here linear and unlimited, so that a lamp can be fifty times as bright as
 * the wall beside it; finish.js develops them into a picture. The alpha channel says how much of a mirror
 * the pixel is, for the reflections that finish.js adds.
 *
 * `only` leaves out materials a pass never draws: 'leaves' is for twigs and grass, whose pictures have gaps;
 * 'bits' for petals, sparks and rain. The full list takes seconds to compile the first time, so once is enough.
 */
const sceneShader = (only = '') => `${HEAD}
${only && `#define ONLY_${only.toUpperCase()}`}
${MATERIAL_DEFINES}
precision highp sampler2DArray;
in vec3 vPos, vLocal, vNormal, vTurn, vColor;
in vec2 vUv;
flat in ivec2 vKind;
#define vMat vKind.x
uniform mat4 uModel;
uniform vec3 uCam, uHero, uMoonDir;
uniform mat4 uShadowMat, uFarMat;
uniform sampler2DShadow uShadow, uFarShadow;
uniform float uTime, uRain, uWet, uFlash;
uniform vec4 uRipples[${MAX_RIPPLES}];   // xz, age, strength
uniform bool uFine;          // drawn on the small hero glyph grid
uniform bool uWorn;          // rigid part of a figure, so patterns can stick to it
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];   // xyz + radius
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform vec3 uLightSlot[${MAX_LIGHTS}];  // shadow slot (-1 = none), shadow strength, halo
uniform vec4 uSlotPos[${SHADOW_SLOTS}];  // where each cached shadow was drawn from, radius
uniform sampler2DShadow uLampShadow;
layout(location=0) out vec4 oColor;      // linear light, a = how much of a mirror
layout(location=1) out vec4 oData;       // normal, material | fine flag

uniform vec3 uSunColor, uSky, uEarth;    // main light and ambient of this map
uniform float uMist, uSnow, uLamps;       // uLamps: how much lamps matter against the daylight
uniform float uView;                      // 0 = drone view, 1 = third person, where distance fades to haze
uniform bool uPainted;

${FAST_NOISE}
${BEAMS}
${SKYLIGHT}
float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.7 + 3.1) * 0.30 + vnoise(p * 6.3 + 8.7) * 0.15; }

/** Irregular blocks laid in rows: distance to the nearest joint in metres, and a random number per block. */
vec2 blocks(vec2 p, vec2 size) {
  p += (vec2(vnoise(p * 3.0), vnoise(p * 3.0 + 17.0)) - 0.5) * 0.07;
  float row = floor(p.y / size.y), x = p.x / size.x + hash(vec2(row, 1.7)) * 9.0;
  x += 0.30 * sin(x * 2.1 + row * 2.6);
  vec2 f = vec2(fract(x), fract(p.y / size.y)), d = min(f, 1.0 - f) * size;
  return vec2(min(d.x, d.y), hash(vec2(floor(x), row) + 3.3));
}

/** Tilt a normal as if the surface had height h, from how both change between neighbouring pixels. */
vec3 bump(vec3 n, float h) {
  vec3 px = dFdx(vPos), py = dFdy(vPos);
  float step_ = length(px) + length(py);                   // metres per pixel: relief too small to see fades out
  vec3 r1 = cross(py, n), r2 = cross(n, px);
  float det = dot(px, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * smoothstep(0.32, 0.07, step_);
  float cap = abs(det) * 1.3 / max(length(g), 1e-9);       // no steeper than about 50 degrees
  return normalize(abs(det) * n - g * min(1.0, cap));
}

/** Slope of the small rings that raindrops leave on still water. */
vec2 rainRings(vec2 p) {
  vec2 sum = vec2(0.0);
  if (uRain <= 0.0) return sum;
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
${only ? `
uniform sampler2DArray uLeaves;
vec3 alb, glow;
float rough = 0.6, metal = 0.0, pool = 0.0;` : SURFACES}

const vec3 FACE_R[${FACES}] = vec3[${FACES}](${CUBE.map((c) => `vec3(${c.r})`)});
const vec3 FACE_U[${FACES}] = vec3[${FACES}](${CUBE.map((c) => `vec3(${c.u})`)});
const vec2 DISC[8] = vec2[8](vec2(-0.33, 0.0), vec2(0.62, 0.32), vec2(-0.10, 0.86), vec2(-0.82, 0.42), vec2(-0.62, -0.66), vec2(0.12, -0.55), vec2(0.72, -0.62), vec2(0.18, 0.28));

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
  // A paper lantern is a broad light: its shadows are soft, and softer further out.
  for (int i = 0; i < 4; i++) {
    vec2 t = clamp(uv + DISC[i * 2 + 1] * (1.0 + 0.5 * m) * px, px, 1.0 - px);
    sum += texture(uLampShadow, vec3((vec2(face, slot) + t) / cells, depth - 0.0008));
  }
  return sum * 0.25;
}

${HAZE}
${HALO}
/** Sun or moon: a sharp map around the hero, and a coarse one for the country beyond it. */
float moonShadow(vec3 n) {
  vec3 c = (uShadowMat * vec4(vPos + n * 0.07, 1.0)).xyz * 0.5 + 0.5, f = (uFarMat * vec4(vPos + n * 0.22, 1.0)).xyz * 0.5 + 0.5;
  vec2 m = abs(c.xy - 0.5);
  float edge = smoothstep(0.44, 0.49, max(m.x, m.y)), sum = 0.0, far = 1.0;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  float t = 1.0 / float(textureSize(uShadow, 0).x);
  if (edge < 1.0) for (int i = 0; i < 6; i++) sum += texture(uShadow, vec3(c.xy + turn * DISC[i] * 1.8 * t, c.z - 0.0010)) / 6.0;
  if (edge > 0.0 && all(greaterThan(f.xy, vec2(0.0))) && all(lessThan(f.xy, vec2(1.0)))) {
    far = 0.0;
    for (int i = 0; i < 4; i++) far += texture(uFarShadow, vec3(f.xy + turn * DISC[i * 2] * 1.4 * t, f.z - 0.0014)) * 0.25;
  }
  return mix(sum, far, edge);
}

/** Highlight of one light on a surface of the given roughness, in the same units as plain diffuse light. */
float shine(vec3 n, vec3 l, vec3 view, float a2) {
  vec3 half_ = normalize(l + view);
  float nh = max(dot(n, half_), 0.0), lh = max(dot(l, half_), 0.0), d = nh * nh * (a2 - 1.0) + 1.00001;
  return min(a2 / (d * d * max(0.1, lh * lh) * (sqrt(a2) * 4.0 + 2.0)), 60.0);
}

void main() {
  vec3 n = normalize(vNormal), view = normalize(uCam - vPos);
#ifdef ONLY_LEAVES
  // Pictures of leaves shrink away in the distance unless their edges are given back a little at a time.
  vec4 leaf = texture(uLeaves, vec3(vUv, float(vKind.y)));
  vec2 grain = fwidth(vUv) * 512.0;
  float away_ = log2(max(max(grain.x, grain.y), 1.0));
  // Seen from the side a card is a paper-thin line, which no twig is: let it go before that shows.
  vec3 side_ = cross(dFdx(vPos), dFdy(vPos));
  float thin_ = vMat == M_GRASS ? 1.0 : smoothstep(0.02, 0.22, abs(dot(side_, view)) / max(length(side_), 1e-9));
  if (leaf.a * (1.0 + away_ * (vKind.y == 2 ? 0.08 : 0.18)) * thin_ < (vKind.y == 2 && vMat == M_FOLIAGE ? 0.56 : 0.42)) discard;
#endif
  if (dot(n, view) < 0.0 && vMat != M_GRASS && vMat != M_FOLIAGE) n = -n;
  vec3 base = n;                            // snow and moss go by the true slope, not by the bumps
  float open_ = smoothstep(-0.2, 0.7, n.y);  // how much rain a face catches
  bool lawn = vMat == M_GRASS;
#ifdef ONLY_LEAVES
  alb = vColor * mix(vec3(1.0), leaf.rgb * 4.0, 0.9) * (vMat == M_GRASS ? 0.62 : 0.80);
  // A twig is not flat: round its shading from side to side, so each one stands off from the next.
  if (vMat == M_FOLIAGE) {
    vec3 across_ = dFdx(vPos) * dFdy(vUv.y) - dFdy(vPos) * dFdx(vUv.y);
    n = normalize(n + across_ / max(length(across_), 1e-9) * sign(dFdx(vUv.x) * dFdy(vUv.y) - dFdy(vUv.x) * dFdx(vUv.y)) * (vUv.x - 0.5) * 1.5);
  }
  // Needles hang in layers: dark near the stem, light only at the tips.
  if (vKind.y == 2 && vMat == M_FOLIAGE) alb *= pow(leaf.rgb * 4.0, vec3(0.9)) * mix(0.35, 1.25, smoothstep(0.1, 0.95, vUv.y)) * mix(1.0, 0.55, abs(vUv.x - 0.5) * 2.0 * (1.0 - vUv.y));
  glow = vec3(0.0);
  rough = 0.5;
#elif defined(ONLY_BITS)
  glow = vec3(0.0);
  alb = vColor;
  if (vMat == M_FIRE || vMat == M_RAIN) glow = alb;
#else
  q = vLocal; dqx = dFdx(q); dqy = dFdy(q);
  alb = vColor;
  // Patterns run along the wall, whichever of eight ways it faces. On round things the seam between two ways is ragged.
  vec3 t = normalize(vTurn);
  if (dot(n, mat3(uModel) * t) < 0.0) t = -t;
  float ragged = vMat == M_BARK ? (vnoise(q.xy * 23.0 + q.z * 17.0) - 0.5) * 0.7 : 0.0;
  float way = abs(t.y) > 0.995 ? 0.0 : floor(atan(t.z, t.x) / 0.7853982 + 0.5 + ragged) * 0.7853982;
  vec2 facing_ = vec2(cos(way), sin(way));
  float along = dot(q.xz, vec2(-facing_.y, facing_.x));
  // From high up the painted style has pixels about as big as a tile, so single tiles must not differ much.
  float vary = uPainted ? mix(0.25, 1.0, uView) : 1.0;
  if (vMat == M_WATER) n = water(view);
  else {
    dress(t, facing_, along, vKind.y, vary);
    // A round lantern is brightest where the flame is nearest behind the paper.
    if (vMat == M_PAPER && vKind.y > 0) glow *= mix(vec3(0.42, 0.30, 0.20), vec3(1.15), pow(max(dot(n, view), 0.0), 1.5));
    if (!uFine) {
      if (h != 0.0) n = bump(n, h);
      n = normalize(n + mat3(uModel) * slope / max(length(uModel[0].xyz), 1e-3) * (1.0 - pool));
      // Moss gathers on what faces up and stays damp.
      bool stony = vMat == M_STONE || vMat == M_MASONRY;
      if (stony || vMat == M_ROOF || vMat == M_BARK || vMat == M_THATCH) {
        float grow = smoothstep(0.56, 0.74, fbm(q.xz * 1.5 + q.y * 0.8 + 30.0) + (vnoise(q.xz * 31.0 + q.y * 19.0) - 0.5) * 0.12) * smoothstep(0.15, 0.75, base.y);
        grow *= (stony ? 0.85 : vMat == M_BARK ? 0.7 : 0.45) * (1.0 - uSnow);
        alb = mix(alb, vec3(0.085, 0.125, 0.030) * (0.5 + 1.0 * vnoise(q.xz * 9.0 + q.y * 5.0)) * (0.6 + 0.8 * vnoise(q.xz * 60.0 + q.y * 40.0)), grow);
        rough = mix(rough, 1.0, grow);
      }
      // Rain darkens whatever soaks it up and leaves a skin of water that shines.
      if (vMat != M_PAPER && vMat != M_FIRE) {
        float wet = uWet * (1.0 - uSnow) * mix(0.35, 1.0, open_), soaks = (1.0 - metal) * smoothstep(0.25, 0.75, rough);
        alb *= 1.0 - wet * soaks * 0.42;
        rough = mix(rough, vMat == M_THATCH || vMat == M_CLOTH ? 0.7 : vMat == M_ROOF || vMat == M_PAVING ? 0.22 : 0.38, wet * 0.85);
      }
      if (pool > 0.0) {
        vec2 tilt = rainRings(q.xz) * 0.22 + (vec2(vnoise(q.xz * 5.0 + uTime * 0.4), vnoise(q.xz * 5.0 - uTime * 0.4 + 9.0)) - 0.5) * 0.020;
        n = normalize(mix(n, vec3(tilt.x, 1.0, tilt.y), pool));
        alb *= 1.0 - 0.55 * pool;
        rough = mix(rough, 0.05, pool);
      }
    }
  }
#endif

  // Snow settles on whatever faces up, with ragged edges.
  int mat = vMat;
  if (uSnow > 0.0 && !uFine && vMat != M_WATER && vMat != M_FIRE && vMat != M_PAPER && vMat != M_CLOTH) {
    float cover = uSnow * smoothstep(0.50, 0.72, base.y + (vnoise(vLocal.xz * 2.3 + vLocal.y) - 0.5) * 0.35);
    if (vMat == M_PAVING || vMat == M_DIRT) cover *= smoothstep(0.42, 0.62, vnoise(vLocal.xz * 0.6 + 3.0));
    vec3 flakes = vec3(0.70, 0.76, 0.88);
#ifdef ONLY_LEAVES
    cover *= lawn ? 0.4 : 0.8;
#elif !defined(ONLY_BITS)
    if (lawn) cover = uSnow;
    if (cover > 0.0) {
      AX = vec3(1.0, 0.0, 0.0); AY = vec3(0.0, 0.0, 1.0);
      slope = vec3(0.0);
      vec4 s = spread(P_SNOW, 1.9, 0.8);
      flakes *= mix(vec3(1.0), s.rgb, 0.5) * (0.84 + 0.22 * vnoise(q.xz * 0.8));
      n = normalize(mix(n, normalize(base + slope), cover));
      rough = mix(rough, 0.75, cover);
      metal *= 1.0 - cover;
    }
#endif
    alb = mix(alb, flakes, cover);
    if (cover > 0.5) mat = M_SNOW;
  }

  // Clouds drift across the moon; rain clouds cover most of it.
  float cloud = mix(mix(0.45, 1.15, smoothstep(0.30, 0.62, vnoise(vPos.xz * 0.07 + vec2(uTime * 0.05, uTime * 0.02)))), 0.42, uRain);
  float toMoon = dot(n, uMoonDir), sun = 0.0;
  // What faces away from the light needs no look at the shadow map, unless light shines through it.
  if (toMoon > -0.2 || vMat == M_CLOTH || vMat == M_FOLIAGE || lawn) sun = moonShadow(base);
  vec3 light = mix(uEarth, uSky, n.y * 0.5 + 0.5);
  // Sunlit ground throws its own warm light back up under eaves and chins.
  light += uSunColor * vec3(0.30, 0.25, 0.18) * 0.16 * (0.5 - 0.5 * n.y) * (1.0 - uRain * 0.6);
  if (uBeamCount > 0) {
    // In a forest the sun only comes through the gaps, and shade is lit by the bright clearing:
    // whatever faces it shows, whatever turns its back is nearly black.
    // Trees that stand in a beam catch it whole; otherwise their neighbours would hide it.
    vec2 gap = sunGap(vPos + n * 0.1);
    sun = max(sun * gap.x, vMat == M_FOLIAGE ? gap.y * 0.8 : 0.0);
#ifndef ONLY_LEAVES
    if (lawn) alb *= mix(0.45, 1.0, gap.x);
#endif
    cloud = 1.0;
    vec3 g = uBeamAt[0].xyz + vec3(0.0, 2.0, 0.0) - vPos;
    vec2 span = vec2(dot(g.xz, vec2(uBeamShape[0].x, -uBeamShape[0].y)), dot(g.xz, uBeamShape[0].yx));
    span.x = sign(span.x) * max(abs(span.x) - 0.6 / uBeamShape[0].z, 0.0);
    float away = length(vec3(span, g.y)), facing = lawn ? 0.74 : dot(n, normalize(g)) * 0.5 + 0.5;
    light *= 0.05 + (vMat == M_FOLIAGE ? 4.6 : 3.0) * facing * facing * facing * exp(-away * away / 250.0);
  }
  vec3 moon = uSunColor * (cloud + uFlash * 5.0);
  // Thin things glow when lit from behind.
  float thin = vMat == M_CLOTH ? 0.40 : vMat == M_FOLIAGE ? 0.55 : lawn ? 0.45 : 0.0;
  float against = pow(max(dot(-view, uMoonDir), 0.0), 3.0);
  // Skin scatters light a little way past the edge of shade.
  float lit_ = vMat == M_SKIN ? max((toMoon + 0.18) / 1.18, 0.0) : max(toMoon, 0.0);
  light += uSky * uFlash * 5.0 + moon * (lit_ + thin * (0.35 * max(-toMoon, 0.0) + 0.9 * against)) * sun;

  float a2 = max(rough * rough, 0.0025); a2 *= a2;
  vec3 f0 = mix(vec3(vMat == M_WATER ? 0.02 : 0.04), alb, metal), shiny = vec3(0.0), air = vec3(0.0);
  if (vMat != M_FIRE && vMat != M_RAIN) shiny += moon * shine(n, uMoonDir, view, a2) * max(toMoon, 0.0) * sun;
  float reach = length(uCam - vPos);

  for (int i = 0; i < uLightCount; i++) {
    air += uLightCol[i] * uLightSlot[i].z * lampHalo(uLightPos[i].xyz - uCam, -view, reach);
    vec3 d = uLightPos[i].xyz - vPos;
    float dist = length(d), k = dist / uLightPos[i].w;
    if (k >= 1.0) continue;
    d /= dist;
    float fall = (1.0 - k * k); fall *= fall * 1.12 / (0.7 + dist * dist * 0.27);
    float facing = dot(n, d);
    float shade = uLightSlot[i].x < 0.0 ? 1.0 : mix(1.0, lampShadow(int(uLightSlot[i].x), facing > 0.0 ? base : -base), uLightSlot[i].y);
    // A little light always arrives indirectly, so lamp shadows are deep but not black.
    light += uLightCol[i] * fall * (max(facing, 0.0) * 0.92 * shade + max(-facing, 0.0) * thin * shade + 0.045);
    // The flame has a size, which spreads its highlight on smooth things.
    float soft = min(1.0, sqrt(a2) + 0.10 / (dist + 0.6));
    shiny += uLightCol[i] * fall * shade * max(facing, 0.0) * shine(n, d, view, soft * soft);
  }

  // What the surface mirrors: sky above, dim ground below. Smooth wet ground and water get the real picture later.
  float nv = clamp(dot(n, view), 0.001, 1.0);
  vec4 r_ = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r_.x * r_.x, exp2(-9.28 * nv)) * r_.x + r_.y;
  vec3 mirror = f0 * (-1.04 * a004 + r_.z) + (1.04 * a004 + r_.w);
  float real_ = 0.0;
#if !defined(ONLY_BITS) && !defined(ONLY_LEAVES)
  if (!uFine && metal < 0.5 && base.y > 0.85) real_ = smoothstep(0.42, 0.20, rough) * (mat == M_SNOW ? 0.0 : 1.0);
#endif
  if (vMat != M_FIRE && vMat != M_RAIN && uBeamCount == 0) {
    vec3 bounce = reflect(-view, n);
    vec3 seen = mix(uEarth * 1.2, skyColor(vec3(bounce.x, max(bounce.y, 0.02), bounce.z), rough * 7.0), smoothstep(-0.25, 0.15, bounce.y));
    // Under eaves and against walls there is less sky to mirror than an open field would have.
    seen *= mix(0.45, 1.0, smoothstep(0.0, 0.8, base.y));
    shiny += seen * (1.0 - real_);
  }
  vec3 c = alb * (1.0 - metal) * light + shiny * mirror + glow;
  if (metal > 0.0) c += alb * metal * light * 0.22;      // brushed and dented: some light always finds its way back
  bool unlit = vMat == M_FIRE || vMat == M_RAIN;
  if (uFine && !unlit) {
    // Mostly lit by the world. A faint key light keeps his shape readable in full dark.
    float rim = pow(1.0 - nv, 2.0), key = max(dot(n, normalize(vec3(0.75, 0.45, 0.10))), 0.0);
    c = c * 1.05 + alb * (0.012 + key * key * 0.09 + rim * 0.05);
  } else if (!unlit) {
    float far = length(vPos.xz - uHero.xz);
    // Low mist lies in banks over the ground.
    if (vMat != M_PAPER && uMist > 0.0) {
      vec2 w = vPos.xz * 0.17 + vec2(uTime * 0.06, -uTime * 0.035);
      float bank = vnoise(w) * 0.65 + vnoise(w * 2.9 + uTime * 0.05) * 0.35;
      float mist = smoothstep(0.35, 0.75, bank) * exp(-max(vPos.y + 0.1, 0.0) * 1.7) * uMist * smoothstep(1.0, 16.0, reach);
      c = mix(c, uSky * 1.1 + light * 0.10, min(mist * 0.22, 0.6));
    }
    float veil = 1.0 - exp(-pow(reach / mix(125.0, 46.0, clamp(uMist * 0.35 + uRain * 0.45, 0.0, 1.0)), 1.6));
    c = mix(c * mix(1.0, uBeamCount > 0 ? 1.0 : 0.25, smoothstep(9.0, 30.0, far)), mix(c, haze(-view), veil), uView);
    real_ *= 1.0 - veil * uView;
  }
  if (!unlit) c += air * AIR;
  vec3 glowing = vec3(0.0);
  if (!uPainted && !unlit) for (int i = 0; i < uBeamCount; i++) if (uBeamAt[i].w > 0.0) {
    vec3 band = mix(uBeamEdge * beamBand(beamSpan(i, uCam, -view, reach, 1.28)), uBeamCore, beamBand(beamSpan(i, uCam, -view, reach, 1.0)));
    glowing = max(glowing, band * uBeamAt[i].w);
  }
  c += glowing * glowing * 0.9;
  oColor = vec4(min(c, vec3(60.0)), real_ * dot(mirror, vec3(0.333)));
  oData = vec4(n * 0.5 + 0.5, float(mat + (uFine ? 128 : 0)) / 255.0);
}`;

export const SCENE_FS = sceneShader(), LEAVES_FS = sceneShader('leaves'), BITS_FS = sceneShader('bits');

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
precision highp sampler2DArray;
in vec3 vDir;
uniform vec3 uMoonDir, uSunColor, uSky;
uniform float uTime, uRain, uMist, uFlash;
uniform vec3 uCam;
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform vec3 uLightSlot[${MAX_LIGHTS}];
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oData;
${FAST_NOISE}
${BEAMS}
${SKYLIGHT}
${HAZE}
${HALO}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0), day = smoothstep(0.5, 1.2, max(uSunColor.r, uSunColor.g));
  oData = vec4(0.5, 1.0, 0.5, float(${MAT.SKY}) / 255.0);
  if (uBeamCount > 0) {                     // no open sky: only gloom between the trunks
    oColor = vec4(uSky * mix(0.14, 0.5, smoothstep(0.0, 0.7, up)), 0.0);
    return;
  }
  vec3 photo = skyColor(vec3(d.x, max(d.y, 0.0), d.z), 0.0), c = photo;
  float thick = smoothstep(0.7, 2.2, dot(photo, vec3(0.333)) / max(dot(uSky, vec3(0.333)), 1e-4));

  // Stars sit in cells of a grid wrapped around the sky; each twinkles at its own pace. Clouds hide them.
  if (day < 1.0) {
    vec2 g = vec2(atan(d.x, d.z) * 34.0, d.y * 48.0), cell = floor(g);
    float seed = hash(cell + 17.0), spot = length(fract(g) - 0.5 - (vec2(hash(cell), hash(cell + 5.0)) - 0.5) * 0.6);
    float star = step(0.72, seed) * smoothstep(0.075, 0.01, spot) * (0.3 + 0.7 * fract(seed * 31.0)) * (0.7 + 0.3 * sin(uTime * (1.0 + seed * 3.0) + seed * 60.0));
    c += vec3(0.75, 0.82, 1.0) * star * 0.7 * (1.0 - day) * (1.0 - uSkyRain.z) * (1.0 - thick) * smoothstep(0.03, 0.25, up);
  }
  // Moon or sun, with a glow around it.
  float near = dot(d, uMoonDir), disc = smoothstep(0.99930, 0.99945, near) * (0.72 + 0.28 * vnoise(d.xy * 90.0 + 3.0));
  c += (uSunColor * 0.5 + 0.12) * (disc * mix(5.0, 16.0, day) * (1.0 - 0.6 * thick) + pow(max(near, 0.0), 220.0) * 0.45 + pow(max(near, 0.0), 24.0) * 0.07) * (1.0 - 0.93 * uRain);

  // The lowest sky is seen through the same air as the hills in front of it.
  c = mix(haze(d), c, smoothstep(0.0, 0.10 + 0.12 * clamp(uMist * 0.5 + uRain * 0.5, 0.0, 1.0), d.y));
  c += uSky * uFlash * 6.0 * (0.4 + thick);
  // Lamps seen against the sky carry the same halo as lamps seen against a wall.
  for (int i = 0; i < uLightCount; i++) c += uLightCol[i] * uLightSlot[i].z * lampHalo(uLightPos[i].xyz - uCam, d, 1e4) * AIR;
  oColor = vec4(c, 0.0);
}`;

export const SHADOW_FS = `${HEAD}
void main() {}`;
/** Shadows of leaves have the gaps the leaves have. */
export const LEAF_SHADOW_FS = `${HEAD}
precision highp sampler2DArray;
in vec2 vUv;
flat in ivec2 vKind;
uniform sampler2DArray uLeaves;
void main() { if (texture(uLeaves, vec3(vUv, float(vKind.y))).a < 0.4) discard; }`;
