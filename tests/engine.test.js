import test from 'node:test';
import assert from 'node:assert/strict';
import { angleDelta, lookAt, mul, perspective, project, quatToMat, rotX, sphereVisible, transformPoint, translation } from '../src/engine/math.js';
import { boneMatrix, solveLimb } from '../src/engine/ik.js';
import { MAX_GLYPHS, describeGlyphs } from '../src/engine/glyphs.js';
import { MATERIALS } from '../src/engine/materials.js';
import { MeshBuilder, STRIDE, chunkMesh } from '../src/engine/mesh.js';
import { Physics } from '../src/engine/physics.js';
import { SoftBody } from '../src/engine/soft.js';
import { Governor } from '../src/game/governor.js';
import { GameCamera, clearDistance } from '../src/game/camera.js';
import { Props } from '../src/game/props.js';

const DT = 1 / 120;
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);
const hero = (x, y, z) => ({ pos: [x, y, z], vel: [0, 0, 0], radius: 0.3, height: 1.75, grounded: false });
const walk = (world, ch, vx, vz, seconds) => {
  for (let t = 0; t < seconds; t += DT) { ch.vel[0] = vx; ch.vel[2] = vz; world.moveCharacter(ch, DT); }
};

test('the point the camera looks at lands in the middle of the screen', () => {
  const vp = mul(perspective(0.5, 1.6, 1, 100), lookAt([10, 12, 10], [1, 0, 2]));
  const p = project(vp, [1, 0, 2]);
  near(p[0], 0); near(p[1], 0);
});
test('perspective makes farther objects smaller', () => {
  const vp = mul(perspective(0.5, 1, 1, 100), lookAt([0, 0, 10], [0, 0, 0]));
  assert.ok(project(vp, [1, 0, 0])[0] > project(vp, [1, 0, -10])[0]);
});
test('matrices compose right to left', () => {
  const p = transformPoint(mul(translation(0, 5, 0), rotX(Math.PI / 2)), [0, 0, 1]);
  near(p[0], 0); near(p[1], 4); near(p[2], 0);
});
test('angles take the short way round', () => {
  near(angleDelta(3, -3), 2 * Math.PI - 6);
  near(angleDelta(-3, 3), 6 - 2 * Math.PI);
});

test('culling keeps visible spheres and drops hidden ones', () => {
  const vp = mul(perspective(0.6, 1.5, 1, 50), lookAt([0, 0, 10], [0, 0, 0]));
  assert.ok(sphereVisible(vp, [0, 0, 0], 1));
  assert.ok(sphereVisible(vp, [5.5, 0, 0], 2), 'overlaps the right edge');
  assert.ok(!sphereVisible(vp, [30, 0, 0], 1));
  assert.ok(!sphereVisible(vp, [0, 0, 20], 1), 'behind the camera');
});
test('chunking keeps every triangle', () => {
  const mb = new MeshBuilder();
  for (let i = 0; i < 6; i++) mb.box(i * 7, 0, -i * 3, 1, 1, 1);
  const src = mb.build(), { data, chunks } = chunkMesh(src, 8);
  assert.equal(chunks.reduce((n, c) => n + c.count, 0), src.length / STRIDE);
  assert.ok(Math.abs(data.reduce((a, b) => a + b, 0) - src.reduce((a, b) => a + b, 0)) < 1e-2);
});

test('glyphs are ranked by ink and described by where the ink sits', () => {
  const zones = { '.': [0, 0, 0, 0, 0.1, 0.1], '#': [0.6, 0.6, 0.6, 0.6, 0.6, 0.6], '|': [0.2, 0.2, 0.2, 0.2, 0.2, 0.2] };
  const set = describeGlyphs('#.|#', (c) => zones[c]);
  assert.deepEqual(set.map((g) => g.ch), [' ', '.', '|', '#']);
  assert.deepEqual([set[0].rank, set[3].rank], [0, 1]);
  assert.ok(set[3].shape.every((v) => Math.abs(v) < 1e-9), 'even ink should have a flat shape');
  assert.ok(set[1].shape[4] > 1 && set[1].shape[0] === -1, 'a full stop sits at the bottom');
});
test('character sets fit the glyph table', () =>
  MATERIALS.forEach((m) => assert.ok(new Set(m.chars).size < MAX_GLYPHS, m.name)));
test('material ids fit the shader encoding', () => assert.ok(MATERIALS.length < 31));

