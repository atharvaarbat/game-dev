import { clamp, cross, dot, lerp, normalize, scale, smoothstep, sub } from '../engine/math.js';

/**
 * Everything the hero can do, as key poses. A pose is a set of short number lists:
 *
 *   hip   [x, y, z]        where the hips are, from standing
 *   body  [pitch, yaw, roll]  leaning forward, turning to his left, tipping to his right
 *   head  [pitch, yaw, roll]  on top of what the body does; `level` 1 keeps the face to the front whatever the body does
 *   turn  [yaw]            spins the whole figure
 *   R, L  [x, y, z]        hands, in the space of his upper body: shoulders at y 1.37, x -0.215 (right) and 0.215
 *   blade [x, y, z]        which way the sword points. The edge follows by itself
 *   two   [0..1]           left hand on the grip as well
 *   fL,fR [x, z, up, pitch]   feet, from the middle of the figure. Positive pitch lifts the heel
 *   splay [left, right]    knees turned outwards
 *   palmR, palmL           which way an open hand faces, `fingers` 1 points it straight up
 *   hat   [0..1]           1 lies over the face. saya [pitch] swings the scabbards
 *   bare  [0..1]           how much of the blade is out of the scabbard
 *
 * A move only lists what it changes; the rest comes from how he is standing or walking. Its `keys` are
 * [seconds, pose]. Other fields:
 *   time; cancel: from here another move may start; blend: seconds to ease in; hold: waits here until let go;
 *   loop: [from, to] repeats until he moves; hit: [seconds, ...] when the sword lands; trail: [from, to];
 *   on: [[seconds, event]]; push: [[seconds, speed]] forward; pace: how fast he may walk meanwhile;
 *   legs: true leaves walking to the legs; sword: 'out' | 'in' if it needs one; calm: an everyday action.
 */
export const FEET = {
  even: { fL: [0.12, 0.03, 0, 0], fR: [-0.12, -0.03, 0, 0] },
  ready: { fL: [0.15, -0.21, 0, 0.32], fR: [-0.13, 0.20, 0, 0], splay: [0.35, 0.2] },
  deepR: { fL: [0.17, -0.36, 0, 0.62], fR: [-0.14, 0.34, 0, 0], splay: [0.30, 0.2] },
  deepL: { fL: [0.14, 0.32, 0, 0], fR: [-0.17, -0.34, 0, 0.60], splay: [0.2, 0.35] },
};
// His hat is 35 cm wide on each side at y 1.65: raised hands and blades pass in front of the brim, not through it.
/** Middle guard: both hands low in front, point at the enemy's throat. */
export const READY = { hip: [0, -0.075, 0], body: [0.06, -0.12, 0], R: [0.0, 1.085, 0.345], blade: [0.03, 0.46, 0.88], two: [1], ...FEET.ready };
/** Walking with the sword out: one hand, trailing low. */
export const LOW = { R: [-0.315, 0.905, -0.03], blade: [-0.10, -0.30, -0.95], two: [0] };
/** Where the left hand rests on the scabbard, and where the grip of the sheathed sword is. */
export const REST_L = { L: [0.272, 1.098, 0.070], palmL: [-0.81, -0.16, -0.47] };
export const SAYA = { mouth: [0.178, 1.040, 0.165], end: [0.300, 0.800, -0.600] };
export const SAYA_OUT = normalize(sub(SAYA.mouth, SAYA.end));
const alongSaya = (d) => SAYA.mouth.map((v, i) => v + SAYA_OUT[i] * d);
export const HILT = alongSaya(0.075), INTO = scale(SAYA_OUT, -1);

export const k = (t, ...poses) => [t, Object.assign({}, ...poses)];
const guardPose = { hip: [0, -0.10, -0.02], body: [0.02, -0.16, 0], R: [0.03, 1.13, 0.335], blade: [-0.72, 0.66, 0.22], two: [1] };
export const LYING = { hip: [0, -0.765, 0], body: [-1.50, 0, 0], level: [0], saya: [-1.35] };
export const SEIZA = { hip: [0, -0.60, -0.06], body: [0.03, 0, 0], fL: [0.09, -0.29, -0.115, 1.45], fR: [-0.09, -0.29, -0.115, 1.45], splay: [0.28, 0.28] };

