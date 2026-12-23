import test from 'node:test';
import assert from 'node:assert/strict';
import { CAST, NAMES } from '../src/game/cast/index.js';
import { MeshBuilder } from '../src/engine/mesh.js';
import { TOMA } from '../src/game/samurai.js';
import { swing } from '../src/game/moves.js';
import { checkEach } from './helpers/cast.js';

test('the picker lists everyone once', () => {
  const ids = CAST.flatMap(({ people }) => Object.keys(people));
  assert.deepEqual([...ids].sort(), Object.keys(NAMES).sort());
});
test('turning a hand or blade right round always works out', () => {
  const dirs = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) { const l = Math.hypot(x, y, z); dirs.push([x / l, y / l, z / l]); }
  for (const a of dirs) for (const b of dirs) for (const t of [0, 0.25, 0.5, 0.75, 1]) assert.ok(Math.abs(Math.hypot(...swing(a, b, t)) - 1) < 1e-6);
});
checkEach(['suzu', 'banzo', 'chiyo', 'fumi']);
test('Toma wears armour on his left shoulder only', () => {
  const size = (side) => { const mb = new MeshBuilder(); TOMA.parts.sode(mb, side); return mb.build().length; };
  assert.ok(size(1) > 0);
  assert.equal(size(-1), 0);
});
