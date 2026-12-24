import { FEET, HILT, INTO, READY, REST_L, SEIZA, k } from '../moves.js';

/** Movements that belong to scenes. Same format as MOVES in game/moves.js. */
const still = (times, pose) => times.map((t, i) => k(t, pose, i % 2 ? { hip: [pose.hip?.[0] ?? 0, (pose.hip?.[1] ?? 0) - 0.006, pose.hip?.[2] ?? 0] } : {}));
const calm = { calm: true, legs: false, pace: 0 };

const spadeUp = { hip: [0, -0.10, 0], body: [0.24, 0.10, 0], R: [-0.08, 1.12, 0.32], blade: [0.10, -0.95, 0.30], L: [0.06, 0.86, 0.42], palmL: [-0.8, -0.2, -0.3], level: [0.5], ...FEET.ready };
const spadeIn = { hip: [0, -0.26, 0.05], body: [0.62, 0.14, 0], R: [-0.05, 1.00, 0.36], blade: [0.08, -0.80, 0.60], L: [0.05, 0.76, 0.50], palmL: [-0.8, -0.2, -0.3], level: [0.35], ...FEET.deepR };
const spadeLift = { hip: [0, -0.20, 0], body: [0.44, -0.10, 0], R: [-0.16, 1.02, 0.26], blade: [0.30, -0.35, 0.90], L: [0.10, 0.93, 0.44], palmL: [-0.3, 0.9, 0], level: [0.4], ...FEET.ready };
const spadeToss = { hip: [0, -0.10, 0], body: [0.24, 0.62, 0], R: [-0.02, 1.12, 0.34], blade: [0.72, 0.05, 0.70], L: [0.22, 1.10, 0.42], palmL: [-0.3, 0.9, 0], level: [0.5], ...FEET.ready };

const kneel = { ...SEIZA, body: [0.10, 0, 0], head: [0.18, 0, 0], R: [-0.10, 1.03, 0.25], palmR: [0.3, -0.95, 0], L: [0.10, 1.03, 0.25], palmL: [-0.3, -0.95, 0] };
const dip = { ...SEIZA, body: [0.52, -0.06, 0], head: [0.10, 0, 0], level: [0.4], R: [-0.10, 0.98, 0.50], blade: [0.2, -0.9, 0.35], L: [0.02, 1.00, 0.50], palmL: [-0.9, 0.1, 0] };
const show = { ...SEIZA, body: [0.04, 0, 0], head: [0.20, 0, 0], R: [-0.055, 1.27, 0.31], blade: [0.25, 0.92, 0.10], L: [0.055, 1.14, 0.28], palmL: [-0.4, 0.9, 0] };

const seized = { body: [-0.06, 0, 0.05], L: [0.12, 1.42, 0.42], palmL: [-0.3, 0.2, 0.9], R: [-0.30, 1.10, 0.14], head: [-0.04, 0, 0] };
const sat = { hip: [0, -0.36, -0.06], fL: [0.10, 0.36, 0, 0], fR: [-0.11, 0.30, 0, 0], splay: [0.12, 0.12] };
const bowl = { ...sat, body: [0.14, 0, 0], L: [0.07, 1.20, 0.30], palmL: [-0.3, 0.95, 0], R: [-0.09, 1.20, 0.33], palmR: [0.6, 0.2, 0.3] };
const polish = { ...SEIZA, body: [0.10, 0, 0], head: [0.24, 0, 0], R: [-0.24, 1.12, 0.30], blade: [0.93, 0.20, 0.22], two: [0], palmL: [-0.2, -0.9, 0.2] };

