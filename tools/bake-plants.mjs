/**
 * Turns scanned plants (Poly Haven, CC0) into models a game can draw by the thousand. Needed only to add or change one:
 *
 *   node tools/bake-plants.mjs <folder with downloads> [job]
 *
 * The folder holds src/<id>/ as Poly Haven's glTF download at 1k, plus src/<id>/extra/ with its alpha maps, and
 * node_modules/meshoptimizer. Python with Pillow and numpy reads and writes the pictures.
 *
 * What it does to a plant:
 *   grass, weeds  every blade is thinned out by itself, then fewer and wider blades are kept for each plainer version
 *   trees, bushes trunk and boughs are simplified, twigs are drawn anew as tubes that start on the wood they grow from. The leaves, up to 70,000 of them, are grouped into clumps; a few
 *                 clumps are photographed, and the crown is rebuilt from those pictures on cards where the clumps were
 *   everything    from far away a plant is a picture of itself on two crossed cards
 *
 * Each kind of plant is a job of its own and several run at once; without a job, all are run and put together.
 * Writes plants/models.bin, src/maps/plant-list.js, plants/leaves.avif (512 px layers) and plants/pictures.avif (256 px).
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HOME = resolve(process.argv[2]), OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plants'), LAYER = 512, PICTURE = 256;
const JOBS = ['grass', 'herb', 'bush', 'ash', 'elder', 'gnarl', 'umbrella', 'fir_a', 'fir_b', 'fir_c', 'pine_a', 'pine_b', 'pine_c'], only = process.argv[3];
const part = (job) => join(HOME, 'parts', job);
const { MeshoptSimplifier: simplifier } = await import(pathToFileURL(join(HOME, 'node_modules/meshoptimizer/index.js')));
await simplifier.ready;
mkdirSync(OUT, { recursive: true });

let seed = 1;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

// ---------------------------------------------------------------- pictures, through Python
const python = (code, ...args) => execFileSync('python', ['-I', '-c', code, ...args], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });
/** RGBA of a picture and its alpha map. Color runs on under the see-through parts, or edges would show a dark rim. */
const READ = `
import sys, numpy as np
from PIL import Image, ImageFilter
c = Image.open(sys.argv[1]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
a = Image.open(sys.argv[2]).convert('L').resize((1024, 1024), Image.LANCZOS) if sys.argv[2] else Image.new('L', (1024, 1024), 255)
if sys.argv[2]:
    # Some pictures fill the gaps between blades with black instead of leaving them see-through.
    m = Image.fromarray(((np.asarray(a) > 150) & (np.asarray(c).max(2) > 30)).astype(np.uint8) * 255); base = np.asarray(c)[np.asarray(m) > 0].mean(0)
    flat = Image.new('RGB', c.size, tuple(int(v) for v in base)); flat.paste(c, mask=m)
    for r in (40, 14, 5, 2):
        soft = flat.filter(ImageFilter.GaussianBlur(r)); soft.paste(c, mask=m); flat = soft
    c = flat
sys.stdout.buffer.write(np.dstack([np.asarray(c), np.asarray(a)]).tobytes())`;
const WRITE = `
import sys, numpy as np
from PIL import Image
s, n = int(sys.argv[2]), int(sys.argv[3])
Image.fromarray(np.fromfile(sys.argv[1], np.uint8).reshape(s * n, s, 4)).save(sys.argv[4], quality=int(sys.argv[5]), subsampling='4:4:4', speed=5)`;
if (!only || only === 'merge') { if (!only) await runAll(); merge(); process.exit(0); }
mkdirSync(part(only), { recursive: true });
const toLinear = Float32Array.from({ length: 256 }, (_, v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const toByte = (v) => Math.max(0, Math.min(255, Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255)));

const layers = [], layerIndex = new Map();
/** Pictures are kept in linear light at 1024 px for rendering, and shrunk to a 512 px layer for the game. */
function picture(name, diffuse, alpha = '') {
  if (layerIndex.has(name)) return layerIndex.get(name);
  const raw = python(READ, diffuse, alpha), data = new Float32Array(1024 * 1024 * 4);
  for (let i = 0; i < data.length; i += 4) { for (let k = 0; k < 3; k++) data[i + k] = toLinear[raw[i + k]]; data[i + 3] = raw[i + 3] / 255; }
  return keep(name, data);
}
function keep(name, data) { layers.push({ name, data }); layerIndex.set(name, layers.length - 1); return layers.length - 1; }

// ---------------------------------------------------------------- glTF
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, TYPE = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function read(id) {
  const dir = join(HOME, 'src', id), g = JSON.parse(readFileSync(join(dir, `${id}.gltf`))), files = g.buffers.map((b) => readFileSync(join(dir, decodeURIComponent(b.uri))));
  const get = (i) => {
    const a = g.accessors[i], view = g.bufferViews[a.bufferView], file = files[view.buffer], n = SIZE[a.type], Type = TYPE[a.componentType], bytes = n * Type.BYTES_PER_ELEMENT, from = (view.byteOffset ?? 0) + (a.byteOffset ?? 0), step = view.byteStride || bytes;
    const out = new Uint8Array(a.count * bytes);
    for (let k = 0; k < a.count; k++) out.set(file.subarray(from + k * step, from + k * step + bytes), k * bytes);
    const data = new Type(out.buffer);
    return a.normalized && Type !== Float32Array ? Float32Array.from(data, (v) => v / (2 ** (8 * Type.BYTES_PER_ELEMENT) - 1)) : data;
  };
  const extra = existsSync(join(dir, 'extra')) ? readdirSync(join(dir, 'extra')) : [];
  const material = (m) => {
    const file = decodeURIComponent(g.images[g.textures[m.pbrMetallicRoughness.baseColorTexture.index].source].uri), part = basename(file).replace(`${id}_`, '').replace(/_?diff_1k\.jpg/, '');
    const alpha = extra.find((f) => f === `${part}_alpha.png`) ?? (part ? null : extra.find((f) => f === 'alpha.png'));
    return { name: m.name.replace(id, '').replace(/^_/, ''), layer: () => picture(`${id}${part && `_${part}`}`, join(dir, file), alpha ? join(dir, 'extra', alpha) : '') };
  };
  const materials = g.materials.map(material);
  const turn = ([x, y, z, w], [a, b, c]) => { const p = 2 * (y * c - z * b), q = 2 * (z * a - x * c), r = 2 * (x * b - y * a); return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p]; };
  return Object.fromEntries(g.nodes.filter((n) => n.mesh !== undefined).map((n) => {
    const s = n.scale ?? [1, 1, 1], q = n.rotation ?? [0, 0, 0, 1];
    return [n.name.replace(`${id}_`, '').replace(/_?LOD0$/, ''), g.meshes[n.mesh].primitives.map((p) => {
      const pos = Float32Array.from(get(p.attributes.POSITION)), nor = Float32Array.from(get(p.attributes.NORMAL)), uv = Float32Array.from(get(p.attributes.TEXCOORD_0));
      for (let i = 0; i < pos.length; i += 3) { pos.set(turn(q, [pos[i] * s[0], pos[i + 1] * s[1], pos[i + 2] * s[2]]), i); nor.set(turn(q, nor.subarray(i, i + 3)), i); }
      return { material: materials[p.material], pos, nor, uv, index: Uint32Array.from(get(p.indices)) };
    })];
  }));
}

