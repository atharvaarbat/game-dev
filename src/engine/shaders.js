import { MATERIALS, MAT } from './materials.js';
import { MAX_GLYPHS } from './glyphs.js';

export const MAX_LIGHTS = 32;                  // one bit each in a tile of the lamp map
export const TILES = [32, 18];
export const MAX_RIPPLES = 8;

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;
/**
 * Lamps, and which of them can matter where on the screen (lamp-tiles.js): the picture is cut into tiles, and each has one
 * bit per lamp. A pixel only works through the few that reach it, so a whole town may be lit at once.
 *   for (uint bits = lampsAt(uv); bits != 0u; bits &= bits - 1u) { int i = lowest(bits); ... }
 */
export const LAMPS = `
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];   // xyz + radius
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform highp usampler2D uTiles;
uniform vec2 uPicture;                   // size of what is drawn into, in pixels
uint lampsAt(vec2 uv) { return texelFetch(uTiles, ivec2(clamp(uv, 0.0, 0.9999) * vec2(${TILES[0]}, ${TILES[1]})), 0).r; }
int lowest(uint m) { return int(log2(float(m & (~m + 1u))) + 0.5); }
`;
export const MATERIAL_DEFINES = MATERIALS.map((m) => `#define M_${m.name} ${m.id}`).join('\n');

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

/** The same noise from a small texture: a tenth of the work, for shaders that ask for it dozens of times a pixel. */
export const FAST_NOISE = `
uniform sampler2D uNoise;
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1130));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 17.0);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r;
}`;

/** Color of the air far away, where ground and sky meet. Shared so they blend without a seam. */
export const HAZE = `
vec3 haze(vec3 dir) {
  if (uBeamCount > 0) return uSky * 0.14;      // under a forest roof the distance is dark
  // Far things take on the color of the sky just above them, warmer on the side of the sun.
  float toSun = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uMoonDir.x, 0.0, uMoonDir.z))), 0.0);
  vec3 air = skyColor(normalize(vec3(dir.x, 0.12, dir.z)), 5.5);
  return mix(air, vec3(dot(air, vec3(0.333))), 0.25) * 0.95 + uSunColor * (0.012 + 0.05 * toSun * toSun) * (1.0 - 0.7 * uRain) + uSky * 0.18 * uMist;
}
`;

/**
 * Soft halo of damp air around a lamp. The air only glows within HALO metres of it, fading
 * smoothly to nothing, and the glow is added up along the part of the view ray inside that
 * ball. Being finite, halos stay halos however far you look: distant lamps cannot pile up
 * into fog, and there is no edge to see.
 */
