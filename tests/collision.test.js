import test from 'node:test';
import assert from 'node:assert/strict';
import { boxBox } from '../src/engine/collide.js';
import { mul, quatToMat, rng, rotX, rotY, transformPoint, translation } from '../src/engine/math.js';
import { Effects } from '../src/game/effects.js';
import { Player } from '../src/game/player.js';
import { renderer } from './helpers/renderer.js';
import { Garments } from '../src/game/garments.js';
import { TOMA } from '../src/game/samurai.js';
import { Physics, applyImpulse } from '../src/engine/physics.js';

const DT = 1 / 120;
const obb = (b) => {
  const m = quatToMat(b.rot);
  return { pos: b.pos, half: b.half, axes: [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]] };
};
const worst = (w) => {
  let deep = 0;
  for (let i = 0; i < w.bodies.length; i++)
    for (let k = i + 1; k < w.bodies.length; k++) {
      const hit = boxBox(obb(w.bodies[i]), obb(w.bodies[k]));
      if (hit) deep = Math.max(deep, ...hit.points.map((p) => p.depth));
    }
  return deep;
};
const turn = (axis, a) => [...axis.map((v) => v * Math.sin(a / 2)), Math.cos(a / 2)];
const cube = (pos, half, rot = [0, 0, 0, 1]) => obb({ pos, half, rot });

test('separate boxes do not touch, overlapping ones report depth and direction', () => {
  assert.equal(boxBox(cube([0, 0, 0], [1, 1, 1]), cube([2.1, 0, 0], [1, 1, 1])), null);
  const hit = boxBox(cube([1.9, 0.2, 0], [1, 1, 1]), cube([0, 0, 0], [1, 1, 1]));
  assert.ok(Math.abs(hit.n[0] - 1) < 1e-9 && hit.points.length === 4);
  assert.ok(hit.points.every((p) => Math.abs(p.depth - 0.1) < 1e-9));
});
test('a plank through the middle of a crate is caught, though no corner is inside', () => {
  const hit = boxBox(cube([0, 0, 0], [2, 0.05, 0.05]), cube([0, 0, 0], [0.4, 0.4, 0.4]));
  assert.ok(hit && hit.points.length);
});
test('crossed edges collide', () => {
  const tilt = turn([0, 0, 1], Math.PI / 4), other = turn([1, 0, 0], Math.PI / 4);
  const hit = boxBox(cube([0, 1.37, 0], [0.5, 0.5, 2], tilt), cube([0, 0, 0], [2, 0.5, 0.5], other));
  assert.ok(hit && hit.n[1] > 0.99 && hit.points.length === 1);
});
test('a messy pile of boxes and planks separates and settles', () => {
  const w = new Physics(), rand = rng(3);
  for (let i = 0; i < 8; i++) w.addBody([rand() * 1.5, 0.5 + i * 0.5, rand() * 1.5], [0.4, 0.4, 0.4], 30);
  for (let i = 0; i < 24; i++) w.addBody([rand() * 1.5, 1 + rand() * 3, rand() * 1.5], [0.03, 0.09, 0.4], 3);
  for (let i = 0; i < 1800; i++) w.stepBodies(DT);
  assert.ok(worst(w) < 0.03, `overlap ${worst(w)}`);
  assert.ok(w.bodies.every((b) => b.pos[1] > -0.02 && Math.hypot(...b.vel) < 1));
});
test('crates hurled together end up apart', () => {
  const w = new Physics();
  const a = w.addBody([-2, 0.4, 0], [0.4, 0.4, 0.4], 20), b = w.addBody([2, 0.4, 0.1], [0.4, 0.4, 0.4], 20);
  a.vel = [14, 1, 0]; b.vel = [-14, 1, 0];
  let deepest = 0;
  for (let i = 0; i < 900; i++) { w.stepBodies(DT); deepest = Math.max(deepest, worst(w)); }
  assert.ok(worst(w) < 0.01 && deepest < 0.25, `deepest ${deepest}`);
});
test('a crate cannot slide through a thin pole', () => {
  const w = new Physics();
  w.addCylinder(2, 0, 0.08, 0, 4);
  const b = w.addBody([0, 0.4, 0], [0.4, 0.4, 0.4], 20);
  b.vel = [9, 0, 0];
  for (let i = 0; i < 360; i++) w.stepBodies(DT);
  assert.ok(b.pos[0] < 1.6 + 0.02 || Math.abs(b.pos[2]) > 0.4, `at ${b.pos}`);
});
test('heavier things move less when hit, and resist being pushed', () => {
  const hit = [15, 60, 200].map((mass) => {
    const w = new Physics(), b = w.addBody([0, 0.4, 0], [0.4, 0.4, 0.4], mass);
    applyImpulse(b, [100, 20, 0], [0, 0, 0]);
    for (let i = 0; i < 600; i++) w.stepBodies(DT);
    return b.pos[0];
  });
  assert.ok(hit[0] > hit[1] * 2 && hit[1] > hit[2] * 2, `${hit}`);
  const shove = [15, 60, 200].map((mass) => {
    const w = new Physics(), b = w.addBody([1, 0.4, 0], [0.4, 0.4, 0.4], mass);
    const h = { pos: [0, 0, 0], vel: [0, 0, 0], radius: 0.3, height: 1.75, grounded: true };
    for (let i = 0; i < 240; i++) { h.vel[0] += (3.4 - h.vel[0]) * 0.1; w.moveCharacter(h, DT); w.stepBodies(DT); }
    assert.ok(h.pos[0] < b.pos[0], 'walked through it');
    return b.pos[0] - 1;
  });
  assert.ok(shove[0] > shove[1] && shove[1] > 0.3 && shove[2] < 0.05, `${shove}`);
});

