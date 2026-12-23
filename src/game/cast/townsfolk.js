import { MAT } from '../../engine/materials.js';
import { lerp, mul, noise2, rotX, rotZ, translation } from '../../engine/math.js';
import { buildFace, buildLids, face, fist, mix, openHand, sandalFoot, scalp, shade, tube } from '../figure.js';
import { skirt } from '../garments.js';
import { FEET, FROM_BACK, READY, k } from '../moves.js';
import { bareArm, bareShin, beard, bun, gaiters, gathered, girdle, hairline, hangAt, headscarf, lapels, mend, moustache, neckWrap, openChest, robe, robeCloth, rolledSleeve, sash, upperSleeve, wideSleeve, wrapping } from '../wardrobe.js';

/**
 * People without a name in the story: hired men, people in a crowd, a crier, a messenger. They share one
 * recipe and are built from fewer pieces than the main cast, since many of them are on screen at once.
 */
const HAIR = [0.045, 0.040, 0.050], GREY = [0.50, 0.49, 0.48], WOOD = [0.34, 0.23, 0.14], IRON = [0.26, 0.26, 0.29], STRAW = [0.66, 0.52, 0.30];

/** What hired men fight with. All of it hangs along -Y from the hand. */
const WEAPONS = {
  club: (mb) => {
    mb.paint(MAT.WOOD, WOOD).beam([0, 0.10, 0], [0, -0.82, 0], 0.017, 0.034, 9);
    for (const y of [-0.60, -0.72]) mb.paint(MAT.METAL, IRON).beam([0, y, 0], [0, y - 0.05, 0], 0.038, 0.040, 10);
    mb.paint(MAT.CLOTH, STRAW).beam([0, 0.05, 0], [0, -0.07, 0], 0.022, 0.022, 8);
  },
  pole: (mb) => {
    mb.paint(MAT.WOOD, shade(WOOD, 1.3)).beam([0, 0.62, 0], [0, -1.10, 0], 0.016, 0.016, 8);
    mb.paint(MAT.METAL, [0.62, 0.62, 0.66]).tri([-0.030, -1.09, 0.004], [0.030, -1.09, 0.004], [0, -1.34, 0], [0, 0, 1]).tri([0.030, -1.09, -0.004], [-0.030, -1.09, -0.004], [0, -1.34, 0], [0, 0, -1]);
    mb.paint(MAT.CLOTH, [0.50, 0.12, 0.09]).beam([0, -1.02, 0], [0, -1.10, 0], 0.023, 0.026, 8);
  },
  cleaver: (mb) => {
    mb.paint(MAT.WOOD, WOOD).beam([0, 0.09, 0], [0, -0.09, 0], 0.015, 0.017, 8);
    mb.paint(MAT.METAL, [0.55, 0.55, 0.60]).box(0, -0.34, -0.012, 0.007, 0.50, 0.072);
    mb.paint(MAT.METAL, [0.95, 0.95, 1.0]).box(0, -0.34, -0.050, 0.003, 0.49, 0.012);
  },
};

