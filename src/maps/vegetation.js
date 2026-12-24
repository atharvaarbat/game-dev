import { noise2, rng, smoothstep } from '../engine/math.js';
import { plotDistance } from './geometry.js';
import { plotOf } from './layout.js';
import list from './plant-list.js';

/**
 * Which plant stands where. Plants are scanned models (engine/plants.js); this only hands out places for them:
 * { model name: 8 floats a place }, x y z size, cos sin brightness height.
 */
const MODELS = new Map(list.models.map((m) => [m.name, m]));
const named = (...groups) => groups.flatMap((g) => list.models.filter((m) => m.name.startsWith(g)).map((m) => m.name));

/** Models for each kind of tree a map can ask for. Willows are still grown by hand, in game/flora.js. */
export const TREES = {
  oak: ['ash', 'elder', 'umbrella', 'gnarl'], maple: ['ash_red', 'gnarl_red', 'elder_red', 'umbrella_red', 'ash_gold'], sakura: ['gnarl_pink', 'umbrella_pink'],
  pine: named('pine_'), fir: named('fir_'), dead: ['gnarl_bare'],
};
export const BUSHES = [...named('sumac_'), ...named('sumac_'), ...named('laurel_')];
const TURF = named('turf_'), LAWN = named('lawn_'), DRY = named('dry_'), TALL = named('tall_'), FERN = named('fern_'), WEED = [...named('nettle_'), ...named('dock_')], FLOWER = named('celandine_', 'dandelion_', 'spike_'), HEATHER = named('heather_');

/** Collects places by model. */
export class Beds {
  constructor() { this.places = {}; }
  add(name, x, y, z, size, turn, shade = 1, tall = 1) { (this.places[name] ??= []).push(x, y, z, size, Math.cos(turn), Math.sin(turn), shade, tall); }
  /** One of several models, by a number 0..1. */
  any(names, pick, ...rest) { this.add(names[Math.min(names.length - 1, Math.floor(pick * names.length))], ...rest); }
  build() { return Object.fromEntries(Object.entries(this.places).map(([k, v]) => [k, new Float32Array(v)])); }
}
/** Model, size and trunk for a tree `h` metres tall. */
export function chooseTree(kind, h, rand) {
  const names = TREES[kind], m = MODELS.get(names[Math.floor(rand() * names.length)]), size = h / m.h;
  // The spreading tree forks low, so he has to keep clear of its boughs too.
  return { name: m.name, size, trunk: Math.max(0.10, m.trunk * size * (m.name.startsWith('umbrella') ? 1.9 : 1)), crown: m.r * size };
}
export function chooseBush(r, rand) {
  const m = MODELS.get(BUSHES[Math.floor(rand() * BUSHES.length)]);
  return { name: m.name, size: (r * 1.25) / m.r, h: (m.h * r * 1.25) / m.r };
}

const OPEN = ['tree', 'bamboo', 'torii', 'lanternLine', 'crate', 'jar', 'chest', 'stone'];
/** Grass, weeds, ferns and flowers over the whole map. */
export function plantGround(beds, def, terrain, objects) {
  const { look, bounds: { x0, x1, z0, z1 }, grass } = def, rand = rng(def.seed * 53 + 11), w = x1 - x0 + 8, d = z1 - z0 + 8, area = w * d, snow = look.snow > 0;
  const plots = objects.filter((o) => !OPEN.includes(o.type)).map((o) => plotOf(o)), trees = objects.filter((o) => o.type === 'tree');
  const free = (x, z, gap) => terrain.shore(x, z) > 0.12 && !terrain.onFloor(x, z) && terrain.pathGap(x, z) > gap && !plots.some((p) => plotDistance(p, x, z) < 0.12);
  const spot = () => [x0 - 4 + rand() * w, z0 - 4 + rand() * d], dice = () => [rand(), rand(), rand(), rand()];
  const put = (names, x, z, size, [a, b, c, e]) => beds.any(names, a, x, terrain.height(x, z) - 0.015, z, size, b * 6.283, 0.78 + c * 0.42, 0.85 + e * 0.35);

  // Turf. Thick where the soil is good, short and thin beside paths, straw-dry in patches.
  for (let i = 0; i < area * 6.4 * Math.min(1.4, grass.short); i++) {
    const [x, z] = spot(), look_ = dice(), size = rand(), keep = rand(), soil = noise2(x * 0.3 + 50, z * 0.3 + 50), dry = noise2(x * 0.13 + 9, z * 0.13 + 71);
    if (keep > smoothstep(0.16, 0.50, soil) + 0.14 || !free(x, z, 0.12)) continue;
    const gap = terrain.pathGap(x, z), near = smoothstep(0.1, 1.6, gap), names = gap < 0.7 && size < 0.8 ? LAWN : dry > 0.60 || (snow && size < 0.7) ? DRY : size < 0.32 ? LAWN : TURF;
    put(names, x, z, (0.62 + 0.50 * size) * (0.55 + 0.45 * near) * (0.8 + 0.4 * soil), look_);
  }
  // Tall grass along the water and in stands of its own.
  for (let i = 0; i < area * 2.6 * grass.reeds; i++) {
    const [x, z] = spot(), look_ = dice(), size = rand(), s = terrain.shore(x, z);
    const bank = s < 2.2 && noise2(x * 0.7 + 54, z * 0.7 + 50) > 0.48, stand = noise2(x * 0.17 + 90, z * 0.17 + 53) > 0.6;
    if ((bank || stand) && free(x, z, 0.8)) put(TALL, x, z, 0.62 + size * 0.48, look_);
  }
  // Longer where nobody treads: at the foot of walls, stones and posts.
  for (const p of plots) for (let i = 0; i < (p.hx + p.hz) * 4.2 * Math.min(1, grass.short); i++) {
    const along = rand() * 2 - 1, side = rand() < 0.5 ? -1 : 1, off = 0.10 + rand() * 0.22, flip = rand() < p.hx / (p.hx + p.hz), look_ = dice(), size = rand();
    const lx = flip ? along * p.hx : side * (p.hx + off), lz = flip ? side * (p.hz + off) : along * p.hz, x = p.x + p.c * lx + p.s * lz, z = p.z - p.s * lx + p.c * lz;
    if (terrain.shore(x, z) < 0.3 || terrain.onFloor(x, z) || terrain.pathGap(x, z) < 0.05 || plots.some((q) => q !== p && plotDistance(q, x, z) < 0.05)) continue;
    put(size < 0.65 ? TURF : DRY, x, z, 0.55 + size * 0.6, look_);
  }
  if (grass.short <= 0 || snow) return;
  // Weeds and flowers in drifts, ferns in the shade of trees.
  for (const [names, many, size, patch, off] of [[WEED, 0.20, [0.7, 1.25], 0.56, 17], [FLOWER, 0.30, [0.8, 1.4], 0.60, 34], [HEATHER, 0.035, [0.55, 1.0], 0.60, 51]])
    for (let i = 0; i < area * many * Math.min(1.3, grass.short); i++) {
      const [x, z] = spot(), look_ = dice(), k = rand();
      if (noise2(x * 0.22 + off, z * 0.22 + 40) > patch - 0.12 * k && free(x, z, 0.3)) put(names, x, z, size[0] + k * (size[1] - size[0]), look_);
    }
  for (const t of trees) for (let i = 0; i < 5; i++) {
    const a = rand() * 6.283, r = 0.7 + rand() * 1.9, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r, look_ = dice();
    if (rand() < 0.45 && free(x, z, 0.3)) put(FERN, x, z, 0.75 + rand() * 0.7, look_);
  }
}

