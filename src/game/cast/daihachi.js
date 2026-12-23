import { MAT } from '../../engine/materials.js';
import { add, lerp, mul, noise2, normalize, rotX, rotY, rotZ, scale, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt } from '../garments.js';
import { FEET, FROM_BACK, READY, k } from '../moves.js';
import { bareArm, beard, gaiters, gathered, girdle, hairline, hangAt, lamellar, lock, moustache, robe, robeCloth, sash, upperSleeve, wrapping } from '../wardrobe.js';

const C = {
  quilt: [0.27, 0.155, 0.085], leather: [0.165, 0.090, 0.055], pants: [0.155, 0.120, 0.095], rust: [0.40, 0.165, 0.080], iron: [0.27, 0.27, 0.29], dark: [0.095, 0.090, 0.095], brass: [0.80, 0.55, 0.22], red: [0.44, 0.075, 0.055],
  fur: [0.245, 0.150, 0.085], tusk: [0.88, 0.80, 0.62], rope: [0.60, 0.46, 0.27], paper: [0.86, 0.79, 0.60], ink: [0.04, 0.03, 0.03], skin: [0.86, 0.52, 0.37], hair: [0.085, 0.048, 0.034], wrap: [0.52, 0.46, 0.36],
};
const F = face({
  skin: C.skin, hair: C.hair, iris: [0.19, 0.10, 0.04], jaw: 1.20, wide: 1.10, nose: 1.42, eyeOpen: 0.80, eyeSize: 0.94, eyeTilt: 0.0010, brow: 1.9, browTilt: 0.0075, cheek: 1.7, stubble: 0.9, tired: 0.7, blush: 1.7, wrinkles: 0.35, neck: 1.35,
  tint: (x, y, a, c) => (Math.cos(a) > 0 ? mix(c, [0.94, 0.62, 0.52], 0.75 * Math.exp(-(((x + 0.030 + (y - 1.58) * 0.5) / 0.0022) ** 2)) * (y > 1.535 && y < 1.650 ? 1 : 0)) : c),
});
const R = robe({ bulk: 1.24, belly: 0.066, low: 1.34 });