test('hero falls and lands on the ground', () => {
  const w = new Physics(() => 0.5), h = hero(0, 4, 0);
  walk(w, h, 0, 0, 2);
  near(h.pos[1], 0.5); assert.ok(h.grounded);
});
test('hero is stopped by a wall and slides along it', () => {
  const w = new Physics(), h = hero(0, 0, 0);
  w.addBox(2, 1, 0, 1, 2, 20);
  walk(w, h, 3, 2, 2);
  near(h.pos[0], 1.2, 1e-3);
  assert.ok(h.pos[2] > 3.5);
});
test('rotated walls block too', () => {
  const w = new Physics(), h = hero(0, 0, 0);
  w.addBox(3, 1, 0, 1, 2, 30, Math.PI / 4);
  walk(w, h, 4, 0, 0.5);
  const before = Physics.footprint([...w.near(3, 0, 1)][0], ...[h.pos[0], h.pos[2]]).d;
  walk(w, h, 4, 0, 2);
  const after = Physics.footprint([...w.near(3, 0, 1)][0], ...[h.pos[0], h.pos[2]]).d;
  assert.ok(before >= 0.3 - 1e-3 && after >= 0.3 - 1e-3);
});
test('hero climbs a low step but not a high one', () => {
  const w = new Physics(), a = hero(0, 0, 0), b = hero(0, 0, 10);
  w.addBox(3, 0.15, 0, 2, 0.3, 4);
  w.addBox(3, 0.4, 10, 2, 0.8, 4);
  walk(w, a, 2, 0, 1.4); walk(w, b, 2, 0, 1.4);
  near(a.pos[1], 0.3); near(b.pos[1], 0);
  near(b.pos[0], 1.7, 1e-3);
});
test('a dropped crate comes to rest and sleeps on the ground', () => {
  const w = new Physics();
  const b = w.addBody([0, 2, 0], [0.4, 0.4, 0.4], 20);
  b.rot = [0.2, 0.1, 0, Math.sqrt(1 - 0.05)];
  for (let i = 0; i < 1200; i++) w.stepBodies(DT);
  assert.ok(b.asleep, 'still moving');
  near(b.pos[1], 0.4, 0.04);
  assert.ok(quatToMat(b.rot).every(Number.isFinite));
});
test('stacked crates stay stacked', () => {
  const w = new Physics();
  w.addBody([0, 0.4, 0], [0.4, 0.4, 0.4], 20);
  const top = w.addBody([0.05, 1.25, 0.05], [0.4, 0.4, 0.4], 20);
  for (let i = 0; i < 1200; i++) w.stepBodies(DT);
  near(top.pos[1], 1.2, 0.06);
});
test('hero can land and stand on a crate', () => {
  const w = new Physics(), h = hero(0, 2, 0);
  w.addBody([0, 0.45, 0], [0.45, 0.45, 0.45], 20);
  for (let i = 0; i < 240; i++) { w.moveCharacter(h, DT); w.stepBodies(DT); }
  near(h.pos[1], 0.9, 0.03); assert.ok(h.grounded);
});
test('leg IK reaches the goal, keeps bone lengths and bends the knee forward', () => {
  const len = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const hip = [0, 0.9, 0], goal = [0.05, 0.1, 0.2];
  const { joint, end } = solveLimb(hip, goal, 0.44, 0.42, [0, 0, 1]);
  near(len(hip, joint), 0.44); near(len(joint, end), 0.42); near(len(end, goal), 0);
  assert.ok(joint[2] > 0.1);
  const tip = transformPoint(boneMatrix(hip, joint, [0, 0, 1]), [0, -0.44, 0]);
  near(len(tip, joint), 0);
});
test('walking into a crate moves it', () => {
  const w = new Physics(), h = hero(0, 0, 0);
  const b = w.addBody([1.2, 0.4, 0], [0.4, 0.4, 0.4], 20);
  for (let t = 0; t < 1; t += DT) { h.vel[0] = 3; w.moveCharacter(h, DT); w.stepBodies(DT); }
  assert.ok(b.pos[0] > 1.8, `crate at ${b.pos[0]}`);
});

test('quality drops when that helps and is restored when it does not', () => {
  const run = (cost) => {
    const r = { quality: 1 }, g = new Governor(r);
    for (let i = 0; i < 900; i++) g.frame(cost(r.quality));
    return r.quality;
  };
  assert.equal(run(() => 1 / 60), 1);
  assert.equal(run(() => 1 / 30), 1, 'capped display should keep full quality');
  assert.ok(run((q) => 0.024 * q) < 1);
});

