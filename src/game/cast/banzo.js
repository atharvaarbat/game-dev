import { MAT } from '../../engine/materials.js';
import { add, lerp, mul, noise2, rotX, rotZ, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { k } from '../moves.js';
import { backSpot, bareShin, beard, clog, disc, girdle, hairline, haori, hangAt, lapels, lock, mend, moustache, openChest, robe, robeCloth, roll, sash, upperSleeve, wideSleeve } from '../wardrobe.js';

const C = {
  robe: [0.50, 0.46, 0.38], haori: [0.235, 0.115, 0.150], lining: [0.42, 0.30, 0.16], trim: [0.13, 0.065, 0.085], under: [0.70, 0.64, 0.52], sash: [0.17, 0.19, 0.15],
  skin: [0.88, 0.56, 0.42], hair: [0.40, 0.38, 0.36], wood: [0.36, 0.21, 0.11], paper: [0.82, 0.76, 0.60], ink: [0.03, 0.03, 0.045], clay: [0.40, 0.27, 0.18], glaze: [0.13, 0.15, 0.13], cord: [0.60, 0.42, 0.16], brass: [0.90, 0.64, 0.28],
};
const F = face({
  skin: C.skin, hair: C.hair, browColor: [0.36, 0.34, 0.32], lips: [0.76, 0.40, 0.33], iris: [0.13, 0.11, 0.09], jaw: 1.10, wide: 1.07, nose: 1.38, eyeOpen: 0.74, eyeTilt: -0.0024, browTilt: -0.0046, brow: 1.35, cheek: 1.5,
  stubble: 0.35, tired: 1, wrinkles: 0.95, blush: 1.5, white: [0.72, 0.60, 0.54], neck: 1.10,
  // The nose of a man who likes his sake.
  tint: (x, y, a, c) => (Math.cos(a) > 0 ? mix(c, [0.86, 0.30, 0.24], 0.55 * Math.exp(-((x / 0.014) ** 2) - (((y - 1.566) / 0.013) ** 2)) + 0.22 * Math.exp(-(((Math.abs(x) - 0.038) / 0.017) ** 2) - (((y - 1.572) / 0.012) ** 2))) : c),
});
const R = robe({ bulk: 1.05, belly: 0.052 });

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.robe, { dirt: 1 });
    openChest(mb, R, C.skin, 1.235);
    for (let i = 0; i < 16; i++) { const x = Math.sin(i * 4.1) * 0.030, y = 1.335 + (i % 5) * 0.017, z = R.front(x, y) + 0.007; lock(mb, C.hair, [[x, y, z], [x + 0.004, y - 0.010, z + 0.006], [x + 0.001, y - 0.022, z + 0.004]], 0.0014, 0.9); }
    lapels(mb, R, C.under, shade(C.robe, 0.55));
    // Stains: sake, soy sauce, ink.
    for (const [a, y, r, c] of [[0.42, 1.150, 0.026, [0.30, 0.22, 0.13]], [0.30, 1.180, 0.013, [0.30, 0.22, 0.13]], [-0.34, 1.205, 0.012, C.ink], [-0.28, 1.186, 0.007, C.ink], [-0.40, 1.180, 0.005, C.ink]])
      disc(mb, (x, h, l) => R.on(a + x / 0.18, y + h, l + R.folds(a + x / 0.18, y + h)).p, 0, 0, 0, r, 0.0022, c);
    sash(mb, R, C.sash, { top: 1.055, bottom: 0.985, turns: 2 });
    girdle(mb, R, 1.018, 0.0058, C.cord, 0.022);
    haori(mb, R, C.haori, { trim: C.trim, gap: 0.62, tint: (a, y, c) => mix(c, [0.34, 0.24, 0.18], 0.35 * noise2(a * 4, y * 14)) });
    // Cord that should hold the coat shut, tied in a hurry.
    for (const s of [-1, 1]) tube(mb.paint(MAT.CLOTH, C.cord), [R.on(s * 0.66, 1.235, 0.028).p, R.on(s * 0.34, 1.205, 0.030).p, [s * 0.012, 1.190, R.front(0, 1.19) + 0.030]], [0.0042, 0.0042], { sides: 6 });
    mb.blob([0, 1.188, R.front(0, 1.188) + 0.032], 0.013, 0.012, 0.010, 0.2, 1, 9);
    // His private mark, on the back where a crest should be: a very small crow.
    const S = backSpot(R, 0.022), f = (x, y, l) => S(x, y, l + R.folds(Math.PI - x / 0.175 + 0.7, y) * 0.8);
    disc(mb, f, 0, 1.372, 0, 0.024, 0.003, C.under);
    disc(mb, f, -0.002, 1.370, 0, 0.0095, 0.0045, C.ink); disc(mb, f, 0.008, 1.379, 0, 0.0058, 0.0048, C.ink);
    mb.paint(MAT.CLOTH, C.ink).tri(f(0.012, 1.381, 0.0052), f(0.020, 1.377, 0.0052), f(0.012, 1.376, 0.0052));
    mb.tri(f(-0.008, 1.374, 0.0052), f(-0.021, 1.362, 0.0052), f(-0.004, 1.364, 0.0052));
    mend(mb, { on: (a, y, l) => R.on(a, y, l + 0.021), folds: (a, y) => R.folds(a + 0.7, y) * 0.8 }, -2.35, 1.18, 0.36, 0.07, [0.30, 0.24, 0.30], C.under);
    // The tools of his trade: writing box on his back, papers under the lid, a roll of blank permits.
    mb.at(mul(translation(0.015, 1.215, -0.248), rotX(-0.06)), () => {
      mb.paint(MAT.WOOD, C.wood).box(0, 0, 0, 0.250, 0.180, 0.095);
      for (const x of [-0.112, 0.112]) mb.paint(MAT.METAL, C.brass).box(x, 0.078, 0, 0.026, 0.026, 0.099).box(x, -0.078, 0, 0.026, 0.026, 0.099);
      for (let i = 0; i < 3; i++) mb.paint(MAT.WOOD, shade(C.wood, 1.35)).box(0, 0.054 - i * 0.054, -0.0475, 0.205, 0.045, 0.004).paint(MAT.METAL, C.brass).blob([0, 0.054 - i * 0.054, -0.052], 0.006, 0.006, 0.005, 0, 0, 8);
      for (let i = 0; i < 5; i++) mb.paint(MAT.PLASTER, shade(C.paper, 0.85 + (i % 2) * 0.15)).box((i - 2) * 0.006, 0.0935 + i * 0.003, 0.004 - i * 0.002, 0.215 - i * 0.012, 0.0024, 0.085);
    });
    roll(mb, [-0.105, 1.335, -0.245], [0.150, 1.330, -0.250], 0.022, C.paper, C.cord);
    roll(mb, [-0.120, 1.352, -0.212], [0.090, 1.362, -0.216], 0.015, shade(C.paper, 0.85), C.sash);
    for (const s of [-1, 1]) tube(mb.paint(MAT.CLOTH, C.cord), [[s * 0.105, 1.300, -0.205], R.on(s * 2.2, 1.44, 0.040).p, R.on(s * 1.25, 1.435, 0.040).p, R.on(s * 0.86, 1.34, 0.034).p, R.on(s * 1.15, 1.18, 0.034).p, R.on(s * 1.9, 1.13, 0.034).p, [s * 0.105, 1.140, -0.205]], [0.0085, 0.0085], { sides: 6, segs: 40, flat: 0.5 });
  },
  /** Sake jug with the seller's mark. Its neck is where the gourd's would be. */
  gourd(mb) {
    mb.paint(MAT.LACQUER, C.clay).surface(28, 26, (u, v) => { const a = u * Math.PI * 2, y = lerp(-0.120, 0.100, v), r = v < 0.02 ? 0.045 * v / 0.02 : lerp(0.060, 0.066, Math.min(1, v * 3)) * (v < 0.55 ? 1 : 1 - ((v - 0.55) / 0.45) ** 1.3 * 0.80); return [Math.cos(a) * r, y, Math.sin(a) * r]; }, false, (u, v) => mix(shade(C.clay, 0.85 + 0.3 * noise2(u * 9, v * 9)), C.glaze, v > 0.50 + 0.09 * Math.sin(u * 19) + 0.05 * Math.sin(u * 41) ? 0.95 : 0));
    mb.paint(MAT.LACQUER, C.glaze).lathe([[0.012, 0.094], [0.019, 0.106], [0.012, 0.114]], 14);
    mb.paint(MAT.PLASTER, C.paper).surface(8, 6, (u, v) => { const a = lerp(-0.5, 0.5, u); return [Math.sin(a) * 0.0675, lerp(-0.085, -0.015, v), Math.cos(a) * 0.0675]; });
    mb.paint(MAT.CLOTH, C.ink).beam([-0.016, -0.034, 0.0685], [0.016, -0.034, 0.0685], 0.003, 0.003, 4).beam([0, -0.022, 0.069], [0, -0.078, 0.069], 0.003, 0.0025, 4).beam([-0.001, -0.052, 0.069], [0.019, -0.072, 0.0675], 0.0028, 0.001, 4).beam([-0.001, -0.052, 0.069], [-0.019, -0.070, 0.0675], 0.0028, 0.001, 4);
    for (const y of [0.060, 0.067]) mb.at(translation(0, y, 0), () => mb.paint(MAT.CLOTH, C.cord).lathe([[0.026, -0.004], [0.032, 0], [0.026, 0.004]], 16));
    tube(mb, [[0.022, 0.064, 0], [0.036, 0.092, 0.006], [0.044, 0.130, 0.010]], [0.004, 0.004], { sides: 6 });
  },
  brush(mb) {
    mb.paint(MAT.BAMBOO, [0.62, 0.48, 0.22]).cylinder(0.0045, 0.0050, -0.105, 0.110, 8);
    mb.paint(MAT.CLOTH, [0.75, 0.70, 0.60]).lathe([[0.001, -0.142], [0.0060, -0.120], [0.0055, -0.104]], 9).paint(MAT.CLOTH, C.ink).lathe([[0.0005, -0.146], [0.0052, -0.126], [0.0058, -0.122]], 9);
  },
  sheet(mb) {
    mb.paint(MAT.PLASTER, C.paper).surface(10, 10, (u, v) => [lerp(-0.095, 0.095, u), lerp(0.150, -0.085, v), 0.010 + 0.020 * Math.sin(u * Math.PI) + 0.010 * v * v]);
    for (let c = 0; c < 5; c++) for (let i = 0; i < 7 - (c === 4 ? 4 : 0); i++) { const x = 0.066 - c * 0.030, y = 0.128 - i * 0.027, z = 0.0135 + 0.020 * Math.sin((x / 0.19 + 0.5) * Math.PI); mb.paint(MAT.CLOTH, C.ink).box(x, y, z, 0.013 - (i % 3) * 0.003, 0.0022, 0.001).box(x + 0.001, y - 0.007, z, 0.0022, 0.012, 0.001).box(x, y - 0.012, z, 0.010, 0.0020, 0.001); }
  },
  head(mb) {
    buildFace(mb, F);
    // Bald on top, with what is left combed into a hopeful little knot.
    const line = hairline([1.708, 1.700, 1.606, 1.606, 1.512]), knot = [0.006, 1.708, -0.070];
    scalp(mb, F, line, { gather: knot, thick: 0.005 });
    lock(mb, C.hair, [knot, add(knot, [0, 0.016, 0.002]), add(knot, [0.004, 0.022, 0.026]), add(knot, [0.010, 0.012, 0.052])], 0.0090, 1.1, 0.8);
    mb.at(translation(knot[0], knot[1] + 0.006, knot[2]), () => mb.paint(MAT.CLOTH, C.cord).lathe([[0.008, -0.004], [0.0115, 0], [0.008, 0.004]], 10));
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const a = s * lerp(1.35, 2.5, i / 8), p = F.skull.point(a, 1.60), o = [p[0] * 13, 0, p[2] * 10]; lock(mb, C.hair, [[p[0], 1.640, p[2]], [p[0] + o[0] * 0.010, 1.610, p[2] + o[2] * 0.010], [p[0] + o[0] * (0.020 + (i % 3) * 0.008), 1.570 - (i % 2) * 0.016, p[2] + o[2] * 0.016]], 0.0062, 0.8 + (i % 3) * 0.25, 0.5); }
    beard(mb, F, C.hair, { len: 0.085, n: 54, full: 0.55, point: 0.75, r: 0.0030 });
    moustache(mb, F, C.hair, { len: 0.040, droop: 0.75, n: 11 });
    // Reading glasses, mended with thread.
    for (const s of [-1, 1]) {
      const cx = s * 0.0315, cy = 1.5985;
      tube(mb.paint(MAT.METAL, C.brass), Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [cx + Math.cos(a) * 0.0205, cy + Math.sin(a) * 0.0185, 0.1105 - Math.abs(cx + Math.cos(a) * 0.0205) * 0.16]; }), [0.0015, 0.0015], { sides: 6, segs: 48 });
      tube(mb, [[s * 0.052, 1.602, 0.102], [s * 0.076, 1.604, 0.070], [s * 0.084, 1.604, 0.010], [s * 0.083, 1.594, -0.020]], [0.0014, 0.0014], { sides: 5 });
    }
    tube(mb, [[-0.011, 1.600, 0.1088], [0, 1.6045, 0.1125], [0.011, 1.600, 0.1088]], [0.0016, 0.0016], { sides: 5 });
    mb.paint(MAT.CLOTH, C.under).blob([0.053, 1.602, 0.102], 0.0036, 0.0036, 0.0036, 0.2, 1, 7);
    // A brush behind the ear.
    mb.at(hangAt([-0.088, 1.622, 0.000], [0.10, 0.16, 1], [0, 1, 0]), () => parts.brush(mb));
  },
  lids(mb) { buildLids(mb, F); },
  upperArm(mb, s) { upperSleeve(mb, s, C.haori, { bulk: 1.06, dirt: 0.5 }); },
  foreArm(mb, s) { wideSleeve(mb, s, C.haori, C.lining, C.trim, { wide: 1.22, long: 1.05 }); mb.paint(MAT.SKIN, C.skin).cylinder(0.028, 0.034, -0.212, -0.05, 12); },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) {
    openHand(mb, C.skin, s, 1.35);
    if (s < 0) for (const [x, y, z, r] of [[0.030, -0.150, 0.029, 0.0070], [0.020, -0.128, 0.028, 0.0085], [0.018, -0.088, 0.046, 0.0065]]) mb.paint(MAT.SKIN, [0.07, 0.07, 0.10]).blob([x, y, z], r, r, r * 1.1, 0.2, 1, 8);      // thirty years of ink
  },
  shin(mb) { bareShin(mb, C.skin, { muscle: 0.25, top: -0.14, tint: (u, v, c) => shade(c, 0.86 + 0.2 * noise2(u * 5, v * 7)) }); },
  foot(mb, s) { clog(mb, C.skin, C.wood, C.sash, s); },
};

