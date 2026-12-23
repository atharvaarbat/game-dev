import { MAT } from '../engine/materials.js';
import { MeshBuilder } from '../engine/mesh.js';
import { noise2, rng } from '../engine/math.js';
import { leafColor } from '../game/flora.js';
import { plotDistance, tangent } from './geometry.js';
import { plotOf } from './layout.js';
import { boulder, spray } from './parts.js';

/** What blooms in the grass, by look. Red spider lilies are the flowers of graveyards. */
const BLOOMS = {
  night: { patches: 5, colors: [[0.86, 0.88, 0.98], [0.62, 0.60, 0.92]] },
  day: { patches: 16, colors: [[0.98, 0.94, 0.84], [0.98, 0.78, 0.26], [0.92, 0.46, 0.58], [0.52, 0.50, 0.90]] },
  dusk: { patches: 13, colors: [[0.98, 0.92, 0.80], [0.96, 0.66, 0.24], [0.80, 0.42, 0.66]] },
  dawn: { patches: 13, colors: [[0.96, 0.90, 0.84], [0.90, 0.52, 0.60], [0.94, 0.72, 0.30]] },
  haunted: { patches: 12, colors: [[0.86, 0.12, 0.10]], lily: true },
  forest: { patches: 9, colors: [[0.98, 0.96, 0.82], [0.94, 0.84, 0.40]] },
};

/**
 * The small things nobody places by hand: fallen leaves, pebbles along paths and shores,
 * wildflowers, ferns and mushrooms. Only for looks, so nothing here has a collider.
 */
