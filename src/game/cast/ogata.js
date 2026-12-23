import { MAT } from '../../engine/materials.js';
import { add, lerp, mul, noise2, normalize, rotZ, scale, smoothstep, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, sandalFoot, shade, tube } from '../figure.js';
import { skirt, strip } from '../garments.js';
import { FROM_BACK, READY, k } from '../moves.js';
import { bareArm, gaiters, gathered, hangAt, robe, wrapping } from '../wardrobe.js';

const C = {
  skin: [0.74, 0.44, 0.31], burn: [0.50, 0.21, 0.16], soot: [0.085, 0.060, 0.055], robe: [0.40, 0.135, 0.040], char: [0.060, 0.038, 0.032], pants: [0.105, 0.080, 0.080], bronze: [0.36, 0.27, 0.12], green: [0.16, 0.33, 0.26], iron: [0.150, 0.150, 0.165],
  rope: [0.74, 0.62, 0.40], paper: [0.92, 0.90, 0.84], bead: [0.21, 0.075, 0.045], beadPale: [0.78, 0.68, 0.48], wood: [0.24, 0.135, 0.075], cord: [0.54, 0.060, 0.050], wrap: [0.50, 0.42, 0.31], ink: [0.050, 0.050, 0.070], lash: [0.03, 0.02, 0.02],
};
/** Flames that caught him once: up from the left hip and across the chest. */
const scorched = (a, y) => { const x = Math.sin(a - 0.5), n = noise2(a * 3.1 + 4, y * 11) * 0.6 + noise2(a * 9, y * 30) * 0.4; return smoothstep(0.42, 0.62, 0.55 * x + 0.42 - (y - 1.05) * 1.05 + (n - 0.5) * 0.75); };
const F = face({
  skin: C.skin, hair: [0.05, 0.035, 0.03], iris: [0.34, 0.20, 0.06], jaw: 1.22, wide: 1.10, nose: 1.22, eyeOpen: 0.70, eyeSize: 0.90, eyeTilt: 0.0012, brow: 1.5, browTilt: 0.0090, cheek: 1.9, stubble: 0.25, tired: 1.2, blush: 0.4, wrinkles: 0.30, neck: 1.62,
  // A bell, burned into his forehead by the monks of the first temple.
  tint: (x, y, a, c) => {
    if (Math.cos(a) < 0) return c;
    const Y = (y - 1.668) / 0.017, w = Y > 0.8 ? 0.0055 * Math.sqrt(Math.max(0, 1 - ((Y - 0.8) / 0.35) ** 2)) : 0.0072 + 0.0040 * Math.max(0, -Y) ** 2, on = Y > -1 && Y < 1.15 && Math.abs(Math.abs(x) - w) < 0.0014 || Math.abs(Y + 1) < 0.10 && Math.abs(x) < 0.0125 || Math.abs(Y + 0.35) < 0.07 && Math.abs(x) < 0.0085;
    return on ? mix(c, C.burn, 0.9) : c;
  },
});
const R = robe({ bulk: 1.26, belly: 0.030 });

/** A piece of a broken temple bell: green bronze, raised bands, a row of studs, a jagged edge. */
function shard(mb, s, { r = 0.150, high = 0.245, span = 1.25, seed = 1 } = {}) {
  const jag = (u) => 0.050 * noise2(u * 9 + seed * 7, seed) + 0.022 * Math.abs(Math.sin(u * 23 + seed)), spot = (u, v, l = 0) => { const a = lerp(-span, span, u), t = v, q = r * (0.78 + 0.30 * t ** 1.6) + l; return [s * (Math.cos(a) * q - 0.045), 0.065 - t * (high - jag(u)) - 0.030 * (1 - Math.cos(a)), Math.sin(a) * q * 1.05]; };
  const tone = (u, v) => mix(mix(C.bronze, C.green, smoothstep(0.35, 0.70, noise2(u * 7 + seed * 3, v * 5) * 0.7 + noise2(u * 19, v * 17) * 0.3)), C.char, 0.55 * smoothstep(0.75, 1, v));
  mb.paint(MAT.METAL, C.bronze).surface(40, 20, (u, v) => spot(u, v), false, tone).surface(40, 6, (u, v) => spot(u, v, -0.012), false, () => C.char);
  for (const e of [0, 1]) mb.surface(2, 14, (u, v) => spot(e, v, -0.012 * u), false, () => C.bronze); mb.surface(40, 1, (u, v) => spot(u, 1, -0.012 * v), false, () => shade(C.bronze, 1.7));
  for (const v of [0.16, 0.20, 0.62, 0.66]) tube(mb.paint(MAT.METAL, C.bronze), Array.from({ length: 17 }, (_, i) => spot(i / 16, v, 0.002)), [0.0036, 0.0036], { sides: 6, segs: 40, tint: (u, t) => tone(t, v) });
  for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { const u = (i + 0.7) / 8.4, v = 0.29 + j * 0.115; mb.paint(MAT.METAL, tone(u, v)).blob(spot(u, v, 0.006), 0.0092, 0.0092, 0.0092, 0, 0, 9); }
}

