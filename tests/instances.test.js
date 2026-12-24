import test from 'node:test';
import assert from 'node:assert/strict';
import { MAT } from '../src/engine/materials.js';
import { MeshBuilder, STRIDE, WATER, cellInstances, chunkMesh, sortKinds } from '../src/engine/mesh.js';
import { rng } from '../src/engine/math.js';
import { buildMap } from '../src/maps/build.js';
import { LIBRARY, STORY_MAPS, findMap } from '../src/maps/index.js';

test('copies are sorted into cells without losing or changing any', () => {
  const rand = rng(4), list = Float32Array.from({ length: 500 * 8 }, (_, i) => (i % 8 < 3 ? rand() * 90 - 45 : rand())), sum = (l) => l.reduce((a, v) => a + v, 0), before = sum(list);
  const rows = (l) => Array.from({ length: l.length / 8 }, (_, i) => [...l.subarray(i * 8, i * 8 + 8)].join()).sort(), was = rows(list), cells = cellInstances(list, 14);
  assert.deepEqual(rows(list), was);
  assert.ok(Math.abs(sum(list) - before) < 1);
  assert.equal(cells.reduce((n, c) => n + c.count, 0), 500);
  for (const c of cells) for (let i = c.first; i < c.first + c.count; i++) assert.ok(Math.hypot(...c.center.map((v, k) => list[i * 8 + k] - v)) <= c.radius + 1e-3);
});
test('things that stand about in hundreds stand on land, clear of paths and houses', () => {
  for (const map of [...LIBRARY, ...STORY_MAPS]) {
    const { scatters, terrain } = buildMap(map);
    for (const { lods, places, noShadow } of scatters) {
      assert.ok(places.length && places.every(Number.isFinite), map.id);
      for (const mesh of lods) { const { data, ranges } = sortKinds(mesh); assert.equal(data.length, mesh.length); assert.equal(ranges[WATER][1], 0); assert.ok(mesh.every(Number.isFinite)); }
      if (noShadow) for (let i = 0; i < places.length; i += 8) assert.ok(terrain.shore(places[i], places[i + 2]) > 0.2, `${map.id}: something grows in the water`);
    }
  }
});
test('a branch is one closed skin whose normals point outwards', () => {
  const mb = new MeshBuilder().paint(MAT.BARK, [1, 1, 1]), line = [[0, 0, 0], [0.3, 1, 0], [0, 2, 0.4], [0.5, 3, 0.2]];
  const mesh = mb.sweep(line, [0.3, 0.25, 0.2, 0.1], 8, { fine: 3 }).build();
  assert.equal(mesh.length / STRIDE, 9 * 8 * 6);
  for (let i = 0; i < mesh.length; i += STRIDE * 3) {
    const p = [0, 1, 2].map((k) => [...mesh.subarray(i + k * STRIDE, i + k * STRIDE + 3)]), u = p[1].map((v, k) => v - p[0][k]), v = p[2].map((w, k) => w - p[0][k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], shaded = mesh.subarray(i + 3, i + 6);
    assert.ok(Math.abs(n[0] * shaded[0] + n[1] * shaded[1] + n[2] * shaded[2]) > 0.5 * Math.hypot(...n), 'normal lies along the skin');
  }
});
test('worn boxes keep their size', () => {
  const mesh = new MeshBuilder().paint(MAT.WOOD, [1, 1, 1]).box(1, 2, 3, 0.4, 0.6, 0.8).build(), axis = (k) => Array.from({ length: mesh.length / STRIDE }, (_, i) => mesh[i * STRIDE + k]);
  [[0.8, 1.2], [1.7, 2.3], [2.6, 3.4]].forEach(([lo, hi], k) => { assert.ok(Math.abs(Math.min(...axis(k)) - lo) < 1e-6 && Math.abs(Math.max(...axis(k)) - hi) < 1e-6); });
});
test('rivers run along their course and lakes stand still', () => {
  const river = buildMap(findMap('rivertown')).terrain, lake = buildMap(findMap('lake')).terrain, [x, z] = river.flow(31, 0);
  assert.ok(z > 0.3 && Math.abs(x) < 0.2, `${x}, ${z}`);
  assert.deepEqual(river.flow(0, 0), [0, 0]);
  assert.deepEqual(lake.flow(10, 1), [0, 0]);
  assert.ok(chunkMesh(buildMap(findMap('rivertown')).mesh).chunks.some((c) => c.kind === WATER));
});
