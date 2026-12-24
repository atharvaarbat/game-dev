import { MAT } from '../engine/materials.js';
import { add, cross, lerp, mul, noise2, normalize, rotY, rotZ, scale, sub, transformDir, transformPoint, translation } from '../engine/math.js';

// Architectural pieces shared by several catalog objects. All draw in local space.

export const COLORS = {
  stone: [0.48, 0.48, 0.47], darkStone: [0.28, 0.28, 0.30], paving: [0.48, 0.46, 0.45],
  wood: [0.42, 0.33, 0.27], roof: [0.25, 0.27, 0.32], plaster: [0.56, 0.52, 0.46], thatch: [0.52, 0.42, 0.25],
  paper: [1.0, 0.55, 0.22], fence: [0.20, 0.13, 0.11], red: [0.62, 0.12, 0.07], leaf: [0.21, 0.36, 0.15],
  bamboo: [0.34, 0.46, 0.20], bannerA: [0.58, 0.08, 0.06], bannerB: [0.09, 0.14, 0.34],
};
export const LAMP = [2.6, 1.25, 0.45], WINDOW = [2.0, 0.95, 0.36];

const TILES = 2.35;                    // rows of cover tiles per metre; the roof shader draws the same rows
const steps = (n) => Array.from({ length: n }, (_, i) => i);

/** Squared timber between two points: `w` wide, `h` high. */
export function bar(mb, a, b, w, h = w, ends = true) {
  const d = normalize(sub(b, a)), s = normalize(cross(d, Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0])), u = cross(s, d);
  const at = (p, i, j) => add(p, add(scale(s, (i * w) / 2), scale(u, (j * h) / 2)));
  const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return mb.along(d, () => {
    ring.forEach(([i, j], n) => {
      const [k, l] = ring[(n + 1) % 4];
      mb.quad(at(a, i, j), at(a, k, l), at(b, k, l), at(b, i, j));
    });
    if (!ends) return;
    mb.quad(at(a, -1, 1), at(a, 1, 1), at(a, 1, -1), at(a, -1, -1));
    mb.quad(at(b, -1, -1), at(b, 1, -1), at(b, 1, 1), at(b, -1, 1));
  });
}

/** A few long thin leaves arching out from `c`, as on bamboo and ferns. */
export function spray(mb, rand, c, n, len, color, { droop = 0.5, wide = 0.055, rise = 0.2 } = {}) {
  for (const i of steps(n)) {
    const a = rand() * 6.283, l = len * (0.6 + rand() * 0.6), dx = Math.cos(a), dz = Math.sin(a), y = rise * (rand() * 1.4 - 0.4) * l, k = 0.6 + rand() * 0.8;
    const p = (t, s) => [c[0] + dx * l * t - dz * s * wide, c[1] + i * 0.006 + y * t - droop * l * t * t, c[2] + dz * l * t + dx * s * wide], up = [dx * 0.4, 0.8, dz * 0.4];
    mb.color = scale(color, k);
    mb.tri(p(0, 0), p(0.45, 1), p(0.45, -1), up);
    mb.tri(p(0.45, 1), p(1, 0), p(0.45, -1), up);
  }
}

/** Boulder: a ball cut by random planes, so it has broken faces and edges. */
export function boulder(mb, rand, c, rx, ry, rz, segs = 12) {
  const rough = segs >= 12;
  const cuts = steps(11).map(() => {
    const a = rand() * 6.283, y = rand() * 1.5 - 0.5, w = Math.sqrt(Math.max(0, 1 - y * y));
    return [Math.cos(a) * w, y, Math.sin(a) * w, 0.66 + rand() * 0.26];
  });
  return mb.surface(segs, Math.ceil(segs * 0.6), (u, v) => {
    const a = -(u % 1) * Math.PI * 2, b = (v - 0.5) * Math.PI, d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
    let r = 1;
    for (const [x, y, z, at] of cuts) { const k = d[0] * x + d[1] * y + d[2] * z; if (k > 0.05) r = Math.min(r, at / k); }
    // Weather has been at the broken faces: layers worn back unevenly, and corners rounded off.
    if (rough) { const o = c[0] * 3.1 + c[2] * 1.7; r *= 0.94 + 0.13 * noise2(d[0] * 2.3 + o, d[2] * 2.3 + d[1] * 1.9 + 20) + 0.05 * noise2(d[0] * 6.5 + o, d[1] * 9 + d[2] * 6.5 + 40) - 0.05 * Math.max(0, r - 0.92) * 8 * 0.3; }
    return [c[0] + d[0] * rx * r, c[1] + d[1] * ry * r, c[2] + d[2] * rz * r];
  });
}