const raised = { hip: [0, -0.04, -0.05], body: [-0.13, -0.42, 0.03], R: [-0.17, 1.62, 0.14], blade: [-0.30, 0.78, -0.55], fL: [0.15, 0.24, 0, 0], fR: [-0.16, -0.24, 0, 0.3] };
const low = { hip: [0, -0.20, 0.09], body: [0.42, 0.24, 0], R: [0.06, 1.02, 0.42], blade: [0.18, -0.30, 0.93], ...FEET.deepR };
const drawnBack = { hip: [0, -0.16, -0.10], body: [0.10, -0.62, 0], R: [-0.22, 1.10, -0.02], blade: [0.10, 0.05, 0.99], fL: [0.15, 0.26, 0, 0], fR: [-0.16, -0.30, 0, 0.4] };
const thrustOut = { hip: [0, -0.18, 0.12], body: [0.26, 0.20, 0], R: [-0.02, 1.20, 0.56], blade: [0.04, 0.0, 1], ...FEET.deepR };
/** Slow, wide blows that can be seen coming. `two` is 1 with both hands on the weapon. */
export const brawl = (two) => ({
  ...FROM_BACK,
  chop: { sword: 'out', time: 1.35, cancel: 1.30, blend: 0.16, hit: [0.74], trail: [0.66, 0.84], push: [[0.62, 4.6]], pace: 0, dull: true, keys: [
    k(0, READY, { two: [two] }), k(0.34, raised, { two: [two] }), k(0.60, raised, { two: [two], body: [-0.17, -0.48, 0.03] }), k(0.76, low, { two: [two] }), k(1.02, low, { two: [two] }), k(1.35, READY, { two: [two] })] },
  poke: { sword: 'out', time: 1.25, cancel: 1.20, blend: 0.16, hit: [0.66], trail: [0.58, 0.72], push: [[0.54, 6.2]], pace: 0, dull: true, keys: [
    k(0, READY, { two: [two] }), k(0.32, drawnBack, { two: [two] }), k(0.54, drawnBack, { two: [two], hip: [0, -0.19, -0.13] }), k(0.67, thrustOut, { two: [two] }), k(0.92, thrustOut, { two: [two] }), k(1.25, READY, { two: [two] })] },
  /** Taunting: weapon on the shoulder, chin up. */
  jeer: { calm: true, time: 1.9, cancel: 1.5, blend: 0.2, legs: true, pace: 0.6, keys: [k(0, {}), k(0.35, { head: [-0.20, 0.14, 0.06], body: [-0.08, 0.10, 0], R: [-0.34, 1.20, 0.26], palmR: [0.1, 0.9, 0.3] }), k(1.2, { head: [-0.16, -0.10, -0.05], body: [-0.08, -0.06, 0], R: [-0.40, 1.24, 0.22], palmR: [0.1, 0.9, 0.3] }), k(1.9, {})] },
});

const crowdMoves = {
  /** Leans in and spits on the ground. */
  spit: { calm: true, time: 1.3, cancel: 1.0, blend: 0.12, legs: true, pace: 0.4, keys: [k(0, {}), k(0.28, { body: [-0.10, 0, 0], head: [-0.16, 0, 0] }), k(0.46, { body: [0.30, 0, 0], head: [0.24, 0, 0] }), k(0.75, { body: [0.22, 0, 0], head: [0.18, 0, 0] }), k(1.3, {})] },
  /** Backs off with both hands up. */
  shrink: { calm: true, time: 2, loop: [0.4, 1.8], blend: 0.2, out: 0.3, legs: true, pace: 0.9, keys: [k(0, {}), ...[0.4, 1.1, 1.8].map((t, i) => k(t, { body: [-0.12 - (i % 2) * 0.03, 0, 0], head: [0.06, 0, 0], R: [-0.17, 1.30, 0.30], palmR: [0.1, 0.1, 1], L: [0.17, 1.30, 0.30], palmL: [-0.1, 0.1, 1], fingers: [1] }))] },
  /** Holds a paper up in both hands and reads from it. */
  read: { calm: true, time: 4, loop: [0.5, 3.9], blend: 0.25, out: 0.4, legs: true, pace: 0.4, keys: [k(0, {}), ...[0.5, 1.6, 2.8, 3.9].map((t, i) => k(t, { R: [-0.165, 1.24, 0.34], palmR: [0.9, 0.1, -0.3], L: [0.165, 1.24, 0.34], palmL: [-0.9, 0.1, -0.3], head: [[0.12, -0.08, 0.12, 0.12][i], [0, 0.20, -0.16, 0][i], 0], body: [-0.03, 0, 0] }))] },
};

