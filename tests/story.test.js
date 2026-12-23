import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/engine/physics.js';
import { Actor } from '../src/game/story/actor.js';
import { BOAR, Fight, HERO, lands } from '../src/game/story/combat.js';
import { Director } from '../src/game/story/director.js';
import { Player } from '../src/game/player.js';
import { person } from '../src/game/cast/index.js';

const DT = 1 / 60;
const stage = (log = []) => ({ log, clear() { log.push('clear'); }, save(id) { log.push(`save ${id}`); }, finished() { log.push('finished'); } });
const run = (d, seconds) => { for (let i = 0; i < seconds / DT; i++) d.update(DT); };

test('director: waits run in order and parts follow each other', () => {
  const s = stage();
  const d = new Director(s);
  d.start({ id: 'e', parts: [{ id: 'a', setup() {}, *run() { s.log.push('a1'); yield 1; s.log.push('a2'); } }, { id: 'b', setup() {}, *run() { s.log.push('b1'); yield 0.5; } }] });
  run(d, 0.5);
  assert.deepEqual(s.log, ['clear', 'save a', 'a1']);
  run(d, 0.6);
  assert.deepEqual(s.log.slice(3), ['a2', 'clear', 'save b', 'b1']);
  run(d, 0.6);
  assert.equal(s.log.at(-1), 'finished');
  assert.equal(d.active, false);
});
test('director: skipping runs a film to the next play, never through it', () => {
  const s = stage(), d = new Director(s);
  let pressed = false;
  d.start({ id: 'e', parts: [{ id: 'a', setup() {}, *run() { yield 100; yield () => false; d.play(); yield { play: () => pressed }; d.film(); s.log.push('after'); yield 100; s.log.push('end'); } }] });
  d.update(DT);
  d.skip(); run(d, 0.1);
  assert.equal(d.filming, false);
  d.skip(); run(d, 1);
  assert.ok(!s.log.includes('after'), 'play cannot be skipped');
  pressed = true; run(d, 0.1);
  assert.ok(s.log.includes('after') && !s.log.includes('end'), 'the next film plays normally');
  d.skip(); run(d, 0.1);
  assert.ok(s.log.includes('end'));
});
test('director: failing sets the part up again and skips its opening film', () => {
  const s = stage(), d = new Director(s);
  let setups = 0, fights = 0;
  d.start({ id: 'e', parts: [{ id: 'fight', setup() { setups++; }, *run() { yield 30; d.play(); fights++; yield { play: () => false }; } }] });
  d.update(DT); d.skip(); run(d, 0.1);
  assert.deepEqual([setups, fights], [1, 1]);
  d.fail(0.5); d.fail(0.5); run(d, 0.7);
  assert.deepEqual([setups, fights, d.filming], [2, 2, false]);
});
test('director: a script that never waits is reported', () => {
  const d = new Director(stage());
  d.start({ id: 'e', parts: [{ id: 'loop', setup() {}, *run() { for (;;) yield 0; } }] });
  assert.throws(() => d.update(DT), /never waits/);
});

// ---------------------------------------------------------------- people
const RENDERER = { mesh: () => ({}), updateMesh() {} }, FX = { cue() {}, dust() {}, spark() {}, sparks() {} };
const world = () => {
  const ph = new Physics(() => 0);
  ph.addBox(0, 1.5, 0, 6, 3, 4); ph.addBox(9, 1.5, 0, 6, 3, 4);      // two flat roofs with 3 m between them
  return ph;
};
const someone = async (id) => new Actor(id, new Player(RENDERER, FX, await person(id)));

test('actor: follows a route over a gap, and skipping it ends in the same place', async () => {
  const route = [[2.5, 0], [6.8, 0, { jump: true, y: 3.2 }], [10, 1]], a = await someone('thug3'), b = await someone('thug3'), ph = world();
  a.put(ph, -2, 0, 0, 3.2);
  assert.equal(a.pos[1], 3);
  a.go(route, { speed: 6, face: 1 });
  let air = 0;
  for (let i = 0; i < 400 && a.walking; i++) { a.step(1 / 120); if (!a.p.body.grounded) air++; assert.ok(a.pos[1] > 2.9, 'never falls'); }
  assert.ok(air > 20 && !a.walking);
  b.put(ph, -2, 0, 0, 3.2).go(route, { face: 1 }).arrive();
  for (const i of [0, 1, 2]) assert.ok(Math.abs(a.pos[i] - b.pos[i]) < 0.05, `${a.pos} and ${b.pos}`);
});

