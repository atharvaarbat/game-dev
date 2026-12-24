import { MAT } from './materials.js';
import { add, cross, dot, identity, mul, normalize, noise2, scale, sub, transformDir } from './math.js';

/**
 * Floats per vertex: position 3, normal 3, color 3, material 1, sway 1.
 * The material also carries, in steps of 32: for timber which way the grain runs (0 upright, 1..8 lying), and for
 * foliage which leaf picture and which corner of it (1 + picture * 4 + corner), or 0 for plain color.
 */
export const STRIDE = 11;

/** Which program draws a triangle: solid things, leaf pictures with gaps, or water. */
export const SOLID = 0, LEAFY = 1, WATER = 2;
const kindOf = (code) => ((code & 31) === MAT.WATER ? WATER : code > 32 && ((code & 31) === MAT.FOLIAGE || (code & 31) === MAT.FIRE) ? LEAFY : SOLID);

/** Sort a mesh by kind, for things drawn many times over. Returns the data and [first, count] for each kind. */
export function sortKinds(data) {
  const tri = STRIDE * 3, out = new Float32Array(data.length), ranges = [];
  let at = 0;
  for (const kind of [SOLID, LEAFY, WATER]) {
    const first = at / STRIDE;
    for (let i = 0; i < data.length; i += tri) if (kindOf(data[i + 9]) === kind) { out.set(data.subarray(i, i + tri), at); at += tri; }
    ranges.push([first, at / STRIDE - first]);
  }
  return { data: out, ranges };
}

/** Sort instances (8 floats each, x y z first) into square cells on the ground, in place. Returns the cells. */
export function cellInstances(list, size = 14, extent = () => 1) {
  const groups = new Map();
  for (let i = 0; i < list.length; i += 8) {
    const key = `${Math.floor(list[i] / size)},${Math.floor(list[i + 2] / size)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const from = list.slice(), cells = [];
  let at = 0;
  for (const members of groups.values()) {
    const first = at / 8, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of members) {
      const r = extent(from, i);
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], from[i + k] - r); hi[k] = Math.max(hi[k], from[i + k] + r); }
      list.set(from.subarray(i, i + 8), at);
      at += 8;
    }
    cells.push({ first, count: members.length, center: lo.map((v, k) => (v + hi[k]) / 2), radius: Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2 });
  }
  return cells;
}

/**
 * Group a big static mesh into square chunks on the ground plane, so the
 * renderer can skip the ones that are off screen.
 */
export function chunkMesh(data, size = 8) {
  const tri = STRIDE * 3, groups = new Map();
  for (let i = 0; i < data.length; i += tri) {
    const x = (data[i] + data[i + STRIDE] + data[i + 2 * STRIDE]) / 3;
    const z = (data[i + 2] + data[i + STRIDE + 2] + data[i + 2 * STRIDE + 2]) / 3;
    const kind = kindOf(data[i + 9]);
    const key = `${Math.floor(x / size)},${Math.floor(z / size)},${kind}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const out = new Float32Array(data.length), chunks = [];
  let at = 0;
  for (const tris of groups.values()) {
    const kind = kindOf(data[tris[0] + 9]), first = at / STRIDE, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of tris) {
      out.set(data.subarray(i, i + tri), at);
      for (let v = 0; v < 3; v++)
        for (let k = 0; k < 3; k++) {
          const c = data[i + v * STRIDE + k];
          lo[k] = Math.min(lo[k], c);
          hi[k] = Math.max(hi[k], c);
        }
      at += tri;
    }
    chunks.push({
      first, count: tris.length * 3, kind,
      center: lo.map((v, k) => (v + hi[k]) / 2),
      radius: Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2 + 0.3,
    });
  }
  return { data: out, chunks };
}

/** Materials cut or worked by hand, whose edges are never knife-sharp. */
const WORN = new Set([MAT.WOOD, MAT.PLANKS, MAT.LACQUER, MAT.STONE, MAT.MASONRY]);
/** Materials whose pattern has a direction. */
const GRAINED = new Set([MAT.WOOD, MAT.PLANKS, MAT.LACQUER, MAT.BAMBOO, MAT.BARK]);

