import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, READY, dodge, sample } from '../src/game/moves.js';
import { Player } from '../src/game/player.js';

const FLAT = { groundHeight: () => 0, supportHeight: () => 0, waterHeight: () => -9, moveCharacter(b, dt) { b.pos = b.pos.map((v, i) => (i === 1 ? 0 : v + b.vel[i] * dt)); } };
const cues = [];
const FX = { cue: (n) => cues.push(n), dust() {}, spark() {}, sparks() {} };
const make = () => { const p = new Player({ mesh: () => ({}), updateMesh() {} }, FX); p.enter(FLAT, 0, 0, 0); return p; };
const DT = 1 / 60;
/** Let time pass; `each` sees the items drawn in every frame. */
const run = (p, seconds, { move = [0, 0], fast = false, each = () => {} } = {}) => {
  for (let i = 0; i < seconds / DT; i++) { p.step(DT, move, fast); each(p.pose(DT, 1, i * DT, () => [0, 0]), p); }
};
const p = make();          // building the figure is slow, so the tests share one
const fresh = () => { p.drawn = false; p.enter(FLAT, 0, 0, 0); cues.length = 0; return p; };

test('every move keeps its numbers finite and its hands within reach', () => {
  for (const name of Object.keys(MOVES)) {
    fresh();
    p.drawn = MOVES[name].sword === 'out' || name === 'fall';
    p.play(name);
    run(p, Math.min(MOVES[name].time, 3) + 0.3, {
      each: (items) => {
        for (const { model } of items) assert.ok(!model || model.every(Number.isFinite), `${name} at ${p.action?.t}`);
        const { R, L, two } = p.shown;
        assert.ok(Math.hypot(R[0] + 0.215, R[1] - 1.37, R[2]) < 0.62, `${name}: right hand ${R}`);
        if (two[0] < 0.5) assert.ok(Math.hypot(L[0] - 0.215, L[1] - 1.37, L[2]) < 0.62, `${name}: left hand ${L}`);
      },
    });
  }
});
test('keys are in order and events fall inside the move', () => {
  for (const [name, m] of [...Object.entries(MOVES), ['dodge', dodge(1, 0)]]) {
    m.keys.forEach(([t], i) => assert.ok(!i || t > m.keys[i - 1][0], `${name} key ${i}`));
    for (const t of [...(m.hit ?? []), ...(m.trail ?? []), ...(m.on ?? []).map(([at]) => at)]) assert.ok(t > 0 && t <= m.time, `${name} at ${t}`);
    assert.ok(m.loop || m.keys.at(-1)[0] === m.time, `${name} ends on its last key`);
  }
});
test('poses move smoothly: no jumps between frames', () => {
  const base = { ...READY, edge: [0, -1, 0], head: [0, 0, 0], level: [0.7], turn: [0], hat: [0], saya: [0], bare: [1], L: [0.27, 1.1, 0.07], palmL: [-1, 0, 0], palmR: [1, 0, 0], fingers: [0] };
  for (const [name, m] of Object.entries(MOVES)) {
    let last = null;
    for (let t = 0; t <= m.time; t += 1 / 240) {
      const { R, hip } = sample(m, t, base);
      if (last) assert.ok(Math.hypot(...R.map((v, i) => v - last.R[i])) < 0.055 && Math.abs(hip[1] - last.hip[1]) < 0.03, `${name} jumps at ${t}`);
      last = { R, hip };
    }
  }
});
test('the first attack draws the sword, then cuts chain in order', () => {
  fresh();
  p.startSlash(0);
  assert.equal(p.doing, 'draw');
  run(p, 0.9);
  assert.ok(p.drawn);
  const seen = [];
  for (let i = 0; i < 3; i++) { p.startSlash(); seen.push(p.doing); run(p, 0.3); p.startSlash(); run(p, 0.2); }
  assert.equal(seen[0], 'cut1');
  fresh(); p.drawn = true;
  p.startSlash(); run(p, 0.2); p.startSlash();             // pressed early: remembered
  assert.equal(p.doing, 'cut1');
  run(p, 0.12);
  assert.equal(p.doing, 'cut2');
});
test('each cut lands once, the heavy one twice', () => {
  for (const [name, times] of [['cut1', 1], ['cut3', 1], ['thrust', 1], ['heavy', 2], ['kick', 1]]) {
    fresh(); p.drawn = true;
    let hits = 0;
    p.onSlash = () => hits++;
    p.play(name);
    run(p, 1.6);
    assert.equal(hits, times, name);
    p.onSlash = () => {};
  }
});
test('a heavy cut waits for the button', () => {
  fresh(); p.drawn = true;
  p.heavy(true); run(p, 1.5);
  assert.ok(p.action.t <= MOVES.heavy.hold + 1e-9);
  p.heavy(false); run(p, 0.5);
  assert.ok(p.action.t > MOVES.heavy.hold);
});
test('guarding: early it parries, later it blocks, without it hurts, and a dodge avoids', () => {
  fresh(); p.drawn = true;
  p.guard(true); run(p, 0.05);
  assert.equal(p.hit(), 'parried');
  run(p, 1.2);
  assert.equal(p.doing, 'guard');
  assert.equal(p.hit(), 'blocked');
  p.guard(false); run(p, 1);
  assert.equal(p.hit(), 'hurt');
  run(p, 1);
  p.dodge([1, 0]); run(p, 0.1);
  assert.equal(p.hit(), 'dodged');
});
test('everyday actions put the sword away first, and walking ends them', () => {
  fresh(); p.drawn = true;
  p.act('sit');
  assert.equal(p.doing, 'sheathe');
  run(p, 3);
  assert.equal(p.doing, 'sit');
  assert.equal(p.drawn, false);
  run(p, 0.2, { move: [0, 1] });
  assert.equal(p.doing, null);
  const z = p.body.pos[2];
  run(p, 1.5, { move: [0, 1] });
  assert.ok(p.body.pos[2] > z + 1);
});
test('knocked down he stays down until told to get up', () => {
  fresh();
  p.hit({ hard: true }); run(p, 3, { move: [0, 1] });
  assert.equal(p.doing, 'fall');
  p.startSlash(); run(p, 0.2);
  assert.equal(p.doing, 'fall');
  p.getUp(); run(p, 1.5);
  assert.equal(p.doing, null);
});
test('planted feet do not slide while walking or running', () => {
  for (const fast of [false, true]) {
    fresh();
    run(p, 1.5, { move: [0, 1], fast });
    let last = null, slip = 0, frames = 0;
    run(p, 1.5, {
      move: [0, 1], fast,
      each: () => {
        const { fL } = p.shown, planted = fL[2] === 0 && Math.abs(fL[3]) < 0.02, z = p.pos[2] + fL[1];
        if (planted && last !== null) { slip = Math.max(slip, Math.abs(z - last)); frames++; }
        last = planted ? z : null;
      },
    });
    assert.ok(frames > 5 && slip < 0.012, `slip ${slip} over ${frames}`);
  }
});
