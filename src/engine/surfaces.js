import { MAX_RIPPLES } from './shaders.js';
import { PHOTO_DEFINES } from './textures.js';

/**
 * What every material looks like, as GLSL. `dress()` turns the paint of a vertex (alb) into a real surface:
 * color, bumps, roughness, and how metallic it is. All maps and episodes share it, so a new object only has to
 * pick a material from materials.js and gets all of this for nothing.
 *
 * Photos hold how a surface varies around its own average; the paint supplies the average. Layouts that have
 * to follow the geometry (tiles, joints, puddles) are worked out here, and photos fill them.
 */

/** Light from the sky, from a photograph tinted to the map's own sky color. Also what shiny things reflect. */
export const SKYLIGHT = `
uniform sampler2DArray uSkyMap;
uniform vec4 uSkyAt, uSkyRain;       // layer, turn, stretch towards the sun, share of rain cloud | layer, turn
uniform vec3 uSkyHue, uSkyRainHue;
vec3 skyPhoto(vec3 d, vec4 at, vec3 hue, float lod) {
  float e = asin(clamp(d.y, 0.0, 1.0)) * 0.63662;
  e = e < at.z ? e / max(at.z, 1e-3) * at.w : mix(at.w, 1.0, (e - at.z) / (1.0 - at.z));
  vec3 s = textureLod(uSkyMap, vec3(atan(d.x, d.z) * 0.159155 + at.y, e, at.x), lod).rgb;
  return s * s * 12.0 / hue;
}
/** lod 0 is sharp, 6 is only broad areas of light. */
vec3 skyColor(vec3 d, float lod) {
  vec3 c = vec3(0.0);
  float wet = uSkyRain.z;
  if (wet < 1.0) c = skyPhoto(d, uSkyAt, uSkyHue, lod) * (1.0 - wet);
  if (wet > 0.0) c += skyPhoto(d, vec4(uSkyRain.xy, 0.5, 0.5), uSkyRainHue, lod) * wet;
  return c * uSky * 1.35;
}
`;