/** Accumulates triangles. Shapes are placed through the current transform `m`. */
export class MeshBuilder {
  constructor() {
    this.data = new Float32Array(STRIDE * 256);      // doubles in size when full
    this.size = 0;
    this.m = identity();
    this.color = [1, 1, 1];
    this.mat = 0;
    this.sway = 0;
    this.extra = 0;            // grain or leaf corner, see STRIDE
    this.detail = 1;           // below 1, curved surfaces get fewer pieces: for people in a crowd
  }

  paint(mat, color, sway = 0) {
    this.mat = mat;
    this.color = color;
    this.sway = sway;
    return this;
  }

  /** Run `fn` with the grain of timber along direction `d`, given in local space. */
  along(d, fn) {
    if (!GRAINED.has(this.mat)) { fn(this); return this; }
    const [x, y, z] = transformDir(this.m, d), flat = Math.hypot(x, z), was = this.extra;
    this.extra = flat < Math.abs(y) ? 0 : 1 + (Math.round(Math.atan2(z, x) / (Math.PI / 8)) + 16) % 8;
    fn(this);
    this.extra = was;
    return this;
  }

  /** A leaf picture stretched over four corners: lower left, lower right, upper right, upper left. `sway` per corner pair. */
  card(picture, corners, n, [low, high] = [this.sway, this.sway]) {
    const was = this.sway;
    for (const i of [0, 1, 2, 0, 2, 3]) { this.extra = 1 + picture * 4 + i; this.sway = i > 1 ? high : low; this.vert(corners[i], n); }
    this.extra = 0;
    this.sway = was;
    return this;
  }

  /** Tongues of flame `h` high standing at the current origin: crossed cards whose shape the shader moves. */
  flame(r, h, tongues = 3) {
    for (let i = 0; i < tongues; i++) {
      const a = (i / tongues) * Math.PI + 0.3, x = Math.cos(a) * r, z = Math.sin(a) * r;
      this.card(i % 8, [[-x, 0, -z], [x, 0, z], [x, h, z], [-x, h, -z]], [0, 1, 0]);
    }
    return this;
  }

  /** Run `fn` with an extra local transform applied. */
  at(matrix, fn) {
    const saved = this.m;
    this.m = mul(saved, matrix);
    fn(this);
    this.m = saved;
    return this;
  }

