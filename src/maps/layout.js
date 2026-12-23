import { rng } from '../engine/math.js';
import { CATALOG } from './catalog.js';
import { plot, plotDistance, plotSamples, plotsTouch } from './geometry.js';
import { makeTerrain } from './terrain.js';

export const plotOf = (o, gap = 0) => {
  const [w, d] = CATALOG[o.type].size(o);
  return plot(o.x, o.z, w + gap * 2, d + gap * 2, o.turn);
};
/** Gates between maps are ordinary objects, built from the exits list. */
export const exitObjects = (def) => def.exits.map((e) => ({ type: 'gate', x: e.x, z: e.z, turn: e.turn ?? 0 }));

/** Keeps track of what is where, so new things can be placed without overlapping. */
export class Site {
  constructor(def) {
    this.def = def;
    this.plots = [];
    this.terrain = makeTerrain({ ...def, ground: { ...def.ground, hills: 0, rim: 0 } });
    for (const o of [...def.objects, ...exitObjects(def)]) this.claim(o);
    for (const p of def.clear) this.plots.push(p);
    for (const p of [def.start, ...def.exits]) this.plots.push(plot(p.x, p.z, 4, 4));
  }
  claim(o) { this.plots.push(plotOf(o)); }

  fits(o, gap = 0.4, edge = 0) {
    const me = plotOf(o), { bounds } = this.def, { terrain } = this;
    const wet = CATALOG[o.type].water;
    for (const [x, z] of plotSamples(me, gap)) {
      if (x < bounds.x0 - edge || x > bounds.x1 + edge || z < bounds.z0 - edge || z > bounds.z1 + edge) return false;
      if (terrain.pathGap(x, z) < 0.2 || terrain.onFloor(x, z)) return false;
      if (!wet && terrain.shore(x, z) < 0.5) return false;
    }
    return !this.plots.some((p) => plotsTouch(me, p, gap));
  }
}

const roll = (rand, v) => {
  if (!Array.isArray(v)) return v;
  return typeof v[0] === 'number' && v.length === 2 ? v[0] + rand() * (v[1] - v[0]) : v[Math.floor(rand() * v.length)];
};

/** Turn scatter rules into concrete objects. Same map, same result, every time. */
export function resolveObjects(def) {
  if (!def.scatter.length) return [...def.objects];
  const site = new Site(def), out = [...def.objects];
  const { x0, x1, z0, z1 } = def.bounds;
  def.scatter.forEach((rule, index) => {
    const { type, count, area, gap = 0.6, ...options } = rule, rand = rng(def.seed * 977 + index * 131 + 5);
    const edge = area === 'edge' ? 4 : 0;
    const spot = () => {
      if (area === 'edge') {
        const side = Math.floor(rand() * 4), t = rand(), k = rand() * 5 - 1;
        if (side < 2) return [side ? x1 + k - 0.5 : x0 - k + 0.5, z0 + t * (z1 - z0)];
        return [x0 + t * (x1 - x0), side === 3 ? z1 + k - 0.5 : z0 - k + 0.5];
      }
      if (Array.isArray(area)) return [area[0] + rand() * (area[2] - area[0]), area[1] + rand() * (area[3] - area[1])];
      if (area) { const a = rand() * 6.283, r = Math.sqrt(rand()) * area.r; return [area.x + Math.cos(a) * r, area.z + Math.sin(a) * r]; }
      return [x0 + rand() * (x1 - x0), z0 + rand() * (z1 - z0)];
    };
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 14; tries++) {
      const [x, z] = spot(), o = { type, x: round(x), z: round(z), turn: CATALOG[type].fixed ? 0 : Math.round(rand() * 360) };
      for (const [k, v] of Object.entries(options)) { const r = roll(rand, v); o[k] = typeof r === 'number' ? round(r) : r; }
      if (!site.fits(o, gap, edge)) continue;
      site.claim(o);
      out.push(o);
      placed++;
    }
  });
  return out;
}
export const round = (v) => Math.round(v * 100) / 100;

/**
 * Can the hero walk from `a` to `b`? Flood fill over half-metre cells, where
 * `blocked(x, z)` says a spot cannot be stood on.
 */
export function canWalk(def, blocked, a, b) {
  const S = 0.5, { x0, x1, z0, z1 } = def.bounds, nx = Math.ceil((x1 - x0) / S), nz = Math.ceil((z1 - z0) / S);
  const cell = (p) => [Math.round((p.x - x0) / S), Math.round((p.z - z0) / S)];
  const [sx, sz] = cell(a), [gx, gz] = cell(b), seen = new Uint8Array(nx * nz), queue = [[sx, sz]];
  while (queue.length) {
    const [i, j] = queue.pop();
    if (i < 0 || j < 0 || i >= nx || j >= nz || seen[j * nx + i]) continue;
    seen[j * nx + i] = 1;
    if (Math.abs(i - gx) <= 1 && Math.abs(j - gz) <= 1) return true;
    if (blocked(x0 + i * S, z0 + j * S)) continue;
    queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  return false;
}

/** Quick walkability check from footprints alone, without building any geometry. */
export function plotsBlock(objects) {
  const solid = objects.filter((o) => !CATALOG[o.type].open).map((o) => plotOf(o));
  return (x, z) => solid.some((p) => plotDistance(p, x, z) < 0.35);
}