export const MOVES = {
  // ------------------------------------------------------------ combat
  /** Diagonal cut from the right shoulder down to the left hip. */
  cut1: {
    sword: 'out', time: 0.56, cancel: 0.27, blend: 0.07, hit: [0.16], trail: [0.09, 0.25], push: [[0.08, 3.4]], next: 'cut2',
    keys: [
      k(0, { hip: [0, -0.06, -0.03], body: [0.02, -0.55, 0.04], R: [-0.20, 1.40, 0.28], blade: [-0.40, 0.88, -0.12], two: [1] }, FEET.ready),
      k(0.08, { hip: [0, -0.07, -0.02], body: [0.04, -0.60, 0.05], R: [-0.21, 1.45, 0.29], blade: [-0.48, 0.84, -0.22], two: [1], fR: [-0.13, 0.26, 0.07, -0.2] }),
      k(0.145, { body: [0.16, -0.10, 0], R: [-0.03, 1.27, 0.40], blade: [-0.12, 0.38, 0.92], two: [1] }),
      k(0.20, { hip: [0, -0.15, 0.05], body: [0.24, 0.30, -0.04], R: [0.10, 1.03, 0.36], blade: [0.42, -0.36, 0.83], two: [1] }, FEET.deepR),
      k(0.29, { hip: [0, -0.155, 0.05], body: [0.24, 0.46, -0.05], R: [0.17, 0.96, 0.24], blade: [0.74, -0.52, 0.42], two: [1] }, FEET.deepR),
      k(0.56, READY),
    ],
  },
  /** Back up along the same line: left hip to right shoulder. */
  cut2: {
    sword: 'out', time: 0.58, cancel: 0.29, blend: 0.07, hit: [0.17], trail: [0.10, 0.27], push: [[0.09, 3.0]], next: 'cut3',
    keys: [
      k(0, { hip: [0, -0.14, 0.02], body: [0.18, 0.55, -0.04], R: [0.17, 0.98, 0.22], blade: [0.82, -0.40, 0.10], two: [1] }, FEET.deepR),
      k(0.09, { hip: [0, -0.15, 0.02], body: [0.17, 0.60, -0.04], R: [0.17, 0.99, 0.20], blade: [0.88, -0.34, -0.10], two: [1], fL: [0.15, 0.05, 0.08, 0.1] }),
      k(0.16, { body: [0.10, 0.12, 0], R: [0.06, 1.14, 0.38], blade: [0.30, 0.02, 0.95], two: [1] }),
      k(0.22, { hip: [0, -0.10, 0.04], body: [0.02, -0.34, 0.03], R: [-0.10, 1.30, 0.36], blade: [-0.62, 0.38, 0.66], two: [1] }, FEET.deepL),
      k(0.31, { hip: [0, -0.09, 0.03], body: [-0.02, -0.52, 0.05], R: [-0.15, 1.40, 0.24], blade: [-0.80, 0.56, 0.04], two: [1] }, FEET.deepL),
      k(0.58, READY),
    ],
  },
  /** Finisher: straight down from overhead with a long step. */
  cut3: {
    sword: 'out', time: 0.82, cancel: 0.44, blend: 0.09, hit: [0.25], trail: [0.17, 0.33], push: [[0.15, 5.2]], next: 'cut1', heavy: true,
    keys: [
      k(0, { hip: [0, -0.03, -0.03], body: [-0.06, -0.10, 0], R: [-0.02, 1.52, 0.38], blade: [-0.06, 0.96, -0.18], two: [1] }, FEET.deepL),
      k(0.15, { hip: [0, 0.0, 0], body: [-0.14, 0, 0], R: [0.0, 1.62, 0.37], blade: [0.0, 0.86, -0.50], two: [1], fL: [0.14, -0.10, 0, 0.3], fR: [-0.13, 0.12, 0.16, -0.1] }),
      k(0.22, { hip: [0, -0.10, 0.05], body: [0.18, 0, 0], R: [0.0, 1.38, 0.45], blade: [0.0, 0.52, 0.85], two: [1] }),
      k(0.28, { hip: [0, -0.23, 0.08], body: [0.38, 0, 0], R: [0.0, 1.05, 0.40], blade: [0.0, -0.10, 0.99], two: [1], fL: [0.17, -0.42, 0, 0.75], fR: [-0.14, 0.42, 0, 0], splay: [0.3, 0.25] }),
      k(0.42, { hip: [0, -0.24, 0.08], body: [0.42, 0, 0], R: [0.0, 1.00, 0.36], blade: [0.0, -0.22, 0.97], two: [1], fL: [0.17, -0.42, 0, 0.75], fR: [-0.14, 0.42, 0, 0], splay: [0.3, 0.25] }),
      k(0.82, READY),
    ],
  },
  thrust: {
    sword: 'out', time: 0.62, cancel: 0.36, blend: 0.08, hit: [0.20], trail: [0.14, 0.26], push: [[0.13, 5.6]],
    keys: [
      k(0, { hip: [0, -0.12, -0.08], body: [0.05, -0.50, 0], R: [-0.13, 1.14, 0.06], blade: [0.22, 0.10, 0.97], two: [1], fL: [0.17, -0.30, 0, 0.2], fR: [-0.13, 0.16, 0, 0] }),
      k(0.13, { hip: [0, -0.14, -0.10], body: [0.04, -0.62, 0], R: [-0.14, 1.14, 0.02], blade: [0.26, 0.08, 0.96], two: [1], fL: [0.17, -0.30, 0, 0.3], fR: [-0.13, 0.24, 0.08, -0.2] }),
      k(0.20, { hip: [0, -0.20, 0.12], body: [0.26, 0.20, 0], R: [0.0, 1.27, 0.46], blade: [-0.08, 0.06, 0.99], two: [1], fL: [0.18, -0.44, 0, 0.8], fR: [-0.14, 0.44, 0, 0] }),
      k(0.32, { hip: [0, -0.20, 0.12], body: [0.26, 0.22, 0], R: [0.0, 1.27, 0.47], blade: [-0.08, 0.06, 0.99], two: [1], fL: [0.18, -0.44, 0, 0.8], fR: [-0.14, 0.44, 0, 0] }),
      k(0.62, READY),
    ],
  },
  /** Hold to gather strength behind the hip, let go for a full circle. */
  heavy: {
    sword: 'out', time: 1.32, cancel: 1.02, blend: 0.16, hold: 0.42, hit: [0.58, 0.72], trail: [0.48, 0.90], push: [[0.46, 5.5]], heavy: true, wide: true, pace: 0,
    keys: [
      k(0, { hip: [0, -0.16, -0.04], body: [0.14, -0.55, 0], R: [-0.17, 1.02, 0.10], blade: [-0.60, -0.10, -0.40], two: [1] }, FEET.ready),
      k(0.30, { hip: [0, -0.27, -0.06], body: [0.22, -0.85, 0.03], R: [-0.17, 0.98, 0.08], blade: [-0.62, -0.16, -0.76], two: [1], turn: [0], fL: [0.17, 0.30, 0, 0], fR: [-0.18, -0.36, 0, 0.5], splay: [0.3, 0.4] }),
      k(0.42, { hip: [0, -0.29, -0.06], body: [0.23, -0.90, 0.03], R: [-0.17, 0.98, 0.07], blade: [-0.60, -0.17, -0.78], two: [1], turn: [0], fL: [0.17, 0.30, 0, 0], fR: [-0.18, -0.36, 0, 0.5], splay: [0.3, 0.4] }),
      k(0.56, { hip: [0, -0.10, 0.03], body: [0.16, 0.10, 0], R: [-0.02, 1.18, 0.42], blade: [-0.35, 0.02, 0.93], two: [1], turn: [1.6], fL: [0.13, 0.10, 0, 0.5], fR: [-0.14, 0.02, 0.10, 0.2] }),
      k(0.72, { hip: [0, -0.08, 0.03], body: [0.12, 0.35, 0], R: [0.06, 1.16, 0.40], blade: [0.35, 0.0, 0.93], two: [1], turn: [4.4], fL: [0.13, -0.02, 0.05, 0.5], fR: [-0.13, 0.06, 0, 0.4] }),
      k(0.86, { hip: [0, -0.20, 0.04], body: [0.24, 0.50, -0.04], R: [0.14, 1.04, 0.30], blade: [0.80, -0.14, 0.55], two: [1], turn: [Math.PI * 2] }, FEET.deepR),
      k(1.02, { hip: [0, -0.21, 0.04], body: [0.24, 0.55, -0.04], R: [0.16, 1.02, 0.24], blade: [0.93, -0.18, 0.28], two: [1], turn: [Math.PI * 2] }, FEET.deepR),
      k(1.32, READY, { turn: [Math.PI * 2] }),
    ],
  },
  /** Out of a run: sliding past low with a flat cut. */
  rush: {
    sword: 'out', time: 0.74, cancel: 0.46, blend: 0.09, hit: [0.20], trail: [0.12, 0.32], push: [[0.06, 7.5]],
    keys: [
      k(0, { hip: [0, -0.14, 0], body: [0.36, 0.50, 0], R: [0.15, 1.05, 0.22], blade: [0.90, -0.10, 0.05], two: [1] }, FEET.deepR),
      k(0.12, { hip: [0, -0.24, 0.04], body: [0.42, 0.55, 0], R: [0.15, 1.05, 0.20], blade: [0.92, -0.08, -0.20], two: [1], fL: [0.17, -0.40, 0, 0.8], fR: [-0.14, 0.40, 0, 0] }),
      k(0.20, { hip: [0, -0.28, 0.06], body: [0.38, 0.05, 0], R: [0.02, 1.14, 0.42], blade: [0.22, 0.02, 0.97], two: [1], fL: [0.18, -0.46, 0, 0.9], fR: [-0.14, 0.46, 0, 0] }),
      k(0.28, { hip: [0, -0.28, 0.06], body: [0.30, -0.45, 0], R: [-0.26, 1.22, 0.36], blade: [-0.86, 0.08, 0.46], two: [0], L: [0.36, 1.05, 0.02], fL: [0.18, -0.46, 0, 0.9], fR: [-0.14, 0.46, 0, 0] }),
      k(0.44, { hip: [0, -0.26, 0.05], body: [0.26, -0.60, 0], R: [-0.44, 1.24, 0.14], blade: [-0.92, 0.10, -0.30], two: [0], L: [0.38, 1.05, -0.04], fL: [0.18, -0.44, 0, 0.8], fR: [-0.14, 0.44, 0, 0] }),
      k(0.74, READY),
    ],
  },
  /** In the air: sword overhead, brought down on landing. */
  drop: {
    sword: 'out', time: 0.66, cancel: 0.44, blend: 0.08, hit: [0.24], trail: [0.16, 0.32], heavy: true,
    keys: [
      k(0, { hip: [0, 0, 0], body: [-0.18, 0, 0], R: [0.0, 1.58, 0.38], blade: [0.0, 0.93, -0.35], two: [1], fL: [0.13, -0.18, 0.26, 0.8], fR: [-0.13, 0.16, 0.34, 0.3] }),
      k(0.15, { hip: [0, 0, 0], body: [-0.22, 0, 0], R: [0.0, 1.62, 0.36], blade: [0.0, 0.84, -0.54], two: [1], fL: [0.13, -0.22, 0.22, 0.9], fR: [-0.13, 0.20, 0.30, 0.2] }),
      k(0.22, { hip: [0, -0.10, 0.02], body: [0.24, 0, 0], R: [0.0, 1.36, 0.42], blade: [0.0, 0.48, 0.88], two: [1] }),
      k(0.28, { hip: [0, -0.30, 0.04], body: [0.50, 0, 0], R: [0.0, 1.02, 0.38], blade: [0.0, -0.20, 0.98], two: [1], fL: [0.18, -0.34, 0, 0.9], fR: [-0.15, 0.32, 0, 0], splay: [0.4, 0.3] }),
      k(0.42, { hip: [0, -0.31, 0.04], body: [0.52, 0, 0], R: [0.0, 1.00, 0.36], blade: [0.0, -0.26, 0.97], two: [1], fL: [0.18, -0.34, 0, 0.9], fR: [-0.15, 0.32, 0, 0], splay: [0.4, 0.3] }),
      k(0.66, READY),
    ],
  },
  /** Drawing and cutting in one motion. */
  draw: {
    time: 0.80, cancel: 0.46, blend: 0.09, hit: [0.27], trail: [0.20, 0.36], push: [[0.16, 3.6]], on: [[0.10, 'out'], [0.10, 'draw']],
    keys: [
      k(0, { hip: [0, -0.10, 0], body: [0.12, 0.25, 0], R: HILT, blade: INTO, two: [0], bare: [0.02] }, REST_L, FEET.ready),
      k(0.11, { hip: [0, -0.16, 0], body: [0.16, 0.42, 0], R: HILT, blade: INTO, two: [0], bare: [0.02] }, REST_L, FEET.ready),
      k(0.18, { hip: [0, -0.17, 0.02], body: [0.16, 0.28, 0], R: [0.06, 1.12, 0.40], blade: [0.72, -0.36, -0.40], two: [0], bare: [0.75], L: [0.26, 1.08, 0.02], fR: [-0.13, 0.30, 0.05, -0.1] }),
      k(0.26, { hip: [0, -0.17, 0.04], body: [0.14, -0.08, 0], R: [-0.06, 1.23, 0.45], blade: [0.22, 0.06, 0.97], two: [0], bare: [1], L: [0.27, 1.07, -0.03] }, FEET.deepR),
      k(0.33, { hip: [0, -0.15, 0.04], body: [0.10, -0.42, 0], R: [-0.32, 1.30, 0.34], blade: [-0.82, 0.18, 0.50], two: [0], bare: [1], L: [0.28, 1.06, -0.05] }, FEET.deepR),
      k(0.46, { hip: [0, -0.14, 0.04], body: [0.08, -0.54, 0], R: [-0.42, 1.31, 0.20], blade: [-0.95, 0.24, 0.05], two: [0], bare: [1], L: [0.28, 1.06, -0.05] }, FEET.deepR),
      k(0.80, READY, { bare: [1] }),
    ],
  },
  /** Quiet draw, straight into the guard. */
  unsheathe: {
    time: 0.50, cancel: 0.34, blend: 0.10, on: [[0.10, 'out'], [0.10, 'draw']], legs: true, pace: 0.5,
    keys: [
      k(0, { R: HILT, blade: INTO, two: [0], bare: [0.02], body: [0.08, 0.25, 0] }, REST_L),
      k(0.11, { R: HILT, blade: INTO, two: [0], bare: [0.02], body: [0.10, 0.34, 0] }, REST_L),
      k(0.21, { R: [0.02, 1.16, 0.42], blade: [0.70, -0.20, -0.25], two: [0], bare: [0.8], body: [0.08, 0.10, 0] }, REST_L),
      k(0.32, { R: [-0.02, 1.16, 0.40], blade: [0.35, 0.50, 0.75], two: [0], bare: [1] }, REST_L),
      k(0.50, READY, { bare: [1] }),
    ],
  },
  /** Flick the blade clean, feel for the mouth of the scabbard, slide it home. */
  sheathe: {
    sword: 'out', time: 1.55, cancel: 1.42, blend: 0.14, on: [[0.16, 'flick'], [1.02, 'slide'], [1.40, 'in'], [1.40, 'click']], legs: true, pace: 0.4,
    keys: [
      k(0, { R: [-0.16, 1.34, 0.34], blade: [-0.40, 0.80, 0.30], two: [0], body: [0.02, -0.10, 0] }, REST_L),
      k(0.13, { R: [-0.20, 1.38, 0.30], blade: [-0.50, 0.84, 0.10], two: [0], body: [0.0, -0.16, 0] }, REST_L),
      k(0.24, { R: [-0.36, 1.05, 0.30], blade: [-0.50, -0.56, 0.66], two: [0], body: [0.06, -0.20, 0], head: [0.12, -0.12, 0] }, REST_L),
      k(0.50, { R: [-0.36, 1.04, 0.30], blade: [-0.50, -0.58, 0.64], two: [0], body: [0.06, -0.18, 0], head: [0.12, -0.12, 0] }, REST_L),
      k(0.74, { R: [-0.02, 1.20, 0.40], blade: [0.72, 0.18, 0.30], two: [0], body: [0.06, 0.12, 0], head: [0.22, 0.22, 0], L: [0.245, 1.105, 0.120] }),
      k(0.92, { R: [0.04, 1.17, 0.40], blade: [0.62, -0.28, -0.60], two: [0], bare: [1], body: [0.07, 0.24, 0], head: [0.26, 0.28, 0], L: [0.240, 1.105, 0.130] }),
      k(1.02, { R: alongSaya(0.30), blade: INTO, two: [0], bare: [0.26], body: [0.07, 0.30, 0], head: [0.26, 0.28, 0], L: [0.240, 1.105, 0.130] }),
      k(1.28, { R: alongSaya(0.115), blade: INTO, two: [0], bare: [0.045], body: [0.06, 0.30, 0], head: [0.20, 0.20, 0] }, REST_L),
      k(1.40, { R: HILT, blade: INTO, two: [0], bare: [0.02], body: [0.06, 0.28, 0], head: [0.08, 0.05, 0] }, REST_L),
      k(1.55, { R: HILT, blade: INTO, two: [0], bare: [0.02] }, REST_L),
    ],
  },
  /** Sword across the body. Lasts as long as it is held; the first moment of it is a parry. */
  guard: {
    sword: 'out', time: 0.40, cancel: 0, blend: 0.09, hold: 0.16, legs: true, pace: 0.5, faces: true,
    keys: [k(0, guardPose), k(0.10, guardPose, { R: [0.03, 1.15, 0.37] }), k(0.16, guardPose), k(0.40, READY)],
  },
  /** An enemy's sword knocked aside. */
  parry: {
    sword: 'out', time: 0.46, cancel: 0.14, blend: 0.03, on: [[0.03, 'parry']], push: [[0.02, -1.2]],
    keys: [
      k(0, guardPose, FEET.ready),
      k(0.05, { hip: [0, -0.10, -0.03], body: [-0.04, -0.40, 0.05], R: [-0.12, 1.28, 0.38], blade: [-0.58, 0.74, 0.34], two: [1] }, FEET.ready),
      k(0.18, { hip: [0, -0.10, -0.03], body: [-0.03, -0.44, 0.05], R: [-0.14, 1.28, 0.33], blade: [-0.66, 0.72, 0.10], two: [1] }, FEET.ready),
      k(0.46, READY),
    ],
  },
  /** A blow caught on the guard: it holds, but he is driven back. */
  block: {
    sword: 'out', time: 0.40, cancel: 0.20, blend: 0.03, on: [[0.02, 'parry']], push: [[0.01, -2.6]],
    keys: [
      k(0, guardPose, FEET.ready),
      k(0.05, { hip: [0, -0.17, -0.08], body: [-0.12, -0.10, 0], R: [0.03, 1.15, 0.25], blade: [-0.76, 0.62, -0.08], two: [1], fL: [0.16, -0.34, 0, 0.1], fR: [-0.13, 0.20, 0, -0.1] }),
      k(0.40, guardPose, FEET.ready),
    ],
  },
  kick: {
    time: 0.62, cancel: 0.42, blend: 0.08, hit: [0.22], on: [[0.20, 'kick']], blunt: true,
    keys: [
      k(0, { hip: [0.03, -0.05, -0.02], body: [0.05, 0.1, 0], fL: [0.09, -0.06, 0, 0], fR: [-0.12, 0.05, 0.16, 0.5] }),
      k(0.14, { hip: [0.05, -0.02, -0.03], body: [-0.10, 0.15, 0], fL: [0.07, -0.04, 0, 0], fR: [-0.10, 0.26, 0.56, 0.2], R: [-0.40, 1.08, 0.12], blade: [-0.50, 0.28, 0.80], two: [0], L: [0.38, 1.14, 0.18] }),
      k(0.22, { hip: [0.05, -0.02, 0.05], body: [-0.32, 0.25, 0], fL: [0.07, -0.06, 0, 0.1], fR: [-0.08, 0.80, 0.62, -0.75], R: [-0.40, 1.08, 0.12], blade: [-0.50, 0.28, 0.80], two: [0], L: [0.38, 1.14, 0.18] }),
      k(0.30, { hip: [0.05, -0.02, 0.05], body: [-0.30, 0.22, 0], fL: [0.07, -0.06, 0, 0.1], fR: [-0.08, 0.74, 0.60, -0.70], R: [-0.40, 1.08, 0.12], blade: [-0.50, 0.28, 0.80], two: [0], L: [0.38, 1.14, 0.18] }),
      k(0.42, { hip: [0.02, -0.06, 0.03], body: [0.0, 0.1, 0], fL: [0.10, -0.12, 0, 0.1], fR: [-0.11, 0.30, 0.26, 0.1] }),
      k(0.62, FEET.ready, { hip: [0, -0.06, 0] }),
    ],
  },
  hurt: {
    time: 0.50, cancel: 0.34, blend: 0.03, push: [[0.01, -3.0]], on: [[0.01, 'hurt']], pace: 0,
    keys: [
      k(0, { hip: [0, -0.05, -0.05], body: [-0.12, 0.10, 0], level: [0.2] }),
      k(0.08, { hip: [0, -0.12, -0.10], body: [-0.34, 0.45, 0.10], head: [-0.25, 0.15, 0.1], level: [0.2], R: [-0.22, 1.06, 0.26], blade: [-0.55, 0.20, 0.80], two: [0], L: [0.36, 1.12, 0.22], fL: [0.15, -0.30, 0, 0.1], fR: [-0.13, 0.12, 0, -0.3] }),
      k(0.24, { hip: [0, -0.16, -0.06], body: [0.24, 0.25, 0.04], head: [0.20, 0, 0], level: [0.3], R: [-0.22, 1.02, 0.26], blade: [-0.40, -0.20, 0.88], two: [0], L: [0.10, 1.14, 0.24], fL: [0.16, -0.28, 0, 0.2], fR: [-0.13, 0.14, 0, 0] }),
      k(0.50, { hip: [0, -0.07, 0] }, FEET.ready),
    ],
  },
  /** Knocked flat on his back. Stays down until `rise`. */
  fall: {
    time: 1.0, hold: 0.98, blend: 0.05, push: [[0.01, -4.5]], on: [[0.01, 'hurt'], [0.46, 'thud']], pace: 0, down: true, then: 'rise',
    keys: [
      k(0, { hip: [0, -0.05, -0.05], body: [-0.20, 0.10, 0], level: [0.4] }),
      k(0.14, { hip: [0, -0.08, -0.12], body: [-0.50, 0.15, 0], level: [0.3], R: [-0.50, 1.50, 0.16], L: [0.50, 1.50, 0.20], blade: [-0.70, 0.60, 0.40], two: [0], fL: [0.13, 0.12, 0.10, -0.4], fR: [-0.13, 0.22, 0.18, -0.5] }),
      k(0.46, { hip: [0, -0.74, -0.16], body: [-1.42, 0, 0], level: [0.15], R: [-0.62, 1.52, 0.02], L: [0.62, 1.48, 0.04], blade: [-0.80, 0.60, 0.02], two: [0], saya: [-1.2], fL: [0.15, 0.62, 0.20, -0.9], fR: [-0.15, 0.56, 0.32, -0.7] }),
      k(0.60, { hip: [0, -0.75, -0.16], body: [-1.46, 0, 0], level: [0], R: [-0.64, 1.44, -0.02], L: [0.64, 1.40, 0.0], blade: [-0.76, 0.64, -0.02], two: [0], saya: [-1.3], fL: [0.17, 0.66, 0, -1.0], fR: [-0.14, 0.52, 0.02, -0.4] }),
      k(1.0, { hip: [0, -0.75, -0.16], body: [-1.48, 0, 0], level: [0], R: [-0.64, 1.42, -0.04], L: [0.64, 1.38, -0.02], blade: [-0.76, 0.64, -0.02], two: [0], saya: [-1.35], fL: [0.17, 0.66, 0, -1.1], fR: [-0.14, 0.50, 0, 0] }),
    ],
  },
  rise: {
    time: 1.15, cancel: 1.0, blend: 0.12, pace: 0, on: [[0.55, 'cloth']],
    keys: [
      k(0, { hip: [0, -0.73, -0.12], body: [-1.20, 0.10, 0], level: [0.3], R: [-0.40, 1.10, -0.10], L: [0.42, 1.05, -0.16], blade: [-0.80, 0.30, 0.30], two: [0], saya: [-1.1], fL: [0.16, 0.50, 0, 0], fR: [-0.14, 0.40, 0, 0] }),
      k(0.35, { hip: [0, -0.68, -0.06], body: [-0.10, 0.20, 0], level: [0.6], R: [-0.36, 1.02, 0.16], L: [0.38, 0.98, -0.10], blade: [-0.70, 0.10, 0.70], two: [0], saya: [-0.2], fL: [0.15, 0.10, 0, 0], fR: [-0.14, 0.34, 0, 0], splay: [0.5, 0.3] }),
      k(0.65, { hip: [0, -0.46, 0.04], body: [0.42, 0.10, 0], level: [0.7], R: [-0.22, 1.08, 0.34], L: [0.16, 1.05, 0.34], blade: [-0.40, 0.10, 0.90], two: [0], saya: [0], fL: [0.16, -0.22, 0, 0.8], fR: [-0.14, 0.26, 0, 0] }),
      k(1.15, { hip: [0, -0.07, 0], body: [0.06, 0, 0] }, FEET.ready),
    ],
  },
  /** To his knees, then forward onto the ground. */
  die: {
    time: 2.7, hold: 2.68, blend: 0.06, on: [[0.01, 'hurt'], [0.85, 'knees'], [1.98, 'thud']], pace: 0, down: true, then: 'rise',
    keys: [
      k(0, { hip: [0, -0.06, 0], body: [-0.10, 0.10, 0], level: [0.3] }),
      k(0.20, { hip: [0, -0.12, -0.04], body: [0.30, 0.25, 0.05], head: [0.3, 0, 0], level: [0.1], R: [-0.32, 0.98, 0.18], L: [0.04, 1.14, 0.22], blade: [-0.40, -0.60, 0.60], two: [0] }, FEET.ready),
      k(0.55, { hip: [0, -0.20, -0.02], body: [0.20, 0.10, -0.05], head: [0.3, 0, 0], level: [0.1], R: [-0.34, 0.96, 0.16], L: [0.04, 1.14, 0.22], blade: [-0.40, -0.60, 0.60], two: [0], fL: [0.13, -0.16, 0, 0.6], fR: [-0.13, -0.02, 0, 0.1] }),
      k(0.86, SEIZA, { hip: [0, -0.50, 0], body: [0.10, 0, 0], head: [0.35, 0, 0], level: [0.1], R: [-0.36, 0.98, 0.14], L: [0.05, 1.12, 0.22], blade: [-0.70, -0.20, 0.60], two: [0] }),
      k(1.45, SEIZA, { hip: [0, -0.56, 0], body: [0.18, 0, 0.04], head: [0.45, 0, 0.05], level: [0], R: [-0.36, 0.96, 0.14], L: [0.08, 1.06, 0.22], blade: [-0.80, -0.10, 0.50], two: [0] }),
      k(1.98, { hip: [0, -0.70, 0.12], body: [1.44, 0, 0.06], head: [0, 0.5, 0], level: [0.1], hat: [-0.55], R: [-0.52, 1.56, 0.06], L: [0.40, 1.20, 0.10], blade: [-0.40, 0.90, 0.04], two: [0], saya: [-1.0], fL: [0.12, -0.70, -0.04, 1.4], fR: [-0.12, -0.66, -0.04, 1.4] }),
      k(2.7, { hip: [0, -0.72, 0.12], body: [1.50, 0, 0.05], head: [0, 0.6, 0], level: [0], hat: [-0.6], R: [-0.52, 1.54, 0.10], L: [0.42, 1.18, 0.12], blade: [-0.40, 0.91, 0.02], two: [0], saya: [-1.25], fL: [0.12, -0.72, -0.05, 1.5], fR: [-0.12, -0.68, -0.05, 1.5] }),
    ],
  },

  // ------------------------------------------------------------ every day
  bow: {
    sword: 'in', calm: true, time: 2.3, cancel: 1.7, blend: 0.2, pace: 0,
    keys: [
      k(0, FEET.even), k(0.25, FEET.even, { R: [-0.20, 0.98, 0.12], palmR: [0.2, 0, -1], L: [0.20, 0.98, 0.12], palmL: [-0.2, 0, -1] }),
      k(0.85, FEET.even, { hip: [0, -0.01, -0.09], body: [0.78, 0, 0], level: [0], head: [0.05, 0, 0], R: [-0.17, 0.90, 0.17], palmR: [0.2, 0, -1], L: [0.17, 0.90, 0.17], palmL: [-0.2, 0, -1] }),
      k(1.45, FEET.even, { hip: [0, -0.01, -0.09], body: [0.80, 0, 0], level: [0], head: [0.05, 0, 0], R: [-0.17, 0.90, 0.17], palmR: [0.2, 0, -1], L: [0.17, 0.90, 0.17], palmL: [-0.2, 0, -1] }),
      k(2.3, FEET.even),
    ],
  },
  sit: {
    sword: 'in', calm: true, time: 3, loop: [1.0, 5.0], blend: 0.3, out: 0.7, pace: 0, on: [[0.6, 'cloth']],
    keys: [
      k(0, { hip: [0, -0.10, 0], body: [0.20, 0, 0] }, FEET.even),
      k(0.45, { hip: [0, -0.52, -0.02], body: [0.42, 0, 0], R: [-0.24, 1.02, 0.26], L: [0.24, 1.02, 0.26], fL: [0.06, 0.12, 0, 0.4], fR: [-0.06, 0.20, 0, 0.2], splay: [0.7, 0.7] }),
      ...[1.0, 3.0, 5.0].map((t, i) => k(t, {
        hip: [0, -0.785, -0.04], body: [i === 1 ? 0.10 : 0.07, 0, 0], head: [i === 1 ? 0.10 : 0.04, 0, 0], R: [-0.34, 1.045, 0.215], palmR: [0, -1, 0.1], L: [0.34, 1.045, 0.215], palmL: [0, -1, 0.1],
        fL: [-0.12, 0.27, -0.02, 0], fR: [0.13, 0.33, -0.02, 0], splay: [1.32, 1.32],
      })),
    ],
  },
  /** Kneels, puts his hands together and lowers his head. For graves and altars. */
  pray: {
    sword: 'in', calm: true, time: 3, loop: [1.9, 5.9], blend: 0.3, out: 0.7, pace: 0, on: [[0.7, 'cloth']],
    keys: [
      k(0, { hip: [0, -0.10, 0], body: [0.12, 0, 0] }, FEET.even),
      k(0.45, { hip: [0, -0.40, -0.02], body: [0.22, 0, 0], R: [-0.20, 1.00, 0.20], L: [0.20, 1.02, 0.18], fL: [0.10, -0.24, 0.02, 1.0], fR: [-0.10, 0.10, 0, 0.1] }),
      k(0.95, SEIZA, { R: [-0.17, 1.06, 0.23], palmR: [0.1, -1, 0], L: [0.17, 1.06, 0.23], palmL: [-0.1, -1, 0] }),
      k(1.35, SEIZA, { R: [-0.17, 1.06, 0.23], palmR: [0.1, -1, 0], L: [0.17, 1.06, 0.23], palmL: [-0.1, -1, 0], fingers: [0] }),
      ...[1.9, 3.9, 5.9].map((t, i) => k(t, SEIZA, {
        body: [i === 1 ? 0.15 : 0.12, 0, 0], head: [0.34, 0, 0], level: [0], R: [0.022, 1.20, 0.265], palmR: [1, 0, 0], L: [-0.022, 1.20, 0.265], palmL: [-1, 0, 0], fingers: [1],
      })),
    ],
  },
  /** On his back in the grass, hands behind his head, hat over his eyes. */
  lie: {
    sword: 'in', calm: true, time: 3, loop: [2.0, 7.0], blend: 0.3, out: 1.0, pace: 0, on: [[0.6, 'cloth'], [1.2, 'cloth']],
    keys: [
      k(0, { hip: [0, -0.10, 0], body: [0.20, 0, 0] }, FEET.even),
      k(0.50, { hip: [0, -0.60, -0.08], body: [0.25, 0, 0], R: [-0.34, 0.98, -0.02], L: [0.34, 0.98, -0.06], fL: [0.12, 0.22, 0, 0], fR: [-0.12, 0.28, 0, 0], splay: [0.3, 0.3], saya: [-0.2] }),
      k(0.90, { hip: [0, -0.775, -0.12], body: [-0.35, 0, 0], level: [0.5], R: [-0.36, 1.00, -0.16], L: [0.36, 1.00, -0.16], fL: [0.12, 0.45, 0, 0], fR: [-0.12, 0.38, 0, 0], saya: [-0.9] }),
      k(1.35, LYING, { hat: [0.3], R: [-0.22, 1.60, 0.22], L: [0.30, 1.62, 0.02], fL: [0.12, 0.72, 0, -0.9], fR: [-0.11, 0.42, 0, 0] }),
      ...[2.0, 4.5, 7.0].map((t, i) => k(t, LYING, {
        body: [i === 1 ? -1.475 : -1.50, 0, 0], hat: [1], R: [-0.105, 1.60, -0.115], palmR: [0.3, 0, 1], L: [0.105, 1.60, -0.115], palmL: [-0.3, 0, 1], fL: [0.11, 0.78, 0, -1.0], fR: [-0.11, 0.40 + (i === 1 ? 0.01 : 0), 0, 0], splay: [0.1, 0.1],
      })),
    ],
  },
  drink: {
    sword: 'in', calm: true, time: 3.4, cancel: 3.0, blend: 0.2, legs: true, pace: 0.35, on: [[0.42, 'take gourd'], [1.35, 'drink'], [1.75, 'drink'], [2.15, 'drink'], [3.0, 'drop gourd']],
    keys: [
      k(0, { R: [-0.27, 1.00, -0.06], blade: [0, -1, 0] }), k(0.42, { R: [-0.235, 0.985, -0.135], blade: [0, -1, 0.05], body: [0.03, -0.18, 0], head: [0.10, -0.25, 0] }),
      k(0.85, { R: [-0.20, 1.26, 0.28], blade: [-0.25, -0.95, 0.10] }),
      k(1.20, { R: [-0.065, 1.515, 0.205], blade: [-0.35, 0.10, 0.93], body: [-0.05, 0, 0], head: [-0.24, 0, 0] }),
      k(1.60, { R: [-0.065, 1.545, 0.190], blade: [-0.35, 0.42, 0.83], body: [-0.10, 0, 0], head: [-0.40, 0, 0] }),
      k(2.25, { R: [-0.065, 1.550, 0.188], blade: [-0.35, 0.46, 0.81], body: [-0.11, 0, 0], head: [-0.42, 0, 0] }),
      k(2.60, { R: [-0.20, 1.26, 0.28], blade: [-0.25, -0.95, 0.10], head: [0.08, 0, 0] }),
      k(3.0, { R: [-0.235, 0.985, -0.135], blade: [0, -1, 0.05], body: [0.03, -0.18, 0] }), k(3.4, {}),
    ],
  },
  /** Lifts one of the seven name tags and reads it. */
  tags: {
    sword: 'in', calm: true, time: 4.2, cancel: 3.7, blend: 0.2, legs: true, pace: 0.3, on: [[0.45, 'take tag'], [0.45, 'tag'], [3.6, 'drop tag'], [3.6, 'tag']],
    keys: [
      k(0, { R: [-0.24, 1.02, 0.20], blade: [0, 1, 0] }), k(0.45, { R: [-0.150, 0.990, 0.295], blade: [0.1, 0.9, 0.3], body: [0.10, -0.06, 0], head: [0.30, -0.12, 0] }),
      k(1.10, { R: [-0.035, 1.255, 0.310], blade: [0.10, 0.90, 0.30], L: [0.060, 1.205, 0.290], palmL: [-0.4, 0.7, -0.5], body: [0.05, 0, 0], head: [0.34, 0, 0] }),
      k(2.2, { R: [-0.035, 1.265, 0.300], blade: [0.10, 0.90, 0.32], L: [0.060, 1.215, 0.280], palmL: [-0.4, 0.7, -0.5], body: [0.06, 0, 0], head: [0.38, 0.03, 0.03] }),
      k(3.0, { R: [-0.035, 1.255, 0.300], blade: [0.10, 0.90, 0.32], L: [0.060, 1.205, 0.280], palmL: [-0.4, 0.7, -0.5], body: [0.07, 0, 0], head: [0.44, 0.02, 0.02] }),
      k(3.6, { R: [-0.150, 0.990, 0.295], blade: [0.1, 0.9, 0.3], body: [0.08, -0.06, 0], head: [0.25, -0.12, 0] }), k(4.2, {}),
    ],
  },
  pickup: {
    sword: 'in', calm: true, time: 1.7, cancel: 1.35, blend: 0.15, pace: 0, on: [[0.70, 'grab']],
    keys: [
      k(0, { hip: [0, -0.10, 0], body: [0.20, 0, 0] }, FEET.even),
      k(0.60, { hip: [0, -0.53, -0.06], body: [0.96, 0.10, 0], level: [0.45], R: [-0.13, 1.03, 0.37], palmR: [0.3, 0, -1], fL: [0.14, -0.20, 0, 0.9], fR: [-0.13, 0.20, 0, 0], splay: [0.45, 0.35] }),
      k(0.85, { hip: [0, -0.53, -0.06], body: [0.97, 0.12, 0], level: [0.45], R: [-0.10, 1.03, 0.37], palmR: [0.7, 0, -0.7], fL: [0.14, -0.20, 0, 0.9], fR: [-0.13, 0.20, 0, 0], splay: [0.45, 0.35] }),
      k(1.35, { hip: [0, -0.06, 0], body: [0.12, 0, 0], R: [-0.13, 1.12, 0.30], palmR: [0.3, 1, 0], head: [0.2, 0, 0] }, FEET.even), k(1.7, FEET.even),
    ],
  },
  /** Speaking with his hands. Goes on until he moves. */
  talk: {
    sword: 'in', calm: true, time: 3, loop: [0.4, 5.2], blend: 0.25, out: 0.3, legs: true, pace: 0.6,
    keys: [
      k(0, {}), k(0.4, { R: [-0.20, 1.14, 0.29], palmR: [0.5, 0.85, 0], head: [0.03, 0.03, 0] }),
      k(0.9, { R: [-0.15, 1.20, 0.34], palmR: [0.3, 0.95, 0], head: [0.10, 0, 0.02], body: [0.05, 0.03, 0] }), k(1.5, { R: [-0.27, 1.17, 0.32], palmR: [0.2, 0.98, 0], head: [-0.02, -0.08, -0.03], body: [0.03, -0.05, 0] }),
      k(2.2, { R: [-0.18, 1.10, 0.31], palmR: [0.9, 0.4, 0], head: [0.08, 0.06, 0.02] }), k(2.8, { R: [-0.13, 1.25, 0.29], palmR: [0.6, 0.2, -0.7], head: [0.02, 0.02, 0.05] }),
      k(3.5, { R: [-0.25, 1.05, 0.26], palmR: [0.8, 0.5, 0], head: [0.06, -0.04, 0] }), k(4.4, { R: [-0.24, 1.09, 0.28], palmR: [0.7, 0.7, 0], head: [-0.01, 0.07, -0.02] }),
      k(5.2, { R: [-0.20, 1.14, 0.29], palmR: [0.5, 0.85, 0], head: [0.03, 0.03, 0] }),
    ],
  },
  point: {
    sword: 'in', calm: true, time: 1.8, cancel: 1.2, blend: 0.18, legs: true, pace: 0.6,
    keys: [k(0, {}), k(0.35, { R: [-0.17, 1.40, 0.49], palmR: [0.8, -0.6, 0], body: [0.05, 0.14, 0], head: [-0.02, 0, 0] }), k(1.2, { R: [-0.17, 1.41, 0.49], palmR: [0.8, -0.6, 0], body: [0.05, 0.14, 0], head: [-0.02, 0, 0] }), k(1.8, {})],
  },
  /** Pulls the brim of his hat down. */
  brim: {
    calm: true, sword: 'in', time: 1.9, cancel: 1.4, blend: 0.2, legs: true, pace: 0.8, on: [[0.5, 'cloth']],
    keys: [k(0, {}), k(0.45, { R: [-0.175, 1.625, 0.275], palmR: [0.2, 0.5, -1], head: [0.02, 0, 0] }), k(0.80, { R: [-0.165, 1.590, 0.285], palmR: [0.2, 0.5, -1], head: [0.20, 0, 0], hat: [0.045] }), k(1.15, { R: [-0.165, 1.590, 0.285], palmR: [0.2, 0.5, -1], head: [0.20, 0, 0], hat: [0.045] }), k(1.9, {})],
  },
  nod: { calm: true, time: 0.95, cancel: 0.7, blend: 0.1, legs: true, pace: 1, keys: [k(0, {}), k(0.22, { head: [0.28, 0, 0] }), k(0.42, { head: [0.02, 0, 0] }), k(0.62, { head: [0.18, 0, 0] }), k(0.95, {})] },
  refuse: { calm: true, time: 1.2, cancel: 0.9, blend: 0.1, legs: true, pace: 1, keys: [k(0, {}), k(0.22, { head: [0.05, 0.38, 0] }), k(0.50, { head: [0.05, -0.38, 0] }), k(0.78, { head: [0.05, 0.28, 0] }), k(1.2, {})] },
  /** What he does on his own when nothing happens for a while. */
  look: { calm: true, time: 4.2, cancel: 0, blend: 0.3, legs: true, pace: 1, keys: [k(0, {}), k(0.9, { head: [0.0, 0.62, 0], body: [0.02, 0.16, 0] }), k(1.7, { head: [0.0, 0.60, 0], body: [0.02, 0.16, 0] }), k(2.6, { head: [-0.03, -0.60, 0], body: [0.02, -0.14, 0] }), k(3.3, { head: [-0.03, -0.58, 0], body: [0.02, -0.14, 0] }), k(4.2, {})] },
};

