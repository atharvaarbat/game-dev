import { MAT, family } from '../engine/materials.js';
import { clamp, mul, noise2, rng, rotY, smoothstep, transformDir, transformPoint, translation } from '../engine/math.js';
import { MeshBuilder, STRIDE } from '../engine/mesh.js';
import { Physics } from '../engine/physics.js';
import { CATALOG } from './catalog.js';
import { normalizeMap } from './format.js';
import { plotDistance, tangent } from './geometry.js';
import { scatterLitter, wear } from './litter.js';
import { exitObjects, plotOf, resolveObjects } from './layout.js';
import { COLORS, spray } from './parts.js';
import { MARGIN, WATER_Y, makeTerrain } from './terrain.js';
import { plantWoods } from './woods.js';

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Finished pieces are reused when a map is rebuilt, which keeps the editor quick. */
const cache = new Map();

/** Build one catalog object into world-space geometry, colliders, lights and so on. */
function buildPiece(o, terrain, C, seed) {
  const entry = CATALOG[o.type], turn = ((o.turn ?? 0) * Math.PI) / 180;
  const y = entry.absolute ? 0 : o.afloat ? WATER_Y - 0.2 : terrain.surface(o.x, o.z);
  const key = JSON.stringify([o, seed, C, y, ...[-1, -0.5, 0, 0.5, 1].flatMap((t) => {
    const [w, d] = entry.size(o), dx = (Math.cos(turn) * w * t) / 2, dz = (-Math.sin(turn) * w * t) / 2;
    return [terrain.surface(o.x + dx, o.z + dz), terrain.surface(o.x + (Math.sin(turn) * d * t) / 2, o.z + (Math.cos(turn) * d * t) / 2)];
  }).map((v) => Math.round(v * 200))]);
  if (cache.has(key)) return cache.get(key);

  const m = mul(translation(o.x, y, o.z), rotY(turn)), W = (p) => transformPoint(m, p);
  const piece = { boxes: [], posts: [], lights: [], fires: [], ropes: [], cloths: [], props: [], canopies: [] };
  const mb = new MeshBuilder(), rand = rng(hash(JSON.stringify(o)) + seed);
  mb.m = m;
  const k = {
    mb, C, rand,
    ground: (x, z) => { const p = W([x, 0, z]); return terrain.surface(p[0], p[2]) - y; },
    block: (x, by, z, sx, sy, sz, spin = 0) => piece.boxes.push({ at: [...W([x, by, z]), sx, sy, sz, turn + spin], tag: family(mb.mat) }),
    solid: (x, by, z, sx, sy, sz) => { mb.box(x, by, z, sx, sy, sz); k.block(x, by, z, sx, sy, sz); },
    post: (x, z, r, y0, y1) => { const p = W([x, 0, z]); piece.posts.push({ at: [p[0], p[2], r, y + y0, y + y1], tag: family(mb.mat) }); },
    /** Solid along a line on the ground, from [x, z] to [x, z]: rails, shafts, beams. */
    rail: ([ax, az], [bx, bz], y0, y1, thick) => k.block((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az), y1 - y0, thick, -Math.atan2(bz - az, bx - ax)),
    pole: (x, z, h) => {
      const g = k.ground(x, z);
      mb.paint(MAT.LACQUER, C.wood).beam([x, g - 0.2, z], [x, g + h, z], 0.075, 0.055, 7);
      mb.paint(MAT.STONE, C.darkStone).box(x, g + 0.12, z, 0.4, 0.3, 0.4);
      k.post(x, z, 0.16, g - 1, g + h);
      k.block(x, g + 0.12, z, 0.4, 0.3, 0.4);
    },
    light: (p, radius, base, flicker = 0.12, sway = 0) => piece.lights.push({ pos: W(p), radius, base, flicker, sway, phase: rand() * 100,
      // Buildings light the ground from a point in mid-air outside their windows. Nothing is there to glow.
      halo: entry.group === 'Buildings' ? 0 : 1 }),
    fire: (p) => piece.fires.push(W(p)),
    rope: (r) => piece.ropes.push({ ...r, a: W(r.a), b: r.b && W(r.b) }),
    cloth: (c) => piece.cloths.push({ ...c, corner: W(c.corner), across: transformDir(m, c.across), down: transformDir(m, c.down) }),
    prop: (p) => piece.props.push({ ...p, x: o.x, z: o.z, turn }),
    canopy: (c) => { const p = W([c.x, c.y, c.z]); piece.canopies.push({ ...c, x: p[0], y: p[1], z: p[2] }); },
  };
  entry.build(k, o);
  piece.mesh = mb.build();
  if (cache.size > 1500) cache.clear();
  cache.set(key, piece);
  return piece;
}

