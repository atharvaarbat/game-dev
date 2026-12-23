import { MAT } from '../../engine/materials.js';
import { add, lerp, mul, noise2, rotX, rotY, rotZ, translation } from '../../engine/math.js';
import { blade, buildFace, buildLids, face, fist, grip, guard, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { SAYA, k } from '../moves.js';
import { beard, disc, hairline, hakama, haori, lapels, lock, moustache, robe, robeCloth, sash, upperSleeve, wideSleeve } from '../wardrobe.js';

const C = {
  robe: [0.46, 0.47, 0.48], haori: [0.060, 0.062, 0.078], lining: [0.30, 0.31, 0.34], trim: [0.022, 0.022, 0.030], under: [0.92, 0.91, 0.88], hakama: [0.235, 0.240, 0.265], sash: [0.10, 0.10, 0.12], mon: [0.84, 0.83, 0.80],
  skin: [0.86, 0.62, 0.48], hair: [0.300, 0.295, 0.300], cord: [0.84, 0.82, 0.78], paper: [0.84, 0.78, 0.64], cover: [0.11, 0.13, 0.20], bead: [0.12, 0.055, 0.045], saya: [0.030, 0.030, 0.036], iron: [0.20, 0.20, 0.22], silver: [0.80, 0.80, 0.84], steel: [1.5, 1.5, 1.55],
};
const F = face({
  skin: C.skin, hair: C.hair, browColor: [0.24, 0.235, 0.24], iris: [0.10, 0.10, 0.11], lips: [0.66, 0.40, 0.34], jaw: 0.95, wide: 0.97, nose: 1.04, eyeOpen: 0.76, eyeTilt: 0.0004, browTilt: 0.0006, brow: 0.95, cheek: 1.5, stubble: 0.12, tired: 0.65, wrinkles: 0.80, blush: 0.4, neck: 0.95,
});
const R = robe({ bulk: 0.97, low: 1.32 });
/** The Regent's crest: a paulownia reduced to three leaves and a circle. */
const crest = (mb, S, x, y, r) => { disc(mb, S, x, y, r * 0.86, r, 0.003, C.mon); for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) { disc(mb, S, x + Math.cos(a) * r * 0.40, y + Math.sin(a) * r * 0.40, 0, r * 0.26, 0.003, C.mon, MAT.CLOTH, 14); disc(mb, S, x + Math.cos(a) * r * 0.60, y + Math.sin(a) * r * 0.60, 0, r * 0.14, 0.003, C.mon, MAT.CLOTH, 10); } };

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.robe);
    lapels(mb, R, C.under, shade(C.robe, 0.72), { high: true, width: 0.044, extra: C.under });
    sash(mb, R, C.sash, { top: 1.090, bottom: 1.005, turns: 1, lift: 0.015, tint: (a, v, c) => (Math.abs(v - 0.3) < 0.05 || Math.abs(v - 0.7) < 0.05 ? shade(c, 2.2) : c) });
    // Front ties of the trousers, squared and exact.
    mb.paint(MAT.CLOTH, C.hakama).box(0, 1.032, R.front(0, 1.03) + 0.026, 0.080, 0.022, 0.014).box(0, 1.032, R.front(0, 1.03) + 0.030, 0.020, 0.062, 0.014);
    const H = (a, y) => 0.022 + R.folds(a + 0.7, y) * 0.8;
    haori(mb, R, C.haori, { trim: C.trim, gap: 0.46, lift: 0.022 });
    crest(mb, (x, y, l) => { const a = Math.PI - x / 0.175; return R.on(a, y, l + H(a, y)).p; }, 0, 1.372, 0.021);
    for (const s of [-1, 1]) crest(mb, (x, y, l) => { const a = x / 0.175; return R.on(a, y, l + H(a < 0 ? a + Math.PI * 2 : a, y)).p; }, s * 0.150, 1.330, 0.0145);
    // Coat cord with a white tassel, tied so that both ends are the same length.
    const z = (y) => R.front(0, y) + 0.034;
    for (const s of [-1, 1]) { tube(mb.paint(MAT.CLOTH, C.cord), [R.on(s * 0.52, 1.225, 0.032).p, [s * 0.040, 1.206, z(1.206)], [0, 1.200, z(1.2)]], [0.0044, 0.0044], { sides: 7 }); tube(mb, [[0, 1.200, z(1.2)], [s * 0.009, 1.176, z(1.176)], [s * 0.011, 1.150, z(1.15)]], [0.0040, 0.0040], { sides: 7 }); for (let i = 0; i < 7; i++) mb.beam([s * 0.011, 1.152, z(1.15)], [s * 0.011 + (i - 3) * 0.0016, 1.118, z(1.12) + Math.cos(i) * 0.002], 0.0018, 0.0014, 4); }
    mb.blob([0, 1.200, z(1.2) + 0.003], 0.0095, 0.0085, 0.0075, 0.1, 1, 9);
  },
  sayas(mb) {
    const mid = mix(SAYA.mouth, SAYA.end, 0.5); mid[1] += 0.018;
    const at = (t) => mix(mix(SAYA.mouth, mid, t), mix(mid, SAYA.end, t), t);
    tube(mb.paint(MAT.LACQUER, C.saya), [at(0), at(0.25), at(0.5), at(0.75), at(1)], [0.0184, 0.0156], { sides: 14, segs: 26, flat: 1.35 });
    for (const [a, b] of [[0, 0.02], [0.975, 1]]) tube(mb.paint(MAT.METAL, C.silver), [at(a), at((a + b) / 2), at(b)], [0.0200, 0.0200], { sides: 14, segs: 4, flat: 1.35 });
    for (let i = 0; i < 6; i++) { const t = 0.15 + i * 0.0135; tube(mb.paint(MAT.CLOTH, C.cord), [at(t), at(t + 0.005), at(t + 0.010)], [0.0214, 0.0214], { sides: 12, segs: 3, flat: 1.35 }); }
  },
  head(mb) {
    buildFace(mb, F);
    const knot = [0, 1.712, -0.086];
    scalp(mb, F, hairline([1.684, 1.655, 1.592, 1.606, 1.512]), { gather: knot, thick: 0.0065 });
    // Every hair in place: a folded topknot bound with white cord.
    for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.0032; lock(mb, C.hair, [add(knot, [x * 0.6, 0, -0.012]), add(knot, [x, 0.022, -0.020]), add(knot, [x, 0.030, 0.014]), add(knot, [x, 0.023, 0.052])], 0.0068, 0.85 + (i % 3) * 0.16, 0.8); }
    for (const z of [-0.004, 0.003]) mb.at(mul(translation(0, knot[1] + 0.016, knot[2] + z), rotX(1.45)), () => mb.paint(MAT.CLOTH, C.cord).lathe([[0.012, -0.003], [0.0155, 0], [0.012, 0.003]], 12, 1.2));
    beard(mb, F, C.hair, { len: 0.034, n: 60, full: 0.16, point: 0.6, r: 0.0024 });
    moustache(mb, F, C.hair, { len: 0.020, droop: 0.55, n: 12, r: 0.0020 });
  },
  lids(mb) { buildLids(mb, F); },
  upperArm(mb, s) { upperSleeve(mb, s, C.haori, { bulk: 0.98 }); },
  foreArm(mb, s) {
    wideSleeve(mb, s, C.haori, C.lining, C.trim, { wide: 1.30, long: 1.12 });
    wideSleeve(mb, s, C.robe, C.under, shade(C.robe, 0.7), { wide: 0.80, long: 1.16 });
    mb.paint(MAT.SKIN, C.skin).cylinder(0.026, 0.032, -0.212, -0.05, 12);
    // Prayer beads, one for each day since the fire, or so he says.
    if (s > 0) for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; mb.paint(MAT.LACQUER, i ? C.bead : C.silver).blob([Math.cos(a) * 0.036, -0.196 + 0.004 * Math.sin(a), Math.sin(a) * 0.036], 0.0062, 0.0062, 0.0062, 0, 0, 8); }
  },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) { openHand(mb, C.skin, s, 1.1); },
  thigh(mb) { hakama(mb, C.hakama, 'thigh', { wide: 1.04 }); },
  shin(mb) { hakama(mb, C.hakama, 'shin', { wide: 1.04, dust: 0 }); },
  foot(mb, s) { sandalFoot(mb, { sock: C.under, straw: [0.50, 0.40, 0.27], cord: C.under }, s); },
  hilt(mb) { grip(mb, -0.056, 0.190, { cord: C.saya, gold: C.silver, r: 0.0140 }); guard(mb, -0.066, { iron: C.iron, gold: C.silver }); },
  blade(mb) { mb.paint(MAT.METAL, C.silver).box(0, -0.082, 0, 0.0110, 0.026, 0.0350); blade(mb, -0.092, 0.963, 0.085, C.steel); },
  /** The book with three thousand names. He reads it every night. */
  book(mb) {
    mb.at(mul(translation(-0.030, -0.092, 0.004), rotZ(0.06), rotY(0.05)), () => {
      mb.paint(MAT.PLASTER, C.paper).box(0, 0, 0, 0.028, 0.215, 0.150);
      for (const s of [-1, 1]) mb.paint(MAT.CLOTH, C.cover).box(s * 0.0155, 0, 0, 0.004, 0.222, 0.156);
      for (let i = 0; i < 9; i++) mb.paint(MAT.PLASTER, shade(C.paper, i % 2 ? 0.80 : 1.05)).box((i - 4) * 0.0029, 0, 0.0752, 0.0014, 0.213, 0.0012);
      for (let i = 0; i < 5; i++) mb.paint(MAT.CLOTH, C.cord).box(0, -0.090 + i * 0.045, -0.066, 0.0365, 0.0022, 0.0022).box(0.0180, -0.090 + i * 0.045, -0.072, 0.0014, 0.0022, 0.014);
      mb.paint(MAT.PLASTER, C.mon).box(-0.0180, 0.045, 0.044, 0.0010, 0.100, 0.028);
      for (let i = 0; i < 4; i++) mb.paint(MAT.CLOTH, C.trim).box(-0.0187, 0.080 - i * 0.022, 0.044, 0.0008, 0.0022, 0.016).box(-0.0187, 0.074 - i * 0.022, 0.044, 0.0008, 0.0110, 0.0022);
    });
  },
};