export const SURFACES = `
${PHOTO_DEFINES}
uniform sampler2DArray uPhoto, uRelief;

vec3 q, dqx, dqy;                    // place on the object, and its change to the next pixels
vec3 AX, AY;                         // directions a photo runs across and up
vec3 alb, glow, slope;               // slope: tilt that the photo gives the normal
float rough, metal, h;               // h: height in metres of what is laid out here, for bump()
float pool, low;                     // standing water, 0..1, and how deep this spot lies

/** One photo laid along AX and AY, repeating every \`size\` metres. rgb around 1, a = roughness. */
vec4 photo(float layer, float size, vec2 shift, float relief) {
  float k = 1.0 / size;
  vec2 uv = vec2(dot(q, AX), dot(q, AY)) * k + shift, gx = vec2(dot(dqx, AX), dot(dqx, AY)) * k, gy = vec2(dot(dqy, AX), dot(dqy, AY)) * k;
  vec3 at = vec3(uv, layer), s = textureGrad(uRelief, at, gx, gy).rgb;
  slope += (AX * (s.x * 2.0 - 1.0) + AY * (s.y * 2.0 - 1.0)) * relief;
  return vec4(textureGrad(uPhoto, at, gx, gy).rgb * 4.0, s.z);
}
/** The same photo at two sizes and angles, mixed in patches, so that wide ground never shows a repeat. */
vec4 spread(float layer, float size, float relief) {
  // Most ground lies clearly in one patch or the other, and then one look at the photo is enough.
  float k = smoothstep(0.44, 0.56, vnoise(q.xz * 0.37 + layer * 3.0));
  vec4 one = vec4(0.0), two = vec4(0.0);
  if (k < 1.0) one = photo(layer, size, vec2(0.0), relief * (1.0 - k));
  if (k > 0.0) {
    vec3 a = AX, b = AY;
    AX = a * 0.8 + b * 0.6; AY = b * 0.8 - a * 0.6;
    two = photo(layer, size * 1.37, vec2(0.37, 0.11), relief * k);
    AX = a; AY = b;
  }
  return mix(one, two, k);
}
/** Which way photos run on this face. grain: 0 upright, 1..8 lying, in steps of an eighth of a half turn. */
void axes(vec3 n, vec2 facing_, int grain) {
  bool flat_ = abs(n.y) > 0.7;
  vec3 nq = flat_ ? vec3(0.0, 1.0, 0.0) : vec3(facing_.x, 0.0, facing_.y);
  float a = float(grain - 1) * 0.3926991;
  AY = grain > 0 ? vec3(cos(a), 0.0, sin(a)) : flat_ ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  AX = cross(AY, nq);
  if (dot(AX, AX) < 0.2) { AX = flat_ ? vec3(1.0, 0.0, 0.0) : vec3(-facing_.y, 0.0, facing_.x); AY = vec3(0.0, 1.0, 0.0); }
  AX = normalize(AX);
}
/** Where rain collects on the ground. */
float puddles(vec2 p, float low) {
  return smoothstep(0.50, 0.60, vnoise(p * 0.42 + 7.0) + (vnoise(p * 2.1) - 0.5) * 0.10 + low) * smoothstep(0.25, 0.8, uWet) * (1.0 - uSnow) * smoothstep(48.0, 26.0, length(vPos - uCam));
}

/** Soil, from bare trodden earth to mud. */
void earth(float stony, float show) {
  float pick = smoothstep(0.44, 0.60, vnoise(q.xz * 0.75 + 40.0) + (vnoise(q.xz * 7.0) - 0.5) * 0.16 + stony) * 0.8;
  vec4 s = vec4(0.0);
  if (pick < 0.8) s = spread(uWet > 0.5 ? P_MUD : P_DIRT, 1.6, (1.0 - pick) * show);
  if (pick > 0.0) s = mix(s, spread(P_GRAVEL, 1.7, pick * show), pick < 0.8 ? pick : 1.0);
  low = (s.g - 1.0) * -0.20;      // water stands between the stones, not on them
  alb = mix(alb, vec3(dot(alb, vec3(0.3, 0.6, 0.1))), 0.30) * s.rgb * (0.56 + 0.30 * vnoise(q.xz * 1.1));
  rough = mix(0.95, s.a, 0.3);
}

void dress(vec3 n, vec2 facing_, float along, int grain, float vary) {
  bool flat_ = abs(n.y) > 0.7;
  slope = glow = vec3(0.0);
  rough = 0.85; metal = 0.0; h = 0.0; pool = low = 0.0;
  // Which way a slope runs down, for things laid in courses: tiles and thatch.
  float across = along, down = dot(q.xz, facing_);
  axes(n, facing_, grain);
  vec4 s;

  if (vMat == M_GRASS || (vMat == M_DIRT && vColor.g > vColor.r - 0.06)) {
    if (n.y > 0.55) { AX = vec3(1.0, 0.0, 0.0); AY = vec3(0.0, 0.0, 1.0); }
    // Vertex paint says how much turf is left: soil is redder than it is green.
    float patchy = fbm(q.xz * 0.33 + 4.0), turf = smoothstep(-0.045, 0.015, vColor.g - vColor.r);
    vec3 paint = alb;
    if (turf < 0.99) earth(0.0, 1.0 - turf); else { rough = 0.95; alb *= 0.6; }
    if (turf > 0.01) {
      float fallen = smoothstep(0.46, 0.56, patchy + (vnoise(q.xz * 6.0) - 0.5) * 0.12);
      vec4 lawn = vec4(0.0);
      if (fallen < 1.0) lawn = spread(P_TURF, 1.8, (1.0 - fallen) * turf);
      if (fallen > 0.0) lawn = mix(lawn, spread(P_LITTER, 2.1, fallen * turf), fallen);
      vec3 green = mix(paint, vec3(dot(paint, vec3(0.3, 0.6, 0.1))), 0.22) * lawn.rgb * (0.40 + 0.42 * vnoise(q.xz * 0.45));
      green = mix(green, green * vec3(1.40, 1.05, 0.62), smoothstep(0.50, 0.74, patchy) * 0.65);     // bleached by the sun
      // The edge between them follows the photo, so blades and crumbs interlock.
      float k = smoothstep(0.30, 0.70, turf + (lawn.g - 1.0) * 0.25);
      alb = mix(alb, green, k);
      rough = mix(rough, 0.9, k);
      // Turf does not hold on steep banks.
      float bare = smoothstep(0.82, 0.64, n.y + (lawn.g - 1.0) * 0.08) * (uBeamCount > 0 ? 0.0 : 1.0);
      alb = mix(alb, vec3(0.25, 0.20, 0.15) * lawn.rgb, bare * 0.85);
      pool = puddles(q.xz, low - 0.05 - 0.10 * k) * (1.0 - bare) * step(0.93, n.y);
    } else pool = puddles(q.xz, low) * step(0.93, n.y);
  } else if (vMat == M_DIRT) {
    if (n.y > 0.55) { AX = vec3(1.0, 0.0, 0.0); AY = vec3(0.0, 0.0, 1.0); }
    earth(0.04, 1.0);
    pool = puddles(q.xz, low + 0.01) * step(0.93, n.y);
  } else if (vMat == M_PAVING) {
    AX = vec3(1.0, 0.0, 0.0); AY = vec3(0.0, 0.0, 1.0);
    vec2 slab = blocks(q.xz, vec2(1.55, 1.05));
    float worn = fbm(q.xz * 2.4), joint = smoothstep(0.012, 0.055, slab.x);
    s = photo(P_STONE, 1.7, vec2(slab.y * 7.0, slab.y * 3.0), 1.0);
    alb *= s.rgb * 0.82 * (0.62 + 0.45 * slab.y) * (0.82 + 0.30 * worn) * mix(vec3(1.0), vec3(1.10, 1.0, 0.86), step(0.62, fract(slab.y * 7.3)) * 0.8);
    float crack = step(0.80, fract(slab.y * 13.7)) * smoothstep(0.35, 0.6, vnoise(q.xz * 0.9 + 5.0)) * smoothstep(0.012, 0.0, abs(dot(q.xz, vec2(cos(slab.y * 40.0), sin(slab.y * 40.0))) * 0.5 + (fbm(q.xz * 2.0) - 0.5) * 0.35 - floor(slab.y * 9.0) * 0.1));
    alb *= 1.0 - 0.6 * crack;
    // Moss and earth fill the joints.
    alb = mix(mix(vec3(0.05, 0.045, 0.04), vec3(0.07, 0.10, 0.035), smoothstep(0.35, 0.6, vnoise(q.xz * 0.8)) * (1.0 - uSnow)) * s.rgb, alb, joint);
    h = joint * 0.030 + slab.y * 0.010 + worn * 0.006 - crack * 0.010;
    rough = mix(0.95, s.a * 0.85, joint);
    pool = puddles(q.xz, 0.0) * step(0.9, n.y);
  } else if (vMat == M_STONE) {
    // Boulders and carvings face every way at once, so the photo comes from three sides and is blended.
    vec3 w = pow(abs(normalize(cross(dqx, dqy) + n * 1e-9)), vec3(5.0));
    w /= w.x + w.y + w.z;
    s = vec4(0.0);
    if (w.x > 0.02) { AX = vec3(0.0, 0.0, 1.0); AY = vec3(0.0, 1.0, 0.0); s += photo(P_ROCK, 1.3, vec2(0.0), 1.1 * w.x) * w.x; }
    if (w.y > 0.02) { AX = vec3(1.0, 0.0, 0.0); AY = vec3(0.0, 0.0, 1.0); s += photo(P_ROCK, 1.3, vec2(0.31), 1.1 * w.y) * w.y; }
    if (w.z > 0.02) { AX = vec3(1.0, 0.0, 0.0); AY = vec3(0.0, 1.0, 0.0); s += photo(P_ROCK, 1.3, vec2(0.67), 1.1 * w.z) * w.z; }
    alb *= s.rgb * (0.56 + 0.50 * fbm(vec2(q.x + q.z, q.y + q.z * 0.5) * 1.3 + 9.0));
    rough = mix(0.8, s.a, 0.5);
  } else if (vMat == M_MASONRY) {
    vec2 p = flat_ ? q.xz : vec2(along + n.x * 0.3, q.y);
    vec2 slab = blocks(p, flat_ ? vec2(1.1, 0.75) : vec2(0.68, 0.34));
    float joint = smoothstep(0.004, 0.035, slab.x);
    s = photo(P_ROCK, 1.1, vec2(slab.y * 5.0, slab.y * 9.0), 0.9);
    alb *= s.rgb * (0.58 + 0.50 * slab.y) * mix(vec3(1.0), vec3(1.12, 1.02, 0.86), fract(slab.y * 5.7) * 0.8) * mix(0.25, 1.0, joint);
    h = joint * 0.040 + slab.y * 0.012;
    rough = mix(0.85, s.a, 0.4);
  } else if (vMat == M_PLASTER) {
    // Lime plaster over clay: stains, rain streaks, hairline cracks, and spots where it has fallen off.
    vec2 p = vec2(along, q.y);
    s = photo(P_PLASTER, 1.9, vec2(0.0), 0.8);
    float streak = vnoise(vec2(along * 4.3, q.y * 0.45)), crack = smoothstep(0.006, 0.0, abs(fbm(p * 1.3 + 3.0) + 0.05 * vnoise(p * 14.0) - 0.56)) * smoothstep(0.50, 0.70, vnoise(p * 0.8 + 50.0));
    float bare = smoothstep(0.80, 0.815, fbm(p * 0.95 + 21.0) + 0.10 * vnoise(p * 7.0) + (s.g - 1.0) * 0.04);
    alb *= 0.86 * mix(vec3(1.0), s.rgb, 0.9) * mix(vec3(1.0), vec3(0.72, 0.64, 0.54), smoothstep(0.50, 0.85, streak) * 0.8);
    if (bare > 0.0) alb = mix(alb, vec3(0.30, 0.20, 0.13) * photo(P_CLAY, 1.2, vec2(0.0), bare).rgb, bare);
    alb *= 1.0 - 0.5 * crack;
    h = -crack * 0.006 - bare * 0.022;
    rough = 0.92;
  } else if (vMat == M_CERAMIC) {
    float turn = atan(q.z, q.x), glaze = smoothstep(0.02, 0.06, q.y - 0.02 + 0.22 * (vnoise(vec2(turn * 3.0, 1.0)) - 0.5));
    s = photo(P_STONE, 0.6, vec2(0.0), 0.35 * (1.0 - glaze));
    alb *= 0.72 * mix(s.rgb, vec3(1.0), 0.45 + 0.4 * glaze) * (0.85 + 0.25 * vnoise(vec2(along * 5.0, q.y * 9.0)));
    alb = mix(alb, alb * vec3(0.50, 0.38, 0.32), glaze);        // dark glaze that ran down from the neck
    h = sin(q.y * 46.0) * 0.0012;
    rough = mix(0.72, 0.16 + 0.12 * vnoise(vec2(along, q.y) * 14.0), glaze);
  } else if (vMat == M_WOOD) {
    s = photo(P_WOOD, 0.75, vec2(0.0), 0.9);
    alb *= s.rgb * (0.46 + 0.28 * fbm(q.xz * 0.9 + q.y));
    rough = 0.55 + 0.45 * s.a;
  } else if (vMat == M_LACQUER) {
    // Smooth, faded in the open, worn through to bare wood here and there.
    s = photo(P_WOOD, 0.75, vec2(0.0), 0.0);
    float worn = smoothstep(0.60, 0.70, fbm(vec2(along, q.y) * 3.4 + 5.0) + (1.0 - s.g) * 0.10);
    slope = AX * (s.g - 1.0) * 0.08;
    alb *= 0.80 + 0.28 * vnoise(vec2(along, q.y) * 2.2) + 0.10 * (s.g - 1.0);
    alb = mix(alb, vec3(0.26, 0.19, 0.14) * s.rgb, worn * 0.75);
    h = -worn * 0.002;
    rough = mix(0.26 + 0.20 * vnoise(vec2(along, q.y) * 5.0), 0.8, worn);
  } else if (vMat == M_PLANKS) {
    float board = floor(dot(q, AX) * 4.5), id = hash(vec2(board, 3.0));
    s = min(photo(P_BOARDS, 2.0, vec2(0.0), 1.0), vec4(1.4));
    alb *= s.rgb * (0.46 + 0.28 * id);
    alb = mix(alb, vec3(dot(alb, vec3(0.33))) * vec3(1.02, 1.0, 0.96), 0.30 * fract(id * 7.0));     // some have gone grey
    rough = 0.45 + 0.5 * s.a;
  } else if (vMat == M_BARK) {
    s = photo(P_BARK, 1.1, vec2(0.0), 1.5);
    alb *= s.rgb * (0.72 + 0.5 * vnoise(q.xz * 3.0 + q.y * 1.7));
    rough = 0.92;
  } else if (vMat == M_ROOF) {
    // Round cover tiles over the joints between flat pan tiles, laid in overlapping courses.
    float s1 = across * 2.35, run = down * 2.5, side = abs(fract(s1) - 0.5) * 2.0, lip = fract(run);
    float cover = sqrt(max(0.0, 1.0 - pow((1.0 - side) / 0.46, 2.0)));
    float id = hash(vec2(floor(s1 + (cover > 0.0 ? 0.5 : 0.0)) + (cover > 0.0 ? 50.0 : 0.0), floor(run)));
    AX = vec3(-facing_.y, 0.0, facing_.x); AY = vec3(facing_.x, 0.0, facing_.y);
    s = photo(P_STONE, 1.2, vec2(id * 5.0, id * 3.0), 0.5);
    alb *= mix(mix(0.42, 0.62, vary), 1.12, max(cover, 0.25 * (1.0 - side))) * mix(0.98, 0.74 + 0.48 * id, vary) * mix(mix(0.85, 0.42, vary), 1.10, smoothstep(0.0, 0.16, lip));
    alb *= 1.0 + 0.25 * smoothstep(0.85, 0.97, lip);
    alb *= s.rgb * (0.70 + 0.50 * fbm(q.xz * 0.8 + 2.0));
    // Lichen in pale rosettes, thickest where a tile stays damp.
    alb = mix(alb, vec3(0.34, 0.35, 0.28) * s.rgb, smoothstep(0.66, 0.74, fbm(q.xz * 2.3 + 60.0)) * 0.55);
    h = cover * 0.085 + lip * 0.045;
    rough = 0.42 + 0.25 * s.a;
  } else if (vMat == M_THATCH) {
    // Reed in thick overlapping layers, each ending in a ragged lip that shades the one below.
    float clump_ = vnoise(vec2(across * 3.2, down * 0.9)), run = down * 1.25 + (vnoise(vec2(across * 17.0, down * 1.6)) - 0.5) * 0.16 + (clump_ - 0.5) * 0.18, lip = fract(run);
    if (abs(n.y) > 0.25) { AX = vec3(-facing_.y, 0.0, facing_.x); AY = vec3(facing_.x, 0.0, facing_.y) * 1.25; } else lip = 0.7;
    s = photo(P_THATCH, 0.85, vec2(0.0), 1.2);
    alb *= 0.78 * mix(vec3(1.0), s.rgb, max(vary, 0.5)) * mix(0.97, 0.76 + 0.45 * clump_, vary) * mix(0.62, 1.06, smoothstep(0.0, 0.34, lip));
    alb = mix(alb, vec3(dot(alb, vec3(0.33))) * vec3(0.92, 0.94, 0.92), smoothstep(0.40, 0.78, fbm(q.xz * 0.6 + 6.0)) * 0.7);    // old, grey reed
    h = lip * 0.035;
    rough = 0.95;
  } else if (vMat == M_BAMBOO) {
    float node = abs(fract((grain > 0 ? dot(q, AY) : q.y) * 1.7) - 0.5);
    s = photo(P_WOOD, 0.5, vec2(0.0), 0.12);
    alb *= mix(0.40, 1.0, smoothstep(0.012, 0.05, node)) * (1.0 + 0.35 * smoothstep(0.13, 0.08, node)) * mix(vec3(1.0), s.rgb, 0.25);
    alb *= mix(vec3(1.0), vec3(1.25, 1.08, 0.70), vnoise(q.xz * 1.7 + q.y * 0.15));
    rough = 0.34;
  } else if (vMat == M_PAPER) {
    // Screens have a lattice of thin laths behind the paper; round lanterns are held open by bamboo hoops.
    vec2 g = abs(fract(vec2(along * 3.6, q.y * 3.1)) - 0.5);
    float hoop = abs(fract(q.y * 26.0) - 0.5), lattice = grain > 0 ? 0.30 + 0.70 * smoothstep(0.02, 0.22, hoop) : 1.0 - smoothstep(0.425, 0.445, max(g.x, g.y)) * 0.97;
    if (grain > 0) h = hoop * 0.012;
    float flicker = 0.9 + 0.1 * sin(uTime * 3.0 + along * 0.6) * sin(uTime * 7.1 + along);
    s = photo(P_LINEN, 0.45, vec2(0.0), 0.15);
    // Lit from behind: brightest where the lamp stands, and the fibres show.
    float bright = 0.30 + 0.85 * smoothstep(0.15, 0.85, vnoise(vec2(along * 1.1, q.y * 1.0 - uTime * 0.12)));
    glow = uLamps * pow(alb, vec3(mix(1.45, 0.95, bright))) * mix(0.03, 1.15, lattice) * mix(1.0, s.g, 0.7) * flicker * (grain > 0 ? 0.95 : bright);
    alb *= mix(0.75, 0.2, uLamps) * mix(0.35, 1.0, lattice);
  } else if (vMat == M_FOLIAGE) {
    alb *= 0.62 + 0.70 * vnoise(q.xz * 5.0 + q.y * 3.7);
    rough = 0.55;
  } else if (vMat == M_FIRE || vMat == M_RAIN) {
    glow = alb;
  } else if (vMat == M_STRAW) {
    // Woven hat: spokes from the tip crossed by concentric rings, each strand round. Up close every
    // spoke splits into the fine straws it is made of.
    float r = length(q.xz), turn = atan(q.z, q.x), px = length(dqx) + length(dqy);
    vec2 weave = vec2(turn * 6.6845, r * 26.0), f = fract(weave);
    float over = step(0.5, fract((floor(weave.x) + floor(weave.y)) * 0.5));
    float strand = mix(sin(f.x * 3.14159), sin(f.y * 3.14159), over);
    alb *= mix(1.0, 0.45 + 0.68 * pow(strand, 0.6), smoothstep(0.030, 0.008, px));
    float straws = mix(sin(turn * 6.6845 * 6.28318 * 6.0), sin(r * 26.0 * 6.28318 * 5.0), over);
    alb *= 1.0 + 0.20 * straws * smoothstep(0.0022, 0.0007, px);
    rough = 0.62;
  } else if (vMat == M_METAL) {
    metal = 1.0;
    rough = 0.24;
    if (!uFine) {
      s = photo(P_METAL, 0.9, vec2(0.0), 0.5);
      float rust = smoothstep(0.02, 0.10, s.r - s.b);
      alb = mix(alb, vec3(0.20, 0.10, 0.055) * s.rgb, rust * 0.75);
      metal = 1.0 - 0.85 * rust;
      rough = mix(0.34, 0.85, rust);
    }
  } else if (vMat == M_CLOTH) {
    rough = 0.9;
    if (!uFine) {
      s = photo(P_LINEN, 0.32, vec2(0.0), 0.7);
      alb *= s.rgb * (0.84 + 0.30 * vnoise(vec2(along * 3.0, q.y * 5.0)));
    } else if (uWorn) {
      // Uneven hand-spun threads, seen only from near by.
      vec2 t = vec2(along, q.y + (q.x + q.z) * 0.02);
      float px = length(dqx) + length(dqy), slub = vnoise(vec2(t.x * 60.0, t.y * 520.0)) + vnoise(vec2(t.x * 520.0, t.y * 60.0)) - 1.0;
      alb *= 1.0 + 0.13 * slub * smoothstep(0.0030, 0.0009, px);
    }
  } else if (vMat == M_SKIN) {
    rough = 0.50;
    alb *= 0.95 + 0.10 * vnoise(vec2(along, q.y) * 260.0);
  }
}

/** Ponds and rivers. Returns the water's normal; the reflection itself is added once the whole picture is known. */
vec3 water(vec3 view) {
  float depth = vColor.r;
  vec2 w = vPos.xz;
  vec2 g = vec2(sin(w.x * 2.6 + w.y * 1.3 + uTime * 1.1) + sin(w.y * 4.1 - uTime * 1.6),
                cos(w.y * 2.9 - w.x * 1.1 + uTime * 0.9) + sin(w.x * 3.7 + uTime * 1.3));
  // Long swell, and small cat's-paws that drift over it with the wind.
  vec2 p1 = w * 2.7 + vec2(uTime * 0.31, uTime * 0.17), p2 = w * 6.1 - vec2(uTime * 0.27, -uTime * 0.38);
  const vec2 e = vec2(0.12, 0.0);
  vec2 fine = vec2(vnoise(p1 + e) - vnoise(p1 - e), vnoise(p1 + e.yx) - vnoise(p1 - e.yx)) * 0.22 + vec2(vnoise(p2 + e) - vnoise(p2 - e), vnoise(p2 + e.yx) - vnoise(p2 - e.yx)) * 0.20;
  float dh = length(w - uHero.xz), ring = sin(dh * 9.0 - uTime * 7.0) * exp(-dh * 0.9) * step(uHero.y, vPos.y + 0.15);
  vec2 tilt = g * 0.012 + fine * (0.6 + 0.6 * vnoise(w * 0.22 + uTime * 0.05)) + ring * 0.30 + rainRings(w) * 0.32;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    vec2 d = w - r.xy;
    float l = length(d), front = l - r.z * 1.7;
    tilt += d / max(l, 0.05) * sin(front * 13.0) * smoothstep(0.5, 0.0, abs(front)) * r.w * exp(-r.z * 1.5);
  }
  // The bed, seen through the bent surface: silt and stones, paler threads of sunlight, then only depth.
  AX = vec3(1.0, 0.0, 0.0); AY = vec3(0.0, 0.0, 1.0);
  q.xz -= view.xz / max(view.y, 0.25) * depth * 0.7 + tilt * depth * 1.2;
  vec4 bed = spread(P_GRAVEL, 1.6, 0.0);
  float day = smoothstep(0.5, 1.2, max(uSunColor.r, uSunColor.g));
  vec2 drift = vec2(vnoise(w * 1.3 + uTime * 0.25), vnoise(w * 1.3 - uTime * 0.21 + 7.0));
  float threads = pow(1.0 - abs(vnoise(w * 2.2 + drift * 1.6) - 0.5) * 2.0, 9.0);
  float thick = depth / max(view.y, 0.3);
  vec3 through = exp(-thick * vec3(4.6, 2.7, 3.2));
  alb = vec3(0.21, 0.18, 0.12) * bed.rgb * (1.0 + 1.1 * threads * day) * through + vec3(0.016, 0.034, 0.030) * (1.0 - through);
  // A thin line of scum and foam where it laps at the bank.
  float lap = depth + sin(uTime * 0.6 + vnoise(w * 0.8) * 9.0) * 0.012;
  alb = mix(alb, vec3(0.30, 0.31, 0.29), 0.55 * smoothstep(0.045, 0.0, lap) * smoothstep(0.35, 0.65, vnoise(w * 5.0 + uTime * 0.05)));
  rough = 0.05;
  metal = 0.0;
  pool = 1.0;
  glow = vec3(0.0);
  return normalize(vec3(tilt.x, 1.0, tilt.y));
}
`;