/**
 * Turn map data into everything the game needs to run it.
 * `objects` in the result is the full list, with scatter rules already expanded.
 */
export function buildMap(source) {
  const def = normalizeMap(source), C = { ...COLORS, ...def.look.palette };
  const objects = resolveObjects(def), all = [...objects, ...exitObjects(def)];
  const flats = all.filter((o) => CATALOG[o.type].level).map((o) => plotOf(o));
  const { terrain, mesh: groundMesh } = landscape(def, flats, C);
  const physics = new Physics(terrain.height);
  physics.waterHeight = terrain.water;

  const world = {
    def, terrain, physics, objects, ponds: def.ponds,
    lights: [], canopies: [], fires: [], propSpots: [], hangings: { lines: [], cloths: [] },
  };
  const { x0, x1, z0, z1 } = def.bounds, midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2;
  // Where light falls through the trees, measured on the ground it lands on.
  def.look.beams = def.look.beams.map((b) => ({ ...b, y: terrain.height(b.x, b.z) }));
  for (const [x, z, w, d] of [[x0 - 1, midZ, 2, z1 - z0 + 8], [x1 + 1, midZ, 2, z1 - z0 + 8], [midX, z0 - 1, x1 - x0 + 8, 2], [midX, z1 + 1, x1 - x0 + 8, 2]])
    physics.addBox(x, 4, z, w, def.ground.slope ? 160 : 24, d);

  for (const f of def.floors) physics.addBox(f.x, 0, f.z, f.w, 0.14, f.d).tag = 'stone';

  const meshes = [groundMesh, ...plantWoods(def, countryside(def, terrain))];
  for (const o of all) {
    const p = buildPiece(o, terrain, C, def.seed);
    meshes.push(p.mesh);
    for (const { at, tag } of p.boxes) physics.addBox(...at).tag = tag;
    for (const { at, tag } of p.posts) physics.addCylinder(...at).tag = tag;
    world.lights.push(...p.lights);
    world.fires.push(...p.fires);
    world.canopies.push(...p.canopies);
    world.propSpots.push(...p.props);
    world.hangings.lines.push(...p.ropes);
    world.hangings.cloths.push(...p.cloths);
  }
  meshes.push(scatterLitter(def, terrain, all));
  world.mesh = new Float32Array(meshes.reduce((n, m) => n + m.length, 0));
  meshes.reduce((at, m) => { world.mesh.set(m, at); return at + m.length; }, 0);
  world.grass = scatterGrass(def, terrain, all, rng(def.seed * 53 + 11));
  return world;
}

/** Terrain and everything painted on it. The last one is kept: most edits do not change it. */
let lastLand = null;
function landscape(def, flats, C) {
  const { seed, bounds, ground, ponds, rivers, paths, floors, look } = def;
  const bridges = def.objects.filter((o) => o.type === 'bridge');
  const key = JSON.stringify([seed, bounds, ground, ponds, rivers, paths, floors, look, C, flats, bridges]);
  if (lastLand?.key === key) return lastLand;
  const terrain = makeTerrain(def, flats), mb = new MeshBuilder(), rand = rng(seed * 31 + 7);
  drawGround(mb, def, terrain, flats);
  drawHills(mb, def, terrain);
  for (const f of floors) mb.paint(MAT.PAVING, C.paving).box(f.x, 0, f.z, f.w, 0.14, f.d);
  for (const p of terrain.paths) drawPath(mb, p, terrain, C, look, rand);
  drawWater(mb, def, terrain, C, rand);
  lastLand = { key, terrain, mesh: mb.build() };
  return lastLand;
}

