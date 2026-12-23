import { MAT } from '../engine/materials.js';
import { add, clamp, lerp, mul, noise2, normalize, rotX, scale, smoothstep, sub, translation } from '../engine/math.js';
import { BODY, band, curve, mix, shade, sleeve, slices, tube } from './figure.js';

/** Clothes and hair that more than one person wears. Colors are always passed in. */
const PI = Math.PI, TAU = PI * 2;
const bell = (d, s) => Math.exp(-(d * d) / (s * s));

/** Half a collar mirrored to the other side, round the back of the neck. Points are [angle from the front, height]. */
export const around = (half) => [...half, [PI, half[half.length - 1][1] + 0.016], ...[...half].reverse().map(([a, y]) => [TAU - a, y])];

/**
 * A robed upper body. `bulk` widens it, `belly` and `bust` push the front out, `waist` draws it in.
 * Everything worn over it can ask `on(angle, height, lift)` for a point on the cloth and the way out.
 */
export function robe({ bulk = 1, belly = 0, bust = 0, waist = 1, open = 0.26, low = 1.20 } = {}) {
  const chest = slices([
    [0.96, 0.170, 0.143, 0.143, 0], [1.06, 0.172, 0.142, 0.142, 0], [1.12, 0.180, 0.148, 0.143, 0], [1.22, 0.191, 0.147, 0.142, 0], [1.32, 0.201, 0.142, 0.143, 0],
    [1.385, 0.192, 0.120, 0.130, 0], [1.425, 0.146, 0.090, 0.108, 0], [1.455, 0.092, 0.068, 0.084, 0], [1.478, 0.066, 0.056, 0.070, 0],
  ].map(([y, w, f, b, z]) => {
    const k = lerp(bulk, 1, smoothstep(1.38, 1.47, y)) * lerp(waist, 1, smoothstep(1.10, 1.30, y));
    return [y, w * k, f * k + belly * bell(y - 1.08, 0.13) + bust * bell(y - 1.285, 0.055), b * k, z];
  }), 2.2);
  const folds = (a, y) => {
    const s = Math.sin(a), c = Math.cos(a), low_ = smoothstep(1.25, 1.14, y) * smoothstep(1.108, 1.130, y), high = smoothstep(1.18, 1.34, y) * smoothstep(1.46, 1.39, y);
    const wander = noise2(s * 2.2 + 3, c * 2.2 + y * 3), gap = c > 0 ? smoothstep(-0.03, 0.02, y - low - Math.abs(s) * open) : 0;
    return -0.004 * gap + (1 - gap) * (0.0065 * low_ * Math.sin(a * 19 + wander * 7) + 0.0060 * high * Math.sin(y * 62 + Math.abs(s) * 9 + wander * 5) * Math.abs(s)
      + 0.016 * smoothstep(1.108, 1.15, y) * (noise2(s * 3.1 + y * 5, c * 3.1 - y * 7) - 0.5) + 0.011 * Math.exp(-(((y - 1.128) / 0.018) ** 2)));      // cloth bags a little over the sash
  };
  /** Point and outward direction on the robe, `lift` metres off it. */
  const on = (a, y, lift = 0) => {
    const p = chest.point(a, y), e = 0.004, u = sub(chest.point(a + e, y), chest.point(a - e, y)), v = sub(chest.point(a, y + e), chest.point(a, y - e));
    const n = normalize([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    return { p: add(p, scale(n, lift)), n };
  };
  /** One collar runs from the sash, round the back of the neck and down again, left over right. */
  const collar = (mb, points, width, color, under, over) => {
    const at = curve(points);
    band(mb.paint(MAT.CLOTH, color), (t) => on(...at(t), lerp(over, under, smoothstep(0.42, 0.58, t)) * smoothstep(1.06, 1.14, at(t)[1])), width, 0.0065, 72);
  };
  return { chest, folds, on, collar, front: (x, y) => chest.front(x, y) };
}

/** The cloth of the robe itself. `dirt` 0..1 stains it towards the sash. */
export function robeCloth(mb, R, color, { dirt = 0, y0 = 1.0, tint } = {}) {
  const top = (a) => 1.476 - 0.125 * smoothstep(0.42, 0.88, Math.cos(a));      // the front is open at the throat
  mb.paint(MAT.CLOTH, color).surface(104, 42, (u, v) => { const a = u * TAU, y = lerp(y0, top(a), v), { p, n } = R.on(a, y); return add(p, scale(n, R.folds(a, y))); }, false, (u, v) => {
    const a = u * TAU, y = lerp(y0, top(a), v), c = shade(color, 1 + R.folds(a, y) * 14), wear = noise2(Math.sin(a) * 4 + 9, Math.cos(a) * 4 + y * 9);
    return tint?.(a, y, c) ?? mix(c, [0.36, 0.29, 0.22], smoothstep(0.50, 0.95, wear) * dirt * smoothstep(1.42, 1.05, y));
  });
}
/** Skin in the opening, with collarbones. `deep` is how low the opening goes. */
export function openChest(mb, R, skin, deep = 1.205) {
  mb.paint(MAT.SKIN, shade(skin, 0.93)).surface(16, 12, (u, v) => {
    const x = lerp(-0.078, 0.078, u), y = lerp(deep + Math.abs(x) * 1.45, 1.458, v);
    return [x, y, R.front(x, y) + 0.004 + 0.003 * bell(Math.abs(x) - 0.030, 0.026) * smoothstep(1.40, 1.30, y)];
  });
  for (const s of [-1, 1]) tube(mb.paint(MAT.SKIN, skin), [[s * 0.010, 1.408, R.front(0.010, 1.408) - 0.003], [s * 0.040, 1.420, R.front(0.04, 1.42) - 0.004], [s * 0.085, 1.440, R.front(0.085, 1.44) - 0.006]], [0.0085, 0.007], { sides: 6 });
}
/** Two collars, a pale one inside a dark one. `high` closes them at the throat for tidy or formal people. */
export function lapels(mb, R, under, trim, { high = false, width = 0.046, extra } = {}) {
  if (high) {
    if (extra) R.collar(mb, around([[-0.05, 1.330], [0.16, 1.385], [0.50, 1.430], [1.0, 1.462], [1.55, 1.482]]), 0.022, extra, 0.004, 0.008);
    R.collar(mb, around([[-0.16, 1.240], [0.06, 1.335], [0.40, 1.402], [0.90, 1.448], [1.50, 1.472]]), 0.028, under, 0.007, 0.012);
    R.collar(mb, around([[-0.40, 1.075], [-0.20, 1.180], [0.16, 1.310], [0.66, 1.408], [1.45, 1.455]]), width, trim, 0.013, 0.020);
    return;
  }
  R.collar(mb, around([[-0.16, 1.160], [0.10, 1.262], [0.40, 1.348], [0.86, 1.428], [1.50, 1.468]]), 0.030, under, 0.006, 0.011);
  R.collar(mb, around([[-0.40, 1.075], [-0.14, 1.180], [0.24, 1.292], [0.72, 1.394], [1.45, 1.452]]), width, trim, 0.013, 0.020);
}
/** A sash of `turns` layers between two heights. `tint(angle, across, color)` can weave a pattern in. */
export function sash(mb, R, color, { top = 1.102, bottom = 0.985, turns = 3, lift = 0.014, tint } = {}) {
  const h = (top - bottom) / turns / 2;
  for (let k = 0; k < turns; k++) {
    const y = top - h - k * h * 2, wave = (a) => (turns > 1 ? 0.004 : 0) * Math.sin(a * 2 + k * 2.1);
    mb.paint(MAT.CLOTH, color).surface(72, 8, (u, v) => {
      const a = u * TAU, t = v * 2 - 1, { p } = R.on(a, clamp(y, 0.97, 1.2), 0), l = Math.hypot(p[0], p[2]), r = l + lift + 0.005 * Math.sqrt(1 - t * t) + (turns > 1 ? 0.0016 * Math.sin(v * 16 + k + Math.sin(a * 3) * 2) : 0) + (k % 2) * 0.002;
      return [(p[0] / l) * r, y + t * h * 1.12 + wave(a), (p[2] / l) * r];
    }, false, (u, v) => { const c = shade(color, 0.74 + 0.45 * Math.sin(v * PI) ** 0.5); return tint?.(u * TAU, v, c) ?? c; });
  }
}
/** Cord or belt lying on the body at a height, `lift` off it. */
export function girdle(mb, R, y, r, color, lift = 0.020, mat = MAT.CLOTH) {
  tube(mb.paint(mat, color), Array.from({ length: 33 }, (_, i) => { const { p } = R.on((i / 32) * TAU, clamp(y, 0.97, 1.4), 0), l = Math.hypot(p[0], p[2]); return [p[0] * (1 + lift / l), y, p[2] * (1 + lift / l)]; }), [r, r], { sides: 7, segs: 64 });
}
/** A tied bow with two tails, centred at `at` and facing away from the body. */
export function bow(mb, at, color, { size = 1, tail = 1, tip = null, back = true } = {}) {
  const z = back ? -1 : 1, q = (x, y, d) => add(at, [x * size, y * size, z * d * size]);
  mb.paint(MAT.CLOTH, color).blob(q(0, 0, 0), 0.032 * size, 0.034 * size, 0.026 * size, 0.15, 5, 12);
  for (const s of [-1, 1]) {
    const loop = curve([q(s * 0.012, 0.004, 0.010), q(s * 0.060, 0.048, 0.028), q(s * 0.112, 0.040, 0.010), q(s * 0.106, -0.008, 0.014), q(s * 0.050, -0.014, 0.026), q(s * 0.012, -0.004, 0.014)]);
    band(mb.paint(MAT.CLOTH, shade(color, 1.12)), (t) => ({ p: loop(t), n: normalize([s * Math.cos(t * PI) * 0.2, Math.sin(t * PI * 2 + 1.4), 0.05]) }), 0.046 * size, 0.004, 24);
    const fall = curve([q(s * 0.010, -0.016, 0.019), q(s * 0.030, -0.081 * tail, 0.046), q(s * 0.044, -0.156 * tail, 0.076), q(s * 0.050, (-0.211 + s * 0.02) * tail, 0.096)]);
    band(mb.paint(MAT.CLOTH, color), (t) => ({ p: fall(t), n: normalize([s * 0.2 * Math.sin(t * 5), 0.3, z]) }), (t) => lerp(0.030, 0.048, t) * size, 0.004, 18, (t) => (tip && t > 0.88 ? tip : shade(color, 0.95 + 0.15 * Math.sin(t * 14))));
  }
}
/** Open coat over the robe: back and sides, leaving `gap` radians clear on each side of the front. Its tails are cloth, see garments.js. */
export function haori(mb, R, color, { gap = 0.42, trim = null, lift = 0.020, y0 = 0.99, tint } = {}) {
  const gapAt = (y) => lerp(gap, gap + 0.10, smoothstep(1.10, 1.44, y));
  mb.paint(MAT.CLOTH, color).surface(88, 30, (u, v) => { const y = lerp(y0, 1.470, v), a = lerp(gapAt(y), TAU - gapAt(y), u), { p, n } = R.on(a, y); return add(p, scale(n, lift + R.folds(a + 0.7, y) * 0.8)); }, false,
    (u, v) => { const y = lerp(y0, 1.470, v), a = lerp(gapAt(y), TAU - gapAt(y), u), c = shade(color, 1 + R.folds(a + 0.7, y) * 11); return tint?.(a, y, c) ?? c; });
  const edge = curve(around([[gapAt(1.0), 1.0], [gapAt(1.12), 1.12], [gapAt(1.25), 1.25], [gapAt(1.36), 1.36], [0.92, 1.43], [1.5, 1.462]]));
  band(mb.paint(MAT.CLOTH, trim ?? shade(color, 0.7)), (t) => R.on(...edge(t), lift + 0.003), 0.034, 0.007, 72);
}
/** Paint a shape on the back or front of the robe: returns spot(x, y, lift) -> point. */
export const backSpot = (R, lift0 = 0) => (x, y, lift) => R.on(PI - x / 0.175, y, lift0 + lift).p;
export const frontSpot = (R, lift0 = 0) => (x, y, lift) => R.on(x / 0.175, y, lift0 + lift).p;
export function disc(mb, spot, cx, cy, r0, r1, lift, color, mat = MAT.CLOTH, n = 28) {
  mb.paint(mat, color).surface(n, 3, (u, v) => { const r = lerp(r0, r1, v), a = u * TAU; return spot(cx + Math.cos(a) * r, cy + Math.sin(a) * r, lift); });
}
/** Five-petalled flower. */
export function flower(mb, spot, cx, cy, r, lift, petal, heart, turn = 0) {
  for (let i = 0; i < 5; i++) { const a = turn + (i / 5) * TAU; disc(mb, spot, cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, 0, r * 0.52, lift + (i % 2) * 0.0008, shade(petal, 0.88 + (i % 3) * 0.12), MAT.CLOTH, 12); }
  disc(mb, spot, cx, cy, 0, r * 0.26, lift + 0.0022, heart, MAT.CLOTH, 10);
}
/** Square patch sewn on with visible stitches. */
export function mend(mb, R, a, y, w, h, color, thread) {
  const at = (u, v, l) => { const A = a + (u - 0.5) * w, Y = y + (v - 0.5) * h + u * 0.006; return R.on(A, Y, R.folds(A, Y) + l).p; };
  mb.paint(MAT.CLOTH, color).surface(8, 8, (u, v) => at(u, v, 0.0022));
  for (let i = 0; i < 20; i++) { const k = ((i % 5) + 0.5) / 5, e = Math.floor(i / 5), q = (d) => (e < 2 ? at(k, e + d, 0.0036) : at(e - 2 + d, k, 0.0036)); mb.paint(MAT.CLOTH, thread).beam(q(-0.09), q(0.09), 0.0011, 0.0011, 4); }
}

// ---------------------------------------------------------------- arms

/** Close upper sleeve. `bulk` for heavy arms. */
export function upperSleeve(mb, s, color, { bulk = 1, dirt = 0 } = {}) {
  sleeve(mb.paint(MAT.CLOTH, color), [[-0.300, 0.093], [-0.20, 0.086], [-0.08, 0.084], [-0.01, 0.081], [0.025, 0.066], [0.048, 0.034], [0.056, 0.003]].map(([y, r]) => [y, r * bulk]),
    { segs: 32, folds: 5, depth: 0.04, crease: 0.10, seed: s + 2, tint: (u, v) => mix(shade(color, 0.92 + 0.16 * noise2(u * 6 + s, v * 5)), [0.36, 0.29, 0.22], dirt * smoothstep(0.5, 0.9, noise2(u * 5 + 4, v * 4 + s))) });
}
/** Wide lower sleeve with a lining and a band at the hem. `wide` and `long` shape it. */
export function wideSleeve(mb, s, color, lining, trim, { wide = 1, long = 1, band: hem = 0.022 } = {}) {
  const style = { segs: 40, folds: 6, depth: 0.075, crease: 0.08, seed: s * 3 + 5, squash: 1.18 }, end = -0.150 * long;
  sleeve(mb.paint(MAT.CLOTH, color), [[end, 0.118 * wide], [end * 0.6, 0.106 * lerp(1, wide, 0.7)], [-0.02, 0.092], [0.02, 0.084], [0.055, 0.050], [0.075, 0.004]], { ...style, tint: (u, v) => shade(color, 0.84 + 0.18 * v + 0.10 * Math.cos(u * PI * 12) + 0.10 * noise2(u * 7, v * 4)) });
  sleeve(mb.paint(MAT.CLOTH, lining), [[end + 0.001, 0.113 * wide], [end * 0.4, 0.092], [0.02, 0.070]], style);
  sleeve(mb.paint(MAT.CLOTH, trim), [[end - hem * 0.7, 0.1225 * wide], [end + hem * 0.3, 0.1205 * wide]], style);
}
/** Sleeve rolled or tied up at the elbow. */
export function rolledSleeve(mb, s, color, lining) {
  sleeve(mb.paint(MAT.CLOTH, color), [[-0.045, 0.082], [-0.01, 0.092], [0.03, 0.086], [0.06, 0.055], [0.078, 0.004]], { segs: 32, folds: 5, depth: 0.05, crease: 0.12, seed: s + 7 });
  for (const [y, r] of [[-0.040, 0.076], [-0.056, 0.070]]) mb.at(translation(0, y, 0), () => mb.paint(MAT.CLOTH, lining).surface(28, 8, (u, v) => { const a = u * TAU, b = v * TAU, q = r + Math.cos(b) * 0.013; return [Math.cos(a) * q, Math.sin(b) * 0.013 + 0.003 * Math.sin(a * 3), Math.sin(a) * q]; }));
}
/** Bare arm. `muscle` 0 is slight, 1 is strong, 2 is a giant. */
export function bareArm(mb, s, skin, part, muscle = 0.5, tint) {
  const m = muscle, upper = part === 'upper';
  mb.paint(MAT.SKIN, skin).surface(26, 26, (u, v) => {
    const a = u * TAU, c = Math.cos(a), q = Math.sin(a), y = upper ? lerp(-0.285, 0.055, v) : lerp(-0.212, 0.030, v);
    let r = upper ? lerp(0.040, 0.046, v) + 0.012 * m : lerp(0.026, 0.040, smoothstep(0, 0.8, v)) + 0.006 * m;
    if (upper) {
      r += (0.008 + 0.018 * m) * bell(y + 0.02, 0.055) * (0.6 + 0.4 * c * s) + (0.004 + 0.016 * m) * (bell(y + 0.150, 0.060) * Math.max(0, q) + 0.8 * bell(y + 0.130, 0.065) * Math.max(0, -q));
      r *= Math.sqrt(Math.max(0, 1 - Math.max(0, (y - 0.005) / 0.052) ** 2)) * 0.98 + 0.001;
    } else r += (0.004 + 0.012 * m) * bell(y + 0.050, 0.050) * (0.7 + 0.3 * c * s);
    return [c * r, y, q * r];
  }, false, (u, v) => tint?.(u, v, skin) ?? shade(skin, 0.94 + 0.10 * noise2(u * 6, v * 6)));
}
/** Strips of cloth wound along a limb from y0 to y1, over a radius that goes r0 to r1. */
export function wrapping(mb, y0, y1, r0, r1, color, { turns = 7, squash = 1.08, dirt = 0.3 } = {}) {
  mb.paint(MAT.CLOTH, color).surface(24, 36, (u, v) => { const a = u * TAU, turn = (v * turns + u) % 1, r = lerp(r0, r1, v) + 0.0030 * turn; return [Math.cos(a) * r, lerp(y0, y1, v), Math.sin(a) * r * squash]; }, false,
    (u, v) => { const turn = (v * turns + u) % 1; return mix(shade(color, 0.62 + 0.5 * turn), [0.24, 0.18, 0.13], dirt * noise2(u * 5 + 2, v * 8)); });
}
/** Cloth forearm guard with splints and cords. */
export function bracer(mb, s, cloth, splint, cord, { mat = MAT.LACQUER, bulk = 1 } = {}) {
  const R = (y) => lerp(0.0295, 0.041, (y + 0.212) / 0.172) * bulk;
  wrapping(mb, -0.212, -0.02, 0.0295 * bulk, 0.043 * bulk, cloth, { turns: 9 });
  for (let i = 0; i < 5; i++) {
    const a = (s > 0 ? 0 : PI) + (i - 2) * 0.50, at = (y, k) => [Math.cos(a) * (R(y) + k), y, Math.sin(a) * (R(y) + k) * 1.08];
    tube(mb.paint(mat, splint), [at(-0.196, 0.004), at(-0.14, 0.006), at(-0.075, 0.005)], (t) => 0.0068 * bulk * Math.sin(PI * clamp(t, 0.06, 0.94)) ** 0.3, { sides: 8, segs: 10 });
  }
  for (const y of [-0.186, -0.150, -0.110]) mb.at(translation(0, y, 0), () => { const r = R(y) + 0.009; mb.paint(MAT.CLOTH, cord).lathe([[r - 0.004, -0.0035], [r + 0.0015, 0], [r - 0.004, 0.0035]], 20, 1.05); });
}
/** Curved panel of laced plates hanging over the outside of a limb, for shoulders and shins. */
export function lamellar(mb, s, plate, cord, metal, { rows = 5, plates = 6, r = 0.104, grow = 0.005, step = 0.0385, span = 1.0, top = 0.014, rivets = false, seed = 0 } = {}) {
  const spot = (a, y, q) => [s * (Math.cos(a) * q - 0.012), y, Math.sin(a) * q * 1.12];
  for (let j = 0; j < rows; j++) for (let i = 0; i < plates; i++) {
    const y = top - j * step, q = r + j * grow, a0 = lerp(-span, span, i / plates), a1 = lerp(-span, span, (i + 1) / plates) - 0.012, am = (a0 + a1) / 2;
    mb.paint(rivets ? MAT.METAL : MAT.LACQUER, shade(plate, 0.68 + (((i * 7 + j * 5 + seed) % 5) * 0.10))).surface(4, 6, (u, v) => {
      const e = Math.sin(PI * u) ** 0.4 * 0.0035, lip = v > 0.9 || v < 0.05 ? -0.002 : 0;
      return spot(lerp(a0, a1, u), y + lerp(0.020, -step * 0.68, v), q + e + lip + (v - 0.5) * 0.007);
    });
    if (rivets) mb.paint(MAT.METAL, metal).blob(spot(am, y - step * 0.3, q + 0.006), 0.0055, 0.0055, 0.0055, 0, 0, 7);
    else for (const k of [0.40, 0.60]) { const a = lerp(a0, a1, k); tube(mb.paint(MAT.CLOTH, cord), [spot(a, y + 0.021, q + 0.0062), spot(a, y + 0.002, q + 0.0060), spot(a, y - 0.022, q + 0.0086)], [0.0017, 0.0017], { sides: 5, segs: 4 }); }
  }
  tube(mb.paint(MAT.METAL, metal), Array.from({ length: 13 }, (_, i) => spot(lerp(-span - 0.04, span + 0.04, i / 12), top + 0.026, r - 0.002)), [0.0055, 0.0055], { sides: 7, segs: 24 });
}

// ---------------------------------------------------------------- legs

const soft = (rows) => (y) => {
  let i = 0;
  while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
  const t = clamp((y - rows[i][0]) / (rows[i + 1][0] - rows[i][0]), 0, 1);
  return lerp(rows[i][1], rows[i + 1][1], t * t * (3 - 2 * t));
};
/** Trouser leg in deep pressed pleats. Thigh and shin share the same folds, so they meet at the knee. */
export function pleats(mb, color, rows, hem, { n = 9, dust: dusty = 0.60, tint } = {}) {
  const at = soft(rows), y0 = rows[0][0], y1 = rows[rows.length - 1][0];
  // A pressed pleat rises slowly and drops sharply.
  const saw = (a) => { const t = (((a * n) / (PI * 2)) % 1 + 1) % 1; return t < 0.72 ? t / 0.72 : (1 - t) / 0.28; };
  // Over a bent knee the pleats are pulled flat.
  const flat = (y) => (hem ? smoothstep(0.09, -0.02, y) : 1);
  const point = (u, v) => {
    const a = u * PI * 2, y = lerp(y0, y1, v), r = at(y), c = Math.cos(a), s = Math.sin(a), give = (noise2(c * 1.5 + y * 6, s * 1.5 - y * 5) - 0.5) * smoothstep(0.02, 0.16, Math.abs(y - (hem ? 0 : -BODY.thigh)));
    const k = r * (0.955 + 0.115 * lerp(0.5, saw(a + give * 0.10), flat(y)) + 0.07 * give);
    return [c * k, y, s * k];
  };
  const dye = (u, v) => {
    const a = u * PI * 2, y = lerp(y0, y1, v), base = shade(color, 0.58 + 0.56 * lerp(0.6, saw(a), flat(y)) + 0.12 * noise2(u * 14, v * 9));
    const dust = hem ? smoothstep(-0.14, -0.30, y + 0.05 * noise2(u * 11, 3)) : 0;
    return mix(tint?.(a, y, base) ?? base, [0.27, 0.21, 0.16], dust * dusty);
  };
  mb.paint(MAT.CLOTH, color).surface(n * 9, 14, point, false, dye);
  if (hem) mb.paint(MAT.CLOTH, shade(color, 0.42)).surface(n * 9, 2, (u, v) => { const p = point(u, 0), k = lerp(0.86, 1.012, v); return [p[0] * k, p[1] + 0.012 * v, p[2] * k]; });
}
/** Wide trousers in one go: `part` is 'thigh' or 'shin', `wide` scales them. */
export function hakama(mb, color, part, { wide = 1, ...style } = {}) {
  if (part === 'thigh') pleats(mb, color, [[-0.505, 0.122], [-0.470, 0.149], [-0.25, 0.146], [0, 0.120], [0.05, 0.095]].map(([y, r]) => [y, r * wide]), false, style);
  else pleats(mb, color, [[-0.295, 0.176], [-0.20, 0.170], [-0.08, 0.160], [0.0, 0.156], [0.05, 0.146], [0.10, 0.108], [0.128, 0.060], [0.140, 0.004]].map(([y, r]) => [y, r * wide]), true, style);
}
/** Trousers that puff at the knee and are gathered into the leg wraps. */
export function gathered(mb, color, part, { wide = 1 } = {}) {
  const dye = (u, v) => shade(color, 0.80 + 0.25 * noise2(u * 12, v * 5) + 0.10 * Math.cos(u * TAU * 6));
  if (part === 'thigh') sleeve(mb.paint(MAT.CLOTH, color), [[-0.500, 0.100], [-0.45, 0.124], [-0.25, 0.128], [0, 0.112], [0.05, 0.09]].map(([y, r]) => [y, r * wide]), { segs: 36, folds: 6, depth: 0.05, crease: 0.10, seed: 3, tint: dye });
  else sleeve(mb.paint(MAT.CLOTH, color), [[-0.205, 0.056], [-0.17, 0.086], [-0.09, 0.118], [0.0, 0.124], [0.06, 0.106], [0.10, 0.060], [0.112, 0.004]].map(([y, r]) => [y, r * wide]), { segs: 36, folds: 7, depth: 0.10, crease: 0.12, seed: 5, tint: dye });
}
/** Bare lower leg and knee. Under a long skirt `top` can leave the knee out. */
export function bareShin(mb, skin, { muscle = 0.5, tint, top = 0.055 } = {}) {
  mb.paint(MAT.SKIN, skin).surface(24, 26, (u, v) => {
    const a = u * TAU, c = Math.cos(a), s = Math.sin(a), y = lerp(-BODY.shin - 0.01, top, v);
    let r = lerp(0.034, 0.054, smoothstep(-0.42, -0.07, y)) + 0.006 * muscle + (0.012 + 0.012 * muscle) * bell(y + 0.130, 0.075) * Math.max(0, -s) + 0.006 * bell(y - 0.005, 0.030) * Math.max(0, s);
    r *= Math.sqrt(Math.max(0, 1 - Math.max(0, (y + 0.005) / 0.062) ** 2)) + 0.001;
    return [c * r, y, s * r];
  }, false, (u, v) => tint?.(u, v, skin) ?? shade(skin, 0.90 + 0.14 * noise2(u * 5, v * 7)));
}
/** Leg wraps and the cords that hold them. */
export function gaiters(mb, color, cord, { top = -0.17, bulk = 1 } = {}) {
  wrapping(mb, -BODY.shin - 0.005, top, 0.041 * bulk, 0.058 * bulk, color);
  mb.paint(MAT.CLOTH, cord);
  for (const y of [top - 0.02, top - 0.05]) mb.at(translation(0, y, 0), () => { const r = lerp(0.041, 0.058, (y + 0.415) / (top + 0.415)) * bulk; mb.lathe([[r, -0.004], [r + 0.0085, 0], [r, 0.004]], 20, 1.06); });
}

// ---------------------------------------------------------------- hair

/** One lock of hair along points, thickest near its root. */
export const lock = (mb, hair, points, r, tone = 1, flat = 0.55) => tube(mb.paint(MAT.CLOTH, shade(hair, tone)), points, (t) => r * Math.sin(PI * clamp(0.18 + t * 0.80, 0, 1)) ** 0.8, { sides: 5, segs: 14, flat });
/** Height of the hairline by angle from the front: brow, temple, sideburn, behind the ear, nape. */
export const hairline = ([brow, temple = brow - 0.030, side = 1.588, ear = 1.606, nape = 1.510]) => {
  const edge = curve([[brow], [brow + 0.002], [brow - 0.009], [temple], [side], [ear], [lerp(ear, nape, 0.5)], [nape + 0.012], [nape + 0.002], [nape]]);
  return (a) => edge(Math.abs(a) / PI)[0];
};
/** Hair tied at `knot` and falling down the back. `sway` bends it to one side. */
export function ponytail(mb, hair, cord, { knot = [0, 1.668, -0.122], len = 0.27, n = 20, r = 0.0078, sway = 0.010, spread = 1, out = 0.066 } = {}) {
  mb.paint(MAT.CLOTH, cord);
  for (const k of [0, 1, 2]) mb.at(mul(translation(knot[0], knot[1] + 0.001 - k * 0.003, knot[2] - 0.002 - k * 0.007), rotX(-1.15)), () => mb.lathe([[0.017, -0.004], [0.0225, 0], [0.017, 0.004]], 14));
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, q = 0.013 * Math.sqrt((i + 0.5) / n), dx = Math.cos(a) * q, dz = Math.sin(a) * q, l = len * (0.92 + 0.16 * Math.sin(i * 5.3)), k = (1.6 + (i % 4) * 0.35) * spread, x = knot[0];
    tube(mb.paint(MAT.CLOTH, shade(hair, 0.8 + (i % 3) * 0.3)), [add(knot, [dx, dz * 0.5, -0.004]), [x + dx * 1.2, knot[1] + 0.004 + dz, knot[2] - out * 0.6], [x + dx * k, knot[1] - 0.17 * l, knot[2] - out + dz], [x + dx * k * 1.1 + sway * 0.4, knot[1] - 0.58 * l, knot[2] - out + 0.004 + dz], [x + dx * k * 0.8 + sway, knot[1] - 0.97 * l, knot[2] - out + 0.018 + dz * 0.6]],
      (t) => r * (t < 0.7 ? 1 : 1 - ((t - 0.7) / 0.3) ** 1.6 * 0.96), { sides: 5, segs: 14 });
  }
}
/** A coil of hair, wound round itself. */
export function bun(mb, hair, at, r, { cord, turns = 3 } = {}) {
  mb.paint(MAT.CLOTH, hair).surface(26, 16, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI, k = r * (1 + 0.05 * Math.sin(v * turns * TAU + a)); return add(at, [Math.cos(a) * Math.cos(b) * k, Math.sin(b) * k * 0.82, Math.sin(a) * Math.cos(b) * k]); }, false, (u, v) => shade(hair, 0.75 + 0.45 * Math.sin(v * turns * TAU + u * TAU) ** 2));
  if (cord) mb.at(translation(at[0], at[1] - r * 0.55, at[2]), () => mb.paint(MAT.CLOTH, cord).lathe([[r * 0.72, -0.006], [r * 0.86, 0], [r * 0.72, 0.006]], 18));
}
/** Hair hanging loose from the crown, between two angles measured from the front. */
export function looseHair(mb, f, { from = 1.1, to = PI, len = 0.30, n = 34, r = 0.0085, rough = 0.02, start = 1.665 } = {}) {
  for (const s of [-1, 1]) for (let i = 0; i < n / 2; i++) {
    const k = (i + 0.5) / (n / 2), a = s * lerp(from, to, k), L = len * (0.80 + 0.35 * noise2(i * 3.1, s + 5)), top = f.skull.point(a, start), out = normalize([top[0], 0, top[2]]);
    const q = (d, lift) => add([top[0], start - d, top[2]], [out[0] * lift + Math.sin(i * 7.7 + d * 20) * rough * d * 2, 0, out[2] * lift + Math.cos(i * 5.1 + d * 17) * rough * d * 2]);
    lock(mb, f.hair, [add(top, [-out[0] * 0.02, 0.022, -out[2] * 0.02]), q(0.02, 0.012), q(L * 0.35, 0.017), q(L * 0.7, 0.014), q(L, 0.006)], r, 0.7 + (i % 4) * 0.2, 0.5);
  }
}
/** Beard of separate hairs from the jaw. `full` 0..1 runs it up towards the ears. */
export function beard(mb, f, color, { len = 0.05, n = 40, full = 0.5, r = 0.0032, point = 0.5 } = {}) {
  for (let i = 0; i < n; i++) {
    const k = ((i + 0.5) / n) * 2 - 1, a = k * lerp(0.35, 1.35, full), row = i % 3, y = 1.484 + Math.abs(k) ** 1.6 * 0.055 * full + row * 0.007, p = f.skull.point(a, y);
    p[2] += f.relief(p[0], y) * smoothstep(0.3, 0.8, Math.cos(a));
    const L = len * (1 - Math.abs(k) * point) * (0.8 + 0.4 * noise2(i * 1.7, 2)), o = normalize([p[0], 0, p[2]]);
    lock(mb, color, [add(p, [-o[0] * 0.004, 0.006, -o[2] * 0.004]), add(p, [o[0] * 0.006, -0.004, o[2] * 0.008]), add(p, [o[0] * 0.004 - p[0] * 0.15, -L * 0.6, o[2] * 0.012]), add(p, [-p[0] * 0.35, -L, o[2] * 0.004])], r, 0.75 + (i % 4) * 0.17, 0.7);
  }
}
export function moustache(mb, f, color, { len = 0.03, n = 9, droop = 0.5, r = 0.0026 } = {}) {
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const k = i / (n - 1), x = 0.003 + k * 0.016, y = 1.5415 - k * 0.004, e = x + len * (0.55 + 0.45 * k) * (1 - droop * 0.5), d = 0.006 + len * droop * (0.6 + k * 0.6);
    lock(mb, color, [[s * x, y, f.z(x, y) + 0.001], [s * lerp(x, e, 0.5), y - d * 0.3, f.z(Math.min(0.045, lerp(x, e, 0.5)), y - d * 0.3) + 0.004], [s * e, y - d, f.z(Math.min(0.05, e), Math.max(1.48, y - d)) + 0.005]], r, 0.8 + (i % 3) * 0.2, 0.7);
  }
}