/** Wooden tub or barrel standing at the current origin, with split-bamboo hoops. Open at the top. */
export function barrel(mb, r, h, { color = [0.50, 0.35, 0.23], fill = [0.06, 0.08, 0.10], belly = 1.12 } = {}) {
  mb.paint(MAT.PLANKS, color).lathe([[r * 0.96, 0], [r * belly, h * 0.45], [r, h], [r * 0.86, h], [r * 0.86, h * 0.9]], 14);
  mb.paint(MAT.WOOD, fill).at(translation(0, h * 0.88, 0), () => mb.lathe([[r * 0.9, 0], [0, 0.01]], 12));
  mb.paint(MAT.BAMBOO, [0.62, 0.52, 0.28]);
  for (const t of [0.14, 0.30, 0.82]) {
    const w = r * lerp(t < 0.45 ? 0.96 : 1, belly, t < 0.45 ? t / 0.45 : (1 - t) / 0.55) + 0.012;
    mb.lathe([[w, h * t - 0.025], [w + 0.014, h * t], [w, h * t + 0.025]], 14);
  }
}

/** Twisted straw rope between two points with folded paper streamers, as hung on sacred things. */
export function strawRope(mb, a, b, { sag = 0.25, r = 0.085, papers = 4 } = {}) {
  const at = (t) => add(add(a, scale(sub(b, a), t)), [0, -sag * 4 * t * (1 - t), 0]), n = 10;
  for (const i of steps(n)) {
    const t = (i + 0.5) / n, k = r * (0.62 + 0.38 * Math.sin(Math.PI * t));
    mb.paint(MAT.THATCH, i % 2 ? [0.78, 0.66, 0.40] : [0.62, 0.51, 0.29]).beam(at(i / n), at((i + 1.12) / n), k, k * 0.96, 6);
  }
  const d = normalize(sub(b, a));
  mb.paint(MAT.CLOTH, [0.95, 0.94, 0.90], 0.05);
  for (const i of steps(papers)) {
    let p = add(at((i + 0.5) / papers), [0, -r * 0.7, 0]);
    for (const j of steps(3)) {
      const o = scale(d, j % 2 ? 0.05 : -0.03), w = scale(d, 0.10), q = add(p, [0, -0.15, 0]);
      mb.quad(add(p, o), add(add(p, o), w), add(add(q, o), w), add(q, o));
      p = q;
    }
  }
  mb.sway = 0;
}

/** Handrail along a line of points, on posts with onion caps. */
export function railing({ mb, C }, points, { h = 0.75, color = C.red, cap = true, skip = 1 } = {}) {
  points.forEach((p, i) => {
    if (i % skip === 0) {
      mb.paint(MAT.LACQUER, color).box(p[0], p[1] + h / 2, p[2], 0.12, h, 0.12);
      if (cap) mb.paint(MAT.METAL, [0.62, 0.50, 0.28]).at(translation(p[0], p[1] + h, p[2]), () => mb.lathe([[0.075, 0], [0.085, 0.05], [0.055, 0.08], [0.09, 0.15], [0.05, 0.22], [0, 0.29]], 8));
    }
    if (!i) return;
    const o = points[i - 1];
    mb.paint(MAT.LACQUER, color);
    for (const [y, w] of [[h * 0.86, 0.09], [h * 0.45, 0.06]]) bar(mb, [o[0], o[1] + y, o[2]], [p[0], p[1] + y, p[2]], w, w);
  });
}