/** A plate hammered over the body, held by rivets. No two are alike, because no two came from the same place. */
function scrap(mb, a, y, w, h, color, { lift = 0.022, dents = 1, seed = 0, rivet = C.iron, turn = 0 } = {}) {
  const at = (u, v, l) => { const x = (u - 0.5) * w, q = (v - 0.5) * h; return R.on(a + x * Math.cos(turn) - q * 5 * Math.sin(turn), y + q * Math.cos(turn) + x * 0.2 * Math.sin(turn), lift + l).p; };
  mb.paint(MAT.METAL, color).surface(16, 12, (u, v) => { const e = Math.min(u, 1 - u, v, 1 - v); return at(u, v, (e < 0.02 ? -0.008 : 0.004) + 0.010 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) - 0.007 * dents * noise2(u * 5 + seed, v * 4 + seed * 3)); }, false,
    (u, v) => mix(shade(color, 0.80 + 0.35 * noise2(u * 9 + seed, v * 7)), C.rust, 0.65 * Math.max(0, noise2(u * 4 + seed * 5, v * 4) * 1.9 - 0.95)));
  for (const [u, v] of [[0.09, 0.12], [0.91, 0.12], [0.09, 0.88], [0.91, 0.88], [0.5, 0.10], [0.5, 0.90]]) mb.paint(MAT.METAL, rivet).blob(at(u, v, 0.006), 0.0068, 0.0068, 0.0068, 0, 0, 8);
}
/** Tufts of fur along a line. */
function fur(mb, path, n, len, r, out) {
  for (let i = 0; i < n; i++) { const { p, n: o } = path((i + 0.5) / n), j = noise2(i * 1.7, 4), side = Math.sin(i * 9.1) * 0.35, d = normalize(add(scale(o, out), [side, -0.35 + 0.5 * j, Math.cos(i * 7.3) * 0.35])), l = len * (0.65 + 0.6 * j); lock(mb, C.fur, [p, add(p, scale(d, l * 0.4)), add(add(p, scale(d, l * 0.8)), [0, -l * 0.12, 0]), add(add(p, scale(d, l)), [0, -l * 0.34, 0])], r, 0.65 + (i % 5) * 0.2, 0.6); }
}

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.quilt, { dirt: 1, tint: (a, y, c) => shade(c, 0.86 + 0.20 * Math.abs(Math.sin(a * 11 + y * 60)) * Math.abs(Math.sin(a * 11 - y * 60))) });
    mb.paint(MAT.SKIN, C.skin).surface(14, 6, (u, v) => { const x = lerp(-0.080, 0.080, u), y = lerp(1.365 + Math.abs(x) * 0.5, 1.462, v); return [x, y, R.front(x, y) + 0.005]; });
    // Armour from five different battlefields and one kitchen.
    scrap(mb, 0.30, 1.300, 0.86, 0.150, C.iron, { seed: 1 }); scrap(mb, -0.62, 1.310, 0.84, 0.135, C.rust, { seed: 2, rivet: C.brass, lift: 0.026 }); scrap(mb, -0.10, 1.185, 0.78, 0.120, C.dark, { seed: 3, lift: 0.028, turn: 0.10 });
    scrap(mb, 0.92, 1.190, 0.74, 0.140, C.red, { seed: 4, dents: 0.5, rivet: C.brass }); scrap(mb, -1.08, 1.175, 0.72, 0.130, C.iron, { seed: 5, turn: -0.08 }); scrap(mb, 1.75, 1.290, 0.80, 0.150, C.rust, { seed: 6 }); scrap(mb, 1.75, 1.150, 0.80, 0.110, C.dark, { seed: 7 });
    scrap(mb, -1.80, 1.270, 0.80, 0.180, C.dark, { seed: 8 }); scrap(mb, 2.65, 1.290, 0.96, 0.170, C.iron, { seed: 9 }); scrap(mb, 3.65, 1.280, 0.96, 0.170, C.red, { seed: 10, rivet: C.brass }); scrap(mb, 3.14, 1.140, 1.30, 0.120, C.rust, { seed: 11, lift: 0.028 });
    // The pot lid.
    const lid = R.on(0.10, 1.105, 0.046), z = lid.n, X = normalize([z[2], 0, -z[0]]), Y = [z[1] * X[2] - z[2] * X[1], z[2] * X[0] - z[0] * X[2], z[0] * X[1] - z[1] * X[0]];
    mb.at([...X, 0, ...z, 0, ...Y.map((v) => -v), 0, ...lid.p, 1], () => { mb.paint(MAT.METAL, C.brass).lathe([[0.088, -0.010], [0.088, 0], [0.070, 0.010], [0.030, 0.017], [0, 0.018]], 32).lathe([[0.060, 0.012], [0.063, 0.016], [0.057, 0.0165]], 32); mb.paint(MAT.WOOD, C.leather).lathe([[0.010, 0.016], [0.017, 0.026], [0.014, 0.036], [0, 0.039]], 14); });
    for (const s of [-1, 1]) tube(mb.paint(MAT.CLOTH, C.leather), [R.on(s * 0.44, 1.110, 0.040).p, R.on(s * 1.1, 1.10, 0.036).p, R.on(s * 2.0, 1.09, 0.034).p, R.on(Math.PI, 1.085, 0.036).p], [0.0125, 0.0125], { sides: 6, segs: 24, flat: 0.45 });
    // Fur collar.
    fur(mb, (t) => R.on(lerp(0.55, Math.PI * 2 - 0.55, t), 1.420, 0.020), 150, 0.115, 0.0125, 1.0); fur(mb, (t) => R.on(lerp(0.70, Math.PI * 2 - 0.70, t), 1.462, 0.014), 90, 0.085, 0.0115, 0.7);
    sash(mb, R, C.leather, { top: 1.045, bottom: 0.970, turns: 1, lift: 0.024 });
    for (const y of [1.032, 0.984]) girdle(mb, R, y, 0.0058, C.brass, 0.034, MAT.METAL);
    // Trophies: posters of the people he has caught, one name on each.
    for (const [a, dy, t] of [[-0.95, 0, -0.10], [-1.35, 0.008, 0.08], [1.15, 0.004, 0.12]]) { const q = R.on(a, 1.0, 0.046), o = q.n; mb.at(mul(translation(...add(q.p, [0, -0.085 + dy, 0])), rotY(Math.atan2(o[0], o[2])), rotX(-0.16), rotZ(t)), () => { mb.paint(MAT.PLASTER, shade(C.paper, 0.9 + t)).surface(4, 8, (u, v) => [(u - 0.5) * 0.074, lerp(-0.075, 0.075, v), 0.010 * (1 - v) ** 2]); for (let i = 0; i < 4; i++) mb.paint(MAT.CLOTH, C.ink).box(0, 0.048 - i * 0.026, 0.0032 + 0.004 * (i / 4) ** 2, 0.030 - (i % 2) * 0.008, 0.0034, 0.001).box(0.002, 0.040 - i * 0.026, 0.0032 + 0.004 * (i / 4) ** 2, 0.0036, 0.0150, 0.001); mb.paint(MAT.CLOTH, C.red).box(0.022, -0.052, 0.0085, 0.015, 0.015, 0.001); }); }
    // Rope over one shoulder, for tying up the next one.
    for (let j = 0; j < 4; j++) { const d = j * 0.030; tube(mb.paint(MAT.CLOTH, shade(C.rope, 0.85 + (j % 2) * 0.25)), Array.from({ length: 25 }, (_, i) => { const t = i / 24 * Math.PI * 2, front = Math.cos(t) > 0; const a = Math.sin(t) * 1.0 * (front ? 1 : -1) + (front ? 0 : Math.PI); return R.on(a + d * 0.4, 1.235 + Math.sin(t) * (0.165 + d * 0.3), 0.050 + d * 0.25).p; }), [0.0105, 0.0105], { sides: 7, segs: 70 }); }
  },
  purse(mb) {
    mb.at(translation(0.236, 0.900, 0.115), () => {
      mb.paint(MAT.CLOTH, C.red).surface(20, 14, (u, v) => { const a = u * Math.PI * 2, y = lerp(-0.052, 0.046, v), q = v < 0.78 ? Math.sin(Math.min(1, v / 0.55) * Math.PI / 2) * 0.044 * (1 - 0.72 * Math.max(0, (v - 0.4) / 0.38)) : 0.0125 + (v - 0.78) * 0.09, w = 1 + 0.08 * Math.sin(a * 7) * v; return [Math.cos(a) * q * w, y, Math.sin(a) * q * w]; });
      mb.at(translation(0, 0.026, 0), () => mb.paint(MAT.CLOTH, C.rope).lathe([[0.012, -0.004], [0.0175, 0], [0.012, 0.004]], 14)); tube(mb, [[0, 0.028, 0.014], [-0.010, 0.060, 0.004], [-0.018, 0.092, -0.004]], [0.003, 0.003], { sides: 5 });
    });
  },
  head(mb) {
    buildFace(mb, F);
    scalp(mb, F, hairline([1.668, 1.640, 1.588, 1.600, 1.500]), { gather: [0, 1.690, -0.110], thick: 0.007 });
    beard(mb, F, C.hair, { len: 0.135, n: 130, full: 0.98, point: 0.35, r: 0.0052 }); beard(mb, F, shade(C.hair, 1.6), { len: 0.095, n: 60, full: 0.80, point: 0.4, r: 0.0046 });
    moustache(mb, F, C.hair, { len: 0.062, droop: 0.45, n: 15, r: 0.0042 });
    for (const s of [-1, 1]) mb.paint(MAT.METAL, C.brass).surface(12, 6, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, q = 0.013 + Math.cos(b) * 0.0022; return [s * 0.0920 + Math.sin(b) * 0.0022, 1.548 + Math.cos(a) * q, 0.004 + Math.sin(a) * q]; });
  },
  lids(mb) { buildLids(mb, F); },
  /** The boar: an iron cap with a bristling mane and the tusks of the animal that nearly killed him. */
  hat(mb) {
    const cap = (a, t) => { const y = lerp(1.648, 1.752, Math.sin(t * Math.PI / 2)), q = Math.cos(t * Math.PI / 2) ** 0.62; return [Math.sin(a) * 0.107 * q, y, Math.cos(a) * 0.128 * q - 0.008]; };
    mb.paint(MAT.METAL, C.iron).surface(64, 18, (u, v) => { const a = u * Math.PI * 2, p = cap(a, v), rib = 0.0030 * Math.max(0, Math.cos(a * 8)) ** 6; return [p[0] * (1 + rib * 9), p[1] + rib, (p[2] + 0.008) * (1 + rib * 9) - 0.008]; }, false, (u, v) => mix(shade(C.iron, 0.85 + 0.3 * noise2(u * 18, v * 5)), C.rust, 0.7 * Math.max(0, noise2(u * 9 + 3, v * 4) * 1.8 - 0.85)));
    for (let i = 0; i < 16; i++) for (const t of [0.10, 0.36, 0.62]) { const p = cap((i / 16) * Math.PI * 2, t); mb.paint(MAT.METAL, C.brass).blob([p[0] * 1.03, p[1] + 0.001, p[2] * 1.03], 0.0046, 0.0046, 0.0046, 0, 0, 7); }
    // Brow band, and a snout beaten out of the front of it.
    tube(mb.paint(MAT.METAL, C.dark), Array.from({ length: 33 }, (_, i) => { const p = cap((i / 32) * Math.PI * 2, 0); return [p[0] * 1.035, 1.650, p[2] * 1.035]; }), [0.0095, 0.0095], { sides: 8, segs: 64 });
    mb.paint(MAT.METAL, C.iron).surface(20, 10, (u, v) => { const a = u * Math.PI * 2, q = lerp(0.034, 0.024, v) * (v > 0.97 ? 0.2 : 1); return [Math.cos(a) * q * 1.15, 1.678 + Math.sin(a) * q * 0.8 - v * 0.004, 0.104 + v * 0.060]; });
    mb.paint(MAT.METAL, C.dark).blob([0, 1.674, 0.164], 0.027, 0.019, 0.005, 0, 0, 14); for (const s of [-1, 1]) mb.paint(MAT.CLOTH, [0.01, 0.01, 0.01]).blob([s * 0.010, 1.674, 0.168], 0.0050, 0.0070, 0.0030, 0, 0, 8);
    for (const s of [-1, 1]) {
      mb.paint(MAT.METAL, C.brass).blob([s * 0.048, 1.694, 0.093], 0.0105, 0.0070, 0.0060, 0, 0, 10); mb.paint(MAT.CLOTH, [0.02, 0.0, 0.0]).blob([s * 0.049, 1.694, 0.098], 0.0045, 0.0045, 0.0030, 0, 0, 8);
      mb.paint(MAT.METAL, C.iron).surface(8, 6, (u, v) => { const q = (1 - v) * 0.026; return [s * (0.070 + v * 0.028) + (u - 0.5) * q, 1.728 + v * 0.050, 0.020 - v * 0.010 + Math.sin(u * Math.PI) * q * 0.4]; });
      tube(mb.paint(MAT.LACQUER, C.tusk), [[s * 0.088, 1.640, 0.070], [s * 0.112, 1.622, 0.112], [s * 0.126, 1.640, 0.150], [s * 0.122, 1.688, 0.168], [s * 0.106, 1.730, 0.160]], (t) => 0.0135 * (1 - t ** 1.7 * 0.94), { sides: 10, segs: 30, tint: (u, v) => mix(C.tusk, [0.42, 0.28, 0.15], 0.5 * (1 - v)) });
      for (const t of [0.0, 0.5]) mb.paint(MAT.CLOTH, C.leather).beam([s * (0.088 + t * 0.016), 1.640 - t * 0.012, 0.072 + t * 0.030], [s * (0.092 + t * 0.016), 1.637 - t * 0.012, 0.080 + t * 0.030], 0.0165, 0.0165, 10);
    }
    fur(mb, (t) => { const y = t * 2.1 - 0.15, p = [0, 1.752 * Math.sin(Math.min(1.57, 0.95 + y * 0.5)) + 0.002 - Math.max(0, y - 1) * 0.105, lerp(0.080, -0.150, t)]; return { p: [Math.sin(t * 91) * 0.016, p[1] - (1 - Math.cos((t - 0.35) * 1.5)) * 0.020, p[2]], n: [0, 1, lerp(0.3, -0.9, t)] }; }, 130, 0.105, 0.0100, 1.5);
    // Neck guard of old plates.
    for (let j = 0; j < 3; j++) for (let i = 0; i < 11; i++) { const a = lerp(1.35, Math.PI * 2 - 1.35, (i + 0.5) / 11), q = 0.128 + j * 0.018, y = 1.636 - j * 0.034, w = 0.21; mb.paint(MAT.METAL, [C.rust, C.iron, C.dark][(i * 2 + j) % 3]).surface(4, 3, (u, v) => { const b = a + (u - 0.5) * w, r = q + (1 - v) * 0.012; return [Math.sin(b) * r, y + (v - 0.6) * 0.042, Math.cos(b) * r - 0.010]; }); const p = [Math.sin(a) * (q + 0.010), y - 0.006, Math.cos(a) * (q + 0.010) - 0.010]; mb.paint(MAT.CLOTH, C.rope).blob(p, 0.004, 0.006, 0.004, 0, 0, 6); }
  },
  upperArm(mb, s) { upperSleeve(mb, s, C.quilt, { bulk: 1.14, dirt: 1 }); },
  sode(mb, s) { mb.at(mul(translation(s * 0.020, 0.050, 0), rotZ(s * 0.12)), () => (s > 0 ? lamellar(mb, s, C.red, C.rope, C.brass, { rows: 6, plates: 6, r: 0.124, grow: 0.007 }) : lamellar(mb, s, C.iron, C.rope, C.brass, { rows: 4, plates: 4, r: 0.128, grow: 0.010, step: 0.056, rivets: true, span: 1.1 }))); },
  foreArm(mb, s) {
    bareArm(mb, s, C.skin, 'fore', 1.7);
    wrapping(mb, -0.205, -0.075, 0.040, 0.054, C.wrap, { turns: 6, dirt: 0.9 });
    for (let i = 0; i < 5; i++) { const a = (s > 0 ? 0 : Math.PI) + (i - 2) * 0.62; tube(mb.paint(MAT.METAL, i % 2 ? C.iron : C.rust), [-0.196, -0.140, -0.080].map((y, j) => { const q = [0.046, 0.054, 0.059][j]; return [Math.cos(a) * q, y, Math.sin(a) * q * 1.08]; }), (t) => 0.0125 * Math.sin(Math.PI * Math.min(0.94, Math.max(0.06, t))) ** 0.3, { sides: 7, segs: 8, flat: 0.5 }); }
    for (const y of [-0.185, -0.095]) mb.at(translation(0, y, 0), () => { const q = y < -0.15 ? 0.052 : 0.063; mb.paint(MAT.CLOTH, C.leather).lathe([[q - 0.006, -0.008], [q, 0], [q - 0.006, 0.008]], 20, 1.05); });
    for (let i = 0; i < 26; i++) { const a = i * 2.4, y = -0.045 + (i % 5) * 0.012, q = 0.058; lock(mb, C.hair, [[Math.cos(a) * q, y, Math.sin(a) * q], [Math.cos(a) * (q + 0.006), y - 0.008, Math.sin(a) * (q + 0.006)], [Math.cos(a) * (q + 0.004), y - 0.018, Math.sin(a) * (q + 0.004)]], 0.0014, 1); }
  },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) { openHand(mb, C.skin, s, 1.4); },
  thigh(mb) { gathered(mb, C.pants, 'thigh', { wide: 1.24 }); },
  shin(mb) { gathered(mb, C.pants, 'shin', { wide: 1.22 }); gaiters(mb, C.wrap, C.leather, { bulk: 1.18 }); for (let i = 0; i < 4; i++) { const a = Math.PI / 2 + (i - 1.5) * 0.52; mb.paint(MAT.METAL, [C.iron, C.rust, C.dark, C.iron][i]).surface(4, 8, (u, v) => { const b = a + (u - 0.5) * 0.46, q = lerp(0.062, 0.082, v) + 0.004 * Math.sin(u * Math.PI); return [Math.cos(b) * q, lerp(-0.380, -0.130, v), Math.sin(b) * q]; }); } },
  foot(mb, s) { sandalFoot(mb, { sock: C.leather, straw: C.rope, cord: C.leather }, s); },
  /** Iron-shod oak club, as long as his leg and about as heavy as Suzu. */
  weapon(mb) {
    mb.paint(MAT.WOOD, C.leather).cylinder(0.0165, 0.0180, -0.120, 0.215, 12);
    for (let i = 0; i < 17; i++) mb.at(translation(0, -0.075 + i * 0.017, 0), () => mb.paint(MAT.CLOTH, i % 2 ? C.wrap : shade(C.wrap, 0.7)).lathe([[0.0170, -0.008], [0.0205, 0], [0.0170, 0.008]], 12));
    mb.paint(MAT.METAL, C.iron).lathe([[0, 0.208], [0.030, 0.216], [0.033, 0.226], [0.022, 0.238], [0, 0.242]], 16);
    mb.paint(MAT.METAL, C.dark).surface(8, 12, (u, v) => { const a = (Math.round(u * 8) / 8) * Math.PI * 2 + 0.39, q = lerp(0.066, 0.028, v ** 1.2) * (v === 0 ? 0 : 1); return [Math.cos(a) * q, lerp(-1.080, -0.120, v), Math.sin(a) * q]; }, false, (u, v) => mix(shade(C.dark, 1.2 + 0.4 * noise2(u * 9, v * 14)), C.rust, 0.4 * noise2(u * 5 + 2, v * 9)));
    mb.paint(MAT.METAL, C.dark).lathe([[0, -1.092], [0.056, -1.086], [0.067, -1.074]], 8);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const a = ((i + (j % 2) * 0.5) / 8) * Math.PI * 2, t = 0.06 + j * 0.098, y = lerp(-1.080, -0.120, t), q = lerp(0.066, 0.028, t ** 1.2) * 0.94, w = 0.0125 - j * 0.0007; mb.paint(MAT.METAL, C.iron).beam([Math.cos(a) * q, y, Math.sin(a) * q], [Math.cos(a) * (q + 0.022 - j * 0.001), y, Math.sin(a) * (q + 0.022 - j * 0.001)], w, 0.002, 7); }
    for (const y of [-0.135, -0.98]) mb.at(translation(0, y, 0), () => { const q = y < -0.5 ? 0.066 : 0.033; mb.paint(MAT.METAL, C.brass).lathe([[q, -0.010], [q + 0.007, 0], [q, 0.010]], 16); });
  },
};