const parts = {
  /** Bare to the waist: chest, belly and back like something carved to hold up a gate. */
  torso(mb) {
    const g = (d, s) => Math.exp(-(d * d) / (s * s));
    const flesh = (a, y) => {
      const A = a > Math.PI ? a - Math.PI * 2 : a, x = Math.abs(A), back = Math.PI - x, front = Math.cos(a) > -0.2;
      let h = 0;
      if (front) {
        h += 0.030 * g(x - 0.46, 0.42) * smoothstep(1.225, 1.262, y) * smoothstep(1.425, 1.345, y) - 0.010 * g(x, 0.055) * smoothstep(1.13, 1.25, y) * smoothstep(1.42, 1.38, y) - 0.013 * g(y - 1.238, 0.012) * g(x - 0.45, 0.42);
        for (const [r, w] of [[1.200, 0.9], [1.145, 1], [1.090, 1], [1.038, 0.8]]) h += 0.0125 * w * g(y - r, 0.021) * g(x - 0.22, 0.17);
        h += 0.007 * g(x - 0.98, 0.18) * Math.max(0, Math.sin((y - x * 0.05) * 120)) * smoothstep(1.06, 1.12, y) * smoothstep(1.26, 1.20, y) + 0.010 * g(x - 0.70, 0.20) * g(y - 1.035, 0.050);
      } else h += 0.018 * g(back - 0.62, 0.40) * g(y - 1.325, 0.055) + 0.022 * g(back - 0.95, 0.34) * g(y - 1.205, 0.085) - 0.016 * g(back, 0.085) * smoothstep(1.43, 1.36, y) + 0.012 * g(back - 0.20, 0.11) * g(y - 1.090, 0.080);
      h += 0.024 * g(y - 1.420, 0.036) * g(x - 1.45, 0.80) + 0.016 * scorched(a, y) * (noise2(a * 11, y * 52) - 0.5);
      return h;
    };
    mb.paint(MAT.SKIN, C.skin).surface(150, 76, (u, v) => { const a = u * Math.PI * 2, y = lerp(0.98, 1.476, v), { p, n } = R.on(a, y); return add(p, scale(n, flesh(a, y))); }, false, (u, v) => {
      const a = u * Math.PI * 2, y = lerp(0.98, 1.476, v), b = scorched(a, y), c = shade(C.skin, 0.90 + flesh(a, y) * 13 + 0.10 * noise2(a * 5, y * 20)), A = a > Math.PI ? a - Math.PI * 2 : a;
      const nip = Math.hypot((Math.abs(A) - 0.62) * 0.20, y - 1.272) < 0.0095 ? 1 : 0;
      return mix(mix(mix(c, [0.44, 0.20, 0.15], nip * 0.8), mix(C.burn, [0.72, 0.42, 0.33], noise2(a * 13, y * 60)), b * 0.9), C.soot, 0.30 * noise2(a * 4 + 9, y * 12) * smoothstep(1.25, 1.02, y));
    });
    mb.paint(MAT.SKIN, C.soot).blob([0, 1.062, R.front(0, 1.062) - 0.001], 0.0075, 0.0100, 0.006, 0, 0, 9);
    // Old cuts.
    for (const pts of [[[-0.90, 1.350], [-0.45, 1.300], [0.05, 1.235]], [[0.30, 1.385], [0.62, 1.330], [0.80, 1.250]], [[2.4, 1.38], [2.9, 1.26], [3.3, 1.14]], [[3.9, 1.35], [3.6, 1.22], [3.45, 1.12]]]) tube(mb.paint(MAT.SKIN, [0.90, 0.60, 0.48]), Array.from({ length: 9 }, (_, i) => { const t = i / 8, a = lerp(lerp(pts[0][0], pts[1][0], t), lerp(pts[1][0], pts[2][0], t), t), y = lerp(lerp(pts[0][1], pts[1][1], t), lerp(pts[1][1], pts[2][1], t), t); return R.on(a, y, flesh((a + Math.PI * 2) % (Math.PI * 2), y) + 0.0002).p; }), (t) => 0.0042 * Math.sin(Math.PI * Math.min(0.96, Math.max(0.04, t))) ** 0.6, { sides: 5, segs: 26 });
    // Prayer beads taken from eleven temples, each as big as a plum, worn like a bandolier.
    for (let i = 0; i < 40; i++) { const t = (i / 40) * Math.PI * 2, front = Math.cos(t) >= 0, a = front ? Math.sin(t) * -1.12 : Math.PI + Math.sin(t) * -1.12 * -1, y = 1.235 + Math.sin(t) * 0.185, big = i % 10 === 0, r = big ? 0.0300 : 0.0205, { p, n } = R.on(a, y, r * 0.8 + 0.018); mb.paint(MAT.LACQUER, big ? C.beadPale : shade(C.bead, 0.8 + (i % 4) * 0.18)).blob(p, r, r, r, 0, 0, 14); if (big) for (const e of [-1, 1]) mb.paint(MAT.METAL, C.bronze).blob(add(p, scale(n, r * 0.72)), 0.008, 0.008, 0.005, 0, 0, 8); }
    // Sacred rope, stolen, and tied round him as if he were the shrine.
    for (const k2 of [0, 1, 2]) mb.paint(MAT.CLOTH, C.rope).surface(120, 8, (u, v) => { const a = u * Math.PI * 2, w = a * 13 + k2 * Math.PI * 2 / 3, b = v * Math.PI * 2, { p, n } = R.on(a, 1.005, 0.040), y = 1.000 + Math.sin(w) * 0.019, o = Math.cos(w) * 0.019; return add(p, [n[0] * (o + Math.cos(b) * 0.021), y - p[1] + Math.sin(b) * 0.021, n[2] * (o + Math.cos(b) * 0.021)]); }, false, (u, v) => shade(C.rope, 0.70 + 0.45 * Math.abs(Math.sin(v * Math.PI * 2 + u * 260))));
    for (const s of [-1, 1]) for (let i = 0; i < 12; i++) mb.paint(MAT.CLOTH, shade(C.rope, 0.8 + (i % 3) * 0.2)).beam([s * 0.030, 0.985, -0.245], [s * (0.050 + (i % 4) * 0.012), 0.860 - (i % 3) * 0.020, -0.275 - (i % 5) * 0.010], 0.0055, 0.0030, 5);
    // Folded paper streamers, scorched at the ends.
    for (const a of [-0.62, 0.02, 0.66, 1.75, -1.75]) { const { p, n } = R.on(a, 1.0, 0.066), e = [n[2], 0, -n[0]]; for (let j = 0; j < 4; j++) { const o = (j % 2 ? 1 : -1) * 0.013, y = 0.966 - j * 0.040, q = (x, h, l) => add([p[0], y + h, p[2]], add(scale(e, o + x), [n[0] * (l * 2.6 + 0.022), 0, n[2] * (l * 2.6 + 0.022)])); mb.paint(MAT.PLASTER, mix(C.paper, C.char, j === 3 ? 0.75 : j * 0.08)).quad(q(-0.019, 0.022, 0.004 + j * 0.006), q(0.019, 0.022, 0.004 + j * 0.006), q(0.019, -0.022, 0.010 + j * 0.006), q(-0.019, -0.022, 0.010 + j * 0.006)); } }
  },
  head(mb) {
    buildFace(mb, F);
    // Shaved, with the shadow of the hair that would grow there, and rows of old incense burns.
    mb.paint(MAT.SKIN, C.skin).surface(72, 18, (u, v) => { const a = (u * 2 - 1) * Math.PI, y = lerp(1.672 - 0.110 * smoothstep(0.8, 2.2, Math.abs(a)), F.skull.y1, v ** 0.85), p = F.skull.point(a, y); return add(p, scale(normalize([p[0], (p[1] - 1.6) * 0.9, p[2]]), 0.0016 * smoothstep(0, 0.10, v))); }, false, (u, v) => mix(C.skin, [0.30, 0.20, 0.17], 0.42 * smoothstep(0, 0.12, v)));
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { const p = F.skull.point((j ? 0.5 : -0.5) * 0.55, 1.694 + i * 0.0075); mb.paint(MAT.SKIN, C.burn).blob([p[0], p[1] + 0.002, p[2]], 0.0042, 0.0026, 0.0042, 0, 0, 8); }
    // Folds at the back of a neck like a tree.
    for (const y of [1.500, 1.522, 1.545]) tube(mb.paint(MAT.SKIN, shade(C.skin, 0.95)), Array.from({ length: 9 }, (_, i) => { const a = Math.PI + lerp(-0.75, 0.75, i / 8), p = F.skull.point(a, y); return [p[0] * 1.02, y - 0.004 * Math.cos(a - Math.PI), p[2] * 1.0 - 0.006]; }), (t) => 0.0120 * Math.sin(Math.PI * Math.min(0.95, Math.max(0.05, t))) ** 0.5, { sides: 7, segs: 18 });
  },
  lids(mb) { buildLids(mb, F); },
  /** Iron half-mask with a bell-metal grin. Nobody has seen what is behind it. */
  hat(mb) {
    const at = (u, v) => { const a = lerp(-1.42, 1.42, u), y = lerp(1.462, 1.566 + 0.018 * Math.exp(-((a / 0.22) ** 2)) - 0.012 * Math.exp(-(((Math.abs(a) - 0.75) / 0.35) ** 2)), v), p = F.skull.point(a, Math.max(1.4735, y)), l = 0.014 + 0.020 * Math.exp(-((a / 0.34) ** 2)) * Math.sin(v * Math.PI) ** 0.6 + 0.010 * Math.exp(-((a / 0.12) ** 2)) * smoothstep(0.7, 1, v), o = normalize([p[0], 0, p[2]]); return [p[0] + o[0] * l, y, p[2] + o[2] * l]; };
    mb.paint(MAT.METAL, C.iron).surface(56, 26, at, false, (u, v) => mix(shade(C.iron, 0.9 + 0.4 * noise2(u * 20, v * 9)), [0.32, 0.13, 0.07], 0.5 * Math.max(0, noise2(u * 8 + 2, v * 6) * 1.8 - 0.9)));
    tube(mb.paint(MAT.METAL, C.bronze), Array.from({ length: 25 }, (_, i) => at(i / 24, 1)), [0.0046, 0.0046], { sides: 6, segs: 60 });
    // Teeth.
    const mouth = (u, d) => { const p = at(lerp(0.30, 0.70, u), 0.52 + d * 0.16 - 0.10 * (1 - (u * 2 - 1) ** 2) * 0), o = normalize([p[0], 0, p[2]]); return add(p, scale(o, 0.002)); };
    mb.paint(MAT.CLOTH, C.lash).surface(24, 4, (u, v) => mouth(u, (v - 0.5) * 2.0 * Math.sin(Math.PI * lerp(0.06, 0.94, u)) ** 0.4));
    for (let i = 0; i < 10; i++) for (const e of [-1, 1]) { const u = (i + 0.5) / 10, h = Math.sin(Math.PI * lerp(0.06, 0.94, u)) ** 0.4, long = i === 2 || i === 7; mb.paint(MAT.METAL, shade(C.bronze, 2.1)).beam(mouth(u, e * 1.02 * h), mouth(u, e * (long ? -0.15 : 0.10) * h), 0.0066, long ? 0.0012 : 0.0042, 6); }
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) mb.paint(MAT.METAL, C.bronze).blob(at(0.5 + s * (0.34 + i * 0.05), 0.30 + i * 0.22), 0.0062, 0.0062, 0.0062, 0, 0, 8); tube(mb.paint(MAT.CLOTH, C.cord), [at(0.5 + s * 0.49, 0.72), [s * 0.102, 1.562, -0.030], [s * 0.074, 1.572, -0.092], [0, 1.576, -0.122]], [0.0062, 0.0062], { sides: 6 }); }
    mb.paint(MAT.CLOTH, C.cord).blob([0, 1.576, -0.127], 0.014, 0.012, 0.010, 0.2, 1, 9);
  },
  upperArm(mb, s) { bareArm(mb, s, C.skin, 'upper', 2.0, (u, v, c) => mix(shade(c, 0.92 + 0.12 * noise2(u * 6, v * 6)), C.burn, s > 0 ? 0.75 * smoothstep(0.50, 0.70, noise2(u * 5 + 2, v * 5)) : 0)); for (const y of [-0.215, -0.228]) mb.at(translation(0, y, 0), () => mb.paint(MAT.CLOTH, C.rope).lathe([[0.066, -0.006], [0.074, 0], [0.066, 0.006]], 22)); },
  sode(mb, s) { mb.at(mul(translation(s * 0.030, 0.030, 0), rotZ(s * 0.16)), () => { shard(mb, s, { seed: s > 0 ? 1 : 3, high: s > 0 ? 0.260 : 0.205 }); for (const z of [-0.075, 0.075]) tube(mb.paint(MAT.CLOTH, C.rope), [[s * 0.085, 0.045, z], [s * 0.020, 0.066, z * 0.9], [-s * 0.080, 0.040, z * 0.7]], [0.0110, 0.0110], { sides: 7 }); }); },
  foreArm(mb, s) {
    bareArm(mb, s, C.skin, 'fore', 2.1); wrapping(mb, -0.190, -0.090, 0.046, 0.058, C.wrap, { turns: 5, dirt: 1 });
    // The shackles he broke. He kept them on.
    mb.at(translation(0, -0.196, 0), () => mb.paint(MAT.METAL, C.iron).lathe([[0.043, -0.020], [0.054, -0.018], [0.056, 0], [0.054, 0.018], [0.043, 0.020]], 24, 1.05));
    for (let i = 0; i < 5; i++) { const p = [s * (0.060 + i * 0.004), -0.205 - i * 0.026, 0.006 * Math.sin(i * 2)], w = i % 2; mb.paint(MAT.METAL, shade(C.iron, 1.2)).surface(14, 6, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, q = 1 + Math.cos(b) * 0.30, X = Math.cos(a) * 0.0100 * q, Y = Math.sin(a) * 0.0165 * q, Z = Math.sin(b) * 0.0036; return add(p, w ? [X, Y, Z] : [Z, Y, X]); }); }
  },
  fist(mb, s) { fist(mb, C.skin, s); },
  palm(mb, s) { openHand(mb, C.skin, s, 1.4); },
  thigh(mb) { gathered(mb, C.pants, 'thigh', { wide: 1.26 }); },
  shin(mb) { gathered(mb, C.pants, 'shin', { wide: 1.22 }); gaiters(mb, C.wrap, C.rope, { bulk: 1.22 }); },
  foot(mb, s) { sandalFoot(mb, { sock: C.wrap, straw: [0.50, 0.38, 0.22], cord: C.rope }, s); },
  /** The clapper of the bell at the first temple, on a roof beam from the second. */
  weapon(mb) {
    mb.paint(MAT.WOOD, C.wood).cylinder(0.0190, 0.0205, -0.860, 0.300, 14);
    for (let i = 0; i < 26; i++) mb.at(translation(0, -0.080 + i * 0.0145, 0), () => mb.paint(MAT.CLOTH, i % 2 ? C.wrap : shade(C.wrap, 0.65)).lathe([[0.0200, -0.007], [0.0235, 0], [0.0200, 0.007]], 12));
    const rows = [[0.0, -1.235], [0.070, -1.225], [0.118, -1.165], [0.128, -1.100], [0.112, -1.030], [0.078, -0.965], [0.050, -0.900], [0.040, -0.840], [0.030, -0.800], [0.021, -0.795]];
    mb.paint(MAT.METAL, C.bronze).surface(44, 36, (u, v) => { const a = u * Math.PI * 2, f = v * 9, i = Math.min(8, Math.floor(f)), t = f - i, q = lerp(rows[i][0], rows[i + 1][0], t); return [Math.cos(a) * q, lerp(rows[i][1], rows[i + 1][1], t), Math.sin(a) * q]; }, false, (u, v) => mix(mix(C.bronze, C.green, smoothstep(0.42, 0.72, noise2(u * 9 + 1, v * 8))), shade(C.bronze, 2.0), 0.6 * smoothstep(0.34, 0.26, Math.abs(v - 0.30) * 2.2) * noise2(u * 7, v * 5)));
    for (const [y, q] of [[-1.160, 0.120], [-1.040, 0.116], [-0.935, 0.066]]) mb.at(translation(0, y, 0), () => mb.paint(MAT.METAL, C.iron).lathe([[q - 0.004, -0.014], [q + 0.009, -0.010], [q + 0.009, 0.010], [q - 0.004, 0.014]], 36));
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; mb.paint(MAT.METAL, shade(C.iron, 1.5)).blob([Math.cos(a) * 0.130, -1.160, Math.sin(a) * 0.130], 0.0092, 0.0092, 0.0092, 0, 0, 8); }
    for (let i = 0; i < 5; i++) { const a = i * 1.26, q = 0.128; for (let j = 0; j < 3; j++) mb.paint(MAT.METAL, C.char).box(Math.cos(a) * q, -1.075 - j * 0.017, Math.sin(a) * q, 0.012 - j * 0.002, 0.0032, 0.012); }      // what is left of the prayer cast into it
    for (const y of [-0.700, -0.770]) mb.at(translation(0, y, 0), () => mb.paint(MAT.METAL, C.iron).lathe([[0.0195, -0.012], [0.0260, 0], [0.0195, 0.012]], 14));
    mb.at(translation(0, 0.300, 0), () => mb.paint(MAT.METAL, C.iron).lathe([[0.0200, -0.014], [0.0270, 0], [0.0200, 0.014], [0, 0.017]], 14));
  },
};