/** Parts of a mesh that hang together: single blades and leaves. Each is { index, area, mid, low }. */
function pieces({ pos, index }) {
  const up = Int32Array.from({ length: pos.length / 3 }, (_, i) => i), root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, sets = new Map();
  for (let i = 0; i < index.length; i += 3) { const a = root(index[i]); up[root(index[i + 1])] = a; up[root(index[i + 2])] = a; }
  for (let i = 0; i < index.length; i += 3) { const r = root(index[i]); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(index[i], index[i + 1], index[i + 2]); }
  const at = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  return [...sets.values()].map((list) => {
    let area = 0, mid = [0, 0, 0], low = [0, 1e9, 0];
    for (let i = 0; i < list.length; i += 3) { const [a, b, c] = [at(list[i]), at(list[i + 1]), at(list[i + 2])], s = Math.hypot(...cross(sub(b, a), sub(c, a))) / 2; area += s; mid = add(mid, add(add(a, b), c), s / 3); }
    for (const i of list) { const p = at(i); if (p[1] < low[1]) low = p; }
    return { index: Uint32Array.from(list), area, mid: mid.map((v) => v / (area || 1)), low };
  });
}
const thirds = (index, pos) => Array.from({ length: index.length / 3 }, (_, t) => [0, 1, 2].map((k) => { const v = index[t * 3 + k] * 3; return [pos[v], pos[v + 1], pos[v + 2]]; }));
/**
 * A skin without seams: corners at the same place count as one, so that thinning it out never tears it open. `unweld`
 * then finds each corner a place in the picture again, keeping the three of a triangle close together there.
 */
function weld({ pos, uv, index }) {
  const known = new Map(), twins = [], one = Uint32Array.from({ length: pos.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((k) => Math.round(pos[i * 3 + k] * 5000)).join();
    if (!known.has(key)) { known.set(key, i); twins[i] = []; }
    twins[known.get(key)].push(i);
    return known.get(key);
  });
  const out = [];
  for (let i = 0; i < index.length; i += 3) { const t = [one[index[i]], one[index[i + 1]], one[index[i + 2]]]; if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) out.push(...t); }
  const apart = (a, b) => Math.hypot(uv[a * 2] - uv[b * 2], uv[a * 2 + 1] - uv[b * 2 + 1]);
  const unweld = (list) => {
    const back = [];
    for (let i = 0; i < list.length; i += 3) {
      let best = null, least = 1e9;
      for (const a of twins[list[i]]) for (const b of twins[list[i + 1]]) for (const c of twins[list[i + 2]]) { const d = apart(a, b) + apart(b, c) + apart(c, a); if (d < least) { least = d; best = [a, b, c]; } }
      back.push(...best);
    }
    return Uint32Array.from(back);
  };
  return { index: Uint32Array.from(out), unweld };
}
/** The line through the middle of a twig, in `n` stretches: { p, r, v }, v being a corner of the mesh close by. */
function middle(index, pos, n) {
  const corners = [...new Set(index)], P = corners.map((v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]), c = P.reduce((t, p) => add(t, p, 1 / P.length), [0, 0, 0]);
  const far = (from) => P.reduce((b, p) => (Math.hypot(...sub(p, from)) > Math.hypot(...sub(b, from)) ? p : b), P[0]), one = far(c), two = far(one), way = norm(sub(two, one)), long = Math.hypot(...sub(two, one));
  const rings = Array.from({ length: n + 1 }, () => []);
  P.forEach((p, i) => rings[Math.max(0, Math.min(n, Math.round((dot(sub(p, one), way) / long) * n)))].push(i));
  return rings.filter((r) => r.length).map((r) => { const p = r.reduce((t, i) => add(t, P[i], 1 / r.length), [0, 0, 0]), off = r.map((i) => { const d = sub(P[i], p); return Math.hypot(...sub(d, way.map((v) => v * dot(d, way)))); }).sort((a, b) => a - b); return { p, r: Math.max(0.004, off[off.length >> 1]), v: corners[r[0]] }; });
}
/** A three-sided tube along such a line, as triangles of { p, n, uv }. Its bark is taken from the twig it stands for. */
function tube(line, { uv }) {
  const rings = line.map(({ p, r }, i) => {
    const d = norm(sub(line[Math.min(line.length - 1, i + 1)].p, line[Math.max(0, i - 1)].p)), a = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a), base = [uv[line[0].v * 2], uv[line[0].v * 2 + 1]];
    return [0, 1, 2, 3].map((k) => { const t = (k / 3) * Math.PI * 2, n = add(a.map((v) => v * Math.cos(t)), b, Math.sin(t)); return { p: add(p, n, i === line.length - 1 ? r * 0.5 : r), n, uv: [base[0] + k * 0.02, base[1] + i * 0.05] }; });
  });
  return rings.slice(1).flatMap((up, i) => [0, 1, 2].flatMap((k) => { const lo = rings[i]; return [[lo[k], lo[k + 1], up[k + 1]], [lo[k], up[k + 1], up[k]]]; }));
}
function simplify(index, pos, triangles) {
  if (index.length / 3 <= triangles) return index;
  const target = Math.max(1, Math.round(triangles)) * 3, out = simplifier.simplify(index, pos, 3, target, 1)[0];
  // Seams in the picture can keep the careful way from getting anywhere near; then rough will do.
  if (out.length <= target * 1.5) return out;
  for (const more of [1, 1.6, 2.6, 4]) {
    const rough = simplifier.simplifySloppy(index, pos, 3, null, Math.min(out.length, Math.round((target * more) / 3) * 3), 1)[0];
    if (rough.length) return rough;
  }
  return out;
}