const still = () => [0, 0];
test('a hanging weight swings but its rope does not stretch', () => {
  const s = new SoftBody();
  const ids = SoftBody.rope(s, [0, 3, 0], [1, 3, 0], 4, 1, {}, false);
  for (let i = 0; i < 1200; i++) s.step(1 / 60, still, [], 12);
  const [x, y] = s.at(ids[3]);
  near(x, 0, 0.1); near(y, 2, 0.05);
});
test('cloth stays pinned, blows with the wind and wraps around the hero', () => {
  const s = SoftBody.cloth([0, 2, 0], [1, 0, 0], [0, -1.5, 0], 6, 8, (i, j) => j === 0);
  for (let i = 0; i < 300; i++) s.step(1 / 60, () => [0, 5]);
  near(s.at(0)[1], 2); assert.ok(s.at(45)[2] > 0.2, 'wind has no effect');
  const h = { pos: [0.5, 0, 0], radius: 0.4, height: 1.8 };
  for (let i = 0; i < 300; i++) s.step(1 / 60, still, [h]);
  assert.ok(s.p.every(Number.isFinite));
  for (let i = 6; i < 48; i++) { const [x, y, z] = s.at(i); if (y < 1.7) assert.ok(Math.hypot(x - 0.5, z) > 0.4); }
});
test('a crate floats partly submerged', () => {
  const w = new Physics(() => -3);
  w.waterHeight = () => 0;
  const vol = 0.8 ** 3;
  const light = w.addBody([0, 1, 0], [0.4, 0.4, 0.4], vol * 40), heavy = w.addBody([3, 1, 0], [0.4, 0.4, 0.4], vol * 200);
  const stone = w.addBody([6, 1, 0], [0.4, 0.4, 0.4], vol * 900);
  for (let i = 0; i < 3600; i++) w.stepBodies(DT);
  near(light.pos[1], 0.4 - 0.8 * 0.1, 0.04); near(heavy.pos[1], 0, 0.04);
  assert.ok(stone.pos[1] < -2.4, 'stone should sink');
});
test('two sword hits smash a crate, one smashes a jar, and debris is capped', () => {
  const physics = new Physics();
  const fx = { sparks() {}, dust() {}, splash() {}, cue() {} };
  const spots = [{ kind: 'crate', x: 0, z: 1, size: 0.8 }, { kind: 'jar', x: 9, z: 0, size: 0.6 }];
  const props = new Props({ mesh: () => ({}) }, { physics, propSpots: spots }, fx);
  props.slash([0, 0, 0], (x, z) => Math.hypot(x, z) < 3);
  assert.equal(props.live.length, 2);
  props.slash([0, 0, 0], (x, z) => Math.hypot(x, z) < 5);
  assert.deepEqual(props.live.map((p) => p.kind), ['jar']);
  assert.equal(props.debris.length, 12);
  props.slash([9, 0, 1], (x) => x > 5);
  assert.equal(props.live.length, 0);
  for (let i = 0; i < 1200; i++) { physics.stepBodies(DT); props.afterStep(); }
  assert.ok(physics.bodies.every((b) => b.pos.every(Number.isFinite) && b.pos[1] > -0.1));
  assert.ok(physics.bodies.filter((b) => b.asleep).length > 15, 'debris never settles');
  props.update(60, [50, 0, 50]);
  assert.equal(props.live.length, 2);
});

const follow = (cam, w, hero, seconds, keys) => { for (let t = 0; t < seconds; t += DT) { keys?.(cam); cam.update(DT, hero, w, 1600, 900); } };
test('the chase camera sits behind the hero and keys follow it', () => {
  const w = new Physics(), cam = new GameCamera(), yaw = 1.1, face = [Math.sin(yaw), Math.cos(yaw)];
  const hero = { pos: [3, 0, -2], vel: [0, 0, 0], yaw, moving: false };
  const drone = cam.toWorld([0, 1]);
  near(drone[0], -Math.SQRT1_2); near(drone[1], -Math.SQRT1_2);
  cam.toggle(yaw); cam.snap(hero.pos, 0, yaw); follow(cam, w, hero, 2);
  const back = [cam.eye[0] - 3, cam.eye[2] + 2];
  assert.ok(back[0] * face[0] + back[1] * face[1] < -3.5, 'not behind him');
  const ahead = cam.toWorld([0, 1]);
  near(ahead[0], face[0]); near(ahead[1], face[1]);
  const [x, y] = cam.toScreen([3, 1, -2], 1600, 900);
  assert.ok(x > 500 && x < 900 && y > 250 && y < 650, `hero drawn at ${x},${y}`);
});
test('looking around stays within limits, and running turns the camera back behind him', () => {
  const w = new Physics(), cam = new GameCamera(), hero = { pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, moving: true };
  cam.toggle(0); cam.blend = 1; cam.turn(0, 9e4); follow(cam, w, hero, 0.2);
  assert.ok(cam.eye[1] > 1 && cam.eye[1] < 7); cam.turn(0, -9e4); follow(cam, w, hero, 0.2);
  assert.ok(cam.eye[1] > 0.2, 'camera went underground');
  cam.turn(-600, 0); const off = () => Math.abs(angleDelta(cam.azimuth, Math.PI)), before = off();
  follow(cam, w, hero, 1); near(off(), before, 1e-6);
  follow(cam, w, hero, 5); assert.ok(off() < 0.1, `still ${off()} off`);
});
test('walls push the camera in, poles and the map edge do not', () => {
  const w = new Physics();
  w.addBox(0, 2, 3, 10, 4, 0.5).tag = 'wood';
  w.addCylinder(3, 0, 0.12, -1, 5).tag = 'wood';
  w.addBox(-3, 2, 0, 0.5, 10, 10);
  assert.ok(clearDistance(w, [0, 1.5, 0], [0, 0, 1], 5) < 2.75);
  near(clearDistance(w, [0, 1.5, 0], [1, 0, 0], 5), 5); near(clearDistance(w, [0, 1.5, 0], [-1, 0, 0], 5), 5);
});
