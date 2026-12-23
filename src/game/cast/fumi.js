import { MAT } from '../../engine/materials.js';
import { add, lerp, noise2, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { KNEEL, k } from '../moves.js';
import { bareShin, bun, clog, girdle, hairline, haori, headscarf, lapels, lock, mend, robe, robeCloth, sash, upperSleeve, wideSleeve } from '../wardrobe.js';

const C = {
  robe: [0.125, 0.165, 0.290], stitch: [0.78, 0.77, 0.72], vest: [0.42, 0.225, 0.130], vestTrim: [0.17, 0.10, 0.07], lining: [0.50, 0.42, 0.32], under: [0.84, 0.80, 0.70], apron: [0.74, 0.68, 0.55], sash: [0.30, 0.13, 0.12],
  skin: [0.88, 0.62, 0.47], hair: [0.66, 0.64, 0.62], scarf: [0.16, 0.26, 0.42], wood: [0.42, 0.27, 0.15], cord: [0.40, 0.14, 0.12], fruit: [0.92, 0.36, 0.07], leaf: [0.22, 0.30, 0.10], paper: [1.0, 0.66, 0.30], iron: [0.10, 0.10, 0.11],
};
const F = face({
  skin: C.skin, hair: C.hair, browColor: [0.50, 0.48, 0.46], lips: [0.72, 0.42, 0.35], iris: [0.12, 0.09, 0.07], jaw: 0.96, wide: 1.02, nose: 0.86, short: 0.86, taper: 0.09, soft: 0.6, eyeOpen: 0.76, eyeSize: 0.98, eyeTilt: -0.0020, browTilt: -0.0020, brow: 0.7, cheek: 1.7,
  stubble: 0, tired: 0.8, wrinkles: 1.35, blush: 1.4, lash: 0.7, neck: 0.80,
});
const R = robe({ bulk: 0.92, belly: 0.014, low: 1.34 });

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.robe);
    mb.paint(MAT.SKIN, C.skin).surface(10, 5, (u, v) => { const x = lerp(-0.050, 0.050, u), y = lerp(1.385 + Math.abs(x) * 0.8, 1.462, v); return [x, y, R.front(x, y) + 0.003]; });
    lapels(mb, R, C.under, shade(C.robe, 0.45), { high: true, width: 0.042, extra: C.vest });
    // Rows of white running stitches: ten winters of evenings beside the lamp.
    for (let j = 0; j < 9; j++) for (let i = 0; i < 38; i++) {
      const a = (i / 38) * Math.PI * 2 + (j % 2) * 0.08, y = 1.135 + j * 0.030; if (Math.cos(a) > 0.75 && y > 1.15 + Math.abs(a > 3 ? a - 6.283 : a) * 0.28) continue;
      const q = (d, e) => R.on(a + d, y + e, R.folds(a + d, y + e) + 0.0016).p;
      mb.paint(MAT.CLOTH, C.stitch).beam(q(-0.028, 0), q(0.028, 0), 0.0011, 0.0011, 4).beam(q(0, -0.0055), q(0, 0.0055), 0.0011, 0.0011, 4);
    }
    // Quilted vest, worn thin and patched.
    haori(mb, R, C.vest, { trim: C.vestTrim, gap: 0.70, lift: 0.024, tint: (a, y, c) => shade(c, 0.86 + 0.16 * Math.abs(Math.sin(y * 105)) + 0.16 * noise2(a * 6, y * 30)) });
    const V = { on: (a, y, l) => R.on(a, y, l + 0.026), folds: (a, y) => R.folds(a + 0.7, y) * 0.8 };
    mend(mb, V, 1.35, 1.235, 0.36, 0.070, [0.20, 0.26, 0.34], C.stitch); mend(mb, V, 3.55, 1.150, 0.46, 0.085, [0.46, 0.38, 0.22], C.stitch); mend(mb, V, -1.55, 1.120, 0.34, 0.060, [0.34, 0.16, 0.16], C.stitch);
    sash(mb, R, C.sash, { top: 1.085, bottom: 1.005, turns: 2, lift: 0.030 });
    // Apron ties, and the top of the apron over the sash.
    girdle(mb, R, 1.062, 0.0070, C.apron, 0.044);
    mb.paint(MAT.CLOTH, C.apron).surface(24, 8, (u, v) => R.on(lerp(-0.80, 0.80, u), lerp(0.990, 1.068, v), 0.048).p);
    mb.blob([0, 1.060, -0.205], 0.018, 0.016, 0.014, 0.2, 3, 9);
    for (const s of [-1, 1]) tube(mb, [[0, 1.060, -0.212], [s * 0.036, 1.078, -0.228], [s * 0.050, 1.054, -0.226], [s * 0.006, 1.056, -0.216]], [0.006, 0.006], { sides: 6 }), tube(mb, [[0, 1.056, -0.214], [s * 0.018, 0.990, -0.244], [s * 0.026, 0.920, -0.268]], [0.006, 0.008], { sides: 6 });
  },
  /** Persimmons from the orchard, drying on a string. */
  fruit(mb) {
    tube(mb.paint(MAT.CLOTH, C.lining), [[-0.150, 1.010, 0.172], [-0.176, 0.960, 0.205], [-0.180, 0.800, 0.212]], [0.0022, 0.0022], { sides: 5 });
    for (let i = 0; i < 4; i++) {
      const p = [-0.180 + (i % 2 ? 0.012 : -0.012), 0.935 - i * 0.042, 0.214];
      mb.paint(MAT.LACQUER, shade(C.fruit, 0.85 + (i % 3) * 0.12)).blob(p, 0.0185, 0.0165, 0.0185, 0.10, i + 1, 14);
      for (let j = 0; j < 4; j++) { const a = (j / 4) * Math.PI * 2 + i; mb.paint(MAT.CLOTH, C.leaf).blob(add(p, [Math.cos(a) * 0.0075, 0.0155, Math.sin(a) * 0.0075]), 0.0075, 0.0018, 0.0060, 0.1, j, 7); }
      mb.paint(MAT.WOOD, C.wood).beam(add(p, [0, 0.014, 0]), add(p, [0, 0.024, 0]), 0.0018, 0.0014, 5);
    }
  },
  head(mb) {
    buildFace(mb, F);
    const knot = [0, 1.668, -0.128];
    scalp(mb, F, hairline([1.674, 1.644, 1.592, 1.606, 1.515]), { gather: knot, thick: 0.008 });
    bun(mb, C.hair, [0, 1.628, -0.122], 0.030, { cord: C.cord });
    mb.paint(MAT.WOOD, C.wood).beam([-0.050, 1.640, -0.128], [0.052, 1.622, -0.124], 0.0032, 0.0026, 7).blob([0.054, 1.622, -0.124], 0.007, 0.007, 0.007, 0, 0, 8);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) lock(mb, C.hair, [[s * 0.060, 1.668, 0.040 - i * 0.020], [s * 0.080, 1.640, 0.040 - i * 0.020], [s * (0.084 + i * 0.003), 1.600 - i * 0.012, 0.036 - i * 0.018]], 0.0036, 0.9 + i * 0.1);
  },
  lids(mb) { buildLids(mb, F); },
  /** Her good scarf. */
  hat(mb) {
    mb.paint(MAT.CLOTH, C.scarf).blob([0, 1.622, -0.112], 0.056, 0.052, 0.052, 0.10, 2, 18);
    headscarf(mb, F, C.scarf, { pattern: (u, v, c) => { const i = Math.floor(v * 11), x = (u * 40 + (i % 2) * 0.5) % 1, y = (v * 11) % 1; return (x - 0.5) ** 2 + (y - 0.5) ** 2 < 0.045 ? C.stitch : c; } });
  },
  upperArm(mb, s) { upperSleeve(mb, s, C.robe, { bulk: 0.82 }); },
  foreArm(mb, s) { wideSleeve(mb, s, C.robe, C.lining, shade(C.robe, 0.5), { wide: 0.86, long: 0.98 }); mb.paint(MAT.SKIN, C.skin).cylinder(0.023, 0.029, -0.212, -0.05, 12); },
  fist(mb, s) { fist(mb, shade(C.skin, 0.94), s); },
  palm(mb, s) { openHand(mb, shade(C.skin, 0.94), s, 1.5); },
  shin(mb) { bareShin(mb, C.skin, { muscle: 0, top: -0.24 }); },
  foot(mb, s) { clog(mb, C.under, C.wood, C.cord, s, { mat: MAT.CLOTH }); },
  /** The lamp she has lit every night for ten years. It hangs from her left hand. */
  lamp(mb) {
    tube(mb.paint(MAT.METAL, C.iron), [[-0.062, -0.105, 0], [-0.052, -0.040, 0], [0, -0.004, 0], [0.052, -0.040, 0], [0.062, -0.105, 0]], [0.0034, 0.0034], { sides: 6 });
    mb.paint(MAT.WOOD, C.wood).cylinder(0.068, 0.068, -0.116, -0.102, 6).cylinder(0.072, 0.072, -0.262, -0.246, 6);
    mb.paint(MAT.FIRE, [0.95, 0.52, 0.17]).lathe([[0.052, -0.246], [0.056, -0.18], [0.050, -0.116]], 6);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); mb.paint(MAT.WOOD, shade(C.wood, 0.8)).beam([c * 0.063, -0.250, s * 0.063], [c * 0.060, -0.112, s * 0.060], 0.0042, 0.0042, 5); }
    for (const y of [-0.160, -0.205]) tube(mb.paint(MAT.WOOD, shade(C.wood, 0.8)), Array.from({ length: 13 }, (_, i) => { const a = (Math.round(i / 2) / 6 + (i % 2) * 0) * Math.PI * 2; return [Math.cos(a) * 0.0600, y, Math.sin(a) * 0.0600]; }), [0.0026, 0.0026], { sides: 5, segs: 36 });
    mb.paint(MAT.FIRE, [2.2, 1.5, 0.7]).blob([0, -0.190, 0], 0.012, 0.024, 0.012, 0.1, 1, 8);
  },
};

