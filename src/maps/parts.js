import { MAT } from '../engine/materials.js';
import { lerp, mul, rotY, translation } from '../engine/math.js';

// Architectural pieces shared by several catalog objects. All draw in local space.

export const COLORS = {
  stone: [0.52, 0.53, 0.60], darkStone: [0.30, 0.31, 0.37], paving: [0.52, 0.50, 0.50],
  wood: [0.42, 0.33, 0.27], roof: [0.25, 0.29, 0.46], plaster: [0.55, 0.52, 0.50], thatch: [0.52, 0.42, 0.25],
  paper: [1.0, 0.55, 0.22], fence: [0.42, 0.38, 0.72], red: [0.80, 0.20, 0.14], leaf: [0.24, 0.42, 0.36],
  bamboo: [0.36, 0.50, 0.30], bannerA: [0.72, 0.13, 0.10], bannerB: [0.20, 0.26, 0.58],
};
export const LAMP = [2.6, 1.25, 0.45], WINDOW = [2.0, 0.95, 0.36];

/** Cusped temple window in a +z wall: a glowing panel in a raised frame. */
export function arch({ mb, C }, x, y, z, w, h, dark) {
  const n = 14, outline = (k, dz) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI, spring = h * 0.55;
    return [x + Math.cos(a) * w * 0.5 * k, y + spring + Math.pow(Math.sin(a), 0.8) * (h - spring) * k, z + dz];
  });
  const inner = outline(1, 0.05), frame = outline(1.13, 0.12), front = outline(1, 0.12);
  mb.paint(dark ? MAT.WOOD : MAT.PAPER, dark ? [0.12, 0.11, 0.14] : C.paper);
  const mid = [x, y + h * 0.5, z + 0.05], up = [0, 0, 1];
  for (let i = 0; i < n; i++) mb.tri(mid, inner[i], inner[i + 1], up);
  mb.tri(mid, [x - w / 2, y, z + 0.05], [x + w / 2, y, z + 0.05], up);
  mb.tri(mid, [x + w / 2, y, z + 0.05], inner[0], up);
  mb.tri(mid, inner[n], [x - w / 2, y, z + 0.05], up);
  mb.paint(MAT.WOOD, C.wood);
  for (let i = 0; i < n; i++) mb.quad(front[i], frame[i], frame[i + 1], front[i + 1]);
  const jamb = h * 0.55;
  for (const s of [-1, 1]) mb.box(x + s * w * 0.533, y + jamb / 2, z + 0.07, w * 0.08, jamb, 0.14);
  mb.box(x, y, z + 0.1, w * 1.2, 0.12, 0.2);
  if (dark) {
    mb.paint(MAT.LACQUER, C.fence);
    mb.box(x, y + h * 0.45, z + 0.1, 0.1, h * 0.85, 0.08).box(x, y + h * 0.5, z + 0.1, w * 0.9, 0.1, 0.08);
  }
}

