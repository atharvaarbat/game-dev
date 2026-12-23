import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMap } from '../src/maps/build.js';
import { THEMES, generateMap, parseRandomId, randomId } from '../src/maps/generate.js';

test('random map ids survive a round trip', () => {
  assert.deepEqual(parseRandomId(randomId('winter', 42)), { theme: 'winter', seed: 42 });
  assert.equal(parseRandomId('random-nowhere-1'), null);
  assert.equal(parseRandomId('temple'), null);
});
// generateMap itself refuses layouts whose gates cannot be reached.
for (const theme of Object.keys(THEMES)) test(`${theme}: ten seeds lay out, differ, and repeat exactly`, () => {
  const maps = Array.from({ length: 10 }, (_, i) => generateMap(theme, i + 1));
  assert.equal(new Set(maps.map((m) => JSON.stringify(m.objects))).size, 10);
  assert.deepEqual(generateMap(theme, 3), maps[2]);
  assert.ok(maps.every((m) => m.objects.length > 5));
  assert.ok(buildMap(maps[0]).mesh.every(Number.isFinite));
});