const HILLS = { night: ['fir', 'pine', 'oak'], day: ['oak', 'fir', 'maple'], dusk: ['maple', 'oak', 'fir'], dawn: ['oak', 'maple', 'fir'], haunted: ['dead', 'fir'], winter: ['fir', 'pine'] };
/** Woods on the hills all round the map, thick in the hollows and thin on the ridges. */
export function plantHills(beds, def, land) {
  const kinds = def.look.hills ?? (def.woods || def.look.beams.length ? false : HILLS[def.look.base]);
  if (!kinds) return;
  const rand = rng(def.seed * 97 + 13), { x0, x1, z0, z1 } = def.bounds, REACH = 78, STEP = 3.1;
  for (let gx = x0 - REACH; gx < x1 + REACH; gx += STEP) for (let gz = z0 - REACH; gz < z1 + REACH; gz += STEP) {
    const x = gx + rand() * STEP, z = gz + rand() * STEP, keep = rand(), h = 5 + rand() * 5.5, pick = rand(), turn = rand() * 6.283, shade = 0.75 + rand() * 0.45, tall = 0.9 + rand() * 0.25;
    const out = Math.max(x0 - x, x - x1, z0 - z, z - z1), grove = noise2(x * 0.045 + def.seed, z * 0.045 + 31);
    if (out < 9 || keep > smoothstep(0.30, 0.62, grove) * 0.8 * smoothstep(8, 20, out)) continue;
    // Groves are mostly of one kind.
    const which = Math.max(0, Math.min(0.999, noise2(x * 0.03 + 70, z * 0.03 + def.seed) * 1.5 - 0.25 + (pick - 0.5) * 0.3)), kind = kinds[Math.floor(which * kinds.length)];
    const { name, size } = chooseTree(kind, h, rand);
    beds.add(name, x, land(x, z) - 0.15, z, size, turn, shade, tall);
  }
}

/**
 * Deep forest past the edge of the map. Nobody can walk there, so the trees need no colliders.
 * woods: { kind, h: [min, max], spacing, reach }
 */
export function plantWoods(beds, def, land) {
  if (!def.woods) return;
  const { kind, h: [low, high], spacing = 3.6, reach = 30 } = def.woods, { x0, x1, z0, z1 } = def.bounds, rand = rng(def.seed * 61 + 3);
  for (let gx = x0 - reach; gx < x1 + reach; gx += spacing) for (let gz = z0 - reach; gz < z1 + reach; gz += spacing) {
    const x = gx + rand() * spacing * 0.8, z = gz + rand() * spacing * 0.8, pick = rand(), h = low + rand() * (high - low), turn = rand() * 6.283, shade = 0.8 + rand() * 0.35;
    const off = Math.max(x0 - x, x - x1, z0 - z, z - z1);
    if (off < 1.2 || (off > 16 && pick < 0.35) || (def.clear ?? []).some((p) => plotDistance(p, x, z) < 1.4)) continue;
    const { name, size } = chooseTree(kind, h, rand);
    beds.add(name, x, land(x, z) - 0.3, z, size, turn, shade, 0.95 + rand() * 0.2);
  }
}
