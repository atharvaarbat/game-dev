import { MAT } from '../engine/materials.js';
import { add, clamp, lerp, mul, noise2, normalize, rotX, rotY, rotZ, scale, smoothstep, sub, translation } from '../engine/math.js';
import { SAYA } from './moves.js';
import {
  BODY, band, blade, buildFace, buildLids, curve, face, fist, grip, guard, mix, openHand, sandalFoot, scalp, shade, sleeve, tube,
} from './figure.js';
import { skirt, strip } from './garments.js';
import { around, pleats, robe } from './wardrobe.js';

const PI = Math.PI;
// Metres. Feet at y = 0, facing +z, right hand at -x.
// Torso and head are modelled in standing position; limbs hang from their joint along -Y.

const C = {
  robe: [0.66, 0.65, 0.68], lining: [0.20, 0.17, 0.22], trim: [0.13, 0.14, 0.21], under: [0.92, 0.88, 0.80],
  hakama: [0.17, 0.20, 0.38], sash: [0.58, 0.12, 0.09], scarf: [0.80, 0.19, 0.10], skin: [0.86, 0.57, 0.40], hair: [0.052, 0.043, 0.046],
  straw: [0.74, 0.56, 0.31], plate: [0.30, 0.075, 0.07], gold: [0.95, 0.68, 0.28], iron: [0.24, 0.24, 0.27], steel: [1.5, 1.45, 1.5],
  saya: [0.12, 0.055, 0.07], cord: [0.72, 0.17, 0.10], tabi: [0.70, 0.67, 0.63], wraps: [0.36, 0.34, 0.40], tag: [0.72, 0.50, 0.28], ink: [0.05, 0.035, 0.03],
};

const FACE = face({ skin: C.skin, hair: C.hair, scar: true, stubble: 0.45, tired: 0.6, browTilt: 0.0045, eyeOpen: 0.92, jaw: 1.04 });

const { chest: CHEST, folds, on: onRobe, collar } = robe();

/** One wooden name tag, hanging from its hole. `i` picks the name burned into it. */
export function nameTag(mb, i) {
  const long = 0.058, wood = shade(C.tag, 0.80 + ((i * 5) % 7) * 0.055);
  mb.paint(MAT.WOOD, wood).box(0, 0, 0, 0.0225, long, 0.0060);
  // Clipped top corners, a hole, and the name burned in: a few strokes, different on each.
  mb.beam([-0.0075, long / 2, 0], [0.0075, long / 2, 0], 0.0040, 0.0040, 6);
  mb.paint(MAT.WOOD, C.ink).blob([0, long / 2 - 0.007, 0.0028], 0.0025, 0.0025, 0.0012, 0, 0, 7);
  for (let k = 0; k < 6; k++) {
    const y = 0.013 - k * 0.0068, w = 0.0048 + ((i * 3 + k * 5) % 4) * 0.0017;
    if ((i + k) % 3) mb.box(((i + k) % 2) * 0.0015, y, 0.0032, w * 1.6, 0.0016, 0.0008); else mb.box(0, y, 0.0032, 0.0017, 0.0085, 0.0008);
  }
  if (i === 6) mb.paint(MAT.WOOD, [0.07, 0.05, 0.04]).box(0.004, -long / 2 + 0.006, 0.0004, 0.015, 0.013, 0.0064);      // scorched corner
}

/** Seven wooden name tags on a cord. He has carried them for ten years. */
function nameTags(mb, lifted) {
  for (let i = 0; i < 7; i++) {
    if (i === lifted) continue;
    const a = -0.38 - i * 0.125, long = 0.058, drop = 0.900 + (i % 2) * 0.008, R = 0.292 + (i % 2) * 0.008;
    const top = [Math.sin(a) * 0.196, 0.985, Math.cos(a) * 0.166];
    mb.at(mul(translation(Math.sin(a) * R, drop, Math.cos(a) * R * 0.87), rotY(a), rotX(-0.20), rotZ(Math.sin(i * 2.4) * 0.13)), () => nameTag(mb, i));
    tube(mb.paint(MAT.CLOTH, C.cord), [top, [Math.sin(a) * (R - 0.030), 0.962, Math.cos(a) * (R - 0.030) * 0.87], [Math.sin(a) * (R + 0.002), drop + long / 2 - 0.004, Math.cos(a) * (R + 0.004) * 0.87]], [0.0019, 0.0019], { sides: 5 });
  }
}