/** A low, fast slide in any direction. `side` and `ahead` are -1..1, seen from him. */
export function dodge(side, ahead) {
  const reach = (k2) => ({
    fL: [0.13 + side * (side > 0 ? 0.34 : 0.06) * k2, ahead * 0.36 * k2 - 0.10, 0, ahead < -0.3 ? -0.1 : 0.45], fR: [-0.13 + side * (side < 0 ? 0.34 : 0.06) * k2, -ahead * 0.30 * k2 + 0.08, 0, ahead < -0.3 ? 0.3 : 0.55],
  });
  return {
    time: 0.46, cancel: 0.30, blend: 0.05, pace: 0, safe: [0.02, 0.28], on: [[0.01, 'dodge'], [0.30, 'skid']],
    keys: [
      k(0, { hip: [0, -0.14, 0], body: [0.15 * ahead, 0, 0] }, reach(0.4)), k(0.10, { hip: [side * 0.08, -0.29, ahead * 0.08], body: [0.12 + ahead * 0.46, side * 0.15, side * 0.36] }, reach(1)),
      k(0.26, { hip: [side * 0.04, -0.27, 0], body: [0.12 + ahead * 0.20, side * 0.10, side * 0.10] }, reach(1)), k(0.46, { hip: [0, -0.07, 0], body: [0.06, 0, 0] }, FEET.ready),
    ],
  };
}

