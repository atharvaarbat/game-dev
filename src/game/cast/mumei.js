import { MAT } from '../../engine/materials.js';
import { add, clamp, lerp, noise2, normalize, scale, smoothstep, translation } from '../../engine/math.js';
import { blade, buildFace, buildLids, face, fist, grip, guard, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { SAYA } from '../moves.js';
import { bow, gaiters, girdle, hairline, hakama, lapels, lock, looseHair, openChest, robe, robeCloth, sash, upperSleeve, wideSleeve, wrapping } from '../wardrobe.js';

const C = {
  robe: [0.085, 0.080, 0.100], lining: [0.26, 0.05, 0.06], trim: [0.030, 0.028, 0.036], under: [0.60, 0.58, 0.55], hakama: [0.066, 0.062, 0.082], sash: [0.66, 0.63, 0.57], cloak: [0.105, 0.098, 0.115],
  skin: [0.86, 0.60, 0.46], burn: [0.60, 0.29, 0.23], scar: [0.86, 0.56, 0.47], hair: [0.036, 0.034, 0.044], mask: [0.86, 0.83, 0.76], bandage: [0.62, 0.57, 0.48], cord: [0.42, 0.06, 0.06], bone: [0.80, 0.76, 0.66], iron: [0.16, 0.16, 0.19], steel: [1.45, 1.45, 1.6],
};
/** How badly burned a spot is, 0..1. The left half of his face, down to the collar. */
const scorch = (x, y, z = 0) => smoothstep(-0.010, 0.016, x + 0.012 * (noise2(y * 90, z * 40 + 3) - 0.5) + 0.008 * Math.sin(y * 46)) * smoothstep(1.665, 1.640, y);
const F = face({
  skin: C.skin, hair: C.hair, iris: [0.24, 0.20, 0.16], lips: [0.68, 0.36, 0.30], jaw: 0.96, wide: 0.98, nose: 0.92, eyeOpen: 0.90, eyeTilt: 0.0020, browTilt: 0.0030, brow: 0.9, cheek: 1.3, stubble: 0.15, tired: 1.1, neck: 0.95, blush: 0.4,
  tint: (x, y, a, c) => {
    const b = scorch(x, y, a), rough = noise2(x * 150 + 7, y * 130) * 0.65 + noise2(x * 380, y * 340 + 3) * 0.35;
    return mix(c, mix(C.scar, C.burn, smoothstep(0.30, 0.68, rough)), b * 0.80);
  },
});
const base = F.relief;
// Burned skin pulls into ridges.
F.relief = (x, y) => base(x, y) + scorch(x, y) * 0.0042 * (noise2(x * 170, y * 150 + 5) - 0.5);
const R = robe({ bulk: 0.98 });

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.robe, { dirt: 0.2 });
    openChest(mb, R, C.skin, 1.225);
    // Bandages under the robe, and the burn coming up out of them.
    for (let i = 0; i < 5; i++) mb.paint(MAT.CLOTH, shade(C.bandage, 0.85 + (i % 2) * 0.18)).surface(16, 3, (u, v) => { const x = lerp(-0.074, 0.074, u), y = 1.215 + i * 0.030 + v * 0.035 + x * (i % 2 ? 0.16 : -0.12); return [x, y, R.front(x, y) + 0.007 + 0.003 * Math.sin(v * Math.PI)]; });
    mb.paint(MAT.SKIN, C.burn).surface(22, 26, (u, v) => { const x = lerp(-0.012, 0.074, u) + 0.010 * Math.sin(v * 17) * (1 - u), y = lerp(1.330, 1.460, v); return [x, y, R.front(x, y) + 0.0085 + 0.004 * (noise2(x * 170, y * 150) - 0.5) - 0.006 * (1 - smoothstep(0, 0.12, u))]; }, false, (u, v) => mix(C.scar, C.burn, smoothstep(0.30, 0.68, noise2(u * 13 + 7, v * 17) * 0.65 + noise2(u * 33, v * 44) * 0.35)));
    lapels(mb, R, C.under, C.trim, { width: 0.050 });
    sash(mb, R, C.sash, { top: 1.100, bottom: 0.990, turns: 2, tint: (a, v, c) => mix(c, [0.25, 0.17, 0.13], 0.4 * smoothstep(0.55, 0.85, noise2(Math.sin(a) * 5 + 2, Math.cos(a) * 5 + v * 2))) });
    girdle(mb, R, 1.045, 0.0062, C.cord, 0.022);
    bow(mb, [0.055, 1.045, -0.176], C.sash, { size: 0.72, tail: 1.5, tip: C.trim });
    // Shoulders of the cloak, with a torn standing collar. The rest of it is cloth.
    mb.paint(MAT.CLOTH, C.cloak).surface(72, 12, (u, v) => { const a = lerp(0.62, Math.PI * 2 - 0.62, u), y = lerp(1.345, 1.468, v), { p, n } = R.on(a, y); return add(p, scale(n, 0.028 + 0.006 * Math.sin(a * 9 + v * 3))); }, false, (u, v) => shade(C.cloak, 0.8 + 0.35 * noise2(u * 26, v * 4)));
    mb.surface(72, 6, (u, v) => { const a = lerp(0.72, Math.PI * 2 - 0.72, u), { p, n } = R.on(a, 1.462); return add(p, [n[0] * (0.026 + 0.020 * v), 0.006 + v * (0.050 + 0.012 * noise2(u * 30, 3) + 0.018 * Math.cos(a - Math.PI)), n[2] * (0.026 + 0.020 * v)]); }, false, (u, v) => shade(C.cloak, 1.2 - 0.35 * v));
    for (const s of [-1, 1]) mb.paint(MAT.METAL, C.iron).blob(R.on(s * 0.66, 1.392, 0.036).p, 0.014, 0.014, 0.008, 0, 0, 12);
    tube(mb.paint(MAT.CLOTH, C.cord), [R.on(-0.66, 1.392, 0.044).p, [-0.055, 1.352, R.front(-0.055, 1.352) + 0.030], [0.055, 1.352, R.front(0.055, 1.352) + 0.030], R.on(0.66, 1.392, 0.044).p], [0.0040, 0.0040], { sides: 6 });
  },
  sayas(mb) {
    // A scabbard as pale as the mask.
    const at = (t) => { const m = mix(SAYA.mouth, SAYA.end, 0.5); m[1] += 0.020; return mix(mix(SAYA.mouth, m, t), mix(m, SAYA.end, t), t); };
    tube(mb.paint(MAT.LACQUER, C.bone), [at(0), at(0.25), at(0.5), at(0.75), at(1)], [0.0188, 0.0160], { sides: 14, segs: 26, flat: 1.35 });
    for (const [a, b] of [[0, 0.03], [0.965, 1]]) tube(mb.paint(MAT.METAL, C.iron), [at(a), at((a + b) / 2), at(b)], [0.0208, 0.0208], { sides: 14, segs: 4, flat: 1.35 });
    for (let i = 0; i < 9; i++) { const t = 0.14 + i * 0.013; tube(mb.paint(MAT.CLOTH, C.cord), [at(t), at(t + 0.005), at(t + 0.010)], [0.0218, 0.0218], { sides: 12, segs: 3, flat: 1.35 }); }
    // One notch for each name he was sent for.
    for (let i = 0; i < 23; i++) { const p = at(0.32 + i * 0.012); mb.paint(MAT.LACQUER, [0.10, 0.05, 0.05]).beam(add(p, [0.0165, 0.016, 0]), add(p, [0.0178, -0.008, 0]), 0.0011, 0.0011, 4); }
  },
  head(mb) {
    buildFace(mb, F);
    scalp(mb, F, hairline([1.674, 1.642, 1.590, 1.604, 1.508]), { gather: [0, 1.690, -0.100], thick: 0.009 });
    looseHair(mb, F, { from: 1.15, len: 0.34, n: 60, r: 0.0095, rough: 0.05 });
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = 0.030 + i * 0.011, z = 0.078 - i * 0.013; lock(mb, C.hair, [[s * (x - 0.018), 1.700, z - 0.012], [s * (x + 0.002), 1.678, z + 0.018], [s * (x + 0.012), 1.622, z + 0.022], [s * (x + 0.010 + (i % 2) * 0.006), 1.540 - (i % 3) * 0.026, z + 0.020]], 0.0062, 0.8 + (i % 3) * 0.25); }
  },
  lids(mb) { buildLids(mb, F); },
  /** The white mask. It has eyes and no mouth, because he has nothing to say. */
  hat(mb) {
    const outer = (u, v) => {
      const x = lerp(-1, 1, u), t = lerp(-1, 1, v), w = 0.086 * Math.sqrt(Math.max(0, 1 - 0.18 * t * t)) * (t < 0 ? 1 - 0.36 * t * t : 1), y = 1.580 + t * 0.108, X = x * w;
      const front = 0.124 * Math.sqrt(Math.max(0, 1 - (Math.abs(x) * 0.90) ** 2.3)) * (1 - 0.16 * t * t) - 0.006;
      const nose = 0.013 * Math.exp(-((X / 0.0085) ** 2)) * smoothstep(1.550, 1.563, y) * smoothstep(1.632, 1.600, y), eye = Math.exp(-(((Math.abs(X) - 0.031) / 0.019) ** 2) - (((y - 1.603) / 0.010) ** 2)), brow = 0.004 * Math.exp(-(((Math.abs(X) - 0.030) / 0.024) ** 2) - (((y - 1.624) / 0.007) ** 2)), cheek = 0.004 * Math.exp(-(((Math.abs(X) - 0.048) / 0.020) ** 2) - (((y - 1.572) / 0.020) ** 2));
      return [X, y, front + nose - eye * 0.007 + brow + cheek];
    };
    mb.paint(MAT.LACQUER, C.mask).surface(64, 64, outer, false, (u, v) => {
      const [x, y] = outer(u, v), grime = noise2(x * 50 + 4, y * 40), edge = Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1));
      return mix(mix(C.mask, [0.42, 0.34, 0.26], 0.35 * smoothstep(0.55, 0.9, grime) + 0.35 * smoothstep(0.86, 1, edge)), shade(C.mask, 0.6), 0.5 * Math.exp(-(((Math.abs(x) - 0.031) / 0.020) ** 2) - (((y - 1.600) / 0.013) ** 2)));
    });
    const on = (x, y, l) => { const v = clamp((y - 1.580) / 0.108 * 0.5 + 0.5, 0, 1), t = v * 2 - 1, w = 0.086 * Math.sqrt(Math.max(0.01, 1 - 0.18 * t * t)) * (t < 0 ? 1 - 0.36 * t * t : 1), p = outer(clamp(x / w * 0.5 + 0.5, 0, 1), v); return [x, y, p[2] + l]; };
    // Narrow, slanted eye slits with darkness behind them.
    for (const s of [-1, 1]) mb.paint(MAT.CLOTH, [0.004, 0.004, 0.006]).surface(14, 3, (u, v) => { const k = u * 2 - 1, x = s * (0.0315 + k * 0.0190), mid = 1.6015 + k * 0.0040, h = 0.0036 * Math.sqrt(Math.max(0, 1 - k * k)); return on(x, mid + lerp(-h, h * 1.15, v), 0.0016); });
    // A crack from the left eye down, that nobody has dared to mention.
    const crack = [[0.036, 1.595], [0.041, 1.582], [0.037, 1.571], [0.044, 1.556], [0.041, 1.541], [0.048, 1.527], [0.046, 1.510]];
    tube(mb.paint(MAT.CLOTH, [0.05, 0.03, 0.03]), crack.map(([x, y]) => on(x, y, 0.0004)), (t) => 0.0011 * (1 - t * 0.5), { sides: 4, segs: 30 });
    tube(mb, [[0.037, 1.571], [0.029, 1.562], [0.026, 1.551]].map(([x, y]) => on(x, y, 0.0004)), [0.0008, 0.0004], { sides: 4 });
    tube(mb, [[0.041, 1.541], [0.053, 1.536], [0.058, 1.528]].map(([x, y]) => on(x, y, 0.0004)), [0.0008, 0.0004], { sides: 4 });
    // One red stroke where a mouth would be sealed.
    mb.paint(MAT.CLOTH, C.cord).surface(4, 16, (u, v) => { const y = lerp(1.545, 1.488, v); return on((u - 0.5) * 0.0052 * Math.sin(Math.PI * clamp(v * 0.9 + 0.08, 0, 1)) ** 0.5, y, 0.0016); });
    for (const s of [-1, 1]) tube(mb.paint(MAT.CLOTH, C.cord), [[s * 0.080, 1.604, 0.036], [s * 0.094, 1.612, 0.000], [s * 0.092, 1.622, -0.050], [s * 0.050, 1.632, -0.106], [0, 1.636, -0.124]], [0.0040, 0.0040], { sides: 6 });
    mb.blob([0, 1.636, -0.128], 0.010, 0.009, 0.008, 0.2, 1, 8);
    for (const s of [-1, 1]) tube(mb, [[0, 1.634, -0.132], [s * 0.014, 1.590, -0.150], [s * 0.018, 1.520, -0.156]], [0.0036, 0.0046], { sides: 6 });
  },
  upperArm(mb, s) { upperSleeve(mb, s, C.robe); },
  foreArm(mb, s) {
    wideSleeve(mb, s, C.robe, C.lining, C.trim, { wide: 0.96, long: 0.86 });
    wrapping(mb, -0.214, -0.02, 0.0300, 0.042, C.bandage, { turns: 10, dirt: 0.7 });
    // The cord that used to hold a bell. He gave the bell away, to a child on a bridge.
    if (s > 0) { for (const y of [-0.188, -0.195]) mb.at(translation(0, y, 0), () => mb.paint(MAT.CLOTH, [0.72, 0.16, 0.10]).lathe([[0.0320, -0.003], [0.0385, 0], [0.0320, 0.003]], 18, 1.08)); tube(mb, [[0.034, -0.192, 0.008], [0.044, -0.206, 0.012], [0.043, -0.226, 0.014]], [0.0026, 0.0018], { sides: 5 }); }
  },
  fist(mb, s) { fist(mb, mix(C.burn, C.skin, 0.25), s); for (const y of [-0.026, 0.014]) tube(mb.paint(MAT.CLOTH, C.bandage), [[s * 0.041, y, -0.030], [s * 0.043, y + 0.004, 0.004], [s * 0.040, y, 0.020]], [0.008, 0.008], { sides: 6, flat: 0.4 }); },
  palm(mb, s) { openHand(mb, mix(C.burn, C.skin, 0.25), s, 1.3); mb.at(translation(0, -0.02, 0), () => wrapping(mb, -0.050, 0.004, 0.034, 0.028, C.bandage, { turns: 4, squash: 1.15 })); },
  thigh(mb) { hakama(mb, C.hakama, 'thigh', { wide: 1.02 }); },
  shin(mb) { hakama(mb, C.hakama, 'shin', { wide: 1.02, dust: 0.4 }); gaiters(mb, C.trim, C.cord); },
  foot(mb, s) { sandalFoot(mb, { sock: [0.10, 0.10, 0.12], straw: [0.22, 0.19, 0.17], cord: C.cord }, s); },
  hilt(mb) { grip(mb, -0.056, 0.190, { cord: C.trim, gold: C.iron, r: 0.0140 }); guard(mb, -0.066, { iron: C.iron, gold: [0.50, 0.46, 0.40] }); },
  blade(mb) { mb.paint(MAT.METAL, C.iron).box(0, -0.082, 0, 0.0110, 0.026, 0.0350); blade(mb, -0.092, 0.963, 0.10, C.steel); },
};
const tear = (i) => 0.80 + 0.26 * noise2(i * 2.3, 9) + (i % 3 === 1 ? 0.10 : 0);
export default {
  id: 'mumei', name: 'Mumei', role: "The Regent's executioner, 31",
  about: 'His name means nameless. He never speaks to the people he kills. Under the mask is Sakuma Ren, whose name tag hangs from Toma\'s belt.',
  parts, weapon: { kind: 'sword' }, fitted: true, reveal: 'Take off the mask',
  rest: { R: [-0.285, 0.940, 0.020], head: [0.08, 0, 0], hold: 0.3 }, gait: { stride: 0.98 },
  cloth: [
    skirt({ waist: [1.0, 0.184], hem: [0.60, 0.325], color: (u, v) => (v > 0.90 || Math.abs(u - 0.255) < 0.018 ? C.trim : shade(C.robe, 0.88 + 0.26 * noise2(u * 36, v * 5))), folds: (u, v) => 0.006 * Math.min(1, v * 2) * Math.sin(u * 138 + Math.sin(u * 19) * 2) }),
    // A cloak burned at the hem, longer in some places than others.
    strip({ cols: 13, rows: 12, sail: 0.55, radius: 0.030, hold: (j) => [0.012, 0.10 + 0.07 * j],
      rest: (i, t) => { const a = lerp(1.02, Math.PI * 2 - 1.02, i / 12), top = R.on(a, 1.360, 0.036).p, o = normalize([top[0], 0, top[2]]), out = 0.17 * t ** 0.7; return [top[0] + o[0] * out * 0.9, 1.360 - t * 1.02 * tear(i), top[2] + o[2] * out - 0.04 * t]; },
      color: (u, v) => mix(shade(C.cloak, 0.78 + 0.4 * noise2(u * 22, v * 9)), v > 0.93 - 0.07 * noise2(u * 31, 2) ? [0.115, 0.050, 0.035] : [0.03, 0.028, 0.03], smoothstep(0.72, 0.98, v)), folds: (u, v) => 0.010 * Math.min(1, v * 3) * Math.sin(u * 46 + Math.sin(u * 13) * 2) }),
  ],
};