// ---------------------------------------------------------------- building
/** Collects triangles. Corners are { p, n, uv, flex, layer, root }; flex says how far a point gives way to wind
 * and feet, root where the blade it belongs to comes out of the ground. */
class Model {
  constructor() { this.tris = []; }
  add(mesh, index, layer, place = (p) => p, turn = (n) => n, flex = () => 0, widen = null, wood = false) {
    for (let i = 0; i < index.length; i += 3) this.tris.push([0, 1, 2].map((k) => {
      const v = index[i + k] * 3, raw = [mesh.pos[v], mesh.pos[v + 1], mesh.pos[v + 2]], p = place(widen ? widen(raw) : raw);
      return { p, n: turn([mesh.nor[v], mesh.nor[v + 1], mesh.nor[v + 2]]), uv: [mesh.uv[(v / 3) * 2], mesh.uv[(v / 3) * 2 + 1]], flex: flex(p), layer, wood };
    }));
    return this;
  }
  bounds() { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const t of this.tris) for (const c of t) c.p.forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); return { lo, hi }; }
}

/** Draw triangles straight on into an RGBA picture in linear light: a photograph of real leaves. */
function photograph(tris, { mid, right, up, w, h }, size) {
  const S = size * 2, rgb = new Float32Array(S * S * 4), depth = new Float32Array(S * S).fill(-1e9), ahead = cross(right, up);
  for (const t of tris) {
    const q = t.map(({ p }) => { const d = sub(p, mid); return [(dot(d, right) / w + 0.5) * S, (dot(d, up) / h + 0.5) * S, dot(d, ahead)]; }), tex = layers[t[0].layer].data;
    const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
    if (Math.abs(area) < 1e-9) continue;
    const n = norm([0, 1, 2].map((k) => t[0].n[k] + t[1].n[k] + t[2].n[k])), shade = 0.80 + 0.20 * Math.abs(dot(n, ahead));
    const x0 = Math.max(0, Math.floor(Math.min(q[0][0], q[1][0], q[2][0]))), x1 = Math.min(S - 1, Math.ceil(Math.max(q[0][0], q[1][0], q[2][0]))), y0 = Math.max(0, Math.floor(Math.min(q[0][1], q[1][1], q[2][1]))), y1 = Math.min(S - 1, Math.ceil(Math.max(q[0][1], q[1][1], q[2][1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, a = ((q[1][0] - px) * (q[2][1] - py) - (q[1][1] - py) * (q[2][0] - px)) / area, b = ((q[2][0] - px) * (q[0][1] - py) - (q[2][1] - py) * (q[0][0] - px)) / area, c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue;
      const z = a * q[0][2] + b * q[1][2] + c * q[2][2], i = y * S + x;
      if (z <= depth[i]) continue;
      const u = a * t[0].uv[0] + b * t[1].uv[0] + c * t[2].uv[0], v = a * t[0].uv[1] + b * t[1].uv[1] + c * t[2].uv[1], o = ((Math.floor((v - Math.floor(v)) * 1024) & 1023) * 1024 + (Math.floor((u - Math.floor(u)) * 1024) & 1023)) * 4;
      if (tex[o + 3] < 0.45) continue;
      depth[i] = z;
      for (let k = 0; k < 3; k++) rgb[i * 4 + k] = tex[o + k] * shade;
      rgb[i * 4 + 3] = 1;
    }
  }
  // What lies deeper in the clump gets less light.
  let near = -1e9, far = 1e9;
  for (const z of depth) if (z > -1e9) { near = Math.max(near, z); far = Math.min(far, z); }
  for (let i = 0; i < depth.length; i++) if (depth[i] > -1e9) { const k = 0.52 + 0.48 * ((depth[i] - far) / (near - far || 1)); for (let c = 0; c < 3; c++) rgb[i * 4 + c] *= k; }
  const out = new Float32Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const i = ((y * 2 + dy) * S + x * 2 + dx) * 4, o = (y * size + x) * 4;
    if (rgb[i + 3]) { for (let k = 0; k < 3; k++) out[o + k] += rgb[i + k]; out[o + 3] += 1; }
  }
  for (let o = 0; o < out.length; o += 4) if (out[o + 3]) { for (let k = 0; k < 3; k++) out[o + k] /= out[o + 3]; out[o + 3] /= 4; }
  return bleed(out, size);
}
/** Let color run out under the see-through parts. */
function bleed(px, size) {
  for (let pass = 0; pass < 24; pass++) {
    const was = px.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      if (was[o] + was[o + 1] + was[o + 2] > 0) continue;
      let n = 0; const s = [0, 0, 0];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, i = (Y * size + X) * 4; if (X < 0 || Y < 0 || X >= size || Y >= size || was[i] + was[i + 1] + was[i + 2] <= 0) continue; for (let k = 0; k < 3; k++) s[k] += was[i + k]; n++; }
      if (n) for (let k = 0; k < 3; k++) px[o + k] = s[k] / n;
    }
  }
  return px;
}