export default {
  id: 'daihachi', name: 'Daihachi the Iron Boar', role: 'Bounty hunter, 41', scale: 1.12, shoulders: 1.17, roomy: 1.04,
  about: 'Loud, greedy and hard to knock down. He wears armour from every battlefield he has robbed, and one pot lid that stopped a spear.',
  parts, weapon: { kind: 'held', two: true, reach: 1.10, carry: hangAt([-0.150, 1.480, -0.250], [0.42, -0.90, -0.02], [0, 0, -1]) }, fitted: true, reveal: 'Take off the boar',
  dangles: { purse: [[0.216, 0.992, 0.110], 1.10, 0.10] },
  rest: { R: [-0.390, 1.010, 0.060], palmR: [0.7, 0, -0.7], L: [0.330, 1.050, 0.090], palmL: [-0.7, 0.2, -0.6], body: [-0.06, 0, 0], splay: [0.42, 0.42], fL: [0.175, 0.03, 0, 0], fR: [-0.175, -0.01, 0, 0], hold: 0 }, gait: { stride: 0.92, sway: 0.25 },
  moves: {
    ...FROM_BACK,
    roar: { calm: true, time: 2.4, cancel: 1.9, blend: 0.15, pace: 0, on: [[0.5, 'thud']], keys: [
      k(0, { hip: [0, -0.08, 0] }), k(0.35, { hip: [0, -0.18, 0.02], body: [0.38, 0, 0], head: [0.2, 0, 0], level: [0.2], R: [-0.16, 1.10, 0.30], palmR: [0.4, 0, -1], L: [0.16, 1.10, 0.30], palmL: [-0.4, 0, -1], fL: [0.20, 0.04, 0, 0], fR: [-0.20, -0.04, 0, 0], splay: [0.5, 0.5] }),
      k(0.60, { hip: [0, -0.10, 0], body: [-0.28, 0, 0], head: [-0.22, 0, 0], level: [0.1], R: [-0.56, 1.34, 0.18], palmR: [0.1, 0.9, 0.4], L: [0.56, 1.34, 0.18], palmL: [-0.1, 0.9, 0.4], fL: [0.21, 0.04, 0, 0], fR: [-0.21, -0.04, 0, 0], splay: [0.5, 0.5] }),
      k(1.6, { hip: [0, -0.11, 0], body: [-0.30, 0.03, 0], head: [-0.24, 0, 0], level: [0.1], R: [-0.57, 1.36, 0.16], palmR: [0.1, 0.9, 0.4], L: [0.57, 1.36, 0.16], palmL: [-0.1, 0.9, 0.4], fL: [0.21, 0.04, 0, 0], fR: [-0.21, -0.04, 0, 0], splay: [0.5, 0.5] }), k(2.4, {})] },
    ram: { sword: 'out', time: 1.35, cancel: 1.0, blend: 0.12, hit: [0.62], blunt: true, push: [[0.42, 8]], pace: 0, on: [[0.40, 'dodge'], [0.80, 'skid']], keys: [
      k(0, { hip: [0, -0.14, -0.06], body: [0.20, 0, 0] }, FEET.ready), k(0.34, { hip: [0, -0.30, -0.12], body: [0.62, 0.30, 0], head: [0.12, 0, 0], level: [0.45], R: [-0.26, 1.02, 0.10], blade: [-0.3, -0.2, -0.95], two: [0], L: [0.20, 1.18, 0.32], fL: [0.18, 0.22, 0, 0], fR: [-0.18, -0.42, 0, 0.7], splay: [0.3, 0.3] }),
      k(0.60, { hip: [0, -0.26, 0.12], body: [0.78, 0.55, 0], head: [0.10, 0, 0], level: [0.45], R: [-0.30, 1.04, 0.00], blade: [-0.3, -0.1, -0.95], two: [0], L: [0.14, 1.20, 0.30], fL: [0.18, 0.48, 0, 0], fR: [-0.18, -0.50, 0, 0.9], splay: [0.3, 0.3] }),
      k(0.90, { hip: [0, -0.24, 0.08], body: [0.60, 0.40, 0], level: [0.6], R: [-0.30, 1.04, 0.02], blade: [-0.3, -0.1, -0.95], two: [0], L: [0.16, 1.18, 0.30], fL: [0.18, 0.44, 0, 0], fR: [-0.18, -0.46, 0, 0.8] }), k(1.35, READY)] },
  },
  signature: { Roar: 'roar', 'Boar charge': 'ram' },
  cloth: [
    skirt({ waist: [0.99, 0.232], hem: [0.700, 0.360], squash: 0.94, legs: 1.1, color: (u, v) => { const j = Math.floor(v * 5), i = Math.floor(u * 26 + (j % 2) * 0.5); return v > 0.97 ? C.fur : (v * 5) % 1 > 0.86 ? shade(C.dark, 0.5) : shade([C.leather, C.quilt, C.leather, C.rust][(i * 3 + j) % 4], 0.8 + 0.4 * noise2(i, j)); }, folds: (u, v) => 0.004 * Math.min(1, v * 2) * Math.sin(u * 163) }),
  ],
};
