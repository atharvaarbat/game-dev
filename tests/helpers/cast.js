import test from 'node:test';
import assert from 'node:assert/strict';
import { person } from '../../src/game/cast/index.js';
import { Player } from '../../src/game/player.js';

const FLAT = { groundHeight: () => 0, supportHeight: () => 0, waterHeight: () => -9, moveCharacter() {} };
const FX = { cue() {}, dust() {}, spark() {}, sparks() {} };
const DT = 1 / 30;
const uploads = [];
const RENDERER = { mesh: (data) => { uploads.push(data); return {}; }, updateMesh(mesh, data) { mesh.data = data; } };
const finite = (list) => { for (let i = 0; i < list.length; i++) if (!Number.isFinite(list[i])) return false; return true; };


/** Build someone, then let them stand, walk, fight and do everything that is theirs alone. */
export const checkEach = (ids) => {
  for (const id of ids) test(`${id}: builds, stands, moves and fights without breaking`, async () => {
    const figure = await person(id);
    assert.equal(figure.id, id);
    assert.ok(figure.name && figure.role && figure.about);
    uploads.length = 0;
    const p = new Player(RENDERER, FX, figure);
    assert.ok(uploads.every(finite), 'geometry has no broken numbers');
    p.enter(FLAT, 0, 0, 0);
    const watch = (seconds, label, move = [0, 0], fast = false) => {
      for (let i = 0; i < seconds / DT; i++) {
        p.step(DT, move, fast);
        for (const { model, mesh } of p.pose(DT, 1, i * DT, () => [0.3, 0])) assert.ok((!model || model.every(Number.isFinite)) && (!mesh.data || finite(mesh.data)), `${label} at ${p.action?.t}`);
      }
    };
    watch(0.3, 'standing'); watch(0.5, 'walking', [0, 1]); watch(0.5, 'running', [0, 1], true);
    const own = Object.keys(figure.moves ?? {}).filter((name) => figure.moves[name]);
    for (const name of new Set([...own, 'cut1', 'heavy', 'guard', 'hurt', 'fall', 'sit', 'bow'])) {
      p.enter(FLAT, 0, 0, 0);
      const move = p.known(name);
      p.drawn = move.sword === 'out' && !!figure.weapon;
      p.play(name);
      if (move.sword === 'out' && !figure.weapon) { assert.equal(p.doing, null); continue; }
      watch(Math.min(move.time, 2.4) + 0.1, name);
    }
    for (const name of Object.values(figure.signature ?? {})) assert.ok(p.known(name), `${name} exists`);
  });
};