/** Longest and second longest directions of a set of points. */
function axes(points, mid) {
  const m = [0, 0, 0, 0, 0, 0];
  for (const p of points) { const d = sub(p, mid); m[0] += d[0] * d[0]; m[1] += d[0] * d[1]; m[2] += d[0] * d[2]; m[3] += d[1] * d[1]; m[4] += d[1] * d[2]; m[5] += d[2] * d[2]; }
  const by = (v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[1] * v[0] + m[3] * v[1] + m[4] * v[2], m[2] * v[0] + m[4] * v[1] + m[5] * v[2]];
  let a = norm([0.6, 0.7, 0.4]); for (let i = 0; i < 40; i++) a = norm(by(a));
  let b = norm(cross(a, [0.3, 0.2, 0.9])); for (let i = 0; i < 40; i++) { b = by(b); b = norm(add(b, a, -dot(b, a))); }
  return [a, b];
}
function kmeans(points, k) {
  let mids = Array.from({ length: k }, () => points[Math.floor(rand() * points.length)]), of = new Int32Array(points.length);
  for (let round = 0; round < 7; round++) {
    const sums = mids.map(() => [0, 0, 0, 0]);
    points.forEach((p, i) => { let best = 0, d = 1e9; for (let j = 0; j < mids.length; j++) { const x = p[0] - mids[j][0], y = p[1] - mids[j][1], z = p[2] - mids[j][2], e = x * x + y * y + z * z; if (e < d) { d = e; best = j; } } of[i] = best; const s = sums[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
    mids = sums.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : mids[j]));
  }
  const groups = mids.map((mid) => ({ mid, members: [] }));
  of.forEach((j, i) => groups[j].members.push(i));
  return groups.filter((g) => g.members.length > 2);
}

const models = [], pictures = [];
/** Finish a plant: put its foot at the origin, take its picture, and note how big it is. lods: Models from full to plain. */
function finish(name, kind, lods, { trunk = 0, group = name } = {}) {
  const { lo, hi } = lods[0].bounds(), h = hi[1], r = Math.max(-lo[0], hi[0], -lo[2], hi[2]), low = Math.min(0, lo[1]);
  pictures.push(photograph(lods[0].tris, { mid: [0, (h + Math.max(low, -0.05 * h)) / 2, 0], right: [1, 0, 0], up: [0, 1, 0], w: r * 2, h: h * 1.02 }, PICTURE));
  models.push({ name, group, kind, r, h, trunk, picture: pictures.length - 1, lods });
  console.log(name.padEnd(16), `r ${r.toFixed(2)} h ${h.toFixed(2)}`, lods.map((l) => l.tris.length).join(' / '), 'triangles');
}

// ---------------------------------------------------------------- grass
/** A patch of turf `wide` metres across, from several scanned tufts. `blades`: how many blades, and triangles per blade, in each version; `stout`: how much wider they may get. */
function patch(name, kind, { from, tufts, wide, size = [0.8, 1.3], tall = 1, stout = [1.5, 2.1], blades }) {
  const nodes = from.flatMap(([id, pick]) => Object.entries(read(id)).filter(([n]) => pick.test(n)).map(([, prims]) => prims[0]));
  const parts = nodes.map((mesh) => ({ mesh, layer: mesh.material.layer(), list: pieces(mesh) }));
  const placed = Array.from({ length: tufts }, (_, i) => {
    const part = parts[i % parts.length], a = i * 2.39996, d = wide * 0.5 * Math.sqrt((i + 0.4) / tufts), yaw = rand() * 6.283, k = size[0] + rand() * (size[1] - size[0]);
    return part.list.map((piece) => ({ part, piece, at: [Math.cos(a) * d, 0, Math.sin(a) * d], c: Math.cos(yaw) * k, s: Math.sin(yaw) * k, k, dice: rand() }));
  }).flat();
  // Seed heads are pieces of their own; without the stem below they would hang in the air.
  const rooted = placed.filter((b) => b.piece.low[1] < 0.035), total = rooted.reduce((s, b) => s + b.piece.area * b.k * b.k, 0);
  finish(name, kind, blades.map(([count, triangles], version) => {
    // Big blades first, but not only those, and widened so that the patch covers as much ground as before.
    const chosen = [...rooted].sort((a, b) => b.piece.area * b.k * (0.35 + b.dice) - a.piece.area * a.k * (0.35 + a.dice)).slice(0, count);
    const cover = Math.min(stout[version], Math.sqrt(total / chosen.reduce((s, b) => s + b.piece.area * b.k * b.k, 0)) ** 1.1), m = new Model();
    for (const { part, piece, at, c, s, k } of chosen) {
      const { low } = piece, place = ([x, y, z]) => [at[0] + x * c + z * s, y * k * tall, at[2] - x * s + z * c];
      // Wider about the line from its foot to its middle.
      const widen = (p) => { const t = p[1] - low[1], along = [low[0] + (piece.mid[0] - low[0]) * t / Math.max(1e-3, piece.mid[1] - low[1]), p[1], low[2] + (piece.mid[2] - low[2]) * t / Math.max(1e-3, piece.mid[1] - low[1])]; const f = Math.abs(piece.mid[1] - low[1]) < 0.01 ? 1 : cover; return [along[0] + (p[0] - along[0]) * f, p[1], along[2] + (p[2] - along[2]) * f]; };
      const start = m.tris.length;
      m.add(part.mesh, simplify(piece.index, part.mesh.pos, triangles), part.layer, place, ([x, y, z]) => norm([(x * c + z * s) * 0.5, Math.abs(y) + 1.1, (z * c - x * s) * 0.5]), () => 0, widen);
      const grown = place(low);
      for (const t of m.tris.slice(start)) for (const v of t) v.root = [grown[0], grown[2]];
    }
    const { hi } = m.bounds();
    for (const t of m.tris) for (const v of t) v.flex = Math.max(0, v.p[1] / hi[1]);
    return m;
  }), { group: kind });
}

// ---------------------------------------------------------------- weeds, ferns and small shrubs
function herb(name, kind, id, node, sizes, { scale = 1, group = kind } = {}) {
  const prims = read(id)[node], mid = foot(prims);
  finish(name, kind, sizes.map((triangles, version) => {
    const m = new Model(), all = prims.flatMap((mesh) => pieces(mesh).map((piece) => ({ mesh, piece, layer: mesh.material.layer() }))), area = all.reduce((s, p) => s + p.piece.area, 0);
    // Leaves too small to matter go first; the rest share the triangles by size.
    const kept = version || all.length * 2.5 > triangles ? all.sort((a, b) => b.piece.area - a.piece.area).slice(0, Math.max(6, Math.round(triangles / (version ? 3 : 2.5)))) : all, held = kept.reduce((s, p) => s + p.piece.area, 0), grow = Math.min(1.6, Math.sqrt(area / held));
    for (const { mesh, piece, layer } of kept) {
      const c = piece.mid, widen = (p) => add(c, sub(p, c), grow);
      m.add(mesh, simplify(piece.index, mesh.pos, Math.max(version ? 5 : 9, (triangles * piece.area) / held)), layer, (p) => sub(p, mid).map((v) => v * scale), (n) => norm([n[0], Math.abs(n[1]) + 0.35, n[2]]), () => 0, widen);
    }
    const { hi } = m.bounds();
    for (const t of m.tris) for (const v of t) { v.flex = Math.max(0, v.p[1] / hi[1]) * 0.8; v.root = [0, 0]; }
    return m;
  }), { group });
}
/** Where a plant stands: the middle of its lowest part, on the ground. */
function foot(prims, reach = 0.06) {
  let top = 0, low = 1e9; const s = [0, 0, 0];
  for (const { pos } of prims) for (let i = 1; i < pos.length; i += 3) { top = Math.max(top, pos[i]); low = Math.min(low, pos[i]); }
  for (const { pos } of prims) for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] < low + (top - low) * reach) { s[0] += pos[i]; s[1] += pos[i + 2]; s[2]++; }
  return [s[0] / s[2], 0, s[1] / s[2]];
}

