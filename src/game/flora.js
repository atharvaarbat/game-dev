import { MAT } from '../engine/materials.js';
import { add, cross, lerp, normalize, scale } from '../engine/math.js';

const BARK = [0.40, 0.31, 0.26];

const KINDS = {
  maple: { leaf: [0.82, 0.30, 0.14], trunk: 0.42, spread: 0.85, rise: 0.55, depth: 3, cluster: 0.16, flat: 0.75, cards: 54 },
  oak: { leaf: [0.26, 0.46, 0.34], trunk: 0.42, spread: 0.9, rise: 0.5, depth: 3, cluster: 0.17, flat: 0.75, cards: 54 },
  sakura: { leaf: [1.05, 0.58, 0.72], trunk: 0.34, spread: 1.05, rise: 0.38, depth: 3, cluster: 0.16, flat: 0.7, cards: 60, bark: [0.30, 0.22, 0.24] },
  willow: { leaf: [0.38, 0.54, 0.30], trunk: 0.5, spread: 0.8, rise: 0.5, depth: 2, cluster: 0.17, flat: 0.55, cards: 40, strands: 16 },
  dead: { leaf: [0, 0, 0], trunk: 0.4, spread: 0.95, rise: 0.4, depth: 3, bare: true, bark: [0.27, 0.24, 0.24] },
  fir: { leaf: [0.20, 0.31, 0.14], bark: [0.20, 0.17, 0.13] },
  pine: { leaf: [0.17, 0.36, 0.30], trunk: 0.9, cluster: 0.2, flat: 0.28, cards: 60 },
};

/** Color of the leaves a tree drops, or null if it drops none. */
export const leafColor = (name) => (KINDS[name].bare || name === 'fir' || name === 'pine' ? null : KINDS[name].leaf);

/** Clump of leaf cards around a dark core, shaded as if the clump were a ball. */
function clump(mb, rand, c, r, kind, seed) {
  const { leaf, flat, cards } = kind;
  mb.paint(MAT.FOLIAGE, leaf.map((v) => v * 0.45), 0.04).blob(c, r * 0.6, r * flat * 0.6, r * 0.6, 0.6, seed, 7);
  for (let i = 0; i < cards * 2; i++) {
    const a = rand() * 6.283, h = rand() * 1.7 - 0.7, w = Math.sqrt(Math.max(0, 1 - Math.min(1, h * h)));
    const d = [Math.cos(a) * w, Math.min(h, 1), Math.sin(a) * w], k = r * (0.58 + rand() * 0.52);
    const p = add(c, [d[0] * k, d[1] * k * flat, d[2] * k]);
    const u = normalize(cross(d, [rand() - 0.5, rand() - 0.5, rand() - 0.5])), v = cross(d, u);
    const s = 0.10 + rand() * 0.11, n = normalize([d[0], d[1] + 0.35, d[2]]);
    // Pale young leaves on top of the clump, dark old ones underneath; a few have turned.
    const tint = (0.58 + rand() * 0.5) * (0.80 + 0.38 * Math.min(h, 1)), turned = rand() < 0.07 ? 1.35 : 1;
    mb.paint(MAT.FOLIAGE, [leaf[0] * tint * turned, leaf[1] * tint, leaf[2] * tint * (2 - turned)], 0.05 + rand() * 0.05);
    const at = (x, y) => add(p, add(scale(u, x * s * 1.15), scale(v, y * s * 0.62)));
    mb.tri(at(-1, 0), at(0, -1), at(1, 0), n);
    mb.tri(at(-1, 0), at(1, 0), at(0, 1), n);
  }
}

/** Low shrub at the current origin: a few overlapping clumps, in bloom if given a flower color. */
export function growBush(mb, rand, r, leaf, flower) {
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + rand(), k = i ? r * 0.42 : 0, s = r * (i ? 0.62 : 0.8), c = [Math.cos(a) * k, s * 0.55, Math.sin(a) * k];
    clump(mb, rand, c, s, { leaf, flat: 0.85, cards: 26 }, rand() * 60);
    if (flower) for (let j = 0; j < 12; j++) {
      const b = rand() * 6.283, h = rand() * 0.9, w = Math.sqrt(1 - h * h), t = 0.8 + rand() * 0.35;
      mb.paint(MAT.CLOTH, flower.map((v) => v * t), 0.05).blob(add(c, [Math.cos(b) * w * s * 1.05, h * s * 0.92, Math.sin(b) * w * s * 1.05]), 0.085, 0.06, 0.085, 0.3, j, 5);
    }
  }
}

