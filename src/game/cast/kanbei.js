import { MAT } from '../../engine/materials.js';
import { add, lerp, mul, noise2, rotX, rotZ, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { FROM_BELT, k } from '../moves.js';
import { bracer, disc, gaiters, gathered, girdle, hairline, hangAt, haori, lapels, lock, robe, robeCloth, sash, upperSleeve, wideSleeve } from '../wardrobe.js';

const C = {
  robe: [0.155, 0.195, 0.255], coat: [0.330, 0.345, 0.360], lining: [0.17, 0.20, 0.26], trim: [0.115, 0.125, 0.140], under: [0.88, 0.87, 0.83], pants: [0.090, 0.100, 0.130], sash: [0.055, 0.060, 0.075],
  hat: [0.040, 0.042, 0.050], badge: [0.95, 0.70, 0.30], red: [0.66, 0.075, 0.060], iron: [0.34, 0.35, 0.38], skin: [0.88, 0.61, 0.46], hair: [0.045, 0.040, 0.045], paper: [0.86, 0.81, 0.68], ink: [0.03, 0.03, 0.04], bamboo: [0.58, 0.44, 0.20], leather: [0.13, 0.085, 0.065],
};
const F = face({ skin: C.skin, hair: C.hair, iris: [0.13, 0.095, 0.065], jaw: 0.97, wide: 0.96, nose: 0.98, eyeOpen: 0.86, eyeTilt: 0.0002, brow: 0.80, browTilt: 0.0016, cheek: 1.25, stubble: 0.32, tired: 1.35, wrinkles: 0.28, blush: 0.3, neck: 0.95 });
const R = robe({ bulk: 0.95, low: 1.32 });

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.robe);
    lapels(mb, R, C.under, shade(C.robe, 0.5), { high: true, width: 0.042, extra: C.under });
    sash(mb, R, C.sash, { top: 1.095, bottom: 1.000, turns: 2 });
    girdle(mb, R, 1.048, 0.0058, C.leather, 0.022, MAT.LACQUER);
    haori(mb, R, C.coat, { trim: C.trim, gap: 0.40, lift: 0.022, tint: (a, y, c) => shade(c, 0.95 + 0.09 * Math.sin((a * 30 + y * 90)) * Math.sin(a * 30 - y * 90)) });
    // Shoulder cape against the rain, edged and buttoned.
    const H = (a, y) => 0.034 + 0.010 * Math.max(0, (1.44 - y) / 0.12);
    mb.paint(MAT.CLOTH, C.coat).surface(80, 12, (u, v) => { const a = lerp(0.36, Math.PI * 2 - 0.36, u), y = lerp(1.292, 1.466, v); return R.on(a, y, H(a, y) + 0.004 * Math.sin(a * 11) * (1 - v)).p; }, false, (u, v) => (v < 0.09 ? C.trim : shade(C.coat, 1.05 + 0.15 * (noise2(u * 24, v * 5) - 0.5))));
    mb.surface(60, 5, (u, v) => { const a = lerp(0.60, Math.PI * 2 - 0.60, u), { p, n } = R.on(a, 1.462); return add(p, [n[0] * (0.022 + 0.012 * v), 0.004 + v * 0.040, n[2] * (0.022 + 0.012 * v)]); }, false, (u, v) => (v > 0.8 ? C.trim : C.coat));
    for (const y of [1.392, 1.352, 1.312]) for (const s of [-1, 1]) mb.paint(MAT.METAL, C.badge).blob(R.on(s * 0.42, y, H(0, y) + 0.006).p, 0.0062, 0.0062, 0.0040, 0, 0, 9);
    tube(mb.paint(MAT.CLOTH, C.trim), [R.on(-0.42, 1.392, 0.048).p, [0, 1.384, R.front(0, 1.384) + 0.042], R.on(0.42, 1.392, 0.048).p], [0.0034, 0.0034], { sides: 6 });
    // Writing kit pushed through the sash: brass inkpot on a tube of brushes. And a measuring line.
    mb.paint(MAT.METAL, C.badge).beam([0.050, 1.120, 0.190], [0.112, 1.020, 0.190], 0.0080, 0.0080, 10).blob([0.046, 1.130, 0.192], 0.0165, 0.0150, 0.0130, 0.05, 1, 12);
    mb.at(mul(translation(-0.142, 1.010, 0.158), rotX(1.45), rotZ(0.3)), () => { mb.paint(MAT.WOOD, C.leather).cylinder(0.027, 0.027, -0.010, 0.010, 20); mb.paint(MAT.CLOTH, C.under).cylinder(0.0225, 0.0225, -0.0125, 0.0125, 18); mb.paint(MAT.METAL, C.badge).cylinder(0.006, 0.006, -0.015, 0.015, 8); });
  },
  head(mb) {
    buildFace(mb, F);
    const knot = [0, 1.700, -0.104];
    scalp(mb, F, hairline([1.676, 1.646, 1.590, 1.606, 1.512]), { gather: knot, thick: 0.0070 });
    for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.0036; lock(mb, C.hair, [add(knot, [x * 0.5, 0, 0]), add(knot, [x, 0.012, -0.022]), add(knot, [x, -0.008, -0.044]), add(knot, [x, -0.034, -0.046])], 0.0072, 0.85 + (i % 3) * 0.2, 0.8); }
    for (const z of [0, 1]) mb.at(mul(translation(0, knot[1] + 0.004, knot[2] - 0.010 - z * 0.006), rotX(1.2)), () => mb.paint(MAT.CLOTH, C.sash).lathe([[0.011, -0.003], [0.0145, 0], [0.011, 0.003]], 12, 1.1));
    lock(mb, C.hair, [[-0.020, 1.692, 0.066], [-0.030, 1.676, 0.092], [-0.040, 1.648, 0.098], [-0.045, 1.624, 0.094]], 0.0036, 1);      // the only untidy thing about him
  },
  lids(mb) { buildLids(mb, F); },
  /** Flat lacquered hat of an officer, with the Regent's badge on the front. */
  hat(mb) {
    const rows = [[0.252, 0], [0.245, 0.010], [0.150, 0.045], [0.060, 0.070], [0.001, 0.076]];
    mb.at(mul(translation(0, 1.682, 0.004), rotX(0.02)), () => {
      const at = (v) => { const f = v * 4, i = Math.min(3, Math.floor(f)), t = f - i; return [lerp(rows[i][0], rows[i + 1][0], t), lerp(rows[i][1], rows[i + 1][1], t)]; };
      mb.paint(MAT.LACQUER, C.hat).surface(64, 24, (u, v) => { const a = u * Math.PI * 2, [r, y] = at(v), q = r * (1 + 0.006 * Math.cos(a * 16)); return [Math.cos(a) * q, y, Math.sin(a) * q]; }, false, (u) => shade(C.hat, 0.9 + 0.35 * Math.cos(u * Math.PI * 32) ** 8));
      mb.paint(MAT.LACQUER, shade(C.red, 0.55)).surface(48, 3, (u, v) => { const a = u * Math.PI * 2, r = lerp(0.246, 0.06, v); return [Math.cos(a) * r, -0.003 + (0.246 - r) * 0.25, Math.sin(a) * r]; });
      tube(mb.paint(MAT.METAL, C.badge), Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return [Math.cos(a) * 0.2525, 0.003, Math.sin(a) * 0.2525]; }), [0.0042, 0.0042], { sides: 7, segs: 80 });
      mb.paint(MAT.METAL, C.badge).lathe([[0.022, 0.071], [0.018, 0.080], [0.006, 0.086], [0, 0.087]], 14);
      const S = (x, y, l) => { const r = 0.215 - y * 1.6, a = x / 0.2; return [Math.sin(a) * r, 0.021 + y * 0.62 + l * 0.9, Math.cos(a) * r + l * 0.35]; };
      disc(mb, S, 0, 0.018, 0.021, 0.026, 0.004, C.badge, MAT.METAL); for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) disc(mb, S, Math.cos(a) * 0.0105, 0.018 + Math.sin(a) * 0.0105, 0, 0.0082, 0.004, C.badge, MAT.METAL, 12);
    });
  },
  cords(mb) {
    mb.paint(MAT.CLOTH, C.under);
    for (const s of [-1, 1]) tube(mb, [[s * 0.094, 1.690, 0.020], [s * 0.088, 1.630, 0.022], [s * 0.078, 1.560, 0.026], [s * 0.060, 1.500, 0.042], [s * 0.022, 1.469, 0.066], [0, 1.4650, 0.070]], [0.0036, 0.0036], { sides: 6, segs: 22 });
    mb.blob([0, 1.4625, 0.073], 0.0080, 0.0070, 0.0070, 0.1, 1, 8);
  },
  upperArm(mb, s) { upperSleeve(mb, s, C.coat, { bulk: 0.96 }); },
  foreArm(mb, s) { wideSleeve(mb, s, C.coat, C.lining, C.trim, { wide: 0.90, long: 0.98, band: 0.034 }); bracer(mb, s, C.pants, C.iron, C.leather, { mat: MAT.METAL }); },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) { openHand(mb, C.skin, s, 1.2); },
  thigh(mb) { gathered(mb, C.pants, 'thigh', { wide: 1.05 }); },
  shin(mb) { gathered(mb, C.pants, 'shin', { wide: 1.04 }); gaiters(mb, C.under, C.trim, { top: -0.165 }); },
  foot(mb, s) { sandalFoot(mb, { sock: C.under, straw: [0.55, 0.44, 0.27], cord: C.trim }, s); },
  /** Iron truncheon with one prong, for catching blades instead of people. */
  weapon(mb) {
    mb.paint(MAT.CLOTH, C.red).cylinder(0.0130, 0.0138, -0.060, 0.085, 12);
    for (let i = 0; i < 12; i++) mb.at(translation(0, -0.054 + i * 0.012, 0), () => mb.paint(MAT.CLOTH, shade(C.red, i % 2 ? 1.2 : 0.75)).lathe([[0.0130, -0.0055], [0.0152, 0], [0.0130, 0.0055]], 12));
    mb.paint(MAT.METAL, C.iron).surface(6, 2, (u, v) => { const a = u * Math.PI * 2, r = lerp(0.0080, 0.0112, v); return [Math.cos(a) * r, lerp(-0.470, -0.060, v), Math.sin(a) * r]; });
    mb.blob([0, -0.472, 0], 0.0085, 0.0085, 0.0085, 0, 0, 8);
    mb.paint(MAT.METAL, C.badge).lathe([[0.013, -0.072], [0.0185, -0.066], [0.013, -0.058]], 14).lathe([[0.013, 0.082], [0.0175, 0.089], [0.013, 0.096], [0, 0.098]], 12);
    tube(mb.paint(MAT.METAL, C.iron), [[0, -0.078, -0.008], [0, -0.080, -0.036], [0, -0.096, -0.044], [0, -0.142, -0.041]], [0.0072, 0.0050], { sides: 8 });
    // Red tassel of office.
    tube(mb.paint(MAT.CLOTH, C.red), [[0, 0.094, 0], [0.006, 0.116, 0.010], [0.004, 0.100, 0.030], [0.002, 0.050, 0.040]], [0.0032, 0.0032], { sides: 6 });
    for (let i = 0; i < 14; i++) { const a = i * 2.4, q = 0.007 * Math.sqrt(i / 14); mb.paint(MAT.CLOTH, shade(C.red, 0.8 + (i % 3) * 0.2)).beam([0.002 + Math.cos(a) * q * 0.5, 0.052, 0.040 + Math.sin(a) * q * 0.5], [0.002 + Math.cos(a) * q * 1.6, -0.030 - (i % 4) * 0.004, 0.042 + Math.sin(a) * q * 1.6], 0.0022, 0.0014, 5); }
    mb.paint(MAT.CLOTH, C.badge).blob([0.002, 0.052, 0.040], 0.0068, 0.0068, 0.0068, 0, 0, 8);
  },
  brush(mb) { mb.paint(MAT.BAMBOO, C.bamboo).cylinder(0.0036, 0.0040, -0.095, 0.080, 8); mb.paint(MAT.CLOTH, C.ink).lathe([[0.0005, -0.122], [0.0046, -0.106], [0.0042, -0.094]], 8); },
  /** The case book. He writes everything down. */
  notes(mb) {
    mb.at(mul(translation(-0.026, -0.096, 0), rotZ(0.03)), () => {
      for (const s of [-1, 1]) mb.paint(MAT.PLASTER, C.paper).surface(6, 1, (u, v) => [-0.004 - 0.008 * Math.sin(u * Math.PI), lerp(-0.075, 0.080, v), s * u * 0.092]);
      for (const s of [-1, 1]) mb.paint(MAT.CLOTH, C.leather).surface(2, 1, (u, v) => [0.002, lerp(-0.079, 0.084, v), s * u * 0.096]);
      for (const s of [-1, 1]) for (let c = 0; c < 3; c++) for (let i = 0; i < 6 - (s > 0 && c === 2 ? 4 : 0); i++) { const z = s * (0.022 + c * 0.026), q = -0.0062 - 0.008 * Math.sin((Math.abs(z) / 0.092) * Math.PI), y = 0.064 - i * 0.022; mb.paint(MAT.CLOTH, C.ink).box(q, y, z, 0.0008, 0.0018, 0.011 - (i % 3) * 0.003).box(q, y - 0.006, z, 0.0008, 0.0100, 0.0018); }
    });
  },
};
const OPEN = { L: [0.060, 1.215, 0.300], palmL: [-0.45, 0.55, -0.7], fingers: [0.35] };
export default {
  id: 'kanbei', name: 'Matsuda Kanbei', role: "The Regent's inspector, 34", scale: 1.0,
  about: 'Honest, exact and tired. He is the son of one of the eight, and gave up his father\'s name to keep his post. He writes everything down.',
  parts, weapon: { kind: 'held', two: false, reach: 0.52, carry: hangAt([-0.105, 1.110, 0.190], [0.42, -0.90, 0.02], [0.9, 0.4, 0]) },
  gear: [{ mesh: 'notes', on: 'handL', when: 'brush' }],
  rest: { L: [0.175, 1.085, 0.205], palmL: [-0.75, 0.1, -0.65], body: [-0.02, 0, 0], hold: 0.3 }, gait: { stride: 0.96 },
  moves: {
    ...FROM_BELT,
    note: { calm: true, time: 4.2, cancel: 3.8, blend: 0.25, legs: true, pace: 0.25, on: [[0.40, 'take brush'], [3.7, 'drop brush']], keys: [
      k(0, {}), k(0.40, { R: [0.030, 1.090, 0.250], blade: [0.5, -0.8, 0], L: [0.150, 1.120, 0.240], head: [0.22, 0.05, 0] }), k(0.85, { R: [0.010, 1.270, 0.330], blade: [0.25, -0.70, -0.25], head: [0.34, 0.05, 0] }, OPEN),
      ...[1.05, 1.2, 1.35, 1.5, 1.65, 1.8, 1.95, 2.1].map((t, i) => k(t, { R: [0.012 + (i % 2) * 0.014 - Math.floor(i / 4) * 0.018, 1.285 - (i % 4) * 0.020, 0.325], blade: [0.25, -0.70, -0.25], head: [0.35, 0.05, 0] }, OPEN)),
      k(2.5, { R: [-0.060, 1.300, 0.330], blade: [0.1, -0.6, -0.4], head: [-0.02, -0.12, 0] }, OPEN), k(3.0, { R: [-0.060, 1.300, 0.330], blade: [0.1, -0.6, -0.4], head: [-0.02, -0.14, 0.02] }, OPEN), k(3.35, { R: [0.010, 1.250, 0.330], blade: [0.25, -0.70, -0.25], head: [0.30, 0.05, 0] }, OPEN), k(3.7, { R: [0.030, 1.090, 0.250], blade: [0.5, -0.8, 0] }), k(4.2, {})] },
    inspect: { calm: true, time: 3.4, cancel: 2.9, blend: 0.25, pace: 0, on: [[1.2, 'grab']], keys: [
      k(0, { hip: [0, -0.10, 0] }), k(0.75, { hip: [0, -0.56, -0.04], body: [0.42, 0, 0], level: [0.3], R: [-0.20, 1.02, 0.36], palmR: [0.2, -0.2, -1], L: [0.24, 1.05, 0.26], palmL: [0, -1, 0], fL: [0.13, 0.22, 0, 0], fR: [-0.13, -0.22, 0, 1.05], splay: [0.2, 0.3] }),
      k(1.4, { hip: [0, -0.56, -0.04], body: [0.66, 0.05, 0], level: [0.3], R: [-0.14, 0.96, 0.38], palmR: [0.4, -0.2, -1], L: [0.24, 1.05, 0.26], palmL: [0, -1, 0], fL: [0.13, 0.22, 0, 0], fR: [-0.13, -0.22, 0, 1.05], splay: [0.2, 0.3] }),
      k(2.4, { hip: [0, -0.56, -0.04], body: [0.24, 0, 0], level: [0.7], head: [0.10, 0.30, 0], R: [-0.12, 1.16, 0.32], palmR: [0.3, 0.9, 0], L: [0.24, 1.05, 0.26], palmL: [0, -1, 0], fL: [0.13, 0.22, 0, 0], fR: [-0.13, -0.22, 0, 1.05], splay: [0.2, 0.3] }), k(3.4, { hip: [0, -0.02, 0] })] },
  },
  signature: { 'Take notes': 'note', 'Study a footprint': 'inspect' },
  cloth: [
    skirt({ waist: [1.0, 0.178], hem: [0.74, 0.250], pleat: 0.006, color: (u, v) => (v > 0.90 || Math.abs(u - 0.262) < 0.014 ? shade(C.robe, 0.5) : shade(C.robe, 0.9 + 0.2 * noise2(u * 34, v * 5))), folds: (u, v) => 0.005 * v * Math.sin(u * 130) }),
    strip({ cols: 17, rows: 11, shape: 'coat', hang: 'hips', sail: 0.40, legs: 1, radius: 0.066, hold: (j) => [0.045, 0.04 + 0.035 * j], rest: (i, t) => { const a = lerp(0.44, Math.PI * 2 - 0.44, i / 16), q = lerp(0.206, 0.390, t); return [Math.sin(a) * q, 1.0 - t * 0.70, Math.cos(a) * q * 0.90]; },
      color: (u, v) => (v > 0.955 || u < 0.022 || u > 0.978 ? C.trim : mix(shade(C.coat, 0.92 + 0.16 * noise2(u * 24, v * 7)), [0.26, 0.21, 0.16], 0.55 * Math.max(0, v - 0.72) * 3 * noise2(u * 15, v * 4))), folds: (u, v) => 0.0065 * v * Math.sin(u * 70 + Math.sin(u * 13) * 2) }),
  ],
};
