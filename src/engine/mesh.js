import { MAT } from './materials.js';
import { add, cross, identity, mul, normalize, noise2, sub, transformDir } from './math.js';

/**
 * Floats per vertex: position 3, normal 3, color 3, material 1, sway 1.
 * The material also carries, in steps of 32: for timber which way the grain runs (0 upright, 1..8 lying), and for
 * foliage which leaf picture and which corner of it (1 + picture * 4 + corner), or 0 for plain color.
 */
export const STRIDE = 11;

/**
 * Group a big static mesh into square chunks on the ground plane, so the
 * renderer can skip the ones that are off screen.
 */
export function chunkMesh(data, size = 8) {
  const tri = STRIDE * 3, groups = new Map();
  for (let i = 0; i < data.length; i += tri) {
    const x = (data[i] + data[i + STRIDE] + data[i + 2 * STRIDE]) / 3;
    const z = (data[i + 2] + data[i + STRIDE + 2] + data[i + 2 * STRIDE + 2]) / 3;
    const leafy = data[i + 9] > 32 && (data[i + 9] & 31) === MAT.FOLIAGE;
    const key = `${Math.floor(x / size)},${Math.floor(z / size)},${leafy}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const out = new Float32Array(data.length), chunks = [];
  let at = 0;
  for (const tris of groups.values()) {
    const leafy = data[tris[0] + 9] > 32 && (data[tris[0] + 9] & 31) === MAT.FOLIAGE, first = at / STRIDE, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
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
      first, count: tris.length * 3, leafy,
      center: lo.map((v, k) => (v + hi[k]) / 2),
      radius: Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2 + 0.3,
    });
  }
  return { data: out, chunks };
}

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