export function scatterLitter(def, terrain, objects) {
  const mb = new MeshBuilder(), rand = rng(def.seed * 71 + 5), { x0, x1, z0, z1 } = def.bounds, snow = def.look.snow > 0;
  const solid = objects.filter((o) => !['tree', 'bamboo', 'torii', 'lanternLine', 'crate', 'jar', 'chest', 'stone', 'bush', 'fern'].includes(o.type)).map((o) => plotOf(o));
  const free = (x, z, gap = 0) => !solid.some((p) => plotDistance(p, x, z) < gap);
  const area = ((x1 - x0) * (z1 - z0)) / 3000, v = (s) => (rand() * 2 - 1) * s;
  const shade = (c, low, span) => { const k = low + rand() * span; return c.map((x) => x * k); };
  const top = (x, z) => terrain.surface(x, z) + (terrain.pathGap(x, z) < 0 ? 0.05 : 0);

  const pebble = (x, z, r) => {
    mb.paint(MAT.STONE, shade([0.50, 0.49, 0.48], 0.7, 0.55));
    boulder(mb, rand, [x, top(x, z) + r * 0.15, z], r, r * 0.6, r * (0.7 + rand() * 0.3), 6);
  };
  for (const p of terrain.paths) for (let i = 1; i < p.line.length; i++) for (const s of [-1, 1]) {
    if (rand() < (p.style === 'stones' ? 0.75 : 0.35)) continue;
    const [tx, tz] = tangent(p.line, i), off = s * (p.width / 2 + v(0.28)), x = p.line[i][0] - tz * off, z = p.line[i][1] + tx * off;
    if (terrain.shore(x, z) > 0.3 && !terrain.onFloor(x, z) && free(x, z)) pebble(x, z, 0.05 + rand() ** 3 * 0.17);
  }
  if (def.ponds.length || def.rivers.length) for (let i = 0; i < 5200 * area; i++) {
    const x = x0 - 3 + rand() * (x1 - x0 + 6), z = z0 - 3 + rand() * (z1 - z0 + 6), s = terrain.shore(x, z);
    if (s > -0.45 && s < 0.35 && free(x, z)) pebble(x, z, 0.07 + rand() ** 2 * 0.26);
  }

  for (const o of objects) {
    if (o.type === 'tree') {
      const leaf = leafColor(o.kind ?? 'oak'), h = o.h ?? 6;
      if (leaf && !snow) for (let i = 0; i < 30 + h * 9; i++) {
        const a = rand() * 6.283, d = h * 0.46 * Math.sqrt(rand()) + 0.3, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d;
        if (terrain.shore(x, z) < 0.25 || !free(x, z, 0.05)) continue;
        // Tilted, never quite flat: flat ones would flicker where they overlap.
        const y = top(x, z) + 0.07, b = rand() * 6.283, s = 0.055 + rand() * 0.06, c = Math.cos(b) * s, e = Math.sin(b) * s, lift = 0.02 + rand() * 0.03;
        mb.paint(MAT.FOLIAGE, shade(leaf, 0.55, 0.6)).quad([x - c, y - lift, z - e], [x + e * 0.6, y, z - c * 0.6], [x + c, y + lift, z + e], [x - e * 0.6, y, z + c * 0.6]);
      }
      if (!snow && o.kind !== 'dead' && rand() < 0.22) for (let i = 0; i < 4; i++) {
        const a = rand() * 6.283, d = 0.5 + rand() * 0.5, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d, y = top(x, z), s = 0.6 + rand() * 0.7;
        mb.paint(MAT.CLOTH, [0.84, 0.80, 0.70]).beam([x, y - 0.03, z], [x, y + 0.13 * s, z], 0.026 * s, 0.02 * s, 5);
        mb.paint(MAT.CLOTH, shade([0.72, 0.34, 0.20], 0.8, 0.4)).blob([x, y + 0.14 * s, z], 0.085 * s, 0.045 * s, 0.085 * s, 0, 0, 6);
      }
    }
    if (snow || !['tree', 'rock', 'log'].includes(o.type) || o.kind === 'fir' || rand() > 0.5) continue;
    const a = rand() * 6.283, d = o.type === 'rock' ? (o.r ?? 0.8) + 0.12 : 0.75, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d;
    if (terrain.shore(x, z) < 0.3 || terrain.pathGap(x, z) < 0.3) continue;
    const green = def.look.base === 'haunted' ? [0.20, 0.36, 0.24] : [0.26, 0.42, 0.17], y = top(x, z) + 0.03;
    mb.paint(MAT.FOLIAGE, green, 0.05);
    spray(mb, rand, [x, y, z], 11, 0.55, green, { droop: 0.75, wide: 0.08, rise: 1.4 });
  }

  const bloom = BLOOMS[def.look.base];
  if (bloom && !snow) for (let i = 0; i < bloom.patches * area * Math.min(1.5, def.grass.short); i++) {
    const cx = x0 + rand() * (x1 - x0), cz = z0 + rand() * (z1 - z0), color = bloom.colors[Math.floor(rand() * bloom.colors.length)], n = 7 + Math.floor(rand() * 11);
    for (let j = 0; j < n; j++) {
      const a = rand() * 6.283, d = Math.sqrt(rand()) * 1.5, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (terrain.shore(x, z) < 0.5 || terrain.onFloor(x, z) || terrain.pathGap(x, z) < 0.25 || !free(x, z, 0.1)) continue;
      const y = terrain.height(x, z), h = bloom.lily ? 0.38 + rand() * 0.16 : 0.16 + rand() * 0.2, tip = [x + v(0.05), y + h, z + v(0.05)];
      mb.paint(MAT.FOLIAGE, [0.24, 0.38, 0.16], 0.03).beam([x, y - 0.02, z], tip, 0.013, 0.01, 3);
      mb.paint(MAT.CLOTH, shade(color, 0.8, 0.35), 0.03);
      if (bloom.lily) spray(mb, rand, tip, 9, 0.2, color, { droop: 1.1, wide: 0.022, rise: 2.0 });
      else mb.blob(tip, 0.062, 0.035, 0.062, 0.3, j, 5);
    }
  }
  return mb.build();
}

/** Bare, trodden ground: how much of it shows at a point, 0..1. */
export function wear(terrain, flats, x, z) {
  const ragged = (noise2(x * 0.8 + 31, z * 0.8 + 17) - 0.5) * 0.9;
  const near = (d, reach) => Math.max(0, Math.min(1, 1 - (d + ragged) / reach));
  const doors = flats.reduce((d, p) => (Math.abs(x - p.x) + Math.abs(z - p.z) > (p.hx + p.hz + 2) * 1.5 ? d : Math.min(d, plotDistance(p, x, z))), 9);
  return Math.max(0.75 * near(terrain.pathGap(x, z), 1.3), 0.7 * near(doors, 1.4));
}
