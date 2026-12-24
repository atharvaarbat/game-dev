import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { KINDS, PLANT_SHADOW_VS, PLANT_VS } from '../src/engine/plants.js';
import { buildMap } from '../src/maps/build.js';
import { LIBRARY, STORY_MAPS, findMap } from '../src/maps/index.js';
import list from '../src/maps/plant-list.js';
import { BUSHES, TREES, chooseTree } from '../src/maps/vegetation.js';
import { rng } from '../src/engine/math.js';

const BYTES = 20, bin = readFileSync(new URL('../plants/models.bin', import.meta.url)), names = new Set(list.models.map((m) => m.name));
const corner = (i) => { const o = i * BYTES; return { p: [0, 2, 4].map((k) => bin.readInt16LE(o + k) / 32767), wood: bin[o + 11] > 127, layer: bin[o + 11] & 127, root: [16, 17].map((k) => bin.readInt8(o + k) / 127) }; };

test('the model file is what the list says, and every triangle is inside it', () => {
  const triangles = list.models.reduce((n, m) => n + m.lods.reduce((k, l) => k + l.count, 0), 0);
  assert.equal(bin.length, list.vertices * BYTES + triangles * 2);
  for (const m of list.models) for (const l of m.lods) {
    assert.ok(l.count > 0 && l.count % 3 === 0 && l.base + l.vertices <= list.vertices);
    for (let i = 0; i < l.count; i++) assert.ok(bin.readUInt16LE(list.vertices * BYTES + (l.first + i) * 2) < l.vertices);
    assert.ok(corner(l.base).layer < list.layers.length);
  }
  for (const file of ['leaves.avif', 'pictures.avif']) assert.ok(statSync(new URL(`../plants/${file}`, import.meta.url)).size > 1e5);
});
test('models are light enough to draw by the thousand, and get lighter with distance', () => {
  const most = { turf: [500, 120], dry: [500, 120], tall: [600, 160], weed: [600, 160], flower: [600, 200], fern: [450, 170], bush: [1900, 700], heather: [1900, 450], tree: [5000, 1600], fir: [2600, 700], pine: [2800, 800] };
  for (const m of list.models) { const [full, plain] = m.lods.map((l) => l.count / 3); assert.ok(full <= most[m.kind][0] && plain <= most[m.kind][1] && plain < full, `${m.name}: ${full} / ${plain}`); assert.ok(KINDS[m.kind]); }
});
test('every kind of tree and bush has models, several of most', () => {
  for (const [kind, models] of Object.entries(TREES)) { assert.ok(models.length >= (kind === 'dead' ? 1 : 2), kind); for (const n of models) assert.ok(names.has(n), n); }
  for (const n of BUSHES) assert.ok(names.has(n), n);
});
test('no twig hangs in the air: all the wood of a tree holds together', () => {
  for (const m of list.models.filter((x) => ['tree', 'pine', 'fir'].includes(x.kind))) m.lods.forEach((l, lod) => {
    // Points all over the wood, by the piece they are on. Pieces that come within a hand of each other are joined.
    const up = new Map(), root = (a) => { while (up.get(a) !== a) { up.set(a, up.get(up.get(a))); a = up.get(a); } return a; }, points = [], GAP = 0.06;
    for (let i = 0; i < l.count; i += 3) {
      const c = [0, 1, 2].map((k) => corner(l.base + bin.readUInt16LE(list.vertices * BYTES + (l.first + i + k) * 2)));
      if (!c[0].wood) continue;
      const keys = c.map((v) => v.p.join());
      for (const k of keys) if (!up.has(k)) up.set(k, k);
      up.set(root(keys[1]), root(keys[0])); up.set(root(keys[2]), root(keys[0]));
      const [a, b, d] = c.map((v) => v.p.map((q) => q * m.scale)), n = Math.min(40, Math.ceil(Math.max(Math.hypot(...a.map((v, k) => v - b[k])), Math.hypot(...a.map((v, k) => v - d[k])), Math.hypot(...b.map((v, k) => v - d[k]))) / GAP));
      for (let u = 0; u <= n; u++) for (let w = 0; w <= n - u; w++) points.push([a.map((v, k) => v + ((b[k] - v) * u + (d[k] - v) * w) / n), keys[0]]);
    }
    const cells = new Map(), at = (p, o = [0, 0, 0]) => p.map((v, k) => Math.floor(v / GAP) + o[k]).join();
    for (const [p, key] of points) { const k = at(p); if (cells.has(k)) up.set(root(key), root(cells.get(k))); else cells.set(k, key); }
    for (const [k, key] of cells) { const c = k.split(',').map(Number); for (const o of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, -1, 0], [1, 0, -1], [0, 1, -1]]) { const other = cells.get(c.map((v, i) => v + o[i]).join()); if (other) up.set(root(key), root(other)); } }
    assert.equal(new Set([...up.keys()].map(root)).size, 1, `${m.name}, version ${lod}`);
  });
});
test('blades of grass know their own foot, and it is on the ground', () => {
  for (const m of list.models.filter((x) => ['turf', 'dry', 'tall'].includes(x.kind))) {
    const feet = new Set();
    for (let i = m.lods[0].base; i < m.lods[0].base + m.lods[0].vertices; i++) { const { root, p } = corner(i); feet.add(root.join()); assert.ok(Math.hypot(...root) * m.scale <= m.r * 1.6 + 0.02 && p[1] > -0.12); }
    assert.ok(feet.size > 25, `${m.name}: ${feet.size}`);
  }
});
test('what stops him at a tree is as thick as the trunk he sees', () => {
  const rand = rng(3);
  for (const kind of Object.keys(TREES)) for (let i = 0; i < 12; i++) {
    const { name, size, trunk } = chooseTree(kind, 6, rand), m = list.models.find((x) => x.name === name), l = m.lods[0], at = [];
    for (let k = l.base; k < l.base + l.vertices; k++) { const c = corner(k), y = c.p[1] * m.scale * size; if (c.wood && y > 0.4 && y < 1.5) at.push(Math.hypot(c.p[0], c.p[2]) * m.scale * size); }
    at.sort((a, b) => a - b);
    // A quarter of the corners of the bark lie within a hand of the collider; the rest are the far side, knots, and boughs starting low.
    if (at.length > 8) assert.ok(at[at.length >> 2] < trunk + 0.05 + 0.16, `${name}: bark at ${at[at.length >> 2].toFixed(2)}, stopped at ${(trunk + 0.05).toFixed(2)}`);
  }
});
test('plants stand on dry land, off the paths, and there are not too many of them', () => {
  for (const map of [...LIBRARY, ...STORY_MAPS]) {
    const { plants, terrain, tall } = buildMap(map);
    let total = 0;
    for (const [name, places] of Object.entries(plants)) {
      assert.ok(names.has(name) && places.length % 8 === 0 && places.every(Number.isFinite), name);
      total += places.length / 8;
      if (/^(turf|lawn|dry|tall|fern|nettle)/.test(name)) for (let i = 0; i < places.length; i += 8) assert.ok(terrain.shore(places[i], places[i + 2]) > 0 && terrain.pathGap(places[i], places[i + 2]) > 0, `${map.id}: ${name} in the way`);
    }
    assert.ok(total < 45000, `${map.id}: ${total}`);
    if (map.grass?.reeds > 0) assert.ok(tall().length);
  }
});
test('the same map always grows the same plants', () => {
  const [a, b] = [0, 1].map(() => buildMap(findMap('temple')).plants);
  assert.deepEqual(Object.keys(a), Object.keys(b));
  assert.deepEqual(a.turf_a, b.turf_a);
});
test('the plant shaders are ones Windows will take', () => {
  // Direct3D has no textureLod() for shadow maps in a vertex shader: the browser drops the page's graphics over it.
  assert.doesNotMatch(PLANT_VS, /textureLod\(u\w*Shadow/);
  // And what draws into the shadow maps may not read them.
  assert.doesNotMatch(PLANT_SHADOW_VS, /uniform[^;]*sampler2DShadow/);
});
