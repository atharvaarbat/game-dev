import { MAT } from '../../engine/materials.js';
import { add, lerp, noise2, normalize, scale, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, scalp, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { FROM_BELT, KNEEL, READY, k } from '../moves.js';
import { backSpot, bareShin, bun, clog, flower, frontSpot, girdle, hairline, lapels, robe, robeCloth, upperSleeve } from '../wardrobe.js';

const C = {
  silk: [0.070, 0.045, 0.070], wine: [0.42, 0.030, 0.060], lining: [0.80, 0.10, 0.085], trim: [0.030, 0.018, 0.030], under: [0.92, 0.88, 0.84], obi: [0.78, 0.55, 0.20], obiDark: [0.34, 0.15, 0.075], cord: [0.78, 0.09, 0.09],
  petal: [0.90, 0.090, 0.090], white: [0.95, 0.90, 0.88], heart: [1.0, 0.76, 0.24], leaf: [0.070, 0.200, 0.110], skin: [1.0, 0.905, 0.850], bare: [0.93, 0.70, 0.58], hair: [0.026, 0.022, 0.030], gold: [1.0, 0.74, 0.32], steel: [1.2, 1.2, 1.3], shell: [0.62, 0.30, 0.12], paper: [0.90, 0.12, 0.10], ivory: [0.92, 0.86, 0.74], clog: [0.050, 0.030, 0.035],
};
const F = face({
  skin: C.skin, hair: C.hair, iris: [0.12, 0.06, 0.05], lips: [0.86, 0.035, 0.050], jaw: 0.88, wide: 0.96, nose: 0.56, eyeOpen: 0.84, eyeSize: 1.28, eyeTilt: 0.0052, brow: 0.42, browTilt: 0.0048, cheek: 0.9,
  short: 0.87, taper: 0.19, soft: 1, full: 1.15, stubble: 0, tired: 0, blush: 0.25, lash: 2.3, neck: 0.76, white: [0.80, 0.78, 0.78],
  // White paint that stops short of the hairline, and red drawn out from the corners of the eyes.
  tint: (x, y, a, c) => {
    if (Math.cos(a) < -0.2) return C.bare;
    const ax = Math.abs(x), eye = Math.exp(-(((ax - 0.050) / 0.0085) ** 2) - (((y - 1.6055 - (ax - 0.045) * 0.55) / 0.0042) ** 2));
    return mix(mix(c, C.bare, Math.max(0, Math.min(1, (Math.abs(a) - 1.35) * 6))), [0.86, 0.06, 0.07], Math.min(0.85, eye));
  },
});
const R = robe({ bulk: 0.86, waist: 0.92, bust: 0.010, low: 1.32 });
const camellia = (mb, S, x, y, r, l, i) => { const w = i % 3 === 1; flower(mb, S, x, y, r, l, w ? C.white : C.petal, C.heart, i * 0.7); for (const a of [i * 1.3, i * 1.3 + 2.2]) mb.paint(MAT.CLOTH, C.leaf).surface(8, 4, (u, v) => { const t = u * r * 1.25 + r * 0.75, h = Math.sin(u * Math.PI) * r * 0.30 * (v * 2 - 1); return S(x + Math.cos(a) * t - Math.sin(a) * h, y + Math.sin(a) * t + Math.cos(a) * h, l - 0.0006); }); };

const parts = {
  torso(mb) {
    robeCloth(mb, R, C.silk, { tint: (a, y, c) => mix(c, C.wine, 0.25 * noise2(a * 3, y * 9)) });
    mb.paint(MAT.SKIN, C.skin).surface(14, 7, (u, v) => { const x = lerp(-0.066, 0.066, u), y = lerp(1.345 + Math.abs(x) * 0.9, 1.462, v); return [x, y, R.front(x, y) + 0.003]; });
    lapels(mb, R, C.under, C.wine, { high: true, width: 0.046, extra: C.lining });
    const FS = frontSpot(R), BS = backSpot(R), on = (S, back) => (x, y, l) => S(x, y, l + R.folds(back ? Math.PI - x / 0.175 : (x / 0.175 + Math.PI * 2) % (Math.PI * 2), y));
    [[0.135, 1.300, 0.026], [0.105, 1.215, 0.020], [-0.150, 1.235, 0.024], [-0.125, 1.330, 0.017]].forEach(([x, y, r], i) => camellia(mb, on(FS), x, y, r, 0.003, i));
    [[0.030, 1.345, 0.034], [-0.075, 1.290, 0.026], [0.110, 1.265, 0.024], [-0.010, 1.245, 0.020]].forEach(([x, y, r], i) => camellia(mb, on(BS, true), x, y, r, 0.003, i));
    // Obi: stiff brocade as tall as a hand, woven with hexagons, and a cord to hold it.
    const weave = (a, v, c) => { const j = Math.floor(v * 5), x = (a * 7 + (j % 2) * 0.5) % 1, y = (v * 5) % 1, d = Math.abs(x - 0.5) * 1.2 + Math.abs(y - 0.5); return v < 0.05 || v > 0.95 ? C.lining : d < 0.16 ? C.petal : d > 0.40 && d < 0.52 ? C.obiDark : c; };
    mb.paint(MAT.CLOTH, C.obi).surface(180, 40, (u, v) => { const a = u * Math.PI * 2, y = lerp(0.985, 1.165, v), { p } = R.on(a, Math.min(1.10, Math.max(1.02, y)), 0), l = Math.hypot(p[0], p[2]), q = l + 0.020 + 0.005 * Math.sin(v * Math.PI); return [(p[0] / l) * q, y, (p[2] / l) * q]; }, false, (u, v) => weave(u * Math.PI * 2, v, shade(C.obi, 0.88 + 0.2 * Math.sin(v * Math.PI))));
    girdle(mb, R, 1.078, 0.0078, C.cord, 0.032); girdle(mb, R, 1.171, 0.0105, C.lining, 0.014);
    const z = R.front(0, 1.078) + 0.036; mb.paint(MAT.METAL, C.gold).blob([0, 1.078, z], 0.0175, 0.0145, 0.0065, 0, 0, 14); mb.paint(MAT.LACQUER, C.petal).blob([0, 1.078, z + 0.006], 0.0100, 0.0085, 0.0040, 0, 0, 12);
    // The bow, tied behind: two wide wings, a knot, and two long ends.
    for (const s of [-1, 1]) {
      mb.paint(MAT.CLOTH, C.obi).surface(60, 40, (u, v) => { const w = lerp(0.046, 0.092, Math.sin(u * Math.PI * 0.62)), y = 1.122 + (v - 0.5) * 2 * w; return [s * (0.012 + u * 0.205), y + 0.012 * Math.sin(u * 3), -0.180 - 0.045 * Math.sin(u * Math.PI) - 0.014 * Math.cos((v - 0.5) * 9) * (1 - u * 0.4)]; }, false, (u, v) => weave(u * 3.1, v, shade(C.obi, 0.85 + 0.25 * Math.cos((v - 0.5) * 9) * (1 - u))));
      mb.paint(MAT.CLOTH, C.lining).surface(12, 8, (u, v) => { const w = 0.088 * Math.cos((v - 0.5) * 2.2); return [s * (0.216 - 0.010 * u), 1.124 + (v - 0.5) * 2 * w, -0.186 + (u - 0.5) * 0.050 * Math.cos((v - 0.5) * 3)]; });
      mb.paint(MAT.CLOTH, C.obi).surface(24, 90, (u, v) => [s * (0.016 + v * 0.050) + (u - 0.5) * lerp(0.058, 0.108, v), 1.095 - v * 0.560, -0.196 - 0.050 * Math.sin(v * 1.9) - 0.006 * Math.cos(u * 9)], false, (u, v) => weave(v * 6.2 + s, u, v > 0.95 ? C.lining : shade(C.obi, 0.92)));
    }
    mb.paint(MAT.CLOTH, C.obiDark).surface(16, 12, (u, v) => { const a = lerp(-1.4, 1.4, u); return [Math.sin(a) * 0.034, lerp(1.065, 1.180, v), -0.196 - Math.cos(a) * 0.034]; }, false, (u, v) => (Math.abs(v - 0.5) < 0.09 ? C.cord : shade(C.obiDark, 1.1)));
  },
  head(mb) {
    buildFace(mb, F);
    const line = hairline([1.678, 1.650, 1.596, 1.608, 1.518]);
    scalp(mb, F, line, { gather: [0, 1.722, -0.070], thick: 0.010 });
    // Lacquered hair: a high roll in front, wings at the sides, a knot on top and a long loop behind.
    const roll = (at, r, k2 = 9) => mb.paint(MAT.CLOTH, C.hair).surface(40, 14, (u, v) => { const b = v * Math.PI * 2, { p, o, y } = at(u); return add(p, add(scale(o, Math.cos(b) * r(u)), scale(y, Math.sin(b) * r(u)))); }, false, (u, v) => shade(C.hair, 0.8 + 1.1 * Math.max(0, Math.sin(v * Math.PI * 2 * k2)) ** 4 + 0.9 * Math.exp(-(((v - 0.22) / 0.05) ** 2))));
    roll((u) => { const a = lerp(-1.25, 1.25, u); return { p: [Math.sin(a) * 0.058, 1.722 - 0.010 * (1 - Math.cos(a)), Math.cos(a) * 0.058 - 0.004], o: [Math.sin(a), 0, Math.cos(a)], y: [0, 1, 0] }; }, (u) => 0.0265 * Math.sin(Math.PI * lerp(0.10, 0.90, u)) ** 0.5);
    for (const s of [-1, 1]) roll((u) => { const t = lerp(-0.5, 1, u); return { p: [s * (0.088 + 0.020 * Math.sin(u * Math.PI)), 1.632 + 0.014 * Math.sin(u * Math.PI) - u * 0.012, 0.045 - (t + 0.5) * 0.095], o: [s, 0, 0], y: [0, 1, 0] }; }, (u) => 0.0300 * Math.sin(Math.PI * lerp(0.12, 0.88, u)) ** 0.6, 7);
    roll((u) => { const a = lerp(-1.5, 1.5, u); return { p: [Math.sin(a) * 0.040, 1.560 + 0.018 * (1 - Math.cos(a)), -0.098 - Math.cos(a) * 0.026], o: [Math.sin(a), 0, -Math.cos(a)], y: [0, 1, 0] }; }, (u) => 0.0310 * Math.sin(Math.PI * lerp(0.12, 0.88, u)) ** 0.5, 7);
    bun(mb, C.hair, [0, 1.758, -0.058], 0.047, { cord: C.cord, turns: 4 });
    for (const s of [-1, 1]) roll((u) => ({ p: [s * (0.018 + u * 0.056), 1.768 + 0.030 * Math.sin(u * Math.PI), -0.082 - 0.016 * u], o: [0, 0, 1], y: [0, 1, 0] }), (u) => 0.0210 * Math.sin(Math.PI * lerp(0.15, 0.80, u)) ** 0.6, 5);
    // Needles. All of them are ornaments, and all of them are not.
    for (const [s, y, zz, up] of [[-1, 1.758, -0.040, 0.030], [-1, 1.774, -0.060, 0.050], [-1, 1.744, -0.072, 0.012], [1, 1.758, -0.040, 0.030], [1, 1.774, -0.060, 0.050], [1, 1.744, -0.072, 0.012]]) { const tip = [s * 0.155, y + up, zz + 0.022]; mb.paint(MAT.METAL, C.steel).beam([-s * 0.040, y - up * 0.3, zz - 0.004], tip, 0.0016, 0.0024, 7); mb.paint(MAT.METAL, C.gold).blob(tip, 0.0062, 0.0062, 0.0062, 0, 0, 9); mb.beam(tip, add(tip, [s * 0.006, 0.002, 0.001]), 0.0034, 0.0010, 6); }
    mb.paint(MAT.LACQUER, C.shell).surface(16, 6, (u, v) => { const a = lerp(-0.95, 0.95, u); return [Math.sin(a) * (0.042 + v * 0.010), 1.742 + v * 0.026 * Math.cos(a), Math.cos(a) * 0.044 - 0.014 + v * 0.006]; }, false, (u, v) => (v > 0.7 ? C.gold : shade(C.shell, 0.8 + 0.6 * noise2(u * 14, v * 5))));
    // Camellias over the left ear, with a fall of silk petals and small gilt plates.
    const at = [[0.104, 1.668, 0.030, 0.024], [0.112, 1.636, 0.050, 0.018], [0.098, 1.698, 0.006, 0.019]];
    for (const [x, y, zz, r] of at) { const n = normalize([1, 0.15, 0.55]), e = normalize([-n[2], 0, n[0]]), w = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]]; flower(mb, (a, b, l) => add([x, y, zz], add(add(scale(e, a), scale(w, b)), scale(n, l * 2 + 0.010 - (a * a + b * b) * 9))), 0, 0, r, 0.002, C.petal, C.heart, x * 40); }
    for (let i = 0; i < 4; i++) { const x = 0.108 + (i % 2) * 0.006, zz = 0.024 + i * 0.012; tube(mb.paint(MAT.CLOTH, C.cord), [[x, 1.640, zz], [x + 0.006, 1.590, zz + 0.002], [x + 0.002, 1.520 - i * 0.008, zz + 0.002]], [0.0009, 0.0009], { sides: 4 }); for (let j = 0; j < 5; j++) mb.paint(MAT.CLOTH, j % 2 ? C.white : C.petal).blob([x + 0.005 - j * 0.0006, 1.620 - j * 0.024 - i * 0.002, zz + 0.002], 0.0062, 0.0074, 0.0062, 0.1, j, 8); mb.paint(MAT.METAL, C.gold).box(x + 0.002, 1.510 - i * 0.008, zz + 0.002, 0.0020, 0.0140, 0.0060); }
  },
  lids(mb) { buildLids(mb, F); },
  upperArm(mb, s) { upperSleeve(mb, s, C.silk, { bulk: 0.80 }); },
  foreArm(mb, s) {
    mb.paint(MAT.CLOTH, C.silk).surface(30, 12, (u, v) => { const a = u * Math.PI * 2, y = lerp(-0.165, 0.074, v), q = (v > 0.70 ? 0.078 * Math.sqrt(Math.max(0, 1 - ((v - 0.70) / 0.30) ** 2)) : lerp(0.068, 0.078, v / 0.70)) + 0.004 * Math.sin(a * 5) * (1 - v); return [Math.cos(a) * q, y, Math.sin(a) * q * 1.2]; }, false, (u, v) => (v < 0.07 ? C.lining : shade(C.silk, 0.9 + 0.3 * noise2(u * 9, v * 6))));
    mb.paint(MAT.CLOTH, C.lining).surface(24, 3, (u, v) => { const a = u * Math.PI * 2, q = lerp(0.063, 0.050, v); return [Math.cos(a) * q, lerp(-0.164, -0.06, v), Math.sin(a) * q * 1.2]; });
    mb.paint(MAT.CLOTH, C.under).surface(20, 3, (u, v) => { const a = u * Math.PI * 2, q = lerp(0.044, 0.042, v); return [Math.cos(a) * q, lerp(-0.176, -0.10, v), Math.sin(a) * q * 1.15]; });
    mb.paint(MAT.SKIN, C.skin).cylinder(0.0215, 0.027, -0.212, -0.05, 12);
  },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) { openHand(mb, C.skin, s, 0.9); for (const [y, zz] of [[-0.168, 0.030], [-0.176, 0.010], [-0.171, -0.010], [-0.150, -0.029]]) mb.paint(MAT.LACQUER, C.petal).blob([s * 0.004 - s * 0.030, y - 0.004, zz], 0.0058, 0.0066, 0.0050, 0, 0, 8); },
  shin(mb) { bareShin(mb, C.under, { muscle: 0, top: -0.26, tint: (u, v) => shade(C.under, 0.95 + 0.05 * v) }); },
  foot(mb, s) { clog(mb, C.under, C.clog, C.cord, s, { mat: MAT.CLOTH }); },
  /** Iron-ribbed fan, open. The leaf is silk; the edge is not. */
  weapon(mb) {
    const n = 11, half = 1.12, at = (t, r) => { const a = lerp(-half, half, t), fold = 0.0040 * (r / 0.3); return [(Math.round(t * 22) % 2 ? 1 : -1) * fold, -Math.cos(a) * r - 0.010, Math.sin(a) * r]; };
    for (let i = 0; i < n; i++) { const t = i / (n - 1), end = i === 0 || i === n - 1; mb.paint(MAT.METAL, end ? [0.30, 0.26, 0.26] : [0.17, 0.15, 0.16]).beam(at(t, -0.055), at(t, 0.300), end ? 0.0050 : 0.0028, end ? 0.0062 : 0.0024, 6); mb.paint(MAT.METAL, C.steel).beam(at(t, 0.300), at(t, 0.322), 0.0036, 0.0004, 5); }
    mb.paint(MAT.CLOTH, C.paper).surface(66, 10, (u, v) => at(u, lerp(0.125, 0.300, v)), false, (u, v) => { const x = u * 2 - 1, y = v; if (v > 0.93 || v < 0.05) return C.gold; const c = Math.hypot((x - 0.32) * 1.5, (y - 0.58) * 1.0), p = Math.hypot((x + 0.42) * 1.5, (y - 0.42) * 1.0); return c < 0.08 || p < 0.05 ? C.heart : c < 0.27 || p < 0.19 ? C.white : shade(mix(C.paper, C.trim, 0.55 * (1 - v)), Math.round(u * 22) % 2 ? 1.05 : 0.86); });
    mb.paint(MAT.METAL, C.gold).blob([0, -0.010, 0], 0.0105, 0.0085, 0.0085, 0, 0, 10);
    tube(mb.paint(MAT.CLOTH, C.cord), [[0, 0.042, 0], [0.004, 0.066, 0.012], [0.002, 0.050, 0.030], [0.001, -0.002, 0.036]], [0.0024, 0.0024], { sides: 5 });
    for (let i = 0; i < 9; i++) mb.paint(MAT.CLOTH, shade(C.cord, 0.8 + (i % 3) * 0.2)).beam([0.001, 0.0, 0.036], [0.001 + Math.cos(i) * 0.006, -0.062 - (i % 3) * 0.004, 0.036 + Math.sin(i) * 0.006], 0.0018, 0.0012, 4);
  },
  weaponL(mb) { parts.weapon(mb); },
  /** Both fans closed, tucked in at the front of the obi. */
  shut(mb) { for (const [x, r] of [[0.075, 0.22], [0.098, 0.30]]) { const a = [x, 1.225, R.front(x, 1.17) + 0.036], b = [x - r * 0.12, 1.035, R.front(x, 1.06) + 0.034]; mb.paint(MAT.METAL, [0.20, 0.17, 0.18]).beam(b, a, 0.0125, 0.0100, 8); mb.paint(MAT.METAL, C.gold).beam(mix(b, a, 0.93), mix(b, a, 1.0), 0.0112, 0.0112, 8); mb.paint(MAT.CLOTH, C.paper).beam(mix(b, a, 0.62), mix(b, a, 0.9), 0.0118, 0.0116, 8); } },
};
/** Long sleeves that nearly touch the ground. `s` is the side. */
const hanging = (s) => strip({
  cols: 5, rows: 11, frame: s > 0 ? 'foreL' : 'foreR', shape: 'long', legs: 0.75, sail: 0.5, radius: 0.018, fine: 8, soft: true, rest: (i, t) => { const y = lerp(-0.150, 0.030, i / 4); return [-s * 0.012 - s * 0.030 * t, y - t * 0.10, -0.066 - t * 0.660]; },
  color: (u, v) => { const x = u * 0.18, y = v * 0.70; for (const [a, b, r, w] of [[0.050, 0.56, 0.046, 0], [0.135, 0.46, 0.034, 1], [0.060, 0.34, 0.028, 0], [0.130, 0.62, 0.030, 0], [0.110, 0.24, 0.018, 1]]) { const d = Math.hypot(x - a, y - b), q = r * (0.82 + 0.18 * Math.cos(5 * Math.atan2(y - b, x - a))); if (d < r * 0.28) return C.heart; if (d < q) return w ? C.white : shade(C.petal, 0.8 + 0.4 * (d / r)); } return v > 0.965 || u < 0.05 ? C.lining : mix(C.silk, C.wine, v ** 1.4); },
  folds: (u, v) => 0.006 * v * Math.sin(u * 14),
});
const HIDE = { R: [0.010, 1.440, 0.215], blade: [0.10, 0.95, 0.10], two: [0], head: [0.06, 0.10, 0.10], body: [-0.02, 0.10, 0], L: [0.200, 1.120, 0.230] };
export default {
  id: 'tsubaki', name: 'Lady Tsubaki', role: "The Regent's spymaster, 35", scale: 0.975, shoulders: 0.80, roomy: 1.05,
  about: 'She owns the finest house in the lantern city and every secret told in it. Fans, needles, poison, perfect manners.',
  parts, weapon: { kind: 'held', two: false, left: 'mirror', reach: 0.34, carry: translation(0, -40, 0) }, gear: [{ mesh: 'shut', on: 'torso', when: 'stowed' }],
  rest: { R: [-0.045, 1.150, 0.255], palmR: [0.55, 0.1, -0.85], L: [0.050, 1.125, 0.275], palmL: [-0.55, 0.1, -0.85], body: [-0.02, 0.06, 0], head: [0.05, 0.02, 0.05], splay: [0, 0], fL: [0.060, 0.04, 0, 0], fR: [-0.060, -0.03, 0, 0], hold: 0.75 }, gait: { stride: 0.56, tight: 0.55 },
  moves: {
    ...FROM_BELT, ...KNEEL,
    hide: { sword: 'out', time: 3.0, cancel: 2.5, blend: 0.3, legs: true, pace: 0.4, on: [[0.05, 'cloth']], keys: [k(0, HIDE), k(0.5, HIDE), k(1.3, { ...HIDE, head: [0.10, -0.04, 0.12], R: [0.010, 1.435, 0.212] }), k(2.4, HIDE), k(3.0, READY, { two: [0], L: [0.17, 1.13, 0.27] })] },
    dance: { sword: 'out', time: 3.2, cancel: 2.9, blend: 0.3, pace: 0, on: [[0.5, 'cloth'], [1.5, 'cloth'], [2.3, 'cloth']], keys: [
      k(0, { R: [-0.24, 1.20, 0.30], blade: [-0.6, 0.5, 0.5], two: [0], L: [0.24, 1.20, 0.30], turn: [0], fL: [0.07, 0.08, 0, 0], fR: [-0.07, -0.08, 0, 0.3] }), k(0.7, { R: [-0.36, 1.66, 0.12], blade: [-0.4, 0.9, 0.1], two: [0], L: [0.40, 1.16, 0.18], body: [-0.08, -0.16, 0.12], head: [0.02, 0.2, 0.10], turn: [0.5], fL: [0.08, 0.14, 0, 0], fR: [-0.05, -0.16, 0, 0.6] }),
      k(1.5, { R: [-0.44, 1.30, 0.10], blade: [-0.9, 0.2, 0.3], two: [0], L: [0.36, 1.62, 0.12], body: [0.04, 0.20, -0.14], head: [0.04, -0.2, -0.10], turn: [3.4], hip: [0, -0.08, 0], fL: [0.07, 0.02, 0, 0.5], fR: [-0.07, 0.04, 0, 0.5] }), k(2.3, { R: [-0.20, 1.44, 0.36], blade: [-0.2, 0.9, 0.3], two: [0], L: [0.34, 1.28, 0.20], body: [0.02, 0.10, 0.04], turn: [Math.PI * 2], hip: [0, -0.14, 0], fL: [0.08, -0.16, 0, 0.7], fR: [-0.07, 0.14, 0, 0], splay: [0.1, 0.1] }), k(3.2, READY, { two: [0], L: [0.17, 1.13, 0.27], turn: [Math.PI * 2] })] },
  },
  signature: { 'Hide a smile': 'hide', 'Fan dance': 'dance' },
  cloth: [
    skirt({ waist: [1.02, 0.166], hem: [0.045, 0.300], rows: 11, legs: 0.56, pleat: 0.008, fine: 7, soft: true, bias: 1.35, color: (u, v) => {
      const x = u * 1.45, y = v * 0.98; if (Math.abs(u - 0.262 - v * 0.010) < 0.009) return C.lining; if (v > 0.968) return C.lining;
      for (let i = 0; i < 26; i++) { const a = (i * 0.618 * 1.45) % 1.45, b = 0.42 + 0.54 * ((i * 0.377) % 1), r = 0.030 + 0.034 * ((i * 0.71) % 1) * (0.5 + b), dx = Math.min(Math.abs(x - a), 1.45 - Math.abs(x - a)), dy = y - b, d = Math.hypot(dx, dy); if (d > r) { if (d < r * 1.55 && Math.abs(Math.sin(Math.atan2(dy, dx) * 1.5 + i)) > 0.93) return C.leaf; continue; } if (d < r * 0.26) return C.heart; if (d < r * (0.82 + 0.18 * Math.cos(5 * Math.atan2(dy, dx) + i))) return i % 3 === 1 ? C.white : shade(C.petal, 0.75 + 0.45 * (d / r)); }
      return mix(shade(C.silk, 0.95 + 0.2 * noise2(u * 26, v * 6)), C.wine, v ** 1.7);
    }, folds: (u, v) => 0.006 * Math.min(1, v * 2) * Math.sin(u * 82 + Math.sin(u * 15) * 2) }),
    hanging(1), hanging(-1),
  ],
};