/** Where the gourd hangs, on his right hip. Its own space has the neck at y 0.04. */
export const GOURD = mul(translation(-0.212, 0.905, -0.165), rotZ(-0.10), rotX(0.10));
function gourd(mb) {
    const skin = [0.62, 0.34, 0.13];
    mb.paint(MAT.LACQUER, skin).surface(24, 26, (u, v) => {
      const y = lerp(-0.056, 0.094, v), low = Math.sqrt(Math.max(0, 1 - ((y + 0.006) / 0.050) ** 2)) * 0.049, high = Math.sqrt(Math.max(0, 1 - ((y - 0.058) / 0.030) ** 2)) * 0.030;
      const neck = y > 0.078 ? 0.0095 : y > 0.02 && y < 0.06 ? 0.017 : 0.002, r = Math.max(low, high, neck), a = u * PI * 2;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    }, false, (u, v) => shade(skin, 0.75 + 0.5 * noise2(u * 9, v * 6)));
    mb.paint(MAT.WOOD, [0.30, 0.17, 0.09]).cylinder(0.0085, 0.011, 0.092, 0.112, 10);
    mb.paint(MAT.CLOTH, C.cord);
    for (const y of [0.031, 0.037, 0.043]) mb.at(translation(0, y, 0), () => mb.lathe([[0.017, -0.004], [0.0215, 0], [0.017, 0.004]], 16));
    tube(mb, [[0.018, 0.038, 0], [0.034, 0.066, 0.008], [0.046, 0.100, 0.016]], [0.003, 0.003], { sides: 6 });
    tube(mb, [[0.0, 0.034, 0.021], [0.004, 0.006, 0.052], [0.002, -0.034, 0.052]], [0.003, 0.0045], { sides: 6 });
    tube(mb, [[0.0, 0.034, 0.021], [-0.010, 0.010, 0.051], [-0.013, -0.022, 0.053]], [0.003, 0.0045], { sides: 6 });
}

/** Scabbard from its mouth to its tip, with a slight curve. */
function scabbard(mb, mouth, end, r, sag) {
  const mid = mix(mouth, end, 0.5), pts = [mouth, [mid[0], mid[1] + sag, mid[2]], end], at = curve(pts), piece = (a, b, k) => tube(mb, [at(a), at((a + b) / 2), at(b)], [r * k, r * k], { sides: 14, segs: 4, flat: 1.35 });
  tube(mb.paint(MAT.LACQUER, C.saya), pts, (t) => r * lerp(1, 0.84, t), { sides: 14, segs: 22, flat: 1.35 });
  mb.paint(MAT.METAL, C.gold);
  piece(0, 0.030, 1.18); piece(0.955, 1, 1.0);
  mb.blob(end, r * 0.95, r * 1.25, r * 0.8, 0, 0, 10);
  mb.paint(MAT.LACQUER, [0.02, 0.02, 0.02]).blob(at(0.004), r * 0.86, r * 1.14, r * 0.22, 0, 0, 12);
  // Hanging cord, wound round near the mouth and tied off.
  mb.paint(MAT.CLOTH, C.trim);
  for (let i = 0; i < 6; i++) piece(0.150 + i * 0.0135, 0.161 + i * 0.0135, 1.20);
  const k = at(0.17);
  tube(mb, [add(k, [r, 0, 0]), add(k, [r * 1.9, -0.045, 0.01]), add(k, [r * 1.6, -0.095, -0.004])], [0.0045, 0.0055], { sides: 6 });
  tube(mb, [add(k, [r, 0, -0.012]), add(k, [r * 2.0, -0.035, -0.025]), add(k, [r * 1.8, -0.070, -0.03])], [0.0045, 0.0055], { sides: 6 });
}