// ---------------------------------------------------------------- trees and bushes
/** Shift the color of leaves: autumn red, blossom pink. Keeps light and dark as they were. */
const recolor = (px, [r, g, b], mix = 0.9) => { const out = px.slice(); let mean = 0, n = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 0.5) { mean += px[i] * 0.3 + px[i + 1] * 0.6 + px[i + 2] * 0.1; n++; } mean /= n; for (let i = 0; i < px.length; i += 4) { const l = (px[i] * 0.3 + px[i + 1] * 0.6 + px[i + 2] * 0.1) / mean; [r, g, b].forEach((c, k) => { out[i + k] = px[i + k] * (1 - mix) + c * l * mix; }); } return out; };

/**
 * wood, leaf: patterns that sort materials into boughs and leaves. clumps: how many groups of leaves in the full and the
 * plain version. bark: triangles for the wood in each. coats: more colors of the same tree, { suffix: [r, g, b] }.
 */
function tree(name, kind, id, node, { leaf, clumps, bark, coats = {}, bare = false, cut = 0, spread = 1, own = true }) {
  const found = read(id), prims = found[node] ?? Object.values(found)[0], wood = prims.filter((p) => !leaf.test(p.material.name)), leaves = prims.filter((p) => leaf.test(p.material.name)), mid = foot(wood.length ? wood : prims), at = (p) => sub(p, mid);
  const every = leaves.flatMap((mesh) => { const layer = mesh.material.layer(); return pieces(mesh).map((piece) => ({ mesh, piece, layer })); });
  // Tens of thousands of needles say as much about the shape of the crown as hundreds of thousands.
  const all = every.length > 60000 ? every.filter(() => rand() < 60000 / every.length) : every;
  const points = all.map((l) => at(l.piece.mid)), centre = points.reduce((s, p) => add(s, p, 1 / points.length), [0, 0, 0]), high = points.reduce((m, p) => Math.max(m, p[1]), -1e9), stem = points.reduce((m, p) => Math.min(m, p[1]), 1e9);
  // Boughs: every bit of wood gets triangles by its size. One that touches nothing kept so far is left out with whatever carried it.
  const bits = wood.flatMap((mesh) => { const layer = mesh.material.layer(), skin = weld(mesh); return pieces({ pos: mesh.pos, index: skin.index }).map((piece) => ({ mesh, piece, layer, skin })); }).filter((b) => b.piece.low[1] > -1 && b.piece.mid[1] > cut).sort((a, b) => b.piece.area - a.piece.area), sum = bits.reduce((t, b) => t + b.piece.area, 0);
  const timber = (triangles, least = 6) => {
    // JOIN: how near a twig must come to wood that is drawn. It is then led right up to it.
    const m = new Model(), kept = new Map(), JOIN = 0.09, cell = (p) => p.map((v) => Math.floor(v / JOIN)), keep = (p) => { const k = cell(p).join(); if (!kept.has(k)) kept.set(k, []); kept.get(k).push(p); };
    const nearest = (p) => {
      let best = null, least_ = JOIN;
      const [a, b, c] = cell(p);
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const q of kept.get([a + x, b + y, c + z].join()) ?? []) { const d = Math.hypot(...sub(p, q)); if (d < least_) { least_ = d; best = q; } }
      return best && { q: best, d: least_ };
    };
    let left = triangles, waiting = bits;
    for (let round = 0; round < 6 && waiting.length; round++) {
      const later = [];
      for (const bit of waiting) {
        const { mesh, piece, layer, skin } = bit, sway = (p) => Math.max(0, p[1] / high) ** 2 * 0.10;
        if (left < least) break;
        const share = Math.max(least, Math.min((triangles * piece.area) / sum * 1.5, left));
        if (kept.size && piece.index.length / 3 < 1500) {
          // Thinning out a twig flattens it until parts of it cannot be seen, so it is drawn anew as a tube along its middle.
          let line = middle(piece.index, mesh.pos, Math.max(2, Math.min(6, Math.round(share / 6))));
          const ends = [nearest(line[0].p), nearest(line.at(-1).p)];
          if (ends[1] && (!ends[0] || ends[1].d < ends[0].d)) { line = line.reverse(); ends.reverse(); }
          if (!ends[0]) { later.push(bit); continue; }
          line[0] = { ...line[0], p: ends[0].q };
          const tris = tube(line, mesh);
          left -= tris.length;
          m.tris.push(...tris.map((t) => t.map(({ p, n, uv }) => ({ p: at(p), n, uv, flex: sway(at(p)), layer, wood: true }))));
          for (let k = 1; k < line.length; k++) for (let u = 0; u <= 8; u++) keep(line[k - 1].p.map((v, c) => v + ((line[k].p[c] - v) * u) / 8));
          continue;
        }
        const index = simplifier.simplify(piece.index, mesh.pos, 3, Math.round(share) * 3, 1, ['Permissive'])[0];
        // Thinning may part a bough from its trunk, so every piece of what came out has to touch too.
        let some = false;
        for (const bough of index.length ? pieces({ pos: mesh.pos, index }).sort((a, b) => b.area - a.area) : []) {
          const drawn = thirds(bough.index, mesh.pos).flatMap(([a, b, c]) => { const n = Math.max(4, Math.min(40, Math.ceil(Math.max(Math.hypot(...sub(a, b)), Math.hypot(...sub(b, c)), Math.hypot(...sub(a, c))) / 0.04))), out = []; for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) out.push(a.map((q, x) => q + ((b[x] - q) * u + (c[x] - q) * v) / n)); return out; });
          if (kept.size && !drawn.some((p) => nearest(p)?.d < 0.03)) continue;
          some = true;
          left -= bough.index.length / 3;
          drawn.forEach(keep);
          m.add(mesh, skin.unweld(bough.index), layer, at, (n) => n, sway, null, true);
        }
        if (!some) later.push(bit);
      }
      if (later.length === waiting.length) break;
      waiting = later;
    }
    return m;
  };
  const reach = (y) => { let r = 0, n = 0; for (const { pos } of wood) for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 1] - y) < 0.12) { const d = Math.hypot(pos[i] - mid[0], pos[i + 2] - mid[2]); if (d < 1.2) { r = Math.max(r, 0); n++; r += (d - r) / n; } } return r; };
  const trunk = wood.length ? Math.max(reach(0.5), reach(0.9)) : 0;
  const versions = clumps.map((count) => kmeans(points, count));
  // Stray tufts far out would hang in the air as stretched cards, so they are left out. Photograph four typical clumps and lay them out two by two.
  const sheet = new Float32Array(LAYER * 2 * LAYER * 2 * 4), H = LAYER, frames = versions.map((groups) => groups.map((g) => {
    const corners = g.members.flatMap((i) => { const { mesh, piece } = all[i]; return [...piece.index].filter((_, k) => k % 3 === 0).map((v) => at([mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]])); });
    const c = corners.reduce((s, p) => add(s, p, 1 / corners.length), [0, 0, 0]);
    let [up, right] = axes(corners, c);
    // Twigs point away from the middle of the tree, so that stems sit at the lower edge of the picture.
    const out = norm([c[0], (c[1] - (stem + high) * 0.35) * 0.6, c[2]]);
    if (dot(up, out) < 0) up = up.map((v) => -v);
    const half = (axis) => { const d = corners.map((p) => Math.abs(dot(sub(p, c), axis))).sort((x, y) => x - y); return d[Math.floor(d.length * 0.97)] * 1.04; };
    return { c, up, right, w: half(right) * 2, h: half(up) * 2, g };
  }).filter((f, _, all) => f.g.members.length > (all.reduce((n, q) => n + q.g.members.length, 0) / all.length) * 0.12 && Math.min(f.w, f.h) > Math.max(f.w, f.h) * 0.22)).map((list) => {
    const gaps = list.map((f) => Math.min(...list.filter((q) => q !== f).map((q) => Math.hypot(...sub(q.c, f.c))))), usual = [...gaps].sort((x, y) => x - y)[gaps.length >> 1];
    return list.map((f, i) => ({ ...f, gap: gaps[i] / usual })).filter((f) => f.gap < 1.9);
  });
  const typical = [...frames[0]].sort((a, b) => b.g.members.length - a.g.members.length).filter((f) => f.w > f.h * 0.35), picks = [0.12, 0.25, 0.4, 0.55].map((t) => typical[Math.floor(typical.length * t)]);
  picks.forEach((f, i) => {
    const m = new Model();
    for (const k of f.g.members) m.add(all[k].mesh, all[k].piece.index, all[k].layer, at);
    const shot = photograph(m.tris, { mid: f.c, right: f.right, up: f.up, w: f.w, h: f.h }, H), ox = (i & 1) * H, oy = (i >> 1) * H;
    for (let y = 0; y < H; y++) sheet.set(shot.subarray(y * H * 4, (y + 1) * H * 4), ((oy + y) * LAYER * 2 + ox) * 4);
  });
  const coatOf = { '': keep(`${name}_clumps`, sheet), ...Object.fromEntries(Object.entries(coats).map(([k, c]) => [k, keep(`${name}_clumps${k}`, recolor(sheet, c))])) };
  const crown = (m, list, layer) => list.forEach((f, i) => {
    const out = norm(add(sub(f.c, [centre[0] * 0.3, (centre[1] + stem) / 2, centre[2] * 0.3]), [0, 0.4, 0])), pick = i % 4, u0 = (pick & 1) * 0.5, v0 = (pick >> 1) * 0.5, e = 0.006, swing = 0.14 + 0.22 * Math.min(1, Math.hypot(f.c[0], f.c[2]) / (high * 0.4)) + 0.10 * (f.c[1] / high);
    const card = (right, up, w, h) => {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const p = add(add(f.c, right, (a * w) / 2), up, (b * h) / 2);
        // Lit as one round crown, with a little of each card's own tilt.
        return { p, n: norm(add(norm(sub(p, [centre[0] * 0.3, (centre[1] + stem) / 2, centre[2] * 0.3])), out, 0.6)), uv: [u0 + e + ((a + 1) / 2) * (0.5 - 2 * e), v0 + e + ((b + 1) / 2) * (0.5 - 2 * e)], flex: swing * (0.6 + 0.4 * (b + 1) / 2), layer };
      });
      m.tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
    };
    const side = norm(cross(f.right, f.up)), deep = Math.max(f.w * 0.7, f.h * 0.4);
    card(f.right, f.up, f.w * spread, f.h * spread);
    card(side, f.up, deep * spread, f.h * spread);
    // Two cards seen from their end are a cross. In the thick of the crown nobody can tell; a tuft that stands out gets a third.
    if (f.gap > 1.12) card(f.right, side, f.w * spread, Math.max(deep, f.w * 0.8) * spread);
  });
  for (const [suffix, layer] of Object.entries(coatOf)) if (suffix || own) finish(name + suffix, kind, versions.map((_, i) => { const m = timber(bark[i]); crown(m, frames[i], layer); return m; }), { trunk, group: kind });
  if (bare) finish(`${name}_bare`, kind, bark.map((n, i) => timber(n * 1.5, [30, 14][i])), { trunk, group: kind });
}

