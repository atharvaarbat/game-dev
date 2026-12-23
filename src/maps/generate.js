import { rng } from '../engine/math.js';
import { smoothLine, tangent } from './geometry.js';
import { Site, canWalk, exitObjects, plotsBlock, resolveObjects, round } from './layout.js';
import { normalizeMap } from './format.js';

/**
 * Recipes for random maps. `lots` line the road, `landmark` ends a side path,
 * `roadside` repeats along the road, `loose` are props dropped near buildings. `extras` are scattered
 * last, so changing them never moves anything else in a map people already know.
 */
export const THEMES = {
  village: {
    names: [['Amber', 'Willow', 'Quiet', 'Harvest', 'Reed'], ['Village', 'Hamlet', 'Crossing', 'Market']],
    looks: ['day', 'dusk', 'night', 'dawn'], weather: ['rain', 'none'], river: 0.6, pond: 0.5, hills: [0.5, 1], landmark: ['shrine', 'tower', 'pagoda'],
    lots: [['house', 6], ['stall', 3], ['well', 1], ['bale', 1]], roadside: ['lantern', 'banner'], loose: ['crate', 'jar', 'jar', 'chest'],
    trees: ['oak', 'maple', 'sakura'], treeCount: 9, bamboo: 30, rocks: 10,
    extras: [{ type: 'garden', count: 3, gap: 0.6 }, { type: 'cart', count: 2 }, { type: 'laundry', count: 2 }, { type: 'barrel', count: 5, gap: 0.4 }, { type: 'signpost', count: 1 },
      { type: 'bush', count: 16, r: [0.4, 0.8], flower: ['none', 'none', 'pink', 'white', 'gold'] }, { type: 'stump', count: 3 }, { type: 'log', count: 2 }],
  },
  shrine: {
    names: [['Hidden', 'Thousand-Gate', 'Fox', 'Rain', 'Silent'], ['Shrine', 'Sanctuary', 'Garden']],
    looks: ['night', 'day', 'dawn'], weather: ['rain', 'none'], river: 0.3, pond: 1, hills: [0.6, 1.3], landmark: ['pagoda', 'shrine'],
    lots: [['jizo', 3], ['lantern', 3], ['house', 1]], roadside: ['torii'], loose: ['jar', 'stone'],
    trees: ['sakura', 'maple', 'willow'], treeCount: 14, bamboo: 90, rocks: 16,
    extras: [{ type: 'incense', count: 1 }, { type: 'bush', count: 18, r: [0.4, 0.8], flower: ['none', 'pink', 'white', 'red'] }, { type: 'fern', count: 30, gap: 0.2, r: [0.5, 0.9] }, { type: 'log', count: 2 }],
  },
  haunted: {
    names: [['Hollow', 'Crow', 'Ashen', 'Weeping', 'Nameless'], ['Graves', 'Wood', 'Mounds']],
    looks: ['haunted'], weather: ['none', 'rain'], river: 0.2, pond: 0.6, hills: [1, 1.8], landmark: ['shrine', 'pagoda'],
    lots: [['graveyard', 6], ['jizo', 2], ['well', 1], ['ruin', 2]], roadside: ['lantern', 'torii'], loose: ['stone', 'jar'],
    trees: ['dead', 'dead', 'willow'], treeCount: 15, bamboo: 110, rocks: 16,
    extras: [{ type: 'fern', count: 32, gap: 0.2, r: [0.5, 0.9] }, { type: 'stump', count: 5 }, { type: 'log', count: 4 }, { type: 'bush', count: 8, r: [0.4, 0.7] }],
  },
  winter: {
    names: [['White', 'Iron', 'Wolf', 'Frozen', 'High'], ['Pass', 'Outpost', 'Ridge']],
    looks: ['winter'], weather: ['snow'], river: 0.25, pond: 0.4, hills: [1, 1.8], rim: 7, landmark: ['tower', 'shrine'],
    lots: [['house', 4], ['campfire', 2], ['woodpile', 2], ['tower', 1]], roadside: ['lantern', 'banner'], loose: ['crate', 'chest', 'stone'],
    trees: ['pine', 'pine', 'dead'], treeCount: 18, bamboo: 0, rocks: 22,
    extras: [{ type: 'log', count: 4 }, { type: 'stump', count: 5 }, { type: 'barrel', count: 3 }, { type: 'cart', count: 1 }, { type: 'bush', count: 8, r: [0.4, 0.7] }],
  },
};

