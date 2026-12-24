import test from 'node:test';
import assert from 'node:assert/strict';
import { Effects } from '../src/game/effects.js';
import { Level } from '../src/game/level.js';
import { LIBRARY, STORY_MAPS } from '../src/maps/index.js';

const renderer = { mesh: () => ({}), updateMesh() {}, instanced: () => ({}), updateInstances() {}, level: () => ({}), free() {}, resetShadows() {} };
for (const map of [...LIBRARY, ...STORY_MAPS]) test(`${map.id}: crates and jars stay where they were put`, () => {
  const { physics, props } = new Level(renderer, map, new Effects(renderer), () => [0, 0]);
  const start = physics.bodies.map((b) => ({ b, at: [...b.pos] }));
  for (let i = 0; i < 300; i++) { physics.stepBodies(1 / 120); props.afterStep(); }
  // One that starts inside something is thrown clear of it.
  const jumped = start.map(({ b, at }) => ({ kind: b.kind, at: at.map((v) => +v.toFixed(1)), by: Math.hypot(b.pos[0] - at[0], b.pos[2] - at[2]) })).filter((m) => m.by > 0.25);
  assert.deepEqual(jumped, []);
});