/** Numbers of one field at time t, along a curve through its keys that never swings past them. */
function track(keys, t) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const A = keys[i], B = keys[i + 1] ?? A, h = B[0] - A[0];
  if (h <= 0 || t <= A[0]) return A[1];
  if (t >= B[0]) return B[1];
  const before = keys[i - 1], after = keys[i + 2], u = (t - A[0]) / h;
  return A[1].map((a, c) => {
    const b = B[1][c], d = (b - a) / h;
    const slope = (e) => (e === null || e * d <= 0 ? 0 : (2 * e * d) / (e + d));
    const m0 = slope(before ? (a - before[1][c]) / (A[0] - before[0]) : null), m1 = slope(after ? (after[1][c] - b) / (after[0] - B[0]) : null);
    const u2 = u * u, u3 = u2 * u;
    return a * (2 * u3 - 3 * u2 + 1) + m0 * h * (u3 - 2 * u2 + u) + b * (3 * u2 - 2 * u3) + m1 * h * (u3 - u2);
  });
}

/** Split a move into one list of keys per field, once. */
const TRACKS = new WeakMap();
function tracks(move) {
  if (!TRACKS.has(move)) {
    const out = {};
    for (const [t, pose] of move.keys) for (const [name, v] of Object.entries(pose)) (out[name] ??= []).push([t, v]);
    TRACKS.set(move, out);
  }
  return TRACKS.get(move);
}