// ---------------------------------------------------------------- odds and ends

/** Cloth wound round the neck. */
export function neckWrap(mb, color, { turns = 2, thick = 1, wide = 1, y = 1.452, tint } = {}) {
  for (const [r, k, dy, dip, seed] of [[0.021, 1.00, 0, 0.020, 1], [0.019, 0.90, 0.022, 0.012, 4]].slice(0, turns)) {
    const ring = (a) => [Math.sin(a) * 0.104 * k * wide, y + dy - Math.cos(a) * dip + 0.004 * Math.sin(a * 3 + seed), Math.cos(a) * 0.092 * k * wide - 0.010];
    mb.paint(MAT.CLOTH, color).surface(60, 14, (u, v) => {
      const a = u * TAU, b = v * TAU, p = ring(a), out = normalize([p[0], 0, p[2] + 0.01]);
      const w = r * thick * (1 + 0.16 * Math.sin(b * 5 + a * 2 + seed) + 0.25 * (noise2(Math.sin(a) * 4 + seed, Math.cos(a) * 4 + v * 3) - 0.5));
      return add(add(p, scale(out, Math.cos(b) * w * 0.85)), [0, Math.sin(b) * w * 1.15, 0]);
    }, false, (u, v) => { const c = shade(color, 0.82 + 0.26 * Math.sin(v * PI * 10 + u * PI * 4 + seed)); return tint?.(u, v, c) ?? c; });
  }
}
/** Foot, bare or in a sock, on a wooden clog with two teeth. The ankle is at the origin. */
export function clog(mb, foot, wood, cord, s, { mat = MAT.SKIN, high = 0 } = {}) {
  const w = (t) => 0.043 + 0.006 * Math.sin(t * PI);
  mb.paint(MAT.WOOD, wood).surface(18, 4, (u, v) => { const a = u * TAU, k = v < 0.25 || v > 0.75 ? 0 : 1; return [Math.cos(a) * w(0.5) * (v === 0 || v === 1 ? 0 : 1) * (0.94 + 0.06 * k), (v < 0.5 ? -0.062 : -0.050), 0.046 + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.7 * 0.128 * (v === 0 || v === 1 ? 0 : 1)]; });
  mb.box(0, -0.071 - high / 2, -0.006, 0.084, 0.020 + high, 0.022).box(0, -0.071 - high / 2, 0.092, 0.084, 0.020 + high, 0.022);
  mb.paint(mat, foot).surface(20, 14, (u, v) => { const a = u * TAU, zz = lerp(-0.062, 0.120, v), end = Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 6)), h = lerp(0.040, 0.014, smoothstep(0.30, 1, v)), q = lerp(0.027, 0.039, smoothstep(0.2, 0.85, v)); return [Math.cos(a) * q * end, -0.048 + h * 0.92 + Math.sin(a) * h * end, zz]; });
  for (let i = 0; i < 5; i++) mb.paint(mat, shade(foot, 0.98 - (i % 2) * 0.06)).blob([-s * (0.027 - i * 0.0135), -0.036 - i * 0.001, 0.130 - i * i * 0.0025], i ? 0.0075 : 0.0115, i ? 0.0080 : 0.0105, i ? 0.018 : 0.022, 0, 0, 8);
  mb.paint(mat, foot).cylinder(0.034, 0.038, -0.028, 0.060, 14);
  mb.paint(MAT.CLOTH, cord);
  for (const k of [-1, 1]) tube(mb, [[-s * 0.012, -0.050, 0.112], [-s * 0.010, -0.018, 0.098], [k * 0.026, -0.012, 0.062], [k * 0.041, -0.050, 0.020]], [0.0065, 0.0065], { sides: 6 });
}
/** Straw sandal on a bare foot. */
export { sandalFoot } from './figure.js';