export default {
  id: 'fumi', name: 'Akiyama Fumi', role: "Toma's mother, 70", scale: 0.885, head: 1.07, shoulders: 0.84,
  about: 'Small, sharp and stubborn. She has put a lamp in the window every night for ten years, and she knew the truth the whole time.',
  parts, weapon: null, fitted: true, reveal: 'Take off the scarf', holdL: true,
  dangles: { fruit: [[-0.150, 1.010, 0.172], -0.75, 0.10] },
  gear: [{ mesh: 'lamp', on: 'holdL' }],
  rest: { L: [0.200, 1.120, 0.330], R: [-0.150, 1.075, 0.235], palmR: [0.7, 0.2, -0.7], head: [-0.03, 0, 0], hold: 0.8 }, gait: { tight: 0.70, stride: 0.72, stoop: 0.17 },
  moves: {
    ...KNEEL,
    raise: { calm: true, time: 3.6, cancel: 3.0, blend: 0.3, legs: true, pace: 0.4, keys: [k(0, {}), k(0.7, { L: [0.170, 1.560, 0.400], body: [-0.10, 0.10, 0], head: [-0.05, 0.10, 0], R: [-0.10, 1.20, 0.26] }), k(1.5, { L: [0.250, 1.570, 0.370], body: [-0.10, 0.28, 0], head: [-0.05, 0.25, 0], R: [-0.10, 1.20, 0.26] }), k(2.5, { L: [0.090, 1.570, 0.400], body: [-0.10, -0.20, 0], head: [-0.05, -0.15, 0], R: [-0.10, 1.20, 0.26] }), k(3.6, {})] },
    scold: { calm: true, time: 2.2, cancel: 1.8, blend: 0.18, legs: true, pace: 0.3, keys: [k(0, {}), ...[0.35, 0.55, 0.75, 0.95, 1.15, 1.35].map((t, i) => k(t, { R: [-0.150, 1.400 + (i % 2) * 0.050, 0.360], palmR: [0.95, 0, 0.2], fingers: [0.75], head: [0.04 + (i % 2) * 0.09, 0, 0.03], body: [0.05 + (i % 2) * 0.03, 0.10, 0] })), k(1.7, { R: [-0.150, 1.300, 0.330], palmR: [0.95, 0, 0.2], fingers: [0.4] }), k(2.2, {})] },
  },
  signature: { 'Raise the lamp': 'raise', Scold: 'scold' },
  cloth: [
    skirt({ waist: [1.02, 0.188], hem: [0.155, 0.255], rows: 9, legs: 0.58, pleat: 0.010, color: (u, v) => { const y = v * 17, x = u * 46 + (Math.floor(y) % 2) * 0.5; return v > 0.955 ? C.vestTrim : Math.abs(u - 0.262) < 0.010 ? shade(C.robe, 0.45) : shade(C.robe, 0.88 + 0.22 * noise2(u * 24, v * 5)); }, folds: (u, v) => 0.0055 * Math.min(1, v * 2) * Math.sin(u * 88 + Math.sin(u * 15) * 2) }),
    strip({ cols: 9, rows: 9, shape: 'long', hang: 'hips', sail: 0.3, legs: 0.82, radius: 0.030, hold: (j) => [0.06, 0.04 + 0.025 * j], rest: (i, t) => { const a = lerp(-0.80, 0.80, i / 8), q = lerp(0.244, 0.350, t); return [Math.sin(a) * q * 0.94, 1.005 - t * 0.56, Math.cos(a) * q * 0.96]; }, color: (u, v) => (v > 0.95 || u < 0.03 || u > 0.97 ? shade(C.apron, 0.72) : mix(shade(C.apron, 0.9 + 0.2 * noise2(u * 14, v * 7)), [0.42, 0.30, 0.18], 0.5 * Math.max(0, noise2(u * 5 + 3, v * 4) - 0.55) * 2)), folds: (u, v) => 0.004 * v * Math.sin(u * 40) }),
  ],
};