/** Color of the ground at a point: turf, worn to earth by feet and turning to mud at the water. */
function groundColor(def, terrain, flats, x, z) {
  const { ground, dirt, snow } = def.look, s = terrain.shore(x, z);
  const bare = snow ? 0 : wear(terrain, flats, x, z), mud = smoothstep(1.1, 0.05, s);
  return ground.map((g, i) => {
    const worn = g + ((dirt[i] * 0.72 + g * 0.28) - g) * bare;
    return worn + (dirt[i] * 0.55 - worn) * mud * (snow ? 0.4 : 0.9);
  });
}

function drawGround(mb, def, terrain, flats) {
  const { x0, x1, z0, z1 } = def.bounds, w = x1 - x0 + MARGIN * 2, d = z1 - z0 + MARGIN * 2, S = 0.6;
  const nx = Math.round(w / S), nz = Math.round(d / S), points = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 - MARGIN + (i * w) / nx, z = z0 - MARGIN + (j * d) / nz, e = 0.4, h = terrain.height;
    const n = [h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)];
    points.push([[x, h(x, z), z], n, groundColor(def, terrain, flats, x, z)]);
  }
  mb.paint(MAT.GRASS, def.look.ground);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * (nx + 1) + i;
    for (const p of [k, k + nx + 1, k + nx + 2, k, k + nx + 2, k + 1]) { mb.color = points[p][2]; mb.vert(points[p][0], points[p][1]); }
  }
}

/** Ground height anywhere, also far past the edge of the map. */
function countryside(def, terrain) {
  const { x0, x1, z0, z1 } = def.bounds, seed = def.seed % 50, west = x0 - MARGIN, east = x1 + MARGIN, north = z0 - MARGIN, south = z1 + MARGIN;
  return (x, z) => {
    const cx = clamp(x, west, east), cz = clamp(z, north, south), out = Math.max(west - x, x - east, north - z, z - south, 0), edge = terrain.height(cx, cz) - terrain.slope(cx, cz);
    const ridge = 5 + 15 * noise2(x * 0.034 + seed, z * 0.034 + 9) + 4 * noise2(x * 0.11, z * 0.11 + seed);
    // A mountainside simply carries on; anywhere else the land rises into a ring of hills.
    return terrain.slope(x, z) + edge * smoothstep(9, 0, out) + ridge * smoothstep(2, 46, out) * (def.ground.slope ? 0.2 : 1 + def.ground.rim * 0.12);
  };
}

/** Rising country beyond the map, so the third-person view ends in hills and not in thin air. */
function drawHills(mb, def, terrain) {
  const { x0, x1, z0, z1 } = def.bounds, REACH = 84, S = 5, land = countryside(def, terrain);
  const west = x0 - MARGIN, east = x1 + MARGIN, north = z0 - MARGIN, south = z1 + MARGIN;
  const point = (x, z) => [x, land(x, z), z];
  // Grid lines include the exact edge of the ground mesh, so the two meet without a gap.
  const lines = (a, b) => { const n = Math.round((b - a) / S), m = Math.ceil(REACH / S); return [...Array(m)].map((_, i) => a - (m - i) * S).concat([...Array(n + 1)].map((_, i) => a + ((b - a) * i) / n), [...Array(m)].map((_, i) => b + (i + 1) * S)); };
  const X = lines(west, east), Z = lines(north, south);
  mb.paint(MAT.GRASS, def.look.ground.map((c) => c * 0.8));
  for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < X.length; i++) {
    if (X[i] >= west - 0.01 && X[i + 1] <= east + 0.01 && Z[j] >= north - 0.01 && Z[j + 1] <= south + 0.01) continue;
    mb.quad(point(X[i], Z[j + 1]), point(X[i + 1], Z[j + 1]), point(X[i + 1], Z[j]), point(X[i], Z[j]));
  }
}

