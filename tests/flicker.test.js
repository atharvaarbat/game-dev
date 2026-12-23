import test from 'node:test';
import assert from 'node:assert/strict';
import { STRIDE } from '../src/engine/mesh.js';
import { buildMap } from '../src/maps/build.js';
import { MAT } from '../src/engine/materials.js';
import { CATALOG } from '../src/maps/catalog.js';
import { LIBRARY } from '../src/maps/index.js';

// Two visible faces in the same plane, with different paint, flicker as the camera moves.
const CAMERA = [0.557, 0.616, 0.557];

/** Overlapping coplanar triangles that face the camera and do not look alike. */
function fights(mesh) {
  const planes = new Map(), T = STRIDE * 3;
  for (let i = 0; i < mesh.length; i += T) {
    const p = [0, 1, 2].map((k) => [mesh[i + k * STRIDE], mesh[i + k * STRIDE + 1], mesh[i + k * STRIDE + 2]]);
    const u = p[1].map((v, k) => v - p[0][k]), v = p[2].map((w, k) => w - p[0][k]);
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const area = Math.hypot(...n);
    if (area < 0.004) continue;
    n = n.map((c) => c / area);
    const lead = Math.abs(n[0]) > 0.99 ? 0 : Math.abs(n[1]) > 0.99 ? 1 : Math.abs(n[2]) > 0.99 ? 2 : -1;
    if (lead < 0) continue;                                  // slanted faces practically never line up
    // Shaded normals tell which way a face looks, whatever its winding.
    const face = Math.sign(mesh[i + 3 + lead]) || 1;
    if (face * CAMERA[lead] < 0) continue;
    const key = `${lead}:${Math.round(p[0][lead] / 0.004)}`;
    const flat = p.map((q) => q.filter((_, k) => k !== lead)), look = [...mesh.slice(i + 6, i + 10)].map((c) => c.toFixed(3)).join();
    if (!planes.has(key)) planes.set(key, []);
    planes.get(key).push({ flat, look, at: p[0] });
  }
  const inside = ([a, b, c], q) => {
    const s = (m, o) => (o[0] - m[0]) * (q[1] - m[1]) - (o[1] - m[1]) * (q[0] - m[0]), d = [s(a, b), s(b, c), s(c, a)];
    return d.every((x) => x > 1e-3) || d.every((x) => x < -1e-3);
  };
  const probes = ({ flat: [a, b, c] }) => [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [3, 3, 1], [1, 3, 3], [3, 1, 3]].map(([i, j, k]) => [0, 1].map((m) => (a[m] * i + b[m] * j + c[m] * k) / (i + j + k)));
  const found = [];
  for (const [key, tris] of planes) for (let i = 0; i < tris.length; i++) for (let j = i + 1; j < tris.length; j++) {
    const a = tris[i], b = tris[j];
    if (a.look === b.look) continue;
    if (probes(a).some((q) => inside(b.flat, q)) || probes(b).some((q) => inside(a.flat, q))) found.push(`plane ${key} near ${a.at.map((v) => v.toFixed(2))}`);
  }
  return [...new Set(found)];
}

const VARIANTS = { house: [{ roof: 'thatch' }, { roof: 'tile' }], torii: [{ curtain: true, lantern: true }], fence: [{ lamps: 2 }, { style: 'plain' }] };
for (const type of Object.keys(CATALOG)) test(`${type} has no flickering faces`, () => {
  for (const o of VARIANTS[type] ?? [{}]) for (const turn of [0, 90]) {
    const bare = { id: 't', seed: 1, ground: { hills: 0 }, grass: { short: 0, reeds: 0 } };
    const without = buildMap(bare).mesh.length, { mesh } = buildMap({ ...bare, objects: [{ type, x: 0, z: 0, turn, ...o }] });
    assert.deepEqual(fights(mesh.subarray(without)).slice(0, 6), []);
  }
});

test('every map has a single sheet of water', () => {
  for (const map of LIBRARY) {
    const { mesh } = buildMap({ ...map, objects: [], scatter: [] }), seen = new Set();
    for (let i = 0; i < mesh.length; i += STRIDE * 3) {
      if (mesh[i + 9] !== MAT.WATER) continue;
      const x = (mesh[i] + mesh[i + STRIDE] + mesh[i + 2 * STRIDE]) / 3, z = (mesh[i + 2] + mesh[i + STRIDE + 2] + mesh[i + 2 * STRIDE + 2]) / 3;
      const key = `${x.toFixed(2)},${z.toFixed(2)}`;
      assert.ok(!seen.has(key), `${map.id}: water overlaps at ${key}`);
      seen.add(key);
    }
  }
});
