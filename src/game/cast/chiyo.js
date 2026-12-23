import { MAT } from '../../engine/materials.js';
import { add, lerp, mul, noise2, normalize, rotX, rotZ, scale, sub, transformPoint, translation } from '../../engine/math.js';
import { band, buildFace, buildLids, curve, face, fist, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt } from '../garments.js';
import { k } from '../moves.js';
import { bow as ribbon, bracer, gaiters, girdle, hairline, hakama, hangAt, lapels, lock, ponytail, robe, robeCloth, rolledSleeve, sash, upperSleeve } from '../wardrobe.js';

const C = {
  robe: [0.085, 0.235, 0.165], lining: [0.62, 0.50, 0.26], trim: [0.035, 0.085, 0.070], under: [0.90, 0.86, 0.76], hakama: [0.115, 0.115, 0.150], sash: [0.50, 0.38, 0.15],
  lacquer: [0.055, 0.050, 0.062], gold: [0.95, 0.70, 0.30], cord: [0.86, 0.80, 0.66], leather: [0.34, 0.19, 0.10], skin: [0.92, 0.64, 0.48], hair: [0.048, 0.036, 0.040],
  sock: [0.13, 0.13, 0.17], straw: [0.62, 0.48, 0.28], wraps: [0.10, 0.17, 0.14], bow: [0.20, 0.075, 0.045], rattan: [0.76, 0.60, 0.34], feather: [0.86, 0.84, 0.80], shaft: [0.60, 0.44, 0.22], pale: [0.70, 0.52, 0.32],
};
const F = face({
  skin: C.skin, hair: C.hair, iris: [0.17, 0.10, 0.05], lips: [0.76, 0.34, 0.30], jaw: 0.90, wide: 0.965, nose: 0.66, eyeOpen: 0.98, eyeSize: 1.24, irisSize: 1.08, eyeTilt: 0.0034, brow: 0.78, browTilt: 0.0066, cheek: 1.0,
  short: 0.87, taper: 0.15, soft: 0.85, full: 1.25,
  stubble: 0, tired: 0.18, blush: 0.9, lash: 1.75, neck: 0.84, white: [0.74, 0.71, 0.68],
});
const R = robe({ bulk: 0.90, waist: 0.92, bust: 0.016, low: 1.30 });

