import { MAT } from './materials.js';
import { BEAMS } from './beams.js';
import { FAST_NOISE, HALO, HAZE, HEAD, MAX_LIGHTS, MAX_RIPPLES } from './shaders.js';
import { MIRROR, PLACE } from './finish.js';
import { SUNSHADE } from './scene.js';
import { SKYLIGHT } from './surfaces.js';

/**
 * Ponds and rivers, drawn over the finished land. The bed, the piles and the fish are really there, so the water only
 * has to bend them, dim them by how much of it lies in between, and lay the mirrored world on top.
 *
 * vColor: depth of the bed, and which way and how fast the water runs.
 */
export const WATER_FS = `${HEAD}
precision highp sampler2DArray;
in vec3 vPos, vLocal, vNormal, vTurn, vColor;
in vec2 vUv;
flat in ivec2 vKind;
uniform vec3 uCam, uHero, uMoonDir, uSunColor, uSky, uEarth;
uniform float uTime, uRain, uMist, uFlash, uView, uSnow, uGust;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
uniform vec3 uLightSlot[${MAX_LIGHTS}];
uniform sampler2D uLit;                   // the land without water, full size
out vec4 oColor;
${FAST_NOISE}
${BEAMS}
${SKYLIGHT}
${HAZE}
${HALO}
${SUNSHADE}
${PLACE}
${MIRROR}

/** Height of the small waves at a point. Several sizes, each sliding its own way, folded so crests are sharper than troughs. */
float waves(vec2 p, float t) {
  float h = 0.0;
  p += vec2(vnoise(p * 0.45 + t * 0.10), vnoise(p * 0.45 - t * 0.09 + 5.0)) * 0.9;
  h += (1.0 - abs(vnoise(p * 1.15 + vec2(t * 0.42, t * 0.15)) * 2.0 - 1.0)) * 0.50;
  h += (1.0 - abs(vnoise(p * 2.60 - vec2(t * 0.34, -t * 0.47) + 3.0) * 2.0 - 1.0)) * 0.26;
  h += vnoise(p * 6.1 + vec2(-t * 0.75, t * 0.6) + 11.0) * 0.17;
  h += vnoise(p * 13.7 + vec2(t * 1.1, t * 0.9) + 29.0) * 0.07;
  return h;
}
/** Rings that raindrops leave: slope of the water around each. */
vec2 rainRings(vec2 p) {
  vec2 sum = vec2(0.0);
  if (uRain <= 0.0) return sum;
  for (int l = 0; l < 3; l++) {
    p = p * 1.45 + 11.3;
    vec2 i = floor(p), f = fract(p) - 0.5;
    float t = fract(uTime * 1.15 + hash(i) * 7.0);
    vec2 d = f - (vec2(hash(i + 3.1), hash(i + 7.7)) - 0.5) * 0.5;
    float r = length(d), front = r - t * 0.44;
    sum += d / max(r, 0.01) * sin(front * 46.0) * smoothstep(0.09, 0.0, abs(front)) * (1.0 - t) * (1.0 - t);
  }
  return sum * uRain;
}
/** Bright net of light that waves focus on the bed. */
float caustics(vec2 p) {
  float a = 1.0;
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? 1.0 : 1.7, t = uTime * (i == 0 ? 0.33 : -0.41);
    vec2 w = p * s * 1.9 + vec2(vnoise(p * s * 1.6 + t), vnoise(p * s * 1.6 - t + 7.0)) * 1.5;
    a = min(a, abs(vnoise(w + t) - 0.5) * 2.0);
  }
  return pow(1.0 - a, 7.0);
}

void main() {
  // Drawn without a depth buffer of its own, so that the depth of the land can be read; hidden parts are dropped by hand.
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (gl_FragCoord.z > texelFetch(uDepth, px, 0).r) discard;
  vec2 size = vec2(textureSize(uDepth, 0)), p = vPos.xz, flow = vColor.gb;
  vec3 toCam = uCam - vPos;
  float reach = length(toCam), run = length(flow);
  vec3 view = toCam / reach;

  // The surface. Moving water carries its waves along: two copies take turns, so the pattern never stretches out of shape.
  float still = smoothstep(0.10, 0.55, vColor.r), rough_ = (0.22 + 0.34 * uGust) * mix(0.45, 1.0, still) + run * 0.55;
  const vec2 e = vec2(0.055, 0.0);
  float phase = fract(uTime * 0.21), k = abs(phase * 2.0 - 1.0);
  vec2 slope = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float w = i == 0 ? 1.0 - k : k, f = fract(phase + float(i) * 0.5);
    if (w < 0.02 || (run < 0.01 && i == 1)) continue;
    if (run < 0.01) w = 1.0;
    vec2 c = p - flow * f * 4.6 + float(i) * 13.7;
    float h = waves(c, uTime);
    slope += w * vec2(waves(c + e, uTime) - h, waves(c + e.yx, uTime) - h) / e.x;
  }
  // Calm lanes lie between the ruffled ones. Far off, waves smaller than a pixel only blur the mirror.
  float ruffled = 0.35 + 0.9 * vnoise(p * 0.16 + uTime * 0.03), distant = smoothstep(9.0, 55.0, reach);
  slope *= -0.105 * rough_ * ruffled * (1.0 - 0.72 * distant);
  float dh = length(p - uHero.xz), wade = step(uHero.y, vPos.y + 0.15);
  slope += (p - uHero.xz) / max(dh, 0.05) * sin(dh * 11.0 - uTime * 8.0) * exp(-dh * 1.0) * 0.22 * wade;
  slope += rainRings(p) * 0.20 * (1.0 - distant);
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    vec2 d = p - r.xy;
    float l = length(d), front = l - r.z * 1.7;
    slope += d / max(l, 0.05) * sin(front * 13.0) * smoothstep(0.5, 0.0, abs(front)) * r.w * exp(-r.z * 1.5) * 0.7;
  }
  vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
  float nv = max(dot(n, view), 0.02);

  // What lies below, seen through the bent surface. Something in front of the water must not smear into it.
  float here = metres(gl_FragCoord.z), straight = metres(texelFetch(uDepth, px, 0).r), below = straight - here;
  vec2 uv = gl_FragCoord.xy / size, bent = uv + vec2(dot(n, uCamRight), dot(n, uCamUp) - uCamUp.y) * min(below, 0.9) * 0.55 / max(here * uLens.y, 0.4);
  float there = metres(textureLod(uDepth, bent, 0.0).r);
  if (there < here + 0.01) { bent = uv; there = straight; }
  vec3 bed = min(textureLod(uLit, bent, 0.0).rgb, vec3(12.0));
  float path = max(there - here, 0.0) * reach / max(here, 0.1), deep = path * view.y;      // metres of water looked through, and depth of the bed

  float sun = moonShadow(vPos, vec3(0.0, 1.0, 0.0)), day = smoothstep(0.4, 1.2, max(uSunColor.r, uSunColor.g));
  vec3 sunlight = uSunColor * mix(1.0, 0.42, uRain) * (1.0 + uFlash * 4.0);
  if (uBeamCount > 0) sun = max(sun * sunGap(vPos).x, 0.0);
  bed *= 1.0 + caustics(p + slope * deep * 3.0) * 1.9 * sun * day * smoothstep(0.02, 0.25, deep) * exp(-deep * 1.6);
  // Red goes first, then blue: river water is green-brown, clear at the edge and dark in the middle.
  vec3 through = exp(-path * vec3(1.90, 1.12, 1.55));
  vec3 silt = vec3(0.040, 0.054, 0.036) * (uSky * 1.5 + sunlight * (0.10 + 0.30 * sun) * max(uMoonDir.y, 0.0));
  vec3 c = bed * through + silt * (1.0 - through);
  // Sun shining through a wave towards the eye lights up its crest.
  c += vec3(0.05, 0.12, 0.08) * sunlight * sun * pow(max(dot(-view, uMoonDir), 0.0), 3.0) * max(length(slope) * 3.0, 0.0) * still;

  // The mirror: little of it when looking down, nearly all when looking along.
  float fresnel = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  fresnel = mix(fresnel, 0.55 * fresnel + 0.06, distant * 0.6);
  vec3 dir = reflect(-view, normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.35)));
  dir.y = max(dir.y, 0.015);
  vec3 seen = trace(vPos - uCam, normalize(dir), here, 0.6 + 3.0 * distant, px);
  c = mix(c, seen, fresnel);

  // Glints: the sun breaks into sparks on the ripples, and lamps lay a trembling path towards the eye.
  float a = 0.0016 + 0.02 * distant + 0.006 * uRain;
  vec3 glint = vec3(0.0), air = vec3(0.0);
  vec3 half_ = normalize(uMoonDir + view);
  float nh = max(dot(n, half_), 0.0), d = nh * nh * (a - 1.0) + 1.0;
  glint += sunlight * sun * min(a / (d * d) * 0.32, 90.0) * step(0.0, uMoonDir.y);
  for (int i = 0; i < uLightCount; i++) {
    air += uLightCol[i] * uLightSlot[i].z * lampHalo(uLightPos[i].xyz - uCam, -view, reach);
    vec3 l = uLightPos[i].xyz - vPos;
    float dist = length(l), q = dist / uLightPos[i].w;
    if (q >= 1.0) continue;
    l /= dist;
    float fall = (1.0 - q * q); fall *= fall * 1.12 / (0.7 + dist * dist * 0.27);
    float wide = a + 0.014 / (dist + 0.6), m = max(dot(n, normalize(l + view)), 0.0), g = m * m * (wide - 1.0) + 1.0;
    glint += uLightCol[i] * fall * min(wide / (g * g) * 0.30, 40.0);
    c += silt * uLightCol[i] * fall * max(l.y, 0.0) * (1.0 - through) * 2.0;
  }
  c += glint * (0.02 + fresnel) * 2.2;

  // Foam: a thin broken line where water laps at a bank or a pile, and streaks where it runs fast.
  float lap = 0.035 + 0.030 * sin(uTime * 0.9 + vnoise(p * 1.1) * 9.0), lace = vnoise(p * 7.0 - flow * uTime * 1.2 + slope * 3.0) * 0.6 + vnoise(p * 17.0 - flow * uTime * 1.2) * 0.4;
  float foam = smoothstep(lap + 0.03, lap * 0.2, deep) * smoothstep(0.46, 0.70, lace) * (0.35 + 0.65 * still + run) + smoothstep(0.35, 0.9, run) * smoothstep(0.66, 0.80, lace) * 0.35 * still;
  c = mix(c, vec3(0.40, 0.41, 0.38) * (uSky * 1.2 + sunlight * (0.12 + 0.6 * sun) + glint * 0.02), clamp(foam, 0.0, 1.0) * 0.55);
  // The last centimetre of water is a film over wet ground, not an edge.
  c = mix(min(textureLod(uLit, uv, 0.0).rgb, vec3(12.0)) * 0.82, c, smoothstep(0.0, 0.035, below * view.y * reach / max(here, 0.1)));

  float far = length(p - uHero.xz), veil = 1.0 - exp(-pow(reach / mix(125.0, 46.0, clamp(uMist * 0.35 + uRain * 0.45, 0.0, 1.0)), 1.6));
  float bank = vnoise(p * 0.17 + vec2(uTime * 0.06, -uTime * 0.035)) * 0.65 + vnoise(p * 0.49 + uTime * 0.05) * 0.35;
  c = mix(c, uSky * 1.25, min(smoothstep(0.35, 0.75, bank) * uMist * smoothstep(1.0, 16.0, reach) * 0.26, 0.6));
  c = mix(c * mix(1.0, uBeamCount > 0 ? 1.0 : 0.25, smoothstep(9.0, 30.0, far)), mix(c, haze(-view), veil), uView);
  oColor = vec4(min(c + air * AIR, vec3(60.0)), 0.0);
}`;

/** Writes where the water is, for everything drawn after it and for the styles that pick glyphs by material. */
export const WATER_MARK_FS = `${HEAD}
layout(location=1) out vec4 oData;
void main() { oData = vec4(0.5, 1.0, 0.5, ${MAT.WATER}.0 / 255.0); }`;
