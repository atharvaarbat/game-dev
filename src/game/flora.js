import { MAT } from '../engine/materials.js';
import { add, cross, lerp, normalize, scale } from '../engine/math.js';
import { LEAF } from '../engine/textures.js';

const BARK = [0.40, 0.31, 0.26];

const KINDS = {
  maple: { twig: LEAF.maple, leaf: [0.66, 0.19, 0.07], trunk: 0.42, spread: 0.85, rise: 0.55, depth: 3, cluster: 0.16, flat: 0.75, cards: 54 },
  oak: { twig: LEAF.broad, leaf: [0.21, 0.36, 0.14], trunk: 0.42, spread: 0.9, rise: 0.5, depth: 3, cluster: 0.17, flat: 0.75, cards: 54 },
  sakura: { twig: LEAF.blossom, leaf: [1.00, 0.68, 0.76], trunk: 0.34, spread: 1.05, rise: 0.38, depth: 3, cluster: 0.16, flat: 0.7, cards: 60, bark: [0.30, 0.22, 0.24] },
  willow: { leaf: [0.34, 0.46, 0.17], trunk: 0.5, spread: 0.8, rise: 0.5, depth: 2, cluster: 0.17, flat: 0.55, cards: 40, strands: 16 },
  dead: { leaf: [0, 0, 0], trunk: 0.4, spread: 0.95, rise: 0.4, depth: 3, bare: true, bark: [0.27, 0.24, 0.24] },
  fir: { leaf: [0.20, 0.31, 0.14], bark: [0.20, 0.17, 0.13] },
  pine: { twig: LEAF.pine, leaf: [0.14, 0.27, 0.13], trunk: 0.9, cluster: 0.2, flat: 0.28, cards: 60 },
};

/** Color of the leaves a tree drops, or null if it drops none. */
export const leafColor = (name) => (KINDS[name].bare || name === 'fir' || name === 'pine' ? null : KINDS[name].leaf);

/**
 * Clump of twigs around a dark core, lit as if the clump were a ball. Each twig is a photograph on a card that
 * grows out of the middle, so from any side some are seen flat and the outline is made of real leaves.
 */
function clump(mb, rand, c, r, kind, seed) {
  const { leaf, flat, cards, twig = LEAF.broad } = kind, n = Math.round(cards * 0.62);
  mb.paint(MAT.FOLIAGE, leaf.map((v) => v * 0.22), 0.04).blob(c, r * 0.46, r * flat * 0.42, r * 0.46, 0.6, seed, 7);
  for (let i = 0; i < n; i++) {
    // Evenly over the ball, a little less underneath.
    const h = 1 - 1.75 * ((i + 0.5) / n), a = i * 2.39996 + rand() * 0.8, w = Math.sqrt(Math.max(0, 1 - h * h)), d = [Math.cos(a) * w, h, Math.sin(a) * w];
    const len = r * (0.62 + rand() * 0.34), half = len * 0.5, root = add(c, [d[0] * r * 0.34, d[1] * r * flat * 0.34, d[2] * r * 0.34]);
    const out = normalize([d[0] + (rand() - 0.5) * 0.9, d[1] * flat + (rand() - 0.45) * 0.7, d[2] + (rand() - 0.5) * 0.9]);
    const side = normalize(cross(out, [rand() - 0.5, 0.6 + rand(), rand() - 0.5])), tip = add(root, scale(out, len)), at = (p, k) => add(p, scale(side, k * half));
    // Pale young leaves on top of the clump, dark old ones underneath; a few have turned.
    const tint = (0.66 + rand() * 0.42) * (0.78 + 0.34 * h), turned = rand() < 0.07 ? 1.3 : 1;
    mb.paint(MAT.FOLIAGE, [leaf[0] * tint * turned, leaf[1] * tint, leaf[2] * tint * (2 - turned)]);
    mb.card(twig, [at(root, -1), at(root, 1), at(tip, 1), at(tip, -1)], normalize([d[0], d[1] + 0.35, d[2]]), [0.03, 0.06 + rand() * 0.05]);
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

/** Trailing willow shoots: a curtain that sways more the lower it hangs. */
function strand(mb, rand, from, len, leaf) {
  const a = rand() * 6.283, side = [Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26], out = [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], n = Math.max(1, Math.round(len / 0.9));
  const at = (t, s) => add(add(from, [out[0] * Math.sin(t * 1.6), -len * t, out[2] * Math.sin(t * 1.6)]), scale(side, s)), sway = (t) => 0.05 + t * t * 0.30;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, tint = 0.7 + rand() * 0.45;
    mb.paint(MAT.FOLIAGE, leaf.map((x) => x * tint)).card(LEAF.willow, [at(t1, -1), at(t1, 1), at(t0, 1), at(t0, -1)], normalize([out[0], 0.8, out[2]]), [sway(t1), sway(t0)]);
  }
}

/**
 * Mountain conifer: rings of drooping boughs, wide at the skirt and narrowing to a spike.
 * Each bough is a ragged three-pointed fan, dark by the trunk and pale at the tips, so the
 * rings read as overlapping feathery layers.
 */
function boughs(mb, rand, x, y, z, h, leaf, detail) {
  const wide = h * (0.225 + rand() * 0.05), rings = Math.round(6 + h * 1.05 * (0.4 + 0.6 * detail));
  mb.paint(MAT.FOLIAGE, leaf.map((v) => v * 0.16)).at([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], () => mb.cylinder(wide * 0.34, 0.03, h * 0.12, h * 0.93, 7));
  const own = 0.72 + rand() * 0.6;          // neighbours differ, so trees stand apart in a dense forest
  const shade = (k) => { mb.color = leaf.map((v) => v * k * own); };
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), base = y + h * (0.16 + 0.80 * t ** 0.94), n = Math.max(3, Math.round((5 + 6 * (1 - t)) * (0.55 + 0.45 * detail)));
    const ring = wide * (1 - t) ** 0.88 * (0.86 + rand() * 0.28) + 0.16;
    for (let k = 0; k < n; k++) {
      const a = i * 2.4 + ((k + rand() * 0.6) / n) * 6.283, len = ring * (0.86 + rand() * 0.42), droop = len * (0.36 + rand() * 0.26), half = len * 0.40, lift = (rand() - 0.5) * 1.1;
      const dx = Math.cos(a), dz = Math.sin(a), tint = 0.72 + rand() * 0.5, up = normalize([dx, 0.75, dz]);
      // Point on the bough: `out` along it, `side` across. Rolled a little, so that some of its face always shows.
      const p = (out, side) => [x + dx * len * out - dz * half * side, base - droop * out ** 1.4 + half * side * lift, z + dz * len * out + dx * half * side];
      shade((0.62 + 0.75 * (ring / wide) * 0.6 + 0.25 * t) * tint);
      mb.card(LEAF.fir, [p(0.02, -1), p(0.02, 1), p(1.05, 1), p(1.05, -1)], up, [0.01 + 0.02 * t, 0.03 + 0.03 * t]);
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