/** An arrow along -Y from its nock at the origin. */
function arrow(mb, len = 0.86) {
  mb.paint(MAT.WOOD, C.shaft).cylinder(0.0036, 0.0036, -len, 0, 7);
  mb.paint(MAT.METAL, [0.9, 0.9, 0.95]).lathe([[0.0005, -len - 0.050], [0.0065, -len - 0.018], [0.0035, -len]], 6);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5, c = Math.cos(a), s = Math.sin(a), q = (r, y) => [c * r, y, s * r]; mb.paint(MAT.PLASTER, shade(C.feather, i ? 1 : 0.55)).quad(q(0.003, -0.012), q(0.017, -0.004), q(0.015, -0.110), q(0.003, -0.128)); }
  mb.paint(MAT.CLOTH, C.trim).cylinder(0.0046, 0.0046, -0.140, -0.128, 7).cylinder(0.0048, 0.0044, -0.012, 0.002, 7);
}
/** The bow's curve: long above the hand, short below, as mounted archers made them. z is away from the archer. */
const LIMB = curve([[0, -0.72, -0.165], [0, -0.60, -0.070], [0, -0.36, 0.040], [0, 0, 0.0], [0, 0.42, 0.075], [0, 0.86, 0.010], [0, 1.12, -0.110], [0, 1.22, -0.205]]);
const TIPS = [LIMB(0.02), LIMB(0.98)];

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.robe, { dirt: 0.25 });
    mb.paint(MAT.SKIN, C.skin).surface(12, 6, (u, v) => { const x = lerp(-0.056, 0.056, u), y = lerp(1.375 + Math.abs(x) * 0.8, 1.462, v); return [x, y, R.front(x, y) + 0.003]; });
    lapels(mb, R, C.under, C.trim, { high: true, width: 0.040, extra: C.sash });
    // Lacquered chest guard, so the string cannot catch. Her father's crest is on it: a wall of seven stones.
    const guard = (a, y, l) => R.on(a, y, 0.020 + l).p, a0 = -0.42, a1 = 1.34, edge = (u) => 0.012 * Math.sin(u * Math.PI);
    mb.paint(MAT.LACQUER, C.lacquer).surface(30, 14, (u, v) => guard(lerp(a0, a1, u), lerp(1.150 - edge(u), 1.352 + edge(u) * 0.6 - 0.045 * Math.max(0, 0.35 - u), v), 0.006 * Math.sin(v * Math.PI) ** 0.5 * Math.sin(u * Math.PI) ** 0.3));
    const rim = Array.from({ length: 41 }, (_, i) => { const t = (i / 40) * 4, e = Math.floor(t) % 4, f = t % 1, [u, v] = [[f, 0], [1, f], [1 - f, 1], [0, 1 - f]][e]; return guard(lerp(a0, a1, u), lerp(1.150 - edge(u), 1.352 + edge(u) * 0.6 - 0.045 * Math.max(0, 0.35 - u), v), 0.002); });
    tube(mb.paint(MAT.METAL, C.gold), rim, [0.0046, 0.0046], { sides: 6, segs: 120 });
    for (let j = 0; j < 3; j++) for (let i = 0; i < (j === 1 ? 3 : 2); i++) { const x = (i - (j === 1 ? 1 : 0.5)) * 0.31 + 0.46, y = 1.276 - j * 0.027; mb.paint(MAT.METAL, C.gold).surface(6, 3, (u, v) => guard(x + (u - 0.5) * 0.27, y + (v - 0.5) * 0.021, 0.0085)); }
    // White cords that hold her sleeves back, crossed behind, and the ties of the guard.
    const cordOver = (pts, r = 0.0072, c = C.cord) => tube(mb.paint(MAT.CLOTH, c), pts.map(([a, y, l = 0.012]) => R.on(a, y, l).p), [r, r], { sides: 6, segs: pts.length * 7 });
    cordOver([[1.02, 1.12, 0.018], [1.32, 1.25, 0.030], [1.42, 1.38, 0.022], [1.9, 1.445, 0.016], [2.6, 1.38], [3.4, 1.27], [4.3, 1.15], [4.75, 1.10, 0.018]]);
    cordOver([[-1.02, 1.12, 0.018], [-1.32, 1.25], [-1.42, 1.38], [-1.9, 1.445, 0.016], [-2.6, 1.38, 0.018], [-3.4, 1.27, 0.018], [-4.3, 1.15], [-4.75, 1.10, 0.018]]);
    cordOver([[-0.40, 1.335, 0.024], [-0.85, 1.400, 0.020], [-1.7, 1.445, 0.016], [-3.0, 1.36, 0.014], [-4.2, 1.27, 0.018], [-4.92, 1.25, 0.024]], 0.0048, C.leather);
    sash(mb, R, C.sash, { top: 1.098, bottom: 1.000, turns: 1, lift: 0.016, tint: (a, v, c) => ((Math.sin(a * 26) * Math.sin(v * 9.5) > 0.25) ? shade(c, 0.62) : c) });
    girdle(mb, R, 1.050, 0.0056, C.trim, 0.025);
    ribbon(mb, [0, 1.050, -0.176], C.sash, { size: 0.80, tail: 1.1, tip: C.trim });
    // Quiver, slung low on the right so she can reach it without looking.
    const low = [-0.165, 0.985, -0.215], up = [0.060, 1.445, -0.230];
    mb.paint(MAT.LACQUER, C.lacquer).beam(low, up, 0.046, 0.054, 20);
    for (const [t, w] of [[0.02, 0.05], [0.52, 0.03], [0.95, 0.05]]) mb.paint(MAT.LACQUER, C.leather).beam(mix(low, up, t), mix(low, up, t + w), 0.0475 + t * 0.009, 0.0480 + t * 0.009, 20);
    for (const t of [0.07, 0.94]) mb.paint(MAT.METAL, C.gold).beam(mix(low, up, t), mix(low, up, t + 0.008), 0.0500 + t * 0.008, 0.0500 + t * 0.008, 20);
    const d = normalize(sub(up, low));
    for (let i = 0; i < 11; i++) { const a = i * 2.4, q = 0.036 * Math.sqrt((i + 0.4) / 11), nock = add(up, [Math.cos(a) * q, 0.185 + 0.035 * noise2(i, 7), Math.sin(a) * q - 0.012 + d[2] * 0.1]); nock[0] += d[0] * 0.19; mb.at(hangAt(nock, sub(low, up), [Math.cos(i), 0, Math.sin(i)]), () => arrow(mb, 0.30)); }
    tube(mb.paint(MAT.CLOTH, C.leather), [mix(low, up, 0.9), R.on(2.5, 1.440, 0.026).p, R.on(1.95, 1.462, 0.024).p, R.on(1.25, 1.425, 0.030).p, R.on(0.7, 1.31, 0.034).p, R.on(-0.1, 1.17, 0.034).p, R.on(-0.95, 1.075, 0.034).p, R.on(-1.9, 1.00, 0.040).p, mix(low, up, 0.06)], [0.0098, 0.0098], { sides: 6, segs: 60, flat: 0.42 });
  },
  /** The little horse her father was carving on the night he died. */
  horse(mb) {
    mb.at(mul(translation(0.150, 0.905, 0.170), rotZ(0.05)), () => {
      mb.paint(MAT.WOOD, C.pale).blob([0, 0, 0], 0.013, 0.015, 0.030, 0.1, 1, 12).blob([0, 0.024, 0.027], 0.0085, 0.018, 0.011, 0, 0, 10).blob([0, 0.040, 0.037], 0.0072, 0.0082, 0.0155, 0, 0, 10);
      for (const s of [-1, 1]) { for (const z of [-0.018, 0.018]) mb.beam([s * 0.007, -0.006, z], [s * 0.008, -0.036, z * 1.15], 0.0056, 0.0040, 7); mb.beam([s * 0.0035, 0.045, 0.031], [s * 0.0052, 0.058, 0.029], 0.0030, 0.0010, 5); }
      mb.beam([0, 0.006, -0.028], [0, -0.018, -0.040], 0.0045, 0.0020, 6);
      for (let i = 0; i < 5; i++) mb.paint(MAT.WOOD, shade(C.pale, 0.6)).box(0, 0.044 - i * 0.007, 0.021 - i * 0.0045, 0.0045, 0.0075, 0.005);
    });
    tube(mb.paint(MAT.CLOTH, C.cord), [[0.128, 1.000, 0.148], [0.142, 0.960, 0.166], [0.150, 0.918, 0.170]], [0.0021, 0.0021], { sides: 5 });
  },
  head(mb) {
    buildFace(mb, F);
    const knot = [0, 1.716, -0.100];
    scalp(mb, F, hairline([1.676, 1.644, 1.590, 1.606, 1.512]), { gather: knot, thick: 0.009 });
    ponytail(mb, C.hair, C.sash, { knot, len: 0.50, n: 30, r: 0.0092, out: 0.092, sway: 0.026, spread: 1.15 });
    for (const s of [-1, 1]) band(mb.paint(MAT.CLOTH, C.sash), (t) => ({ p: curve([[s * 0.008, 1.716, -0.116], [s * 0.045, 1.722, -0.128], [s * 0.066, 1.680, -0.136], [s * 0.070, 1.600, -0.146]])(t), n: [s * 0.3, 0.2, -1] }), (t) => 0.012 + 0.010 * t, 0.002, 16);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = 0.055 + i * 0.008, z = 0.058 - i * 0.017, e = [1.505, 1.535, 1.560, 1.545][i]; lock(mb, C.hair, [[s * (x - 0.014), 1.690, z], [s * (x + 0.008), 1.666, z + 0.012], [s * (x + 0.015), 1.610, z + 0.012], [s * (x + 0.006), e, z + 0.014]], 0.0058, 0.85 + (i % 2) * 0.3); }
    for (const [x0, x1, y1] of [[-0.040, -0.054, 1.622], [-0.026, -0.038, 1.632], [-0.012, -0.020, 1.640], [0.014, 0.024, 1.636], [0.028, 0.044, 1.626]]) lock(mb, C.hair, [[x0 * 0.6, 1.706, 0.052], [x0, 1.688, 0.084], [lerp(x0, x1, 0.6), 1.660, 0.101], [x1, y1, F.z(x1, y1) + 0.006]], 0.0058, 0.95, 0.5);
  },
  lids(mb) { buildLids(mb, F); },
  upperArm(mb, s) { upperSleeve(mb, s, C.robe, { bulk: 0.82 }); },
  foreArm(mb, s) { bracer(mb, s, C.wraps, C.lacquer, C.cord, { bulk: 0.92 }); rolledSleeve(mb, s, C.robe, C.lining); },
  // A deerskin glove on the hand that draws.
  fist(mb, s) { fist(mb, s < 0 ? C.leather : C.skin, s); },
  palm(mb, s) { openHand(mb, s < 0 ? C.leather : C.skin, s, 1.2); if (s < 0) for (const y of [-0.004, -0.014]) mb.at(translation(0, y, 0), () => mb.paint(MAT.CLOTH, C.cord).lathe([[0.024, -0.004], [0.0275, 0], [0.024, 0.004]], 16)); },
  thigh(mb) { hakama(mb, C.hakama, 'thigh', { wide: 0.96 }); },
  shin(mb) { hakama(mb, C.hakama, 'shin', { wide: 0.96, dust: 0.35 }); gaiters(mb, C.wraps, C.cord); },
  foot(mb, s) { sandalFoot(mb, { sock: C.sock, straw: C.straw, cord: C.sash }, s); },
  /** The bow, held at the origin with its limbs along Y. */
  weapon(mb) {
    tube(mb.paint(MAT.LACQUER, C.bow), Array.from({ length: 33 }, (_, i) => LIMB(i / 32)), (t) => 0.0120 * (0.55 + 0.45 * Math.sin(Math.PI * t) ** 0.6), { sides: 8, segs: 90, flat: 1.25 });
    for (let i = 0; i < 26; i++) { const t = 0.05 + (i / 25) * 0.90; if (Math.abs(t - 0.43) < 0.05) continue; const a = LIMB(t - 0.0035), b = LIMB(t + 0.0035), r = 0.0135 * (0.55 + 0.45 * Math.sin(Math.PI * t) ** 0.6); mb.paint(MAT.CLOTH, C.rattan).beam(a, b, r, r, 9); }
    for (let i = 0; i < 9; i++) mb.at(translation(0, -0.052 + i * 0.013, 0.0015), () => mb.paint(MAT.CLOTH, i % 2 ? C.leather : shade(C.leather, 0.75)).lathe([[0.0135, -0.007], [0.0165, 0], [0.0135, 0.007]], 12));
  },
  arrow(mb) { arrow(mb); },
};

