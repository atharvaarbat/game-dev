import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/engine/physics.js';
import { buildMap } from '../src/maps/build.js';
import { normalizeMap } from '../src/maps/format.js';
import { canWalk, plotOf, resolveObjects } from '../src/maps/layout.js';
import { plotsTouch } from '../src/maps/geometry.js';
import { LIBRARY, findMap } from '../src/maps/index.js';

/** Uses the real colliders, so it agrees with what the hero runs into. */
const blockedBy = ({ physics }) => (x, z) => {
  const feet = physics.supportHeight(x, physics.groundHeight(x, z) + 0.9, z, 0.3);
  return [...physics.near(x, z, 0.3)].some((s) => s.y1 > feet + 0.37 && s.y0 < feet + 1.7 && Physics.footprint(s, x, z).d < 0.27);
};

for (const map of LIBRARY) test(`${map.name}: builds, and every gate can be reached`, () => {
  const world = buildMap(map), { def } = world, blocked = blockedBy(world);
  assert.ok(world.mesh.length > 0 && world.mesh.every(Number.isFinite), 'broken geometry');
  assert.ok(!blocked(def.start.x, def.start.z), 'the start is inside something');
  for (const e of def.exits) {
    assert.ok(findMap(e.to), `gate leads to unknown map ${e.to}`);
    assert.ok(findMap(e.to).exits.some((b) => b.to === map.id), `${e.to} has no gate back`);
    assert.ok(canWalk(def, blocked, def.start, e), `cannot walk to the gate for ${e.to}`);
  }
  const big = world.objects.filter((o) => ['hall', 'house', 'pagoda', 'shrine', 'tower', 'stall', 'well'].includes(o.type));
  big.forEach((a, i) => big.slice(i + 1).forEach((b) => assert.ok(!plotsTouch(plotOf(a), plotOf(b)), `${a.type} at ${a.x},${a.z} overlaps ${b.type} at ${b.x},${b.z}`)));
});
test('scatter is repeatable and keeps clear of everything else', () => {
  const def = normalizeMap({ id: 't', seed: 5, objects: [{ type: 'house', x: 0, z: 0 }], paths: [{ points: [[-30, 10], [30, 10]], width: 3 }], scatter: [{ type: 'tree', count: 25, kind: ['oak', 'pine'], h: [4, 6] }] });
  const a = resolveObjects(def), trees = a.slice(1);
  assert.deepEqual(a, resolveObjects(def));
  assert.ok(trees.length > 20);
  assert.ok(trees.every((t) => t.h >= 4 && t.h <= 6 && ['oak', 'pine'].includes(t.kind) && Math.abs(t.z - 10) > 1.5));
  a.forEach((p, i) => a.slice(i + 1).forEach((q) => assert.ok(!plotsTouch(plotOf(p), plotOf(q)))));
});
test('mistakes in a map are reported by name', () => {
  assert.throws(() => normalizeMap({ id: 'x', objects: [{ type: 'castle', x: 0, z: 0 }] }), /unknown object type "castle"/);
  assert.throws(() => normalizeMap({ id: 'x', objects: [{ type: 'tree', x: 0 }] }), /tree needs numeric/);
  assert.throws(() => normalizeMap({ id: 'x', look: 'neon' }), /unknown look "neon"/);
});
