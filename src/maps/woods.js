import { MeshBuilder, STRIDE } from '../engine/mesh.js';
import { rng } from '../engine/math.js';
import { growTree } from '../game/flora.js';
import { plotDistance } from './geometry.js';

/**
 * Deep forest past the edge of the map. Nobody can walk there, so the trees need no
 * colliders, and a handful of grown trees are copied with a turn and a size of their own.
 * woods: { kind, h: [min, max], spacing, reach }
 */
export function plantWoods(def, height) {
  const { woods, bounds: { x0, x1, z0, z1 } } = def;
  if (!woods) return [];
  const { kind, h: [low, high], spacing = 3.6, reach = 30 } = woods, rand = rng(def.seed * 61 + 3), H = 10;
  const grow = (detail) => Array.from({ length: 5 }, () => {
    const mb = new MeshBuilder();
    growTree(mb, rand, 0, 0, 0, H, kind, detail);
    return mb.build();
  });
  const near = grow(0.75), far = grow(0.45), out = [];
  for (let gx = x0 - reach; gx < x1 + reach; gx += spacing) for (let gz = z0 - reach; gz < z1 + reach; gz += spacing) {
    const x = gx + rand() * spacing * 0.8, z = gz + rand() * spacing * 0.8, pick = rand(), size = (low + rand() * (high - low)) / H, turn = rand() * 6.283;
    const off = Math.max(x0 - x, x - x1, z0 - z, z - z1);
    if (off < 1.2 || (off > 16 && pick < 0.35) || (def.clear ?? []).some((p) => plotDistance(p, x, z) < 1.4)) continue;
    const set = off < 12 ? near : far, src = set[Math.floor(rand() * set.length)], mesh = new Float32Array(src);
    const y = height(x, z) - 0.3, c = Math.cos(turn) , s = Math.sin(turn), wide = size * (0.9 + rand() * 0.25);
    for (let i = 0; i < mesh.length; i += STRIDE) {
      const px = src[i] * wide, pz = src[i + 2] * wide, nx = src[i + 3], nz = src[i + 5];
      mesh[i] = x + px * c + pz * s; mesh[i + 1] = y + src[i + 1] * size; mesh[i + 2] = z - px * s + pz * c;
      mesh[i + 3] = nx * c + nz * s; mesh[i + 5] = nz * c - nx * s;
    }
    out.push(mesh);
  }
  return out;
}