/** Stepped timber bracket that carries an eave: from the wall at `p` outwards along `dir`. */
export function bracket(mb, p, dir, reach = 0.7) {
  const side = [dir[2], 0, -dir[0]];
  for (const [i, y] of [[1, -0.34], [2, -0.17], [3, 0]]) {
    const out = (reach * i) / 3;
    bar(mb, add(p, [0, y, 0]), add(add(p, [0, y, 0]), scale(dir, out)), 0.13, 0.12);
    const tip = add(add(p, [0, y + 0.085, 0]), scale(dir, out - 0.07)), half = 0.10 + i * 0.09;
    bar(mb, add(tip, scale(side, -half)), add(tip, scale(side, half)), 0.12, 0.09);
  }
}

/** Where rows of cover tiles meet the eave between -half and half on the local x axis. */
function tileRows(mb, half) {
  const o = transformPoint(mb.m, [0, 0, 0]), x = transformDir(mb.m, [1, 0, 0]), from = o[0] * x[0] + o[2] * x[2];
  const first = Math.ceil((from - half) * TILES), last = Math.floor((from + half) * TILES);
  return steps(Math.max(0, last - first + 1)).map((i) => (first + i) / TILES - from);
}

/** Round end tiles and rafters along the eave of one roof slope. `slope(drop)(u, v)` as in the roofs below. */
function eave({ mb, C }, slope, half, thick, color, deep = 0.4) {
  const r = Math.min(0.105, 0.045 + thick * 0.22);
  mb.paint(MAT.ROOF, color.map((c) => c * 1.15));
  for (const x of tileRows(mb, half * 0.985)) {
    const u = (x / half + 1) / 2, a = slope(0)(u, 0), out = normalize(sub(a, slope(0)(u, 0.05)));
    mb.beam(add(a, scale(out, -0.16)), add(a, scale(out, 0.05)), r, r, 6);
  }
  const n = Math.round((half * 2) / 0.55);
  if (thick < 0.12) return;
  mb.paint(MAT.WOOD, C.wood.map((c) => c * 0.86));
  for (const i of steps(n + 1)) {
    const u = 0.02 + (0.96 * i) / n, at = slope(thick + 0.045);
    bar(mb, at(u, 0.02), at(u, deep / 2), 0.08, 0.09);
    bar(mb, at(u, deep / 2), at(u, deep), 0.08, 0.09);
  }
}

/** Demon-face tile that closes the end of a ridge, simplified to its outline. */
function ridgeEnd(mb, [x, y, z], e, size, C) {
  mb.paint(MAT.CERAMIC, C.roof.map((c) => c * 0.9)).at(mul(translation(x, y, z), rotZ((-e * Math.PI) / 2)), () => mb.lathe([[size, 0], [size, size * 0.3], [size * 0.62, size * 0.5], [0, size * 0.62]], 10));
  for (const s of [-1, 1]) mb.beam([x + e * 0.05, y + size * 0.5, z + s * size * 0.55], [x + e * 0.05, y + size * 1.7, z + s * size * 1.0], size * 0.26, 0.02, 5);
}

