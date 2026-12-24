import { MAT } from '../engine/materials.js';
import { add, cross, lerp, normalize, scale } from '../engine/math.js';
import { LEAF } from '../engine/textures.js';

const BARK = [0.40, 0.31, 0.26];

/** The willow, the one tree still grown by hand: nobody has scanned one with such long hair. The rest are in maps/vegetation.js. */
const WILLOW = { leaf: [0.34, 0.46, 0.17], trunk: 0.5, spread: 0.8, rise: 0.5, depth: 2, cluster: 0.17, flat: 0.55, cards: 40, strands: 16 };

/** Color of the leaves a tree drops, or null if it drops none. */
const FALLING = { maple: [0.66, 0.19, 0.07], oak: [0.21, 0.36, 0.14], sakura: [1.00, 0.68, 0.76], willow: WILLOW.leaf };
export const leafColor = (kind) => FALLING[kind] ?? null;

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

/** Trailing willow shoots: a curtain that sways more the lower it hangs. */
function strand(mb, rand, from, len, leaf) {
  const a = rand() * 6.283, side = [Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26], out = [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], n = Math.max(1, Math.round(len / 0.9));
  const at = (t, s) => add(add(from, [out[0] * Math.sin(t * 1.6), -len * t, out[2] * Math.sin(t * 1.6)]), scale(side, s)), sway = (t) => 0.05 + t * t * 0.30;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, tint = 0.7 + rand() * 0.45;
    mb.paint(MAT.FOLIAGE, leaf.map((x) => x * tint)).card(LEAF.willow, [at(t1, -1), at(t1, 1), at(t0, 1), at(t0, -1)], normalize([out[0], 0.8, out[2]]), [sway(t1), sway(t0)]);
  }
}

/** Grow a willow `h` metres tall. Returns the canopy so leaves can fall from it. */
export function growWillow(mb, rand, x, y, z, h) {
  const kind = WILLOW, tips = [], wood = () => mb.paint(MAT.BARK, BARK);

  const limb = (from, dir, len, r, depth) => {
    let p = from, d = dir;
    const line = [from];
    for (let i = 0; i < 3; i++) {
      d = normalize(add(d, [(rand() - 0.5) * 0.45, (rand() - 0.3) * 0.25, (rand() - 0.5) * 0.45]));
      line.push(p = add(p, scale(d, len / 3)));
    }
    wood().sweep(line, [r * 1.04, r * 0.86, r * 0.72, r * 0.60], depth > 1 ? 9 : depth > 0 ? 6 : 4, { fine: depth > 1 ? 3 : 2, lump: depth > 1 ? 0.30 : 0, seed: from[0] + len });
    if (depth <= 0) { tips.push(p); return; }
    const n = depth === kind.depth ? 4 : 2 + (rand() < 0.45 ? 1 : 0), turn = rand() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * 6.283 + (rand() - 0.5) * 0.7;
      limb(p, normalize([Math.cos(a) * kind.spread + d[0] * 0.5, kind.rise + rand() * 0.35, Math.sin(a) * kind.spread + d[2] * 0.5]),
        len * (0.58 + rand() * 0.16), r * 0.56, depth - 1);
    }
  };

  // Flared roots.
  const r0 = 0.1 + h * 0.034;
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + rand() * 0.5, k = r0 * (2.0 + rand());
    // Each comes up out of the ground, humps, and runs into the trunk.
    const c = Math.cos(a), s = Math.sin(a), far = k * 1.35;
    wood().sweep([[x + c * far, y - 0.14, z + s * far], [x + c * k * 0.8, y + r0 * 0.18, z + s * k * 0.8], [x + c * r0 * 0.75, y + r0 * 0.85, z + s * r0 * 0.75], [x + c * r0 * 0.25, y + r0 * 2.6, z + s * r0 * 0.25]], [r0 * 0.12, r0 * 0.30, r0 * 0.46, r0 * 0.5], 6, { fine: 2, lump: 0.35, seed: a });
  }

  limb([x, y - 0.1, z], normalize([(rand() - 0.5) * 0.25, 1, (rand() - 0.5) * 0.25]), h * kind.trunk, r0, kind.depth);
  for (const t of tips) {
    clump(mb, rand, t, h * kind.cluster * (0.8 + rand() * 0.4), kind, rand() * 60);
    for (let i = 0; i < kind.strands; i++) {
      const a = rand() * 6.283, k = h * kind.cluster * (0.4 + rand() * 0.6), from = add(t, [Math.cos(a) * k, -0.1, Math.sin(a) * k]);
      strand(mb, rand, from, Math.min(1.4 + rand() * 1.8, from[1] - y - 0.35), kind.leaf);
    }
  }
  return { x, z, y: y + h * 0.75, r: h * 0.35, leaf: kind.leaf, sheds: 1 };
}
