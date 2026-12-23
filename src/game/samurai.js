import { MAT } from '../engine/materials.js';
import { mul, rotX, rotZ, translation } from '../engine/math.js';
import { MeshBuilder } from '../engine/mesh.js';

// Metres. Feet at y = 0, facing +z, right hand at -x.
// Torso and head are modelled in standing position; limbs hang from their joint along -Y.
export const BODY = {
  hip: 0.92, hipWidth: 0.1, thigh: 0.45, shin: 0.41, ankle: 0.08,
  shoulder: [0.215, 1.37, 0], upperArm: 0.27, foreArm: 0.25,
};

const C = {
  robe: [0.70, 0.70, 0.75], trim: [0.16, 0.17, 0.24], under: [1.0, 0.97, 0.92],
  hakama: [0.23, 0.27, 0.50], sash: [0.62, 0.14, 0.11], skin: [0.88, 0.66, 0.50], hair: [0.07, 0.07, 0.09],
  straw: [0.80, 0.62, 0.34], plate: [0.42, 0.12, 0.11], gold: [1.0, 0.74, 0.30], steel: [1.5, 1.45, 1.5],
  saya: [0.20, 0.10, 0.12], cord: [0.85, 0.24, 0.15], tabi: [0.80, 0.78, 0.76], sandal: [0.62, 0.48, 0.30],
};
export const COLORS = { robe: C.robe, trim: C.trim };
const dark = (c, k) => c.map((x) => x * k);

/** Revolved cloth with real folds: radius ripples `folds` times, growing towards the bottom row. */
function pleats(mb, profile, folds, depth, squash = 1) {
  const last = profile.length - 1;
  mb.surface(folds * 4, last * 3, (u, v) => {
    const a = -u * Math.PI * 2, f = v * last, i = Math.min(last - 1, Math.floor(f)), t = f - i;
    const r = profile[i][0] + (profile[i + 1][0] - profile[i][0]) * t;
    const y = profile[i][1] + (profile[i + 1][1] - profile[i][1]) * t;
    const k = r * (1 + depth * (1 - v * 0.6) * Math.cos(a * folds));
    return [Math.cos(a) * k, y, Math.sin(a) * k * squash];
  });
}