export default {
  id: 'shigemori', name: 'Shigemori Daigo', role: 'The Regent, 58', scale: 1.01,
  about: 'Soft voice, plain clothes, never angry. He gave a city to the enemy to end a war, and he can tell you the exact number of people it cost.',
  parts, weapon: { kind: 'sword' },
  gear: [{ mesh: 'book', on: 'handL', when: 'stowed' }],
  rest: { L: [0.140, 1.095, 0.275], palmL: [-0.95, 0.1, -0.2], R: [-0.130, 1.045, -0.190], palmR: [0.2, 0, 1], body: [-0.045, 0, 0], head: [0.02, 0, 0], hold: 0.75 }, gait: { stride: 0.84 },
  moves: {
    read: { calm: true, time: 5.4, cancel: 4.8, blend: 0.4, legs: true, pace: 0.25, keys: [k(0, {}), k(0.8, { L: [0.075, 1.250, 0.300], palmL: [-0.55, 0.45, -0.7], R: [-0.090, 1.190, 0.300], palmR: [0.6, 0.6, -0.5], head: [0.32, 0.04, 0] }), k(2.2, { L: [0.075, 1.255, 0.300], palmL: [-0.55, 0.45, -0.7], R: [0.000, 1.260, 0.330], palmR: [0.8, 0, -0.6], head: [0.35, -0.03, 0] }), k(2.7, { L: [0.075, 1.255, 0.300], palmL: [-0.55, 0.45, -0.7], R: [-0.110, 1.215, 0.310], palmR: [0.6, 0.6, -0.5], head: [0.34, 0.03, 0] }), k(4.2, { L: [0.075, 1.250, 0.300], palmL: [-0.55, 0.45, -0.7], R: [-0.090, 1.190, 0.300], palmR: [0.6, 0.6, -0.5], head: [0.02, 0, 0] }), k(5.4, {})] },
    dismiss: { calm: true, time: 1.8, cancel: 1.4, blend: 0.25, legs: true, pace: 0.4, keys: [k(0, {}), k(0.50, { R: [-0.120, 1.260, 0.330], palmR: [0.7, 0.2, 0.6], head: [0.04, 0.10, 0] }), k(0.80, { R: [-0.330, 1.240, 0.330], palmR: [0.1, -0.7, 0.7], head: [0.02, 0.26, 0] }), k(1.15, { R: [-0.340, 1.230, 0.320], palmR: [0.1, -0.7, 0.7], head: [0.02, 0.30, 0] }), k(1.8, {})] },
  },
  signature: { 'Read the names': 'read', Dismiss: 'dismiss' },
  cloth: [
    skirt({ waist: [1.0, 0.180], hem: [0.80, 0.225], pleat: 0.004, color: () => C.hakama, folds: (u, v) => 0.006 * v * Math.sin(u * 150) }),
    strip({ cols: 16, rows: 9, shape: 'coat', hang: 'hips', sail: 0.35, legs: 1.05, radius: 0.062, hold: (j) => [0.06, 0.04 + 0.03 * j], rest: (i, t) => { const a = lerp(0.50, Math.PI * 2 - 0.50, i / 15), r = lerp(0.206, 0.370, t); return [Math.sin(a) * r, 1.0 - t * 0.52, Math.cos(a) * r * 0.90]; },
      color: (u, v) => (v > 0.95 || u < 0.025 || u > 0.975 ? C.trim : shade(C.haori, 0.88 + 0.24 * noise2(u * 22, v * 5))), folds: (u, v) => 0.006 * v * Math.sin(u * 74 + Math.sin(u * 13) * 2) }),
  ],
};