  vert(p, n) {
    // Runs a million times per map, so it is written out by hand.
    if (this.size + STRIDE > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
    const d = this.data, m = this.m, c = this.color, o = this.size, [x, y, z] = p, [i, j, k] = n;
    const a = m[0] * i + m[4] * j + m[8] * k, b = m[1] * i + m[5] * j + m[9] * k, e = m[2] * i + m[6] * j + m[10] * k, l = Math.sqrt(a * a + b * b + e * e) || 1;
    d[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
    d[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    d[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    d[o + 3] = a / l; d[o + 4] = b / l; d[o + 5] = e / l;
    d[o + 6] = c[0]; d[o + 7] = c[1]; d[o + 8] = c[2];
    d[o + 9] = this.mat + 32 * this.extra; d[o + 10] = this.sway;
    this.size += STRIDE;
  }

  tri(a, b, c, n = normalize(cross(sub(b, a), sub(c, a)))) {
    this.vert(a, n); this.vert(b, n); this.vert(c, n);
    return this;
  }
  quad(a, b, c, d) {
    const n = normalize(cross(sub(c, a), sub(d, b)));
    this.tri(a, b, c, n);
    return this.tri(a, c, d, n);
  }

  /** Axis-aligned box from its center and full size. */
  box(cx, cy, cz, sx, sy, sz) {
    if (WORN.has(this.mat) && Math.min(sx, sy, sz) >= 0.09 && this.detail >= 1) return this.worn(cx, cy, cz, sx, sy, sz);
    const long = Math.max(sx, sz);
    this.along(long > sy * 1.2 ? (sx >= sz ? [1, 0, 0] : [0, 0, 1]) : [0, 1, 0], () => {
      const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    });
    return this;
  }

  /** Box with its edges taken off, so that they catch the light. Flat faces keep their size and place. */
  worn(cx, cy, cz, sx, sy, sz) {
    const c = Math.min(0.022, Math.min(sx, sy, sz) * 0.09), h = [sx / 2, sy / 2, sz / 2], at = (p) => [cx + p[0], cy + p[1], cz + p[2]], long = Math.max(sx, sz);
    this.along(long > sy * 1.2 ? (sx >= sz ? [1, 0, 0] : [0, 0, 1]) : [0, 1, 0], () => {
      for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
        const u = (a + 1) % 3, v = (a + 2) % 3, n = [0, 0, 0], point = (i, j) => { const p = [0, 0, 0]; p[a] = s * h[a]; p[u] = i * (h[u] - c); p[v] = j * (h[v] - c); return at(p); };
        n[a] = s;
        const q = s > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1, 1], [1, 1], [1, -1], [-1, -1]];
        const [e, f, g, k] = q.map(([i, j]) => point(i, j));
        this.tri(e, f, g, n); this.tri(e, g, k, n);
        // The edge between this face and the next one round, shared out so that each is made once.
        for (const t of [-1, 1]) {
          const m = [0, 0, 0]; m[a] = s; m[u] = t;
          const edge = (first, j) => { const p = [0, 0, 0]; p[a] = s * (h[a] - (first ? 0 : c)); p[u] = t * (h[u] - (first ? c : 0)); p[v] = j * (h[v] - c); return at(p); };
          const [w, x, y, z] = [edge(true, -1), edge(true, 1), edge(false, 1), edge(false, -1)], o = normalize(m);
          if (s * t > 0) { this.tri(w, z, y, o); this.tri(w, y, x, o); } else { this.tri(w, x, y, o); this.tri(w, y, z, o); }
        }
      }
      for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
        const p = [[i * h[0], j * (h[1] - c), k * (h[2] - c)], [i * (h[0] - c), j * h[1], k * (h[2] - c)], [i * (h[0] - c), j * (h[1] - c), k * h[2]]].map(at);
        this.tri(...(i * j * k > 0 ? p : [p[0], p[2], p[1]]), normalize([i, j, k]));
      }
    });
    return this;
  }