function drawPath(mb, path, terrain, C, look, rand) {
  const { line, width, style = 'dirt' } = path, dry = (p) => terrain.shore(p[0], p[1]) > 0.5 && !terrain.onFloor(p[0], p[1]);
  if (style === 'stones') {
    let next = 0;
    for (let i = 1; i < line.length; i++) {
      next -= Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (next > 0) continue;
      next = 1.02;
      const [tx, tz] = tangent(line, i), off = (rand() - 0.5) * 0.7, x = line[i][0] - tz * off, z = line[i][1] + tx * off, r = 0.55 + rand() * 0.2;
      const spin = rand() * 3;
      const k = 0.8 + rand() * 0.35;
      if (dry([x, z])) mb.paint(MAT.STONE, C.stone.map((c) => c * k)).at(mul(translation(x, terrain.height(x, z), z), rotY(spin)), () => mb.lathe([[r, -0.2], [r, 0.02], [r * 0.9, 0.065], [0, 0.075]], 9, 0.75 + rand() * 0.2));
    }
    return;
  }
  mb.paint(style === 'paved' ? MAT.PAVING : MAT.DIRT, style === 'paved' ? C.paving : look.dirt);
  // Trodden paths fade into the turf at their edges and sink where cart wheels run.
  const COLS = 7, verge = look.snow ? look.dirt : look.dirt.map((c, i) => c * 0.60 + look.ground[i] * 0.40);
  const fade = (c) => (style === 'paved' ? C.paving : c === 0 || c === COLS ? verge : look.dirt), rut = (c) => (width > 2.2 && (c === 2 || c === 5) ? 0.03 : 0.055);
  const row = (i) => {
    const [tx, tz] = tangent(line, i), ragged = style === 'paved' ? 0 : 0.5;
    return Array.from({ length: COLS + 1 }, (_, c) => {
      const s = c / COLS - 0.5, edge = c === 0 || c === COLS, w = width + (edge ? (noise2(line[i][0] * 0.9 + c * 9, line[i][1] * 0.9) - 0.5) * ragged * 2 : 0);
      const x = line[i][0] - tz * s * w, z = line[i][1] + tx * s * w;
      return [x, terrain.height(x, z) + (edge ? -0.02 : style === 'paved' ? 0.07 : rut(c)), z];
    });
  };
  for (let i = 1, a = row(0); i < line.length; i++) {
    const b = row(i);
    if (dry(line[i]) && dry(line[i - 1])) for (let c = 0; c < COLS; c++) {
      const e = terrain.height, [x, , z] = a[c], n = [e(x - 0.4, z) - e(x + 0.4, z), 0.8, e(x, z - 0.4) - e(x, z + 0.4)];
      for (const [p, k] of [[a[c], c], [a[c + 1], c + 1], [b[c + 1], c + 1], [a[c], c], [b[c + 1], c + 1], [b[c], c]]) { mb.color = fade(k); mb.vert(p, n); }
    }
    a = b;
  }
}

function drawWater(mb, def, terrain, C, rand) {
  // One sheet for all ponds and rivers together: separate overlapping sheets would flicker.
  // Depth is baked into the red channel so the shader can draw a shoreline.
  const S = 0.5, { x0, x1, z0, z1 } = def.bounds, west = x0 - MARGIN, north = z0 - MARGIN;
  const nx = Math.ceil((x1 + MARGIN - west) / S), nz = Math.ceil((z1 + MARGIN - north) / S), near = [];
  if (!def.ponds.length && !def.rivers.length) return;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) near.push(terrain.shore(west + i * S, north + j * S) < 1.1);
  const corner = (i, j) => {
    const x = west + i * S, z = north + j * S;
    mb.paint(MAT.WATER, [Math.max(0, WATER_Y - terrain.height(x, z)), 0, 0]).vert([x, WATER_Y, z], [0, 1, 0]);
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * (nx + 1) + i;
    if (!near[k] && !near[k + 1] && !near[k + nx + 1] && !near[k + nx + 2]) continue;
    for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) corner(i + a, j + b);
  }
  if (def.look.snow) return;
  for (const p of def.ponds) for (let i = 0; i < p.r * 2.6; i++) {
    const a = rand() * 6.283, d = p.r * (0.35 + rand() * 0.55), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (def.objects.some((o) => o.type === 'bridge' && plotDistance(plotOf(o, 0.5), x, z) < 0)) continue;
    // Floating leaf with its notch and a turned-up rim, in one of several greens.
    const r = 0.22 + rand() * 0.18, turn = rand() * 6.283, k = 0.7 + rand() * 0.6, N = 11, y = WATER_Y + 0.03 + (i % 5) * 0.006;
    const at = (j, s, up) => { const b = turn + 0.28 + (j / N) * 5.72; return [x + Math.cos(b) * r * s, y + up, z + Math.sin(b) * r * s]; };
    mb.paint(MAT.FOLIAGE, C.leaf.map((v, j) => (v * 0.35 + [0.15, 0.30, 0.12][j]) * k));
    for (let j = 0; j < N; j++) { mb.tri([x, y, z], at(j + 1, 0.86, 0.004), at(j, 0.86, 0.004), [0, 1, 0]); mb.quad(at(j, 0.86, 0.004), at(j + 1, 0.86, 0.004), at(j + 1, 1, 0.03), at(j, 1, 0.03)); }
    if (i % 4 === 0) for (const [n, len, rise] of [[9, 0.24, 0.8], [7, 0.17, 2.2]]) { mb.paint(MAT.CLOTH, [1.0, 0.62, 0.72]); spray(mb, rand, [x, y + 0.04, z], n, len, [1.0, 0.62, 0.72], { droop: 0.1, wide: 0.055, rise }); }
  }
}