const parts = {
  torso(mb) {
    mb.paint(MAT.CLOTH, C.robe).lathe([[0.170, 1.08], [0.205, 1.24], [0.215, 1.36], [0.15, 1.43], [0.075, 1.47]], 18, 0.78);
    // Sash with its knot and tails at the back.
    mb.paint(MAT.CLOTH, C.sash).lathe([[0.183, 0.97], [0.190, 1.04], [0.180, 1.11]], 18, 0.84);
    mb.paint(MAT.CLOTH, dark(C.sash, 1.5)).box(0, 1.04, -0.185, 0.13, 0.10, 0.07);
    mb.box(-0.04, 0.90, -0.20, 0.05, 0.22, 0.03).box(0.045, 0.93, -0.20, 0.05, 0.16, 0.03);
    // Crossed collar: dark lapels over a white under-robe.
    for (const s of [-1, 1]) {
      mb.paint(MAT.CLOTH, C.under).beam([s * 0.050, 1.46, 0.06], [-s * 0.015, 1.20, 0.168], 0.022, 0.018, 5);
      mb.paint(MAT.CLOTH, C.trim).beam([s * 0.085, 1.47, 0.045], [-s * 0.045, 1.11, 0.160], 0.030, 0.026, 5);
    }
    // Family crest on the back.
    mb.paint(MAT.CLOTH, C.cord).at(mul(translation(0, 1.29, -0.158), rotX(-Math.PI / 2 + 0.05)), () => mb.cylinder(0.062, 0.062, 0, 0.012, 14));
    mb.paint(MAT.CLOTH, C.under).at(mul(translation(0, 1.29, -0.170), rotX(-Math.PI / 2 + 0.05)), () => mb.cylinder(0.026, 0.026, 0, 0.008, 10));
    // Scabbard and short sword through the sash on the left hip.
    mb.paint(MAT.LACQUER, C.saya).beam([0.17, 1.06, 0.17], [0.30, 0.80, -0.62], 0.030, 0.024, 7);
    mb.paint(MAT.METAL, C.gold).beam([0.165, 1.068, 0.20], [0.172, 1.055, 0.155], 0.036, 0.036, 7);
    mb.beam([0.295, 0.81, -0.58], [0.303, 0.795, -0.64], 0.029, 0.026, 7);
    mb.paint(MAT.LACQUER, C.cord).beam([0.13, 1.12, 0.26], [0.17, 1.03, 0.04], 0.022, 0.020, 6);
    // Gourd flask on the right hip.
    mb.paint(MAT.WOOD, [0.80, 0.50, 0.24]).blob([-0.215, 0.90, -0.04], 0.055, 0.060, 0.055, 0, 0, 8).blob([-0.21, 0.98, -0.04], 0.033, 0.036, 0.033, 0, 0, 7);
  },
  head(mb) {
    mb.paint(MAT.SKIN, C.skin).cylinder(0.055, 0.055, 1.42, 1.52, 8).blob([0, 1.585, 0.012], 0.095, 0.120, 0.105, 0, 0, 12);
    mb.blob([0, 1.575, 0.115], 0.018, 0.026, 0.022, 0, 0, 6);
    mb.paint(MAT.CLOTH, C.hair).blob([0, 1.61, -0.028], 0.105, 0.110, 0.105, 0.08, 3, 12);
    mb.beam([0, 1.58, -0.12], [0.02, 1.36, -0.20], 0.035, 0.012, 6);
    mb.paint(MAT.CLOTH, C.cord).beam([0, 1.575, -0.12], [0, 1.545, -0.135], 0.040, 0.040, 6);
    for (const s of [-1, 1]) mb.beam([s * 0.15, 1.655, 0.03], [s * 0.02, 1.475, 0.085], 0.009, 0.009, 4);

    // Woven hat, tipped forward a little, with a bound rim.
    mb.at(mul(translation(0, 1.64, 0.01), rotX(0.10)), () => {
      mb.paint(MAT.STRAW, C.straw).lathe([[0.390, 0], [0.27, 0.095], [0.14, 0.185], [0.05, 0.245]], 28);
      mb.paint(MAT.STRAW, dark(C.straw, 0.42)).lathe([[0, 0.05], [0.380, -0.004]], 24);
      mb.paint(MAT.CLOTH, dark(C.straw, 1.35)).lathe([[0.380, -0.014], [0.408, 0.0], [0.380, 0.018]], 28);
      mb.paint(MAT.CLOTH, C.cord).lathe([[0.062, 0.232], [0.055, 0.258], [0.0, 0.285]], 10);
    });
  },
  /** Upper sleeve under a laced shoulder guard. `s` = side. */
  upperArm(mb, s) {
    mb.paint(MAT.CLOTH, C.robe).lathe([[0.088, -0.29], [0.080, -0.14], [0.082, 0], [0, 0.07]], 12);
    for (let i = 0; i < 4; i++) {
      mb.at(mul(translation(s * (0.075 + i * 0.012), 0.045 - i * 0.055, 0), rotZ(s * 0.42)), () => {
        mb.paint(MAT.LACQUER, dark(C.plate, 1 + (i % 2) * 0.5)).box(0, 0, 0, 0.028, 0.050, 0.19 + i * 0.012);
        mb.paint(MAT.METAL, C.gold).box(s * 0.004, -0.026, 0, 0.026, 0.009, 0.19 + i * 0.012);
      });
    }
  },
  foreArm(mb) {
    // Wide hanging sleeve with a dark cuff, bracer and hand poking out.
    mb.paint(MAT.CLOTH, C.robe).lathe([[0.120, -0.150], [0.100, -0.07], [0.086, 0], [0, 0.06]], 14, 1.25);
    mb.paint(MAT.CLOTH, C.trim).lathe([[0.126, -0.175], [0.122, -0.145]], 14, 1.25);
    mb.paint(MAT.CLOTH, C.trim).cylinder(0.036, 0.044, -0.215, -0.08, 8);
    mb.paint(MAT.SKIN, C.skin).blob([0, -0.25, 0.005], 0.040, 0.052, 0.045, 0, 0, 8);
  },
  thigh(mb) {
    mb.paint(MAT.CLOTH, C.hakama);
    pleats(mb, [[0.150, -BODY.thigh - 0.03], [0.142, -0.25], [0.115, 0.03]], 7, 0.13);
  },
  shin(mb) {
    mb.paint(MAT.CLOTH, C.hakama);
    pleats(mb, [[0.172, -0.27], [0.158, -0.12], [0.140, 0.04]], 7, 0.15);
    mb.paint(MAT.CLOTH, dark(C.hakama, 0.5)).lathe([[0.176, -0.295], [0.178, -0.262]], 16);
    mb.paint(MAT.CLOTH, C.tabi).cylinder(0.042, 0.056, -BODY.shin, -0.2, 8);
    for (const y of [-0.31, -0.355]) mb.paint(MAT.CLOTH, C.trim).cylinder(0.052, 0.054, y, y + 0.014, 8);
  },
  foot(mb) {
    mb.paint(MAT.CLOTH, C.tabi).blob([0, -0.030, 0.045], 0.048, 0.042, 0.115, 0, 0, 9);
    mb.paint(MAT.WOOD, C.sandal).box(0, -0.070, 0.045, 0.105, 0.022, 0.27);
    mb.paint(MAT.CLOTH, C.cord).beam([-0.045, -0.055, 0.03], [0, 0.0, 0.10], 0.010, 0.010, 4).beam([0.045, -0.055, 0.03], [0, 0.0, 0.10], 0.010, 0.010, 4);
  },
  sword(mb) {
    // Wrapped grip, round guard, curved single-edged blade with a brighter edge.
    for (let i = 0; i < 6; i++) mb.paint(MAT.CLOTH, i % 2 ? C.under : C.trim).box(0, 0.17 - i * 0.042, 0, 0.034, 0.042, 0.044);
    mb.paint(MAT.METAL, C.gold).box(0, 0.200, 0, 0.040, 0.022, 0.050);
    mb.at(translation(0, -0.075, 0), () => mb.cylinder(0.058, 0.058, 0, 0.016, 12));
    const n = 9, at = (t) => [0, -0.075 - t * 0.98, 0.10 * t * t];
    for (let i = 0; i < n; i++) {
      const a = at(i / n), b = at((i + 1) / n), w = (t) => (t > 0.98 ? 0.004 : 0.034), k = w(i / n), l = w((i + 1) / n);
      for (const s of [-1, 1]) {
        mb.paint(MAT.METAL, dark(C.steel, 0.55)).quad([s * 0.013, a[1], a[2] + k], [s * 0.013, b[1], b[2] + l], [s * 0.013, b[1], b[2]], [s * 0.013, a[1], a[2]]);
        mb.paint(MAT.METAL, C.steel).quad([s * 0.013, a[1], a[2]], [s * 0.013, b[1], b[2]], [0, b[1], b[2] - l], [0, a[1], a[2] - k]);
      }
      mb.paint(MAT.METAL, dark(C.steel, 0.7)).quad([-0.013, a[1], a[2] + k], [0.013, a[1], a[2] + k], [0.013, b[1], b[2] + l], [-0.013, b[1], b[2] + l]);
    }
  },
};

/** Build every body part once. Returns name -> GPU mesh. */
export function buildSamurai(renderer) {
  const make = (fn, side) => {
    const mb = new MeshBuilder();
    fn(mb, side);
    return renderer.mesh(mb.build());
  };
  return {
    torso: make(parts.torso), head: make(parts.head),
    upperArmR: make(parts.upperArm, -1), upperArmL: make(parts.upperArm, 1), foreArm: make(parts.foreArm),
    thigh: make(parts.thigh), shin: make(parts.shin), foot: make(parts.foot), sword: make(parts.sword),
  };
}