const PAPER = { L: [0.090, 1.175, 0.300], palmL: [-0.5, 0.6, -0.6], fingers: [0.55] };
export default {
  id: 'banzo', name: 'Banzo', role: 'The drunk scribe, 61', scale: 0.98,
  about: 'Sells forged travel papers and bad poems. Funny, cowardly, generous. He was once the private scribe of the Regent, and he has not told them.',
  parts, weapon: null,
  dangles: { gourd: [[-0.185, 1.010, -0.080], -1.95, 0.12] }, gourdAt: mul(translation(-0.262, 0.885, -0.098), rotZ(-0.06)), sip: -0.055,
  gear: [{ mesh: 'sheet', on: 'handL', when: 'brush', at: mul(translation(-0.030, -0.100, 0), [0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]) }],
  rest: { R: [-0.190, 1.085, 0.215], palmR: [0.9, 0, -0.4], head: [0.02, 0, 0], hold: 0.2 },
  gait: { tight: 0.80, stride: 0.80, stoop: 0.05, sway: 0.9 },
  moves: {
    write: { calm: true, time: 4.4, cancel: 4.0, blend: 0.25, legs: true, pace: 0, on: [[0.45, 'take brush'], [3.9, 'drop brush']], keys: [
      k(0, { R: [-0.200, 1.500, 0.060], blade: [0, -1, 0.1] }), k(0.45, { R: [-0.170, 1.590, 0.050], blade: [0.1, -0.2, 1], head: [0, 0.1, 0.05] }),
      k(0.95, { R: [-0.020, 1.300, 0.330], blade: [0.2, -0.80, 0.30], head: [0.34, 0.04, 0], body: [0.06, 0.06, 0], ...PAPER }),
      ...[1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6, 2.8, 3.0].map((t, i) => k(t, { R: [0.010 - Math.floor(i / 5) * 0.03 + (i % 2) * 0.022, 1.315 - (i % 5) * 0.022, 0.330], blade: [0.2, -0.80, 0.30], head: [0.36, 0.05, 0], body: [0.06, 0.06, 0], ...PAPER })),
      k(3.4, { R: [-0.200, 1.380, 0.300], blade: [-0.2, 0.7, 0.5], head: [0.20, 0.10, 0.12], body: [-0.04, 0.02, 0], ...PAPER }), k(3.9, { R: [-0.170, 1.590, 0.050], blade: [0.1, -0.2, 1] }), k(4.4, {})] },
  },
  signature: { Write: 'write' },
  cloth: [
    skirt({ waist: [1.0, 0.200], hem: [0.235, 0.268], rows: 9, legs: 0.60, pleat: 0.012, color: (u, v) => (Math.abs(u - 0.262) < 0.012 ? shade(C.robe, 0.5) : mix(shade(C.robe, 0.86 + 0.24 * noise2(u * 30, v * 4)), [0.24, 0.18, 0.12], 0.55 * v * v)), folds: (u, v) => 0.006 * Math.min(1, v * 2) * Math.sin(u * 95 + Math.sin(u * 17) * 2) }),
    strip({ cols: 15, rows: 8, shape: 'coat', hang: 'hips', sail: 0.35, legs: 1.05, radius: 0.046, hold: (j) => [0.06, 0.05 + 0.03 * j], rest: (i, t) => { const a = lerp(0.72, Math.PI * 2 - 0.72, i / 14), r = lerp(0.222, 0.385, t); return [Math.sin(a) * r, 1.0 - t * 0.44, Math.cos(a) * r * 0.90]; },
      color: (u, v) => (v > 0.93 || u < 0.03 || u > 0.97 ? C.trim : mix(shade(C.haori, 0.85 + 0.3 * noise2(u * 26, v * 5)), [0.34, 0.24, 0.18], 0.4 * v * noise2(u * 9, v * 7))), folds: (u, v) => 0.006 * v * Math.sin(u * 70 + Math.sin(u * 13) * 2) }),
  ],
};