export const HALO = `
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

export const WIND = `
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
// Where this copy stands: xyz and size; cos and sin of its turn, brightness, height. Things drawn once leave these at rest.
layout(location=4) in vec4 aPlace;
layout(location=5) in vec4 aTurn;
layout(location=6) in vec2 aWeave;       // place on the bolt of cloth, in metres; 0 for everything else
invariant gl_Position;                 // the depth pass and the lit pass must agree to the last bit
uniform mat4 uViewProj, uModel;
${WIND}
out vec3 vPos, vLocal, vNormal, vTurn, vColor;
out vec2 vUv;
flat out ivec2 vKind;                    // material, and which way its grain runs or which leaf picture it shows
void main() {
  vec3 own = aPos * vec3(1.0, aTurn.w, 1.0) * aPlace.w, face = aNormal;
  own = vec3(aTurn.x * own.x + aTurn.y * own.z, own.y, aTurn.x * own.z - aTurn.y * own.x) + aPlace.xyz;
  face.xz = vec2(aTurn.x * face.x + aTurn.y * face.z, aTurn.x * face.z - aTurn.y * face.x);
  vec4 p = uModel * vec4(own, 1.0);
  if (aMatSway.y > 0.0) p.xyz += wind(p.xyz) * aMatSway.y;
  vPos = p.xyz;
  vLocal = own;
  vTurn = face;                          // the normal before the object was turned: patterns go by it
  vNormal = mat3(uModel) * face;
  vColor = aColor * aTurn.z;
  int code = int(aMatSway.x + 0.5), extra = code >> 5;
  vKind = ivec2(code & 31, extra);
  vUv = aWeave;
  if (vKind.x == ${MAT.FOLIAGE} || (vKind.x == ${MAT.FIRE} && extra > 0)) {
    vKind.y = extra > 0 ? (extra - 1) >> 2 : -1;
    int corner = (extra - 1) & 3;
    vUv = vec2(corner == 1 || corner == 2, corner >= 2);
  }
  gl_Position = uViewProj * p;
}`;

/** Camera-facing particle quads: iPart = xyz + size, iTint = rgb + material. */
export const PARTICLE_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=4) in vec4 iPart;
layout(location=5) in vec4 iTint;
uniform mat4 uViewProj;
uniform vec3 uCamRight, uCamUp;
uniform float uGrain;                    // sparks are drawn large for the styles made of cells, true to size in plain 3D
out vec3 vPos, vLocal, vNormal, vTurn, vColor;
out vec2 vUv;
flat out ivec2 vKind;
void main() {
  vec3 p = iPart.xyz + (uCamRight * aPos.x + uCamUp * aPos.y) * iPart.w * (int(iTint.a + 0.5) == ${MAT.FIRE} ? uGrain : 1.0);
  vPos = p; vLocal = p; vNormal = vec3(0.0, 1.0, 0.0); vColor = iTint.rgb; vTurn = vNormal; vUv = vec2(0.0);
  vKind = ivec2(int(iTint.a + 0.5), -1);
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
out vec3 vPos, vLocal, vNormal, vTurn, vColor;
out vec2 vUv;
flat out ivec2 vKind;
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
  vec2 size = uFlakes ? vec2(0.028 + iSeed.w * 0.016) : vec2(0.0045, 0.16 + iSeed.w * 0.18);
  lit = uFlakes ? lit * 1.6 + uSunFlake : lit + uSunFlake * 0.75;
  size *= smoothstep(0.8, 3.0, length(p - uCam));       // nothing right against the lens
  p += uCamRight * aPos.x * size.x - dir * (aPos.y + 0.5) * size.y;
  vPos = p; vLocal = p; vNormal = vec3(0.0, 1.0, 0.0);
  vColor = lit * (0.6 + 0.6 * iSeed.w);
  vTurn = vNormal; vUv = vec2(0.0);
  vKind = ivec2(${MAT.RAIN}, -1);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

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

${BAYER}
/** The plain 3D picture, with stair-steps along edges smoothed out (after Lottes' FXAA). */
vec3 smooth_(vec2 at) {
  vec2 px = 1.0 / vec2(textureSize(uColor, 0)), uv = at * px;
  const vec3 L = vec3(0.30, 0.59, 0.11);
  vec3 mid = textureLod(uColor, uv, 0.0).rgb;
  float nw = dot(textureLod(uColor, uv + vec2(-1.0, 1.0) * px, 0.0).rgb, L), ne = dot(textureLod(uColor, uv + px, 0.0).rgb, L);
  float sw = dot(textureLod(uColor, uv - px, 0.0).rgb, L), se = dot(textureLod(uColor, uv + vec2(1.0, -1.0) * px, 0.0).rgb, L), m = dot(mid, L);
  float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
  // Points and hairlines that stand out from everything round them: melt them in. There is no edge to follow.
  vec3 round_ = 0.25 * (textureLod(uColor, uv + vec2(px.x, 0.0), 0.0).rgb + textureLod(uColor, uv - vec2(px.x, 0.0), 0.0).rgb + textureLod(uColor, uv + vec2(0.0, px.y), 0.0).rgb + textureLod(uColor, uv - vec2(0.0, px.y), 0.0).rgb);
  if (hi - lo < max(0.03, hi * 0.10)) return mid;
  float stray = clamp(abs(dot(round_, L) * 0.67 + (nw + ne + sw + se) * 0.0825 - m) / (hi - lo), 0.0, 1.0);
  stray = smoothstep(0.12, 0.85, stray) * 0.75;
  // Along the edge, not across it: at right angles to the way brightness changes.
  vec2 d = vec2((sw + se) - (nw + ne), (ne + se) - (nw + sw));
  d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03, 0.008)), -8.0, 8.0) * px;
  vec3 a = 0.5 * (textureLod(uColor, uv - d / 6.0, 0.0).rgb + textureLod(uColor, uv + d / 6.0, 0.0).rgb);
  vec3 b = a * 0.5 + 0.25 * (textureLod(uColor, uv - d * 0.5, 0.0).rgb + textureLod(uColor, uv + d * 0.5, 0.0).rgb);
  float l = dot(b, L);
  return mix(l < lo || l > hi ? a : b, round_, stray);
}

void main() {
  vec2 px = floor(gl_FragCoord.xy);
  if (uRaw) { oColor = vec4(smooth_(gl_FragCoord.xy * uToScene) + (bayer4(ivec2(px)) - 0.5) / 255.0, 1.0); return; }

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