// ---------------------------------------------------------------- the garden
const want = (s) => only === s;
const G1 = 'grass_medium_01', G2 = 'grass_medium_02', GB = 'grass_bermuda_01';
if (want('grass')) {
  // Turf: patches that cover the ground. [blades, triangles a blade] for near and middle distance.
  for (let i = 0; i < 3; i++) patch(`turf_${'abc'[i]}`, 'turf', { from: [[G1, [/large_a|mid_a|small/, /large_b|mid|small_a/, /large_c|mid_c|large_a/][i]], [G1, /tall/], [GB, /seedling|medium/]], tufts: 17, wide: 0.78, size: [1.25, 2.0], tall: 1.12, stout: [1.5, 2.6], blades: [[104, 3], [42, 2]] });
  for (let i = 0; i < 2; i++) patch(`lawn_${'ab'[i]}`, 'turf', { from: [[G1, /mid|small|large_b/], [GB, /medium|small|seedling|flat|dead/]], tufts: 24, wide: 0.80, size: [1.0, 1.5], tall: 0.9, stout: [1.5, 2.6], blades: [[92, 3], [38, 2]] });
  for (let i = 0; i < 2; i++) patch(`dry_${'ab'[i]}`, 'dry', { from: [[G2, i ? /b|d/ : /a|b|c/], [G1, /tall/], [G2, /a|b|d/]], tufts: 15, wide: 0.74, size: [1.0, 1.6], stout: [1.2, 2.0], blades: [[100, 3], [40, 2]] });
  // Tall grass: what grows at the water and where nobody treads.
  for (let i = 0; i < 3; i++) patch(`tall_${'abc'[i]}`, 'tall', { from: [[G2, [/e|c/, /d|e/, /b|e/][i]], [G1, /tall/], [G2, /a|b/]], tufts: 13, wide: 0.52, size: [2.1, 3.0], tall: 1.18, stout: [0.85, 1.5], blades: [[108, 4], [42, 3]] });
}
if (want('herb')) {
  for (const n of 'abcd') herb(`fern_${n}`, 'fern', 'fern_02', `${n}`, [360, 110]);
  for (const n of 'abc') herb(`dock_${n}`, 'weed', 'weed_plant_02', `${n}`, [180, 50], { scale: 1.3 });
  for (const n of ['tall_a', 'tall_b', 'medium_a']) herb(`nettle_${n}`, 'weed', 'nettle_plant', n, [300, 80], { scale: 2.6 });
  for (const n of 'ae') herb(`celandine_${n}`, 'flower', 'celandine_01', n, [240, 70]);
  for (const n of 'cd') herb(`dandelion_${n}`, 'flower', 'dandelion_01', n, [260, 70], { scale: 1.2 });
  for (const n of 'ac') herb(`spike_${n}`, 'flower', 'shrub_03', n, [260, 80], { scale: 1.2 });
}
if (want('bush')) {
  for (const n of 'abcd') herb(`laurel_${n}`, 'bush', 'shrub_02', n, [1500, 420], { scale: 0.75 });
  for (const n of 'abcde') tree(`sumac_${n}`, 'bush', 'searsia_lucida', n, { leaf: /leaves|twigs/, clumps: [90, 30], bark: [420, 90], own: true });
  for (const n of 'abc') herb(`heather_${n}`, 'bush', 'wild_rooibos_bush', n, [1100, 300], { scale: 1.3, group: 'heather' });
}
const RED = [0.36, 0.075, 0.022], GOLD = [0.42, 0.20, 0.03], PINK = [0.80, 0.47, 0.55];
const tall = (name, ...rest) => { if (want(name)) tree(name, ...rest); };
{
  tall('ash', 'tree', 'tree_small_02', 'tree_small_02', { leaf: /leaves/, clumps: [300, 90], bark: [2400, 460], coats: { _red: RED, _gold: GOLD } });
  tall('elder', 'tree', 'island_tree_01', 'island_tree_01', { leaf: /leaves/, clumps: [280, 90], bark: [2400, 460], coats: { _red: RED } });
  tall('gnarl', 'tree', 'island_tree_02', 'island_tree_02', { leaf: /leaves/, clumps: [260, 80], bark: [2400, 440], coats: { _red: RED, _pink: PINK }, bare: true });
  tall('umbrella', 'tree', 'jacaranda_tree', 'jacaranda_tree', { leaf: /leaves/, clumps: [320, 100], bark: [2400, 460], coats: { _pink: PINK, _red: RED } });
  for (const n of 'abc') tall(`fir_${n}`, 'fir', 'fir_sapling_medium', n, { leaf: /twig/, clumps: [300, 100], bark: [800, 150] });
  for (const n of 'abc') tall(`pine_${n}`, 'pine', 'pine_sapling_medium', n, { leaf: /twig/, clumps: [300, 100], bark: [1000, 170] });
}