const UNIT = new Set(['blade', 'palmR', 'palmL', 'edge', 'bow']);
const between = (a, b, t) => normalize(a.map((v, i) => lerp(v, b[i], t)));
/** Turn from one direction to another. Opposite ones go round by the right side, not through the body. */
export function swing(a, b, t) {
  const facing = dot(a, b);
  if (facing > -0.25) return between(a, b, t);
  // Halfway point: square to `a`, to the right unless `b` is already on the other side.
  const square = (v) => sub(v, scale(a, dot(v, a)));
  let side = square([-1, -0.15, 0.1]);
  if (Math.hypot(...side) < 0.2) side = square([0, 0.2, 1]);
  side = normalize(side);
  if (dot(side, b) < -0.2) side = scale(side, -1);
  return t < 0.5 ? between(a, side, t * 2) : between(side, b, t * 2 - 1);
}
export function mixPose(a, b, t) {
  const out = {};
  for (const name of Object.keys(b)) {
    const p = a[name] ?? b[name], q = b[name];
    out[name] = UNIT.has(name) ? swing(p, q, t) : q.map((v, i) => lerp(p[i], v, t));
  }
  return out;
}

/**
 * The pose of `move` at time t, laid over `base`. Where the move says nothing about a field before its first
 * key or after its last, it eases from and to the base.
 */
