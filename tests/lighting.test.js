import test from 'node:test';
import assert from 'node:assert/strict';
import { CUBE, FACE_SCALE, LightShadows, SHADOW_SLOTS, faceMatrix } from '../src/engine/light-shadows.js';
import { project } from '../src/engine/math.js';

const light = (x, power = 2) => ({ id: { x }, pos: [x, 1.5, 0], radius: 7, color: [power, 1, 0.3] });

test('each cube face looks where its table row says', () => {
  const pos = [3, 2, -1];
  CUBE.forEach(({ r, u, f }, face) => {
    const m = faceMatrix(pos, face, 8), at = pos.map((v, i) => v + f[i] * 2 + r[i] * 0.5 - u[i] * 0.8);
    const [x, y, z] = project(m, at);
    assert.ok(Math.abs(x - 0.25 * FACE_SCALE) < 1e-9 && Math.abs(y + 0.4 * FACE_SCALE) < 1e-9, `face ${face}: ${x}, ${y}`);
    assert.ok(z > -1 && z < 1);
  });
});
test('slots go to the closest lights, fade in, and are released', () => {
  const s = new LightShadows(), lights = [0, 1, 2, 3, 4, 5].map((x) => light(x));
  s.assign(lights, [0, 0, 0], 0.1);
  assert.deepEqual(s.slots.map((q) => q.id.x).sort(), [0, 1, 2, 3]);
  assert.equal(s.stale(2).length, 2);
  assert.equal(s.stale(9).length, SHADOW_SLOTS - 2);
  for (let i = 0; i < 9; i++) s.assign(lights, [0, 0, 0], 0.1);
  assert.ok(s.slots.every((q) => q.weight === 1));
  assert.equal(s.stale(9).length, 0, 'still lights should stay cached');
  lights[0].pos = [0.2, 1.5, 0];
  s.assign(lights, [0, 0, 0], 0.1);
  assert.equal(s.stale(9).length, 1, 'only the light that moved is redrawn');
  for (let i = 0; i < 20; i++) { s.assign(lights, [60, 0, 0], 0.1); }
  assert.ok(s.slots.every((q) => q === null));
});