/** Cusped temple window in a +z wall: a glowing panel in a raised frame. */
export function arch({ mb, C }, x, y, z, w, h, dark) {
  const n = 14, outline = (k, dz) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI, spring = h * 0.55;
    return [x + Math.cos(a) * w * 0.5 * k, y + spring + Math.pow(Math.sin(a), 0.8) * (h - spring) * k, z + dz];
  });
  const inner = outline(1, 0.05), frame = outline(1.13, 0.12), front = outline(1, 0.12);
  mb.paint(dark ? MAT.WOOD : MAT.PAPER, dark ? [0.12, 0.11, 0.14] : C.paper);
  const mid = [x, y + h * 0.5, z + 0.05], up = [0, 0, 1];
  for (let i = 0; i < n; i++) mb.tri(mid, inner[i], inner[i + 1], up);
  mb.tri(mid, [x - w / 2, y, z + 0.05], [x + w / 2, y, z + 0.05], up);
  mb.tri(mid, [x + w / 2, y, z + 0.05], inner[0], up);
  mb.tri(mid, inner[n], [x - w / 2, y, z + 0.05], up);
  mb.paint(MAT.WOOD, C.wood);
  for (let i = 0; i < n; i++) mb.quad(front[i], frame[i], frame[i + 1], front[i + 1]);
  const jamb = h * 0.55;
  for (const s of [-1, 1]) mb.box(x + s * w * 0.533, y + jamb / 2, z + 0.07, w * 0.08, jamb, 0.14);
  mb.box(x, y, z + 0.1, w * 1.2, 0.12, 0.2);
  if (dark) {
    mb.paint(MAT.LACQUER, C.fence);
    mb.box(x, y + h * 0.45, z + 0.1, 0.1, h * 0.85, 0.08).box(x, y + h * 0.5, z + 0.1, w * 0.9, 0.1, 0.08);
  }
}

/**
 * Sweeping gable roof with its ridge along x. It is solid: heads stop at its underside, and strips low enough to walk up
 * follow it on top.
 */
