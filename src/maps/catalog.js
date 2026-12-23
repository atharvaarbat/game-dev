import { MAT } from '../engine/materials.js';
import { mul, rotX, rotY, rotZ, translation } from '../engine/math.js';
import { growTree } from '../game/flora.js';
import { LAMP, WINDOW, arch, bannerCloth, curtainCloths, gableRoof, hipRoof } from './parts.js';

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
 *    post(round collider), light, fire, rope, cloth, prop, canopy.
 */
const range = (n) => Array.from({ length: n }, (_, i) => i);
const box = (s) => [s, s];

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
      for (const i of range(bays + 1)) {
        const x = -w / 2 + i * step;
        mb.paint(MAT.STONE, C.stone);
        k.solid(x, (floor + top) / 2 - 0.02, z1 + 0.18, 0.55, top - floor, 0.6);
        mb.box(x, floor + 0.2, z1 + 0.25, 0.8, 0.4, 0.8);
      }
      for (const i of range(bays)) {
        const x = -w / 2 + (i + 0.5) * step, door = i === bays / 2 || i === bays / 2 - 1;
        arch(k, x, floor + (door ? 0.02 : 0.45), z1, door ? 2.3 : 1.9, door ? 3.0 : 2.45, i === dark);
        if (i !== dark) k.light([x, 1.7, z1 + 1.7], 7.5, WINDOW, 0.08);
        if (door) curtainCloths(x, 2.95, z1 + 0.55, 2.2, 1.0, 3, C.bannerB).forEach(k.cloth);
      }
      mb.paint(MAT.WOOD, C.wood).box(0, top - 0.1, z1 + 0.22, w + 0.6, 0.3, 0.3).box(0, floor + 0.12, z1 + 0.08, w, 0.24, 0.2);
      mb.at(mul(translation(w / 2, 0, 0), rotY(Math.PI / 2)), () => arch(k, 0, 1.0, 0, 2.2, 2.4, false));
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
      mb.paint(MAT.WOOD, C.wood);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.box((sx * w) / 2, 0.23 + h / 2, sz * z, 0.22, h, 0.22);
      for (const y of [0.4, 1.35, 2.75]) mb.box(0, y, z + 0.03, w - 0.1, 0.14, 0.1).box(w / 2 + 0.03, y, 0, 0.1, 0.14, d - 0.1);
      // Sliding door with a short curtain, a lattice window each side, one on the gable.
      const pane = (x, y, pw, ph) => {
        mb.paint(lit ? MAT.PAPER : MAT.WOOD, lit ? C.paper : [0.13, 0.12, 0.14]).box(x, y, z + 0.055, pw, ph, 0.11);
        mb.paint(MAT.WOOD, C.wood).box(x, y + ph / 2, z + 0.08, pw + 0.2, 0.1, 0.12).box(x, y - ph / 2, z + 0.08, pw + 0.2, 0.1, 0.12);
      };
      const door = w * 0.12;
      pane(door, 1.25, 1.5, 1.9);
      pane(-w * 0.3, 1.75, w * 0.24, 0.9);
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
      let y = 0.6;
      for (const i of range(floors)) {
        const half = 2.6 - i * 0.55 * (3 / Math.max(3, floors)), h = 2.6 - i * 0.3 * (3 / Math.max(3, floors));
        mb.paint(MAT.PLASTER, C.plaster).box(0, y + h / 2, 0, half * 2, h, half * 2);
        if (i === 0) k.block(0, 3, 0, half * 2, 6, half * 2);
        mb.paint(MAT.LACQUER, C.red);
        for (const a of [-1, -0.33, 0.33, 1]) mb.box(a * half, y + h / 2 - 0.02, half, 0.24, h, 0.24).box(half, y + h / 2 - 0.02, a * half, 0.24, h, 0.24);
        mb.box(0, y + h - 0.2, 0, half * 2 + 0.4, 0.25, half * 2 + 0.4);
        mb.paint(MAT.PAPER, C.paper).box(0, y + h * 0.45, half + 0.03, half * 0.55, h * 0.5, 0.08).box(half + 0.03, y + h * 0.45, 0, 0.08, h * 0.5, half * 0.55);
        hipRoof(k, 0, y + h - 0.05, 0, half + 1.5, 1.25, 0.45);
        y += h + 0.75;
      }
      hipRoof(k, 0, y - 0.35, 0, 2.0, 1.4, 0.04);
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
      hipRoof(k, 0, 2.75, 0.2, 2.7, 1.9, 0.05);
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
      }
      mb.paint(MAT.WOOD, C.wood).box(0, h, 0, 3.4, 0.18, 3.4);
      for (const s of [-1, 1]) mb.box(0, h + 0.55, s * 1.6, 3.3, 0.7, 0.08).box(s * 1.6, h + 0.55, 0, 0.08, 0.7, 3.3);
      for (const i of range(Math.round(h / 0.4))) mb.box(0.4, 0.3 + i * 0.4, 1.62, 0.6, 0.07, 0.07);
      for (const x of [0.1, 0.7]) mb.box(x, h / 2, 1.62, 0.07, h, 0.07);
      hipRoof(k, 0, h + 2.1, 0, 2.3, 1.2, 0.05);
      mb.paint(MAT.PAPER, C.paper).at(translation(0, h + 1.35, 0), () => mb.cylinder(0.2, 0.2, -0.3, 0.3, 8));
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
      k.solid(0, 0.45, 0.6, 2.8, 0.9, 0.7);
      mb.box(0, 0.94, 0.6, 3.0, 0.08, 0.9);
      for (const i of range(8)) {
        const x = -1.6 + i * 0.4;
        mb.paint(MAT.CLOTH, i % 2 ? stripe : [0.86, 0.82, 0.74]).quad([x, 2.28, 1.35], [x + 0.4, 2.28, 1.35], [x + 0.4, 2.85, -1.15], [x, 2.85, -1.15]);
        mb.quad([x, 2.05, 1.38], [x + 0.4, 2.05, 1.38], [x + 0.4, 2.28, 1.35], [x, 2.28, 1.35]);
      }
      // Goods on the counter.
      for (const i of range(6)) {
        const x = -1.15 + i * 0.46, pick = k.rand();
        if (pick < 0.5) mb.paint(MAT.CLOTH, [[0.9, 0.35, 0.15], [0.55, 0.62, 0.22], [0.85, 0.68, 0.25]][i % 3]).blob([x, 1.06, 0.62], 0.13, 0.11, 0.13, 0.2, i, 7);
        else mb.paint(MAT.PLASTER, [0.6, 0.36, 0.26]).at(translation(x, 0.98, 0.62), () => mb.lathe([[0.06, 0], [0.12, 0.1], [0.05, 0.24], [0, 0.24]], 8));
      }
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
        k.block(s * 1.8, 1.6, 0, 0.4, 3.4, 0.4);
        k.rope({ a: [s * 1.15, 2.72, 0.05], lanterns: [0] });
      }
      mb.paint(MAT.WOOD, C.wood).box(0, 2.85, 0, 4.6, 0.26, 0.24).box(0, 3.25, 0, 4.2, 0.18, 0.2);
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
        mb.paint(MAT.STONE, C.darkStone).box(s * 1.85, 0.1, 0, 0.6, 0.4, 0.6);
        k.post(s * 1.8, 0, 0.24, -1, 3.7);
      }
      mb.paint(MAT.LACQUER, C.red).box(0, 2.95, 0, 4.2, 0.24, 0.2);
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
        if (lamps && i % lamps === 0) k.light([x, y + 1.6, 0], 5.5, LAMP.map((c) => c * 0.75));
        if (i === n) break;
        const [x2, y2] = at(i + 1);
        mb.paint(MAT.LACQUER, color);
        for (const h of [0.45, 0.95]) mb.beam([x, y + h, 0], [x2, y2 + h, 0], 0.065);
        k.block((x + x2) / 2, (y + y2) / 2 + 0.6, 0, x2 - x + 0.25, 1.5 + Math.abs(y2 - y), 0.3);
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
        mb.paint(MAT.WOOD, [0.55, 0.38, 0.28]).box(x, y - 0.07, 0, w * 0.9, 0.14, 2.0);
        k.block(x, y - 0.25, 0, w, 0.5, 2.1);
        mb.paint(MAT.LACQUER, C.red);
        for (const s of [-1, 1]) {
          for (const h of [0.4, 0.85]) mb.beam([ax, ay + h, s], [bx, by + h, s], 0.06);
          if (i % 3 === 0) mb.box(ax, ay + 0.45, s, 0.16, 1.1, 0.16);
          k.block(x, y + 0.35, s * 1.05, w, 1.1, 0.12);
        }
      }
    },
  },

  // ------------------------------------------------------------ lights
  lantern: {
    group: 'Lights', size: () => box(1),
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.STONE, C.stone).cylinder(0.38, 0.3, -0.1, 0.2, 6).cylinder(0.14, 0.12, 0.2, 0.95, 6).cylinder(0.2, 0.34, 0.95, 1.1, 6);
      mb.paint(MAT.PAPER, [1.0, 0.6, 0.25]).cylinder(0.2, 0.2, 1.08, 1.43, 6);
      mb.paint(MAT.STONE, C.stone).lathe([[0, 1.42], [0.5, 1.42], [0.2, 1.62], [0.07, 1.7], [0, 1.85]], 6);
      k.post(0, 0, 0.32, -1, 1.7);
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
      for (const i of range(9)) { const a = (i / 9) * 6.283; mb.blob([Math.cos(a) * 0.75, 0.08, Math.sin(a) * 0.75], 0.24, 0.2, 0.22, 0.4, i, 6); }
      mb.paint(MAT.WOOD, C.wood);
      for (const i of range(5)) { const a = i * 1.257; mb.beam([Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55], [-Math.cos(a) * 0.1, 0.6, -Math.sin(a) * 0.1], 0.08); }
      k.post(0, 0, 0.75, -1, 0.7);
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
      k.cloth(bannerCloth(h, color === 'red' ? k.C.bannerA : k.C.bannerB));
    },
  },

  // ------------------------------------------------------------ nature
  tree: {
    group: 'Nature', size: (o) => box((o.h ?? 6) * 0.3),
    /** kind: maple | oak | sakura | willow | pine | fir | dead. h: height. */
    build(k, { kind = 'oak', h = 6 }) {
      k.canopy(growTree(k.mb, k.rand, 0, 0, 0, h, kind));
      k.post(0, 0, kind === 'fir' ? 0.12 + h * 0.02 : 0.26 + h * 0.03, -1, 4);
    },
  },
  bamboo: {
    group: 'Nature', size: () => box(0.5),
    build(k, { h = 6.5 }) {
      const { mb, C, rand } = k, v = (s) => (rand() * 2 - 1) * s, dx = v(0.7), dz = v(0.7);
      mb.paint(MAT.BAMBOO, C.bamboo).beam([0, -0.2, 0], [dx, h, dz], 0.09, 0.05, 5);
      mb.paint(MAT.FOLIAGE, C.leaf, 0.12);
      for (const i of range(2)) mb.blob([dx * 0.8 + v(0.4), h * (0.72 + i * 0.2), dz * 0.8 + v(0.4)], 0.9, 0.5, 0.9, 0.8, rand() * 90, 7);
      k.post(0, 0, 0.12, -1, 6);
    },
  },
  rock: {
    group: 'Nature', size: (o) => box((o.r ?? 0.8) * 1.8), water: true,
    build(k, { r = 0.8 }) {
      k.mb.paint(MAT.STONE, k.C.stone).blob([0, r * 0.2, 0], r, r * 0.75, r * 0.85, 0.7, k.rand() * 50, 9);
      k.post(0, 0, r * 0.85, -1, r * 0.8);
    },
  },

  // ------------------------------------------------------------ details
  well: {
    group: 'Details', size: () => box(2.2),
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.MASONRY, C.stone).lathe([[0.85, -0.2], [0.85, 0.75], [0.62, 0.75], [0.62, 0.1], [0, 0.1]], 12);
      mb.paint(MAT.WOOD, C.wood);
      for (const s of [-1, 1]) mb.box(s * 0.85, 1.25, 0, 0.14, 2.6, 0.14);
      mb.beam([-0.95, 2.1, 0], [0.95, 2.1, 0], 0.07).beam([0, 2.05, 0], [0, 1.15, 0], 0.02);
      mb.at(translation(0, 0.9, 0), () => mb.cylinder(0.16, 0.2, 0, 0.28, 8));
      gableRoof(k, 2.4, 0, 1.25, 0.9, 0.6, { flare: 0.1, thick: 0.1 });
      k.post(0, 0, 0.95, -1, 2.5);
    },
  },
  grave: {
    group: 'Details', size: () => [0.9, 0.7],
    build(k) {
      const { mb, C, rand } = k, h = 0.7 + rand() * 0.7, tip = (rand() - 0.5) * 0.26;
      mb.paint(MAT.STONE, C.darkStone).box(0, 0.08, 0, 0.8, 0.3, 0.6);
      mb.paint(MAT.STONE, C.stone).at(mul(translation(0, 0.2, 0), rotZ(tip), rotX(tip * 0.6)), () => {
        mb.box(0, h / 2, 0, 0.42, h, 0.24).box(0, h + 0.03, 0, 0.34, 0.08, 0.18);
      });
      if (rand() < 0.25) mb.paint(MAT.WOOD, C.wood).box(0.38, 0.9, -0.2, 0.09, 1.9, 0.02);
      k.block(0, 0.6, 0, 0.75, 1.4, 0.5);
    },
  },
  jizo: {
    group: 'Details', size: () => box(0.7), fixed: true,
    build(k) {
      const { mb, C } = k;
      mb.paint(MAT.STONE, C.darkStone).cylinder(0.32, 0.3, -0.1, 0.16, 8);
      mb.paint(MAT.STONE, C.stone).at(translation(0, 0.16, 0), () => mb.lathe([[0.22, 0], [0.24, 0.3], [0.15, 0.55], [0, 0.6]], 10)).blob([0, 0.84, 0], 0.16, 0.18, 0.16, 0, 0, 9);
      mb.paint(MAT.CLOTH, C.bannerA).at(translation(0, 0.5, 0), () => mb.lathe([[0.27, 0], [0.18, 0.2]], 10)).blob([0, 0.98, 0], 0.17, 0.10, 0.17, 0, 0, 8);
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
      k.block(0, 0.6, 0, 1.25, 1.2, 1.3);
    },
  },
  woodpile: {
    group: 'Details', size: () => [2, 0.9],
    build(k) {
      const { mb, C, rand } = k;
      for (const j of range(3)) for (const i of range(7 - j)) {
        mb.paint(MAT.WOOD, C.wood.map((c) => c * (0.9 + rand() * 0.6))).beam([-0.75 + i * 0.25 + j * 0.12, 0.12 + j * 0.21, -0.38], [-0.75 + i * 0.25 + j * 0.12, 0.12 + j * 0.21, 0.38], 0.12, 0.12, 6);
      }
      k.block(0, 0.32, 0, 1.8, 0.7, 0.8);
    },
  },
  boat: {
    group: 'Details', size: () => [3.6, 1.4], water: true,
    build(k) {
      const { mb, C } = k;
      const hull = (u, v) => { const x = (u * 2 - 1) * 1.7, w = 0.62 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 3))), a = (v * 2 - 1) * 1.45; return [x, 0.42 - Math.cos(a) * 0.42 + 0.22 * Math.pow(Math.abs(u * 2 - 1), 3), Math.sin(a) * w]; };
      mb.paint(MAT.WOOD, C.wood).surface(14, 8, hull);
      for (const x of [-0.7, 0.4]) mb.box(x, 0.33, 0, 0.26, 0.05, 1.0);
      mb.beam([-0.9, 0.5, 0.75], [1.3, 0.35, 0.95], 0.035);
      k.block(0, 0.3, 0, 3.1, 0.7, 1.1);
    },
  },

  // ------------------------------------------------------------ loose props, simulated as rigid bodies
  ...Object.fromEntries(['crate', 'chest', 'jar', 'stone'].map((kind) => [kind, {
    group: 'Props', size: (o) => box((o.size ?? 0.8) * 1.05), fixed: true, open: true,
    /** size in metres. level: stack height, in crates. */
    build: (k, { size = 0.8, level = 0 }) => k.prop({ kind, size, level }),
  }])),
};
