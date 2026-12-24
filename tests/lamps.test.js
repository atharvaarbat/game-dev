import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseLamps, lampTiles } from '../src/engine/lamp-tiles.js';
import { project, rng } from '../src/engine/math.js';
import { Physics } from '../src/engine/physics.js';
import { MAX_LIGHTS, TILES } from '../src/engine/shaders.js';
import { GameCamera } from '../src/game/camera.js';

const hero = { pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, moving: false };
/** A camera behind him that looks towards +z. */
function looking(mode = 'chase') {
  const cam = new GameCamera();
  if (mode === 'chase') cam.toggle(0);
  cam.snap(hero.pos, 0, 0);
  const run = (n = 120) => { for (let i = 0; i < n; i++) cam.update(1 / 60, hero, new Physics(), 1600, 1000); };
  run();
  return { cam, run };
}
const lamp = (x, z, radius = 7) => ({ pos: [x, 2, z], radius });

test('every lamp in the picture burns, however far he is from it, and those behind the camera do not count', () => {
  const { cam } = looking(), far = lamp(4, 70), near = lamp(-3, 6), behind = lamp(0, -30);
  const lit = chooseLamps([far, near, behind], cam, 1.6);
  assert.deepEqual(lit.map((c) => c.l), [near, far]);
  assert.ok(lit.every((c) => c.k === 1));
});
test('with more lamps than the shaders take, the nearest burn and the last ones fade', () => {
  const { cam } = looking(), lit = chooseLamps(Array.from({ length: 60 }, (_, i) => lamp(0, 5 + i)), cam, 1.6);
  assert.equal(lit.length, MAX_LIGHTS);
  assert.ok(lit[0].k === 1 && lit.at(-1).k < 0.2 && lit.every((c, i) => !i || c.k <= lit[i - 1].k));
});
test('every point a lamp reaches knows about that lamp', () => {
  const rand = rng(5);
  for (const mode of ['chase', 'drone']) {
    const { cam } = looking(mode), lamps = Array.from({ length: MAX_LIGHTS }, () => lamp((rand() - 0.5) * 50, (rand() - 0.3) * 60, 3 + rand() * 8)), tiles = lampTiles(lamps, cam, 1.6);
    let seen = 0;
    lamps.forEach((l, i) => {
      for (let n = 0; n < 300; n++) {
        const a = rand() * 6.283, b = Math.asin(rand() * 2 - 1), r = l.radius * 0.999, p = [l.pos[0] + Math.cos(a) * Math.cos(b) * r, l.pos[1] + Math.sin(b) * r, l.pos[2] + Math.sin(a) * Math.cos(b) * r];
        if (p.reduce((s, v, k) => s + (v - cam.eye[k]) * cam.forward[k], 0) < cam.near) continue;
        const [x, y] = project(cam.viewProj, p);
        if (Math.abs(x) >= 1 || Math.abs(y) >= 1) continue;
        seen++;
        assert.ok((tiles[Math.floor((y * 0.5 + 0.5) * TILES[1]) * TILES[0] + Math.floor((x * 0.5 + 0.5) * TILES[0])] >>> i) & 1, `${mode}: lamp ${i} at ${x}, ${y}`);
      }
    });
    assert.ok(seen > 500);
  }
});
test('the wheel zooms both views, and stops before a close-up', () => {
  for (const mode of ['chase', 'drone']) {
    const { cam, run } = looking(mode), away = () => Math.hypot(...cam.eye.map((v, i) => v - cam.target[i])), usual = away();
    for (let i = 0; i < 30; i++) cam.zoomBy(-100);
    run();
    const close = away();
    assert.ok(close < usual * 0.75 && 2 * close * Math.tan(cam.fov / 2) > 3.2, `${mode}: ${close} m`);
    for (let i = 0; i < 60; i++) cam.zoomBy(100);
    run(240);
    assert.ok(away() > usual * 1.3 && away() < usual * 2, `${mode}: ${away()} m`);
  }
});