export function sample(move, t, base, stride = 0) {
  const out = { ...base }, all = tracks(move);
  for (const [name, keys] of Object.entries(all)) {
    let v = track(keys, t);
    const first = keys[0][0], last = keys[keys.length - 1][0];
    // Fields that start late or stop early hand over to whatever he was doing.
    let w = 1;
    const nextKey = move.keys.find(([at]) => at > last)?.[0], lastKey = [...move.keys].reverse().find(([at]) => at < first)?.[0];
    if (t > last && nextKey !== undefined) w = 1 - smoothstep(last, nextKey, t);
    if (t < first && lastKey !== undefined) w = smoothstep(lastKey, first, t);
    if (UNIT.has(name)) v = normalize(v);
    if (stride > 0 && (name === 'fL' || name === 'fR' || name === 'hip' || name === 'splay')) w *= 1 - stride;
    out[name] = w >= 1 ? v : UNIT.has(name) ? swing(base[name], v, w) : v.map((x, i) => lerp(base[name][i], x, w));
  }
  if (all.blade) out.edge = edgeOf(move, all.blade, t, out.blade);
  return out;
}

/** Edge down and forward at rest; while cutting it leads the way the blade is moving. */
export function edgeOf(move, keys, t, blade) {
  const calm = restEdge(blade);
  if (!move?.trail) return calm;
  const [a, b] = move.trail, w = smoothstep(a - 0.05, a + 0.02, t) * (1 - smoothstep(b, b + 0.10, t));
  if (w <= 0) return calm;
  const p = normalize(track(keys, t - 0.008)), q = normalize(track(keys, t + 0.008)), go = sub(q, p), speed = Math.hypot(...go);
  if (speed < 1e-3) return calm;
  const lead = normalize(sub(go, scale(blade, dot(go, blade))));
  return swing(calm, lead, w * clamp(speed * 30, 0, 1));
}
/** The edge of a sword held in front faces down; raised overhead it faces forward and up. */
export const restEdge = (blade) => {
  const e = cross(blade, normalize([-1, blade[0] * 0.3, 0])), l = Math.hypot(...e);
  return l > 0.2 ? scale(e, 1 / l) : normalize([0, -1, 0.3]);
};

