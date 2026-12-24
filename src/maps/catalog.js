import { LEAF } from '../engine/textures.js';
import { MAT } from '../engine/materials.js';
import { mul, rotX, rotY, rotZ, translation } from '../engine/math.js';
import { growWillow, leafColor } from '../game/flora.js';
import { chooseBush, chooseTree } from './vegetation.js';
import { LAMP, WINDOW, arch, bannerCloth, bar, barrel, boulder, bracket, curtainCloths, gableRoof, hipRoof, railing, spray, strawRope } from './parts.js';

/**
 * Everything a map can contain. Each entry:
 *   size(o)      footprint [width, depth] in metres, used to keep things apart
 *   build(k, o)  draws it. `k` works in local space: origin on the ground, front to +z.
 *   level        terrain under it is flattened
 *   open         can be walked through (gates, bridges, things without a wide collider)
 *   fixed        scatter does not spin it
 *   water        may stand in water
 *   group        heading in the editor
 *
 * Never let two differently painted faces share a plane: they flicker. tests/flicker.test.js
 * looks for that in every entry.
 *
 * k: mb, C (palette), rand, ground(x, z), solid(box + collider), block(collider),
 *    post(round collider), rail(solid along a line), light, fire, rope, cloth, prop, canopy.
 */
const range = (n) => Array.from({ length: n }, (_, i) => i);
const box = (s) => [s, s];
const tint = (c, k) => c.map((v) => v * k);
const IRON = [0.30, 0.31, 0.35], BRASS = [0.72, 0.56, 0.28], STRAW = [0.66, 0.54, 0.32];

/** Round fruit or sacks heaped in a shallow basket. */
function basket(mb, rand, x, y, z, r, color) {
  mb.paint(MAT.STRAW, STRAW).at(translation(x, y, z), () => mb.lathe([[r * 0.7, 0], [r, r * 0.55], [r * 1.06, r * 0.6], [r * 0.9, r * 0.55], [r * 0.6, r * 0.2], [0, r * 0.2]], 10));
  for (const i of range(7)) {
    const a = i * 1.05, k = i === 6 ? 0 : r * 0.55, s = r * 0.33;
    mb.paint(MAT.CLOTH, tint(color, 0.8 + rand() * 0.4)).blob([x + Math.cos(a) * k, y + r * (i === 6 ? 0.92 : 0.66), z + Math.sin(a) * k], s, s * 0.9, s, 0.15, i, 6);
  }
}

