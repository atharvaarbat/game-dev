import test from 'node:test';
import assert from 'node:assert/strict';
import { GameCamera } from '../src/game/camera.js';
import { Effects } from '../src/game/effects.js';
import { Level } from '../src/game/level.js';
import { Player } from '../src/game/player.js';
import { Weather } from '../src/game/weather.js';
import episode from '../src/game/story/episode1.js';
import { Stage } from '../src/game/story/stage.js';
import { buildMap } from '../src/maps/build.js';
import { STORY_MAPS, findMap } from '../src/maps/index.js';

const DT = 1 / 60;
const renderer = { mesh: () => ({}), updateMesh() {}, instanced: () => ({}), updateInstances() {}, level: () => ({}), free() {}, resetShadows() {} };
/** The whole stage without a browser: real maps, people, physics and fights; words go into a list. */
async function theatre() {
  let level = null;
  const said = [], saved = [], fx = new Effects(renderer), weather = new Weather(true);
  const screen = Object.fromEntries(['clear', 'film', 'card', 'prompt', 'goal', 'skippable', 'holding', 'black', 'hurt', 'mark', 'fight'].map((n) => [n, () => {}]));
  screen.line = (name, text) => { if (text) said.push(text); };
  const s = new Stage({ renderer, fx, player: new Player(renderer, fx), camera: new GameCamera(), weather, screen, getLevel: () => level, music() {}, store: { set: (_, id) => saved.push(id) }, loadMap: (id) => { level = new Level(renderer, findMap(id), fx, weather.wind); } });
  s.hero.p.onSlash = (at, yaw, move) => s.struck(at, yaw, move);
  await s.prepare(episode.people);
  const frame = (move = [0, 0], run = true) => { const dt = DT * (s.freeze > 0 ? 0.06 : s.pace); for (let i = 0; i < 2; i++) s.step(dt / 2, move, run); s.update(dt, DT); };
  return { s, said, saved, frame };
}
const to = (a, x, z) => { const dx = x - a[0], dz = z - a[2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };

const WAY = [[-22.6, -4], [-16.4, -4], [-12, -5.2], [-8.0, -5.3], [-5.2, -5.3, 1], [2.0, -5.2], [4.8, -5.3, 1], [11.6, -4.6], [14, -0.6, 1], [18, -1.2], [22, -1.4], [23.4, -6.6], [24.6, -9.5], [28.3, -9.6], [29.4, -8, 1], [29.4, -5.9], [29.2, -3.2, 1], [29.2, -0.9], [29, 1.8, 1], [29, 4], [26, 7.2, 1]];
/** Plays like someone who knows what to do. */
function bot(s) {
  let i = 0;
  return () => {
    const p = s.hero.p, at = p.body.pos;
    if (s.spot) { if (s.near(s.spot.x, s.spot.z, s.spot.reach * 0.6)) s.pressed = true; return to(at, s.spot.x, s.spot.z); }
    if (s.quarry || ['chase', 'boats'].includes(s.director.part.id)) {
      if (Math.hypot(WAY[i][0] - at[0], WAY[i][1] - at[2]) < 0.6 && i < WAY.length - 1 && WAY[++i][2]) p.jump();
      return to(at, WAY[i][0], WAY[i][1]);
    }
    const f = s.fight, far = (e) => Math.hypot(e.actor.pos[0] - at[0], e.actor.pos[2] - at[2]), foe = f?.standing.sort((a, b) => far(a) - far(b))[0];
    if (!foe || f.over) return [0, 0];
    const q = foe.actor.pos, yaw = Math.atan2(q[0] - at[0], q[2] - at[2]), danger = f.foes.some((e) => e.state === 'attack'), open = foe.kind === 'boar' ? foe.state === 'winded' : !danger;
    if (danger !== !!p.held) p.guard(danger);
    if (foe.state === 'charge' && far(foe) < 3.6 && p.doing !== 'dodge') p.dodge([Math.cos(foe.way), -Math.sin(foe.way)]);
    if (!open) return [0, 0];
    if (far(foe) > 1.8) return to(at, q[0], q[2]);
    p.startSlash(yaw);
    return [0, 0];
  };
}
function playAll(t, { skip }) {
  const { s, frame } = t, act = bot(s), parts = [], times = {};
  s.director.start(episode);
  for (let n = 0; n < 60 * 600 && s.active; n++) {
    const { id } = s.director.part;
    if (parts.at(-1) !== id) parts.push(id);
    times[id] = (times[id] ?? 0) + DT;
    assert.ok(times[id] < 110, `stuck in ${id}: ${JSON.stringify({ filming: s.director.filming, at: s.hero.pos, spot: s.spot, hp: s.fight?.hp })}`);
    assert.ok(s.hero.pos.every(Number.isFinite));
    if (s.director.filming) { if (skip) s.director.skip(); s.pressed = true; frame(); } else frame(act());
  }
  return parts;
}
const ALL = episode.parts.map((p) => p.id);

test('the whole episode can be played, watching everything', async () => {
  const t = await theatre();
  assert.deepEqual(playAll(t, { skip: false }), ALL);
  assert.deepEqual([...new Set(t.saved)], ALL);
  for (const line of ['Count them.', 'And the last. Akiyama Fumi, mother of the traitor Toma.', 'Someone who forgot to do his job.', 'Sakuma Ren.', 'I stole one.', 'My lord. The eighth one lives.']) assert.ok(t.said.includes(line), line);
});
test('the whole episode can be played with every film skipped', async () => {
  const t = await theatre();
  assert.deepEqual(playAll(t, { skip: true }), ALL);
});
test('skipping halfway through any film leaves things ready for what follows', async () => {
  const { s, frame } = await theatre();
  for (const part of episode.parts) for (const wait of [0.4, 6, 14]) {
    s.director.start(episode, part.id);
    for (let i = 0; i < wait * 60 && s.active && s.director.filming; i++) { s.pressed = true; frame(); }
    if (!s.active || !s.director.filming) continue;
    s.director.skip(); frame(); frame();
    if (!s.playing) continue;
    assert.ok(s.hero.free && !s.hero.walking && !s.hero.p.busy, `${part.id} after ${wait}s: ${s.hero.p.doing}`);
    const [x, y, z] = s.hero.pos;
    for (let i = 0; i < 50; i++) frame([0, -1]);
    assert.ok(Math.hypot(s.hero.pos[0] - x, s.hero.pos[2] - z) > 0.3 || s.hero.pos[1] !== y, `${part.id}: he can move`);
  }
});
test('losing a fight starts that fight again, without its film', async () => {
  const { s, frame } = await theatre();
  for (const id of ['three', 'boar']) {
    s.director.start(episode, id);
    s.director.skip(); frame(); frame();
    const first = s.fight;
    s.fight.hp = 1; s.fight.grace = 0;
    let saw = false;
    for (let i = 0; i < 60 * 40 && s.fight === first; i++) { frame(); saw ||= !!s.director.failed; }
    for (let i = 0; i < 3; i++) frame();
    assert.ok(saw && s.fight && s.fight !== first, `${id} restarted`);
    assert.deepEqual([s.director.part.id, s.playing, s.fight.hp, s.hero.p.action?.move.down ?? false], [id, true, s.fight.max, false]);
  }
});
test('falling in the river does not strand him, and losing her starts the chase again', async () => {
  const { s, frame } = await theatre();
  s.director.start(episode, 'boats');
  s.director.skip(); frame(); frame();
  Object.assign(s.hero.p.body, { pos: [28, -0.9, -5], vel: [0, 0, 0] });
  for (let i = 0; i < 60 * 25 && !s.director.filming; i++) frame(s.hero.pos[2] < 7.4 && s.hero.pos[0] > 26.8 ? to(s.hero.pos, 27.6, 8.2) : to(s.hero.pos, 25.4, 7.6));
  assert.ok(s.director.filming, `reached her from the water, at ${s.hero.pos}`);
  s.director.start(episode, 'chase');
  let again = false;
  for (let i = 0; i < 60 * 40 && !again; i++) { frame(); again = !!s.director.failed; }
  assert.ok(again);
});
test('leaving the story puts the hero back as he was', async () => {
  const { s, frame } = await theatre();
  s.director.start(episode, 'three');
  s.director.skip(); frame(); frame();
  s.leave();
  assert.ok(!s.active && !s.fight && !s.things.size && !s.lamps.length && [...s.people.values()].every((a) => !a.visible));
  assert.deepEqual([s.hero.p.cover, s.hero.p.unarmed, s.hero.p.drawn, [...s.hero.p.hide]], [false, false, false, ['cape']]);
});
for (const map of STORY_MAPS) test(`${map.name}: builds without broken geometry`, () => assert.ok(buildMap(map).mesh.every(Number.isFinite)));
