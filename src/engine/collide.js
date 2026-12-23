import { dot } from './math.js';

// Oriented boxes: { pos, axes: [x, y, z], half }. Axes are unit vectors.

const crossInto = (o, a, b) => {
  o[0] = a[1] * b[2] - a[2] * b[1];
  o[1] = a[2] * b[0] - a[0] * b[2];
  o[2] = a[0] * b[1] - a[1] * b[0];
};
const extent = (b, n) => b.half[0] * Math.abs(dot(b.axes[0], n)) + b.half[1] * Math.abs(dot(b.axes[1], n)) + b.half[2] * Math.abs(dot(b.axes[2], n));
const EDGE_BIAS = 0.004;        // prefer steadier face contacts when it is close

/**
 * Separating-axis test between two boxes, including edge against edge.
 * Returns null when apart, else { n, points: [{ p, depth }] } with n from b towards a.
 */
export function boxBox(a, b) {
  const d = [a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]];
  let best = Infinity, kind = 0, index = 0, sign = 1;
  const n = [0, 0, 0], axis = [0, 0, 0];

  for (let i = 0; i < 6; i++) {
    const L = i < 3 ? a.axes[i] : b.axes[i - 3];
    const s = dot(d, L), depth = extent(a, L) + extent(b, L) - Math.abs(s);
    if (depth <= 0) return null;
    if (depth < best) { best = depth; kind = i < 3 ? 1 : 2; index = i % 3; sign = s < 0 ? -1 : 1; n[0] = L[0]; n[1] = L[1]; n[2] = L[2]; }
  }
  let edgeA = 0, edgeB = 0;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      crossInto(axis, a.axes[i], b.axes[j]);
      const l = Math.hypot(axis[0], axis[1], axis[2]);
      if (l < 0.05) continue;               // nearly parallel edges are covered by the faces
      axis[0] /= l; axis[1] /= l; axis[2] /= l;
      const s = dot(d, axis), depth = extent(a, axis) + extent(b, axis) - Math.abs(s);
      if (depth <= 0) return null;
      if (depth + EDGE_BIAS < best) { best = depth; kind = 3; edgeA = i; edgeB = j; sign = s < 0 ? -1 : 1; n[0] = axis[0]; n[1] = axis[1]; n[2] = axis[2]; }
    }
  n[0] *= sign; n[1] *= sign; n[2] *= sign;

  if (kind === 3) return { n, points: [{ p: edgePoint(a, b, edgeA, edgeB, n), depth: best }] };
  const points = kind === 1 ? clipFace(a, index, n, -1, b) : clipFace(b, index, n, 1, a);
  return points.length ? { n, points } : null;
}

/** Corner of box `b` farthest along s * n. */
function support(b, n, s) {
  const p = [b.pos[0], b.pos[1], b.pos[2]];
  for (let i = 0; i < 3; i++) {
    const k = (dot(b.axes[i], n) * s > 0 ? 1 : -1) * b.half[i], x = b.axes[i];
    p[0] += x[0] * k; p[1] += x[1] * k; p[2] += x[2] * k;
  }
  return p;
}

/** Midpoint of the closest approach between the touching edges. */
function edgePoint(a, b, i, j, n) {
  const p = support(a, n, -1), q = support(b, n, 1), u = a.axes[i], v = b.axes[j];
  const w = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const uv = dot(u, v), wu = dot(w, u), wv = dot(w, v), k = 1 - uv * uv;
  const s = (uv * wv - wu) / k, t = (wv - uv * wu) / k;
  return [0, 1, 2].map((c) => (p[c] + u[c] * s + q[c] + v[c] * t) / 2);
}

/** Clip the facing side of `other` against the sides of `ref`'s contact face. */
function clipFace(ref, index, n, out, other) {
  const face = [n[0] * out, n[1] * out, n[2] * out];   // outward normal of the reference face
  let k = 0, least = Infinity, side = 1;
  for (let i = 0; i < 3; i++) {
    const c = dot(other.axes[i], face);
    if (-Math.abs(c) < least) { least = -Math.abs(c); k = i; side = c > 0 ? -1 : 1; }
  }
  const u = (k + 1) % 3, v = (k + 2) % 3, O = other.axes, h = other.half;
  let poly = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t]) =>
    [0, 1, 2].map((c) => other.pos[c] + O[k][c] * side * h[k] + O[u][c] * s * h[u] + O[v][c] * t * h[v]));
  for (let i = 0; i < 3 && poly.length; i++) {
    if (i === index) continue;
    for (const s of [1, -1]) {
      const x = ref.axes[i], limit = dot(ref.pos, x) * s + ref.half[i], next = [];
      for (let e = 0; e < poly.length; e++) {
        const p = poly[e], q = poly[(e + 1) % poly.length], dp = dot(p, x) * s - limit, dq = dot(q, x) * s - limit;
        if (dp <= 0) next.push(p);
        if (dp * dq < 0) { const t = dp / (dp - dq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); }
      }
      poly = next;
    }
  }
  const plane = dot(ref.pos, face) + ref.half[index], points = [];
  for (const p of poly) {
    const depth = plane - dot(p, face);
    if (depth > 0) points.push({ p, depth });
  }
  return points;
}