/** Cloth tied over the head and knotted under the chin. */
export function headscarf(mb, f, color, { pattern } = {}) {
  const brow = (a) => lerp(1.668, 1.500, smoothstep(0.9, 2.4, Math.abs(a))) - 0.030 * bell(Math.abs(a) - 1.35, 0.35);
  mb.paint(MAT.CLOTH, color).surface(72, 22, (u, v) => {
    const a = (u * 2 - 1) * PI, y = lerp(brow(a), f.skull.y1, v ** 0.9), p = f.skull.point(a, y), n = normalize([p[0], (p[1] - 1.60) * 0.9, p[2]]);
    return add(p, scale(n, 0.017 + 0.004 * Math.sin(a * 7 + v * 6) * (1 - v) + (Math.cos(a) < -0.3 ? 0.014 : 0) * (1 - v)));
  }, false, (u, v) => { const c = shade(color, 0.85 + 0.25 * noise2(u * 14, v * 6)); return pattern?.(u, v, c) ?? c; });
  const edge = (a) => { const p = f.skull.point(a, brow(a)); return add(p, scale(normalize([p[0], 0, p[2]]), 0.018)); };
  tube(mb.paint(MAT.CLOTH, shade(color, 0.85)), Array.from({ length: 25 }, (_, i) => edge(lerp(-1.45, 1.45, i / 24))), [0.0070, 0.0070], { sides: 7, segs: 48 });
  for (const s of [-1, 1]) tube(mb.paint(MAT.CLOTH, color), [edge(s * 1.4), [s * 0.084, 1.560, 0.018], [s * 0.066, 1.500, 0.040], [s * 0.022, 1.466, 0.068], [0, 1.462, 0.074]], (t) => lerp(0.017, 0.009, t), { sides: 8, segs: 20, flat: 0.5 });
  mb.blob([0, 1.460, 0.078], 0.013, 0.011, 0.010, 0.2, 1, 9);
  for (const s of [-1, 1]) tube(mb, [[0, 1.460, 0.082], [s * 0.018, 1.444, 0.096], [s * 0.026, 1.412, 0.104]], [0.007, 0.012], { sides: 7, flat: 0.4 });
}
/** Small brass bell hanging from its loop at the origin. */
export function bell_(mb, brass, r = 0.016) {
  mb.paint(MAT.METAL, brass).surface(20, 14, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI; return [Math.cos(a) * Math.cos(b) * r, -r * 1.35 + Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r]; });
  mb.at(translation(0, -r * 1.35, 0), () => mb.lathe([[r * 0.98, -r * 0.12], [r * 1.10, 0], [r * 0.98, r * 0.12]], 20));
  mb.paint(MAT.METAL, [0.05, 0.04, 0.02]).box(0, -r * 2.05, 0, r * 1.35, r * 0.34, r * 0.22).blob([0, -r * 1.95, r * 0.55], r * 0.22, r * 0.22, r * 0.22, 0, 0, 6).blob([0, -r * 1.95, -r * 0.55], r * 0.22, r * 0.22, r * 0.22, 0, 0, 6);
  mb.paint(MAT.METAL, brass).surface(12, 6, (u, v) => { const a = u * TAU, b = v * TAU, q = r * 0.30 + Math.cos(b) * r * 0.09; return [Math.cos(a) * q, Math.sin(a) * q - r * 0.10, Math.sin(b) * r * 0.09]; });
}
/** Rolled paper or cloth from a to b, with its spiral showing at the ends. */
export function roll(mb, a, b, r, color, cord) {
  mb.paint(MAT.CLOTH, color).beam(a, b, r, r, 14);
  const at = (t) => mix(a, b, t), d = normalize(sub(b, a));
  for (const [p, o] of [[a, -1], [b, 1]]) mb.paint(MAT.CLOTH, shade(color, 0.6)).beam(add(p, scale(d, o * 0.0005)), add(p, scale(d, o * 0.002)), r * 0.62, r * 0.62, 12).paint(MAT.CLOTH, shade(color, 1.1)).beam(p, add(p, scale(d, o * 0.003)), r * 0.34, r * 0.34, 10);
  if (cord) for (const t of [0.42, 0.5, 0.58]) mb.paint(MAT.CLOTH, cord).beam(at(t - 0.018), at(t + 0.018), r * 1.12, r * 1.12, 14);
}
/** Turn a piece modelled along -Y so it runs along `down` from `at`. */
export function hangAt(at, down, front = [0, 0, 1]) {
  const y = normalize(scale(down, -1)), d = front[0] * y[0] + front[1] * y[1] + front[2] * y[2], z = normalize(sub(front, scale(y, d)));
  return [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0], 0, ...y, 0, ...z, 0, ...at, 1];
}