// ---------------------------------------------------------------- writing
// 20 bytes a corner: position and flex as shorts, normal and picture layer as bytes (128 more for bark), root as bytes, place in the picture as half floats.
const half = new Uint16Array(1), toHalf = (v) => { const f = new Float32Array([v]), x = new Uint32Array(f.buffer)[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112; if (e <= 0) return s; return e > 30 ? s | 0x7bff : s | (e << 10) | ((x >>> 13) & 1023); };
const used = [...new Set(models.flatMap((m) => m.lods.flatMap((l) => l.tris.map((t) => t[0].layer))))].sort((a, b) => a - b), chunks = [], index = [];
let vertices = 0, corners = 0;
for (const m of models) {
  const scale = Math.max(m.r, m.h) * 1.15;
  m.entry = { name: m.name, group: m.group, kind: m.kind, r: +m.r.toFixed(3), h: +m.h.toFixed(3), trunk: +m.trunk.toFixed(3), scale: +scale.toFixed(4), picture: m.picture, lods: [] };
  for (const lod of m.lods) {
    const known = new Map(), first = corners, base = vertices, bytes = [];
    for (const t of lod.tris) for (const c of t) {
      const b = new DataView(new ArrayBuffer(20));
      c.p.forEach((v, k) => b.setInt16(k * 2, Math.max(-32767, Math.min(32767, Math.round((v / m.entry.scale) * 32767))), true));
      b.setInt16(6, Math.round(Math.max(0, Math.min(1, c.flex)) * 32767), true);
      c.n.forEach((v, k) => b.setInt8(8 + k, Math.round(Math.max(-1, Math.min(1, v)) * 127)));
      b.setUint8(11, used.indexOf(c.layer) + (c.wood ? 128 : 0));
      b.setUint16(12, toHalf(c.uv[0]), true); b.setUint16(14, toHalf(c.uv[1]), true);
      (c.root ?? [c.p[0], c.p[2]]).forEach((v, k) => b.setInt8(16 + k, Math.max(-127, Math.min(127, Math.round((v / m.entry.scale) * 127)))));
      const key = Buffer.from(b.buffer).toString('latin1');
      if (!known.has(key)) { known.set(key, vertices++ - base); bytes.push(Buffer.from(b.buffer)); }
      index.push(known.get(key)); corners++;
    }
    chunks.push(...bytes);
    m.entry.lods.push({ base, vertices: vertices - base, first, count: corners - first });
  }
}
writeFileSync(join(part(only), 'models.bin'), Buffer.concat([...chunks, Buffer.from(Uint16Array.from(index).buffer)]));
writeFileSync(join(part(only), 'models.json'), JSON.stringify({ vertices, layers: used.map((i) => layers[i].name), models: models.map((m) => m.entry) }));
const shrink = ({ data }) => {
  const out = Buffer.alloc(LAYER * LAYER * 4);
  for (let y = 0; y < LAYER; y++) for (let x = 0; x < LAYER; x++) { const s = [0, 0, 0, 0]; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = ((y * 2 + dy) * 1024 + x * 2 + dx) * 4; for (let k = 0; k < 4; k++) s[k] += data[i + k] / 4; } const o = (y * LAYER + x) * 4; for (let k = 0; k < 3; k++) out[o + k] = toByte(s[k]); out[o + 3] = Math.round(s[3] * 255); }
  return out;
};
writeFileSync(join(part(only), 'leaves.raw'), Buffer.concat(used.map((i) => shrink(layers[i]))));
writeFileSync(join(part(only), 'pictures.raw'), Buffer.concat(pictures.map((p) => { const out = Buffer.alloc(PICTURE * PICTURE * 4); for (let i = 0; i < p.length; i += 4) { for (let k = 0; k < 3; k++) out[i + k] = toByte(p[i + k]); out[i + 3] = Math.round(p[i + 3] * 255); } return out; })));