const parts = {
  torso(mb) {
    mb.paint(MAT.CLOTH, C.robe).surface(120, 48, (u, v) => {
      const a = u * PI * 2, y = lerp(1.0, 1.476, v), { p, n } = onRobe(a, y);
      return add(p, scale(n, folds(a, y)));
    }, false, (u, v) => {
      const a = u * PI * 2, y = lerp(1.0, 1.476, v), wear = noise2(Math.sin(a) * 4 + 9, Math.cos(a) * 4 + y * 9);
      return mix(shade(C.robe, 1 + folds(a, y) * 14), [0.44, 0.37, 0.30], smoothstep(0.55, 0.95, wear) * 0.35 * smoothstep(1.40, 1.05, y));
    });
    // Bare chest in the opening, white under-robe, then the dark collar.
    mb.paint(MAT.SKIN, shade(C.skin, 0.93)).surface(16, 12, (u, v) => {
      const x = lerp(-0.078, 0.078, u), y = lerp(1.205 + Math.abs(x) * 1.45, 1.458, v);
      return [x, y, CHEST.front(x, y) + 0.004 + 0.003 * Math.exp(-(((Math.abs(x) - 0.030) / 0.026) ** 2)) * smoothstep(1.40, 1.30, y)];
    });
    for (const s of [-1, 1]) tube(mb.paint(MAT.SKIN, C.skin), [[s * 0.010, 1.408, CHEST.front(0.010, 1.408) - 0.003], [s * 0.040, 1.420, CHEST.front(0.04, 1.42) - 0.004], [s * 0.085, 1.440, CHEST.front(0.085, 1.44) - 0.006]], [0.0085, 0.007], { sides: 6 });
    collar(mb, around([[-0.16, 1.160], [0.10, 1.262], [0.40, 1.348], [0.86, 1.428], [1.50, 1.468]]), 0.030, C.under, 0.006, 0.011);
    collar(mb, around([[-0.40, 1.075], [-0.14, 1.180], [0.24, 1.292], [0.72, 1.394], [1.45, 1.452]]), 0.046, C.trim, 0.013, 0.020);
    // Seam down the back, and a mended tear low on the right side.
    tube(mb.paint(MAT.CLOTH, shade(C.robe, 0.55)), Array.from({ length: 9 }, (_, i) => onRobe(PI, 1.10 + i * 0.043, folds(PI, 1.10 + i * 0.043) + 0.0006).p), [0.0016, 0.0016], { sides: 4 });
    mb.paint(MAT.CLOTH, [0.42, 0.40, 0.50]).surface(8, 8, (u, v) => { const a = lerp(-1.18, -0.86, u), y = lerp(1.145, 1.205, v) + u * 0.008; return onRobe(a, y, folds(a, y) + 0.0022).p; });
    for (let i = 0; i < 14; i++) {
      const k = (i % 7) / 6, top = i < 7, a = lerp(-1.18, -0.86, k), y = (top ? 1.205 : 1.145) + k * 0.008, q = (d) => onRobe(a + 0.008, y + d, folds(a, y) + 0.0035).p;
      mb.paint(MAT.CLOTH, C.under).beam(q(-0.006), q(0.006), 0.0011, 0.0011, 4);
    }
    // Family crest on the back: a mountain under the moon, in a ring.
    const spot = (x, y, lift) => { const a = PI - x / 0.175; return onRobe(a, y, folds(a, y) * 0.4 + lift).p; };
    const disc = (cx, cy, r0, r1, lift, color) => mb.paint(MAT.CLOTH, color).surface(36, 3, (u, v) => { const r = lerp(r0, r1, v), a = u * PI * 2; return spot(cx + Math.cos(a) * r, cy + Math.sin(a) * r, lift); });
    disc(0, 1.300, 0, 0.066, 0.0062, C.cord);
    disc(0, 1.300, 0.053, 0.058, 0.0074, C.under);
    disc(0.010, 1.318, 0, 0.0125, 0.0074, C.under);
    for (const [x, h, w] of [[-0.013, 0.036, 0.030], [0.019, 0.025, 0.024]]) mb.paint(MAT.CLOTH, C.under).surface(12, 4, (u, v) => {
      const d = lerp(-w, w, u) * (1 - v * 0.92);
      return spot(clamp(x + d, -0.046, 0.046), 1.272 + v * h, 0.0076);
    });

    // Scarf wound twice round the neck. The loose end is cloth that moves, see garments.js.
    for (const [r, k, y, dip, seed] of [[0.021, 1.00, 1.452, 0.020, 1], [0.019, 0.90, 1.474, 0.012, 4]]) {
      const ring = (a) => { const s = Math.sin(a), c = Math.cos(a); return [s * 0.104 * k, y - c * dip + 0.004 * Math.sin(a * 3 + seed), c * 0.092 * k - 0.010]; };
      mb.paint(MAT.CLOTH, C.scarf).surface(72, 14, (u, v) => {
        const a = u * PI * 2, b = v * PI * 2, p = ring(a), out = normalize([p[0], 0, p[2] + 0.01]);
        const w = r * (1 + 0.16 * Math.sin(b * 5 + a * 2 + seed) + 0.25 * (noise2(Math.sin(a) * 4 + seed, Math.cos(a) * 4 + v * 3) - 0.5));
        return add(add(p, scale(out, Math.cos(b) * w * 0.85)), [0, Math.sin(b) * w * 1.15, 0]);
      }, false, (u, v) => shade(C.scarf, 0.82 + 0.26 * Math.sin(v * PI * 10 + u * PI * 4 + seed)));
    }
    mb.paint(MAT.CLOTH, shade(C.scarf, 0.9)).blob([-0.070, 1.452, -0.098], 0.036, 0.028, 0.026, 0.35, 3, 14);

    // Sash: three turns of cloth, a cord over them, and a bow at the back.
    for (let k = 0; k < 3; k++) {
      const y = 1.082 - k * 0.036, wave = (a) => 0.0045 * Math.sin(a * 2 + k * 2.1);
      mb.paint(MAT.CLOTH, C.sash).surface(72, 8, (u, v) => {
        const a = u * PI * 2, t = v * 2 - 1, r = 0.191 + 0.005 * Math.sqrt(1 - t * t) + 0.0016 * Math.sin(v * 16 + k + Math.sin(a * 3) * 2) + (k === 1 ? 0.002 : 0);
        return [Math.sin(a) * r, y + t * 0.0205 + wave(a), Math.cos(a) * r * 0.855];
      }, false, (u, v) => shade(C.sash, 0.72 + 0.5 * Math.sin(v * PI) ** 0.5 + 0.10 * Math.sin(v * 16 + k + Math.sin(u * PI * 6) * 2)));
    }
    for (const dy of [-0.0045, 0.0045]) tube(mb.paint(MAT.CLOTH, C.under), Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * PI * 2; return [Math.sin(a) * 0.202, 1.046 + dy, Math.cos(a) * 0.1725]; }), [0.0048, 0.0048], { sides: 6, segs: 64 });
    mb.blob([0.022, 1.046, 0.168], 0.013, 0.012, 0.010, 0.2, 2, 9);
    tube(mb, [[0.022, 1.042, 0.172], [0.030, 1.010, 0.182], [0.027, 0.972, 0.196]], [0.0042, 0.005], { sides: 6 });
    tube(mb, [[0.020, 1.042, 0.172], [0.013, 1.016, 0.182], [0.012, 0.988, 0.190]], [0.0042, 0.005], { sides: 6 });
    mb.paint(MAT.CLOTH, C.sash).blob([0, 1.046, -0.186], 0.032, 0.034, 0.026, 0.15, 5, 12);
    for (const s of [-1, 1]) {
      const loop = curve([[s * 0.012, 1.050, -0.196], [s * 0.060, 1.094, -0.214], [s * 0.112, 1.086, -0.196], [s * 0.106, 1.038, -0.200], [s * 0.050, 1.032, -0.212], [s * 0.012, 1.042, -0.200]]);
      band(mb.paint(MAT.CLOTH, shade(C.sash, 1.12)), (t) => ({ p: loop(t), n: normalize([s * Math.cos(t * PI) * 0.2, Math.sin(t * PI * 2 + 1.4), 0.05]) }), 0.046, 0.004, 24);
      const tail = curve([[s * 0.010, 1.030, -0.205], [s * 0.030, 0.965, -0.232], [s * 0.044, 0.890, -0.262], [s * 0.050, 0.835 + s * 0.02, -0.282]]);
      band(mb.paint(MAT.CLOTH, C.sash), (t) => ({ p: tail(t), n: normalize([s * 0.2 * Math.sin(t * 5), 0.3, -1]) }), (t) => lerp(0.030, 0.048, t), 0.004, 18, (t) => (t > 0.88 ? C.under : shade(C.sash, 0.95 + 0.15 * Math.sin(t * 14))));
    }

    // His own tag, the eighth, on a cord round his neck.
    const hang = [0.004, 1.318, CHEST.front(0, 1.318) + 0.012];
    for (const s of [-1, 1]) tube(mb.paint(MAT.CLOTH, C.ink), [[s * 0.052, 1.436, 0.082], [s * 0.026, 1.380, 0.120], add(hang, [0, 0.018, 0])], [0.0017, 0.0017], { sides: 5 });
    mb.at(mul(translation(...hang), rotX(-0.16), rotZ(0.10)), () => {
      mb.paint(MAT.WOOD, shade(C.tag, 0.9)).box(0, -0.008, 0, 0.0195, 0.046, 0.0055);
      mb.paint(MAT.WOOD, C.ink).box(0, 0.004, 0.0030, 0.0110, 0.0015, 0.0007).box(0, -0.003, 0.0030, 0.0070, 0.0015, 0.0007).box(0, -0.012, 0.0030, 0.0016, 0.0130, 0.0007).box(0.001, -0.021, 0.0030, 0.0120, 0.0015, 0.0007);
    });
  },

  sayas(mb) {
    // Two scabbards on the left hip. The long one is empty while he holds the sword.
    scabbard(mb, SAYA.mouth, SAYA.end, 0.0185, 0.020);
    parts.shortSaya(mb);
  },
  /** The long scabbard still on the blade, for a man who will not draw. Laid along the sword. */
  cover(mb) { scabbard(mb, [0, -0.074, 0], [0, -1.045, 0.075], 0.0185, 0); },
  shortSaya(mb) {
    const short = [0.138, 1.078, 0.176], tip = [0.232, 0.960, -0.330], dir = normalize(sub(short, tip));
    scabbard(mb, short, tip, 0.0160, 0.008);
    const x = normalize([dir[2], 0, -dir[0]]), z = [x[1] * dir[2] - x[2] * dir[1], x[2] * dir[0] - x[0] * dir[2], x[0] * dir[1] - x[1] * dir[0]];
    mb.at([...x, 0, ...dir, 0, ...z, 0, ...short, 1], () => { guard(mb, 0.008, { iron: C.iron, gold: C.gold, r: 0.028 }); grip(mb, 0.018, 0.150, { cord: C.cord, gold: C.gold, r: 0.0120 }); });
  },
  tags(mb) { nameTags(mb); },
  tagsLeft(mb) { nameTags(mb, 3); },
  tag(mb) { nameTag(mb, 3); },
  gourd(mb) { gourd(mb); },

  head(mb) {
    buildFace(mb, FACE);
    const f = FACE, edge = curve([[1.671], [1.673], [1.662], [1.640], [1.588], [1.606], [1.560], [1.522], [1.512], [1.510]]), line = (a) => edge(Math.abs(a) / PI)[0];
    const knot = [0, 1.668, -0.122];
    scalp(mb, f, line, { gather: knot });
    // Tied high at the back, falling between the shoulders.
    mb.paint(MAT.CLOTH, C.cord);
    for (const k of [0, 1, 2]) mb.at(mul(translation(0, 1.669 - k * 0.003, -0.124 - k * 0.007), rotX(-1.15)), () => mb.lathe([[0.017, -0.004], [0.0225, 0], [0.017, 0.004]], 14));
    for (let i = 0; i < 20; i++) {
      const a = i * 2.4, r = 0.013 * Math.sqrt((i + 0.5) / 20), dx = Math.cos(a) * r, dz = Math.sin(a) * r, len = 0.92 + 0.16 * Math.sin(i * 5.3), k = 1.6 + (i % 4) * 0.35;
      tube(mb.paint(MAT.CLOTH, shade(C.hair, 0.8 + (i % 3) * 0.3)), [add(knot, [dx, dz * 0.5, -0.004]), [dx * 1.2, 1.672 + dz, -0.162], [dx * k, 1.622, -0.190 + dz], [dx * k * 1.1 + 0.004, 1.622 - 0.110 * len, -0.186 + dz], [dx * k * 0.8 + 0.010, 1.622 - 0.215 * len, -0.172 + dz * 0.6]],
        (t) => 0.0078 * (t < 0.7 ? 1 : 1 - ((t - 0.7) / 0.3) ** 1.6 * 0.96), { sides: 5, segs: 14 });
    }
    // Loose locks at the temples and over the brow.
    const lock = (points, r, tone = 1) => tube(mb.paint(MAT.CLOTH, shade(C.hair, tone)), points, (t) => r * Math.sin(PI * clamp(0.18 + t * 0.80, 0, 1)) ** 0.8, { sides: 5, segs: 14, flat: 0.55 });
    for (const s of [-1, 1]) for (let i = 0; i < (s > 0 ? 4 : 5); i++) {
      const k = i / 4, x = 0.050 + k * 0.022, z = 0.066 - k * 0.040, end = [1.590, 1.556, 1.574, 1.530, 1.548][i];
      lock([[s * (x - 0.014), 1.678, z - 0.002], [s * (x + 0.007), 1.664, z + 0.013], [s * (x + 0.013), 1.625, z + 0.010], [s * (x + 0.010), (end + 1.625) / 2, z + 0.012], [s * (x + 0.003 + (i % 3) * 0.004), end, z + 0.007 + (i % 2) * 0.007]], 0.0046, 0.8 + (i % 3) * 0.3);
    }
    for (const [x0, x1, y1, r] of [[-0.012, -0.030, 1.628, 0.0038], [-0.006, -0.014, 1.618, 0.0034], [0.010, 0.026, 1.626, 0.0038], [0.018, 0.040, 1.632, 0.0040], [0.004, 0.012, 1.634, 0.0028]])
      lock([[x0 * 0.7, 1.690, 0.060], [x0, 1.676, 0.084], [lerp(x0, x1, 0.6), 1.655, 0.098], [x1, y1, f.z(x1, y1) + 0.006]], r, 0.9);
  },
  lids(mb) { buildLids(mb, FACE); },

  /** Woven travelling hat, with its ribs, head pad and chin cord. */
  hat(mb) {
    const rim = 0.345, dome = curve([[rim, 0], [0.262, 0.050], [0.170, 0.106], [0.085, 0.168], [0.030, 0.206], [0.001, 0.214]]);
    const warp = (a) => 0.0035 * Math.sin(a * 3 + 1) + 0.0025 * Math.sin(a * 7);
    mb.at(mul(translation(0, 1.652, 0.004), rotX(-0.02), rotZ(0.02)), () => {
      const shell = (drop, color, tint) => mb.paint(MAT.STRAW, color).surface(84, 26, (u, v) => {
        const a = u * PI * 2, [r, y] = dome(v), k = (r / rim) ** 2;
        return [Math.cos(a) * r, y - drop + warp(a) * k + 0.0016 * Math.sin(a * 42) * k, Math.sin(a) * r];
      }, false, tint);
      shell(0, C.straw, (u, v) => mix(shade(C.straw, 0.84 + 0.34 * noise2(Math.cos(u * PI * 2) * 5, Math.sin(u * PI * 2) * 5 + v * 4)), [0.33, 0.22, 0.12], 0.45 * smoothstep(0.62, 0.9, noise2(Math.cos(u * PI * 2) * 2 + 7, Math.sin(u * PI * 2) * 2 + v * 2))));
      shell(0.006, shade(C.straw, 0.42));
      // Rim: a cane bound on with cord. A few straws have worked loose.
      const round = (r, y, thick, color, n = 84) => mb.paint(MAT.CLOTH, color).surface(n, 8, (u, v) => { const a = u * PI * 2, b = v * PI * 2, q = r + Math.cos(b) * thick; return [Math.cos(a) * q, y + warp(a) * (r / rim) ** 2 + Math.sin(b) * thick, Math.sin(a) * q]; });
      round(rim, -0.002, 0.0062, shade(C.straw, 0.62));
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * PI * 2, c = Math.cos(a), s = Math.sin(a), y = warp(a);
        tube(mb.paint(MAT.CLOTH, shade(C.cord, 0.62)), [[c * (rim - 0.014), y + 0.010, s * (rim - 0.014)], [c * (rim + 0.005), y + 0.005, s * (rim + 0.005)], [c * (rim + 0.005), y - 0.008, s * (rim + 0.005)], [c * (rim - 0.012), y - 0.003, s * (rim - 0.012)]], [0.0022, 0.0022], { sides: 4, segs: 5 });
      }
      for (const [r, y] of [[0.215, 0.080], [0.120, 0.142]]) round(r, y, 0.0036, shade(C.straw, 0.50));
      for (let i = 0; i < 26; i++) {
        const a = i * 2.17 + Math.sin(i * 7) * 0.3, r = rim - 0.004, q = a + Math.sin(i * 3.7) * 0.10, l = 0.014 + (i % 5) * 0.006;
        mb.paint(MAT.CLOTH, shade(C.straw, 0.8 + (i % 3) * 0.15)).beam([Math.cos(a) * r, warp(a) + 0.003, Math.sin(a) * r], [Math.cos(q) * (r + l), warp(a) - 0.002 - (i % 4) * 0.004, Math.sin(q) * (r + l)], 0.0014, 0.0005, 4);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * PI * 2;
        tube(mb.paint(MAT.WOOD, shade(C.straw, 0.55)), [0, 0.33, 0.66, 0.96].map((t) => { const [r, y] = dome(t); return [Math.cos(a) * r, y - 0.010, Math.sin(a) * r]; }), [0.0036, 0.0028], { sides: 5 });
      }
      round(0.092, 0.040, 0.011, C.lining, 40);
      mb.paint(MAT.CLOTH, C.cord).lathe([[0.040, 0.196], [0.036, 0.208], [0.018, 0.221], [0.0, 0.226]], 16);
      mb.blob([0, 0.228, 0], 0.010, 0.008, 0.010, 0.1, 0, 8);
    });
  },
  /** Chin cord. Stays behind when the hat comes off. */
  cords(mb) {
    mb.paint(MAT.CLOTH, C.cord);
    for (const s of [-1, 1]) tube(mb, [[s * 0.098, 1.684, 0.012], [s * 0.090, 1.630, 0.020], [s * 0.081, 1.560, 0.024], [s * 0.063, 1.500, 0.040], [s * 0.024, 1.470, 0.066], [0, 1.4655, 0.070]], [0.0040, 0.0040], { sides: 6, segs: 22 });
    mb.blob([0, 1.463, 0.074], 0.0095, 0.0085, 0.0080, 0.15, 1, 8);
    for (const s of [-1, 1]) tube(mb, [[0, 1.463, 0.078], [s * 0.010, 1.446, 0.090], [s * 0.012, 1.420 + s * 0.006, 0.104]], [0.0036, 0.0046], { sides: 6 });
  },

  /** Upper sleeve. The left one carries the last piece of his old armour. */
  upperArm(mb, s) {
    const dye = (u, v) => shade(C.robe, 0.92 + 0.16 * noise2(u * 6 + s, v * 5));
    sleeve(mb.paint(MAT.CLOTH, C.robe), [[-0.300, 0.093], [-0.20, 0.086], [-0.08, 0.084], [-0.01, 0.081], [0.025, 0.066], [0.048, 0.034], [0.056, 0.003]], { segs: 36, folds: 5, depth: 0.04, crease: 0.10, seed: s + 2, tint: dye });
  },
  /** The last piece of his old armour, hanging from the left shoulder. */
  sode(mb, s) {
    if (s < 0) return;                             // he lost the other one
    // Six rows of small lacquered plates, laced with red cord, hanging from a gilded crown plate.
    const plates = 7, rows = 6;
    mb.at(mul(translation(s * 0.012, 0.044, 0), rotZ(s * 0.10)), () => {
      const spot = (a, y, r) => [s * (Math.cos(a) * r - 0.012), y, Math.sin(a) * r * 1.12];
      for (let j = 0; j < rows; j++) {
        const y = 0.014 - j * 0.0385, r = 0.106 + j * 0.0050, span = 1.02 - j * 0.012;
        for (let i = 0; i < plates; i++) {
          const a0 = lerp(-span, span, i / plates), a1 = lerp(-span, span, (i + 1) / plates) - 0.012, am = (a0 + a1) / 2;
          const color = shade(C.plate, 0.62 + ((i * 7 + j * 5) % 5) * 0.09);
          mb.paint(MAT.LACQUER, color).surface(4, 6, (u, v) => {
            const e = Math.sin(PI * u) ** 0.4 * 0.0035, h = lerp(0.020, -0.026, v), round = v > 0.9 || v < 0.05 ? -0.002 : 0;
            return spot(lerp(a0, a1, u), y + h, r + e + round + (v - 0.5) * 0.007);
          });
          mb.surface(4, 1, (u, v) => spot(lerp(a0, a1, u), y - 0.026, r + 0.003 - v * 0.007));
          for (const [a, w] of [[lerp(a0, a1, 0.40), 0.0017], [lerp(a0, a1, 0.60), 0.0017]]) tube(mb.paint(MAT.CLOTH, C.cord), [spot(a, y + 0.021, r + 0.0062), spot(a, y + 0.002, r + 0.0060), spot(a, y - 0.022, r + 0.0086)], [w, w], { sides: 5, segs: 4 });
          if (j === rows - 1) mb.paint(MAT.METAL, C.gold).blob(spot(am, y - 0.017, r + 0.0065), 0.0032, 0.0032, 0.0032, 0, 0, 6);
        }
      }
      const crown = Array.from({ length: 13 }, (_, i) => spot(lerp(-1.06, 1.06, i / 12), 0.040, 0.104));
      tube(mb.paint(MAT.METAL, C.gold), crown, [0.0058, 0.0058], { sides: 7, segs: 24 });
      mb.paint(MAT.LACQUER, C.plate).surface(16, 3, (u, v) => spot(lerp(-1.03, 1.03, u), lerp(0.036, 0.016, v), 0.104 + v * 0.002));
      for (const a of [-0.55, 0.55]) tube(mb.paint(MAT.CLOTH, C.cord), [spot(a, 0.040, 0.108), [s * 0.030, 0.062, Math.sin(a) * 0.075], [-s * 0.050, 0.060, Math.sin(a) * 0.050]], [0.0052, 0.0052], { sides: 6 });
    });
  },

  /** Wide sleeve, armoured bracer inside it. */
  foreArm(mb, s) {
    const rows = [[-0.150, 0.118], [-0.09, 0.106], [-0.02, 0.092], [0.02, 0.084], [0.055, 0.050], [0.075, 0.004]];
    sleeve(mb.paint(MAT.CLOTH, C.robe), rows, { segs: 44, folds: 6, depth: 0.075, crease: 0.08, seed: s * 3 + 5, squash: 1.18, tint: (u, v) => shade(C.robe, 0.84 + 0.18 * v + 0.10 * Math.cos(u * PI * 12) + 0.10 * noise2(u * 7, v * 4)) });
    sleeve(mb.paint(MAT.CLOTH, C.lining), [[-0.149, 0.113], [-0.06, 0.092], [0.02, 0.070]], { segs: 44, folds: 6, depth: 0.075, crease: 0.08, seed: s * 3 + 5, squash: 1.18 });
    sleeve(mb.paint(MAT.CLOTH, C.trim), [[-0.166, 0.1225], [-0.143, 0.1205]], { segs: 44, folds: 6, depth: 0.075, crease: 0.08, seed: s * 3 + 5, squash: 1.18 });
    mb.paint(MAT.CLOTH, C.wraps).surface(20, 26, (u, v) => { const a = u * PI * 2, y = lerp(-0.212, -0.04, v), r = lerp(0.0295, 0.041, v) + 0.0014 * Math.sin(v * 60 + a); return [Math.cos(a) * r, y, Math.sin(a) * r * 1.08]; }, false, (u, v) => shade(C.wraps, 0.85 + 0.25 * Math.sin(v * 60 + u * PI * 2)));
    for (let i = 0; i < 5; i++) {
      const a = (s > 0 ? 0 : PI) + (i - 2) * 0.50, at = (y, k) => { const r = lerp(0.0295, 0.041, (y + 0.212) / 0.172) + k; return [Math.cos(a) * r, y, Math.sin(a) * r * 1.08]; };
      tube(mb.paint(MAT.LACQUER, C.plate), [at(-0.196, 0.003), at(-0.14, 0.005), at(-0.075, 0.004)], (t) => 0.0068 * Math.sin(PI * clamp(t, 0.06, 0.94)) ** 0.3, { sides: 8, segs: 10 });
    }
    mb.paint(MAT.CLOTH, C.cord);
    for (const y of [-0.186, -0.150, -0.110]) mb.at(translation(0, y, 0), () => { const r = lerp(0.0295, 0.041, (y + 0.212) / 0.172) + 0.009; mb.lathe([[r - 0.004, -0.0035], [r + 0.0015, 0], [r - 0.004, 0.0035]], 20, 1.05); });
  },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) { openHand(mb, C.skin, s, 1.3); },

  thigh(mb) {
    pleats(mb, C.hakama, [[-0.505, 0.122], [-0.470, 0.149], [-0.25, 0.146], [0, 0.120], [0.05, 0.095]]);
  },
  shin(mb) {
    pleats(mb, C.hakama, [[-0.295, 0.176], [-0.20, 0.170], [-0.08, 0.160], [0.0, 0.156], [0.05, 0.146], [0.10, 0.108], [0.128, 0.060], [0.140, 0.004]], true);
    // Cloth leg wraps, wound upwards and tied under the knee.
    mb.paint(MAT.CLOTH, C.wraps).surface(24, 40, (u, v) => {
      const a = u * PI * 2, turn = (v * 7 + u) % 1, y = lerp(-BODY.shin - 0.005, -0.17, v), r = lerp(0.041, 0.058, v) + 0.0034 * turn;
      return [Math.cos(a) * r, y, Math.sin(a) * r * 1.08 - 0.004 * Math.sin(v * PI)];
    }, false, (u, v) => { const turn = (v * 7 + u) % 1; return mix(shade(C.wraps, 0.62 + 0.5 * turn), [0.24, 0.18, 0.13], 0.55 * smoothstep(0.35, 0, v)); });
    mb.paint(MAT.CLOTH, C.cord);
    for (const y of [-0.322, -0.350]) mb.at(translation(0, y, 0), () => mb.lathe([[0.049, -0.004], [0.0565, 0], [0.049, 0.004]], 20));
    mb.blob([0.010, -0.336, 0.058], 0.009, 0.009, 0.007, 0.1, 1, 7);
  },
  foot(mb, s) { sandalFoot(mb, { sock: C.tabi, straw: C.straw, cord: C.cord }, s); },

  /** Straw rain cape over the shoulders. It hides the crest, which is why he wears it. */
  cape(mb) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 46; i++) {
      const a = lerp(1.02, PI * 2 - 1.02, (i + (j % 2) * 0.5) / 46), y = 1.470 - j * 0.105, q = 0.150 + j * 0.052, len = 0.20 + 0.05 * noise2(i * 1.7, j * 3), out = 0.055 + 0.03 * noise2(i, j + 5);
      const at = (r, dy) => [Math.sin(a) * r * 1.22, y + dy, Math.cos(a) * r - 0.020];
      tube(mb.paint(MAT.STRAW, shade(C.straw, 0.55 + 0.5 * noise2(i * 2.3, j * 7))), [at(q, 0.02), at(q + out * 0.7, -len * 0.5), at(q + out, -len)], (t) => 0.017 * (1 - t * 0.55), { sides: 5, segs: 5, flat: 0.55 });
    }
    tube(mb.paint(MAT.CLOTH, C.cord), Array.from({ length: 21 }, (_, i) => { const a = lerp(0.55, PI * 2 - 0.55, i / 20); return [Math.sin(a) * 0.180, 1.478, Math.cos(a) * 0.150 - 0.015]; }), [0.013, 0.013], { sides: 7 });
  },
  /** Gravedigger's spade, held near the top of its shaft. */
  spade(mb) {
    mb.paint(MAT.WOOD, [0.46, 0.33, 0.20]).beam([0, 0.42, 0], [0, -0.72, 0], 0.017, 0.020, 9).beam([-0.075, 0.42, 0], [0.075, 0.42, 0], 0.016, 0.016, 8);
    mb.paint(MAT.WOOD, [0.36, 0.25, 0.15]).surface(12, 8, (u, v) => { const w = lerp(0.075, 0.098, Math.min(1, v * 3)) * (v > 0.8 ? 1 - (v - 0.8) * 1.3 : 1); return [(u * 2 - 1) * w, lerp(-0.68, -0.98, v), 0.014 - 0.018 * (u * 2 - 1) ** 2]; });
    mb.surface(12, 8, (u, v) => { const w = lerp(0.075, 0.098, Math.min(1, v * 3)) * (v > 0.8 ? 1 - (v - 0.8) * 1.3 : 1); return [(u * 2 - 1) * w, lerp(-0.68, -0.98, v), -0.004 - 0.018 * (u * 2 - 1) ** 2]; }, true);
    mb.paint(MAT.METAL, C.iron).box(0, -0.955, 0.002, 0.150, 0.055, 0.026);
  },

  hilt(mb) {
    grip(mb, -0.056, 0.190, { cord: C.trim, gold: C.gold, r: 0.0140 });
    guard(mb, -0.066, { iron: C.iron, gold: C.gold });
  },
  blade(mb) {
    mb.paint(MAT.METAL, C.gold).box(0, -0.082, 0, 0.0110, 0.026, 0.0350);
    blade(mb, -0.092, 0.963, 0.10, C.steel);
  },
};