/** Trailing willow strand: a ribbon that sways more the lower it hangs. */
function strand(mb, rand, from, len, leaf) {
  const a = rand() * 6.283, side = [Math.cos(a) * 0.075, 0, Math.sin(a) * 0.075], out = [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4];
  const n = 6, at = (t) => add(from, [out[0] * Math.sin(t * 1.6), -len * t, out[2] * Math.sin(t * 1.6)]);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, p = at(t0), q = at(t1), tint = 0.7 + rand() * 0.5;
    mb.paint(MAT.FOLIAGE, leaf.map((x) => x * tint));
    const v = (pt, s, t) => { mb.sway = 0.05 + t * t * 0.30; mb.vert(add(pt, scale(side, s)), normalize([out[0], 0.8, out[2]])); };
    v(p, -1, t0); v(p, 1, t0); v(q, 1, t1); v(p, -1, t0); v(q, 1, t1); v(q, -1, t1);
  }
}

/**
 * Mountain conifer: rings of drooping boughs, wide at the skirt and narrowing to a spike.
 * Each bough is a ragged three-pointed fan, dark by the trunk and pale at the tips, so the
 * rings read as overlapping feathery layers.
 */
function boughs(mb, rand, x, y, z, h, leaf, detail) {
  const wide = h * (0.225 + rand() * 0.05), rings = Math.round(6 + h * 1.05 * (0.4 + 0.6 * detail));
  mb.paint(MAT.FOLIAGE, leaf.map((v) => v * 0.30)).at([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], () => mb.cylinder(wide * 0.66, 0.03, h * 0.15, h * 0.95, 8));
  const own = 0.72 + rand() * 0.6;          // neighbours differ, so trees stand apart in a dense forest
  const shade = (k) => { mb.color = leaf.map((v) => v * k * own); };
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), base = y + h * (0.20 + 0.76 * t ** 0.94), n = Math.max(3, Math.round((5 + 5 * (1 - t)) * (0.55 + 0.45 * detail)));
    const ring = wide * (1 - t) ** 0.88 * (0.86 + rand() * 0.28) + 0.10;
    for (let k = 0; k < n; k++) {
      const a = i * 2.4 + ((k + rand() * 0.6) / n) * 6.283, len = ring * (0.78 + rand() * 0.42), droop = len * (0.42 + rand() * 0.24), half = Math.min(0.95, 3.4 / n);
      // Point on the fan: `out` 0..1 along the bough, `side` radians off its middle.
      const p = (out, side, lift = 0) => [x + Math.cos(a + side) * len * out, base - droop * out ** 1.4 + lift, z + Math.sin(a + side) * len * out];
      const tint = 0.72 + rand() * 0.5, up = normalize([Math.cos(a), 0.62, Math.sin(a)]);
      const pts = [[p(0.08, 0, 0.05), 0.40], [p(0.82, -half), 1.05], [p(0.68, -half * 0.45), 0.72], [p(1.04, 0, len * 0.05), 1.35], [p(0.68, half * 0.45), 0.72], [p(0.82, half), 1.05]];
      mb.sway = 0.02 + 0.03 * t;
      for (let j = 1; j < 5; j++) for (const q of [0, j, j + 1]) { shade(pts[q][1] * tint); mb.vert(pts[q][0], up); }
    }
  }
  mb.paint(MAT.FOLIAGE, leaf).beam([x, y + h * 0.9, z], [x, y + h * 1.03, z], 0.07, 0.015, 4);
}