/** Instanced blades, 8 floats each: x y z height, rotation width tint ripe. */
function scatterGrass(def, terrain, objects, rand) {
  const { x0, x1, z0, z1 } = def.bounds, w = x1 - x0 + 6, d = z1 - z0 + 6, per = (w * d) / 1900;
  const plots = objects.filter((o) => !['tree', 'bamboo', 'torii', 'lanternLine', 'crate', 'jar', 'chest', 'stone'].includes(o.type)).map((o) => plotOf(o));
  const open = (x, z, gap) => terrain.shore(x, z) > 0.3 && !terrain.onFloor(x, z) && terrain.pathGap(x, z) > gap && !plots.some((p) => plotDistance(p, x, z) < 0.1);
  const short = [], reeds = [];
  const spot = () => [x0 - 3 + rand() * w, z0 - 3 + rand() * d];
  for (let i = 0; i < 21000 * per * def.grass.short; i++) {
    const [x, z] = spot(), look = [rand(), rand(), rand(), rand()];
    if (noise2(x * 0.3 + 50, z * 0.3 + 50) < 0.28 || !open(x, z, 0.1)) continue;
    short.push(x, terrain.height(x, z), z, 0.10 + look[0] ** 1.6 * 0.30, look[1] * 6.28, 0.7 + look[2] * 0.6, look[3], 0);
  }
  for (let i = 0; i < 9000 * per * def.grass.reeds; i++) {
    const [x, z] = spot(), look = [rand(), rand(), rand(), rand()], s = terrain.shore(x, z);
    const bank = s < 2.2 && noise2(x * 0.7 + 54, z * 0.7 + 50) > 0.5, patch = noise2(x * 0.17 + 90, z * 0.17 + 53) > 0.6;
    if (!(bank || patch) || !open(x, z, 0.8)) continue;
    reeds.push(x, terrain.height(x, z), z, 0.8 + look[0] * 0.6, look[1] * 6.28, 0.8, 0.3 + look[2] * 0.7, look[3] < 0.4 ? 1 : 0);
  }
  // Longer grass where nobody treads: at the foot of walls, stones and posts.
  for (const p of plots) for (let i = 0; i < (p.hx + p.hz) * 9 * Math.min(1, def.grass.short); i++) {
    const along = rand() * 2 - 1, side = rand() < 0.5 ? -1 : 1, off = 0.03 + rand() * 0.16, flip = rand() < p.hx / (p.hx + p.hz), look = [rand(), rand(), rand(), rand()];
    const lx = flip ? along * p.hx : side * (p.hx + off), lz = flip ? side * (p.hz + off) : along * p.hz, x = p.x + p.c * lx + p.s * lz, z = p.z - p.s * lx + p.c * lz;
    if (terrain.shore(x, z) < 0.3 || terrain.onFloor(x, z) || terrain.pathGap(x, z) < 0.05 || plots.some((q) => q !== p && plotDistance(q, x, z) < 0.05)) continue;
    short.push(x, terrain.height(x, z), z, 0.22 + look[0] * 0.3, look[1] * 6.28, 0.7 + look[2] * 0.6, look[3], 0);
  }
  return { short: new Float32Array(short), reeds: new Float32Array(reeds) };
}