// ---------------------------------------------------------------- fights
const ARENA = { x0: -9, x1: 9, z0: -9, z1: 9 };
async function fight(ids, kind, events = {}, rand = () => 0.4) {
  const ph = new Physics(() => 0), hero = new Player(RENDERER, FX);
  hero.enter(ph, 0, 0, 0);
  hero.drawn = true;
  const f = new Fight(hero, { arena: ARENA, events, rand });
  hero.onSlash = (at, yaw, move) => f.strike(at, yaw, move);
  for (const [i, id] of ids.entries()) f.add((await someone(id)).put(ph, (i - 1) * 2.5, 4.5, Math.PI), kind);
  const tick = (seconds, each = () => {}) => { for (let i = 0; i < seconds * 120; i++) { each(f, hero); hero.step(1 / 120, [0, 0], false); for (const e of f.foes) e.actor.step(1 / 120); f.update(1 / 120); } };
  return { f, hero, tick };
}
test('blows land in front and in reach only', () => {
  assert.ok(lands([0, 0, 0], 0, [0, 0, 1.5], 2, 1));
  assert.ok(!lands([0, 0, 0], 0, [0, 0, 2.5], 2, 1));
  assert.ok(!lands([0, 0, 0], 0, [0, 0, -1.5], 2, 1));
  assert.ok(!lands([0, 3, 0], 0, [0, 0, 1], 2, 1));
});
test('three men: one attacks at a time, and standing still loses', async () => {
  let dead = false;
  const { f, tick } = await fight(['thug1', 'thug2', 'thug3'], 'thug', { dead: () => { dead = true; } });
  tick(40, () => assert.ok(f.foes.filter((e) => e.state === 'attack').length <= 1));
  assert.ok(dead && f.hp === 0);
});
test('three men: guarding costs nothing, dodging costs nothing', async () => {
  const held = await fight(['thug1'], 'thug');
  held.hero.guard(true);
  held.tick(12);
  assert.equal(held.f.hp, HERO.hp);
  const { f, hero, tick } = await fight(['thug1'], 'thug');
  tick(8, () => { const a = f.foes[0].actor.p.action; if (f.foes[0].state === 'attack' && a?.t > 0.60 && a.t < 0.63) hero.dodge([1, 0]); });
  assert.equal(f.hp, HERO.hp);
});
test('three men: they go down to the sheath', async () => {
  let won = false;
  const { hero, f, tick } = await fight(['thug1', 'thug2', 'thug3'], 'thug', { won: () => { won = true; } });
  hero.cover = true;
  tick(40, () => { const near = f.standing.sort((a, b) => Math.hypot(a.actor.pos[0] - hero.body.pos[0], a.actor.pos[2] - hero.body.pos[2]) - Math.hypot(b.actor.pos[0] - hero.body.pos[0], b.actor.pos[2] - hero.body.pos[2]))[0]; if (near) hero.startSlash(Math.atan2(near.actor.pos[0] - hero.body.pos[0], near.actor.pos[2] - hero.body.pos[2])); });
  assert.ok(won, `${f.standing.length} still standing, hp ${f.hp}`);
});
test('Daihachi: armour turns the blade until he misses a charge, and three straps end it', async () => {
  const seen = { clang: 0, strap: 0, winded: 0, won: 0 };
  const { f, hero, tick } = await fight(['daihachi'], 'boar', { clang: () => seen.clang++, strap: () => seen.strap++, winded: () => seen.winded++, won: () => seen.won++ });
  const boar = f.foes[0], to = () => Math.atan2(boar.actor.pos[0] - hero.body.pos[0], boar.actor.pos[2] - hero.body.pos[2]);
  boar.actor.pos[0] = 0; boar.actor.pos[2] = 1.6;
  hero.startSlash(0); tick(0.4);
  assert.ok(seen.clang >= 1 && boar.straps === BOAR.straps);
  // A careful player: guards his blows, slips the charge, runs in while he is winded.
  for (let i = 0; i < 120 * 120 && !f.over; i++) {
    const d = Math.hypot(boar.actor.pos[0] - hero.body.pos[0], boar.actor.pos[2] - hero.body.pos[2]);
    let move = [0, 0];
    if (boar.state === 'attack') { if (!hero.held) hero.guard(true); } else if (hero.held) hero.guard(false);
    if (boar.state === 'charge' && d < 3.4 && hero.doing !== 'dodge') hero.dodge([Math.cos(boar.way), -Math.sin(boar.way)]);
    if (boar.state === 'winded') { if (d > 1.9) move = [Math.sin(to()), Math.cos(to())]; else hero.startSlash(to()); }
    hero.step(1 / 120, move, true); boar.actor.step(1 / 120); f.update(1 / 120);
  }
  assert.deepEqual([seen.strap, seen.won], [3, 1], JSON.stringify({ seen, hp: f.hp, state: boar.state }));
  assert.ok(f.hp >= 3, `careful play is safe, hp ${f.hp}`);
});
test('Daihachi: a charge goes through a guard and knocks the hero down, and he gets up again', async () => {
  const { f, hero, tick } = await fight(['daihachi'], 'boar');
  let fell = false, up = false;
  hero.guard(true);
  tick(25, () => { if (hero.doing === 'fall') fell = true; if (fell && !hero.action?.move.down) up = true; if (up) f.over = true; });
  assert.ok(fell && up && f.hp < HERO.hp);
});
