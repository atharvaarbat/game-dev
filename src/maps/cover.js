import { MAT } from '../engine/materials.js';
import { MeshBuilder } from '../engine/mesh.js';
import { noise2, rng } from '../engine/math.js';
import { plotDistance } from './geometry.js';
import { plotOf } from './layout.js';
import { boulder } from './parts.js';

// Small things that lie about in hundreds. Each is modelled a few times over and drawn as instances, every copy with its
// own turn, size and brightness. Plants have a file of their own, vegetation.js.

const model = (fn) => { const mb = new MeshBuilder(); fn(mb); return mb.build(); };
/** Collects places for one kind of copy: 8 floats each, as Renderer.scatter wants them. */
const list = () => { const out = []; return { out, add(x, y, z, size, turn, shade = 1, tall = 1) { out.push(x, y, z, size, Math.cos(turn), Math.sin(turn), shade, tall); } }; };
const batches = (models, lists, more) => models.map((lods, i) => ({ lods, places: new Float32Array(lists[i].out), ...more })).filter((b) => b.places.length);

/** What lies between the grass: stones, sticks and fallen leaves. */
export function groundCover(def, terrain, objects) {
  const { look, bounds: { x0, x1, z0, z1 } } = def, rand = rng(def.seed * 131 + 7), thick = Math.min(1.2, def.grass.short);
  if (thick <= 0) return [];
  const snow = look.snow > 0, dry = [0.34, 0.24, 0.13];
  const stone = (k) => model((mb) => boulder(mb.paint(MAT.STONE, [0.40 * k, 0.39 * k, 0.37 * k]), rand, [0, 0.12, 0], 1, 0.62, 0.8, 7));
  const stick = model((mb) => mb.paint(MAT.BARK, [0.30, 0.23, 0.17]).sweep([[-0.5, 0.02, 0], [-0.1, 0.05, 0.06], [0.25, 0.03, -0.02], [0.55, 0.07, 0.05]], [0.022, 0.02, 0.014, 0.006], 5).sweep([[0.05, 0.04, 0.03], [0.22, 0.08, 0.16], [0.34, 0.07, 0.26]], [0.012, 0.008, 0.004], 4));
  const fallen = model((mb) => { for (let i = 0; i < 5; i++) { const x = (rand() - 0.5) * 0.9, z = (rand() - 0.5) * 0.9, a = rand() * 6.283, s = 0.028 + rand() * 0.026, c = Math.cos(a) * s, d = Math.sin(a) * s; mb.paint(MAT.FOLIAGE, dry.map((v) => v * (0.6 + rand() * 0.7))).quad([x - c, 0.03, z - d], [x + d * 0.6, 0.05, z - c * 0.6], [x + c, 0.035, z + d], [x - d * 0.6, 0.055, z + c * 0.6]); } });
  const kinds = [
    { model: stone(1), size: [0.03, 0.14], many: 1.0, bare: 1 }, { model: stone(0.8), size: [0.02, 0.09], many: 1.4, bare: 1 }, { model: stick, size: [0.5, 1.1], many: 0.5, bare: 0.5 }, { model: fallen, size: [0.8, 1.3], many: snow ? 0 : 1.1, bare: 0.6 },
  ];
  const plots = objects.filter((o) => !['tree', 'bamboo', 'torii', 'lanternLine', 'crate', 'jar', 'chest', 'stone'].includes(o.type)).map((o) => plotOf(o));
  const lists = kinds.map(list), area = (x1 - x0 + 10) * (z1 - z0 + 10);
  kinds.forEach((k, i) => {
    for (let n = 0; n < area * 0.55 * k.many * thick; n++) {
      const x = x0 - 5 + rand() * (x1 - x0 + 10), z = z0 - 5 + rand() * (z1 - z0 + 10), pick = rand(), size = k.size[0] + rand() ** 2 * (k.size[1] - k.size[0]), turn = rand() * 6.283, shade = 0.75 + rand() * 0.5;
      const patch = noise2(x * 0.24 + i * 17, z * 0.24 + 40), gap = terrain.pathGap(x, z);
      if (pick > patch * 1.5 - 0.25 || terrain.shore(x, z) < 0.25 || terrain.onFloor(x, z)) continue;
      // Feet keep paths clear of all but small stones.
      if (gap < 0.25 && (k.bare < 1 || size > 0.05 || rand() < 0.6)) continue;
      if (plots.some((p) => plotDistance(p, x, z) < 0.05)) continue;
      lists[i].add(x, terrain.height(x, z) + (gap < 0 ? 0.05 : 0), z, size, turn, shade, 0.8 + rand() * 0.4);
    }
  });
  return batches(kinds.map((k) => [k.model]), lists, { reach: 32, cell: 15, noShadow: true });
}