/** Grow one tree. `detail` below 1 thins it out for distant forest. Returns the canopy so leaves can fall from it. */
export function growTree(mb, rand, x, y, z, h, name, detail = 1) {
  const kind = KINDS[name], bark = kind.bark ?? BARK, tips = [];
  const wood = () => mb.paint(MAT.BARK, bark);

  const limb = (from, dir, len, r, depth) => {
    let p = from, d = dir;
    for (let i = 0; i < 3; i++) {
      d = normalize(add(d, [(rand() - 0.5) * 0.45, (rand() - 0.3) * 0.25, (rand() - 0.5) * 0.45]));
      const q = add(p, scale(d, len / 3));
      wood().beam(p, q, r * lerp(1, 0.62, i / 3), r * lerp(1, 0.62, (i + 1) / 3), depth > 1 ? 7 : 5);
      p = q;
    }
    if (depth <= 0) { tips.push(p); return; }
    const n = depth === kind.depth ? 4 : 2 + (rand() < 0.45 ? 1 : 0), turn = rand() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * 6.283 + (rand() - 0.5) * 0.7;
      limb(p, normalize([Math.cos(a) * kind.spread + d[0] * 0.5, kind.rise + rand() * 0.35, Math.sin(a) * kind.spread + d[2] * 0.5]),
        len * (0.58 + rand() * 0.16), r * 0.56, depth - 1);
    }
  };

  if (name === 'fir') {
    const r = 0.06 + h * 0.017;
    wood().beam([x, y - 1, z], [x, y + h * 0.9, z], r, 0.03, 6);
    boughs(mb, rand, x, y, z, h, kind.leaf, detail);
    return { x, z, y: y + h * 0.5, r: h * 0.22, leaf: kind.leaf, sheds: 0 };
  }

  // Flared roots.
  const r0 = 0.1 + h * 0.034;
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + rand() * 0.5, k = r0 * (2.0 + rand());
    wood().beam([x + Math.cos(a) * k, y - 0.12, z + Math.sin(a) * k], [x, y + r0 * 2.2, z], r0 * 0.28, r0 * 0.62, 5);
  }

  if (name === 'pine') {
    // Crooked trunk with flat cloud-like pads, like a tended garden pine.
    const pts = [[x, y - 0.1, z]];
    for (let i = 1; i <= 6; i++) pts.push([x + Math.sin(i * 1.5 + x) * 0.35, y + (h * i) / 6.4, z + Math.cos(i * 1.8 + z) * 0.35]);
    for (let i = 0; i < 6; i++) wood().beam(pts[i], pts[i + 1], r0 * (1 - i / 7.5), r0 * (1 - (i + 1) / 7.5), 7);
    for (let i = 2; i <= 6; i++) {
      const pads = i === 6 ? 1 : 3, reach = (1 - i / 7.5) * h * 0.36;
      for (let k = 0; k < pads; k++) {
        const a = i * 1.1 + (k / pads) * 6.283, tip = pads === 1 ? add(pts[i], [0, 0.25, 0])
          : add(pts[i], [Math.cos(a) * reach, 0.1 + rand() * 0.3, Math.sin(a) * reach]);
        wood().beam(pts[i], tip, 0.09, 0.05, 5);
        clump(mb, rand, tip, h * lerp(0.19, 0.12, (i - 2) / 4), kind, rand() * 60);
        tips.push(tip);
      }
    }
  } else {
    limb([x, y - 0.1, z], normalize([(rand() - 0.5) * 0.25, 1, (rand() - 0.5) * 0.25]), h * kind.trunk, r0, kind.depth);
    if (!kind.bare) for (const t of tips) {
      // Many tips share space, so thin the clumps rather than bury them.
      if (tips.length > 16 && rand() > 16 / tips.length) continue;
      clump(mb, rand, t, h * kind.cluster * (0.8 + rand() * 0.4), kind, rand() * 60);
      if (kind.strands) for (let i = 0; i < kind.strands; i++) {
        const a = rand() * 6.283, k = h * kind.cluster * (0.4 + rand() * 0.6), from = add(t, [Math.cos(a) * k, -0.1, Math.sin(a) * k]);
        strand(mb, rand, from, Math.min(1.4 + rand() * 1.8, from[1] - y - 0.35), kind.leaf);
      }
    }
  }
  return { x, z, y: y + h * 0.75, r: h * 0.35, leaf: kind.leaf, sheds: name === 'pine' || kind.bare ? 0 : name === 'sakura' ? 2.2 : 1 };
}
