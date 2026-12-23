import { MAT } from '../../engine/materials.js';
import { add, lerp, noise2, normalize, scale, sub, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { FEET, FROM_BELT, READY, k } from '../moves.js';
import { bareArm, bareShin, bow, girdle, hairline, hangAt, lapels, lock, ponytail, robe, robeCloth, sash, upperSleeve, wideSleeve, wrapping } from '../wardrobe.js';

const BASE = {
  skin: [0.90, 0.60, 0.44], hair: [0.040, 0.042, 0.058], steel: [1.1, 1.15, 1.2], iron: [0.20, 0.22, 0.25], wood: [0.30, 0.18, 0.11], net: [0.66, 0.60, 0.46], pearl: [0.94, 0.90, 0.86], wrap: [0.74, 0.71, 0.64], glass: [0.12, 0.42, 0.36], white: [0.88, 0.88, 0.85], shell: [0.92, 0.72, 0.60],
};
const R = robe({ bulk: 0.87, waist: 0.90, bust: 0.014, low: 1.30 });

/** The twins are one design seen in a mirror: `m` is the side the hair falls and the arm that is covered. */
function sister({ id, name, about, m, main, deep, accent }) {
  const C = { ...BASE, main, deep, accent };
  const F = face({
    skin: C.skin, hair: C.hair, iris: m > 0 ? [0.08, 0.20, 0.20] : [0.26, 0.13, 0.05], lips: [0.78, 0.33, 0.30], jaw: 0.90, wide: 0.965, nose: 0.62, eyeOpen: 0.92, eyeSize: 1.26, irisSize: 1.06, eyeTilt: 0.0046, brow: 0.62, browTilt: 0.0074, cheek: 1.0,
    short: 0.86, taper: 0.16, soft: 0.9, full: 1.2, stubble: 0, tired: 0.25, blush: 0.6, lash: 2.0, neck: 0.80,
    // A wave of paint under one eye, and a mole on the other cheek. It is the quickest way to tell them apart.
    tint: (x, y, a, c) => {
      if (Math.cos(a) < 0.1) return c;
      const X = x * m, wave = Math.abs(y - 1.580 - 0.0032 * Math.sin(X * 260)) < 0.0026 && X > 0.012 && X < 0.066 || Math.abs(y - 1.5715 - 0.0028 * Math.sin(X * 260 + 0.6)) < 0.0017 && X > 0.022 && X < 0.062;
      return wave ? mix(c, C.main, 0.92) : (X + 0.026) ** 2 + (y - 1.556) ** 2 < 0.0000030 ? [0.16, 0.08, 0.06] : c;
    },
  });
  /** Iron ring chain between two points, hanging by `sag`. */
  const chain = (mb, a, b, sag, n) => {
    const at = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)];
    for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1.25) / n), d = normalize(sub(q, p)), w = i % 2 ? [d[2] * 0.0042, 0.0024, -d[0] * 0.0042] : [0, 0.0048, 0]; mb.paint(MAT.METAL, C.iron).beam(add(p, w), add(q, w), 0.0021, 0.0021, 4).beam(sub(p, w), sub(q, w), 0.0021, 0.0021, 4); }
  };
  const ball = (mb, p) => { mb.at(translation(...p), () => { mb.paint(MAT.METAL, C.iron).blob([0, 0, 0], 0.028, 0.028, 0.028, 0, 0, 14); for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.6, 0.6, 0.5], [-0.6, 0.6, -0.5]]) mb.beam([x * 0.024, y * 0.024, z * 0.024], [x * 0.040, y * 0.040, z * 0.040], 0.0085, 0.0010, 6); }); };

  const parts = {
    torso(mb) {
      robeCloth(mb, R, C.main);
      mb.paint(MAT.SKIN, C.skin).surface(14, 8, (u, v) => { const x = lerp(-0.064, 0.064, u), y = lerp(1.325 + Math.abs(x) * 1.1, 1.462, v); return [x, y, R.front(x, y) + 0.003]; });
      for (const s of [-1, 1]) tube(mb.paint(MAT.SKIN, C.skin), [[s * 0.010, 1.410, R.front(0.01, 1.41) - 0.002], [s * 0.036, 1.421, R.front(0.036, 1.421) - 0.003], [s * 0.064, 1.436, R.front(0.064, 1.436) - 0.005]], [0.0065, 0.0055], { sides: 6 });
      // Rows of waves, each arch laid over the one below.
      for (let j = 0; j < 9; j++) for (let i = 0; i < 24; i++) {
        const a = ((i + (j % 2) * 0.5) / 24) * Math.PI * 2, y = 1.118 + j * 0.031, A = a > Math.PI ? a - Math.PI * 2 : a; if (y > 1.215 && Math.abs(A) < 0.12 + (y - 1.215) * 3.6) continue;
        for (const [q, c] of [[1, C.white], [0.58, C.deep]]) tube(mb.paint(MAT.CLOTH, c), Array.from({ length: 6 }, (_, n) => { const t = (n / 5) * Math.PI, A2 = a + Math.cos(t) * 0.122 * q, Y = y + Math.sin(t) * 0.0225 * q; return R.on(A2, Y, R.folds(A2, Y) + 0.0016).p; }), [0.0013, 0.0013], { sides: 4, segs: 7 });
      }
      lapels(mb, R, C.white, C.deep, { width: 0.040, high: false });
      sash(mb, R, C.accent, { top: 1.098, bottom: 1.000, turns: 2 });
      girdle(mb, R, 1.050, 0.0072, C.net, 0.022);
      bow(mb, [m * 0.150, 1.040, -0.060], C.accent, { size: 0.70, tail: 1.6, tip: C.deep });
      // A cut of fishing net, knotted over one hip.
      const net = (i, j) => { const t = i / 14, a = m * lerp(-1.7, 1.2, t), y = 1.010 - j * 0.020 * (1 - 0.4 * Math.abs(t * 2 - 1)); const p = R.on(a, 0.99, 0.036 + j * 0.010).p; return [p[0], y, p[2]]; };
      for (let j = 0; j < 6; j++) for (let i = 0; i < 14; i++) if ((i + j) % 2 === 0) { mb.paint(MAT.CLOTH, C.net).beam(net(i, j), net(i + 1, j + 1), 0.0014, 0.0014, 4); if (j) mb.beam(net(i, j), net(i + 1, j - 1), 0.0014, 0.0014, 4); } else { mb.paint(MAT.CLOTH, C.net); if (j) mb.beam(net(i, j), net(i + 1, j - 1), 0.0014, 0.0014, 4); }
      for (let i = 0; i <= 14; i += 2) mb.paint(MAT.LACQUER, i % 4 ? C.shell : C.pearl).blob(add(net(i, 6), [0, -0.006, 0]), 0.0085, 0.0070, 0.0060, 0.15, i, 9);
      // Shell necklace.
      const hang = (t) => { const x = lerp(-0.066, 0.066, t), y = 1.446 - 0.062 * Math.sin(t * Math.PI) ** 0.8; return [x, y, R.front(x, y) + 0.009]; };
      tube(mb.paint(MAT.CLOTH, C.wood), Array.from({ length: 11 }, (_, i) => hang(i / 10)), [0.0016, 0.0016], { sides: 5 });
      for (let i = 1; i < 12; i++) { const p = hang(i / 12); if (i === 6) for (const s of [-1, 0, 1]) mb.paint(MAT.LACQUER, C.shell).beam(add(p, [0, 0.002, 0.002]), add(p, [s * 0.0125, -0.026, 0.004]), 0.0030, 0.0072, 7); else mb.paint(MAT.LACQUER, i % 2 ? C.pearl : C.main).blob(add(p, [0, -0.003, 0.003]), 0.0058, 0.0058, 0.0052, 0, 0, 8); }
    },
    /** Glass float in its rope cradle. */
    float(mb) {
      mb.at(translation(-m * 0.190, 0.880, 0.080), () => {
        mb.paint(MAT.LACQUER, C.glass).blob([0, 0, 0], 0.034, 0.034, 0.034, 0, 0, 18);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; tube(mb.paint(MAT.CLOTH, C.net), [-1.35, -0.7, 0, 0.7, 1.35].map((b) => [Math.cos(a + b * 0.45) * Math.cos(b) * 0.0355, Math.sin(b) * 0.0355, Math.sin(a + b * 0.45) * Math.cos(b) * 0.0355]), [0.0018, 0.0018], { sides: 4, segs: 12 }); }
        tube(mb, [[0, 0.034, 0], [0.004, 0.072, -0.006], [0.010, 0.112, -0.014]], [0.0028, 0.0028], { sides: 5 });
      });
    },
    /** Chain coiled at the belt while it is not in use. */
    coil(mb) {
      for (let j = 0; j < 3; j++) { const pts = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [m * (0.176 + j * 0.010), 0.930 + Math.sin(a) * (0.062 - j * 0.006), -0.095 + Math.cos(a) * (0.040 - j * 0.004)]; }); for (let i = 0; i < 24; i++) mb.paint(MAT.METAL, shade(C.iron, i % 2 ? 1.2 : 0.8)).beam(pts[i], pts[(i + 1) % 24], 0.0042, 0.0042, 5); }
      ball(mb, [m * 0.205, 0.845, -0.095]);
    },
    head(mb) {
      buildFace(mb, F);
      const knot = [m * 0.070, 1.700, -0.050];
      scalp(mb, F, hairline([1.676, 1.644, 1.590, 1.606, 1.512]), { gather: knot, thick: 0.009 });
      ponytail(mb, C.hair, C.accent, { knot, len: 0.46, n: 26, r: 0.0088, out: 0.040, sway: m * 0.070, spread: 1.2 });
      // Close-braided on the other side, with a bead at each end.
      for (let i = 0; i < 5; i++) { const pts = Array.from({ length: 9 }, (_, n) => { const t = n / 8, a = -m * lerp(0.75 + i * 0.13, 1.75 + i * 0.20, t), y = lerp(1.678 - i * 0.004, 1.560 - i * 0.012, t), p = F.skull.point(a, y), o = normalize([p[0], 0, p[2]]); return add(p, scale(o, 0.013)); }); for (let n = 0; n < 8; n++) mb.paint(MAT.CLOTH, shade(C.hair, n % 2 ? 1.5 : 0.8)).blob(mix(pts[n], pts[n + 1], 0.5), 0.0066, 0.0085, 0.0066, 0.1, n, 8); mb.paint(MAT.LACQUER, i % 2 ? C.pearl : C.main).blob(pts[8], 0.0064, 0.0064, 0.0064, 0, 0, 8); }
      for (let i = 0; i < 7; i++) { const x0 = m * lerp(-0.030, 0.060, i / 6), x1 = x0 + m * 0.018, y1 = 1.612 - Math.max(0, x0 * m) * 0.75; lock(mb, C.hair, [[x0 * 0.5, 1.706, 0.050], [x0, 1.690, 0.084], [lerp(x0, x1, 0.6), 1.660, 0.102], [x1, y1, F.z(Math.sign(x1) * Math.min(0.066, Math.abs(x1)), y1) + 0.009]], 0.0062, 0.8 + (i % 3) * 0.25, 0.5); }
      lock(mb, C.hair, [[m * 0.050, 1.690, 0.060], [m * 0.074, 1.660, 0.074], [m * 0.082, 1.590, 0.068], [m * 0.074, 1.480, 0.066]], 0.0072, 1, 0.5);
      // Coral comb.
      for (let i = 0; i < 5; i++) tube(mb.paint(MAT.LACQUER, C.accent), [add(knot, [0, 0.008, 0.010]), add(knot, [m * (0.008 + i * 0.004), 0.030, 0.012 - i * 0.012]), add(knot, [m * (0.004 + i * 0.010), 0.052 + (i % 2) * 0.012, 0.020 - i * 0.022])], [0.0044, 0.0020], { sides: 6 });
      mb.paint(MAT.LACQUER, C.pearl).blob(add(knot, [m * 0.014, 0.016, 0.018]), 0.0085, 0.0085, 0.0085, 0, 0, 10);
      for (const s of [-1, 1]) mb.paint(MAT.LACQUER, C.pearl).blob([s * 0.0825, 1.556, 0.004], 0.0052, 0.0062, 0.0052, 0, 0, 8);
    },
    lids(mb) { buildLids(mb, F); },
    upperArm(mb, s) {
      if (s === m) return upperSleeve(mb, s, C.main, { bulk: 0.80 });
      bareArm(mb, s, C.skin, 'upper', 0.35);
      mb.paint(MAT.CLOTH, C.main).surface(28, 8, (u, v) => { const a = u * Math.PI * 2, y = lerp(-0.045, 0.061, v), q = lerp(0.076, 0.068, v) * Math.sqrt(Math.max(0, 1 - Math.max(0, (y - 0.010) / 0.052) ** 2)) + 0.003 * Math.sin(a * 6) * (1 - v); return [Math.cos(a) * q, y, Math.sin(a) * q]; });
      mb.at(translation(0, -0.150, 0), () => mb.paint(MAT.CLOTH, C.accent).lathe([[0.050, -0.009], [0.057, 0], [0.050, 0.009]], 20));
      for (let i = 0; i < 6; i++) tube(mb.paint(MAT.SKIN, C.deep), Array.from({ length: 6 }, (_, n) => { const t = (n / 5) * Math.PI, a = (i / 6) * Math.PI * 2 + Math.cos(t) * 0.46; return [Math.cos(a) * 0.0525, -0.105 + Math.sin(t) * 0.018, Math.sin(a) * 0.0525]; }), [0.0016, 0.0016], { sides: 4, segs: 7 });
    },
    foreArm(mb, s) {
      if (s === m) { wideSleeve(mb, s, C.main, C.accent, C.deep, { wide: 1.18, long: 1.12 }); mb.paint(MAT.SKIN, C.skin).cylinder(0.023, 0.029, -0.212, -0.05, 12); return; }
      bareArm(mb, s, C.skin, 'fore', 0.3); wrapping(mb, -0.206, -0.085, 0.0285, 0.0375, C.wrap, { turns: 6 });
      for (const y of [-0.092, -0.198]) mb.at(translation(0, y, 0), () => { const q = y > -0.15 ? 0.038 : 0.029; mb.paint(MAT.CLOTH, C.accent).lathe([[q, -0.004], [q + 0.0062, 0], [q, 0.004]], 18, 1.06); });
    },
    fist(mb, s) { fist(mb, C.skin, s); },
    palm(mb, s) { openHand(mb, C.skin, s, 1.2); },
    thigh(mb) { mb.paint(MAT.SKIN, C.skin).surface(24, 16, (u, v) => { const a = u * Math.PI * 2, y = lerp(-0.480, 0.03, v), q = lerp(0.055, 0.080, v ** 0.8) + 0.004 * Math.sin(v * Math.PI); return [Math.cos(a) * q, y, Math.sin(a) * q]; }); mb.paint(MAT.CLOTH, C.deep).surface(28, 6, (u, v) => { const a = u * Math.PI * 2, y = lerp(-0.275, 0.05, v), q = lerp(0.094, 0.098, v) + 0.004 * Math.sin(a * 7) * (1 - v); return [Math.cos(a) * q, y, Math.sin(a) * q]; }); },
    shin(mb) { bareShin(mb, C.skin, { muscle: 0.35 }); wrapping(mb, -0.395, -0.250, 0.036, 0.050, C.wrap, { turns: 5 }); mb.at(translation(0, -0.255, 0), () => mb.paint(MAT.CLOTH, C.accent).lathe([[0.050, -0.005], [0.0575, 0], [0.050, 0.005]], 18, 1.06)); mb.at(translation(0, -0.395, 0), () => { for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; mb.paint(MAT.LACQUER, i % 3 ? C.pearl : C.accent).blob([Math.cos(a) * 0.042, 0.003 * Math.sin(a * 2), Math.sin(a) * 0.044], 0.0060, 0.0060, 0.0060, 0, 0, 7); } }); },
    foot(mb, s) { sandalFoot(mb, { sock: C.skin, straw: [0.60, 0.47, 0.28], cord: C.accent }, s); },
    /** Sickle: the blade stands out at a right angle, sharp on the inside. */
    weapon(mb) {
      mb.paint(MAT.WOOD, C.wood).cylinder(0.0118, 0.0132, -0.330, 0.105, 12);
      for (let i = 0; i < 9; i++) mb.at(translation(0, -0.050 + i * 0.013, 0), () => mb.paint(MAT.CLOTH, i % 2 ? C.main : C.accent).lathe([[0.0122, -0.006], [0.0148, 0], [0.0122, 0.006]], 12));
      for (const y of [-0.322, -0.285, 0.098]) mb.at(translation(0, y, 0), () => mb.paint(MAT.METAL, C.iron).lathe([[0.0125, -0.008], [0.0158, 0], [0.0125, 0.008]], 12));
      const spine = (t) => [0, -0.318 + 0.026 * Math.sin(t * Math.PI * 0.6) - 0.010 * t + 0.115 * t * t * t, 0.014 - t * 0.255], w = (t) => 0.0310 * (1 - t ** 2.2) + 0.0006, n = 22;
      for (let i = 0; i < n; i++) { const a = spine(i / n), b = spine((i + 1) / n), A = w(i / n), B = w((i + 1) / n); for (const s of [-1, 1]) { const h = s * 0.0026; mb.paint(MAT.METAL, shade(C.steel, 0.45)).quad([h, a[1], a[2]], [h, b[1], b[2]], [h, b[1] + B * 0.5, b[2]], [h, a[1] + A * 0.5, a[2]]).paint(MAT.METAL, C.steel).quad([h, a[1] + A * 0.5, a[2]], [h, b[1] + B * 0.5, b[2]], [0, b[1] + B, b[2]], [0, a[1] + A, a[2]]); } mb.paint(MAT.METAL, shade(C.steel, 0.4)).quad([-0.0026, a[1], a[2]], [0.0026, a[1], a[2]], [0.0026, b[1], b[2]], [-0.0026, b[1], b[2]]); }
    },
  };
  return {
    id, name, role: 'One of the Tide Sisters, 26', scale: 0.965, shoulders: 0.84, about,
    parts, weapon: { kind: 'held', two: false, left: 'chain', reach: 0.40, carry: hangAt([m * 0.150, 1.075, -0.150], [m * 0.25, -0.95, 0.05], [m, 0, -0.4]) },
    dangles: { float: [[-m * 0.170, 0.990, 0.075], -m * 1.15, 0.11] }, gear: [{ mesh: 'coil', on: 'torso', when: 'stowed' }],
    rest: { [m > 0 ? 'L' : 'R']: [m * 0.250, 1.065, 0.020], [m > 0 ? 'palmL' : 'palmR']: [-m * 0.8, 0, -0.5], hip: [m * 0.030, -0.018, 0], body: [-0.02, m * 0.10, -m * 0.05], head: [0, m * 0.04, m * 0.10], hold: 0 }, gait: { stride: 0.96 },
    moves: {
      ...FROM_BELT,
      whirl: { sword: 'out', time: 2.6, cancel: 2.2, blend: 0.15, pace: 0.2, trail: null, on: [[0.5, 'flick'], [0.95, 'flick'], [1.4, 'flick'], [1.75, 'swing']], keys: [
        k(0, READY, { two: [0], L: [0.28, 1.36, 0.22], whirl: [0] }), k(0.40, { L: [0.260, 1.700, 0.120], R: [-0.20, 1.12, 0.26], blade: [-0.4, 0.6, 0.6], two: [0], body: [-0.03, 0.10, 0], whirl: [1] }, FEET.ready), k(1.55, { L: [0.250, 1.720, 0.120], R: [-0.20, 1.12, 0.26], blade: [-0.4, 0.6, 0.6], two: [0], body: [-0.03, 0.05, 0], whirl: [1] }, FEET.ready),
        k(1.78, { L: [0.080, 1.360, 0.480], R: [-0.32, 1.10, 0.05], blade: [-0.6, 0.3, 0.6], two: [0], body: [0.26, -0.50, 0], whirl: [2], hip: [0, -0.18, 0.06] }, FEET.deepL), k(2.05, { L: [0.080, 1.340, 0.470], R: [-0.32, 1.10, 0.05], blade: [-0.6, 0.3, 0.6], two: [0], body: [0.26, -0.50, 0], whirl: [2], hip: [0, -0.18, 0.06] }, FEET.deepL), k(2.6, READY, { two: [0], L: [0.17, 1.13, 0.27], whirl: [0] })] },
    },
    signature: { 'Whirl the chain': 'whirl' },
    /** Chain from the sickle through the other hand to its weight, which hangs, circles overhead, or flies out. */
    rope(mb, { drawn, P, T, armL, armR, blade, time }) {
      if (!drawn) return;
      const hilt = add(armR.end, scale(blade, -0.108)), hand = armL.end, gap = Math.hypot(...sub(hilt, hand)), w = P.whirl[0], a = time * 15;
      chain(mb, hilt, hand, Math.max(0.03, Math.min(0.30, (0.95 - gap) * 0.45)), 34);
      const down = add(hand, [0.02 * Math.sin(time * 2.3), -0.34, 0.03 * Math.cos(time * 1.9)]), round = add(hand, [Math.cos(a) * 0.62, 0.10, Math.sin(a) * 0.62]), out = add(hand, scale(T([0, -0.06, 1]), 1.35));
      const at = w <= 1 ? mix(down, round, w) : mix(round, out, w - 1);
      chain(mb, hand, at, w > 0.5 ? 0.01 : 0, w > 1 ? 40 : 22); ball(mb, at);
    },
    cloth: [
      skirt({ waist: [1.0, 0.166], hem: [0.630, 0.268], rows: 6, legs: 0.62, color: (u, v) => { const y = v * 7, j = Math.floor(y), x = (u * 30 + (j % 2) * 0.5) % 1, q = Math.hypot((x - 0.5) * 1.0, (y % 1)); return v > 0.955 || Math.abs(u - 0.25 - m * 0.05) < 0.012 ? C.deep : v > 0.58 && Math.abs(q - 0.46) < 0.10 ? C.white : shade(mix(C.main, C.deep, Math.max(0, v - 0.45) * 1.1), 0.94 + 0.12 * noise2(u * 40, v * 5)); }, fine: 7, soft: true, folds: (u, v) => 0.004 * Math.min(1, v * 2) * Math.sin(u * 132) }),
      strip({ cols: 3, rows: 9, rest: (i, t) => [m * (0.160 + 0.02 * t) + (i - 1) * lerp(0.018, 0.040, t) * 0.5, 1.02 - t * 0.55, -0.085 - 0.05 * t + (i - 1) * lerp(0.018, 0.040, t)], shape: 'long', legs: 0.7, sail: 1.1, color: (u, v) => (v > 0.90 ? C.deep : shade(C.accent, 0.9 + 0.15 * Math.sin(v * 9 + u * 6))) }),
    ],
  };
}

export const AYA = sister({ id: 'aya', name: 'Aya', m: 1, main: [0.055, 0.330, 0.345], deep: [0.020, 0.095, 0.150], accent: [0.86, 0.32, 0.22], about: 'The older twin by an hour. She starts the sentences, and she strikes high.' });
export const MAYA = sister({ id: 'maya', name: 'Maya', m: -1, main: [0.780, 0.270, 0.200], deep: [0.200, 0.040, 0.075], accent: [0.10, 0.46, 0.46], about: 'The younger twin. She finishes the sentences, and she strikes low. If her sister falls, she stops talking.' });
