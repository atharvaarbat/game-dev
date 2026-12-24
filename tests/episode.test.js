import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameCamera } from '../src/game/camera.js';
import { Effects } from '../src/game/effects.js';
import { Level } from '../src/game/level.js';
import { Player } from '../src/game/player.js';
import { Weather } from '../src/game/weather.js';
import episode from '../src/game/story/episode1.js';
import { LINE, cut, reading, wrap } from '../src/game/story/captions.js';
import { Stage, WIDE } from '../src/game/story/stage.js';
import { Physics } from '../src/engine/physics.js';
import { buildMap } from '../src/maps/build.js';
import { STORY_MAPS, findMap } from '../src/maps/index.js';
import { plantsBetween } from './helpers/plants.js';
import { renderer } from './helpers/renderer.js';

const DT = 1 / 60;
/** The whole stage without a browser: real maps, people, physics and fights; words go into a list. */
async function theatre() {
  let level = null;
  const said = [], saved = [], fx = new Effects(renderer), weather = new Weather(true);
  const screen = Object.fromEntries(['clear', 'film', 'card', 'prompt', 'goal', 'skippable', 'holding', 'black', 'hurt', 'mark', 'fight', 'sound', 'aside'].map((n) => [n, () => {}]));
  screen.line = (name, text) => { if (text) said.push(text); };
  const s = new Stage({ renderer, fx, player: new Player(renderer, fx), camera: new GameCamera(), weather, screen, getLevel: () => level, music() {}, store: { set: (_, id) => saved.push(id) }, loadMap: (id) => { level = new Level(renderer, findMap(id), fx, weather.wind); } });
  s.hero.p.onSlash = (at, yaw, move) => s.struck(at, yaw, move);
  await s.prepare(episode.people);
  const frame = (move = [0, 0], run = true) => { const dt = DT * (s.freeze > 0 ? 0.06 : s.pace); for (let i = 0; i < 2; i++) s.step(dt / 2, move, run); s.update(dt, DT); };
  return { s, said, saved, frame, get level() { return level; } };
}
const to = (a, x, z) => { const dx = x - a[0], dz = z - a[2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };

const WAY = [[-22.6, -4], [-16.4, -4], [-12, -5.2], [-8.0, -5.3], [-5.2, -5.3, 1], [2.0, -5.2], [4.8, -5.3, 1], [11.6, -4.6], [14, -0.6, 1], [18, -1.2], [22, -1.4], [23.4, -6.6], [24.6, -9.5], [28.3, -9.6], [29.4, -8, 1], [29.4, -5.9], [29.2, -3.2, 1], [29.2, -0.9], [29, 1.8, 1], [29, 4], [26, 7.2, 1]];
/** Plays like someone who knows what to do. */
function bot(s) {
  let i = 0;
  return () => {
    const p = s.hero.p, at = p.body.pos;
    if (s.spot) { if (s.near(s.spot.x, s.spot.z, s.spot.reach * 0.6)) s.pressed = true; return to(at, s.spot.x, s.spot.z); }
    if (i > 2 && i < 8 && at[1] < 1.2 && s.director.part.id !== 'graves') i = 8;       // came off the roofs early: go on along the street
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
test('skipping the start of the chase leaves her just ahead, not at the end of it', async () => {
  const { s, frame } = await theatre();
  s.director.start(episode, 'chase');
  frame(); s.director.skip(); frame(); frame();
  assert.ok(s.playing);
  assert.ok(Math.hypot(s.who('suzu').pos[0] - s.hero.pos[0], s.who('suzu').pos[2] - s.hero.pos[2]) < 8);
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
/** Things that spoil a picture, checked for every shot of the episode. */
test('every shot is clear: no lens in a wall, nothing solid in the way, no face filling the frame', async () => {
  const t = await theatre(), { s } = t, bad = [];
  let shots = 0;
  s.onShot = ({ part, eye, at, fov, time }) => {
    shots++;
    if (2 * Math.hypot(...at.map((v, i) => v - eye[i])) * Math.tan((fov * Math.PI) / 360) < WIDE - 0.01) bad.push(`${part}: a close-up`);
    const name = `${part} ${eye.map((v) => v.toFixed(1))} -> ${at.map((v) => v.toFixed(1))}`, ph = s.physics, d = at.map((v, i) => v - eye[i]), l = Math.hypot(...d), dir = d.map((v) => v / l);
    if (eye[1] < Math.max(ph.groundHeight(eye[0], eye[2]), ph.waterHeight(eye[0], eye[2])) + 0.2) bad.push(`${name}: under the ground`);
    for (let k = 0; k < l - 0.7; k += 0.1) {
      const [x, y, z] = eye.map((v, i) => v + dir[i] * k);
      const wall = [...ph.near(x, z, 0.1)].find((c) => c.tag && c.reach > 0.25 && c.y1 > y && c.y0 < y && Physics.footprint(c, x, z).d < 0.05);
      if (wall) { bad.push(`${name}: something ${wall.tag} is in the way ${k.toFixed(1)} m out`); break; }
    }
    // A blade of grass across a corner is fine; leaves over most of the subject are not.
    const lift = Math.max(0, ph.groundHeight(at[0], at[2]) + 0.7 - at[1]);        // aimed at somebody's feet: look at his knees
    const side = [dir[2], 0, -dir[0]], short = (l - 0.7) / l, looks = [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.3], [0, -0.3]].map(([x, y]) => plantsBetween(t.level.world.plants, eye, eye.map((v, i) => v + (d[i] + side[i] * x + (i === 1 ? y + lift : 0)) * short)));
    if (looks.filter((h) => h.length).length >= 3) bad.push(`${name}: hidden by ${[...new Set(looks.flat())]}`);
    for (const a of [s.hero, ...s.people.values()]) {
      if (!a.visible) continue;
      const tall = a.p.size * (1.55 + (a.p.shown?.hip[1] ?? 0)), h = [a.pos[0] - eye[0], a.pos[1] + tall - eye[1], a.pos[2] - eye[2]], away = Math.hypot(...h), cos = h.reduce((n, v, i) => n + v * dir[i], 0) / away;
      const seen = -h[0] * Math.sin(a.p.yaw) - h[2] * Math.cos(a.p.yaw) > 0;        // the face, not the back of his hat
      if (seen && cos > Math.cos((fov * Math.PI) / 360) && away * Math.tan((fov * Math.PI) / 360) < 0.62) bad.push(`${name}: ${a.id}'s head fills the picture from ${away.toFixed(1)} m`);
    }
  };
  // Whoever speaks in the picture must not be hidden behind someone else.
  const line = s.screen.line;
  s.screen.line = (name, text) => {
    line(name, text);
    const who = text && s.director.filming && s.take && s.voice(name);
    if (!who?.visible) return;
    const { eye, target } = s.current(), top = (a) => [a.pos[0], a.pos[1] + a.p.size * (1.5 + (a.p.shown?.hip[1] ?? 0)), a.pos[2]], h = top(who), d = h.map((v, i) => v - eye[i]), l = Math.hypot(...d), f = target.map((v, i) => v - eye[i]);
    if (d.reduce((n, v, i) => n + v * f[i], 0) / l / Math.hypot(...f) < Math.cos(0.38)) return;       // speaking from outside the picture
    for (const a of [s.hero, ...s.people.values()]) {
      if (!a.visible || a === who) continue;
      const u = ((a.pos[0] - eye[0]) * d[0] + (a.pos[2] - eye[2]) * d[2]) / (d[0] ** 2 + d[2] ** 2);
      if (u <= 0.05 || u >= 0.97 || eye[1] + d[1] * u > top(a)[1] + 0.3) continue;
      const miss = Math.hypot(eye[0] + d[0] * u - a.pos[0], eye[2] + d[2] * u - a.pos[2]);
      if (miss < 0.34) bad.push(`${s.director.part.id}: ${a.id} hides ${name} saying "${text}"`);
    }
  };
  playAll(t, { skip: false });
  assert.ok(shots > 50);
  assert.deepEqual(bad, []);
});
test('nobody walks through walls, things or each other, in scenes or in play', async () => {
  const { s, frame } = await theatre(), act = bot(s), hits = new Map();
  const note = (key, depth, a) => { const h = hits.get(key) ?? { frames: 0, depth: 0 }; h.frames++; if (depth > h.depth) Object.assign(h, { depth, at: a.pos.map((v) => +v.toFixed(2)) }); hits.set(key, h); };
  s.director.start(episode);
  for (let n = 0; n < 60 * 600 && s.active; n++) {
    if (s.director.filming) { s.pressed = n % 40 === 0; frame(); } else frame(act());
    const people = [...s.people.entries()].filter(([, a]) => a.visible), part = s.director.part?.id;
    for (const [id, a] of people) {
      const [x, y, z] = a.pos;
      // Untagged colliders are the edge of the map, where people wait to come on.
      if (!a.route?.leg && a.p.body.grounded) for (const w of a.world.near(x, z, 0.3)) if (w.tag && w.y1 > y + 0.36 && w.y0 < y + 1.7) {
        const depth = 0.3 - Physics.footprint(w, x, z).d;
        if (depth > 0.12) note(`${part}: ${id} in ${w.tag} at ${w.x.toFixed(1)}, ${w.z.toFixed(1)}`, depth, a);
      }
      for (const [o, b] of people) if (o > id && Math.abs(y - b.pos[1]) < 1.2) { const d = Math.hypot(x - b.pos[0], z - b.pos[2]); if (d < 0.34) note(`${part}: ${id} and ${o}`, 0.34 - d, a); }
    }
  }
  assert.deepEqual([...hits].filter(([, h]) => h.frames > 6), []);
});
test('captions: two short lines at most, long enough to read, and nothing lost', () => {
  const lines = readFileSync('src/game/story/episode1.js', 'utf8').match(/(?:say|bark)\('[^']+', '([^']+)'/g).map((m) => m.match(/, '([^']+)'$/)[1]);
  assert.ok(lines.length > 30);
  for (const text of lines) {
    const pieces = cut(text);
    assert.equal(pieces.join(' '), text);
    for (const p of pieces) { const l = wrap(p); assert.ok(l.length <= 2 && l.every((v) => v.length <= LINE), p); assert.ok(reading(p) >= p.length / 21, p); }
  }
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
test('the title screen looks at the grave field', async () => {
  const { s, frame } = await theatre();
  s.backdrop();
  for (let i = 0; i < 30; i++) frame();
  const { eye, target, fov } = s.current();
  assert.ok([...eye, ...target, fov].every(Number.isFinite), `${eye} -> ${target}`);
});
test('the story can start on its own map, when someone was already walking there', async () => {
  const { s, frame } = await theatre();
  s.loadMap('rivertown');
  s.backdrop();
  frame();
  assert.equal(s.level.def.id, 'rivertown');
});