const SIDE = { fL: [0.05, 0.27, 0, 0], fR: [-0.05, -0.25, 0, 0], splay: [0.15, 0.95] };
const AIM = { hip: [0, -0.05, 0], body: [0, -1.28, 0], level: [1], L: [0.690, 1.440, 0.060], bow: [0.02, 1, 0.10], ...SIDE };
export default {
  id: 'chiyo', name: 'Morinaga Chiyo', role: "The captain's daughter, 27", scale: 0.965, shoulders: 0.86, roomy: 1.12,
  about: 'An archer who has spent ten years hunting the people who shamed her father. Direct, dry, and walking beside the man she is looking for.',
  parts, weapon: { kind: 'bow', two: false, left: 'bow', carry: mul(translation(0.02, 1.16, -0.300), rotZ(0.50), rotX(0.02)) },
  dangles: { horse: [[0.128, 1.000, 0.148], 0.70, 0.08] },
  rest: { L: [0.245, 1.075, 0.050], palmL: [-0.8, 0, -0.5], hold: 0 }, gait: { stride: 0.95 },
  moves: {
    draw: null,
    unsheathe: { time: 0.70, cancel: 0.50, blend: 0.14, on: [[0.24, 'out'], [0.24, 'cloth']], legs: true, pace: 0.5, keys: [k(0, { L: [0.30, 1.42, 0.06], bow: [0.4, 1, 0] }), k(0.24, { L: [0.22, 1.58, -0.12], bow: [-0.4, 1, 0], body: [0.05, 0.14, 0] }), k(0.44, { L: [0.40, 1.40, 0.24], bow: [0.3, 1, 0.3] }), k(0.70, { L: [0.25, 1.06, 0.30], bow: [0.45, 0.8, 0.5] })] },
    sheathe: { sword: 'out', time: 0.95, cancel: 0.8, blend: 0.14, on: [[0.50, 'in'], [0.50, 'cloth']], legs: true, pace: 0.5, keys: [k(0, { L: [0.38, 1.36, 0.26], bow: [0.3, 1, 0.2] }), k(0.50, { L: [0.22, 1.58, -0.12], bow: [-0.4, 1, 0], body: [0.05, 0.14, 0] }), k(0.95, {})] },
    shoot: { sword: 'out', time: 2.10, cancel: 1.85, blend: 0.18, pace: 0, on: [[0.34, 'take arrow'], [0.34, 'cloth'], [1.50, 'drop arrow'], [1.50, 'kick']], keys: [
      k(0, { R: [-0.24, 1.30, 0.04], L: [0.36, 1.20, 0.28], bow: [0.3, 1, 0.3], blade: [0, -1, 0] }), k(0.34, { R: [-0.150, 1.590, -0.130], L: [0.42, 1.24, 0.28], bow: [0.2, 1, 0.3], blade: [-0.35, -0.9, 0], body: [0.02, -0.45, 0], level: [0.8] }, SIDE),
      k(0.72, { R: [0.180, 1.420, 0.280], blade: [0.95, 0.02, 0.05], pull: [0.35] }, AIM, { L: [0.560, 1.420, 0.250], body: [0.02, -0.95, 0] }),
      k(1.10, { R: [-0.110, 1.480, 0.130], blade: [0.99, -0.05, -0.08], pull: [1] }, AIM), k(1.49, { R: [-0.135, 1.480, 0.115], blade: [0.99, -0.05, -0.08], pull: [1] }, AIM),
      k(1.54, { R: [-0.330, 1.460, 0.030], blade: [0.9, 0.1, -0.1], pull: [0] }, AIM), k(1.80, { R: [-0.400, 1.430, 0.000], blade: [0.8, 0.2, -0.1], pull: [0] }, AIM), k(2.10, {})] },
  },
  signature: { 'Shoot an arrow': 'shoot' },
  /** Bowstring, and the arrow while it is on it. */
  rope(mb, { drawn, frames, P, armR, armL, torso, person }) {
    const M = drawn ? frames.holdL : mul(torso, person.figure.weapon.carry), [a, b] = TIPS.map((p) => transformPoint(M, p)), pull = drawn ? P.pull[0] : 0, straight = mix(a, b, 0.42), hand = add(armR.end, scale(normalize(sub(armL.end, armR.end)), 0.028));
    const held = drawn && pull > 0.02 && person.taken === 'arrow', nock = held ? hand : straight;
    mb.paint(MAT.CLOTH, C.cord).beam(a, nock, 0.0016, 0.0016, 4).beam(nock, b, 0.0016, 0.0016, 4);
  },
  cloth: [
    skirt({ waist: [1.0, 0.172], hem: [0.735, 0.300], color: (u, v) => (v > 0.88 || Math.abs(u - 0.255) < 0.019 ? C.trim : v > 0.80 && v < 0.84 ? C.sash : shade(C.robe, 0.90 + 0.2 * noise2(u * 40, v * 5))), folds: (u, v) => 0.0055 * Math.min(1, v * 2) * Math.sin(u * 132 + Math.sin(u * 19) * 2) }),
  ],
};
