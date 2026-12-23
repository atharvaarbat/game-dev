import { MAT } from '../../engine/materials.js';
import { add, lerp, noise2, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { FROM_BELT, k } from '../moves.js';
import { bareArm, bareShin, bell_, gathered, girdle, hairline, hangAt, lapels, lock, mend, neckWrap, robe, robeCloth, roll, rolledSleeve, sash, upperSleeve, wrapping } from '../wardrobe.js';

const C = {
  jacket: [0.60, 0.37, 0.11], lining: [0.12, 0.17, 0.30], trim: [0.10, 0.13, 0.22], shorts: [0.13, 0.17, 0.29], scarf: [0.10, 0.36, 0.35], wrap: [0.74, 0.68, 0.56],
  rope: [0.62, 0.48, 0.28], skin: [0.92, 0.62, 0.44], hair: [0.105, 0.058, 0.036], brass: [1.05, 0.72, 0.24], cord: [0.72, 0.16, 0.10], paper: [0.78, 0.68, 0.48], leather: [0.30, 0.17, 0.09],
};
const F = face({
  skin: C.skin, hair: C.hair, iris: [0.20, 0.12, 0.05], lips: [0.86, 0.44, 0.36], jaw: 0.90, wide: 1.00, nose: 0.50, eyeOpen: 1.22, eyeSize: 1.46, irisSize: 1.16, eyeTilt: 0.0012, brow: 0.80, browTilt: 0.0010,
  short: 0.78, taper: 0.13, soft: 1, full: 0.95, cheek: 0.8, stubble: 0, tired: 0.12, blush: 1.5, lash: 1.25, neck: 0.82,
  tint: (x, y, a, c) => {
    // Freckles over the nose, and a smear of soot she has not noticed.
    const spots = [[-0.031, 1.576], [-0.024, 1.581], [-0.037, 1.582], [-0.018, 1.574], [0.022, 1.580], [0.029, 1.575], [0.036, 1.581], [0.018, 1.573], [0.004, 1.579], [-0.006, 1.584]];
    const f = Math.min(1, spots.reduce((v, [p, q]) => v + Math.exp(-(((x - p) ** 2 + (y - q) ** 2) / 0.0000022)), 0)) * (Math.cos(a) > 0.2 ? 1 : 0);
    const soot = Math.cos(a) > 0 ? Math.exp(-(((x + 0.045) / 0.013) ** 2) - (((y - 1.548 - x * 0.3 - 0.0135) / 0.006) ** 2)) * (0.5 + noise2(x * 300, y * 300)) : 0;
    return mix(mix(c, [0.52, 0.28, 0.17], f * 0.55), [0.12, 0.09, 0.08], Math.min(0.6, soot * 0.6));
  },
});
const R = robe({ bulk: 0.86, waist: 0.98, low: 1.30 });

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.jacket, { dirt: 0.8 });
    // Chest bound in cloth under a jacket made for someone bigger.
    for (let i = 0; i < 4; i++) mb.paint(MAT.CLOTH, shade(C.wrap, 0.92 + (i % 2) * 0.12)).surface(16, 3, (u, v) => { const x = lerp(-0.074, 0.074, u), y = 1.300 + i * 0.030 + v * 0.034 + x * 0.08; return [x, y, R.front(x, y) + 0.003 + 0.003 * Math.sin(v * Math.PI)]; });
    mb.paint(MAT.SKIN, C.skin).surface(14, 5, (u, v) => { const x = lerp(-0.066, 0.066, u), y = lerp(1.405, 1.462, v); return [x, y, R.front(x, y) + 0.003]; });
    lapels(mb, R, C.lining, C.trim, { width: 0.040 });
    mend(mb, R, -0.95, 1.235, 0.34, 0.060, [0.42, 0.20, 0.16], C.wrap);
    mend(mb, R, 2.45, 1.30, 0.42, 0.075, [0.24, 0.33, 0.24], C.wrap);
    neckWrap(mb, C.scarf, { thick: 0.92, wide: 0.92 });
    mb.paint(MAT.CLOTH, C.scarf).blob([0.050, 1.446, 0.082], 0.024, 0.019, 0.018, 0.3, 3, 12);
    for (const [e, l] of [[0.078, 1.386], [0.050, 1.372]]) tube(mb, [[0.052, 1.440, 0.094], [0.060, 1.415, 0.116], [e, l, 0.132]], [0.010, 0.017], { sides: 7, flat: 0.35 });
    sash(mb, R, C.scarf, { top: 1.092, bottom: 1.020, turns: 2 });
    for (const y of [1.012, 1.000]) girdle(mb, R, y, 0.0068, C.rope, 0.018);
    mb.paint(MAT.CLOTH, C.rope).blob([0.045, 1.006, 0.150], 0.015, 0.013, 0.012, 0.2, 2, 9);
    for (const [x, y] of [[0.058, 0.935], [0.036, 0.950]]) tube(mb, [[0.045, 1.000, 0.158], [lerp(0.045, x, 0.5), 0.970, 0.182], [x, y, 0.205]], [0.0055, 0.0075], { sides: 6 });
    // The map she stole, pushed through the back of her sash, and a bag on a strap.
    roll(mb, [-0.150, 0.985, -0.150], [0.130, 1.140, -0.165], 0.021, C.paper, C.cord);
    tube(mb.paint(MAT.CLOTH, C.leather), [R.on(-0.75, 1.415, 0.014).p, R.on(-0.35, 1.32, 0.014).p, R.on(0.25, 1.22, 0.016).p, R.on(0.85, 1.11, 0.020).p, R.on(1.45, 1.02, 0.026).p], [0.0095, 0.0095], { sides: 6, segs: 30, flat: 0.4 });
    tube(mb, [R.on(-0.75, 1.415, 0.014).p, R.on(-1.7, 1.44, 0.016).p, R.on(-2.7, 1.38, 0.014).p, R.on(-3.6, 1.24, 0.016).p, R.on(-4.4, 1.10, 0.022).p, R.on(-4.83, 1.02, 0.026).p], [0.0095, 0.0095], { sides: 6, segs: 36, flat: 0.4 });
  },
  bag(mb) {
    mb.at(translation(0.205, 0.955, 0.030), () => {
      mb.paint(MAT.CLOTH, C.leather).surface(22, 14, (u, v) => { const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI, q = Math.cos(b) ** 0.6; return [Math.cos(a) * 0.030 * q, Math.sin(b) * 0.058, Math.sin(a) * 0.062 * q]; }, false, (u, v) => shade(C.leather, 0.8 + 0.5 * noise2(u * 9, v * 6)));
      mb.surface(12, 6, (u, v) => [0.026 + 0.008 * Math.sin(v * Math.PI), lerp(0.056, -0.012, v), lerp(-0.056, 0.056, u) * (1 - 0.25 * v)]);
      mb.paint(MAT.METAL, C.brass).blob([0.036, -0.006, 0], 0.006, 0.006, 0.006, 0, 0, 8);
    });
  },
  head(mb) {
    buildFace(mb, F);
    const line = hairline([1.676, 1.650, 1.590, 1.606, 1.520]), knot = [0, 1.722, -0.052];
    scalp(mb, F, line, { gather: knot, thick: 0.010 });
    // A stub of a topknot that sticks out in every direction.
    mb.paint(MAT.CLOTH, C.cord);
    for (const j of [0, 1, 2]) mb.at(translation(knot[0], knot[1] + 0.004 + j * 0.007, knot[2]), () => mb.lathe([[0.014, -0.004], [0.0195, 0], [0.014, 0.004]], 12));
    for (let i = 0; i < 20; i++) {
      const a = i * 2.4, e = 0.35 + 0.65 * ((i * 7) % 5) / 4, l = 0.055 + 0.025 * noise2(i, 3), o = [Math.cos(a) * e, 0, Math.sin(a) * e];
      lock(mb, C.hair, [add(knot, [o[0] * 0.008, 0.010, o[2] * 0.008]), add(knot, [o[0] * 0.014, 0.034, o[2] * 0.014]), add(knot, [o[0] * l * 0.8, 0.026 + l * 0.8, o[2] * l * 0.8]), add(knot, [o[0] * l * 1.5, 0.018 + l * 0.75, o[2] * l * 1.5])], 0.0068, 0.8 + (i % 4) * 0.25, 0.6);
    }
    // Chopped short with a knife: uneven all round.
    for (let i = 0; i < 34; i++) {
      const a = lerp(1.05, 2 * Math.PI - 1.05, i / 33), p = F.skull.point(a, 1.640), o = [p[0] / 0.09, 0, p[2] / 0.10], e = 1.545 - 0.030 * noise2(i * 1.9, 4) - (Math.cos(a) < -0.3 ? 0.030 : 0), j = Math.sin(i * 5.3) * 0.012;
      lock(mb, C.hair, [[p[0] * 0.92, 1.690, p[2] * 0.90], [p[0] + o[0] * 0.012, 1.650, p[2] + o[2] * 0.012], [p[0] + o[0] * 0.018, 1.600, p[2] + o[2] * 0.018 + j * 0.4], [p[0] + o[0] * (0.014 + 0.012 * (i % 3)) + j, e, p[2] + o[2] * (0.014 + 0.012 * (i % 3))]], 0.0098, 0.75 + (i % 4) * 0.22, 0.45);
    }
    for (const [x0, x1, y1, w] of [[-0.050, -0.062, 1.612, 0.0060], [-0.034, -0.046, 1.630, 0.0062], [-0.020, -0.026, 1.625, 0.0060], [-0.006, -0.004, 1.634, 0.0052], [0.010, 0.020, 1.624, 0.0060], [0.026, 0.040, 1.632, 0.0062], [0.042, 0.056, 1.618, 0.0062], [0.054, 0.068, 1.598, 0.0058]])
      lock(mb, C.hair, [[x0 * 0.7, 1.704, 0.050], [x0, 1.690, 0.082], [lerp(x0, x1, 0.6), 1.660, 0.102], [x1, y1, F.z(Math.sign(x1) * Math.min(Math.abs(x1), 0.066), y1) + 0.008]], w, 0.85 + Math.abs(x0) * 5, 0.5);
  },
  lids(mb) { buildLids(mb, F); },
  upperArm(mb, s) { upperSleeve(mb, s, C.jacket, { bulk: 0.80, dirt: 0.6 }); },
  foreArm(mb, s) {
    bareArm(mb, s, C.skin, 'fore', 0.05);
    rolledSleeve(mb, s, C.jacket, C.lining);
    if (s < 0) return wrapping(mb, -0.205, -0.110, 0.0275, 0.034, C.wrap, { turns: 5 });
    // The bell. It has been on this wrist since she was four.
    for (const y of [-0.176, -0.183]) mb.at(translation(0, y, 0), () => mb.paint(MAT.CLOTH, C.cord).lathe([[0.028, -0.0032], [0.0345, 0], [0.028, 0.0032]], 18, 1.08));
    tube(mb, [[0.030, -0.180, 0.010], [0.038, -0.188, 0.014], [0.041, -0.198, 0.016]], [0.0024, 0.0024], { sides: 5 });
    mb.at(hangAt([0.042, -0.198, 0.016], [0.12, -1, 0.10]), () => bell_(mb, C.brass, 0.0155));
  },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) { openHand(mb, C.skin, s, 1.1); },
  thigh(mb) { gathered(mb, C.shorts, 'thigh', { wide: 0.90 }); },
  shin(mb) {
    bareShin(mb, C.skin, { muscle: 0.15 });
    mb.paint(MAT.CLOTH, C.shorts).surface(28, 8, (u, v) => { const a = u * Math.PI * 2, r = lerp(0.082, 0.004, Math.max(0, v - 0.55) / 0.45) + 0.030 * Math.sin(Math.min(1, v * 1.6) * Math.PI * 0.6) + 0.005 * Math.sin(a * 6); return [Math.cos(a) * r, lerp(-0.055, 0.105, v), Math.sin(a) * r]; }, false, (u) => shade(C.shorts, 0.85 + 0.2 * Math.sin(u * Math.PI * 12)));
    wrapping(mb, -0.405, -0.215, 0.037, 0.052, C.wrap, { turns: 6, dirt: 0.8 });
    for (const y of [-0.225, -0.380]) mb.at(translation(0, y, 0), () => { const r = y > -0.3 ? 0.052 : 0.040; mb.paint(MAT.CLOTH, C.cord).lathe([[r, -0.003], [r + 0.007, 0], [r, 0.003]], 18, 1.06); });
  },
  foot(mb, s) { sandalFoot(mb, { sock: C.wrap, straw: [0.62, 0.46, 0.25], cord: C.scarf }, s); },
  weapon(mb) {
    // A kitchen knife with a string-bound handle.
    mb.paint(MAT.WOOD, C.leather).cylinder(0.011, 0.012, -0.045, 0.060, 10);
    for (let i = 0; i < 7; i++) mb.at(translation(0, -0.036 + i * 0.013, 0), () => mb.paint(MAT.CLOTH, C.wrap).lathe([[0.0112, -0.0045], [0.0135, 0], [0.0112, 0.0045]], 10));
    const steel = [1.0, 1.0, 1.05], y = [-0.045, -0.13, -0.19], w = [0.017, 0.016, 0.002];
    for (let i = 0; i < 2; i++) for (const s of [-1, 1]) mb.paint(MAT.METAL, shade(steel, 0.7)).quad([s * 0.0016, y[i], 0.012], [s * 0.0014, y[i + 1], 0.012 - i * 0.004], [s * 0.0014, y[i + 1], 0], [s * 0.0016, y[i], 0]).paint(MAT.METAL, steel).quad([s * 0.0016, y[i], 0], [s * 0.0014, y[i + 1], 0], [0, y[i + 1], -w[i + 1]], [0, y[i], -w[i]]);
  },
};
export default {
  id: 'suzu', name: 'Suzu', role: 'The thief, 14', scale: 0.87, head: 1.13, shoulders: 0.82,
  about: 'Quick, rude and always hungry. Someone found her on a road when she was four, with a brass bell tied to her wrist. She has never taken it off.',
  parts, weapon: { kind: 'held', two: false, reach: 0.24, carry: hangAt([-0.060, 1.075, -0.165], [0.75, -0.55, -0.1], [0, 0, -1]) },
  dangles: { bag: [[0.185, 1.020, 0.030], 1.42, 0.09] },
  rest: { L: [0.262, 1.060, -0.020], palmL: [-0.7, 0.2, -0.6], head: [-0.03, 0.06, 0.05], body: [-0.02, 0.05, 0.02], hold: 0 },
  gait: { stride: 0.94 },
  moves: {
    ...FROM_BELT,
    ring: { calm: true, time: 1.9, cancel: 1.4, blend: 0.16, legs: true, pace: 0.6, keys: [
      k(0, {}), k(0.35, { L: [0.200, 1.560, 0.300], palmL: [-0.6, 0, 0.8], fingers: [0.8], head: [-0.06, 0.12, 0.06] }), ...[0.5, 0.62, 0.74, 0.86, 0.98, 1.1, 1.22].map((t, i) => k(t, { L: [0.200 + (i % 2 ? 0.045 : -0.045), 1.575, 0.300], palmL: [-0.6, 0, 0.8], fingers: [0.8], head: [-0.06, 0.12, 0.06] })),
      k(1.4, { L: [0.200, 1.560, 0.300], palmL: [-0.6, 0, 0.8], fingers: [0.8] }), k(1.9, {})] },
    cheer: { calm: true, time: 1.5, cancel: 1.2, blend: 0.1, pace: 0, keys: [
      k(0, { hip: [0, -0.02, 0] }), k(0.20, { hip: [0, -0.20, -0.02], body: [0.25, 0, 0], R: [-0.24, 1.10, 0.22], L: [0.24, 1.10, 0.22], fL: [0.12, 0.02, 0, 0.1], fR: [-0.12, 0.02, 0, 0.1] }),
      k(0.42, { hip: [0, 0.22, 0], body: [-0.12, 0, 0], head: [-0.15, 0, 0], R: [-0.24, 1.82, 0.10], L: [0.24, 1.82, 0.10], fingers: [1], fL: [0.13, -0.10, 0.28, 0.8], fR: [-0.12, 0.06, 0.34, 0.5] }),
      k(0.62, { hip: [0, -0.14, 0], body: [0.12, 0, 0], R: [-0.26, 1.72, 0.14], L: [0.26, 1.72, 0.14], fingers: [1], fL: [0.13, 0.02, 0, 0.1], fR: [-0.13, 0.02, 0, 0.1] }), k(0.85, { hip: [0, -0.01, 0], body: [-0.03, 0, 0], R: [-0.26, 1.76, 0.12], L: [0.26, 1.76, 0.12], fingers: [1] }), k(1.5, {})] },
  },
  signature: { 'Ring the bell': 'ring', Cheer: 'cheer' },
  cloth: [
    skirt({ waist: [1.0, 0.166], hem: [0.745, 0.272], color: (u, v) => (v > 0.88 || Math.abs(u - 0.255) < 0.018 ? C.trim : mix(shade(C.jacket, 0.88 + 0.2 * noise2(u * 40, v * 5)), [0.30, 0.22, 0.15], v * 0.35)), folds: (u, v) => 0.005 * v * Math.sin(u * 120 + Math.sin(u * 23) * 2) }),
    strip({ cols: 3, rows: 8, rest: (i, t) => [0.060 + (i - 1) * lerp(0.030, 0.055, t), 1.450 - t * 0.36, -0.115 - Math.min(t * 4, 1) * 0.10], color: (u, v) => shade(C.scarf, 0.9 + 0.15 * Math.sin(u * 8 + v * 9)) }),
  ],
};