test('the scarf and coat never end up inside the body, even in a sprint', () => {
  const g = new Garments({ mesh: () => ({}), updateMesh() {} }, TOMA.cloth);
  const wind = () => [2, 1];
  let deepest = 0;
  for (let f = 0; f < 360; f++) {
    const x = f * 0.1, s = Math.sin(f * 0.22) * 0.35;
    const torso = mul(translation(x, 0, 0), rotY(Math.PI / 2), rotX(0.25));
    const T = (p) => transformPoint(torso, p);
    const leg = (side, k) => ({ hip: T([side * 0.1, 0.92, 0]), knee: T([side * 0.1, 0.5 + Math.abs(k) * 0.3, 0.1 + k]), ankle: T([side * 0.1, 0.1, k * 1.2]) });
    const legs = [leg(1, s), leg(-1, -s)];
    g.update(1 / 60, torso, legs, [], wind);
    if (f < 30) continue;
    const shape = Garments.bodyShape(torso, legs, []);
    for (const [cloth, limbs] of [[g.cloths[0].body, shape.coat], [g.cloths[1].body, shape.scarf]])
      for (let i = 0; i < cloth.inv.length; i++) {
        if (!cloth.inv[i]) continue;
        const p = cloth.at(i);
        for (const { a, b, r0, r1 } of limbs) {
          const u = b.map((v, k) => v - a[k]), w = p.map((v, k) => v - a[k]);
          const t = Math.max(0, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2)));
          deepest = Math.max(deepest, r0 + (r1 - r0) * t - Math.hypot(...w.map((v, k) => v - u[k] * t)));
        }
      }
  }
  assert.ok(deepest < 0.02, `cloth ${deepest} m inside the body`);
});

test('jumping under a low roof: neither his head nor his scarf goes into it, and he comes down where he went up', () => {
  const w = new Physics(), p = new Player({ ...renderer, mesh: () => ({}) }, new Effects(renderer));
  w.addBox(0, 2.6, 0, 3, 0.4, 3);
  for (const x of [0, 1.7]) {                     // under the middle of it, and drifting in from outside
    p.enter(w, x, 0, -Math.PI / 2);
    for (let i = 0; i < 60; i++) { p.step(DT, [0, 0]); p.step(DT, [0, 0]); p.pose(1 / 60, 1, i / 60, () => [0, 0]); }
    p.jump();
    for (let i = 0; i < 70; i++) {
      for (let k = 0; k < 2; k++) { p.step(DT, x ? [-1, 0] : [0, 0]); const [a, y] = p.body.pos; assert.ok(Math.abs(a) > 1.5 || y + 1.89 <= 2.41, `crown at ${y + 1.89}`); }
      p.pose(1 / 60, 1, 1 + i / 60, () => [0, 0]);
      const chin = p.body.pos[1] + 1.75;
      for (const { spec, body } of p.garments.cloths) if (spec.shape === 'scarf') for (let k = 1; k < body.p.length; k += 3) assert.ok(body.p[k] < chin, `scarf at ${body.p[k]}, chin at ${chin}`);
    }
    assert.ok(p.body.grounded && (x || Math.hypot(p.body.pos[0], p.body.pos[2]) < 0.05), `${p.body.pos}`);
  }
});
