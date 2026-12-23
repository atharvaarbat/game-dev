import { MAT } from '../engine/materials.js';
import { add, clamp, cross, lerp, noise2, normalize, scale, smoothstep, sub, translation } from '../engine/math.js';
import { STRIDE } from '../engine/mesh.js';

/**
 * Building blocks for people: a face made from a handful of numbers, hands with fingers, hair,
 * and cloth that follows the body under it. Metres; feet at y = 0, facing +z, right hand at -x.
 */
const PI = Math.PI;

/** The skeleton everyone shares. Taller, smaller or broader people are scaled as a whole. */
export const BODY = {
  hip: 0.92, hipWidth: 0.1, thigh: 0.45, shin: 0.41, ankle: 0.08,
  shoulder: [0.215, 1.37, 0], upperArm: 0.27, foreArm: 0.25,
};
const bell = (d, s) => Math.exp(-(d * d) / (s * s));
export const shade = (c, k) => c.map((x) => x * k);
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

/** Smooth curve through rows of numbers, spaced by their first column. */
function through(rows) {
  const slope = rows.map((_, i) => {
    const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)];
    return a.map((v, k) => (b[k] - v) / (b[0] - a[0]));
  });
  return (y) => {
    let i = 0;
    while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
    const a = rows[i], b = rows[i + 1], h = b[0] - a[0], t = clamp((y - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    return a.map((v, k) => v * (2 * t3 - 3 * t2 + 1) + slope[i][k] * h * (t3 - 2 * t2 + t) + b[k] * (3 * t2 - 2 * t3) + slope[i + 1][k] * h * (t3 - t2));
  };
}

/**
 * A body part described by horizontal slices: [y, half width, reach forward, reach back, centre z].
 * `power` above 2 makes the slices squarer. point(0, y) is the middle of the front, and +90 degrees is +x.
 */
export function slices(rows, power = 2) {
  const smooth = through(rows), e = 2 / power, pow = (v) => Math.sign(v) * Math.abs(v) ** e;
  // Asked for hundreds of thousands of times while a figure is built, so the curve is worked out once.
  const N = 600, low = rows[0][0], span = rows[rows.length - 1][0] - low, table = Array.from({ length: N + 1 }, (_, i) => smooth(low + (span * i) / N));
  const at = (y) => {
    const f = clamp((y - low) / span, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i, a = table[i], b = table[i + 1];
    return [y, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t];
  };
  return {
    y0: rows[0][0], y1: rows[rows.length - 1][0],
    point(a, y) {
      const [, w, f, b, cz] = at(y), s = Math.sin(a), c = Math.cos(a);
      return [w * pow(s), y, cz + (c > 0 ? f : b) * pow(c)];
    },
    /** Same for the back. */
    rear(x, y) {
      const [, w, , b, cz] = at(y);
      return cz - b * Math.max(0, 1 - Math.abs(x / w) ** power) ** (1 / power);
    },
    /** Height of the front surface above a spot (x, y). */
    front(x, y) {
      const [, w, f, , cz] = at(y);
      return cz + f * Math.max(0, 1 - Math.abs(x / w) ** power) ** (1 / power);
    },
  };
}

/** Curve through points; returns t in 0..1 -> position. */
export function curve(points) {
  const at = through(points.map((p, i) => [i / (points.length - 1), ...p]));
  return (t) => at(t).slice(1);
}

/** Round cord, lock of hair or finger along a curve. `r(t)` or a pair of radii; `flat` squashes it. */
export function tube(mb, points, r, { sides = 6, segs = points.length * 3, flat = 1, up = [0, 1, 0], tint } = {}) {
  const at = curve(points), radius = typeof r === 'function' ? r : (t) => lerp(r[0], r[1], t), rings = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, y = normalize(sub(at(Math.min(1, t + 0.01)), at(Math.max(0, t - 0.01))));
    const x = normalize(cross(y, Math.abs(y[0] * up[0] + y[1] * up[1] + y[2] * up[2]) > 0.97 ? [0.3, 0.2, 1] : up));
    rings.push({ p: at(t), x, z: cross(x, y), r: Math.max(1e-4, radius(t)) });
  }
  return mb.surface(sides, segs, (u, v) => {
    const f = v * segs, i = Math.min(segs - 1, Math.floor(f)), t = f - i, A = rings[i], B = rings[i + 1], a = u * PI * 2, c = Math.cos(a), s = Math.sin(a) * flat;
    return A.p.map((_, k) => lerp(A.p[k] + (A.x[k] * c + A.z[k] * s) * A.r, B.p[k] + (B.x[k] * c + B.z[k] * s) * B.r, t));
  }, false, tint);
}

/** Flat strip of cloth lying on a surface. `path(t)` gives { p, n }: a point and the way out from the surface. */
export function band(mb, path, width, thick, segs = 24, tint) {
  const w = typeof width === 'function' ? width : () => width;
  return mb.surface(segs, 3, (u, v) => {
    const { p, n } = path(u), a = path(Math.max(0, u - 0.01)).p, b = path(Math.min(1, u + 0.01)).p;
    const side = normalize(cross(n, sub(b, a))), k = v * 3, edge = Math.min(k, 3 - k, 1), across = v < 0.5 ? -0.5 + 0.08 * edge : 0.5 - 0.08 * edge;
    const s = k >= 1 && k <= 2 ? lerp(-0.42, 0.42, k - 1) : across;
    return add(p, add(scale(side, s * w(u)), scale(n, thick * edge)));
  }, false, tint);
}

/** Patch painted on the front of a shape, between two heights for each x. */
function patch(mb, z, x0, x1, low, high, lift, n = 10, rows = 4) {
  return mb.surface(n, rows, (u, v) => {
    const x = lerp(x0, x1, u), y = lerp(low(x), Math.max(low(x), high(x)), v);
    return [x, y, z(x, y) + lift];
  });
}

/** Cloth tube around -Y with folds: radius ripples by `depth`, and creases wander with `seed`. */
export function sleeve(mb, rows, { segs = 28, folds = 7, depth = 0.05, crease = 0.05, seed = 0, squash = 1, tint } = {}) {
  const at = through([...rows].sort((a, b) => a[0] - b[0])), y0 = Math.min(...rows.map((r) => r[0])), y1 = Math.max(...rows.map((r) => r[0]));
  return mb.surface(segs, 14, (u, v) => {
    const y = lerp(y0, y1, v), a = (u % 1) * PI * 2, c = Math.cos(a), s = Math.sin(a);
    const wander = noise2(c * 1.6 + seed * 5.1 + y * 16, s * 1.6 - y * 11 + seed) - 0.5;
    const r = at(y)[1] * (1 + depth * (1 - v * 0.7) * Math.cos(a * folds + wander * 1.5) + crease * wander * 2);
    return [c * r, y, s * r * squash];
  }, false, tint);
}

// ---------------------------------------------------------------- head

/** Everything that makes one face different from another. */
export const FACE = {
  skin: [0.80, 0.55, 0.40], hair: [0.045, 0.042, 0.055], iris: [0.16, 0.085, 0.045], lips: [0.74, 0.38, 0.29],
  jaw: 1, wide: 1, nose: 1, eyeOpen: 1, eyeTilt: 0.0012, brow: 1, browTilt: 0.0035, cheek: 1, stubble: 0.55, scar: false, tired: 0.6,
  eyeSize: 1, wrinkles: 0, lash: 1, blush: 1, white: [0.70, 0.66, 0.62], browColor: null, neck: 1,
  // Shape of the whole face: `short` below 1 lifts the chin, `taper` narrows the jaw, `soft` 0..1 rounds off brow, chin and hollows, `full` thickens the lips.
  short: 1, taper: 0, soft: 0, full: 1, irisSize: 1,
  tint: null,                    // (x, y, angle, color) -> color, for paint, dirt or burns
};

export function face(options = {}) {
  const f = { ...FACE, ...options };
  const skull = slices([
    [1.468, 0.001, 0.001, 0.001, 0.050], [1.4735, 0.026 * f.jaw, 0.026, 0.040, 0.052], [1.490, 0.047 * f.jaw, 0.052, 0.060, 0.036], [1.515, 0.0615 * f.jaw, 0.072, 0.075, 0.018],
    [1.545, 0.0695 * f.wide, 0.082, 0.086, 0.007], [1.575, 0.0745 * f.wide, 0.087, 0.095, 0.002], [1.605, 0.0770 * f.wide, 0.088, 0.102, 0], [1.640, 0.0780, 0.088, 0.105, 0],
    [1.670, 0.0745, 0.082, 0.100, 0], [1.695, 0.0600, 0.064, 0.080, 0], [1.712, 0.0350, 0.036, 0.046, 0], [1.719, 0.001, 0.001, 0.001, 0],
  ], 2.25);
  /** What rises from and sinks into the smooth skull. */
  const relief = (x, y) => {
    const ax = Math.abs(x), n = clamp((1.609 - y) / 0.047, 0, 1), tip = smoothstep(1.553, 1.562, y) * smoothstep(1.622, 1.600, y);
    return tip * lerp(0.0065, 0.0215, n ** 1.25) * f.nose * bell(x, lerp(0.0062, 0.0092, n))
      + 0.0068 * f.nose * bell(ax - 0.0115, 0.0055) * bell(y - 1.5625, 0.0052)
      - 0.0085 * (1 - 0.35 * f.soft) * bell(ax - 0.030, 0.0165) * bell(y - 1.604, 0.0105)
      + 0.0045 * (1 - f.soft) * bell(ax - 0.028, 0.021) * bell(y - 1.6225, 0.0072)
      + 0.0050 * f.cheek * bell(ax - 0.047, 0.018) * bell(y - 1.580, 0.013)
      + (0.0050 * f.soft - 0.0035 * f.cheek * (1 - f.soft)) * bell(ax - 0.044, 0.018) * bell(y - 1.540, 0.016)
      + 0.0045 * bell(x, 0.024) * bell(y - 1.527, 0.014) + 0.0022 * f.full * bell(x, 0.015) * (bell(y - 1.5315, 0.0038) + bell(y - 1.5215, 0.0042))
      - 0.0025 * bell(x, 0.020) * bell(y - 1.5268, 0.0022) - 0.0018 * bell(x, 0.020) * bell(y - 1.507, 0.007)
      - 0.0015 * bell(x, 0.0035) * bell(y - 1.543, 0.006) + 0.0055 * (1 - 0.6 * f.soft) * bell(x, 0.019) * bell(y - 1.487, 0.0115);
  };
  const z = (x, y) => skull.front(x, y) + relief(x, y);
  return { ...f, skull, z, relief };
}

export function buildFace(mb, f) {
  const { skull, z, relief } = f;
  const at = (a, y) => {
    const p = skull.point(a, y);
    p[2] += relief(p[0], y) * smoothstep(0.35, 0.75, Math.cos(a));
    return p;
  };
  // More of the mesh goes to the front, where the features are.
  const turn = (u) => { const s = u * 2 - 1; return PI * (0.42 * s + 0.58 * s * s * s); };
  const height = (v) => (v < 0.82 ? lerp(skull.y0, 1.645, v / 0.82) : lerp(1.645, skull.y1, (v - 0.82) / 0.18));
  const begin = mb.size;
  mb.paint(MAT.SKIN, f.skin).surface(96, 100, (u, v) => at(turn(u), height(v)), false, (u, v) => {
    const y = height(v), a = turn(u), [x] = at(a, y), ax = Math.abs(x), front = smoothstep(0.1, 0.6, Math.cos(a));
    const beard = f.stubble * front * smoothstep(1.553, 1.535, y) * smoothstep(0, 0.012, Math.abs(y - 1.527) + Math.max(0, ax - 0.018));
    let c = mix(f.skin, mul3(f.skin, [0.62, 0.62, 0.68]), beard * 0.6);
    c = mix(c, mul3(f.skin, [1.06, 0.80, 0.76]), front * f.blush * (0.5 * bell(ax - 0.043, 0.020) * bell(y - 1.572, 0.014) + 0.55 * bell(x, 0.012) * bell(y - 1.563, 0.008)));
    const arc = Math.max(0, 1 - (x / (0.0225 - 0.004 * f.soft)) ** 2) ** 0.7, up = y > 1.5268, reach = (up ? 0.0052 : 0.0068) * f.full * arc;
    c = mix(c, up ? shade(f.lips, 0.86) : f.lips, 0.85 * front * smoothstep(1.25, 0.65, Math.abs(y - 1.5268) / Math.max(reach, 1e-4)));
    c = mix(c, mul3(f.skin, [0.60, 0.48, 0.50]), front * f.tired * bell(ax - 0.029, 0.017) * bell(y - 1.5975, 0.0085));
    if (f.wrinkles) {
      // Lines of age: across the forehead, out from the eyes, and from the nose down past the mouth.
      const brow = [1.637, 1.646, 1.655].reduce((v, h) => v + bell(y - h - 0.0015 * Math.cos(x * 60), 0.0012), 0) * bell(x, 0.046);
      const crow = [-0.5, 0, 0.5].reduce((v, k) => v + bell(y - 1.603 - (ax - 0.046) * k, 0.0011), 0) * smoothstep(0.045, 0.049, ax) * smoothstep(0.064, 0.055, ax);
      const fold = bell(ax - 0.017 - (1.563 - y) * 0.42, 0.0016) * smoothstep(1.515, 1.527, y) * smoothstep(1.568, 1.558, y);
      const bag = bell(y - 1.5915 - 0.0018 * ((ax - 0.030) / 0.012) ** 2, 0.0011) * bell(ax - 0.030, 0.013);
      c = mix(c, mul3(f.skin, [0.50, 0.42, 0.42]), clamp(front * f.wrinkles * (brow * 0.6 + crow * 0.7 + fold + bag * 0.8), 0, 0.85));
    }
    return f.tint ? f.tint(x, y, a, c) : c;
  });

  for (const s of [-1, 1]) {
    const cx = s * 0.0305, half = 0.0142 * f.eyeSize, cy = 1.6030, along = (x) => clamp(((x - cx) * s) / half, -1, 1);      // -1 at the nose, 1 at the temple
    const ball = (x, y) => z(x, y) + 0.0020 * bell(x - cx, 0.011) * bell(y - cy, 0.007);      // the eyeball under the lids
    const slant = (x) => cy + along(x) * f.eyeTilt;
    const top = (x) => slant(x) + 0.0058 * f.eyeOpen * f.eyeSize * Math.sqrt(1 - along(x) ** 2) ** 0.8, low = (x) => slant(x) - 0.0042 * f.eyeOpen * f.eyeSize * (1 - along(x) ** 2);
    const x0 = cx - half, x1 = cx + half;
    const disc = (r, lift, color, mat = MAT.PLASTER, oy = 0.0006, ox = 0) => patch(mb.paint(mat, color), ball, cx + ox - r, cx + ox + r,
      (x) => Math.max(low(x), slant(cx) + oy - Math.sqrt(Math.max(0, r * r - (x - cx - ox) ** 2))),
      (x) => Math.min(top(x), slant(cx) + oy + Math.sqrt(Math.max(0, r * r - (x - cx - ox) ** 2))), lift, 14);
    patch(mb.paint(MAT.PLASTER, f.white), ball, x0, x1, low, top, 0.0010, 18);
    disc(0.0050 * f.eyeSize * f.irisSize, 0.0014, shade(f.iris, 0.30));
    disc(0.0042 * f.eyeSize * f.irisSize, 0.0018, f.iris);
    disc(0.0021 * f.eyeSize * f.irisSize, 0.0022, [0.008, 0.008, 0.010]);
    disc(0.0010 * f.eyeSize, 0.0026, [1.7, 1.7, 1.7], MAT.PLASTER, 0.0026, -0.0014);
    const ink = shade(f.hair, 0.8);
    patch(mb.paint(MAT.CLOTH, ink), z, x0 - 0.0006, x1 + 0.0012, (x) => top(x) - 0.0007, (x) => top(x) + (0.0012 + 0.0006 * along(x)) * f.lash, 0.0032, 18);
    patch(mb.paint(MAT.SKIN, mul3(f.skin, [0.45, 0.36, 0.36])), z, x0 + 0.002, x1, (x) => low(x) - 0.0009, (x) => low(x) - 0.0001, 0.0014, 14);
    patch(mb.paint(MAT.SKIN, mul3(f.skin, [0.50, 0.42, 0.42])), z, x0 + 0.001, x1 + 0.001, (x) => top(x) + 0.0030, (x) => top(x) + 0.0037, 0.0008, 14);
    // Eyebrow: thick by the nose, thinning to the temple, made of separate hairs.
    const arch = (x) => { const t = clamp(((x - cx) * s + 0.0165) / 0.037, 0, 1); return [1.6175 + f.browTilt * (t - 0.25) + 0.0035 * Math.sin(t * PI) - t * t * 0.0015, lerp(0.0032, 0.0009, t) * f.brow * smoothstep(-0.05, 0.12, t)]; };
    patch(mb.paint(MAT.CLOTH, shade(f.browColor ?? f.hair, 1.3)), z, cx - 0.019, cx + 0.021, (x) => arch(x)[0] - arch(x)[1], (x) => arch(x)[0] + arch(x)[1], 0.0011, 20);
    for (let i = 0; i < 40; i++) {
      const t = 0.08 + 0.90 * (i / 39), x = cx + s * lerp(-0.0165, 0.0205, t), y = 1.6175 + f.browTilt * (t - 0.25) + 0.0035 * Math.sin(t * PI) - t * t * 0.0015, h = lerp(0.0036, 0.0014, t) * f.brow;
      const p = (dx, dy) => [x + s * dx, y + dy, z(x + s * dx, y + dy) + 0.0016];
      tube(mb.paint(MAT.CLOTH, f.browColor ?? f.hair), [p(0, -h * 0.9), p(0.0020, -h * 0.1), p(0.0056, h * 0.6)], [0.0008, 0.0002], { sides: 4, segs: 3 });
    }
    // Ear: a rim curled around a hollow, with its lobe.
    const ear = (dy, dz, out) => [s * (0.0775 * f.wide + out), 1.588 + dy, -0.004 + dz];
    mb.paint(MAT.SKIN, shade(f.skin, 0.86)).blob(ear(-0.001, -0.002, 0.001), 0.006, 0.026, 0.014, 0, 0, 12);
    tube(mb.paint(MAT.SKIN, mul3(f.skin, [1.02, 0.86, 0.82])), [ear(0.004, 0.012, 0.002), ear(0.024, 0.010, 0.006), ear(0.031, -0.004, 0.009), ear(0.020, -0.018, 0.011), ear(-0.004, -0.015, 0.009), ear(-0.024, 0.001, 0.004), ear(-0.026, 0.008, 0.001)],
      (t) => 0.0034 + 0.0018 * bell(t - 0.88, 0.12), { sides: 7, segs: 20 });
    tube(mb, [ear(0.016, 0.001, 0.006), ear(0.005, -0.007, 0.007), ear(-0.008, -0.003, 0.006)], [0.0018, 0.0022], { sides: 5 });
    // Nostril
    mb.paint(MAT.SKIN, mul3(f.skin, [0.22, 0.14, 0.13])).blob([s * 0.0065, 1.5558, z(s * 0.0065, 1.5572) - 0.0010], 0.0030, 0.0014, 0.0030, 0, 0, 8);
  }

  // The line between the lips is what reads from afar. Their color is part of the skin.
  const w = 0.0215 - 0.004 * f.soft, bow = (x) => 1 - (x / w) ** 2, line = (x) => 1.5268 - 0.0014 * (x / w) ** 2 + 0.0005 * bell(x, 0.005);
  patch(mb.paint(MAT.SKIN, shade(f.lips, 0.20)), z, -w * 1.06, w * 1.06, (x) => line(x) - 0.0006 * bow(x / 1.07), (x) => line(x) + 0.0006 * bow(x / 1.07), 0.0012, 24);

  if (f.scar) {
    // An old cut over the left cheek, and through the eyebrow above it.
    const cut = (from, to, r) => tube(mb.paint(MAT.SKIN, mul3(f.skin, [1.22, 0.92, 0.88])), Array.from({ length: 7 }, (_, i) => {
      const t = i / 6, x = lerp(from[0], to[0], t) + Math.sin(t * 9) * 0.0006, y = lerp(from[1], to[1], t);
      return [x, y, z(x, y) + 0.0003];
    }), (t) => r * Math.sin(PI * clamp(t, 0.04, 0.96)) ** 0.6, { sides: 5, segs: 18 });
    cut([0.0500, 1.5900], [0.0330, 1.5480], 0.0016);
    cut([0.0440, 1.6300], [0.0400, 1.6120], 0.0013);
  }

  if (f.short !== 1 || f.taper) for (let o = begin; o < mb.size; o += STRIDE) {
    const d = mb.data, y = d[o + 1], down = clamp((1.572 - y) / 0.104, 0, 1);
    if (y < 1.572) d[o + 1] = 1.572 - (1.572 - y) * f.short;
    d[o] *= 1 - f.taper * down ** 1.3;
    d[o + 2] -= 0.05 * f.taper * down;
  }

  // Neck with the two tendons that run down to the collarbones.
  mb.paint(MAT.SKIN, shade(f.skin, 0.90)).surface(32, 8, (u, v) => {
    const a = u * PI * 2, y = lerp(1.37, 1.53, v), r = lerp(0.060, 0.049, smoothstep(0, 0.6, v)) * f.neck;
    const x = Math.sin(a), c = Math.cos(a), tendon = 0.006 * (1 - f.soft) * bell(Math.abs(x) - lerp(0.25, 0.75, v), 0.16) * Math.max(0, c);
    return [x * (r + tendon), y, c * (r + tendon) * 0.98 - 0.012 + v * 0.008];
  });
  if (f.soft < 0.5) mb.blob([0, 1.452, 0.044], 0.0085, 0.011, 0.008, 0, 0, 8);
}
const mul3 = (a, b) => a.map((v, i) => v * b[i]);

/** Closed eyelids, drawn over the eyes for a blink. */
export function buildLids(mb, f) {
  for (const s of [-1, 1]) {
    const cx = s * 0.0305, half = 0.0150 * f.eyeSize, along = (x) => clamp((x - cx) / half, -1, 1);
    patch(mb.paint(MAT.SKIN, shade(f.skin, 0.88)), f.z, cx - half, cx + half, (x) => 1.603 - 0.0044 * f.eyeSize * (1 - along(x) ** 2), (x) => 1.603 + 0.0062 * f.eyeSize * (1 - along(x) ** 2), 0.0048, 14);
    patch(mb.paint(MAT.CLOTH, f.hair), f.z, cx - half, cx + half, (x) => 1.603 - 0.0050 * (1 - along(x) ** 2), (x) => 1.6036 - 0.0038 * (1 - along(x) ** 2), 0.0052, 14);
  }
}

/** Hair combed back over the skull. `line(a)` is the height of the hairline at angle a from the front. */
export function scalp(mb, f, line, { thick = 0.007, gather = [0, 1.66, -0.12] } = {}) {
  mb.paint(MAT.CLOTH, f.hair).surface(120, 18, (u, v) => {
    const a = (u * 2 - 1) * PI, low = line(a), y = lerp(low, f.skull.y1, v ** 0.85), p = f.skull.point(a, y);
    // Grooves run from the hairline back to where the hair is tied.
    const groove = 0.0016 * Math.sin(a * 46 + 3 * Math.sin(a * 7)) + 0.0011 * Math.sin(a * 83 + v * 3), k = thick * smoothstep(0, 0.12, v) + groove * smoothstep(0, 0.2, v) * (1 - v) ;
    const n = normalize([p[0], (p[1] - 1.60) * 0.9, p[2]]);
    return add(p, scale(n, k));
  }, false, (u, v) => shade(f.hair, 0.75 + 0.6 * noise2(u * 90, v * 2.5) + 0.25 * bell(v - 0.45, 0.18)));
  // Combed locks laid over it, all heading for the knot.
  for (let i = 0; i < 26; i++) {
    const a = lerp(-2.0, 2.0, i / 25), low = line(a) + 0.002, start = f.skull.point(a, low), mid = f.skull.point(a * 1.18, lerp(low, 1.70, 0.55)), late = f.skull.point(a > 0 ? 2.5 : -2.5, 1.672);
    const lift = (p, k) => add(p, scale(normalize([p[0], (p[1] - 1.6) * 0.9, p[2]]), k));
    tube(mb.paint(MAT.CLOTH, shade(f.hair, 0.8 + (i % 3) * 0.25)), [lift(start, 0.001), lift(mid, thick + 0.002), lift(late, thick + 0.001), gather], (t) => 0.0075 * (0.35 + Math.sin(PI * clamp(t, 0, 0.9)) * 0.8), { sides: 5, segs: 9, flat: 0.45 });
  }
}

// ---------------------------------------------------------------- hands

const nail = (mb, skin, p, r) => mb.paint(MAT.SKIN, mix(skin, [0.95, 0.80, 0.72], 0.55)).blob(p, r * 0.75, r * 0.5, r * 0.75, 0, 0, 6);

/** Fist closed around a rod along Y through the origin. The wrist is towards -z, `s` is the side of the body. */
export function fist(mb, skin, s) {
  mb.paint(MAT.SKIN, skin);
  // Back of the hand, from wrist to knuckles.
  mb.surface(16, 10, (u, v) => {
    const a = u * PI * 2, t = v, z = lerp(-0.066, 0.024, t), h = lerp(0.024, 0.040, smoothstep(0, 0.6, t)), w = lerp(0.021, 0.0125, smoothstep(0, 0.7, t)), end = Math.sqrt(Math.max(0, 1 - Math.max(0, t - 0.86) ** 2 / 0.0196));
    return [s * lerp(0.004, 0.027, smoothstep(0, 0.75, t)) + Math.cos(a) * w * end, -0.003 + Math.sin(a) * h * end, z];
  });
  mb.blob([-s * 0.004, -0.004, -0.030], 0.020, 0.033, 0.020, 0, 0, 10);
  for (let i = 0; i < 4; i++) {
    const y = -0.034 + i * 0.0195, r = [0.0098, 0.0102, 0.0098, 0.0086][i], k = [1, 1.05, 1, 0.9][i];
    mb.paint(MAT.SKIN, shade(skin, 0.98 - (i % 2) * 0.05));
    tube(mb, [[s * 0.027, y, 0.010], [s * 0.030, y, 0.029 * k], [s * 0.012, y + 0.001, 0.041 * k], [-s * 0.012, y + 0.002, 0.038 * k], [-s * 0.027, y + 0.002, 0.022], [-s * 0.026, y + 0.001, 0.002]],
      (t) => r * (1 + 0.10 * bell(t - 0.22, 0.09) + 0.08 * bell(t - 0.62, 0.09)) * Math.sqrt(1 - clamp((t - 0.90) / 0.10, 0, 1) ** 2 * 0.9), { sides: 8, segs: 16 });
    mb.blob([s * 0.0305, y, 0.0245 * k], r * 1.05, r * 1.0, r * 1.05, 0, 0, 7);
  }
  mb.paint(MAT.SKIN, shade(skin, 0.95));
  tube(mb, [[-s * 0.002, -0.020, -0.040], [-s * 0.022, -0.036, -0.026], [-s * 0.029, -0.045, -0.002], [-s * 0.020, -0.047, 0.022]], (t) => lerp(0.0145, 0.0100, t) * Math.sqrt(1 - clamp((t - 0.88) / 0.12, 0, 1) ** 2 * 0.9), { sides: 8, segs: 12 });
  nail(mb, skin, [-s * 0.026, -0.050, 0.014], 0.0080);
}

/** Relaxed hand hanging along -Y from the wrist at the origin, palm towards the body. */
export function openHand(mb, skin, s, curl = 1) {
  mb.paint(MAT.SKIN, skin).surface(16, 10, (u, v) => {
    const a = u * PI * 2, w = lerp(0.024, 0.039, smoothstep(0, 0.6, v)), d = lerp(0.019, 0.0125, v), end = Math.sqrt(Math.max(0, 1 - Math.max(0, v - 0.88) ** 2 / 0.0144));
    return [s * 0.002 + Math.cos(a) * d * end, -v * 0.092, Math.sin(a) * w * end];
  });
  for (let i = 0; i < 4; i++) {
    const z0 = 0.029 - i * 0.0190, len = [0.070, 0.078, 0.073, 0.057][i], r = [0.0092, 0.0094, 0.0090, 0.0080][i], c = curl * (0.75 + i * 0.16);
    mb.paint(MAT.SKIN, shade(skin, 0.99 - (i % 2) * 0.05));
    tube(mb, [[s * 0.004, -0.074, z0], [s * 0.004, -0.090, z0 * 1.04], [-s * 0.006 * c, -0.090 - len * 0.45, z0 * 1.05], [-s * 0.022 * c, -0.090 - len * 0.80, z0], [-s * 0.034 * c, -0.090 - len * 0.98, z0 * 0.96]],
      (t) => r * (1 + 0.08 * bell(t - 0.45, 0.08)) * lerp(1.05, 0.86, t) * Math.sqrt(1 - clamp((t - 0.90) / 0.10, 0, 1) ** 2 * 0.9), { sides: 8, segs: 14, up: [0, 0, 1] });
  }
  mb.paint(MAT.SKIN, shade(skin, 0.95));
  tube(mb, [[-s * 0.004, -0.018, 0.018], [-s * 0.012, -0.046, 0.042], [-s * 0.018, -0.076, 0.050], [-s * 0.022, -0.098, 0.046]], (t) => lerp(0.0145, 0.0095, t) * Math.sqrt(1 - clamp((t - 0.88) / 0.12, 0, 1) ** 2 * 0.9), { sides: 8, segs: 12 });
}

// ---------------------------------------------------------------- feet

/** Split-toed sock in a woven straw sandal. The ankle is at the origin, the ground 8 cm below. `s` = side. */
export function sandalFoot(mb, { sock, straw, cord }, s) {
  const outline = (t) => { const k = Math.sin(PI * clamp(t * 0.94 + 0.04, 0, 1)) ** 0.42; return k * lerp(0.036, 0.051, smoothstep(0.15, 0.75, t)); };
  const z = (t) => lerp(-0.078, 0.176, t);
  // Sole: rope rows across, bound by a rope around the edge.
  for (let i = 1; i < 22; i++) {
    const t = i / 22, w = outline(t) * 0.97;
    mb.paint(MAT.CLOTH, shade(straw, 0.78 + (i % 2) * 0.26)).beam([-w, -0.0705, z(t)], [w, -0.0705, z(t)], 0.0082, 0.0082, 6);
  }
  const edge = Array.from({ length: 25 }, (_, i) => { const a = i / 24, t = a < 0.5 ? a * 2 : 2 - a * 2; return [(a < 0.5 ? 1 : -1) * outline(t), -0.0690, z(t)]; });
  tube(mb.paint(MAT.CLOTH, shade(straw, 0.9)), edge, [0.0075, 0.0075], { sides: 6, segs: 48 });
  // Sock: heel, arch, and a big toe set apart from the rest.
  mb.paint(MAT.CLOTH, sock).surface(20, 14, (u, v) => {
    const a = u * PI * 2, zz = lerp(-0.066, 0.125, v), end = Math.sqrt(Math.max(0, 1 - (2 * clamp(v, 0, 1) - 1) ** 6)), h = lerp(0.043, 0.0175, smoothstep(0.30, 1, v)), w = lerp(0.030, 0.043, smoothstep(0.2, 0.85, v));
    return [Math.cos(a) * w * end, -0.060 + h * 0.92 + Math.sin(a) * h * end, zz];
  });
  mb.blob([-s * 0.024, -0.044, 0.138], 0.0165, 0.0165, 0.033, 0, 0, 10);
  mb.blob([s * 0.014, -0.046, 0.128], 0.0275, 0.0150, 0.032, 0, 0, 10);
  mb.cylinder(0.038, 0.041, -0.030, 0.075, 14);
  // Cords: up between the toes, over the instep, round the ankle.
  mb.paint(MAT.CLOTH, cord);
  for (const k of [-1, 1]) {
    tube(mb, [[-s * 0.006, -0.060, 0.128], [-s * 0.004, -0.024, 0.112], [k * 0.030, -0.018, 0.070], [k * 0.048, -0.060, 0.022]], [0.0055, 0.0055], { sides: 6 });
    tube(mb, [[k * 0.047, -0.060, 0.010], [k * 0.043, -0.012, 0.012], [k * 0.020, 0.016, 0.040], [-k * 0.010, 0.022, 0.041]], [0.0048, 0.0048], { sides: 6 });
  }
  mb.at(translation(0, 0.030, 0), () => mb.lathe([[0.0405, -0.006], [0.0475, 0], [0.0405, 0.006]], 18));
  mb.at(translation(0, 0.046, 0), () => mb.lathe([[0.0400, -0.006], [0.0465, 0], [0.0400, 0.006]], 18));
  mb.blob([0.006, 0.034, 0.044], 0.010, 0.008, 0.007, 0.1, 1, 7).beam([0.006, 0.032, 0.046], [0.022, 0.008, 0.052], 0.0035, 0.002, 5).beam([0.004, 0.032, 0.046], [-0.012, 0.004, 0.052], 0.0035, 0.002, 5);
}

// ---------------------------------------------------------------- swords

/** Grip bound in crossed cord over pale ray skin, along Y from y0 (guard) to y1 (pommel). */
export function grip(mb, y0, y1, { cord, gold, r = 0.0135 }) {
  const oval = 1.35, n = Math.round((y1 - y0) / 0.024);
  const ring = (a, y, k = 1) => [Math.cos(a) * r * k, y, Math.sin(a) * r * oval * k];
  mb.paint(MAT.CLOTH, [0.86, 0.82, 0.72]).surface(14, 2, (u, v) => ring(u * PI * 2, lerp(y0, y1, v)));
  for (const way of [-1, 1]) for (const phase of [0, PI]) {
    const segs = n * 6, at = (t) => { const a = phase + way * t * n * PI * 0.5; return { p: ring(a, lerp(y0 + 0.006, y1 - 0.004, t), 1.04 + (way > 0 ? 0.08 : 0)), n: normalize([Math.cos(a) * oval, 0, Math.sin(a)]) }; };
    band(mb.paint(MAT.CLOTH, cord), at, 0.0115, 0.0032, segs);
  }
  mb.paint(MAT.METAL, gold);
  for (const [a, b] of [[y0 - 0.002, y0 + 0.010], [y1 - 0.006, y1 + 0.008]]) mb.surface(14, 3, (u, v) => ring(u * PI * 2, lerp(a, b, clamp(v * 3 - 1, 0, 1)), v < 0.1 || v > 0.9 ? 0 : 1.22));
  for (const s of [-1, 1]) mb.blob([s * r * 1.12, lerp(y0, y1, s > 0 ? 0.36 : 0.62), 0], 0.004, 0.014, 0.005, 0.2, 2, 7);
}

/** Round guard at height y: a pierced plate with a raised rim. */
export function guard(mb, y, { iron, gold, r = 0.041 }) {
  mb.at(translation(0, y, 0), () => {
    mb.paint(MAT.METAL, iron).surface(40, 6, (u, v) => { const a = u * PI * 2, b = v * PI * 2; return [Math.cos(a) * (r + Math.cos(b) * 0.0042), Math.sin(b) * 0.0042, Math.sin(a) * (r + Math.cos(b) * 0.0042)]; });
    mb.cylinder(0.026, 0.026, -0.0022, 0.0022, 20);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; mb.beam([Math.cos(a) * 0.024, 0, Math.sin(a) * 0.024], [Math.cos(a) * r, 0, Math.sin(a) * r], 0.0030, 0.0038, 5); }
    mb.paint(MAT.METAL, gold).cylinder(0.0205, 0.0205, -0.0036, 0.0036, 16);
  });
}

