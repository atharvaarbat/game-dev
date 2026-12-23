import { add, cross, identity, mul, normalize, noise2, sub, transformDir, transformPoint } from './math.js';

/** Floats per vertex: position 3, normal 3, color 3, material 1, sway 1. */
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
    const key = `${Math.floor(x / size)},${Math.floor(z / size)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const out = new Float32Array(data.length), chunks = [];
  let at = 0;
  for (const tris of groups.values()) {
    const first = at / STRIDE, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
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
      first, count: tris.length * 3,
      center: lo.map((v, k) => (v + hi[k]) / 2),
      radius: Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2 + 0.3,
    });
  }
  return { data: out, chunks };
}

/** Accumulates triangles. Shapes are placed through the current transform `m`. */
export class MeshBuilder {
  constructor() {
    this.data = [];
    this.m = identity();
    this.color = [1, 1, 1];
    this.mat = 0;
    this.sway = 0;
  }

  paint(mat, color, sway = 0) {
    this.mat = mat;
    this.color = color;
    this.sway = sway;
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
    const P = transformPoint(this.m, p), N = normalize(transformDir(this.m, n));
    this.data.push(...P, ...N, ...this.color, this.mat, this.sway);
  }

  tri(a, b, c, n = normalize(cross(sub(b, a), sub(c, a)))) {
    this.vert(a, n); this.vert(b, n); this.vert(c, n);
  }
  quad(a, b, c, d) {
    const n = normalize(cross(sub(c, a), sub(d, b)));
    this.tri(a, b, c, n); this.tri(a, c, d, n);
  }

  /** Axis-aligned box from its center and full size. */
  box(cx, cy, cz, sx, sy, sz) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    return this;
  }

  /** Surface from point(u, v) with u, v in 0..1 and smooth normals. */
  surface(nu, nv, point, flip = false) {
    const e = 1e-3, vs = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        const du = sub(point(Math.min(1, u + e), v), point(Math.max(0, u - e), v));
        const dv = sub(point(u, Math.min(1, v + e)), point(u, Math.max(0, v - e)));
        let n = cross(du, dv);
        if (Math.hypot(...n) < 1e-10) n = [0, 1, 0];
        n = normalize(n);
        vs.push([point(u, v), flip ? n.map((x) => -x) : n]);
      }
    const w = nu + 1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = vs[j * w + i], b = vs[j * w + i + 1], c = vs[(j + 1) * w + i + 1], d = vs[(j + 1) * w + i];
        for (const [p, n] of [a, b, c, a, c, d]) this.vert(p, n);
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
    });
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
    return this.at([...x, 0, ...y, 0, ...z, 0, ...a, 1], () => this.cylinder(r0, r1, 0, len, segs));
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
    return new Float32Array(this.data);
  }
}