export function gableRoof(k, y, cz, hx, hz, rise, { mat = MAT.ROOF, color = k.C.roof, flare = 0.7, thick = 0.24, wall = k.C.plaster } = {}) {
  const { mb, C } = k, strips = Math.max(3, Math.round(hz / 0.36)), height = (v) => y + rise * Math.pow(v, 1.35), deep = Math.max(0.24, thick + (mat === MAT.ROOF ? 0.09 : 0));      // with the rafters
  mb.paint(mat, color);
  for (const s of [-1, 1]) for (const i of steps(strips)) {
    const v = i / strips, w = (i + 1) / strips, low = height(v) - deep, top = height((v + w) / 2) + 0.03;
    k.block(0, (low + top) / 2, cz + s * hz * (1 - (v + w) / 2), hx * 2 + thick, top - low, hz / strips);
  }
  const seg = Math.max(10, Math.round(hx * 2.2));
  const curve = (u, v, drop) => y + rise * Math.pow(v, 1.35) + flare * Math.pow(Math.abs(u * 2 - 1), 7) * (1 - v * 0.6) - drop;
  for (const s of [1, -1]) {
    const slope = (drop) => (u, v) => [(u * 2 - 1) * hx, curve(u, v, drop), cz + s * hz * (1 - v)];
    mb.paint(mat, color).surface(seg, 10, slope(0), s < 0);
    mb.paint(MAT.WOOD, C.wood).surface(seg, 4, slope(thick), s > 0);
    mb.paint(mat === MAT.ROOF ? MAT.WOOD : mat, mat === MAT.ROOF ? C.wood : color);
    for (let i = 0; i < seg; i++) {
      const a = slope(0)(i / seg, 0), b = slope(0)((i + 1) / seg, 0);
      mb.quad([a[0], a[1] - thick, a[2]], [b[0], b[1] - thick, b[2]], b, a);
    }
  }
  const trim = mat === MAT.ROOF ? [MAT.STONE, C.stone] : [MAT.WOOD, C.wood];
  for (const e of [-1, 1]) {
    const u = e < 0 ? 0 : 1, x = e * hx, inset = x - e * Math.min(1.1, hx * 0.2);
    for (let i = 0; i < 8; i++) {
      const v0 = i / 8, v1 = (i + 1) / 8;
      mb.paint(MAT.PLASTER, wall).quad([inset, curve(0.5, v0, 0.2), cz - hz * (1 - v0)], [inset, curve(0.5, v0, 0.2), cz + hz * (1 - v0)],
        [inset, curve(0.5, v1, 0.2), cz + hz * (1 - v1)], [inset, curve(0.5, v1, 0.2), cz - hz * (1 - v1)]);
      mb.paint(...trim);
      for (const s of [-1, 1]) mb.beam([x, curve(u, v0, 0), cz + s * hz * (1 - v0)], [x, curve(u, v1, 0), cz + s * hz * (1 - v1)], thick * 0.66);
    }
  }
  const n = Math.max(6, Math.round(hx * 1.5)), top = (u, dy = 0.1) => [(u * 2 - 1) * hx, curve(u, 1, 0) + dy, cz];
  if (mat === MAT.ROOF) {
    // Ridge of stacked tiles: a wide pale course, a dark one, and a round cap.
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, t = thick;
      mb.paint(MAT.PLASTER, C.stone.map((c) => c * 1.1)); bar(mb, top(a, t * 0.45), top(b, t * 0.45), t * 1.7, t * 1.0, false);
      mb.paint(MAT.CERAMIC, color.map((c) => c * 1.05)); bar(mb, top(a, t * 1.1), top(b, t * 1.1), t * 2.1, t * 0.34, false);
      mb.beam(top(a, t * 1.4), top(b, t * 1.4), t * 0.62);
    }
    for (const e of [-1, 1]) ridgeEnd(mb, add(top(e < 0 ? 0 : 1, thick * 0.9), [e * 0.02, 0, 0]), e, thick * 1.35, C);
    for (const s of [1, -1]) eave({ mb, C }, (drop) => (u, v) => [(u * 2 - 1) * hx, curve(u, v, drop), cz + s * hz * (1 - v)], hx, thick, color);
  } else {
    // Bundled reed over the ridge, held down by bamboo poles and crossed timbers.
    mb.paint(mat, color.map((c) => c * 0.82));
    for (let i = 0; i < n; i++) mb.beam(top(i / n, 0.02), top((i + 1) / n, 0.02), thick * 0.95, thick * 0.95, 8);
    mb.paint(MAT.BAMBOO, [0.58, 0.48, 0.27]);
    for (const s of [-1, 1]) mb.beam([-hx - 0.12, y + rise + 0.24, cz + s * 0.36], [hx + 0.12, y + rise + 0.24, cz + s * 0.36], 0.05, 0.05, 6);
    mb.paint(MAT.WOOD, C.wood);
    const saddles = Math.max(3, Math.round((hx * 2) / 1.25));
    for (const i of steps(saddles)) {
      const x = -hx + 0.35 + (i * (hx * 2 - 0.7)) / (saddles - 1);
      for (const s of [-1, 1]) bar(mb, [x + s * 0.05, y + rise - 0.34, cz + s * 0.80], [x + s * 0.05, y + rise + 0.80, cz - s * 0.26], 0.10, 0.10);
    }
    // Loose ends of reed along the eaves.
    const ends = Math.round(hx * 13);
    for (const s of [1, -1]) for (const i of steps(ends)) {
      const h1 = Math.abs(Math.sin(i * 12.9898 + s) * 43758.5) % 1, h2 = Math.abs(Math.sin(i * 78.233 + s) * 12345.7) % 1;
      const x = ((i + h1) / ends) * 2 * hx - hx, w = 0.05 + h2 * 0.06, z = cz + s * (hz - 0.02 - h1 * 0.10), yy = curve(0.5 + x / hx / 2, 0, thick) + 0.02;
      mb.paint(mat, color.map((c) => c * (0.6 + h1 * 0.6))).tri([x - w, yy, z], [x + w, yy, z], [x + (h1 - 0.5) * 0.1, yy - 0.08 - h2 * 0.17, z + s * 0.04], normalize([0, 0.4, s]));
    }
  }
  if (flare > 0.4) for (const e of [-1, 1]) mb.beam([e * hx, y + rise + 0.2, cz], [e * (hx + 0.5), y + rise + 1.3, cz], 0.26, 0.06);
}