const dim = shade, crease = (u, v) => 0.0062 * Math.min(1, v * 2.5) * Math.sin(u * PI * 44 + 2.2 * Math.sin(u * 19) + v * 1.5 * Math.sin(u * 31));

/** The hero. What the fields mean is described in cast/index.js. */
export const TOMA = {
  id: 'toma', name: 'Akiyama Toma', role: 'The hero, 29',
  about: 'One of the eight who held the bridge, and the one who cut it down. He carries the name tags of the seven friends who fell.',
  parts, weapon: { kind: 'sword' },
  gear: [{ mesh: 'cape', on: 'torso' }], hide: ['cape'],          // worn while he passes for a gravedigger
  dangles: { tags: [[-0.135, 0.985, 0.150], -0.755, 0.09], gourd: [[-0.160, 1.000, -0.125], -2.25, 0.10] },
  cloth: [
    // Coat tails: a dark hem, a dark edge where the front overlaps, and shade between the folds.
    skirt({ waist: [1.0, 0.182], hem: [0.72, 0.31], folds: crease, color: (u, v) => (v > 0.89 || Math.abs(u - 0.255) < 0.019 ? C.trim : dim(C.robe, 0.93 - 0.08 * v * Math.cos(u * 22 * PI) + 8 * crease(u, v))) }),
    // Loose end of the scarf, over the right shoulder and clear of the crest, with two woven stripes near the tip.
    strip({
      rest: (i, t) => [-0.075 + (i - 1) * lerp(0.040, 0.085, t), 1.455 - t * 1.12, -0.155 - Math.min(t * 5, 1) * 0.10],
      color: (u, v) => (Math.abs(v - 0.90) < 0.012 || Math.abs(v - 0.945) < 0.012 ? [0.86, 0.74, 0.56] : dim(C.scarf, 0.90 + 0.13 * Math.sin(u * 9 + v * 11))),
      lift: (i, j) => (i === 1 ? 0.014 : 0) * Math.sin(j * 1.9),
    }),
  ],
};