/** Curved single-edged blade hanging along -Y from y0, edge towards -z, with a wavy temper line. */
export function blade(mb, y0, len, bend, steel, w = 0.0165) {
  const n = 30, spine = (t) => [y0 - t * len, bend * t * t], tip = (t) => clamp((1 - t) / 0.055, 0, 1);
  const wave = (t) => 0.30 + 0.13 * Math.sin(t * 74) * (0.6 + 0.4 * Math.sin(t * 19)) + 0.05 * Math.sin(t * 173);
  const row = (t) => {
    const [y, z] = spine(t), k = tip(t), taper = lerp(1, 0.78, t), back = w * taper, edge = lerp(back, -w * taper, k ** 0.6), ridge = lerp(back, w * 0.30 * taper, k);
    return { y, back: z + back, ridge: z + ridge, temper: z + lerp(edge, ridge, wave(t)), edge: z + edge, half: 0.0036 * taper * (0.25 + 0.75 * k) };
  };
  for (let i = 0; i < n * 2; i++) {
    const a = row(i / (n * 2)), b = row((i + 1) / (n * 2));
    for (const s of [-1, 1]) {
      const strip = (color, k0, h0, k1, h1) => mb.paint(MAT.METAL, color).quad([s * a.half * h0, a.y, a[k0]], [s * b.half * h0, b.y, b[k0]], [s * b.half * h1, b.y, b[k1]], [s * a.half * h1, a.y, a[k1]]);
      strip(shade(steel, 0.42), 'back', 0.75, 'ridge', 1);
      strip(shade(steel, 0.62), 'ridge', 1, 'temper', 0.45);
      strip(steel, 'temper', 0.45, 'edge', 0);
    }
    mb.paint(MAT.METAL, shade(steel, 0.5)).quad([-a.half * 0.75, a.y, a.back], [a.half * 0.75, a.y, a.back], [b.half * 0.75, b.y, b.back], [-b.half * 0.75, b.y, b.back]);
  }
}