export const STORY_MOVES = {
  // ------------------------------------------------------------ talking
  /** Small things people do with their hands while they speak. */
  speakA: { calm: true, legs: true, pace: 0.7, time: 2.1, cancel: 1.6, blend: 0.28, keys: [k(0, {}), k(0.45, { R: [-0.24, 1.12, 0.27], palmR: [0.5, 0.8, 0.1], body: [0.05, 0.05, 0], head: [0.05, 0, 0.02] }), k(0.85, { R: [-0.20, 1.17, 0.31], palmR: [0.4, 0.9, 0.1], body: [0.07, 0.06, 0], head: [0.09, 0, 0.02] }), k(1.35, { R: [-0.24, 1.10, 0.27], palmR: [0.6, 0.7, 0], body: [0.04, 0.03, 0], head: [0.02, 0, 0] }), k(2.1, {})] },
  speakB: { calm: true, legs: true, pace: 0.7, time: 1.8, cancel: 1.4, blend: 0.28, keys: [k(0, {}), k(0.35, { head: [0.10, 0, -0.03], body: [0.05, -0.04, 0] }), k(0.75, { head: [-0.03, 0.05, 0.03], body: [0.01, -0.05, 0], L: [0.27, 1.05, 0.17], palmL: [-0.6, 0.5, 0.2] }), k(1.2, { head: [0.05, 0, 0], body: [0.03, -0.02, 0], L: [0.27, 1.03, 0.14], palmL: [-0.7, 0.3, 0.2] }), k(1.8, {})] },
  // ------------------------------------------------------------ the grave
  /** Leaning on the spade between strokes. */
  spadeRest: { ...calm, time: 4, loop: [0.4, 3.6], blend: 0.35, on: [[0.01, 'take spade']], keys: [k(0, spadeUp), ...still([0.4, 2.0, 3.6], { ...spadeUp, head: [0.16, 0, 0] })] },
  dig: { ...calm, time: 1.75, cancel: 1.6, blend: 0.12, on: [[0.01, 'take spade'], [0.42, 'dig'], [1.18, 'toss']], keys: [
    k(0, spadeUp), k(0.24, spadeUp, { R: [-0.08, 1.22, 0.30], L: [0.06, 0.96, 0.40] }), k(0.42, spadeIn), k(0.66, spadeIn, { hip: [0, -0.29, 0.07] }), k(0.94, spadeLift), k(1.18, spadeToss), k(1.34, spadeToss), k(1.75, spadeUp)] },
  /** Tips the gourd over a grave. */
  pour: { calm: true, time: 2.7, cancel: 2.4, blend: 0.2, pace: 0, on: [[0.35, 'take gourd'], [0.95, 'pour'], [2.25, 'drop gourd']], keys: [
    k(0, { R: [-0.27, 1.00, -0.06], blade: [0, -1, 0] }), k(0.35, { R: [-0.235, 0.985, -0.135], blade: [0, -1, 0.05], body: [0.03, -0.18, 0] }),
    k(0.85, { R: [-0.10, 1.16, 0.44], blade: [-0.1, 0.25, -0.95], body: [0.30, 0, 0], head: [0.18, 0, 0], hip: [0, -0.06, -0.03] }), k(1.70, { R: [-0.10, 1.13, 0.45], blade: [-0.1, 0.62, -0.78], body: [0.33, 0, 0], head: [0.20, 0, 0], hip: [0, -0.07, -0.03] }),
    k(2.05, { R: [-0.20, 1.12, 0.26], blade: [-0.1, -0.95, 0.10], body: [0.12, 0, 0] }), k(2.30, { R: [-0.235, 0.985, -0.135], blade: [0, -1, 0.05] }), k(2.7, {})] },

  // ------------------------------------------------------------ the night
  /** Sits up out of sleep and stays like that, listening. */
  sitUp: { ...calm, time: 3, loop: [0.7, 2.7], blend: 0.35, out: 0.5, keys: [k(0, { hip: [0, -0.76, 0], body: [-0.9, 0, 0], hat: [0.3], fL: [0.11, 0.70, 0, 0], fR: [-0.11, 0.45, 0, 0] }), ...still([0.7, 1.7, 2.7], { hip: [0, -0.765, 0], body: [0.05, 0, 0], head: [0, -0.5, 0], hat: [0], R: [-0.27, 1.05, 0.14], palmR: [0, -1, 0.1], L: [0.24, 1.05, 0.22], palmL: [0, -1, 0.1], fL: [0.12, 0.66, 0, 0], fR: [-0.12, 0.36, 0, 0], splay: [0.2, 0.3] })] },
  /** Bent low, one hand feeling ahead. */
  rummage: { ...calm, time: 3, loop: [0.4, 2.8], blend: 0.2, keys: [k(0, {}), ...[0.4, 1.0, 1.6, 2.2, 2.8].map((t, i) => k(t, { hip: [0, -0.44, -0.04], body: [0.62, (i % 2) * 0.16 - 0.08, 0], level: [0.4], R: [-0.10 - (i % 2) * 0.06, 1.05, 0.38], palmR: [0.3, -0.8, 0], L: [0.10 + (i % 2) * 0.07, 1.06, 0.36], palmL: [-0.3, -0.8, 0], ...FEET.ready, splay: [0.5, 0.5] }))] },
  /** Up on the toes, taking something off a nail. */
  reach: { ...calm, time: 1.5, cancel: 1.2, blend: 0.15, on: [[0.7, 'wood']], keys: [k(0, {}), k(0.45, { hip: [0, 0.05, 0], R: [-0.10, 1.64, 0.32], palmR: [0.3, 0, 0.9], fingers: [0.8], fL: [0.10, 0.02, 0, 0.5], fR: [-0.10, 0, 0, 0.5], head: [-0.2, 0, 0] }), k(0.75, { hip: [0, 0.05, 0], R: [-0.08, 1.60, 0.30], palmR: [0.3, 0, 0.9], fingers: [0.4], fL: [0.10, 0.02, 0, 0.5], fR: [-0.10, 0, 0, 0.5], head: [-0.2, 0, 0] }), k(1.5, {})] },
  /** Holding someone by the wrist, arm out straight. */
  hold: { ...calm, legs: true, time: 3, loop: [0.25, 2.75], blend: 0.22, out: 0.45, keys: [k(0, {}), ...still([0.25, 1.5, 2.75], { R: [-0.10, 1.26, 0.50], palmR: [0.9, -0.2, 0.2], body: [0.06, 0.16, 0] })] },
  caught: { ...calm, legs: true, time: 3, loop: [0.2, 2.6], blend: 0.2, out: 0.4, keys: [k(0, seized), ...[0.2, 0.8, 1.4, 2.0, 2.6].map((t, i) => k(t, seized, { body: [-0.10 - (i % 2) * 0.05, (i % 2) * 0.14 - 0.07, 0.05] }))] },
  /** Something small held up close to read, in the left hand. */
  tally: { ...calm, legs: true, time: 3, loop: [0.4, 3.0], blend: 0.25, keys: [k(0, {}), ...[0.4, 1.25, 2.1, 3.0].map((t, i) => k(t, { L: [0.06, 1.25, 0.30], palmL: [-0.3, 0.9, -0.2], R: [-0.03 + (i % 2) * 0.03, 1.29, 0.31], palmR: [0.5, -0.3, 0.6], head: [0.26, (i % 2) * 0.10 - 0.05, 0] }))] },

  // ------------------------------------------------------------ the square
  /** Daihachi with a girl under one arm. */
  seize: { ...calm, legs: true, time: 3, loop: [0.3, 2.9], blend: 0.15, keys: [k(0, {}), ...still([0.3, 1.6, 2.9], { L: [0.13, 1.16, 0.40], palmL: [-0.5, -0.4, 0.5], body: [-0.10, 0.14, 0], head: [-0.08, 0, 0] })] },
  throwDown: { ...calm, legs: true, time: 1.2, cancel: 1.0, blend: 0.12, keys: [k(0, {}), k(0.30, { R: [-0.30, 1.62, 0.16], palmR: [0.2, 0, 1], body: [-0.12, -0.2, 0] }), k(0.46, { R: [-0.12, 0.98, 0.48], palmR: [0.2, -0.9, 0.3], body: [0.30, 0.12, 0] }), k(0.8, { R: [-0.12, 0.96, 0.44], palmR: [0.2, -0.9, 0.3], body: [0.28, 0.12, 0] }), k(1.2, {})] },
  /** Thumb to the guard, a long wait, and then the blade. */
  slowDraw: { time: 4.3, cancel: 4.1, blend: 0.35, pace: 0, on: [[1.62, 'longdraw'], [1.70, 'out']], keys: [
    k(0, {}), k(0.7, { body: [0.06, 0.16, 0], head: [0.24, 0, 0] }, REST_L), k(1.25, { hip: [0, -0.06, 0], body: [0.08, 0.30, 0], head: [0.26, 0, 0], R: HILT, blade: INTO, two: [0], bare: [0.02] }, REST_L, FEET.ready),
    k(1.95, { hip: [0, -0.10, 0], body: [0.10, 0.34, 0], head: [0.20, 0, 0], R: HILT, blade: INTO, two: [0], bare: [0.02] }, REST_L, FEET.ready),
    k(2.70, { hip: [0, -0.11, 0], body: [0.08, 0.12, 0], head: [0.04, 0, 0], R: [0.04, 1.15, 0.41], blade: [0.70, -0.24, -0.30], two: [0], bare: [0.82] }, REST_L, FEET.ready),
    k(3.10, { hip: [0, -0.10, 0], body: [0.06, -0.06, 0], head: [0, 0, 0], R: [-0.12, 1.20, 0.42], blade: [0.30, 0.45, 0.80], two: [0], bare: [1] }, REST_L, FEET.ready), k(4.3, READY, { bare: [1] })] },

  // ------------------------------------------------------------ Daihachi in the fight
  /** Head down and running. Legs are left to the running animation. */
  charge: { sword: 'out', time: 3, loop: [0.25, 1.0], blend: 0.14, legs: true, pace: 1.36, keys: [k(0, { body: [0.40, 0.30, 0] }), ...still([0.25, 0.6, 1.0], { hip: [0, -0.16, 0.05], body: [0.66, 0.42, 0], head: [0.10, 0, 0], level: [0.5], R: [-0.30, 1.04, 0.0], blade: [-0.3, -0.1, -0.95], two: [0], L: [0.15, 1.20, 0.32], palmL: [-0.4, 0, 0.8] })] },
  /** Overran, bent double, getting his breath. This is when his straps can be reached. */
  winded: { sword: 'out', time: 3, loop: [0.45, 1.65], blend: 0.14, pace: 0, on: [[0.05, 'skid']], keys: [k(0, { hip: [0, -0.30, 0.15], body: [0.75, 0.2, 0] }, FEET.deepR), ...[0.45, 0.85, 1.25, 1.65].map((t, i) => k(t, { hip: [0, -0.26, 0], body: [0.60 - (i % 2) * 0.09, 0, 0], head: [0.12, 0, 0], level: [0.25], R: [-0.24, 1.06, 0.30], blade: [0.0, -0.98, 0.15], two: [0], L: [0.22, 1.00, 0.24], palmL: [0, -0.9, -0.2] }, FEET.deepR))] },
  smash: { sword: 'out', time: 1.75, cancel: 1.7, blend: 0.16, hit: [0.86], trail: [0.74, 0.96], push: [[0.70, 5.0]], pace: 0, dull: true, heavy: true, on: [[0.90, 'thud']], keys: [
    k(0, READY), k(0.40, { hip: [0, 0, -0.06], body: [-0.20, -0.2, 0], R: [-0.10, 1.66, 0.12], blade: [-0.1, 0.70, -0.70], two: [1] }, FEET.deepL), k(0.70, { hip: [0, 0.01, -0.08], body: [-0.25, -0.24, 0], R: [-0.10, 1.68, 0.08], blade: [-0.1, 0.62, -0.78], two: [1] }, FEET.deepL),
    k(0.87, { hip: [0, -0.26, 0.10], body: [0.52, 0.05, 0], R: [0, 1.00, 0.44], blade: [0, -0.42, 0.90], two: [1] }, FEET.deepR), k(1.30, { hip: [0, -0.26, 0.10], body: [0.54, 0.05, 0], R: [0, 0.98, 0.44], blade: [0, -0.46, 0.88], two: [1] }, FEET.deepR), k(1.75, READY)] },
  sweep: { sword: 'out', time: 1.55, cancel: 1.5, blend: 0.16, hit: [0.70], trail: [0.58, 0.84], push: [[0.54, 3.2]], pace: 0, dull: true, wide: true, keys: [
    k(0, READY), k(0.36, { hip: [0, -0.16, 0], body: [0.10, -0.80, 0], R: [-0.30, 1.16, 0.05], blade: [-0.86, 0.10, -0.45], two: [1] }, FEET.ready), k(0.56, { hip: [0, -0.18, 0], body: [0.12, -0.92, 0], R: [-0.31, 1.16, 0.02], blade: [-0.80, 0.08, -0.58], two: [1] }, FEET.ready),
    k(0.70, { hip: [0, -0.20, 0.05], body: [0.20, 0.0, 0], R: [-0.02, 1.10, 0.44], blade: [0, -0.05, 1], two: [1] }, FEET.deepR), k(0.86, { hip: [0, -0.20, 0.05], body: [0.20, 0.72, 0], R: [0.16, 1.10, 0.30], blade: [0.95, -0.05, 0.25], two: [1] }, FEET.deepR), k(1.15, { hip: [0, -0.19, 0.04], body: [0.18, 0.76, 0], R: [0.17, 1.10, 0.26], blade: [0.97, -0.05, 0.10], two: [1] }, FEET.deepR), k(1.55, READY)] },
  /** Both knees, both hands, laughing. */
  beaten: { ...calm, sword: 'in', time: 4, loop: [0.7, 3.7], blend: 0.3, on: [[0.35, 'knees']], keys: [k(0, {}), ...[0.7, 1.2, 1.7, 2.2, 2.7, 3.2, 3.7].map((t, i) => k(t, SEIZA, { body: [0.20 - (i % 2) * 0.10, 0, 0.03], head: [-0.12 - (i % 2) * 0.12, 0, 0], R: [-0.20, 1.02, 0.26], palmR: [0.2, -0.9, 0], L: [0.20, 1.02, 0.26], palmL: [-0.2, -0.9, 0] }))] },

  // ------------------------------------------------------------ dawn
  kneel: { ...calm, time: 4, loop: [0.7, 3.7], blend: 0.35, out: 0.7, on: [[0.4, 'cloth']], keys: [k(0, { hip: [0, -0.12, 0] }), ...still([0.7, 2.2, 3.7], kneel)] },
  /** A tag into the river, and up again to be read. */
  rinse: { ...calm, time: 3.2, cancel: 2.9, blend: 0.25, on: [[0.15, 'take tag'], [0.62, 'wash'], [1.05, 'wash'], [3.0, 'drop tag']], keys: [k(0, kneel), k(0.55, dip), k(0.80, dip, { R: [-0.04, 0.98, 0.50] }), k(1.05, dip, { R: [-0.13, 0.97, 0.52] }), k(1.65, show), k(2.7, show), k(3.2, kneel)] },
  sitEdge: { ...calm, time: 4, loop: [0.5, 3.5], blend: 0.3, keys: [k(0, sat), ...still([0.5, 2.0, 3.5], { ...sat, L: [0.27, 1.02, 0.05], palmL: [0, -1, 0], R: [-0.27, 1.02, 0.05], palmR: [0, -1, 0] })] },
  eat: { ...calm, time: 4, loop: [0.4, 4.0], blend: 0.25, keys: [k(0, bowl), ...[0.4, 1.0, 1.5, 2.2, 2.8, 3.3, 4.0].map((t, i) => k(t, bowl, i % 3 === 1 ? { R: [-0.03, 1.46, 0.19], head: [0.12, 0, 0] } : { head: [0.05, 0, 0] }))] },

  // ------------------------------------------------------------ the paper room
  /** A cloth drawn along the flat of the blade, over and over. */
  polish: { ...calm, sword: 'out', time: 4.4, loop: [0.5, 4.1], blend: 0.3, keys: [k(0, polish, { L: [-0.02, 1.17, 0.34] }), k(0.5, polish, { L: [-0.02, 1.17, 0.34] }), k(2.2, polish, { L: [0.36, 1.24, 0.36], head: [0.22, 0.22, 0] }), k(2.5, polish, { L: [0.36, 1.26, 0.36], head: [0.22, 0.22, 0] }), k(4.1, polish, { L: [-0.02, 1.17, 0.34] })] },
  /** The hands go up, cover the face, and come away from a mask. */
  maskOn: { ...calm, time: 3.4, cancel: 3.2, blend: 0.3, on: [[1.55, 'mask']], keys: [k(0, SEIZA), k(0.9, SEIZA, { R: [-0.10, 1.26, 0.36], palmR: [0.7, 0.2, -0.6], L: [0.10, 1.26, 0.36], palmL: [-0.7, 0.2, -0.6], fingers: [0.4], head: [0.22, 0, 0] }), k(1.5, SEIZA, { R: [-0.075, 1.53, 0.215], palmR: [0.45, 0, -0.9], L: [0.075, 1.53, 0.215], palmL: [-0.45, 0, -0.9], fingers: [1], head: [0.10, 0, 0] }), k(1.8, SEIZA, { R: [-0.085, 1.53, 0.215], palmR: [0.45, 0, -0.9], L: [0.085, 1.53, 0.215], palmL: [-0.45, 0, -0.9], fingers: [1], head: [0.06, 0, 0] }), k(3.4, SEIZA, { R: [-0.11, 1.03, 0.24], palmR: [0.2, -0.95, 0], L: [0.11, 1.03, 0.24], palmL: [-0.2, -0.95, 0], fingers: [0], head: [-0.03, 0, 0] })] },
  kneelLow: { ...calm, time: 4, loop: [0.7, 3.7], blend: 0.3, keys: [k(0, { hip: [0, -0.12, 0] }), ...still([0.7, 2.2, 3.7], { ...SEIZA, body: [0.55, 0, 0], head: [0.10, 0, 0], level: [0.1], R: [-0.13, 1.10, 0.40], palmR: [0, -0.9, 0.3], L: [0.13, 1.10, 0.40], palmL: [0, -0.9, 0.3] })] },
};