/** `o`: colors robe, trim, under, sash, pants; look: hair, beard, legs, sleeves, weapon, face numbers, size. */
export function townsperson(o) {
  const {
    id, name, role, about, robe: cloth, trim = shade(cloth, 0.5), under = [0.62, 0.57, 0.48], band: belt = [0.20, 0.16, 0.13], pants = [0.17, 0.16, 0.19], skin = [0.80, 0.55, 0.41], hair = HAIR,
    top = 'knot', whiskers, legs = 'pants', sleeves = 'short', weapon, bulk = 1, belly = 0.01, muscle = 0.7, dirt = 0.5, scale = 1, features = {}, patch, scarf, open = false, scroll = false, moves = {},
  } = o;
  const F = face({ skin, hair, ...features }), R = robe({ bulk, belly, low: open ? 1.12 : 1.24 }), limb = weapon ? muscle + 0.3 : muscle;
  const parts = {
    torso(mb) {
      robeCloth(mb, R, cloth, { dirt });
      if (open) openChest(mb, R, skin, 1.13); else openChest(mb, R, skin);
      lapels(mb, R, open ? cloth : under, trim, { high: legs === 'skirt' });
      sash(mb, R, belt, { turns: 2, bottom: 0.985 });
      if (patch) mend(mb, R, patch[0], patch[1], 0.36, 0.075, shade(cloth, 1.7), under);
      if (scarf) neckWrap(mb, scarf, { turns: 2 });
    },
    head(mb) {
      buildFace(mb, F);
      if (top === 'bald') { for (const s of [-1, 1]) mb.paint(MAT.CLOTH, shade(hair, 1.4)).surface(8, 6, (u, v) => { const a = s * lerp(1.45, 3.0, u), y = lerp(1.560, 1.606, v), p = F.skull.point(a, y); return [p[0] * 1.012, y, p[2] * 1.012]; }); }
      else {
        scalp(mb, F, hairline([1.672, 1.642, 1.590, 1.604, 1.512]), { gather: [0, 1.672, -0.112], thick: 0.0065 });
        if (top === 'knot') tube(mb.paint(MAT.CLOTH, hair), [[0, 1.668, -0.118], [0, 1.722, -0.098], [0, 1.730, -0.050]], [0.015, 0.012], { sides: 8, segs: 9 });
        if (top === 'bun') bun(mb, hair, [0, 1.672, -0.118], 0.040, { cord: trim });
      }
      if (whiskers === 'beard') { beard(mb, F, hair, { len: 0.045, n: 34, full: 0.8, r: 0.0055 }); moustache(mb, F, hair, { n: 6, r: 0.0042 }); }
      if (whiskers === 'moustache') moustache(mb, F, hair, { n: 7, len: 0.034, r: 0.0040 });
    },
    lids(mb) { buildLids(mb, F); },
    upperArm(mb, s) { upperSleeve(mb, s, cloth, { bulk: Math.max(0.9, bulk), dirt }); },
    foreArm(mb, s) {
      if (sleeves === 'wide') { wideSleeve(mb, s, cloth, under, trim, { wide: 0.95, long: 0.95 }); mb.paint(MAT.SKIN, skin).cylinder(0.026, 0.032, -0.212, -0.05, 9); return; }
      bareArm(mb, s, skin, 'fore', limb); rolledSleeve(mb, s, cloth, under);
      if (weapon) wrapping(mb, -0.205, -0.090, 0.034, 0.045, under, { turns: 5, dirt: 0.8 });
    },
    fist(mb, s) { fist(mb, skin, s); },
    palm(mb, s) { openHand(mb, skin, s, 1.3); },
    foot(mb, s) { sandalFoot(mb, { sock: legs === 'skirt' ? under : shade(skin, 0.85), straw: STRAW, cord: belt }, s); },
  };
  if (legs === 'pants') Object.assign(parts, { thigh(mb) { gathered(mb, pants, 'thigh', { wide: 1.02 }); }, shin(mb) { gathered(mb, pants, 'shin'); gaiters(mb, under, belt); } });
  else parts.shin = (mb) => bareShin(mb, skin, { muscle: 0.1, top: -0.20 });
  if (top === 'scarf') parts.hat = (mb) => headscarf(mb, F, trim);
  if (top === 'straw' || top === 'low') parts.hat = (mb) => {
    // Wide straw hat, or a black lacquered one for men on the Regent's business.
    const wide = top === 'straw' ? 0.30 : 0.235, tone = top === 'straw' ? STRAW : [0.05, 0.05, 0.06];
    mb.paint(top === 'straw' ? MAT.STRAW : MAT.LACQUER, tone).at(translation(0, 1.660, -0.006), () => mb.lathe([[wide, -0.012], [wide * 0.99, 0.004], [wide * 0.55, 0.066], [0.035, 0.118], [0, 0.124]], 26));
    mb.paint(MAT.CLOTH, shade(tone, 0.45)).at(translation(0, 1.654, -0.006), () => mb.lathe([[0, 0.100], [wide * 0.5, 0.052], [wide * 0.98, -0.008]], 20));
    for (const s of [-1, 1]) tube(mb.paint(MAT.CLOTH, belt), [[s * 0.090, 1.668, 0.010], [s * 0.080, 1.560, 0.024], [s * 0.030, 1.472, 0.062], [0, 1.466, 0.070]], [0.0045, 0.0045], { sides: 5 });
  };
  if (scroll) parts.scroll = (mb) => {
    mb.paint(MAT.CLOTH, [0.84, 0.79, 0.66]).surface(8, 8, (u, v) => [lerp(-0.145, 0.145, u), 1.24 + lerp(-0.12, 0.14, v), 0.335 + 0.012 * Math.sin(u * Math.PI) + v * 0.02]);
    mb.surface(8, 8, (u, v) => [lerp(-0.145, 0.145, u), 1.24 + lerp(-0.12, 0.14, v), 0.332 + 0.012 * Math.sin(u * Math.PI) + v * 0.02], true);
    for (const y of [1.12, 1.38]) mb.paint(MAT.WOOD, WOOD).beam([-0.17, y, 0.345], [0.17, y, 0.345], 0.011, 0.011, 7);
    for (let i = 0; i < 6; i++) mb.paint(MAT.CLOTH, [0.05, 0.04, 0.05]).box(-0.10 + i * 0.04, 1.255, 0.328, 0.010, 0.17 - (i % 3) * 0.03, 0.002);
  };
  if (weapon) parts.weapon = WEAPONS[weapon];
  const two = weapon === 'pole';
  return {
    id, name, role, about, parts, scale, detail: 0.5, shoulders: legs === 'skirt' ? 0.90 : lerp(1, bulk, 0.8), fitted: top !== 'straw',
    weapon: weapon ? { kind: 'held', two, reach: two ? 1.34 : 0.85, grip: two ? 0.34 : undefined, carry: hangAt(two ? [-0.10, 1.10, -0.21] : [-0.150, 1.46, -0.200], [0.35, two ? 0.92 : -0.92, 0], [0, 0, -1]) } : null,
    gear: scroll ? [{ mesh: 'scroll', on: 'torso', when: 'read' }] : undefined,
    gait: legs === 'skirt' ? { tight: 0.75, stride: 0.8 } : { stride: 0.96 },
    moves: { ...(weapon ? brawl(two ? 1 : 0) : crowdMoves), ...moves },
    cloth: [
      legs === 'skirt'
        ? skirt({ waist: [1.0, 0.180], hem: [0.17, 0.240], rows: 7, legs: 0.62, pleat: 0.010, fine: 1, color: (u, v) => (v > 0.94 ? trim : shade(cloth, 0.86 + 0.24 * noise2(u * 26, v * 6))) })
        : skirt({ waist: [1.0, 0.178 * lerp(1, bulk, 0.7)], hem: [0.735, 0.285 * lerp(1, bulk, 0.7)], fine: 1, color: (u, v) => (v > 0.88 ? trim : mix(shade(cloth, 0.88 + 0.2 * noise2(u * 30, v * 5)), [0.30, 0.24, 0.17], v * dirt * 0.4)) }),
    ],
  };
}