/** Sweeping gable roof with its ridge along x. */
export function gableRoof({ mb, C }, y, cz, hx, hz, rise, { mat = MAT.ROOF, color = C.roof, flare = 0.7, thick = 0.24, wall = C.plaster } = {}) {
  const seg = Math.max(10, Math.round(hx * 2.2));
  const curve = (u, v, drop) => y + rise * Math.pow(v, 1.35) + flare * Math.pow(Math.abs(u * 2 - 1), 7) * (1 - v * 0.6) - drop;
  for (const s of [1, -1]) {
    const slope = (drop) => (u, v) => [(u * 2 - 1) * hx, curve(u, v, drop), cz + s * hz * (1 - v)];
    mb.paint(mat, color).surface(seg, 10, slope(0), s < 0);
    mb.paint(MAT.WOOD, C.wood).surface(seg, 4, slope(thick), s > 0);
    mb.paint(mat === MAT.ROOF ? MAT.WOOD : mat, mat === MAT.ROOF ? C.wood : color);
    for (let i = 0; i < seg; i++) {
      const a = slope(0)(i / seg, 0), b = slope(0)((i + 1) / seg, 0);
      mb.quad([a[0], a[1] - thick, a[2]], [b[0], b[1] - thick, b[2]], b, a);
    }
  }
  const trim = mat === MAT.ROOF ? [MAT.STONE, C.stone] : [MAT.WOOD, C.wood];
  for (const e of [-1, 1]) {
    const u = e < 0 ? 0 : 1, x = e * hx, inset = x - e * Math.min(1.1, hx * 0.2);
    for (let i = 0; i < 8; i++) {
      const v0 = i / 8, v1 = (i + 1) / 8;
      mb.paint(MAT.PLASTER, wall).quad([inset, curve(0.5, v0, 0.2), cz - hz * (1 - v0)], [inset, curve(0.5, v0, 0.2), cz + hz * (1 - v0)],
        [inset, curve(0.5, v1, 0.2), cz + hz * (1 - v1)], [inset, curve(0.5, v1, 0.2), cz - hz * (1 - v1)]);
      mb.paint(...trim);
      for (const s of [-1, 1]) mb.beam([x, curve(u, v0, 0), cz + s * hz * (1 - v0)], [x, curve(u, v1, 0), cz + s * hz * (1 - v1)], thick * 0.66);
    }
  }
  mb.paint(...trim);
  const n = Math.max(6, Math.round(hx * 1.5)), top = (u) => [(u * 2 - 1) * hx, curve(u, 1, 0) + 0.1, cz];
  for (let i = 0; i < n; i++) mb.beam(top(i / n), top((i + 1) / n), thick);
  if (flare > 0.4) for (const e of [-1, 1]) mb.beam([e * hx, y + rise + 0.2, cz], [e * (hx + 0.5), y + rise + 1.3, cz], 0.26, 0.06);
}

/** Square roof with upturned corners. */
export function hipRoof({ mb, C }, x, y, z, half, rise, topScale = 0.12, { mat = MAT.ROOF, color = C.roof } = {}) {
  for (let side = 0; side < 4; side++) mb.at(mul(translation(x, y, z), rotY((side * Math.PI) / 2)), () => {
    const slope = (drop) => (u, v) => {
      const r = half * lerp(1, topScale, v), e = Math.abs(u * 2 - 1);
      return [(u * 2 - 1) * r, rise * Math.pow(v, 1.4) + 0.17 * half * Math.pow(e, 5) * (1 - v) - drop, r];
    };
    mb.paint(mat, color).surface(12, 6, slope(0));
    mb.paint(MAT.WOOD, C.wood).surface(12, 2, slope(0.18), true);
    for (let i = 0; i < 12; i++) {
      const a = slope(0)(i / 12, 0), b = slope(0)((i + 1) / 12, 0);
      mb.quad([a[0], a[1] - 0.18, a[2]], [b[0], b[1] - 0.18, b[2]], b, a);
    }
    mb.paint(MAT.STONE, C.stone);
    for (let i = 0; i < 6; i++) mb.beam(slope(-0.05)(1, i / 6), slope(-0.05)(1, (i + 1) / 6), half * 0.025 + 0.03);
  });
}

/** Cloth spec: a tall banner on the right of a pole at the local origin. */
export const bannerCloth = (h, color) => ({
  corner: [0.09, h - 0.14, 0], across: [0.8, 0, 0], down: [0, -h * 0.66, 0], nu: 6, nv: 15,
  pinned: (i, j) => j === 0 || (i === 0 && j % 3 === 0), sail: 1.5,
  paint: (u, v) => ((v > 0.14 && v < 0.29) || (v > 0.36 && v < 0.43) || v > 0.93 ? [0.95, 0.90, 0.82] : color),
});
/** Curtain split into panels, for walking through. */
export const curtainCloths = (x, y, z, width, drop, panels, color) => Array.from({ length: panels }, (_, k) => ({
  corner: [x - width / 2 + (k * width) / panels + 0.02, y, z], across: [width / panels - 0.04, 0, 0], down: [0, -drop, 0], nu: 6, nv: 9,
  pinned: (i, j) => j === 0, sail: 0.8,
  paint: (u, v) => (v > 0.88 || (v > 0.25 && v < 0.5) ? [0.92, 0.88, 0.80] : color),
}));
