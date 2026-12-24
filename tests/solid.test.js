import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/engine/physics.js';
import { CATALOG } from '../src/maps/catalog.js';
import { solid } from './helpers/solid.js';

// Things to walk round. Buildings, which take longer, have a file of their own.
solid((type) => CATALOG[type].group !== 'Buildings');

const walker = (x, z) => ({ pos: [x, 0, z], vel: [0, 0, 0], radius: 0.3, height: 1.75, grounded: true });
test('jumping under a beam stops at the beam, and does not throw him out sideways', () => {
  const w = new Physics(), h = walker(0.2, 0);
  w.addBox(0, 2.6, 0, 3, 0.4, 3);
  h.vel[1] = 7.4; h.grounded = false;
  let top = 0;
  for (let i = 0; i < 120; i++) { w.moveCharacter(h, 1 / 120); top = Math.max(top, h.pos[1]); }
  assert.ok(top > 0.5 && top <= 2.4 - 1.75 + 1e-6, `${top}`);
  assert.deepEqual([h.pos[0], h.pos[2], h.grounded], [0.2, 0, true]);
});
test('running at full speed never gets through a thin rail', () => {
  const w = new Physics(), h = walker(-1, 0);
  w.addBox(0, 0.6, 0, 0.1, 1.2, 4);
  for (let i = 0; i < 240; i++) { h.vel[0] = 9; w.moveCharacter(h, 1 / 120); }
  assert.ok(h.pos[0] <= -0.35 + 1e-6, `${h.pos[0]}`);
});