/** Three of Daihachi's hired men. */
export const THUGS = [
  townsperson({ id: 'thug1', name: 'Hired man', role: "One of the Boar's men", about: 'He was a carter until the Boar offered him more for less.', robe: [0.26, 0.17, 0.10], band: [0.42, 0.10, 0.08], weapon: 'club', whiskers: 'beard', bulk: 1.12, belly: 0.03, muscle: 1.2, scale: 1.03, open: true, features: { nose: 1.25, jaw: 1.12, brow: 1.5 }, patch: [2.6, 1.22] }),
  townsperson({ id: 'thug2', name: 'Hired man', role: "One of the Boar's men", about: 'He has a spear from the war and stories about it that are not his.', robe: [0.15, 0.19, 0.17], band: [0.42, 0.10, 0.08], weapon: 'pole', whiskers: 'moustache', top: 'straw', scale: 1.05, features: { nose: 1.1, jaw: 0.92, taper: 0.06 } }),
  townsperson({ id: 'thug3', name: 'Hired man', role: "One of the Boar's men", about: 'The youngest. He keeps looking at the way out.', robe: [0.20, 0.15, 0.22], band: [0.42, 0.10, 0.08], weapon: 'cleaver', top: 'bald', scarf: [0.42, 0.10, 0.08], bulk: 0.96, features: { nose: 0.9, eyeOpen: 1.12, stubble: 0.2, scar: true } }),
];
export const CRIER = townsperson({ id: 'crier', name: 'The crier', role: 'Reads what he is given', about: 'He has a fine voice and no opinions.', robe: [0.10, 0.10, 0.13], trim: [0.62, 0.60, 0.56], band: [0.60, 0.58, 0.54], under: [0.80, 0.78, 0.72], top: 'low', sleeves: 'wide', legs: 'skirt', whiskers: 'moustache', dirt: 0, scroll: true, scale: 1.02, features: { jaw: 0.95, wrinkles: 0.5 } });
export const MESSENGER = townsperson({ id: 'messenger', name: 'The messenger', role: "Rides for the Regent", about: 'Three horses in two days, and he is more afraid of the last room than of the road.', robe: [0.14, 0.15, 0.20], trim: [0.55, 0.53, 0.50], band: [0.50, 0.49, 0.46], pants: [0.11, 0.11, 0.14], scarf: [0.30, 0.30, 0.33], dirt: 0.8, features: { eyeOpen: 1.1, tired: 1 } });
/** People of the river town. */
export const VILLAGERS = [
  townsperson({ id: 'villager1', name: 'Woman of the town', role: 'Sells noodles', about: 'She spits with the others. She lost nobody in the war and says so too often.', robe: [0.24, 0.27, 0.36], trim: [0.44, 0.42, 0.50], top: 'scarf', legs: 'skirt', sleeves: 'wide', scale: 0.92, features: { soft: 0.6, stubble: 0, jaw: 0.94, brow: 0.7, blush: 1.3 } }),
  townsperson({ id: 'villager2', name: 'Man of the town', role: 'Mends boats', about: 'He gave the gravedigger his old hat once.', robe: [0.30, 0.25, 0.17], top: 'knot', whiskers: 'beard', scale: 0.98, features: { wrinkles: 0.6 } }),
  townsperson({ id: 'villager3', name: 'Old man of the town', role: 'Sweeps the shrine', about: 'He does not spit after the last name. Nobody notices.', robe: [0.27, 0.27, 0.25], hair: GREY, top: 'bald', whiskers: 'beard', legs: 'skirt', sleeves: 'wide', scale: 0.93, features: { wrinkles: 1.3, tired: 0.9, eyeOpen: 0.8, browColor: [0.5, 0.49, 0.47] } }),
  townsperson({ id: 'villager4', name: 'Young woman of the town', role: 'Works at the inn', about: 'She was nine when Hinagi burned, and has heard about the eight every winter since.', robe: [0.40, 0.19, 0.17], trim: [0.20, 0.12, 0.14], band: [0.55, 0.46, 0.28], top: 'bun', legs: 'skirt', sleeves: 'wide', scale: 0.93, features: { soft: 0.9, stubble: 0, jaw: 0.90, brow: 0.6, taper: 0.1, eyeSize: 1.06, blush: 1.4 } }),
];