export const CATALOG = {
  // ------------------------------------------------------------ buildings
  hall: {
    group: 'Buildings', level: true, fixed: true, size: (o) => [(o.w ?? 30) + 2.6, 9.8],
    /** w: width. dark: index of an unlit window. */
    build(k, { w = 30, dark = -1 }) {
      const { mb, C } = k, z0 = -3.5, z1 = 3.5, floor = 0.5, top = 3.9;
      mb.paint(MAT.MASONRY, C.darkStone);
      k.solid(0, floor / 2, 0.5, w + 2.4, floor, 9.4);
      k.solid(0, 0.13, 5.45, 5, 0.26, 0.7);
      mb.paint(MAT.PLASTER, C.plaster);
      k.solid(0, (floor + top) / 2, 0, w, top - floor, z1 - z0);
      const bays = Math.max(2, Math.round(w / 7.5) * 2), step = w / bays;
      // Boarded dado, a beam with brackets under the eave, and a rail round the terrace.
      mb.paint(MAT.PLANKS, tint(C.wood, 1.1)).box(0, floor + 0.44, 0, w + 0.06, 0.64, z1 * 2 + 0.05);
      mb.paint(MAT.LACQUER, C.red);
      for (const i of range(bays + 1)) bracket(mb, [-w / 2 + i * step, top - 0.12, z1 + 0.42], [0, 0, 1], 0.55);
      for (const s of [-1, 1]) {
        const n = Math.max(1, Math.round((w / 2 - 2.1) / 1.9)), from = 3.3, to = w / 2 + 1.05;
        railing(k, range(n + 1).map((i) => [s * (from + ((to - from) * i) / n), floor, 5.05]));
        k.rail([s * (from - 0.08), 5.05], [s * (to + 0.08), 5.05], floor - 0.1, floor + 1.0, 0.2);
      }
      for (const s of [-1, 1]) {
        // Bronze water jars either side of the steps.
        mb.paint(MAT.METAL, [0.34, 0.42, 0.36]).at(translation(s * 3.0, 0, 5.75), () => mb.lathe([[0.2, 0], [0.24, 0.08], [0.38, 0.4], [0.33, 0.66], [0.38, 0.72], [0.3, 0.72], [0.28, 0.62], [0, 0.62]], 12));
        k.post(s * 3.0, 5.75, 0.39, -1, 0.72);
      }
      for (const i of range(bays + 1)) {
        const x = -w / 2 + i * step;
        mb.paint(MAT.STONE, C.stone);
        k.solid(x, (floor + top) / 2 - 0.02, z1 + 0.18, 0.55, top - floor, 0.6);
        k.solid(x, floor + 0.2, z1 + 0.25, 0.8, 0.4, 0.8);
      }
      for (const i of range(bays)) {
        const x = -w / 2 + (i + 0.5) * step, door = i === bays / 2 || i === bays / 2 - 1;
        arch(k, x, floor + (door ? 0.02 : 0.45), z1, door ? 2.3 : 1.9, door ? 3.0 : 2.45, i === dark);
        if (i !== dark) k.light([x, 1.7, z1 + 1.7], 7.5, WINDOW, 0.08);
        if (door) curtainCloths(x, 2.95, z1 + 0.55, 2.2, 1.0, 3, C.bannerB).forEach(k.cloth);
      }
      mb.paint(MAT.WOOD, C.wood).box(0, top - 0.1, z1 + 0.22, w + 0.6, 0.3, 0.3).box(0, floor + 0.12, z1 + 0.08, w, 0.24, 0.2);
      mb.at(mul(translation(w / 2, 0, 0), rotY(Math.PI / 2)), () => arch(k, 0, 1.0, 0, 2.2, 2.4, false));
      k.block(w / 2 + 0.1, 2.2, 0, 0.24, 2.6, 2.6);
      k.block(0, 1.7, z1 + 0.1, w, 2.4, 0.24);
      k.light([w / 2 + 1.6, 1.8, 0], 7, WINDOW, 0.08);
      gableRoof(k, top - 0.05, 0, w / 2 + 1.1, 4.25, 3.7);
    },
  },
  house: {
    group: 'Buildings', level: true, fixed: true, size: (o) => [(o.w ?? 6) + 1.6, (o.d ?? 5) + 1.8],
    /** roof: 'thatch' | 'tile'. lit: windows glow. */
    build(k, { w = 6, d = 5, roof = 'thatch', lit = true }) {
      const { mb, C } = k, h = 2.7, z = d / 2;
      mb.paint(MAT.MASONRY, C.darkStone);
      k.solid(0, 0.1, 0.25, w + 0.6, 0.3, d + 1.1);
      mb.paint(MAT.PLASTER, C.plaster);
      k.solid(0, 0.25 + h / 2, 0, w, h, d);
      // Boards up to waist height, then clay plaster in a timber frame.
      mb.paint(MAT.PLANKS, tint(C.wood, 1.05)).box(0, 0.87, 0, w + 0.07, 0.86, d + 0.07);
      mb.paint(MAT.WOOD, C.wood);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.solid((sx * w) / 2, 0.23 + h / 2, sz * z, 0.24, h, 0.24);
      for (const s of [-1, 1]) {
        for (const y of [0.4, 1.35, 2.75]) mb.box(0, y, s * (z + 0.03), w - 0.1, 0.14, 0.1).box(s * (w / 2 + 0.03), y, 0, 0.1, 0.14, d - 0.1);
        for (const x of [-0.17, 0.33]) mb.box(x * w * (s < 0 ? -1 : 1), 2.05, s * (z + 0.02), 0.12, 1.3, 0.1);
        mb.box(s * (w / 2 + 0.02), 2.05, -d * 0.28, 0.1, 1.3, 0.12);
      }
      // Sliding door with a short curtain, a lattice window each side, one on the gable.
      const pane = (x, y, pw, ph) => {
        mb.paint(lit ? MAT.PAPER : MAT.WOOD, lit ? C.paper : [0.13, 0.12, 0.14]).box(x, y, z + 0.055, pw, ph, 0.11);
        mb.paint(MAT.WOOD, C.wood).box(x, y + ph / 2, z + 0.08, pw + 0.2, 0.1, 0.12).box(x, y - ph / 2, z + 0.08, pw + 0.2, 0.1, 0.12);
      };
      const door = w * 0.12;
      // Raised veranda along the front, open at the door, with a step stone to leave shoes on.
      const deck = (x0, x1) => {
        if (x1 - x0 < 0.5) return;
        mb.paint(MAT.PLANKS, tint(C.wood, 1.3)).box((x0 + x1) / 2, 0.40, z + 0.42, x1 - x0, 0.08, 0.68);
        mb.paint(MAT.WOOD, C.wood);
        for (const x of [x0 + 0.12, x1 - 0.12]) { mb.box(x, 0.30, z + 0.66, 0.12, 0.13, 0.12).box(x, 1.55, z + 0.66, 0.11, 2.22, 0.11); k.post(x, z + 0.66, 0.08, 0, 2.66); }
        k.block((x0 + x1) / 2, 0.33, z + 0.42, x1 - x0, 0.22, 0.68);
      };
      deck(-w / 2 - 0.05, door - 0.95);
      deck(door + 0.95, w / 2 + 0.05);
      boulder(mb.paint(MAT.STONE, C.stone), k.rand, [door, 0.10, z + 0.92], 0.62, 0.16, 0.34, 9);
      k.block(door, 0.08, z + 0.92, 1.1, 0.30, 0.56);
      // Things hung to dry under the eave: persimmons, radishes, or a straw coat and hat.
      const hung = Math.floor(k.rand() * 3), hx = -w * 0.3;
      mb.paint(MAT.THATCH, STRAW);
      if (hung < 2) k.block(hx, 2.1, z + 0.62, w * 0.26 + 0.16, 0.9, 0.16); else k.block(w * 0.42, 1.8, z + 0.18, 0.6, 1.2, 0.3);
      if (hung < 2) for (const i of range(5)) {
        const x = hx - w * 0.13 + i * w * 0.065;
        mb.paint(MAT.THATCH, STRAW).beam([x, 2.62, z + 0.62], [x, 1.72, z + 0.62], 0.014, 0.014, 4);
        for (const j of range(hung ? 3 : 5)) {
          if (hung) mb.paint(MAT.CLOTH, [0.88, 0.86, 0.78]).beam([x, 2.40 - j * 0.26, z + 0.62], [x + 0.03, 2.16 - j * 0.26, z + 0.64], 0.055, 0.015, 6);
          else mb.paint(MAT.CLOTH, tint([0.92, 0.42, 0.12], 0.8 + k.rand() * 0.4)).blob([x, 2.46 - j * 0.17, z + 0.62], 0.075, 0.07, 0.075, 0.1, i + j, 6);
        }
      }
      else {
        mb.paint(MAT.THATCH, STRAW).at(translation(w * 0.42, 1.32, z + 0.16), () => mb.lathe([[0.34, 0], [0.30, 0.45], [0.14, 0.85], [0, 0.9]], 9, 0.45));
        mb.paint(MAT.STRAW, [0.80, 0.66, 0.38]).at(mul(translation(w * 0.42, 2.34, z + 0.14), rotX(1.25)), () => mb.lathe([[0.3, 0], [0.16, 0.13], [0, 0.2]], 12));
      }
      pane(door, 1.25, 1.5, 1.9);
      k.block(door, 2.2, z + 0.09, 1.7, 0.12, 0.16);
      pane(-w * 0.3, 1.75, w * 0.24, 0.9);
      mb.paint(MAT.WOOD, tint(C.wood, 0.8));
      for (const i of range(7)) mb.box(-w * 0.3 + (i / 6 - 0.5) * w * 0.23, 1.75, z + 0.155, 0.045, 0.84, 0.045);
      mb.paint(MAT.PLANKS, C.wood).box(-w * 0.3 - w * 0.17, 1.75, z + 0.115, w * 0.09, 0.95, 0.05);
      mb.paint(lit ? MAT.PAPER : MAT.WOOD, lit ? C.paper : [0.13, 0.12, 0.14]).box(w / 2 + 0.055, 1.75, 0, 0.11, 0.9, d * 0.36);
      if (lit) {
        k.light([door, 1.5, z + 1.3], 7, WINDOW, 0.08);
        k.light([w / 2 + 1.2, 1.7, 0], 5.5, WINDOW.map((c) => c * 0.7), 0.08);
      }
      curtainCloths(door, 2.24, z + 0.16, 1.5, 0.7, 2, k.rand() < 0.5 ? C.bannerB : C.bannerA).forEach(k.cloth);
      if (roof === 'thatch') gableRoof(k, h + 0.12, 0, w / 2 + 0.75, z + 0.85, d * 0.62, { mat: MAT.THATCH, color: C.thatch, flare: 0.1, thick: 0.42 });
      else gableRoof(k, h + 0.12, 0, w / 2 + 0.7, z + 0.8, d * 0.42, { flare: 0.3 });
    },
  },
  pagoda: {
    group: 'Buildings', level: true, fixed: true, size: () => box(8.4),
    /** floors: number of storeys. */
    build(k, { floors = 3 }) {
      const { mb, C } = k;
      mb.paint(MAT.MASONRY, C.darkStone);
      k.solid(0, 0.3, 0, 8, 0.6, 8);
      mb.paint(MAT.MASONRY, C.stone);
      k.solid(0, 0.15, 4.25, 2.2, 0.3, 0.6);
      let y = 0.6;
      for (const i of range(floors)) {
        const half = 2.6 - i * 0.55 * (3 / Math.max(3, floors)), h = 2.6 - i * 0.3 * (3 / Math.max(3, floors));
        mb.paint(MAT.PLASTER, C.plaster).box(0, y + h / 2, 0, half * 2, h, half * 2);
        if (i === 0) k.block(0, 3, 0, half * 2 + 0.24, 6, half * 2 + 0.24);
        mb.paint(MAT.LACQUER, C.red);
        for (const a of [-1, -0.33, 0.33, 1]) mb.box(a * half, y + h / 2 - 0.02, half, 0.24, h, 0.24).box(half, y + h / 2 - 0.02, a * half, 0.24, h, 0.24);
        mb.box(0, y + h - 0.2, 0, half * 2 + 0.4, 0.25, half * 2 + 0.4);
        if (i === 0) k.block(0, y + h - 0.17, 0, half * 2 + 1.4, 0.54, half * 2 + 1.4);
        for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          mb.paint(MAT.LACQUER, tint(C.red, 0.85));
          for (const a of [-0.92, 0, 0.92]) bracket(mb, [dx * (half + 0.07) + dz * a * half, y + h - 0.02, dz * (half + 0.07) + dx * a * half], [dx, 0, dz], 0.62);
          if (i) {
            const e = half + 0.52, at = (t) => [dx * e + dz * t * e, y + 0.02, dz * e + dx * t * e];
            mb.paint(MAT.PLANKS, C.wood).box(dx * (half + 0.3), y + 0.02, dz * (half + 0.3), dx ? 0.6 : e * 2 + 0.1, 0.08, dz ? 0.6 : (half + 0.0) * 2);
            railing(k, [-1, -0.33, 0.33, 1].map(at), { h: 0.6, cap: false });
          }
        }
        mb.paint(MAT.PAPER, C.paper).box(0, y + h * 0.45, half + 0.03, half * 0.55, h * 0.5, 0.08).box(half + 0.03, y + h * 0.45, 0, 0.08, h * 0.5, half * 0.55);
        hipRoof(k, 0, y + h - 0.05, 0, half + 1.5, 1.25, 0.45, { bells: true });
        y += h + 0.75;
      }
      hipRoof(k, 0, y - 0.35, 0, 2.0, 1.4, 0.04, { bells: true });
      mb.paint(MAT.METAL, [0.8, 0.65, 0.35]).beam([0, y + 0.7, 0], [0, y + 3.2, 0], 0.12, 0.03);
      for (const i of range(4)) mb.at(translation(0, y + 1.3 + i * 0.4, 0), () => mb.cylinder(0.32 - i * 0.05, 0.32 - i * 0.05, 0, 0.08));
      k.light([1, 2, 4.2], 8, LAMP);
      k.light([4.2, 2, 0], 8, LAMP);
    },
  },
  shrine: {
    group: 'Buildings', level: true, fixed: true, size: () => [5, 6],
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.MASONRY, C.darkStone);
      k.solid(0, 0.2, 0, 4.4, 0.6, 4.4);
      k.solid(0, 0.1, 2.5, 1.8, 0.3, 0.8);
      mb.paint(MAT.WOOD, C.wood);
      k.solid(0, 1.6, -0.3, 2.6, 2.3, 2.4);
      mb.paint(MAT.PAPER, C.paper).box(0, 1.5, 0.92, 1.5, 1.5, 0.08);
      mb.paint(MAT.LACQUER, C.red);
      for (const s of [-1, 1]) k.solid(s * 1.5, 1.6, 1.7, 0.2, 2.3, 0.2);
      mb.box(0, 2.65, 1.7, 3.6, 0.24, 0.24);
      for (const s of [-1, 1]) {
        mb.box(s * 1.36, 1.6, -0.3, 0.14, 2.28, 2.5);
        bracket(mb, [s * 1.5, 2.6, 1.84], [0, 0, 1], 0.5);
        railing(k, [[s * 2.05, 0.5, 1.95], [s * 2.05, 0.5, 0.6], [s * 2.05, 0.5, -0.75], [s * 2.05, 0.5, -2.05]], { h: 0.62 });
        mb.paint(MAT.LACQUER, C.red);
        k.rail([s * 2.05, -2.13], [s * 2.05, 2.03], 0.4, 1.4, 0.2);
        k.block(s * 1.36, 1.6, -0.3, 0.14, 2.28, 2.5);
      }
      strawRope(mb, [-1.42, 2.62, 1.86], [1.42, 2.62, 1.86], { sag: 0.12, r: 0.11 });
      // Slatted offering box, and the bell with its long cord.
      mb.paint(MAT.PLANKS, tint(C.wood, 1.2)).box(0, 0.74, 1.32, 1.15, 0.46, 0.44);
      k.block(0, 0.75, 1.32, 1.15, 0.52, 0.44);
      k.block(0, 1.5, 0.92, 1.5, 1.5, 0.1);
      mb.paint(MAT.WOOD, tint(C.wood, 0.7));
      for (const i of range(7)) mb.box(-0.48 + i * 0.16, 0.985, 1.32, 0.06, 0.05, 0.42);
      mb.paint(MAT.METAL, BRASS).blob([0, 2.32, 1.42], 0.14, 0.14, 0.14, 0, 0, 9);
      mb.paint(MAT.CLOTH, C.bannerA).beam([0, 2.2, 1.44], [0.03, 1.12, 1.5], 0.045, 0.06, 6);
      k.post(0.02, 1.47, 0.07, 1.1, 2.4);
      hipRoof(k, 0, 2.75, 0.2, 2.7, 1.9, 0.05, { bells: true });
      k.light([0, 1.6, 2.4], 9, [2.6, 1.2, 0.45]);
    },
  },
  tower: {
    group: 'Buildings', level: true, size: () => box(3.4),
    /** h: platform height. */
    build(k, { h = 5 }) {
      const { mb, C } = k;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        mb.paint(MAT.WOOD, C.wood).beam([sx * 1.45, -0.2, sz * 1.45], [sx * 1.1, h + 2.2, sz * 1.1], 0.16, 0.13, 6);
        k.post(sx * 1.4, sz * 1.4, 0.2, -1, h);
      }
      for (const y of [h * 0.35, h * 0.68]) for (const s of [-1, 1]) {
        mb.beam([-1.35, y, s * 1.3], [1.35, y + 0.9, s * 1.25], 0.07).beam([s * 1.3, y, -1.35], [s * 1.25, y + 0.9, 1.35], 0.07);
        for (const i of range(5)) { const t = (i + 0.5) / 5, at = -1.35 + 2.7 * t; k.block(at, y + 0.9 * t, s * 1.28, 0.56, 0.32, 0.18); k.block(s * 1.28, y + 0.9 * t, at, 0.18, 0.32, 0.56); }
      }
      mb.paint(MAT.PLANKS, C.wood).box(0, h, 0, 3.4, 0.18, 3.4);
      for (const s of [-1, 1]) mb.box(0, h + 0.50, s * 1.6, 3.3, 0.7, 0.08).box(s * 1.6, h + 0.50, 0, 0.08, 0.7, 3.12);
      mb.paint(MAT.WOOD, tint(C.wood, 0.85));
      for (const s of [-1, 1]) {
        bar(mb, [-1.72, h + 0.89, s * 1.6], [1.72, h + 0.89, s * 1.6], 0.14, 0.09); bar(mb, [s * 1.6, h + 0.90, -1.72], [s * 1.6, h + 0.90, 1.72], 0.13, 0.09);
        for (const x of [-1.1, 0, 1.1]) bar(mb, [x, h - 0.17, -1.85], [x, h - 0.17, 1.85], 0.12, 0.15);
        // Stone footings, lashings where the braces cross, and an alarm bell.
        for (const sz of [-1, 1]) {
          boulder(mb.paint(MAT.STONE, C.stone), k.rand, [s * 1.46, 0.05, sz * 1.46], 0.42, 0.26, 0.42, 8);
          k.post(s * 1.46, sz * 1.46, 0.4, -1, 0.27);
          mb.paint(MAT.THATCH, STRAW);
          for (const y of [h * 0.35 + 0.04, h * 0.68 + 0.04]) { const t = 1.45 - ((y + 0.2) / (h + 2.4)) * 0.35; mb.at(translation(s * t, y, sz * t), () => mb.cylinder(0.185, 0.185, -0.11, 0.11, 8)); }
          mb.paint(MAT.WOOD, tint(C.wood, 0.85));
        }
      }
      mb.paint(MAT.METAL, [0.40, 0.46, 0.38]).at(translation(0.75, h + 1.32, 0.75), () => mb.lathe([[0.2, 0], [0.17, 0.08], [0.15, 0.3], [0.05, 0.4], [0, 0.42]], 10)).beam([0.75, h + 1.7, 0.75], [0.75, h + 2.2, 0.75], 0.015, 0.015, 4);
      for (const i of range(Math.round(h / 0.4))) mb.box(0.4, 0.3 + i * 0.4, 1.62, 0.6, 0.07, 0.07);
      for (const x of [0.1, 0.7]) mb.box(x, h / 2, 1.62, 0.07, h, 0.07);
      k.block(0.4, h / 2, 1.62, 0.68, h, 0.12);
      hipRoof(k, 0, h + 2.1, 0, 2.3, 1.2, 0.05);
      mb.paint(MAT.PAPER, C.paper).at(translation(0, h + 1.35, 0), () => mb.hooped([[0.16, -0.3], [0.21, -0.18], [0.21, 0.18], [0.16, 0.3]]));
      k.light([0, h + 1.3, 0], 11, LAMP.map((c) => c * 1.4));
      k.light([1.9, 2.2, 1.9], 5, LAMP.map((c) => c * 0.5));
    },
  },
  stall: {
    group: 'Buildings', fixed: true, size: () => [3.4, 2.6],
    build(k, { color }) {
      const { mb, C } = k, stripe = color ?? (k.rand() < 0.5 ? C.bannerA : C.bannerB);
      mb.paint(MAT.WOOD, C.wood);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { mb.box(sx * 1.45, 1.15, sz * 0.95, 0.1, 2.3 + (sz < 0 ? 0.5 : 0), 0.1); k.post(sx * 1.45, sz * 0.95, 0.1, -1, 2.3); }
      mb.paint(MAT.PLANKS, tint(C.wood, 1.25));
      k.solid(0, 0.45, 0.6, 2.8, 0.9, 0.7);
      mb.box(0, 0.94, 0.6, 3.06, 0.08, 0.9);
      mb.box(0, 1.05, -1.0, 2.8, 0.06, 0.42).box(0, 1.65, -1.0, 2.8, 0.06, 0.36);        // shelves at the back
      k.block(0, 0.6, 0.6, 3.06, 0.76, 0.9); k.block(0, 1.6, -1.0, 2.8, 1.1, 0.44);
      k.post(-1.0, -0.45, 0.32, -1, 0.68);
      mb.paint(MAT.WOOD, C.wood);
      bar(mb, [-1.62, 2.24, 0.95], [1.62, 2.24, 0.95], 0.09); bar(mb, [-1.62, 2.72, -0.95], [1.62, 2.72, -0.95], 0.09);
      for (const s of [-1, 1]) bar(mb, [s * 1.45, 2.2, 1.0], [s * 1.45, 2.74, -1.0], 0.08);
      for (const i of range(8)) {
        const x = -1.6 + i * 0.4;
        mb.paint(MAT.CLOTH, i % 2 ? stripe : [0.86, 0.82, 0.74]).quad([x, 2.28, 1.35], [x + 0.4, 2.28, 1.35], [x + 0.4, 2.85, -1.15], [x, 2.85, -1.15]);
        mb.quad([x, 2.05, 1.38], [x + 0.4, 2.05, 1.38], [x + 0.4, 2.28, 1.35], [x, 2.28, 1.35]);
      }
      k.block(0, 2.45, 0.14, 3.3, 0.82, 2.58);                                          // awning, for his head
      // Goods: heaped baskets on the counter, pots on the shelves, dried fish on a line, stores underneath.
      const wares = [[0.92, 0.42, 0.14], [0.50, 0.62, 0.22], [0.88, 0.70, 0.26], [0.72, 0.16, 0.14], [0.60, 0.36, 0.52]], first = Math.floor(k.rand() * 5);
      for (const i of range(5)) basket(mb, k.rand, -1.16 + i * 0.58, 0.98, 0.70 + (i % 2) * 0.1, 0.24, wares[(first + i) % 5]);
      for (const y of [1.08, 1.68]) for (const i of range(7)) {
        const x = -1.2 + i * 0.4 + k.rand() * 0.08, s = 0.8 + k.rand() * 0.5;
        mb.paint(MAT.CERAMIC, [[0.60, 0.34, 0.24], [0.30, 0.36, 0.42], [0.72, 0.68, 0.58]][Math.floor(k.rand() * 3)]).at(translation(x, y, -1.0), () => mb.turned([[0.07 * s, 0], [0.13 * s, 0.12 * s], [0.06 * s, 0.25 * s], [0.08 * s, 0.29 * s], [0, 0.28 * s]]));
      }
      for (const i of range(6)) mb.paint(MAT.SKIN, [0.42, 0.36, 0.29]).at(mul(translation(-1.2 + i * 0.22, 2.12, 0.95), rotZ(0.1)), () => mb.turned([[0.05, -0.34], [0.012, -0.27], [0.05, -0.14], [0.012, 0], [0, 0.06]], 10, 0.4));
      mb.at(translation(-1.0, 0, -0.45), () => barrel(mb, 0.27, 0.68, { fill: [0.42, 0.30, 0.16] }));
      for (const i of range(2)) { mb.paint(MAT.THATCH, STRAW).blob([0.55 + i * 0.6, 0.27, -0.55], 0.33, 0.29, 0.27, 0.25, i + first, 9); k.post(0.55 + i * 0.6, -0.55, 0.31, -1, 0.55); }
      k.rope({ a: [1.1, 2.4, 1.1], lanterns: [0] });
    },
  },

  // ------------------------------------------------------------ structures
  gate: {
    group: 'Structures', open: true, level: true, size: () => [5, 1.6],
    build(k) {
      const { mb, C } = k;
      for (const s of [-1, 1]) {
        mb.paint(MAT.WOOD, C.wood).box(s * 1.8, 1.6, 0, 0.36, 3.4, 0.36);
        mb.paint(MAT.STONE, C.darkStone).box(s * 1.8, 0.12, 0, 0.7, 0.4, 0.7);
        k.block(s * 1.8, 0.12, 0, 0.7, 0.4, 0.7); k.block(s * 1.8, 1.6, 0, 0.42, 3.4, 0.42); k.block(s * 1.8, 1.05, -0.36, 0.2, 2.1, 0.74);
        k.rope({ a: [s * 1.15, 2.72, 0.05], lanterns: [0] });
      }
      mb.paint(MAT.WOOD, C.wood).box(0, 2.85, 0, 4.6, 0.26, 0.24).box(0, 3.25, 0, 4.2, 0.18, 0.2);
      k.block(0, 3.02, 0.04, 4.6, 0.6, 0.36);
      for (const s of [-1, 1]) k.block(s * 1.8, 2.95, 0, 0.4, 0.5, 1.4);
      for (const s of [-1, 1]) {
        mb.box(s * 1.8, 1.05, -0.62, 0.2, 2.1, 0.2);                                         // rear stays
        for (const y of [0.75, 1.85]) bar(mb, [s * 1.8, y, 0], [s * 1.8, y, -0.7], 0.1, 0.13);
        for (const z of [-0.16, 0.16]) bracket(mb, [s * 1.8, 3.12, z], [0, 0, Math.sign(z)], 0.6);
        mb.paint(MAT.METAL, IRON).box(s * 1.8, 0.62, 0, 0.42, 0.14, 0.42).box(s * 1.8, 2.45, 0, 0.42, 0.10, 0.42).paint(MAT.WOOD, C.wood);
      }
      // Name board with brush strokes.
      mb.paint(MAT.PLANKS, tint(C.wood, 0.7)).box(0, 3.05, 0.17, 1.3, 0.52, 0.07);
      mb.paint(MAT.CLOTH, [0.92, 0.80, 0.50]);
      for (const x of [-0.36, 0, 0.36]) mb.box(x, 3.13, 0.215, 0.22, 0.045, 0.02).box(x + 0.02, 3.03, 0.215, 0.05, 0.28, 0.02).box(x, 2.96, 0.216, 0.17, 0.04, 0.02);
      gableRoof(k, 3.3, 0, 2.7, 1.0, 0.75, { flare: 0.2, thick: 0.14 });
    },
  },
  torii: {
    group: 'Structures', open: true, size: () => [5.6, 1.2],
    /** curtain: hang a split curtain. lantern: hang a lantern. */
    build(k, { curtain, lantern }) {
      const { mb, C } = k;
      for (const s of [-1, 1]) {
        mb.paint(MAT.LACQUER, C.red).beam([s * 1.85, -0.2, 0], [s * 1.65, 3.7, 0], 0.2, 0.17, 8);
        mb.paint(MAT.STONE, C.darkStone).at(translation(s * 1.85, 0, 0), () => mb.lathe([[0.44, -0.2], [0.42, 0.12], [0.33, 0.2], [0, 0.2]], 10));
        mb.paint(MAT.LACQUER, [0.10, 0.09, 0.10]).beam([s * 1.845, 0.15, 0], [s * 1.815, 0.72, 0], 0.235, 0.225, 10);
        for (const e of [-0.24, 0.24]) mb.paint(MAT.WOOD, tint(C.wood, 0.8)).box(s * 1.69 + e, 3.09, 0, 0.12, 0.09, 0.24);     // wedges
        k.post(s * 1.8, 0, 0.24, -1, 3.7); k.post(s * 1.85, 0, 0.42, -1, 0.2);
      }
      mb.paint(MAT.LACQUER, C.red).box(0, 2.95, 0, 4.2, 0.24, 0.2).box(0, 3.35, 0, 0.24, 0.60, 0.16);
      mb.paint(MAT.LACQUER, [0.12, 0.11, 0.13]).box(0, 3.36, 0.12, 0.56, 0.58, 0.08);
      mb.paint(MAT.METAL, BRASS).box(0, 3.64, 0.13, 0.62, 0.06, 0.10).box(0, 3.08, 0.13, 0.62, 0.06, 0.10);
      mb.box(0, 3.46, 0.17, 0.26, 0.04, 0.02).box(0, 3.37, 0.171, 0.05, 0.34, 0.02).box(0, 3.27, 0.17, 0.20, 0.04, 0.02);
      if (!curtain) strawRope(mb, [-1.62, 2.72, 0.12], [1.62, 2.72, 0.12], { sag: lantern ? 0.12 : 0.28, r: 0.1 });
      k.block(0, curtain ? 3.24 : 3.05, 0.06, 4.2, curtain ? 0.84 : 1.2, 0.34);
      const at = (u, dy) => [(u * 2 - 1) * 2.75 + (dy ? 0.05 : 0), 3.75 + 0.35 * Math.pow(Math.abs(u * 2 - 1), 2.5) + dy, 0];
      for (const i of range(10)) {
        mb.paint(MAT.LACQUER, C.red).beam(at(i / 10, 0), at((i + 1) / 10, 0), 0.19);
        mb.paint(MAT.ROOF, C.roof).beam(at(i / 10, 0.2), at((i + 1) / 10, 0.2), 0.2);
      }
      if (curtain) curtainCloths(0, 2.82, 0, 3.1, 1.75, 3, C.bannerA).forEach(k.cloth);
      if (lantern) k.rope({ a: [0, 2.85, 0], lanterns: [0] });
    },
  },
  fence: {
    group: 'Structures', size: (o) => [(o.length ?? 8) + 0.3, 0.4],
    /** length along x. lamps: a light on every n-th post. style: 'lacquer' | 'plain'. */
    build(k, { length = 8, lamps = 0, style = 'lacquer' }) {
      const { mb, C } = k, n = Math.max(1, Math.round(length / 2)), color = style === 'plain' ? C.wood : C.fence;
      const at = (i) => { const x = (i / n - 0.5) * length; return [x, k.ground(x, 0)]; };
      for (const i of range(n + 1)) {
        const [x, y] = at(i);
        mb.paint(MAT.LACQUER, color).box(x, y + 0.55, 0, 0.2, 1.3, 0.2);
        if (style === 'lacquer') {
          mb.paint(MAT.FIRE, [0.85, 0.50, 0.16]).box(x, y + 1.3, 0, 0.2, 0.18, 0.2);
          mb.paint(MAT.STONE, C.stone).box(x, y + 1.44, 0, 0.34, 0.08, 0.34);
        }
        else {
          mb.paint(MAT.WOOD, tint(C.wood, 0.85)).at(translation(x, y + 1.19, 0), () => mb.lathe([[0.13, 0], [0.13, 0.05], [0, 0.17]], 6));
          if (i < n) for (const j of range(4)) {                       // split bamboo, tied on
            const t = (j + 1) / 5, [bx, by] = at(i + 1), px = x + (bx - x) * t, py = y + (by - y) * t, top = 1.05 + k.rand() * 0.16;
            mb.paint(MAT.BAMBOO, tint([0.56, 0.48, 0.28], 0.8 + k.rand() * 0.4)).beam([px, py - 0.1, 0.09], [px + (k.rand() - 0.5) * 0.06, py + top, 0.09], 0.045, 0.04, 5);
          }
        }
        if (lamps && i % lamps === 0) k.light([x, y + 1.6, 0], 5.5, LAMP.map((c) => c * 0.75));
        if (i === n) break;
        const [x2, y2] = at(i + 1);
        mb.paint(MAT.LACQUER, color);
        for (const h of [0.45, 0.95]) mb.beam([x, y + h, 0], [x2, y2 + h, 0], 0.065);
        k.block((x + x2) / 2, (y + y2) / 2 + 0.6, 0, x2 - x + 0.34, (style === 'plain' ? 1.5 : 1.76) + Math.abs(y2 - y), style === 'plain' ? 0.3 : 0.36);
      }
    },
  },
  wall: {
    group: 'Structures', size: (o) => [(o.length ?? 8) + 0.3, 0.8],
    build(k, { length = 8 }) {
      const { mb, C } = k, n = Math.max(1, Math.round(length / 2)), step = length / n;
      for (const i of range(n)) {
        const x = (i + 0.5) * step - length / 2, y = Math.min(k.ground(x - step / 2, 0), k.ground(x + step / 2, 0));
        mb.paint(MAT.MASONRY, C.stone);
        k.solid(x, y + 0.2, 0, step + 0.04, 0.9, 0.62);
        mb.paint(MAT.PLASTER, C.plaster);
        k.solid(x, y + 1.35, 0, step + 0.02, 1.5, 0.42);
        mb.paint(MAT.WOOD, C.wood).box(x - step / 2, y + 1.33, 0, 0.16, 1.5, 0.5);
        mb.paint(MAT.ROOF, C.roof);
        for (const s of [-1, 1]) mb.quad(...(s > 0 ? [[-1, 0], [1, 0], [1, 1], [-1, 1]] : [[1, 0], [-1, 0], [-1, 1], [1, 1]]).map(([a, t]) => [x + (a * step) / 2, y + 2.06 + t * 0.36, s * 0.52 * (1 - t)]));
        mb.beam([x - step / 2, y + 2.44, 0], [x + step / 2, y + 2.44, 0], 0.09);
        k.block(x, y + 2.24, 0, step + 0.02, 0.4, 1.0);
      }
    },
  },
  bridge: {
    group: 'Structures', open: true, fixed: true, water: true, absolute: true, size: (o) => [o.length ?? 14.8, 2.4],
    /** Arched, along x. rise: height of the arch. */
    build(k, { length = 14.8, rise = 1.25 }) {
      const { mb, C } = k, n = Math.round(length * 1.5), w = length / n;
      const at = (t) => [(t - 0.5) * length, 0.08 + rise * Math.sin(Math.PI * t)];
      for (const i of range(n)) {
        const [x, y] = at((i + 0.5) / n), [ax, ay] = at(i / n), [bx, by] = at((i + 1) / n);
        mb.paint(MAT.WOOD, tint([0.55, 0.38, 0.28], 0.78 + k.rand() * 0.44)).box(x, y - 0.07 + k.rand() * 0.012, 0, w * 0.88, 0.14, 2.0 + k.rand() * 0.12);
        mb.paint(MAT.WOOD, tint(C.wood, 0.8));
        for (const s of [-0.72, 0.72]) bar(mb, [ax, ay - 0.27, s], [bx, by - 0.27, s], 0.2, 0.26);
        if (i % 5 === 2 && y > 0.35) {                                 // piles with a cross beam, standing in the stream
          bar(mb, [x, y - 0.46, -1.15], [x, y - 0.46, 1.15], 0.2, 0.18);
          for (const s of [-0.8, 0.8]) mb.beam([x, -1.4, s * 1.15], [x, y - 0.4, s], 0.13, 0.11, 7);
          bar(mb, [x, -0.1, -0.9], [x, y - 0.6, 0.85], 0.08, 0.1);
        }
        k.block(x, y - 0.25, 0, w, 0.5, 2.1);
        mb.paint(MAT.LACQUER, C.red);
        for (const s of [-1, 1]) {
          for (const h of [0.4, 0.85]) mb.beam([ax, ay + h, s], [bx, by + h, s], 0.06);
          if (i % 3 === 0) {
            mb.paint(MAT.LACQUER, C.red).box(ax, ay + 0.45, s, 0.16, 1.1, 0.16);
            k.post(ax, s, 0.13, ay - 0.3, ay + 1.35);
            mb.paint(MAT.METAL, BRASS).at(translation(ax, ay + 1.0, s), () => mb.turned([[0.10, 0], [0.11, 0.06], [0.065, 0.10], [0.11, 0.19], [0.06, 0.27], [0, 0.35]], 14));
            mb.paint(MAT.LACQUER, C.red);
          }
          k.block(x, y + 0.35, s * 1.02, w + 0.02, 1.16, 0.20);
        }
      }
    },
  },

  // ------------------------------------------------------------ lights
  lantern: {
    group: 'Lights', size: () => box(1),
    build(k) {
      const { mb, C } = k;
      // Garden lantern: lotus base, ringed shaft, open fire box under a hexagonal cap with curled corners.
      mb.paint(MAT.STONE, C.stone).lathe([[0.44, -0.12], [0.44, 0.06], [0.37, 0.08], [0.35, 0.16], [0.20, 0.24], [0, 0.24]], 6);
      mb.lathe([[0.15, 0.2], [0.13, 0.5], [0.175, 0.54], [0.175, 0.61], [0.13, 0.65], [0.145, 0.94], [0, 0.95]], 10);
      mb.lathe([[0.16, 0.90], [0.36, 1.02], [0.36, 1.09], [0, 1.09]], 6);
      mb.paint(MAT.PAPER, [1.0, 0.6, 0.25]).cylinder(0.19, 0.19, 1.08, 1.43, 6);
      mb.paint(MAT.STONE, C.stone);
      for (const i of range(6)) { const a = (i / 6) * 6.283, x = Math.cos(a) * 0.235, z = Math.sin(a) * 0.235; mb.beam([x, 1.07, z], [x, 1.44, z], 0.04, 0.04, 4); }
      mb.lathe([[0, 1.42], [0.50, 1.42], [0.50, 1.48], [0.27, 1.60], [0.10, 1.70], [0, 1.72]], 6);
      for (const i of range(6)) { const a = (i / 6) * 6.283, x = Math.cos(a), z = Math.sin(a); mb.beam([x * 0.40, 1.50, z * 0.40], [x * 0.54, 1.545, z * 0.54], 0.05, 0.035, 5); }
      mb.lathe([[0.08, 1.68], [0.12, 1.74], [0.06, 1.77], [0.105, 1.85], [0.05, 1.95], [0, 2.02]], 8);
      k.post(0, 0, 0.42, -1, 0.22); k.post(0, 0, 0.32, -1, 1.7); k.post(0, 0, 0.50, 1.38, 1.95);
      k.light([0.3, 1.45, 0.3], 7.5, LAMP);
    },
  },
  lanternLine: {
    group: 'Lights', open: true, size: (o) => [(o.length ?? 10) + 0.4, 0.5],
    /** Paper lanterns on a rope along x. posts: 'both' | 'left' | 'none'. */
    build(k, { length = 10, height = 3.6, count = 3, posts = 'both' }) {
      const n = count * 3 + 4, half = length / 2;
      if (posts !== 'none') k.pole(-half, 0, height + 0.05);
      if (posts === 'both') k.pole(half, 0, height + 0.05);
      const y = (x) => (posts === 'none' ? 0 : k.ground(x, 0)) + height;
      k.rope({ a: [-half, y(-half), 0], b: [half, y(half) - (posts === 'left' ? 0.15 : 0), 0], n, slack: 1.03, lanterns: range(count).map((i) => Math.round(((i + 1) / (count + 1)) * (n - 1))) });
    },
  },
  campfire: {
    group: 'Lights', size: () => box(2.4),
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.STONE, C.stone);
      for (const i of range(9)) { const a = (i / 9) * 6.283; boulder(mb, k.rand, [Math.cos(a) * 0.78, 0.08, Math.sin(a) * 0.78], 0.26, 0.21, 0.23, 7); }
      // Bed of ash with embers, under charred logs.
      mb.paint(MAT.DIRT, [0.24, 0.23, 0.23]).lathe([[0.72, 0.02], [0.45, 0.09], [0, 0.13]], 12);
      for (const i of range(9)) { const a = i * 2.4, r = 0.08 + i * 0.04; mb.paint(MAT.FIRE, [0.9, 0.28 + (i % 3) * 0.1, 0.06]).blob([Math.cos(a) * r, 0.12, Math.sin(a) * r], 0.05, 0.03, 0.05, 0.3, i, 5); }
      mb.paint(MAT.BARK, tint(C.wood, 0.6));
      for (const i of range(5)) { const a = i * 1.257; mb.beam([Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55], [-Math.cos(a) * 0.1, 0.6, -Math.sin(a) * 0.1], 0.08); }
      mb.paint(MAT.FIRE, [1, 0.6, 0.2]).at(translation(0, 0.10, 0), () => mb.flame(0.46, 1.15, 4));
      k.post(0, 0, 0.98, -1, 0.24); k.post(0, 0, 0.75, -1, 0.7);
      k.light([0, 1.0, 0], 12, [5.5, 2.2, 0.6], 0.3, 0.07);
      k.fire([0, 0.35, 0]);
    },
  },
  banner: {
    group: 'Lights', size: () => box(0.6), fixed: true,
    /** color: 'red' | 'blue'. */
    build(k, { color = 'red', h = 4.4 }) {
      k.pole(0, 0, h);
      k.mb.paint(MAT.WOOD, k.C.wood).beam([0, h - 0.1, 0], [0.95, h - 0.1, 0], 0.03);
      k.mb.paint(MAT.METAL, BRASS).at(translation(0, h, 0), () => k.mb.turned([[0.05, 0], [0.09, 0.09], [0.04, 0.17], [0, 0.32]], 14));
      for (const i of range(4)) { const a = i * 1.571 + 0.4; boulder(k.mb.paint(MAT.STONE, k.C.stone), k.rand, [Math.cos(a) * 0.2, 0.03, Math.sin(a) * 0.2], 0.17, 0.13, 0.15, 6); }
      k.cloth(bannerCloth(h, color === 'red' ? k.C.bannerA : k.C.bannerB));
    },
  },

  // ------------------------------------------------------------ nature
  tree: {
    group: 'Nature', size: (o) => box((o.h ?? 6) * 0.3),
    /** kind: maple | oak | sakura | willow | pine | fir | dead. h: height. */
    build(k, { kind = 'oak', h = 6 }) {
      if (kind === 'willow') { k.canopy(growWillow(k.mb, k.rand, 0, 0, 0, h)); k.post(0, 0, 0.30 + h * 0.034, -1, 4); return; }
      const { name, size, trunk, crown } = chooseTree(kind, h, k.rand);
      k.plant(name, 0, -0.05, 0, size, k.rand() * 6.283, 0.88 + k.rand() * 0.24, 0.94 + k.rand() * 0.14);
      k.canopy({ x: 0, z: 0, y: h * 0.7, r: crown, leaf: leafColor(kind) ?? [0.2, 0.3, 0.1], sheds: kind === 'sakura' ? 2.2 : leafColor(kind) ? 1 : 0 });
      k.mb.paint(MAT.BARK, k.C.wood);                    // what the collider sounds like when struck
      k.post(0, 0, trunk + 0.05, -1, 4);
    },
  },
  bamboo: {
    group: 'Nature', size: () => box(0.5),
    build(k, { h = 6.5 }) {
      const { mb, C, rand } = k, v = (s) => (rand() * 2 - 1) * s, dx = v(0.7), dz = v(0.7), shade = 0.75 + rand() * 0.5;
      // The stem bows over more towards the tip.
      const at = (t) => [dx * t ** 2.2, -0.2 + (h + 0.2) * t, dz * t ** 2.2];
      const leaf = C.leaf.map((v, i) => v * 0.55 + [0.16, 0.27, 0.09][i]);
      mb.paint(MAT.BAMBOO, tint(C.bamboo, shade));
      for (const i of range(4)) mb.beam(at(i / 4), at((i + 1) / 4), 0.09 - i * 0.012, 0.09 - (i + 1) * 0.012, 6);
      for (const i of range(7)) {
        const t = 0.50 + i * 0.075, a = rand() * 6.283, len = 0.95 - Math.abs(i - 2.5) * 0.12, p = at(t), tip = [p[0] + Math.cos(a) * len, p[1] + 0.30, p[2] + Math.sin(a) * len];
        mb.paint(MAT.BAMBOO, tint(C.bamboo, 0.9)).beam(p, tip, 0.016, 0.008, 3);
        mb.paint(MAT.FOLIAGE, leaf, 0.10);
        for (const j of range(7)) {                                  // sprays of leaves, drooping from the twig
          const s = 0.4 + 0.1 * j, b = a + (rand() - 0.5) * 3.4, l = 0.62 + rand() * 0.3, c = [p[0] + (tip[0] - p[0]) * s, p[1] + (tip[1] - p[1]) * s, p[2] + (tip[2] - p[2]) * s];
          const dx = Math.cos(b) * l, dz = Math.sin(b) * l, drop = l * (0.25 + rand() * 0.75), roll = v(0.35) * l, end = [c[0] + dx, c[1] - drop, c[2] + dz], w = 0.42;
          mb.paint(MAT.FOLIAGE, tint(leaf, 0.75 + rand() * 0.45));
          mb.card(LEAF.bamboo, [[c[0] - dz * w, c[1] - roll, c[2] + dx * w], [c[0] + dz * w, c[1] + roll, c[2] - dx * w], [end[0] + dz * w, end[1] + roll, end[2] - dx * w], [end[0] - dz * w, end[1] - roll, end[2] + dx * w]], [Math.cos(b) * 0.4, 0.8, Math.sin(b) * 0.4], [0.08, 0.13]);
        }
      }
      k.post(0, 0, 0.12, -1, 6);
    },
  },
  rock: {
    group: 'Nature', size: (o) => box((o.r ?? 0.8) * 1.8), water: true,
    build(k, { r = 0.8 }) {
      const { mb, C, rand } = k;
      boulder(mb.paint(MAT.STONE, tint(C.stone, 0.85 + rand() * 0.25)), rand, [0, r * 0.2, 0], r, r * 0.85, r * 0.88, 26);
      // Broken-off pieces lie around its foot.
      for (const i of range(3)) {
        const a = rand() * 6.283, s = r * (0.16 + rand() * 0.24);
        boulder(mb.paint(MAT.STONE, tint(C.stone, 0.75 + rand() * 0.35)), rand, [Math.cos(a) * r * 0.92, s * 0.25, Math.sin(a) * r * 0.86], s, s * 0.75, s * 0.9, 8);
      }
      k.post(0, 0, r * 0.95, -1, r * 0.8);
    },
  },
  bush: {
    group: 'Nature', size: (o) => box((o.r ?? 0.6) * 1.7), open: true,
    /** r: radius. flower: 'none' | 'pink' | 'white' | 'red' | 'gold'. */
    build(k, { r = 0.6, flower = 'none' }) {
      const { name, size, h } = chooseBush(r, k.rand), petal = { pink: [0.98, 0.46, 0.62], white: [0.95, 0.94, 0.88], red: [0.86, 0.16, 0.16], gold: [0.98, 0.76, 0.24] }[flower];
      k.plant(name, 0, -0.03, 0, size, k.rand() * 6.283, 0.85 + k.rand() * 0.3);
      // In bloom: single flowers all over the outside, more of them near the top.
      if (petal) for (const i of range(26)) {
        const a = i * 2.4, t = 0.35 + 0.62 * k.rand(), w = r * (1.05 - 0.55 * t) * (0.7 + k.rand() * 0.35), c = [Math.cos(a) * w, h * t, Math.sin(a) * w], b = 0.8 + k.rand() * 0.35;
        k.mb.paint(MAT.CLOTH, tint(petal, b), 0.05);
        spray(k.mb, k.rand, c, 6, 0.07, tint(petal, b), { droop: 0.3, wide: 0.022, rise: 0.8 });
      }
    },
  },
  fern: {
    group: 'Nature', size: () => box(0.8), open: true,
    build(k, { r = 0.7 }) {
      k.plant(`fern_${'abcd'[Math.floor(k.rand() * 4)]}`, 0, -0.02, 0, r * 2, k.rand() * 6.283, 0.85 + k.rand() * 0.3);
    },
  },
  log: {
    group: 'Nature', size: (o) => [o.length ?? 2.6, 0.8],
    /** A fallen trunk along x, with bracket fungus. */
    build(k, { length = 2.6 }) {
      const { mb, C, rand } = k, h = length / 2;
      mb.paint(MAT.BARK, tint(C.wood, 0.95)).beam([-h, 0.22, 0], [h, 0.24, 0.05], 0.29, 0.24, 11);
      mb.paint(MAT.WOOD, [0.62, 0.47, 0.32]).beam([-h - 0.012, 0.22, 0], [-h + 0.05, 0.22, 0], 0.24, 0.24, 11).beam([h - 0.05, 0.24, 0.05], [h + 0.012, 0.24, 0.05], 0.20, 0.20, 11);
      mb.paint(MAT.BARK, tint(C.wood, 0.9)).beam([h * 0.35, 0.4, 0], [h * 0.55, 0.78, 0.22], 0.08, 0.05, 6);
      for (const i of range(5)) mb.paint(MAT.CLOTH, tint([0.86, 0.66, 0.42], 0.8 + rand() * 0.3)).blob([-h * 0.7 + i * 0.17, 0.26 + (i % 2) * 0.1, 0.27], 0.10, 0.03, 0.09, 0.1, i, 6);
      k.block(0, 0.22, 0.01, length, 0.56, 0.56); k.block(h * 0.45, 0.6, 0.11, h * 0.24, 0.42, 0.3);
    },
  },
  stump: {
    group: 'Nature', size: () => box(0.9),
    build(k) {
      const { mb, C, rand } = k;
      mb.paint(MAT.BARK, C.wood).lathe([[0.46, -0.1], [0.36, 0.12], [0.31, 0.42], [0.29, 0.44], [0, 0.44]], 11);
      for (const [i, r] of [0.27, 0.19, 0.10].entries()) mb.paint(MAT.CLOTH, i % 2 ? [0.52, 0.38, 0.25] : [0.70, 0.54, 0.37]).at(translation(0, 0.445 + i * 0.007, 0), () => mb.lathe([[r, 0], [0, 0.002]], 11));
      if (rand() < 0.6) {                                              // axe left in the block
        mb.paint(MAT.WOOD, tint(C.wood, 1.4)).beam([0.02, 0.50, 0.02], [0.46, 1.0, 0.28], 0.03, 0.035, 5);
        k.rail([0.02, 0.02], [0.46, 0.28], 0.4, 1.0, 0.1);
        mb.paint(MAT.METAL, [0.62, 0.64, 0.70]); bar(mb, [-0.05, 0.40, -0.02], [0.02, 0.62, 0.02], 0.05, 0.2);
      }
      k.post(0, 0, 0.38, -1, 0.45);
    },
  },

  // ------------------------------------------------------------ details
  well: {
    group: 'Details', size: () => box(2.2),
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.MASONRY, C.stone).lathe([[0.90, -0.2], [0.85, 0.66], [0.62, 0.66], [0.62, 0.1]], 16);
      mb.paint(MAT.WATER, [0.5, 0, 0]).at(translation(0, 0.12, 0), () => mb.lathe([[0.63, 0], [0, 0.004]], 12));
      for (const i of range(9)) {                                      // rim of separate capstones
        const a = (i / 9) * 6.283, b = a + 0.62, at = (t, r) => [Math.cos(t) * r, 0.72, Math.sin(t) * r];
        mb.paint(MAT.STONE, tint(C.stone, 0.85 + k.rand() * 0.35)); bar(mb, at(a, 0.76), at(b, 0.76), 0.36, 0.16);
      }
      mb.paint(MAT.WOOD, C.wood);
      for (const s of [-1, 1]) {
        mb.box(s * 0.98, 1.2, 0, 0.16, 2.6, 0.16);
        for (const z of [-1, 1]) bar(mb, [s * 0.98, 2.0, 0], [s * 0.98, 2.42, z * 0.48], 0.09);
      }
      mb.beam([-1.12, 2.1, 0], [1.12, 2.1, 0], 0.075, 0.075, 8).beam([1.12, 2.1, 0], [1.16, 1.86, 0.2], 0.03, 0.03, 5);
      k.block(0, 2.1, 0, 2.3, 0.2, 0.2);
      mb.paint(MAT.THATCH, STRAW).at(mul(translation(0, 2.1, 0), rotZ(Math.PI / 2)), () => mb.lathe([[0.075, -0.2], [0.13, -0.16], [0.13, 0.16], [0.075, 0.2]], 9)).beam([0.1, 2.05, 0], [0.1, 1.2, 0], 0.022, 0.022, 5);
      mb.at(translation(0.1, 0.86, 0), () => barrel(mb, 0.17, 0.3));
      mb.at(translation(0.72, 0, 0.98), () => barrel(mb, 0.21, 0.36));
      gableRoof(k, 2.4, 0, 1.4, 0.95, 0.6, { flare: 0.1, thick: 0.1 });
      k.post(0, 0, 0.98, -1, 2.5); k.post(0.72, 0.98, 0.25, -1, 0.38);
      for (const s of [-1, 1]) k.block(s * 0.98, 1.2, 0, 0.18, 2.6, 0.2);
    },
  },
  grave: {
    group: 'Details', size: () => [0.9, 0.7],
    build(k) {
      const { mb, C, rand } = k, h = 0.7 + rand() * 0.7, tip = (rand() - 0.5) * 0.26, shade = 0.8 + rand() * 0.35;
      mb.paint(MAT.STONE, C.darkStone).box(0, 0.03, 0, 0.86, 0.26, 0.66).box(0, 0.21, -0.03, 0.62, 0.14, 0.44);
      mb.paint(MAT.STONE, tint(C.stone, shade)).at(mul(translation(0, 0.24, -0.03), rotZ(tip), rotX(tip * 0.6)), () => {
        // Pointed top, and an inscription cut into the face.
        mb.box(0, h / 2, 0, 0.42, h, 0.26);
        const p = [0, h + 0.13, 0], q = [[-0.21, h, 0.13], [0.21, h, 0.13], [0.21, h, -0.13], [-0.21, h, -0.13]];
        q.forEach((a, i) => mb.tri(a, q[(i + 1) % 4], p));
        mb.paint(MAT.STONE, tint(C.darkStone, 0.45));
        for (const i of range(Math.floor(h / 0.24))) mb.box(0, h - 0.16 - i * 0.22, 0.134, 0.17, 0.03, 0.022).box(0.01 * (i % 2 ? 1 : -1), h - 0.20 - i * 0.22, 0.135, 0.035, 0.13, 0.022).box(0, h - 0.24 - i * 0.22, 0.134, 0.11, 0.025, 0.022);
      });
      if (rand() < 0.45) {                                             // flowers someone still brings
        for (const s of rand() < 0.5 ? [-1] : [-1, 1]) {
          mb.paint(MAT.CERAMIC, [0.45, 0.48, 0.46]).at(translation(s * 0.31, 0.16, 0.24), () => mb.turned([[0.05, 0], [0.045, 0.16], [0.06, 0.2], [0, 0.19]]));
          mb.paint(MAT.FOLIAGE, [0.24, 0.40, 0.20]).beam([s * 0.31, 0.3, 0.24], [s * 0.33, 0.52, 0.26], 0.015, 0.01, 4);
          for (const i of range(3)) mb.paint(MAT.CLOTH, [[0.92, 0.86, 0.80], [0.92, 0.72, 0.24], [0.72, 0.26, 0.46]][Math.floor(rand() * 3)]).blob([s * 0.31 + (rand() - 0.5) * 0.12, 0.48 + rand() * 0.12, 0.26 + (rand() - 0.5) * 0.1], 0.055, 0.045, 0.055, 0.3, i, 5);
        }
      }
      if (rand() < 0.4) for (const i of range(1 + Math.floor(rand() * 3))) {     // tall wooden name boards
        const x = 0.34 - i * 0.14, y = 1.5 + rand() * 0.45, lean = (rand() - 0.5) * 0.25;
        mb.paint(MAT.WOOD, tint([0.56, 0.48, 0.38], 0.7 + rand() * 0.5)); bar(mb, [x, 0, -0.27 - i * 0.012], [x + lean, y, -0.30 - i * 0.012], 0.09, 0.02);
        k.block(x + lean / 2, y / 2, -0.29, 0.10 + Math.abs(lean), y, 0.10);
      }
      mb.paint(MAT.STONE, C.stone);
      k.block(0, 0.08, -0.01, 0.86, 0.4, 0.66); k.block(tip * -0.4, (h + 0.36) / 2, 0, 0.62, h + 0.36, 0.5);
    },
  },
  jizo: {
    group: 'Details', size: () => box(0.7), fixed: true,
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.STONE, C.darkStone).cylinder(0.32, 0.3, -0.1, 0.16, 8);
      mb.paint(MAT.STONE, C.stone).at(translation(0, 0.16, 0), () => mb.lathe([[0.22, 0], [0.24, 0.3], [0.15, 0.55], [0, 0.6]], 10)).blob([0, 0.84, 0], 0.16, 0.18, 0.16, 0, 0, 9);
      mb.paint(MAT.CLOTH, C.bannerA).at(translation(0, 0.5, 0), () => mb.lathe([[0.27, 0], [0.18, 0.2]], 10)).blob([0, 0.98, 0], 0.17, 0.10, 0.17, 0, 0, 8);
      // Joined hands, a sleepy face, and pebbles left as prayers.
      mb.paint(MAT.STONE, tint(C.stone, 1.1)).blob([0, 0.50, 0.215], 0.055, 0.08, 0.05, 0, 0, 6);
      mb.paint(MAT.STONE, tint(C.darkStone, 0.4)).box(-0.06, 0.86, 0.150, 0.055, 0.014, 0.02).box(0.06, 0.86, 0.150, 0.055, 0.014, 0.02).box(0, 0.775, 0.142, 0.045, 0.012, 0.02);
      for (const [i, y] of [0.02, 0.09, 0.145].entries()) boulder(mb.paint(MAT.STONE, tint(C.stone, 0.9 + i * 0.1)), k.rand, [0.36, y, 0.2], 0.10 - i * 0.025, 0.045, 0.09 - i * 0.02, 7);
      mb.paint(MAT.STONE, C.stone);                      // what the collider sounds like when struck
      k.post(0, 0, 0.3, -1, 1);
    },
  },
  bale: {
    group: 'Details', size: () => [1.5, 1.4],
    build(k) {
      const { mb, C } = k;
      const roll = (x, y, z) => {
        mb.paint(MAT.THATCH, C.thatch.map((c) => c * 1.25)).at(mul(translation(x, y, z), rotZ(Math.PI / 2)), () => mb.cylinder(0.33, 0.33, -0.62, 0.62, 10));
        mb.paint(MAT.CLOTH, C.wood);
        for (const s of [-0.35, 0.35]) mb.at(mul(translation(x + s, y, z), rotZ(Math.PI / 2)), () => mb.cylinder(0.35, 0.35, -0.03, 0.03, 10));
      };
      roll(0, 0.33, -0.34); roll(0, 0.33, 0.34); roll(0, 0.9, 0);
      k.block(0, 0.33, 0, 1.28, 0.68, 1.4); k.block(0, 0.9, 0, 1.28, 0.7, 0.74);
    },
  },
  woodpile: {
    group: 'Details', size: () => [2, 0.9],
    build(k) {
      const { mb, C, rand } = k;
      for (const j of range(3)) for (const i of range(7 - j)) {
        mb.paint(MAT.BARK, C.wood.map((c) => c * (0.9 + rand() * 0.6))).beam([-0.75 + i * 0.25 + j * 0.12, 0.12 + j * 0.21, -0.38], [-0.75 + i * 0.25 + j * 0.12, 0.12 + j * 0.21, 0.38], 0.12, 0.12, 7);
        for (const s of [-1, 1]) mb.paint(MAT.CLOTH, tint([0.72, 0.55, 0.37], 0.8 + rand() * 0.4)).at(mul(translation(-0.75 + i * 0.25 + j * 0.12, 0.12 + j * 0.21, s * 0.385), rotX((s * Math.PI) / 2)), () => mb.lathe([[0.095, 0], [0, 0.004]], 7));
      }
      mb.paint(MAT.WOOD, tint(C.wood, 0.8));
      for (const s of [-1, 1]) for (const z of [-0.3, 0.3]) mb.box(s * 0.93, 0.42, z, 0.08, 1.0, 0.08);
      k.block(0, 0.32, 0, 1.96, 0.7, 0.84);
      for (const s of [-1, 1]) k.block(s * 0.93, 0.45, 0, 0.12, 0.96, 0.72);
    },
  },
  boat: {
    group: 'Details', size: () => [3.6, 1.4], water: true,
    build(k) {
      const { mb, C } = k;
      const hull = (u, v) => { const x = (u * 2 - 1) * 1.7, w = 0.62 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 3))), a = (v * 2 - 1) * 1.45; return [x, 0.42 - Math.cos(a) * 0.42 + 0.22 * Math.pow(Math.abs(u * 2 - 1), 3), Math.sin(a) * w]; };
      mb.paint(MAT.WOOD, C.wood).surface(14, 8, hull);
      for (const x of [-0.7, 0.4]) mb.box(x, 0.33, 0, 0.26, 0.05, 1.0);
      // Rubbing strake, ribs, a coil of rope, a net and an upturned bow post.
      mb.paint(MAT.WOOD, tint(C.wood, 0.75));
      for (const v of [0, 1]) for (const i of range(14)) bar(mb, hull(i / 14, v), hull((i + 1) / 14, v), 0.07, 0.08, i % 13 === 0);
      for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) for (const i of range(6)) { const a = hull(u, i / 6), b = hull(u, (i + 1) / 6); bar(mb, [a[0], a[1] + 0.025, a[2]], [b[0], b[1] + 0.025, b[2]], 0.05, 0.05, false); }
      bar(mb, [1.62, 0.45, 0], [1.88, 0.98, 0], 0.12, 0.12); bar(mb, [-1.62, 0.45, 0], [-1.76, 0.80, 0], 0.12, 0.12);
      mb.paint(MAT.THATCH, STRAW).at(translation(1.05, 0.12, 0), () => mb.lathe([[0.2, 0], [0.24, 0.05], [0.2, 0.12], [0.1, 0.12], [0.1, 0.02]], 10));
      mb.paint(MAT.CLOTH, [0.34, 0.36, 0.30]).blob([-1.12, 0.22, 0.05], 0.30, 0.14, 0.28, 0.6, 3, 8);
      mb.paint(MAT.WOOD, tint(C.wood, 1.35)); bar(mb, [0.75, 0.40, 0.16], [1.25, 0.46, 0.12], 0.13, 0.03);
      mb.beam([-1.05, 0.42, 0.30], [0.80, 0.40, 0.16], 0.03);
      mb.paint(MAT.WOOD, C.wood);
      k.block(0, 0.3, 0, 3.1, 0.7, 1.1);
      for (const s of [-1, 1]) { k.block(0, 0.25, s * 0.57, 2.0, 0.44, 0.16); k.post(s * 1.62, 0, 0.12, -0.2, 0.64); k.post(s < 0 ? -1.70 : 1.76, 0, 0.12, 0.3, s < 0 ? 0.84 : 1.02); }
    },
  },
  barrel: {
    group: 'Details', size: () => box(0.9),
    /** Rain barrel with a ladle. */
    build(k) {
      const { mb, C } = k;
      barrel(mb, 0.36, 0.85, { color: tint(C.wood, 1.2) });
      mb.paint(MAT.BAMBOO, [0.62, 0.54, 0.32]).beam([-0.30, 0.90, 0.1], [0.38, 0.92, -0.08], 0.02, 0.02, 5).at(translation(-0.28, 0.84, 0.1), () => mb.lathe([[0.06, 0], [0.065, 0.1], [0.05, 0.1], [0, 0.03]], 8));
      mb.paint(MAT.PLANKS, C.wood);
      k.post(0, 0, 0.4, -1, 0.85);
    },
  },
  cart: {
    group: 'Details', size: () => [3.4, 1.8],
    /** Two-wheeled handcart, loaded with sacks and tipped forward on its shafts. */
    build(k) {
      const { mb, C, rand } = k, R = 0.55, y = 0.62;
      for (const s of [-1, 1]) {
        const at = (a, r) => [Math.cos(a) * r, R + Math.sin(a) * r, s * 0.78];
        mb.paint(MAT.WOOD, tint(C.wood, 0.9));
        for (const i of range(14)) bar(mb, at((i / 14) * 6.283, R - 0.05), at(((i + 1) / 14) * 6.283, R - 0.05), 0.09, 0.10);
        for (const i of range(8)) mb.beam(at((i / 8) * 6.283, 0.06), at((i / 8) * 6.283, R - 0.07), 0.028, 0.028, 5);
        mb.paint(MAT.METAL, IRON).beam([0, R, s * 0.70], [0, R, s * 0.88], 0.09, 0.07, 8);
        mb.paint(MAT.WOOD, tint(C.wood, 1.1)); bar(mb, [-1.0, y + 0.08, s * 0.55], [1.75, y - 0.28, s * 0.46], 0.09, 0.11);
        for (const x of [-0.8, 0, 0.7]) mb.box(x, y + 0.30 - x * 0.12, s * 0.58, 0.06, 0.42, 0.06);
        bar(mb, [-0.95, y + 0.52, s * 0.58], [0.85, y + 0.30, s * 0.58], 0.05, 0.07);
      }
      mb.paint(MAT.WOOD, C.wood).beam([0, R, -0.8], [0, R, 0.8], 0.05, 0.05, 6); bar(mb, [1.7, y - 0.27, -0.55], [1.7, y - 0.27, 0.55], 0.07);
      mb.paint(MAT.PLANKS, tint(C.wood, 1.25)); bar(mb, [-1.0, y + 0.17, 0], [0.9, y - 0.07, 0], 1.12, 0.05);
      for (const [i, [x, h, z]] of [[-0.6, 0.38, -0.25], [-0.55, 0.38, 0.28], [0.05, 0.31, -0.2], [0.1, 0.31, 0.3], [-0.3, 0.70, 0.03]].entries())
        mb.paint(i % 2 ? MAT.CLOTH : MAT.THATCH, tint([0.70, 0.60, 0.42], 0.8 + rand() * 0.4)).blob([x, y + h - 0.02, z], 0.36, 0.20, 0.25, 0.25, i * 3, 9);
      mb.paint(MAT.PLANKS, C.wood);
      k.block(-0.1, 0.6, 0, 2.1, 1.3, 1.6); k.block(0, 0.55, 0, 1.12, 1.1, 1.80); k.block(-0.27, 1.0, 0.03, 1.4, 1.02, 0.9);
      k.block(1.3, 0.30, 0, 0.96, 0.62, 1.16);
    },
  },
  signpost: {
    group: 'Details', size: () => box(1.1),
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.WOOD, C.wood).box(0, 1.05, 0, 0.15, 2.3, 0.15);
      mb.paint(MAT.PLANKS, tint(C.wood, 0.8));
      for (const s of [-1, 1]) bar(mb, [-0.45, 2.25, s * 0.13], [0.45, 2.25, s * 0.13], 0.36, 0.05);
      k.block(0, 2.25, 0, 0.9, 0.4, 0.36);
      for (const [y, s, a] of [[1.82, 1, 0.12], [1.42, -1, -0.3]]) mb.at(mul(translation(0, y, 0.11), rotY(a)), () => {
        mb.paint(MAT.PLANKS, tint(C.wood, 1.5)).box(s * 0.16, 0, 0, 0.92, 0.27, 0.05);
        mb.tri([s * 0.62, -0.135, 0.02], [s * 0.62, 0.135, 0.02], [s * 0.82, 0, 0.02]);
        mb.paint(MAT.CLOTH, [0.10, 0.09, 0.10]);
        k.block(s * 0.22 * Math.cos(a), y, 0.11 - s * 0.22 * Math.sin(a), 1.14, 0.3, 0.12, a);
        for (const x of [-0.12, 0.10, 0.32]) mb.box(s * x, 0.05, 0.03, 0.13, 0.026, 0.012).box(s * x, 0, 0.031, 0.03, 0.17, 0.012).box(s * x, -0.05, 0.03, 0.09, 0.022, 0.012);
      });
      for (const i of range(5)) { const a = i * 1.257; boulder(mb.paint(MAT.STONE, C.stone), k.rand, [Math.cos(a) * 0.22, 0.03, Math.sin(a) * 0.22], 0.16, 0.12, 0.15, 6); }
      mb.paint(MAT.WOOD, C.wood);
      k.post(0, 0, 0.16, -1, 2.2);
    },
  },
  laundry: {
    group: 'Details', size: () => [3.4, 0.8], fixed: true,
    /** Washing on a bamboo pole. */
    build(k) {
      const { mb, C, rand } = k;
      for (const s of [-1, 1]) {
        for (const z of [-1, 1]) mb.paint(MAT.WOOD, C.wood).beam([s * 1.4, k.ground(s * 1.4, 0) - 0.1, z * 0.32], [s * 1.4, 2.12, -z * 0.07], 0.045, 0.035, 5);
        k.post(s * 1.4, 0, 0.12, -1, 2); k.block(s * 1.4, 0.4, 0, 0.12, 1.0, 0.68);
      }
      mb.paint(MAT.BAMBOO, [0.58, 0.52, 0.30]).beam([-1.65, 2.05, 0], [1.65, 2.05, 0], 0.035, 0.03, 6);
      k.block(0, 2.05, 0, 3.3, 0.08, 0.1);
      const dyes = [C.bannerB, [0.88, 0.86, 0.80], [0.46, 0.52, 0.40], [0.62, 0.30, 0.24], [0.78, 0.68, 0.48]], first = Math.floor(rand() * 5);
      for (const i of range(3)) {
        const color = dyes[(first + i) % 5], len = 0.95 + rand() * 0.4;
        k.cloth({ corner: [-1.2 + i * 0.84, 2.03, 0.03], across: [0.70, 0, 0], down: [0, -len, 0], nu: 6, nv: 9, pinned: (a, b) => b === 0, sail: 1.1, paint: (u, v) => (v > 0.9 ? tint(color, 0.7) : color) });
      }
    },
  },
  garden: {
    group: 'Details', size: (o) => [o.w ?? 4, o.d ?? 3], level: true, open: true,
    /** Vegetable plot in raised rows. w, d: size. */
    build(k, { w = 4, d = 3 }) {
      const { mb, C, rand } = k, rows = Math.max(1, Math.round(d / 0.8)), n = Math.round(w / 0.5);
      for (const j of range(rows)) {
        const z = (j - (rows - 1) / 2) * 0.8, crop = Math.floor(rand() * 3);
        mb.paint(MAT.DIRT, [0.34, 0.25, 0.18]).surface(Math.round(w * 2), 6, (u, v) => {
          const a = Math.PI * v, e = Math.min(1, Math.min(u, 1 - u) * w * 3);
          return [(u - 0.5) * w, Math.sin(a) * 0.20 * e - 0.03 + 0.02 * Math.sin(u * 40 + j), z + Math.cos(a) * 0.33 * (0.7 + 0.3 * e)];
        });
        if (crop === 2) { mb.paint(MAT.BAMBOO, [0.58, 0.50, 0.30]); k.block(0, 0.6, z + 0.09, w - 0.5, 1.3, 0.24); }
        for (const i of range(n)) {
          if (rand() < 0.1) continue;
          const x = ((i + 0.5) / n - 0.5) * (w - 0.4), p = [x, 0.17, z + (rand() - 0.5) * 0.08];
          if (crop === 0) {                                            // cabbages
            mb.paint(MAT.FOLIAGE, [0.46, 0.62, 0.30]).blob([p[0], 0.256, p[2]], 0.12, 0.11, 0.12, 0.35, i, 7);
            spray(mb, rand, p, 9, 0.27, [0.34, 0.52, 0.24], { droop: 0.55, wide: 0.10, rise: 1.3 });
          } else if (crop === 1) {                                     // radishes
            mb.paint(MAT.CLOTH, [0.90, 0.88, 0.80], 0.01).beam([p[0], 0.1, p[2]], [p[0], 0.25, p[2]], 0.05, 0.055, 6).paint(MAT.FOLIAGE, C.leaf, 0.05);
            spray(mb, rand, [p[0], 0.27, p[2]], 8, 0.36, [0.30, 0.54, 0.22], { droop: 0.5, wide: 0.06, rise: 2.2 });
          } else {                                                     // beans on canes
            mb.paint(MAT.BAMBOO, [0.58, 0.50, 0.30]).beam([p[0], 0.05, p[2] + 0.16], [p[0] + 0.05, 1.25, p[2]], 0.018, 0.014, 4).paint(MAT.FOLIAGE, C.leaf, 0.04);
            for (const y of [0.35, 0.65, 0.95]) spray(mb, rand, [p[0], y, p[2] + 0.08], 6, 0.24, [0.32, 0.50, 0.20], { droop: 0.6, wide: 0.07, rise: 0.6 });
          }
        }
      }
    },
  },
  pier: {
    group: 'Structures', open: true, water: true, absolute: true, size: (o) => [o.length ?? 5, 1.7],
    /** Landing stage along x, a little above the water. */
    build(k, { length = 5 }) {
      const { mb, C, rand } = k, n = Math.round(length / 0.3), y = 0.16;
      for (const i of range(n)) mb.paint(MAT.WOOD, tint([0.50, 0.40, 0.31], 0.75 + rand() * 0.5)).box((i + 0.5) * (length / n) - length / 2, y - 0.05 + rand() * 0.012, (rand() - 0.5) * 0.08, (length / n) * 0.86, 0.09, 1.5);
      mb.paint(MAT.WOOD, tint(C.wood, 0.8));
      for (const s of [-1, 1]) bar(mb, [-length / 2, y - 0.17, s * 0.55], [length / 2, y - 0.17, s * 0.55], 0.14, 0.15);
      for (const i of range(Math.round(length / 1.6) + 1)) for (const s of [-1, 1]) {
        const x = (i / Math.round(length / 1.6) - 0.5) * (length - 0.3), top = i % 2 ? y - 0.05 : 0.72;
        mb.paint(MAT.BARK, C.wood).beam([x, -1.5, s * 0.8], [x, top, s * 0.8], 0.11, 0.10, 7);
        k.post(x, s * 0.8, 0.15, -1.5, top);
        if (top > y) mb.paint(MAT.THATCH, STRAW).at(translation(x, top - 0.24, s * 0.8), () => mb.lathe([[0.11, 0], [0.145, 0.03], [0.145, 0.11], [0.11, 0.14]], 8));
      }
      mb.paint(MAT.WOOD, C.wood);
      k.block(0, y - 0.25, 0, length, 0.5, 1.55);
    },
  },
  incense: {
    group: 'Details', size: () => box(1.4),
    /** Bronze incense burner under a little roof. */
    build(k) {
      const { mb, C } = k, bronze = [0.36, 0.40, 0.33];
      mb.paint(MAT.MASONRY, C.stone);
      k.solid(0, 0.08, 0, 1.3, 0.3, 1.3);
      mb.paint(MAT.METAL, bronze);
      for (const i of range(3)) { const a = i * 2.094 + 0.5; mb.beam([Math.cos(a) * 0.36, 0.2, Math.sin(a) * 0.36], [Math.cos(a) * 0.27, 0.62, Math.sin(a) * 0.27], 0.06, 0.08, 6); }
      mb.at(translation(0, 0.55, 0), () => mb.turned([[0.18, 0], [0.42, 0.14], [0.46, 0.34], [0.40, 0.44], [0.50, 0.50], [0.50, 0.55], [0.40, 0.54], [0, 0.46]], 24));
      mb.paint(MAT.DIRT, [0.55, 0.53, 0.50]).at(translation(0, 1.05, 0), () => mb.lathe([[0.40, 0], [0, 0.05]], 12));
      for (const i of range(7)) { const a = i * 2.4, r = 0.05 + i * 0.035, p = [Math.cos(a) * r, 1.04, Math.sin(a) * r]; mb.paint(MAT.WOOD, [0.40, 0.26, 0.18]).beam(p, [p[0], 1.27, p[2]], 0.012, 0.012, 4).paint(MAT.FIRE, [1.0, 0.42, 0.12]).box(p[0], 1.28, p[2], 0.03, 0.03, 0.03); }
      mb.paint(MAT.WOOD, C.wood);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.box(sx * 0.56, 1.14, sz * 0.56, 0.09, 1.88, 0.09);
      hipRoof(k, 0, 2.06, 0, 0.95, 0.6, 0.05);
      mb.paint(MAT.METAL, bronze);
      k.block(0, 1.05, 0, 1.22, 1.8, 1.22);
    },
  },

  // ------------------------------------------------------------ for the story
  /** A gravestone nobody was allowed to write on. */
  blankStone: {
    group: 'Details', fixed: true, size: () => [0.9, 0.7],
    build(k, { h = 0.85, lean = 0.05 }) {
      const { mb, C } = k;
      mb.paint(MAT.STONE, C.darkStone).box(0, 0.03, 0, 0.86, 0.26, 0.66).box(0, 0.21, -0.03, 0.62, 0.14, 0.44);
      mb.paint(MAT.STONE, tint(C.stone, 0.92)).at(mul(translation(0, 0.24, -0.03), rotZ(lean), rotX(-lean * 0.5)), () => mb.surface(18, 12, (u, v) => {
        const a = -u * Math.PI * 2, t = Math.min(1, v / 0.86), top = v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2)) : 1, sq = (c) => Math.sign(c) * Math.abs(c) ** 0.45;
        return [sq(Math.cos(a)) * 0.215 * top * (1 - t * 0.06), v * h, sq(Math.sin(a)) * 0.130 * top];
      }));
      mb.paint(MAT.CERAMIC, [0.50, 0.47, 0.42]).at(translation(0.02, 0.16, 0.25), () => mb.turned([[0.026, 0], [0.050, 0.030], [0.044, 0.032], [0, 0.012]]));      // a cup for sake
      k.block(0, 0.5, 0, 0.75, 1.2, 0.5);
    },
  },
  /** An open grave with its heap of wet earth. */
  openGrave: {
    group: 'Details', fixed: true, level: true, size: () => [3.4, 2.6],
    build(k) {
      const { mb, C, rand } = k, soil = [0.17, 0.12, 0.08];
      mb.paint(MAT.CLOTH, [0.012, 0.010, 0.009]).box(-0.35, 0.03, 0, 0.92, 0.05, 1.86);
      mb.paint(MAT.DIRT, soil);
      for (const i of range(34)) { const t = i / 34 * 5.76, side = t < 1.94 ? [t - 0.97 - 0.35 + 0.0, -0.98] : t < 2.9 ? [0.17, t - 1.94 - 0.96] : t < 4.8 ? [0.62 - (t - 2.9) - 0.45, 0.98] : [-0.87, 0.96 - (t - 4.8) * 2]; mb.blob([side[0] * 0.98, 0.03, side[1]], 0.12 + rand() * 0.09, 0.06 + rand() * 0.05, 0.12 + rand() * 0.09, 0.5, i, 7); }
      for (const i of range(16)) mb.paint(MAT.DIRT, tint(soil, 0.8 + rand() * 0.6)).blob([1.05 + (rand() - 0.5) * 0.7, 0.105 + i * 0.0137, (rand() - 0.5) * 1.5], 0.34, 0.24, 0.36, 0.5, i, 9);
      mb.paint(MAT.WOOD, C.wood);
      k.block(1.05, 0.2, 0, 1.0, 0.7, 1.8);
      k.block(-0.35, 0.2, 0, 0.8, 0.8, 1.7);
    },
  },
  /** One-room hut with its whole front open: three walls, a straw bed, a nail and not much else. */
  hut: {
    group: 'Buildings', level: true, fixed: true, size: () => [5.2, 4.6],
    build(k) {
      const { mb, C } = k, w = 4.2, d = 3.4, h = 2.35;
      mb.paint(MAT.PLANKS, tint(C.wood, 0.95));
      k.solid(0, 0.10, 0, w, 0.24, d);
      mb.paint(MAT.PLANKS, tint(C.wood, 0.78));
      k.solid(0, 0.2 + h / 2, -d / 2, w, h, 0.12);
      for (const s of [-1, 1]) k.solid(s * w / 2, 0.2 + h / 2, 0, 0.12, h, d);
      mb.paint(MAT.WOOD, C.wood);
      for (const s of [-1, 1]) for (const z of [-1, 1]) mb.box(s * w / 2, 0.2 + h / 2, z * d / 2, 0.2, h + 0.06, 0.2);
      bar(mb, [-w / 2, h + 0.12, d / 2], [w / 2, h + 0.12, d / 2], 0.18, 0.2);
      k.block(0, h + 0.12, d / 2, w, 0.2, 0.18);
      bar(mb, [-w / 2 + 0.08, 1.70, -d / 2 + 0.10], [w / 2 - 0.08, 1.70, -d / 2 + 0.10], 0.07, 0.09);         // the rail with the nail in it
      for (const s of [-1, 1]) k.block(s * w / 2, 0.2 + h / 2, d / 2, 0.22, h, 0.22);
      k.block(1.2, 0.46, -0.8, 0.8, 0.5, 0.5); k.block(1.45, 0.40, -1.35, 0.62, 0.4, 0.36); k.block(-0.9, 0.30, -1.1, 0.6, 0.3, 0.4);
      // Straw bed, folded blanket, low table with a bowl, a lamp, a chest for the little he owns.
      for (const i of range(9)) mb.paint(MAT.THATCH, tint(STRAW, 0.8 + k.rand() * 0.4)).blob([-1.15 + (i % 3) * 0.28, 0.27, -0.95 + i * 0.22], 0.32, 0.09, 0.30, 0.3, i, 8);
      mb.paint(MAT.CLOTH, [0.22, 0.24, 0.33]).blob([-0.9, 0.36, -1.1], 0.32, 0.09, 0.22, 0.1, 2, 12);
      mb.paint(MAT.WOOD, tint(C.wood, 1.2)).box(1.2, 0.44, -0.8, 0.8, 0.05, 0.5).box(0.9, 0.33, -0.8, 0.06, 0.2, 0.42).box(1.5, 0.33, -0.8, 0.06, 0.2, 0.42);
      mb.paint(MAT.CERAMIC, [0.55, 0.42, 0.34]).at(translation(1.02, 0.465, -0.72), () => mb.turned([[0.04, 0], [0.09, 0.06], [0.08, 0.062], [0, 0.02]]));
      mb.paint(MAT.WOOD, [0.24, 0.16, 0.11]).box(1.45, 0.40, -1.35, 0.62, 0.36, 0.36);
      mb.paint(MAT.METAL, BRASS).box(1.45, 0.46, -1.165, 0.10, 0.10, 0.02);
      mb.paint(MAT.PAPER, C.paper).at(translation(1.42, 0.465, -0.86), () => mb.hooped([[0.075, 0], [0.095, 0.10], [0.075, 0.23]]));
      k.light([1.30, 0.95, -0.55], 5.2, tint(LAMP, 0.55), 0.14);
      gableRoof(k, h + 0.24, 0, w / 2 + 0.52, d / 2 + 0.6, 1.5, { mat: MAT.THATCH, color: C.thatch, flare: 0.1, thick: 0.30 });
    },
  },
  /** Plank walkway climbing along x, from the ground to `rise` above it. */
  ramp: {
    group: 'Structures', open: true, fixed: true, size: (o) => [o.length ?? 6, 1.4],
    build(k, { length = 6, rise = 3 }) {
      const { mb, C } = k, n = Math.ceil(rise / 0.12), at = (t) => [(t - 0.5) * length, rise * t];
      mb.paint(MAT.PLANKS, tint(C.wood, 1.25)); bar(mb, [...at(0), 0], [...at(1), 0], 1.2, 0.07);
      mb.paint(MAT.WOOD, tint(C.wood, 0.85));
      for (const i of range(Math.round(length / 0.55))) { const [x, y] = at((i + 0.5) / Math.round(length / 0.55)); bar(mb, [x, y + 0.055, -0.56], [x, y + 0.055, 0.56], 0.06, 0.05); }
      for (const t of [0.42, 0.72, 0.97]) for (const s of [-1, 1]) { const [x, y] = at(t); mb.beam([x, -0.3, s * 0.66], [x, y - 0.02, s * 0.50], 0.075, 0.065, 7); k.post(x, s * 0.60, 0.12, -1, y - 0.1); }
      for (const i of range(n)) { const [x, y] = at((i + 0.5) / n); k.block(x, y - 0.12, 0, length / n + 0.02, 0.24, 1.2); }
    },
  },
  /** Stone stairs going down along +x into the water, from a landing at bank height. */
  riverSteps: {
    group: 'Structures', open: true, fixed: true, water: true, absolute: true, size: () => [4.4, 5],
    build(k) {
      const { mb, C } = k;
      for (const i of range(6)) { mb.paint(MAT.MASONRY, tint(C.stone, 0.95 - i * 0.05)); k.solid(-1.7 + i * 0.72, -0.62 - i * 0.16, 0, 0.74 + (i ? 0 : 0.6), 1.5, 4.4 - i * 0.03); }
      mb.paint(MAT.STONE, C.darkStone);
      for (const s of [-1, 1]) k.solid(-1.9, 0.25, s * 2.35, 1.1, 1.1, 0.34);
    },
  },
  /** Low wall of dressed stone, good for sitting on. */
  quay: {
    group: 'Structures', fixed: true, size: (o) => [0.8, o.length ?? 5],
    build(k, { length = 5 }) {
      const { mb, C } = k;
      mb.paint(MAT.MASONRY, C.stone); k.solid(0, 0.12, 0, 0.56, 0.74, length);
      mb.paint(MAT.STONE, tint(C.stone, 1.08)).box(0, 0.53, 0, 0.72, 0.09, length + 0.12);
      k.block(0, 0.28, 0, 0.72, 0.6, length + 0.12);
    },
  },
  /** Stand for a crier, with the Regent's banner behind it. */
  stand: {
    group: 'Structures', fixed: true, size: () => [3.4, 2.4],
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.PLANKS, tint(C.wood, 1.1)); k.solid(0, 0.32, 0, 2.6, 0.64, 1.6);
      mb.paint(MAT.PLANKS, tint(C.wood, 0.9)); k.solid(0, 0.12, 0.98, 1.1, 0.34, 0.34);
      mb.paint(MAT.WOOD, C.wood);
      for (const s of [-1, 1]) { mb.beam([s * 1.45, -0.2, -0.75], [s * 1.45, 3.5, -0.75], 0.07, 0.055, 8); k.post(s * 1.45, -0.75, 0.1, -1, 3.4); }
      mb.beam([-1.6, 3.35, -0.75], [1.6, 3.35, -0.75], 0.05, 0.05, 8);
      k.block(0, 2.35, -0.75, 2.24, 1.9, 0.08);
      mb.paint(MAT.CLOTH, [0.78, 0.76, 0.72]).box(0, 2.35, -0.75, 2.2, 1.9, 0.03);
      mb.paint(MAT.CLOTH, [0.05, 0.05, 0.06]).box(0, 2.36, -0.725, 0.16, 1.2, 0.02).box(0, 2.80, -0.725, 0.9, 0.15, 0.02).box(0, 2.02, -0.725, 1.2, 0.15, 0.02);
    },
  },
  /** A room of white paper: three walls of lit screens round a floor of straw mats. */
  paperRoom: {
    group: 'Buildings', fixed: true, level: true, size: () => [10, 9],
    build(k) {
      const { mb, C } = k, w = 9, d = 8, h = 2.7, white = [0.92, 0.80, 0.62], frame = [0.10, 0.075, 0.06];
      mb.paint(MAT.WOOD, frame); k.solid(0, 0.02, 0, w, 0.2, d);
      for (const i of range(4)) for (const j of range(3)) {
        const x = -w / 2 + (i + 0.5) * (w / 4), z = -d / 2 + (j + 0.5) * (d / 3);
        mb.paint(MAT.THATCH, tint([0.60, 0.55, 0.36], 0.9 + ((i + j) % 2) * 0.16)).box(x, 0.13, z, w / 4 - 0.07, 0.05, d / 3 - 0.07);
      }
      const screen = (n, at) => { for (const i of range(n)) at((i + 0.5) / n, i); };
      const wall = (len, m) => mb.at(m, () => {
        const n = Math.round(len / 1.12), pw = len / n;
        screen(n, (t) => {
          const x = (t - 0.5) * len;
          mb.paint(MAT.PAPER, white).box(x, 0.12 + h / 2, 0, pw - 0.07, h - 0.3, 0.03);
          mb.paint(MAT.WOOD, frame).box(x - pw / 2, 0.12 + h / 2, 0.02, 0.07, h, 0.08);
          for (const s of [0.33, 0.67]) mb.box(x - pw / 2 + pw * s, 0.12 + h / 2, 0.03, 0.022, h - 0.2, 0.03);
          for (const y of range(5)) mb.box(x, 0.55 + y * 0.46, 0.034, pw, 0.022, 0.03);
        });
        mb.paint(MAT.WOOD, frame).box(len / 2, 0.12 + h / 2, 0.02, 0.07, h, 0.08).box(0, 0.20, 0.01, len, 0.16, 0.12).box(0, h + 0.10, 0.01, len, 0.16, 0.12);
      });
      wall(w, translation(0, 0, -d / 2)); wall(d, mul(translation(-w / 2, 0, 0), rotY(Math.PI / 2))); wall(d, mul(translation(w / 2, 0, 0), rotY(-Math.PI / 2)));
      mb.paint(MAT.PLANKS, tint(frame, 1.4)).box(0, h + 0.24, 0, w + 0.2, 0.10, d + 0.2); k.block(0, h + 0.24, 0, w + 0.2, 0.10, d + 0.2);
      k.block(0, 1.5, -d / 2, w, 3, 0.16); for (const s of [-1, 1]) k.block(s * w / 2, 1.5, 0, 0.16, 3, d);
      k.post(-1.7, -1.3, 0.16, 0, 1.2); k.block(0.95, 0.28, -0.55, 0.7, 0.2, 0.4);
      // One candle stand, one low table.
      mb.paint(MAT.LACQUER, [0.05, 0.04, 0.04]).beam([-1.7, 0.15, -1.3], [-1.7, 0.95, -1.3], 0.018, 0.014, 7).box(-1.7, 0.17, -1.3, 0.26, 0.03, 0.26);
      mb.paint(MAT.PAPER, C.paper).at(translation(-1.7, 0.88, -1.3), () => mb.hooped([[0.10, 0], [0.13, 0.14], [0.10, 0.30]]));
      mb.paint(MAT.LACQUER, [0.07, 0.03, 0.03]).box(0.95, 0.36, -0.55, 0.7, 0.04, 0.4).box(0.65, 0.25, -0.55, 0.04, 0.2, 0.36).box(1.25, 0.25, -0.55, 0.04, 0.2, 0.36);
      k.light([-1.5, 1.25, -0.9], 9, tint(LAMP, 0.62), 0.10);
      k.light([2.4, 1.9, -2.6], 8, [0.55, 0.50, 0.44], 0.02);
      k.light([-2.8, 1.9, 1.6], 8, [0.42, 0.42, 0.46], 0.02);
    },
  },

  // ------------------------------------------------------------ loose props, simulated as rigid bodies
  ...Object.fromEntries(['crate', 'chest', 'jar', 'stone'].map((kind) => [kind, {
    group: 'Props', size: (o) => box((o.size ?? 0.8) * 1.05), fixed: true, open: true,
    /** size in metres. level: stack height, in crates. */
    build: (k, { size = 0.8, level = 0 }) => k.prop({ kind, size, level }),
  }])),
};