export const randomId = (theme, seed) => `random-${theme}-${seed}`;
export function parseRandomId(id) {
  const [, theme, seed] = /^random-(\w+)-(\d+)$/.exec(id) ?? [];
  return Object.hasOwn(THEMES, theme ?? '') ? { theme, seed: Number(seed) } : null;
}

/** Same theme and seed always give the same map. Layouts that block the road are rerolled. */
export function generateMap(theme, seed) {
  for (let attempt = 0; ; attempt++) {
    const map = draft(theme, seed, attempt), def = normalizeMap(map);
    const blocked = plotsBlock([...resolveObjects(def), ...exitObjects(def)]);
    if (def.exits.every((e) => canWalk(def, blocked, def.start, e))) return map;
    if (attempt > 30) throw new Error(`Could not lay out ${theme} ${seed}`);
  }
}

function draft(theme, seed, attempt) {
  const T = THEMES[theme], rand = rng(seed * 7919 + attempt * 104729 + theme.length);
  const pick = (list) => list[Math.floor(rand() * list.length)], between = (a, b) => a + rand() * (b - a);
  const weighted = (list) => { let t = rand() * list.reduce((n, [, w]) => n + w, 0); return list.find(([, w]) => (t -= w) < 0)[0]; };
  const hx = Math.round(between(25, 32)), hz = Math.round(between(21, 27)), bounds = { x0: -hx, x1: hx, z0: -hz, z1: hz };

  // A road from the left edge to the right one, straight where it crosses a river.
  const river = rand() < T.river, rx = between(-7, 7), rz = between(-5, 5), width = between(4, 5.5), span = Math.round(width + 6);
  const zA = between(-hz * 0.5, hz * 0.5), zB = between(-hz * 0.5, hz * 0.5);
  const middle = river ? [[rx - span / 2 - 1.5, rz], [rx, rz], [rx + span / 2 + 1.5, rz]] : [[between(-12, -5), between(-8, 8)], [between(5, 12), between(-8, 8)]];
  const road = { points: [[-hx, zA], [-hx + 7, zA], ...middle, [hx - 7, zB], [hx, zB]], width: theme === 'shrine' ? 2 : between(2.4, 3.4), style: 'dirt' };
  const map = {
    id: randomId(theme, seed), name: T.names.map(pick).join(' '), blurb: `Generated ${theme} map #${seed}.`, seed: seed + attempt * 1000,
    bounds, look: pick(T.looks), ground: { hills: round(between(...T.hills)), rim: T.rim ?? 0 },
    start: { x: -hx + 5, z: zA }, ponds: [], rivers: [], floors: [], paths: [road], objects: [], scatter: [],
    exits: [{ x: -hx + 2.4, z: zA, turn: 90, to: randomId(theme, Math.max(1, seed - 1)) }, { x: hx - 2.4, z: zB, turn: 90, to: randomId(theme, seed + 1) }],
  };
  const kind = pick(T.weather);
  map.weather = { kind, start: kind === 'snow' || (kind === 'rain' && rand() < 0.5) };
  if (river) {
    map.rivers.push({ width, points: [[rx + between(-6, 6), -hz - 16], [rx + between(-3, 3), -hz * 0.55], [rx, rz - 4], [rx, rz + 4], [rx + between(-3, 3), hz * 0.55], [rx + between(-6, 6), hz + 16]] });
    map.objects.push({ type: 'bridge', x: round(rx), z: round(rz), length: span, rise: 0.8 });
  }

  // A side path to a landmark, in the half of the map with more room.
  const line = smoothLine(road.points), at = Math.floor(line.length * (rand() < 0.5 ? between(0.18, 0.32) : between(0.68, 0.82))), from = line[at];
  const side = from[1] > 0 ? -1 : 1, spot = [round(from[0] + between(-4, 4)), round(side * (hz - 7.5))];
  map.paths.push({ points: [from, [from[0] + between(-2, 2), (from[1] + spot[1]) / 2], [spot[0], spot[1] + 5.2]].map((p) => p.map(round)), width: 1.7, style: theme === 'shrine' ? 'stones' : 'dirt' });
  if (side > 0) map.paths[1].points = [from, [from[0] + 6, (from[1] + spot[1]) / 2], [spot[0] + 5.6, spot[1]]].map((p) => p.map(round));
  map.objects.push({ type: pick(T.landmark), x: spot[0], z: spot[1], turn: side > 0 ? 90 : 0 });

  const site = new Site(normalizeMap(map));
  const place = (o, gap) => {
    o.x = round(o.x); o.z = round(o.z);
    if (!site.fits(o, gap)) return false;
    site.claim(o);
    map.objects.push(o);
    return true;
  };
  if (rand() < T.pond) for (let i = 0; i < 40; i++) {
    const r = round(between(3, 5)), p = { x: round(between(-hx + 8, hx - 8)), z: round(between(-hz + 8, hz - 8)), r, koi: theme !== 'winter' };
    if (!site.fits({ type: 'rock', x: p.x, z: p.z, r: (r + 1.4) / 0.9 }, 0.5)) continue;
    map.ponds.push(p);
    break;
  }
  if (map.ponds.length) { const p = map.ponds[0]; site.plots.push({ box: true, x: p.x, z: p.z, hx: p.r + 1, hz: p.r + 1, c: 1, s: 0 }); }

  // Lots along both sides of the road. Fronts must face the camera, so they turn 0 or 90.
  const build = (type, x, z, turn) => {
    if (type === 'graveyard') {
      let n = 0;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) if (rand() < 0.85) n += place({ type: 'grave', x: x + (j - 1.5) * 1.7, z: z + (i - 1) * 2.1, turn: Math.round(between(-9, 9)) }, 0.2);
      return n > 0;
    }
    if (type === 'ruin') return place({ type: 'wall', x, z, length: 6, turn: pick([0, 90, 20]) }, 0.4);
    const o = { type, x, z, turn };
    if (type === 'house') Object.assign(o, { w: round(between(5.5, 8)), d: round(between(4.6, 5.6)), roof: pick(['thatch', 'thatch', 'tile']), lit: rand() < 0.8 });
    return place(o, 0.6);
  };
  for (let i = 5, s = 1; i < line.length - 5; i += 3 + Math.floor(rand() * 3), s = -s) {
    const type = weighted(T.lots), [tx, tz] = tangent(line, i), big = type === 'house' || type === 'graveyard';
    for (const reach of big ? [6, 7, 8, 9.5] : [2.6, 3.2, 4]) {
      const off = (road.width / 2 + reach) * s, x = line[i][0] - tz * off, z = line[i][1] + tx * off;
      if (!build(type, x, z, z > line[i][1] ? 90 : 0)) continue;
      if (big && type === 'house') for (let n = 0; n < 3; n++) {
        const loose = pick(T.loose);
        place({ type: loose, x: x + between(-5, 5), z: z + between(2.5, 5), size: round(loose === 'jar' ? between(0.5, 0.75) : between(0.6, 0.9)) }, 0.1);
      }
      break;
    }
  }
  for (let i = 9; i < line.length - 8; i += theme === 'shrine' ? 6 : 11) {
    const type = pick(T.roadside), [tx, tz] = tangent(line, i), [x, z] = line[i];
    if (type === 'torii') {
      const wet = river && Math.abs(x - rx) < span / 2 + 1.5;
      if (!wet) map.objects.push({ type, x: round(x), z: round(z), turn: Math.round((Math.atan2(tx, tz) * 180) / Math.PI), lantern: rand() < 0.5, curtain: rand() < 0.15 });
    } else for (const s of [-1, 1]) {
      const off = (road.width / 2 + 1.1) * s;
      place({ type, x: x - tz * off, z: z + tx * off, ...(type === 'banner' ? { color: pick(['red', 'blue']) } : {}) }, 0.2);
    }
  }
  map.scatter.push(
    { type: 'tree', count: Math.round(T.treeCount * 0.6), area: 'edge', gap: 1.1, kind: T.trees, h: [5.5, 7.5] },
    { type: 'tree', count: Math.round(T.treeCount * 0.5), gap: 1.5, kind: T.trees, h: [4.5, 6.5] },
    { type: 'rock', count: T.rocks, gap: 0.6, r: [0.4, 1.2] },
  );
  if (T.bamboo) map.scatter.push({ type: 'bamboo', count: T.bamboo, area: 'edge', gap: 0.1, h: [5, 8] });
  for (const type of T.loose) map.scatter.push({ type, count: 2, gap: 0.5, size: type === 'jar' ? 0.65 : 0.75 });
  for (const rule of T.extras) map.scatter.push({ gap: 0.5, ...rule });
  return map;
}