async function runAll() {
  const todo = [...JOBS];
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (todo.length) { const job = todo.pop(); await new Promise((done, fail) => spawn(process.execPath, ['--max-old-space-size=6000', process.argv[1], HOME, job], { stdio: 'inherit' }).on('exit', (code) => (code ? fail(new Error(`${job} failed`)) : done()))); }
  }));
}
/** Put the parts together: one list of corners, one of triangles, one stack of pictures. Pictures two parts share are kept once. */
function merge() {
  const all = { vertices: 0, layers: [], pictures: 0, models: [] }, corners = [], order = [], leaves = [], photos = [];
  let first = 0;
  for (const job of JOBS) {
    const j = JSON.parse(readFileSync(join(part(job), 'models.json'))), bin = readFileSync(join(part(job), 'models.bin')), raw = readFileSync(join(part(job), 'leaves.raw')), shots = readFileSync(join(part(job), 'pictures.raw')), one = LAYER * LAYER * 4;
    const to = j.layers.map((name, i) => { if (!all.layers.includes(name)) { all.layers.push(name); leaves.push(raw.subarray(i * one, (i + 1) * one)); } return all.layers.indexOf(name); });
    const body = Buffer.from(bin.subarray(0, j.vertices * 20));
    for (let i = 11; i < body.length; i += 20) body[i] = to[body[i] & 127] | (body[i] & 128);
    corners.push(body); order.push(bin.subarray(j.vertices * 20)); photos.push(shots);
    for (const m of j.models) all.models.push({ ...m, picture: m.picture + all.pictures, lods: m.lods.map((l) => ({ ...l, base: l.base + all.vertices, first: l.first + first })) });
    all.vertices += j.vertices; first += (bin.length - j.vertices * 20) / 2; all.pictures += j.models.length;
  }
  writeFileSync(join(OUT, 'models.bin'), Buffer.concat([...corners, ...order]));
  // The list is a module, so that maps can be laid out before a single model has arrived.
  writeFileSync(join(OUT, '..', 'src', 'maps', 'plant-list.js'), `// Written by tools/bake-plants.mjs.\nexport default ${JSON.stringify(all).replace(/\},\{"name"/g, '},\n{"name"')};\n`);
  const save = (list, size, count, name, quality) => { const raw = join(HOME, `${name}.raw`); writeFileSync(raw, Buffer.concat(list)); python(WRITE, raw, String(size), String(count), join(OUT, `${name}.avif`), String(quality)); };
  save(leaves, LAYER, leaves.length, 'leaves', 62);
  save(photos, PICTURE, all.pictures, 'pictures', 60);
  console.log(all.models.length, 'models', all.vertices, 'vertices', first / 3, 'triangles', all.layers.length, 'layers');
}