// ---------------------------------------------------------------- moves for people without a sword at the hip

/** Take a weapon from the back, and put it away again. Used as `unsheathe` and `sheathe`. */
export const FROM_BACK = {
  draw: null,
  unsheathe: { time: 0.70, cancel: 0.50, blend: 0.14, on: [[0.24, 'out'], [0.24, 'cloth']], legs: true, pace: 0.5, keys: [
    k(0, { R: [-0.24, 1.40, 0.10], blade: [0.2, -0.7, -0.6], two: [0] }), k(0.24, { R: [-0.20, 1.60, -0.10], blade: [0.3, -0.85, -0.4], two: [0], body: [0.06, -0.12, 0] }),
    k(0.42, { R: [-0.28, 1.50, 0.24], blade: [-0.3, 0.9, 0.2], two: [0] }), k(0.70, READY) ] },
  sheathe: { sword: 'out', time: 0.95, cancel: 0.80, blend: 0.14, on: [[0.52, 'in'], [0.52, 'cloth']], legs: true, pace: 0.5, keys: [
    k(0, { R: [-0.24, 1.36, 0.28], blade: [-0.2, 0.9, 0.3], two: [0] }), k(0.30, { R: [-0.26, 1.54, 0.16], blade: [-0.5, 0.5, -0.6], two: [0] }),
    k(0.52, { R: [-0.20, 1.60, -0.10], blade: [0.3, -0.85, -0.4], two: [0], body: [0.06, -0.12, 0] }), k(0.95, {}) ] },
};
/** The same from the belt. */
export const FROM_BELT = {
  draw: null,
  unsheathe: { time: 0.46, cancel: 0.30, blend: 0.10, on: [[0.14, 'out'], [0.14, 'draw']], legs: true, pace: 0.6, keys: [
    k(0, { R: [0.06, 1.06, 0.24], blade: [0.6, -0.7, -0.2], two: [0] }), k(0.14, { R: [0.10, 1.05, 0.22], blade: [0.7, -0.6, -0.2], two: [0], body: [0.06, 0.16, 0] }), k(0.28, { R: [-0.14, 1.20, 0.40], blade: [-0.2, 0.5, 0.8], two: [0] }), k(0.46, READY) ] },
  sheathe: { sword: 'out', time: 0.70, cancel: 0.55, blend: 0.12, on: [[0.40, 'in'], [0.40, 'click']], legs: true, pace: 0.6, keys: [
    k(0, { R: [-0.12, 1.16, 0.36], blade: [0.3, 0.5, 0.6], two: [0] }), k(0.40, { R: [0.10, 1.05, 0.22], blade: [0.7, -0.6, -0.2], two: [0], body: [0.06, 0.16, 0], head: [0.14, 0.1, 0] }), k(0.70, {}) ] },
};
/** Sitting on the heels, hands in the lap: how anyone in a long skirt sits. */
export const KNEEL = { sit: {
  sword: 'in', calm: true, time: 3, loop: [1.4, 5.4], blend: 0.3, out: 0.7, pace: 0, on: [[0.7, 'cloth']],
  keys: [...MOVES.pray.keys.slice(0, 3), ...[1.4, 3.4, 5.4].map((t, i) => k(t, SEIZA, { body: [i === 1 ? 0.05 : 0.03, 0, 0], head: [i === 1 ? 0.06 : 0.02, 0, 0], R: [-0.065, 1.040, 0.235], palmR: [0.3, -0.95, 0], L: [0.065, 1.050, 0.245], palmL: [-0.3, -0.95, 0] }))],
} };
