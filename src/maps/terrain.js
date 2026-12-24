import { clamp, lerp, noise2, smoothstep } from '../engine/math.js';
import { lineDistance, plotDistance, smoothLine } from './geometry.js';

export const WATER_Y = -0.38;
export const FLOOR_TOP = 0.07;
const CELL = 0.4;                      // height samples are cached on this grid
export const MARGIN = 14;              // ground drawn past the playable edge

/**
 * A mountainside. `turn` points uphill, `rise` is how steep, `tilt` how much it also climbs to
 * the right of that, and between the two `shelf` distances the ground eases to `shelfRise`.
 */
function mountainside({ turn = 0, rise = 0.4, tilt = 0, shelf = [0, 0], shelfRise = rise }) {
  const a = (turn * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), bend = (v) => (Math.sqrt(v * v + 5) + v) / 2;
  return (x, z) => {
    const up = x * s + z * c;
    return up * shelfRise + (bend(up - shelf[1]) - bend(shelf[0] - up)) * (rise - shelfRise) + (z * s - x * c) * tilt;
  };
}

/**
 * Height field for one map. Hills come first, then building plots and floors are
 * levelled, then ponds and rivers are dug. `flats` are plots to level.
 */
export function makeTerrain(def, flats = []) {
  const { bounds, ground, ponds, seed } = def;
  // Lines carry their extent, so most distance checks can stop early.
  const curve = (o) => {
    const line = smoothLine(o.points), xs = line.map((p) => p[0]), zs = line.map((p) => p[1]);
    return { ...o, line, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
  };
  const rivers = def.rivers.map(curve), paths = def.paths.map(curve);
  const gap = ({ line, box, width }, x, z, best) => {
    if (Math.max(box[0] - x, x - box[1], box[2] - z, z - box[3]) - width / 2 > best) return best;
    return Math.min(best, lineDistance(line, x, z) - width / 2);
  };
  const ox = (seed % 97) * 3.1, oz = (seed % 89) * 2.3;

  const slope = ground.slope ? mountainside(ground.slope) : () => 0;
  const hills = (x, z) => {
    let h = (noise2(x * 0.13 * ground.scale + ox + 100, z * 0.13 * ground.scale + oz + 100) - 0.35) * ground.hills;
    h += (noise2(x * 0.05 + oz + 50, z * 0.05 + ox + 50) - 0.4) * ground.hills * 1.4;
    // Slopes that climb away past the edge close the view in, like a valley.
    const out = Math.max(bounds.x0 - x, x - bounds.x1, bounds.z0 - z, z - bounds.z1);
    return slope(x, z) + h + ground.rim * smoothstep(-3, 11, out) * (0.7 + 0.6 * noise2(x * 0.2 + 7, z * 0.2));
  };
  /** Signed distance to the nearest shore, negative over water. */
  const shore = (x, z) => {
    let d = 1e3;
    for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r);
    for (const r of rivers) d = gap(r, x, z, Math.min(d, 6));
    // Banks wander a little; a perfect curve looks dug by machine.
    return d < 3 ? d + (noise2(x * 0.85 + 40, z * 0.85 + 60) - 0.5) * 0.55 + (noise2(x * 2.3 + 9, z * 2.3 + 5) - 0.5) * 0.22 : d;
  };
  const levelled = flats.map((p) => ({ p, y: ground.slope ? hills(p.x, p.z) : Math.max(0, hills(p.x, p.z)) }));
  const exact = (x, z) => {
    let h = hills(x, z);
    for (const { p, y } of levelled) {
      const d = plotDistance(p, x, z);
      if (d < 4) h = lerp(y, h, smoothstep(0.4, 4, d));
    }
    for (const f of def.floors) {
      const d = Math.max(Math.abs(x - f.x) - f.w / 2, Math.abs(z - f.z) - f.d / 2);
      if (d < 4) h = lerp(0, h, smoothstep(0.4, 4, d));
    }
    const s = shore(x, z);
    return s < 4 ? h * smoothstep(0, 3, s) - smoothstep(0.8, -2.5, s) : h;
  };

  const x0 = bounds.x0 - MARGIN - 2, z0 = bounds.z0 - MARGIN - 2;
  const nx = Math.ceil((bounds.x1 + MARGIN + 2 - x0) / CELL) + 1, nz = Math.ceil((bounds.z1 + MARGIN + 2 - z0) / CELL) + 1;
  let grid = null;                     // filled on first use: layout only needs shores and paths
  const fill = () => {
    grid = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) grid[j * nx + i] = exact(x0 + i * CELL, z0 + j * CELL);
  };

  const height = (x, z) => {
    if (!grid) fill();
    const u = clamp((x - x0) / CELL, 0, nx - 1.001), v = clamp((z - z0) / CELL, 0, nz - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * nx + i;
    return (grid[k] * (1 - fx) + grid[k + 1] * fx) * (1 - fz) + (grid[k + nx] * (1 - fx) + grid[k + nx + 1] * fx) * fz;
  };
  const onFloor = (x, z) => def.floors.some((f) => Math.abs(x - f.x) < f.w / 2 && Math.abs(z - f.z) < f.d / 2);
  return {
    height, slope, shore, rivers, paths, onFloor,
    /** Which way and how fast the water runs, along the middle line of the nearest river. */
    flow(x, z) {
      let best = null, near = Infinity;
      for (const r of rivers) if (!r.still) for (let i = 1; i < r.line.length; i++) {
        const [ax, az] = r.line[i - 1], [bx, bz] = r.line[i], d = Math.hypot(x - (ax + bx) / 2, z - (az + bz) / 2);
        if (d < near) { near = d; best = [bx - ax, bz - az, r.width]; }
      }
      if (!best || near > best[2] * 0.75) return [0, 0];
      // Fastest in the middle, slack along the banks.
      const l = Math.hypot(best[0], best[1]) || 1, v = 0.55 * Math.max(0.12, 1 - (near / (best[2] * 0.55)) ** 2);
      return [(best[0] / l) * v, (best[1] / l) * v];
    },
    water: (x, z) => (shore(x, z) < 1.2 ? WATER_Y : -Infinity),
    /** Ground or paved floor, whichever is on top. */
    surface: (x, z) => (onFloor(x, z) ? Math.max(FLOOR_TOP, height(x, z)) : height(x, z)),
    /** Style of the path at a point, or null. */
    pathAt: (x, z) => paths.find((p) => gap(p, x, z, 1) < 0)?.style ?? (paths.some((p) => gap(p, x, z, 1) < 0) ? 'dirt' : null),
    /** Distance to the edge of the nearest path. */
    pathGap: (x, z) => paths.reduce((d, p) => gap(p, x, z, d), 6),
  };
}
