import test from 'node:test';
import assert from 'node:assert/strict';
import { MAT, MATERIALS } from '../../src/engine/materials.js';
import { STRIDE } from '../../src/engine/mesh.js';
import { Physics } from '../../src/engine/physics.js';
import { buildMap } from '../../src/maps/build.js';
import { CATALOG } from '../../src/maps/catalog.js';
import { Effects } from '../../src/game/effects.js';
import { Player } from '../../src/game/player.js';
import { renderer } from './renderer.js';

const SOFT = new Set([MAT.FOLIAGE, MAT.GRASS, MAT.WATER, MAT.FIRE, MAT.RAIN, MAT.DIRT]);     // he may wade through these
const CELL = 0.1, HASH = 0.2, CORE = 0.2, RADIUS = 0.3, HEIGHT = 1.75, STEP = 0.36, JUMP = 1.22, HEAD = 1.88, TOP = 5;

const BODY = new Player(renderer, new Effects(renderer)).body;

/**
 * Sends a walker everywhere he can get to by walking and jumping round one object, and lists what he can see
 * himself stuck in: solid-looking parts inside his body, or feet sunk into something.
 */
export function leaks(object) {
  const bare = { id: 't', seed: 1, ground: { hills: 0 }, grass: { short: 0, reeds: 0 }, weather: { kind: 'none' } };
  const from = buildMap(bare).mesh.length, { mesh, physics } = buildMap({ ...bare, objects: [{ x: 0, z: 0, ...object }] });
  const cloud = new Map(), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], key = (i, j) => i * 1000 + j;
  for (let i = from; i < mesh.length; i += STRIDE * 3) {
    const mat = mesh[i + 9] & 31, v = [0, 1, 2].map((k) => mesh.subarray(i + k * STRIDE, i + k * STRIDE + 3));
    if (SOFT.has(mat) || (mat === MAT.CLOTH && mesh[i + 10] > 0) || Math.min(v[0][1], v[1][1], v[2][1]) > TOP || Math.max(v[0][1], v[1][1], v[2][1]) < 0.1) continue;
    const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), n = Math.max(1, Math.ceil(Math.max(side(v[0], v[1]), side(v[1], v[2]), side(v[0], v[2])) / 0.07));
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) {
      const p = [0, 1, 2].map((k) => v[0][k] + ((v[1][k] - v[0][k]) * a + (v[2][k] - v[0][k]) * b) / n);
      if (p[1] < 0.05 || p[1] > TOP) continue;
      [p[0], p[2]].forEach((c, k) => { lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); });
      const at = key(Math.floor(p[0] / HASH), Math.floor(p[2] / HASH));
      if (!cloud.has(at)) cloud.set(at, []);
      cloud.get(at).push([...p, mat]);
    }
  }
  if (!cloud.size) return [];
  physics.bodies = [];
  const nx = Math.ceil((hi[0] - lo[0] + 2) / CELL), nz = Math.ceil((hi[1] - lo[1] + 2) / CELL), at = (i, j) => [lo[0] - 1 + i * CELL, lo[1] - 1 + j * CELL];
  const blocked = (x, z, y) => [...physics.near(x, z, RADIUS)].some((s) => s.y1 > y + STEP && s.y0 < y + HEIGHT && Physics.footprint(s, x, z).d < RADIUS - 0.02);
  const seen = new Set(), todo = [], found = new Map();
  const visit = (i, j, y) => { const k = `${i},${j},${Math.round(y * 10)}`; if (!seen.has(k)) { seen.add(k); todo.push([i, j, y]); } };
  visit(0, 0, physics.groundHeight(...at(0, 0)));
  while (todo.length) {
    const [i, j, y] = todo.pop(), [x, z] = at(i, j), inside = new Set();
    for (let a = Math.floor((x - CORE) / HASH); a <= Math.floor((x + CORE) / HASH); a++) for (let b = Math.floor((z - CORE) / HASH); b <= Math.floor((z + CORE) / HASH); b++)
      for (const p of cloud.get(key(a, b)) ?? []) {
        const d = Math.hypot(p[0] - x, p[2] - z), up = p[1] - y;
        // Straw gives way underfoot.
        if ((d < CORE && up > 0.38 && up < 1.68) || (d < 0.08 && up > 0.1 && up < 0.4 && p[3] !== MAT.THATCH)) inside.add(MATERIALS[p[3]].name);
      }
    // Straight up as far as he can jump: neither crown nor hat may go into a roof or beam. Reed ends and boughs give way.
    const rise = jump(physics, x, y, z);
    if (rise > 0.05) for (let a = Math.floor((x - CORE) / HASH); a <= Math.floor((x + CORE) / HASH); a++) for (let b = Math.floor((z - CORE) / HASH); b <= Math.floor((z + CORE) / HASH); b++)
      for (const p of cloud.get(key(a, b)) ?? []) if (Math.hypot(p[0] - x, p[2] - z) < CORE && p[3] !== MAT.BARK && p[1] - y > HEAD + 0.03 && p[1] - y < rise + HEAD - (p[3] === MAT.THATCH ? 0.28 : 0.04)) inside.add(`${MATERIALS[p[3]].name} overhead`);
    for (const name of inside) { const h = found.get(name) ?? { name, spots: 0, at: [x, y, z].map((v) => +v.toFixed(2)) }; h.spots++; found.set(name, h); }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a > nx || b > nz) continue;
      const [u, v] = at(a, b);
      for (const lift of [0, JUMP]) {
        const top = y + lift;
        if ((lift && (physics.ceiling(x, y + HEIGHT, z, RADIUS) < top + HEIGHT || blocked(x, z, top))) || blocked(u, v, top)) continue;
        const land = physics.supportHeight(u, top, v, RADIUS);
        if (!blocked(u, v, land)) visit(a, b, land);
      }
    }
  }
  return [...found.values()].filter((h) => h.spots > 5);      // a few centimetres of a crooked root do not matter
}

/** How high a jump from here lifts his feet. */
function jump(physics, x, y, z) {
  const ch = { ...BODY, pos: [x, y, z], vel: [0, 7.4, 0], grounded: false };
  let top = y;
  for (let i = 0; i < 60 && ch.vel[1] > 0; i++) { physics.moveCharacter(ch, 1 / 120); top = Math.max(top, ch.pos[1]); }
  return top - y;
}

const VARIANTS = {
  house: [{ roof: 'thatch' }, { roof: 'tile', w: 7 }, { roof: 'tile' }], torii: [{}, { curtain: true, lantern: true }], fence: [{ lamps: 2 }, { style: 'plain' }],
  tree: ['oak', 'maple', 'sakura', 'pine', 'dead', 'willow', 'fir'].map((kind) => ({ kind })), rock: [{ r: 0.5 }, { r: 1 }], hall: [{ w: 15 }],
};
/** One test per kind of object: what looks solid is solid. Where one fails, the object needs k.block, k.post or k.rail. */
export function solid(which) {
  for (const type of Object.keys(CATALOG).filter(which)) test(`nobody can walk into a ${type}`, () => {
    // Details are drawn by lot, and the lot depends on the place, so each is tried in a few places.
    const places = ['hall', 'pagoda', 'paperRoom', 'hut', 'tower', 'bridge'].includes(type) ? [0] : ['house', 'grave', 'stall', 'garden'].includes(type) ? [0, 1, 2] : [0, 1];
    (VARIANTS[type] ?? [{}]).forEach((o, i, all) => { for (const x of all.length > 1 ? places.slice(i % 2, i % 2 + 2) : places) assert.deepEqual(leaks({ type, x, ...o }), [], JSON.stringify({ x, ...o })); });
  });
}