/** Square roof with upturned corners, as solid as gableRoof. */
export function hipRoof(k, x, y, z, half, rise, topScale = 0.12, { mat = MAT.ROOF, color = k.C.roof, bells = false } = {}) {
  const { mb, C } = k, layers = Math.max(3, Math.round(half / 0.36));
  mb.paint(mat, color);
  for (const i of steps(layers)) {
    const low = i ? y + rise * Math.pow(i / layers, 1.4) : y, top = y + rise * Math.pow((i + 1) / layers, 1.4), r = half * lerp(1, topScale, i / layers), under = i ? low : y - 0.27;
    k.block(x, (under + top) / 2, z, r * 2, top - under, r * 2);
  }
  if (topScale < 0.08) mb.paint(MAT.CERAMIC, C.stone).at(translation(x, y + rise - 0.06, z), () => mb.lathe([[half * 0.13 + 0.05, 0], [half * 0.13 + 0.05, 0.14], [0.10, 0.2], [0.17, 0.36], [0.11, 0.5], [0, 0.66]], 10));
  for (let side = 0; side < 4; side++) mb.at(mul(translation(x, y, z), rotY((side * Math.PI) / 2)), () => {
    const slope = (drop) => (u, v) => {
      const r = half * lerp(1, topScale, v), e = Math.abs(u * 2 - 1);
      return [(u * 2 - 1) * r, rise * Math.pow(v, 1.4) + 0.17 * half * Math.pow(e, 5) * (1 - v) - drop, r];
    };
    mb.paint(mat, color).surface(12, 6, slope(0));
    mb.paint(MAT.WOOD, C.wood).surface(12, 2, slope(0.18), true);
    for (let i = 0; i < 12; i++) {
      const a = slope(0)(i / 12, 0), b = slope(0)((i + 1) / 12, 0);
      mb.quad([a[0], a[1] - 0.18, a[2]], [b[0], b[1] - 0.18, b[2]], b, a);
    }
    mb.paint(MAT.STONE, C.stone);
    for (let i = 0; i < 6; i++) mb.beam(slope(-0.05)(1, i / 6), slope(-0.05)(1, (i + 1) / 6), half * 0.025 + 0.03);
    eave({ mb, C }, slope, half, 0.18, color, 0.5);
    const tip = slope(-0.05)(1, 0);
    mb.paint(MAT.CERAMIC, color.map((c) => c * 1.1)).beam(add(tip, [-0.12, 0, -0.12]), add(tip, [0.10, 0.20, 0.10]), half * 0.02 + 0.07, 0.03, 6);
    if (bells) mb.paint(MAT.METAL, [0.45, 0.55, 0.45]).beam(add(tip, [0, -0.2, 0]), add(tip, [0, -0.42, 0]), 0.012, 0.012, 4)
      .at(translation(tip[0], tip[1] - 0.66, tip[2]), () => mb.lathe([[0.105, 0], [0.075, 0.16], [0.03, 0.25], [0, 0.26]], 8));
  });
}

/** Cloth spec: a tall banner on the right of a pole at the local origin. */
export const bannerCloth = (h, color) => ({
  corner: [0.09, h - 0.14, 0], across: [0.8, 0, 0], down: [0, -h * 0.66, 0], nu: 6, nv: 15,
  pinned: (i, j) => j === 0 || (i === 0 && j % 3 === 0), sail: 1.5,
  paint: (u, v) => ((v > 0.14 && v < 0.29) || (v > 0.36 && v < 0.43) || v > 0.93 ? [0.95, 0.90, 0.82] : color),
});
/** Curtain split into panels, for walking through. */
export const curtainCloths = (x, y, z, width, drop, panels, color) => Array.from({ length: panels }, (_, k) => ({
  corner: [x - width / 2 + (k * width) / panels + 0.02, y, z], across: [width / panels - 0.04, 0, 0], down: [0, -drop, 0], nu: 6, nv: 9,
  pinned: (i, j) => j === 0, sail: 0.8,
  paint: (u, v) => (v > 0.88 || (v > 0.25 && v < 0.5) ? [0.92, 0.88, 0.80] : color),
}));
