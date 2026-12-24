import test from 'node:test';
import assert from 'node:assert/strict';
import { GameCamera } from '../src/game/camera.js';
import { cut, wrap } from '../src/game/story/captions.js';

const looking = (fov = 0.8) => { const cam = new GameCamera(); Object.assign(cam, { eye: [0, 2, 0], target: [0, 2, 10], fov, aspect: 1.6 }); cam.face(); return cam; };
test('a marker knows when its place is off screen or behind the lens, and which way to point', () => {
  const cam = looking(), mid = cam.locate([0, 2, 8]);
  assert.ok(mid.inside && Math.abs(mid.x - 0.5) < 1e-6 && Math.abs(mid.y - 0.5) < 1e-6);
  for (const p of [[-9, 2, 4], [9, 2, 4], [-3, 2, -8], [3, 2, -8]]) {
    const m = cam.locate(p), side = Math.sign(p[0] * cam.right[0]);
    assert.ok(!m.inside && Math.sign(Math.cos(m.angle)) === side, `${p}`);
  }
  assert.ok(Math.sin(cam.locate([0.1, 2, -8]).angle) > 0.5, 'straight behind points down, towards the player');
});
test('a scene flies into play without a jump, and a narrow window sees as much from side to side', () => {
  const flat = { groundHeight: () => 0, waterHeight: () => -9, near: () => [] }, hero = { pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, moving: false };
  const cam = new GameCamera(), across = () => Math.tan(cam.fov / 2) * cam.aspect;
  cam.film({ eye: [3, 1.5, 3], target: [0, 1, 0], fov: 34, cut: true });
  cam.update(1 / 60, hero, flat, 1600, 1000); const wide = across();
  cam.update(1 / 60, hero, flat, 700, 1000);
  assert.ok(Math.abs(across() - wide) < 0.02);
  cam.release(1);
  let last = cam.eye;
  for (let i = 0; i < 90; i++) { cam.update(1 / 60, hero, flat, 700, 1000); assert.ok(Math.hypot(...cam.eye.map((v, k) => v - last[k])) < 1.3); last = cam.eye; }
  assert.ok(Math.hypot(...last.map((v, k) => v - cam.eye[k])) < 0.01 && !cam.leaving);
});
test('captions break where the sentence breathes', () => {
  assert.deepEqual(wrap('Count them.'), ['Count them.']);
  assert.deepEqual(cut('Two years I’ve been looking for that on a man’s back.').length, 1);
  assert.ok(cut('By order of the Regent. On the winter solstice, ten years after the fire, he will be crowned in Hinagi.').length >= 2);
});
