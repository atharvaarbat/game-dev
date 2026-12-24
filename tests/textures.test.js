import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { MAT } from '../src/engine/materials.js';
import { LEAFY, MeshBuilder, STRIDE, chunkMesh } from '../src/engine/mesh.js';
import { SURFACES } from '../src/engine/surfaces.js';
import { LEAF, PHOTOS, SKIES } from '../src/engine/textures.js';
import { LOOKS } from '../src/maps/format.js';

const at = (path) => new URL(`../textures/${path}`, import.meta.url);

test('every texture the game asks for is there, and credited', () => {
  const credits = readFileSync(at('CREDITS.md'), 'utf8');
  for (const file of [...PHOTOS.flatMap((n) => [`color/${n}`, `surface/${n}`]), ...Object.keys(SKIES).map((n) => `sky-${n}`), 'leaves'])
    assert.ok(statSync(at(`${file}.avif`)).size > 5000, file);
  for (const name of [...PHOTOS, ...Object.keys(SKIES).map((n) => `sky-${n}`)]) assert.match(credits, new RegExp(`\\| ${name} \\|`));
});
test('shaders only name photos that exist, and looks only skies that exist', () => {
  for (const [, name] of SURFACES.matchAll(/\bP_([A-Z]+)\b/g)) assert.ok(PHOTOS.includes(name.toLowerCase()), name);
  for (const look of Object.values(LOOKS)) assert.ok(!look.photo || SKIES[look.photo], look.photo);
});
test('timber grain follows the longest side, also when the object is turned', () => {
  const grain = (fn, m) => { const mb = new MeshBuilder().paint(MAT.WOOD, [1, 1, 1]); if (m) mb.m = m; fn(mb); return mb.build()[9]; };
  assert.equal(grain((mb) => mb.box(0, 0, 0, 0.2, 2, 0.2)), MAT.WOOD);
  assert.equal(grain((mb) => mb.box(0, 0, 0, 2, 0.2, 0.2)), MAT.WOOD + 32);
  assert.equal(grain((mb) => mb.box(0, 0, 0, 0.2, 0.2, 2)), MAT.WOOD + 32 * 5);
  assert.equal(grain((mb) => mb.box(0, 0, 0, 2, 0.2, 0.2), [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1]), MAT.WOOD + 32 * 5);
});
test('leaf cards are drawn apart from solid things', () => {
  const mb = new MeshBuilder().paint(MAT.WOOD, [1, 1, 1]).box(1, 1, 1, 1, 2, 1).paint(MAT.FOLIAGE, [0, 1, 0]);
  mb.card(LEAF.grass, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [0, 1, 0]).box(1, 1, 1, 1, 1, 1);
  const { chunks, data } = chunkMesh(mb.build()), leafy = chunks.filter((c) => c.kind === LEAFY);
  assert.equal(leafy.length, 1);
  assert.equal(leafy[0].count, 6);
  const corners = [...Array(6)].map((_, i) => data[(leafy[0].first + i) * STRIDE + 9]);
  for (const code of corners) { assert.equal(code & 31, MAT.FOLIAGE); assert.equal(((code >> 5) - 1) >> 2, LEAF.grass); }
  assert.equal(new Set(corners).size, 4);
});
