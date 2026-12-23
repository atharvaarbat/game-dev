import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { AudioEngine, falloff } from '../src/engine/audio.js';
import { LOOPS, SHOTS, LOOP_PAD } from '../src/game/sounds.js';
import { Soundscape } from '../src/game/soundscape.js';
import { buildMap } from '../src/maps/build.js';
import { findMap } from '../src/maps/index.js';

/** Records what would be played, using the real distance rules. */
function fakeEngine() {
  const real = new AudioEngine('', SHOTS, LOOPS, LOOP_PAD, null), log = [], loops = [];
  return Object.assign(real, {
    log, all: loops,
    play: (name, o = {}) => { log.push({ name, ...o }); return true; },
    loop: (name) => { const l = { name, gain: 0, set(g, o = {}) { l.gain = g; l.cutoff = o.cutoff; }, setAt(at, range, g, muffle = 0) { l.gain = real.hear(at, range).gain * g; l.muffle = muffle; }, dispose() {} }; loops.push(l); return l; },
  });
}
const calm = { rain: 0, wet: 0, bolt: undefined, wind: () => [2, 1] };
function scene(map) {
  const engine = fakeEngine(), s = new Soundscape(engine), world = buildMap(typeof map === 'string' ? findMap(map) : map);
  s.enter(world);
  const stand = (x, z, weather = calm, seconds = 2) => { const p = [x, world.terrain.surface(x, z), z]; for (let t = 0; t < seconds; t += 0.05) s.update(0.05, { pos: p }, { right: [0.7, 0, -0.7] }, weather); return p; };
  const loud = (name) => Math.max(...engine.all.filter((l) => l.name === name).map((l) => l.gain));
  return { engine, s, world, stand, loud };
}

test('every listed sound exists, is credited, and nothing unlisted is shipped', () => {
  const want = [...Object.entries(SHOTS).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `${n}-${i + 1}.ogg`)), ...Object.keys(LOOPS).map((n) => `loop-${n}.ogg`)];
  assert.deepEqual(readdirSync('sounds').filter((f) => f.endsWith('.ogg')).sort(), want.sort());
  const credits = readFileSync('sounds/CREDITS.md', 'utf8');
  for (const n of [...Object.keys(SHOTS), ...Object.keys(LOOPS).map((l) => `loop-${l}`)]) assert.ok(credits.includes(`\`${n}\``), `${n} is not credited`);
  assert.ok(existsSync('sounds/CREDITS.md'));
});
test('loudness falls steadily to exactly zero at the edge of earshot', () => {
  assert.equal(falloff(0, 10), 1);
  for (let d = 0; d < 10; d++) assert.ok(falloff(d, 10) > falloff(d + 1, 10));
  assert.equal(falloff(10, 10), 0); assert.equal(falloff(50, 10), 0);
});
test('a fire is loud beside it, fades with distance and stops out of range', () => {
  const { stand, loud } = scene('temple');
  const heard = [2, 5, 9, 13, 20].map((d) => { stand(14 - d * 0.7, 14 + d * 0.7); return loud('fire'); });
  heard.slice(1).forEach((g, i) => assert.ok(g < heard[i] || g === 0, `${heard}`));
  assert.ok(heard[0] > 0.6 && heard[4] === 0, `${heard}`);
});
test('a house in between muffles a fire', () => {
  const { s, stand } = scene({ id: 't', seed: 1, ground: { hills: 0 }, objects: [{ type: 'campfire', x: 0, z: -5 }, { type: 'house', x: 0, z: 0 }] });
  stand(0, 5); assert.ok(s.fires[0].muffle > 0.8);
  stand(5, -7); assert.ok(s.fires[0].muffle < 0.1);
});
test('footsteps know what is underfoot', () => {
  const t = scene('temple'), at = (g, x, z) => g.s.surface([x, g.world.physics.supportHeight(x, g.world.physics.groundHeight(x, z) + 3, z, 0.3), z]);
  assert.equal(at(t, 0, 0), 'stone'); assert.equal(at(t, 20, 12), 'grass'); assert.equal(at(t, 22, 0), 'dirt');
  assert.equal(at(t, -9, 14), 'wood', 'the bridge'); assert.equal(t.s.surface([-9, t.world.physics.groundHeight(-9, 17.5), 17.5]), 'water');
  assert.equal(at(scene('pass'), 14, -10), 'snow');
});
test('rain is duller under a roof, and crickets hush for rain and for fighting', () => {
  const { engine, stand, loud, s } = scene({ id: 't', seed: 1, ground: { hills: 0 }, objects: [{ type: 'stall', x: 0, z: 0 }] });
  const wet = { ...calm, rain: 1, wet: 1 }, rain = engine.all.find((l) => l.name === 'rain');
  stand(10, 10, wet); const open = rain.cutoff;
  stand(0, -0.6, wet); assert.ok(rain.cutoff < open / 4);
  assert.ok(loud('crickets') < 0.1);
  stand(10, 10); const quiet = loud('crickets'); assert.ok(quiet > 0.4);
  s.cue('shatter', { pos: [10, 0, 10], kind: 'crate', mass: 20 }); stand(10, 10, calm, 0.1);
  assert.ok(loud('crickets') < 0.05);
  stand(10, 10, calm, 9); assert.ok(loud('crickets') > 0.4, 'they should start again');
});
test('heavy things sound deeper, and a big crash does not flood the mixer', () => {
  const { engine, s } = scene('temple'), hit = (kind, mass) => { engine.log.length = 0; s.bursts = 0; s.cue('strike', { pos: [0, 0, 0], kind, mass }); return engine.log[0]; };
  assert.ok(hit('crate', 14).rate > hit('chest', 69).rate);
  assert.equal(hit('jar', 10).name, 'hit-jar'); assert.equal(hit('stone', 190).name, 'hit-stone');
  engine.log.length = 0; s.bursts = 0;
  for (let i = 0; i < 80; i++) s.cue('knock', { pos: [0, 0, 0], kind: 'plank', mass: 1, jolt: 5 });
  assert.ok(engine.log.length < 20);
});
test('thunder comes after the flash, once per bolt', () => {
  const { engine, stand } = scene('temple');
  stand(0, 0); engine.log.length = 0;
  stand(0, 0, { ...calm, bolt: 0.1 }); stand(0, 0);
  const t = engine.log.filter((p) => p.name === 'thunder');
  assert.equal(t.length, 1); assert.ok(t[0].delay >= 0.6);
});
test('snowy mountains, a quiet lake and a flowing river each sound right', () => {
  const river = scene('village'); river.stand(12, 5); assert.ok(river.loud('river') > 0.3); river.stand(-20, 0); assert.equal(river.loud('river'), 0);
  const lake = scene('lake'); lake.stand(-3, 4); assert.ok(lake.loud('pond') > 0.1); assert.equal(lake.loud('river'), 0);
});