export default {
  id: 'ogata', name: 'Ogata the Bell-Breaker', role: 'Temple burner, 45', scale: 1.33, head: 0.93, shoulders: 1.24, roomy: 1.0,
  about: 'A giant who carries the clapper of a temple bell as a hammer. He has burned eleven temples, and wears a piece of each.',
  parts, weapon: { kind: 'held', two: true, reach: 1.22, grip: 0.20, carry: hangAt([-0.190, 1.560, -0.330], [0.36, -0.93, 0], [0, 0, -1]) }, fitted: true, reveal: 'Take off the iron mask',
  rest: { R: [-0.440, 1.000, 0.080], palmR: [0.75, 0, -0.65], L: [0.440, 1.000, 0.080], palmL: [-0.75, 0, -0.65], body: [0.05, 0, 0], head: [0.04, 0, 0], splay: [0.40, 0.40], fL: [0.190, 0.04, 0, 0], fR: [-0.190, -0.03, 0, 0], hold: 0.2 }, gait: { stride: 0.94, stoop: 0.05 },
  moves: {
    ...FROM_BACK,
    slam: { sword: 'out', time: 2.1, cancel: 1.7, blend: 0.2, hit: [0.92], trail: [0.80, 0.98], heavy: true, pace: 0, on: [[0.94, 'thud'], [0.94, 'parry']], push: [[0.76, 4]], keys: [
      k(0, { hip: [0, -0.10, 0], body: [0.10, -0.30, 0], R: [-0.14, 1.30, 0.26], blade: [-0.5, 0.7, -0.2], two: [1] }), k(0.55, { hip: [0, 0.02, -0.05], body: [-0.34, -0.12, 0], head: [-0.10, 0, 0], R: [-0.06, 1.72, 0.20], blade: [-0.10, 0.55, -0.83], two: [1], fL: [0.18, 0.02, 0, 0], fR: [-0.18, -0.20, 0, 0.3] }),
      k(0.78, { hip: [0, 0.04, -0.03], body: [-0.38, 0, 0], head: [-0.10, 0, 0], R: [0.0, 1.76, 0.18], blade: [0.0, 0.40, -0.92], two: [1], fL: [0.18, 0.02, 0, 0.5], fR: [-0.18, 0.10, 0.20, -0.1] }), k(0.88, { hip: [0, -0.16, 0.08], body: [0.40, 0, 0], R: [0.0, 1.36, 0.46], blade: [0.0, 0.40, 0.92], two: [1] }),
      k(0.95, { hip: [0, -0.38, 0.10], body: [0.88, 0, 0], level: [0.6], R: [0.0, 1.06, 0.42], blade: [0.0, 0.12, 0.99], two: [1], fL: [0.22, -0.34, 0, 0.8], fR: [-0.20, 0.36, 0, 0], splay: [0.4, 0.4] }), k(1.45, { hip: [0, -0.39, 0.10], body: [0.90, 0, 0], level: [0.6], R: [0.0, 1.06, 0.41], blade: [0.0, 0.12, 0.99], two: [1], fL: [0.22, -0.34, 0, 0.8], fR: [-0.20, 0.36, 0, 0], splay: [0.4, 0.4] }), k(2.1, READY)] },
    crack: { calm: true, time: 2.2, cancel: 1.8, blend: 0.2, legs: true, pace: 0.2, on: [[0.75, 'tag'], [1.25, 'tag']], keys: [k(0, {}), k(0.5, { R: [-0.060, 1.250, 0.330], palmR: [0.9, 0, -0.3], L: [0.060, 1.250, 0.330], palmL: [-0.9, 0, -0.3], head: [0.10, 0, 0.0], body: [0.06, 0, 0] }), k(0.75, { R: [-0.020, 1.240, 0.310], palmR: [0.9, 0, -0.3], L: [0.030, 1.250, 0.320], palmL: [-0.9, 0, -0.3], head: [0.08, 0, 0.26], body: [0.04, 0.06, 0] }), k(1.25, { R: [-0.030, 1.250, 0.320], palmR: [0.9, 0, -0.3], L: [0.020, 1.240, 0.310], palmL: [-0.9, 0, -0.3], head: [0.08, 0, -0.26], body: [0.04, -0.06, 0] }), k(2.2, {})] },
  },
  signature: { 'Break the ground': 'slam', 'Crack his neck': 'crack' },
  cloth: [
    // What is left of a monk's robe, tied at the waist and burned to the knee.
    skirt({ waist: [0.985, 0.236], hem: [0.560, 0.390], squash: 0.94, legs: 1.12, rows: 6, fine: 5, color: (u, v) => { const edge = 0.80 + 0.17 * noise2(u * 19, 3); return v > edge ? mix(C.char, [0.42, 0.11, 0.03], Math.max(0, 1 - (v - edge) * 22)) : mix(shade(C.robe, 0.82 + 0.32 * noise2(u * 26, v * 6)), C.char, 0.8 * smoothstep(edge - 0.32, edge, v)); }, folds: (u, v) => 0.007 * Math.min(1, v * 2) * Math.sin(u * 126 + Math.sin(u * 17) * 2) }),
    // Its empty sleeves, knotted in front.
    ...[-1, 1].map((s) => strip({ cols: 3, rows: 8, shape: 'long', legs: 1.12, sail: 0.4, radius: 0.034, rest: (i, t) => [s * (0.055 + 0.030 * t) + (i - 1) * lerp(0.028, 0.062, t), 0.975 - t * (s > 0 ? 0.46 : 0.38), 0.250 + 0.060 * t], color: (u, v) => mix(shade(C.robe, 0.85 + 0.25 * Math.sin(v * 9 + u * 5)), C.char, smoothstep(0.62, 0.95, v + 0.15 * noise2(u * 7, v * 5))) })),
  ],
};