  /**
   * A round thing that bends: a branch, a root, a rope. `points` are joined by a smooth curve and `radii` gives the
   * thickness at each. `lump` makes it knobbly. One skin from end to end, so it never shows an elbow.
   */
  sweep(points, radii, sides = 7, { fine = 2, lump = 0, seed = 0 } = {}) {
    const n = points.length, get = (list, i) => list[Math.max(0, Math.min(n - 1, i))], rings = [];
    const bend = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < fine; k++) {
      const t = k / fine, q = [-1, 0, 1, 2].map((o) => get(points, i + o));
      rings.push({ p: [0, 1, 2].map((x) => bend(q[0][x], q[1][x], q[2][x], q[3][x], t)), r: get(radii, i) + (get(radii, i + 1) - get(radii, i)) * t });
    }
    rings.push({ p: points[n - 1], r: radii[n - 1] });
    let side = null, last = null;
    rings.forEach((ring, i) => {
      const d = normalize(sub(rings[Math.min(i + 1, rings.length - 1)].p, rings[Math.max(i - 1, 0)].p));
      // Carry the last ring's direction along, or the skin would twist.
      side = side ? normalize(sub(side, scale(d, dot(side, d)))) : normalize(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(d, side), verts = [];
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, o = add(scale(side, Math.cos(a)), scale(up, Math.sin(a)));
        const r = ring.r * (1 + lump * (noise2(Math.cos(a) * 1.4 + seed, i * 0.55 + Math.sin(a) * 1.4) - 0.5));
        verts.push([add(ring.p, scale(o, r)), o]);
      }
      if (last) this.along(d, () => {
        for (let k = 0; k < sides; k++) for (const [p, o] of [last[k], last[k + 1], verts[k + 1], last[k], verts[k + 1], verts[k]]) this.vert(p, o);
      });
      last = verts;
    });
    return this;
  }

  /** Surface from point(u, v) with u, v in 0..1 and smooth normals. `tint(u, v)` colors it from place to place. */
  surface(nu, nv, point, flip = false, tint, keep = false) {
    if (this.detail < 1) { const less = (n) => (n > 5 ? Math.max(5, Math.round(n * this.detail)) : n); nu = less(nu); if (!keep) nv = less(nv); }
    const e = 1e-3, vs = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        const du = sub(point(Math.min(1, u + e), v), point(Math.max(0, u - e), v));
        const dv = sub(point(u, Math.min(1, v + e)), point(u, Math.max(0, v - e)));
        let n = cross(du, dv);
        if (Math.hypot(...n) < 1e-10) n = [0, 1, 0];
        n = normalize(n);
        vs.push([point(u, v), flip ? n.map((x) => -x) : n, tint?.(u, v)]);
      }
    const w = nu + 1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = vs[j * w + i], b = vs[j * w + i + 1], c = vs[(j + 1) * w + i + 1], d = vs[(j + 1) * w + i];
        for (const [p, n, color] of [a, b, c, a, c, d]) {
          if (color) this.color = color;
          this.vert(p, n);
        }
      }
    return this;
  }

  /** Revolve a [radius, y] profile (listed bottom to top) around Y. */
  lathe(profile, segs = 12, squash = 1) {
    const last = profile.length - 1;
    return this.surface(segs, last, (u, v) => {
      const a = -u * Math.PI * 2, f = v * last, i = Math.min(last - 1, Math.floor(f)), t = f - i;
      const r = profile[i][0] + (profile[i + 1][0] - profile[i][0]) * t;
      const y = profile[i][1] + (profile[i + 1][1] - profile[i][1]) * t;
      return [Math.cos(a) * r, y, Math.sin(a) * r * squash];
    }, false, undefined, true);
  }

  /** Like lathe, but thrown on a wheel: the profile is rounded into a smooth curve. For pots, bells and lanterns. */
  turned(profile, segs = 20, squash = 1) {
    const out = [], n = profile.length, at = (i) => profile[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i + 1 < n; i++) for (const t of [0, 1 / 3, 2 / 3]) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const k = [0, 1].map((x) => b[x] + 0.5 * t * (c[x] - a[x] + t * (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x] + t * (3 * (b[x] - c[x]) + d[x] - a[x]))));
      out.push([Math.max(0, k[0]), k[1]]);
    }
    return this.lathe([...out, at(n - 1)], segs, squash);
  }

  /** Paper lantern stretched over bamboo hoops. */
  hooped(profile, segs = 20) {
    this.extra = 1;
    this.turned(profile, segs);
    this.extra = 0;
    return this;
  }

  cylinder(r0, r1, y0, y1, segs = 8) {
    return this.lathe([[0, y0], [r0, y0], [r1, y1], [0, y1]], segs);
  }

  /** Tapered rod between two points. */
  beam(a, b, r0, r1 = r0, segs = 6) {
    const y = normalize(sub(b, a));
    const x = normalize(cross(y, Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
    const z = cross(x, y);
    const len = Math.hypot(...sub(b, a));
    return this.along(y, () => this.at([...x, 0, ...y, 0, ...z, 0, ...a, 1], () => this.cylinder(r0, r1, 0, len, segs)));
  }

  /** Lumpy sphere for foliage and rocks. */
  blob(c, rx, ry, rz, lump = 0.3, seed = 0, segs = 10) {
    return this.surface(segs, Math.ceil(segs * 0.6), (u, v) => {
      const a = -(u % 1) * Math.PI * 2, b = (v - 0.5) * Math.PI;
      const d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
      const k = 1 - lump / 2 + lump * noise2(d[0] * 2.1 + seed * 7.3 + d[1] * 1.7, d[2] * 2.1 - seed * 3.1 + d[1]);
      return add(c, [d[0] * rx * k, d[1] * ry * k, d[2] * rz * k]);
    });
  }

  build() {
    return this.data.slice(0, this.size);
  }
}
