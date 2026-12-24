import { readFileSync } from 'node:fs';
import list from '../../src/maps/plant-list.js';

const BYTES = 20, bin = readFileSync(new URL('../../plants/models.bin', import.meta.url)), shapes = new Map();
/** Triangles of the full model, nine numbers each, as they stand in the game at size 1. */
function shape(name) {
  if (!shapes.has(name)) {
    const m = list.models.find((x) => x.name === name), l = m.lods[0], out = new Float32Array(l.count * 3);
    for (let i = 0; i < l.count; i++) { const o = (l.base + bin.readUInt16LE(list.vertices * BYTES + (l.first + i) * 2)) * BYTES; for (let k = 0; k < 3; k++) out[i * 3 + k] = (bin.readInt16LE(o + k * 2) / 32767) * m.scale; }
    shapes.set(name, { m, out });
  }
  return shapes.get(name);
}
function meets(t, i, o, d, far) {
  const e = [0, 1, 2].map((k) => t[i + 3 + k] - t[i + k]), f = [0, 1, 2].map((k) => t[i + 6 + k] - t[i + k]);
  const p = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = e[0] * p[0] + e[1] * p[1] + e[2] * p[2];
  if (Math.abs(det) < 1e-9) return false;
  const s = [0, 1, 2].map((k) => o[k] - t[i + k]), u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
  if (u < 0 || u > 1) return false;
  const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det, at = (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / det;
  return v >= 0 && u + v <= 1 && at > 0 && at < far;
}
/** Which plants stand between two points: their names. */
export function plantsBetween(plants, from, to) {
  const l = Math.hypot(...to.map((v, k) => v - from[k])), dir = to.map((v, k) => (v - from[k]) / l), hit = [];
  for (const [name, places] of Object.entries(plants)) for (let i = 0; i < places.length; i += 8) {
    const { m, out } = shape(name), [x, y, z, size, c, s, , tall] = places.subarray ? places.subarray(i, i + 8) : places.slice(i, i + 8), o = [from[0] - x, from[1] - y, from[2] - z];
    const u = Math.max(0, Math.min(l, -(o[0] * dir[0] + o[2] * dir[2]) / (dir[0] ** 2 + dir[2] ** 2 || 1)));
    if (Math.hypot(o[0] + dir[0] * u, o[2] + dir[2] * u) > m.r * size * 1.2) continue;
    // Into the model's own space, the way round the shader turns it.
    const turn = (v, h) => [(c * v[0] - s * v[2]) / size, v[1] / size / h, (s * v[0] + c * v[2]) / size], a = turn(o, tall), d = turn(dir, tall);
    for (let t = 0; t < out.length; t += 9) if (meets(out, t, a, d, l)) { hit.push(name); break; }
  }
  return hit;
}
