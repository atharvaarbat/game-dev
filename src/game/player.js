import { solveLimb } from '../engine/ik.js';
import { MAT } from '../engine/materials.js';
import {
  add, angleDelta, clamp, cross, damp, dot, lerp, mul, normalize, rotX, rotY, rotZ, scale, scaling, smoothstep, sub, transformDir, transformPoint, translation,
} from '../engine/math.js';
import { MeshBuilder } from '../engine/mesh.js';
import { Garments, armShape } from './garments.js';
import { HILT, INTO, LOW, MOVES, READY, REST_L, dodge, mixPose, restEdge, sample } from './moves.js';
import { BODY, curve } from './figure.js';
import { GOURD, TOMA } from './samurai.js';

const WALK = 3.4, RUN = 6.4, JUMP = 7.4;
const WALK_STRIDE = 0.40, RUN_STRIDE = 0.72;   // half the distance a planted foot covers
const PARRY = 0.22;                            // seconds after raising the guard in which a blow is knocked aside
const ALERT = 5;                               // seconds he keeps his guard up after a fight
const TAU = Math.PI * 2;
const GRIP = 0.122;                            // from the right hand to the left, on the sword

/** Matrix for a limb part hanging from `a` to `b`, with its x axis as near to `x` as it can be. */
function along(a, b, x, spare) {
  const y = normalize(sub(a, b));
  let u = sub(x, scale(y, dot(x, y)));
  if (Math.hypot(...u) < 0.15) u = sub(spare, scale(y, dot(spare, y)));
  u = normalize(u);
  return [...u, 0, ...y, 0, ...cross(u, y), 0, ...a, 1];
}
/** Matrix at `p` whose y runs along `y`, with z as near to `z` as it can be. */
function upright(p, y, z) {
  let w = sub(z, scale(y, dot(z, y)));
  if (Math.hypot(...w) < 1e-3) w = sub([0.3, 0.2, 1], scale(y, dot([0.3, 0.2, 1], y)));
  w = normalize(w);
  return [...cross(y, w), 0, ...y, 0, ...w, 0, ...p, 1];
}

/** Something hanging from his belt: a weight on a string, held outside his clothes. */
class Dangle {
  /** `pivot` is on the belt in body space, `angle` the way out from the body, 0 = front. */
  constructor(pivot, angle, length) { Object.assign(this, { pivot, angle, length }); }
  update(torso, dt) {
    const p = transformPoint(torso, this.pivot), { length: l } = this;
    if (!this.bob || Math.hypot(...sub(p, this.top)) > 1) { this.bob = add(p, [0, -l, 0]); this.old = [...this.bob]; }
    this.top = p;
    const h = Math.min(dt, 0.033);
    if (h > 0) {
      const next = this.bob.map((v, i) => v + (v - this.old[i]) * Math.exp(-2.6 * h) - (i === 1 ? 9.8 * h * h : 0));
      this.old = this.bob;
      this.bob = add(p, scale(normalize(sub(next, p)), l));
    }
    const d = normalize(sub(this.bob, p)), local = [0, 4, 8].map((c) => d[0] * torso[c] + d[1] * torso[c + 1] + d[2] * torso[c + 2]);
    const s = Math.sin(this.angle), c = Math.cos(this.angle), down = Math.max(0.2, -local[1]);
    const out = clamp(Math.atan2(local[0] * s + local[2] * c, down), -0.03, 1.1), side = clamp(Math.atan2(local[0] * c - local[2] * s, down), -0.6, 0.6);
    return mul(torso, translation(...this.pivot), rotY(this.angle), rotX(-out), rotZ(side), rotY(-this.angle), translation(...this.pivot.map((v) => -v)));
  }
}

/** Parts that differ between the left and the right side. */
const PAIRED = new Set(['upperArm', 'foreArm', 'fist', 'palm', 'foot', 'sode']);
/** Parts already on the graphics card, so a second person of the same figure costs nothing to build. */
const BUILT = new WeakMap();
/** Upload every part of a figure. Paired ones become nameL and nameR. */
function assemble(renderer, figure) {
  if (!BUILT.has(renderer)) BUILT.set(renderer, new Map());
  const known = BUILT.get(renderer), { parts, detail = 1 } = figure;
  if (known.has(figure)) return known.get(figure);
  const make = (fn, side) => { const mb = new MeshBuilder(); mb.detail = detail; fn(mb, side); return renderer.mesh(mb.build()); }, out = {};
  known.set(figure, out);
  for (const [name, fn] of Object.entries(parts)) {
    if (PAIRED.has(name)) { out[`${name}L`] = make(fn, 1); out[`${name}R`] = make(fn, -1); } else out[name] = make(fn);
  }
  return out;
}

/** Anyone who walks, fights or talks. `figure` says who; see cast/index.js. The hero is the default. */
export class Player {
  constructor(renderer, effects, figure = TOMA) {
    this.figure = figure;
    this.size = figure.scale ?? 1;
    this.fx = effects;
    this.renderer = renderer;
    this.body = { pos: [0, 0.1, 0], vel: [0, 0, 0], radius: 0.3, height: 1.75, head: 1.92, brim: 0.38, grounded: true };
    this.prev = [...this.body.pos];
    this.pos = [...this.body.pos];   // interpolated, used for rendering
    this.height = this.pos[1];       // smoothed over stair steps
    this.yaw = Math.PI / 4;
    this.hat = true;
    this.meshes = assemble(renderer, figure);
    this.hide = new Set(figure.hide);  // mesh names not to draw: things he does not carry yet, or has lost
    this.unarmed = false;            // has a weapon but will not use it now
    this.cover = false;              // fights with the sword still in its scabbard
    this.garments = new Garments(renderer, figure.cloth, (figure.detail ?? 1) < 1);
    this.ropeMesh = figure.rope && renderer.mesh(new Float32Array(0));
    this.trailMesh = renderer.mesh(new Float32Array(0));
    /** Things that swing from the belt, by mesh name. */
    this.dangles = Object.fromEntries(Object.entries(figure.dangles ?? {}).map(([name, at]) => [name, new Dangle(...at)]));
    this.onSlash = () => {};
    this.gaze = null;                // someone or somewhere to look at: a position, or { pos, size }
    this.glance = [0, 0];            // how far his head has turned that way
    this.extra = null;               // more moves he may be told to do, as scenes need
    this.relax();
  }

  /** Forget every movement in progress and stand still. */
  relax() {
    this.phase = 0;
    this.stride = 0;
    this.airTime = 0;
    this.squash = 0;
    this.ready = 0;                  // 0 = sword low, 1 = middle guard
    this.alert = 0;                  // seconds of watchfulness left
    this.quiet = 0;                  // seconds without anything happening
    this.settle = 0;                 // seconds until he can walk after getting up
    this.lean = [0, 0];              // into speeding up, and into turns
    this.spin = 0;                   // how fast he is turning on the spot
    this.lastYaw = this.yaw;
    this.lastSpeed = 0;
    this.feet = [0, 0];              // smoothed ground height under each foot
    this.trail = [];
    this.action = null;              // { name, move, t }
    this.queue = null;               // what to do when this move is over
    this.buffer = null;              // a button pressed slightly too early
    this.guarding = false;
    this.held = false;               // button for a move that waits (guard, heavy cut)
    this.drawn ??= false;
    this.taken = null;               // mesh name of what is in the right hand: gourd, tag, brush
    this.shown = null;               // the pose on screen, and the one being left behind
    this.from = null;
  }

  /** Drop the hero into a map, facing the middle of it. */
  enter(physics, x, z, yaw) {
    this.physics = physics;
    const y = physics.supportHeight(x, physics.groundHeight(x, z) + 0.3, z, 0.3);
    Object.assign(this.body, { pos: [x, y, z], vel: [0, 0, 0], grounded: true });
    this.prev = [x, y, z];
    this.pos = [x, y, z];
    this.height = y;
    this.yaw = yaw;
    this.relax();
    this.garments.last = null;
  }

  get wading() { const [x, y, z] = this.body.pos; return y < this.physics.waterHeight(x, z) - 0.12; }
  get forward() { return [Math.sin(this.yaw), 0, Math.cos(this.yaw)]; }
  /** Name of the current move, or null. */
  get doing() { return this.action?.name ?? null; }
  /** Nothing can hurt him at this moment of a dodge. */
  get safe() { const s = this.action?.move.safe; return !!s && this.action.t >= s[0] && this.action.t <= s[1]; }
  get busy() { const a = this.action; return !!a && (a.move.down || a.t < (a.move.cancel ?? a.move.time)) && !(a.move.calm && a.move.loop); }

  // ---------------------------------------------------------------- what he can be told to do

  /** Ease from what is on screen now into whatever comes next. */
  blendOver(seconds) {
    if (this.shown) this.from = { pose: this.shown, t: 0, time: seconds };
  }
  /** This person's own version of a move, if there is one. */
  known(name) { return this.figure.moves?.[name] ?? MOVES[name] ?? this.extra?.[name]; }
  play(name, move = this.known(name)) {
    if (move.sword === 'out' && (!this.figure.weapon || this.unarmed)) return false;       // nothing to fight with
    // Everyday things are done with the sword put away, and fighting with it drawn.
    if (move.sword === 'in' && this.drawn) { this.queue = name; return name !== 'sheathe' && this.play('sheathe'); }
    if (move.sword === 'out' && !this.drawn) { this.queue = name; return this.play('unsheathe'); }
    this.leave();
    this.blendOver(move.blend ?? 0.12);
    this.action = { name, move, t: 0 };
    this.quiet = 0;
    this.buffer = null;
    if (!move.calm && name !== 'sheathe') this.alert = ALERT;
    return true;
  }
  /** Put back anything borrowed when a move ends early. */
  leave() {
    if (!this.action) return;
    this.taken = null;
    this.action = null;
  }
  /** Do it now, or as soon as the current move lets go. */
  ask(name, aim, run = () => this.play(name)) {
    if (this.settle > 0 || this.busy) { this.buffer = { run, aim, age: 0 }; return false; }
    if (aim !== undefined) this.yaw = aim;
    return run();
  }

  /** Cut. Repeated, it becomes a chain of three; running, falling or sheathed it is a different cut. */
  startSlash(aim) {
    if (!this.figure.weapon || this.unarmed) return false;
    return this.ask('cut', aim, () => {
      const { name, move } = this.action ?? {}, speed = Math.hypot(this.body.vel[0], this.body.vel[2]);
      if (!this.drawn && this.cover) return this.play('cut1');
      if (!this.drawn) return this.play(this.known('draw') ? 'draw' : 'unsheathe');
      if (this.figure.weapon.kind === 'bow') return this.play('shoot');
      if (!this.body.grounded) return this.play('drop');
      if (speed > WALK * 1.25) return this.play('rush');
      return this.play(move?.next && name.startsWith('cut') ? move.next : 'cut1');
    });
  }
  thrust(aim) { return this.ask('thrust', aim); }
  kick(aim) { return this.ask('kick', aim); }
  /** Hold to gather strength, let go to strike. */
  heavy(on, aim) {
    this.held = on;
    this.guarding = false;
    if (on) this.ask('heavy', aim);
  }
  guard(on) {
    this.held = this.guarding = on;
    if (on && this.doing !== 'guard') this.ask('guard');
  }
  /** Slide away towards a world direction, or straight back. */
  dodge([x, z] = [0, 0]) {
    if (!this.body.grounded) return false;
    return this.ask('dodge', undefined, () => {
      const l = Math.hypot(x, z), f = this.forward, way = l > 0.1 ? [x / l, z / l] : [-f[0], -f[2]];
      this.play('dodge', dodge(way[0] * f[2] - way[1] * f[0], way[0] * f[0] + way[1] * f[2]));
      this.body.vel[0] = way[0] * 9.5;
      this.body.vel[2] = way[1] * 9.5;
      this.fx.dust(this.body.pos, 7, this.wading);
      return true;
    });
  }
  toggleSword() { return !!this.figure.weapon && !this.unarmed && this.ask(this.drawn ? 'sheathe' : 'unsheathe'); }
  /** An everyday action. Asking for the same one again ends it. */
  act(name) {
    if (this.doing === name && this.known(name).loop) return this.rest();
    return this.ask(name);
  }
  /** End a sitting, kneeling or lying action and get up. */
  rest() {
    const { move } = this.action ?? {};
    if (!move) return;
    const out = move.out ?? 0.25;
    this.blendOver(out);
    this.settle = move.legs ? 0 : out * 0.75;
    this.leave();
  }
  /** A blow lands on him. `crush` goes through a guard. Returns what became of it: 'dodged', 'parried', 'blocked' or 'hurt'. */
  hit({ from, fatal = false, hard = false, crush = false } = {}) {
    if (this.safe) return 'dodged';
    if (this.action?.move.down) return 'hurt';
    if (from) this.yaw = Math.atan2(from[0] - this.body.pos[0], from[2] - this.body.pos[2]);
    this.queue = null;
    if (this.doing === 'guard' && !fatal && !crush) {
      const early = this.action.t < PARRY && this.action.fresh !== false;
      this.play(early ? 'parry' : 'block');
      this.queue = this.held ? 'guard' : null;
      return early ? 'parried' : 'blocked';
    }
    this.play(fatal ? 'die' : hard ? 'fall' : 'hurt');
    return 'hurt';
  }
  getUp() { if (this.action?.move.down) this.play(this.action.move.then); }

  /** `coyote` time lets a jump pressed just after leaving a ledge still count. */
  jump() {
    if (this.airTime > 0.09 || this.body.vel[1] > 0.5 || this.busy || this.settle > 0) return false;
    if (this.action?.move.calm) { this.rest(); if (this.settle > 0) return false; }
    this.body.vel[1] = this.wading ? JUMP * 0.7 : JUMP;
    this.body.grounded = false;
    this.airTime = 1;
    this.fx.dust(this.body.pos, 5, this.wading);
    this.fx.cue('jump', { pos: this.body.pos });
    return true;
  }

  // ---------------------------------------------------------------- simulation

  /** Fixed-rate simulation. `move` is a world-space xz direction of length <= 1. */
  step(dt, move, run) {
    const b = this.body, moving = Math.hypot(...move) > 0.05;
    this.prev = [...b.pos];
    this.tick(dt, moving);
    const { action } = this, free = !action || action.t >= (action.move.cancel ?? action.move.time) && !action.move.down;
    const pace = this.settle > 0 ? 0 : free && !action?.move.legs ? 1 : action.move.pace ?? 0.15;
    const top = (this.wading ? 0.55 : 1) * (run && pace > 0.7 ? RUN : WALK) * pace;
    // A dodge or lunge carries on under its own weight; feet only grip again at the end.
    const grip = !b.grounded ? 3.5 : action && !free && !action.move.legs ? 6 : 13, k = damp(grip, dt);
    b.vel[0] += (move[0] * top - b.vel[0]) * k;
    b.vel[2] += (move[1] * top - b.vel[2]) * k;
    const fall = b.vel[1], wasUp = !b.grounded;
    this.physics.moveCharacter(b, dt);
    this.airTime = b.grounded ? 0 : this.airTime + dt;
    if (wasUp && b.grounded && fall < -3) {
      this.squash = clamp(-fall / 12, 0.2, 1);
      this.fx.dust(b.pos, 9, this.wading);
      this.fx.cue('land', { pos: b.pos, force: this.squash });
    }
    if (moving && pace > 0 && (free || action.move.legs) && !action?.move.faces)
      this.yaw += angleDelta(this.yaw, Math.atan2(move[0], move[1])) * damp(14, dt);
  }

  /** Turn towards a yaw while guarding, so he can circle an enemy. */
  face(yaw, dt) { if (this.action?.move.faces) this.yaw += angleDelta(this.yaw, yaw) * damp(12, dt); }

  /** Advance the current move: its events, its blows, and what follows it. */
  tick(dt, moving = false) {
    this.alert = Math.max(0, this.alert - dt);
    this.settle = Math.max(0, this.settle - dt);
    this.quiet = moving || this.action || this.drawn ? 0 : this.quiet + dt;
    if (this.quiet > 11) this.play((this.fidget = !this.fidget) || !this.meshes.cords ? 'look' : 'brim');
    if (this.buffer && (this.buffer.age += dt) > 0.45) this.buffer = null;
    const a = this.action;
    if (a) {
      const { move } = a, before = a.t;
      a.t += dt;
      if (move.hold !== undefined && a.t > move.hold && before <= move.hold && (move.down || this.held)) { a.t = move.hold; a.fresh = false; }
      if (move.loop && a.t > move.loop[1]) a.t -= move.loop[1] - move.loop[0];
      const passed = (t) => t > before && t <= a.t;
      for (const [t, what] of move.on ?? []) if (passed(t)) this.event(what);
      for (const [t, speed] of move.push ?? []) if (passed(t)) {
        const f = this.forward, g = this.body.grounded ? 1 : 0.35;
        this.body.vel[0] += f[0] * speed * g;
        this.body.vel[2] += f[2] * speed * g;
      }
      if (move.trail && passed(move.trail[0])) this.fx.cue('swing', { pos: this.body.pos, side: a.name === 'cut2' || a.name === 'rush' ? -1 : 1, heavy: move.heavy, dull: this.cover || move.dull });
      for (const t of move.hit ?? []) if (passed(t)) this.onSlash(this.body.pos, this.yaw, this.cover ? { ...move, blunt: true } : move);
      const over = !move.loop && a.t >= move.time, open = a.t >= (move.cancel ?? move.time) && !move.down;
      if (over) { this.blendOver(0.2); this.leave(); }
      else if (moving && move.calm && a.t > 0.3 && (move.loop || (open && !move.legs))) this.rest();
      else if (moving && open && !move.calm && !move.legs && !this.queue) { this.blendOver(0.16); this.leave(); }
    }
    if (this.settle > 0) return;
    if (this.queue && !this.action) { const next = this.queue; this.queue = null; if (next !== 'guard' || this.held) this.play(next); }
    else if (this.buffer && !this.busy) { const { run, aim } = this.buffer; this.buffer = null; if (aim !== undefined) this.yaw = aim; run(); }
    else if (!this.action && this.held && this.guarding) this.play('guard');
  }

  event(what) {
    const at = this.body.pos;
    if (what === 'out') this.drawn = true;
    else if (what === 'in') { this.drawn = false; this.alert = 0; }
    else if (what.startsWith('take ')) this.taken = what.slice(5);
    else if (what.startsWith('drop ')) this.taken = null;
    else {
      this.fx.cue(this.cover && what === 'draw' ? 'cloth' : what, { pos: at });
      if (what === 'parry' && this.swordAt) this.fx.sparks?.(this.swordAt, 14);
      if (what === 'thud' || what === 'knees' || what === 'skid') this.fx.dust(at, what === 'thud' ? 12 : 5, this.wading);
    }
  }

  // ---------------------------------------------------------------- picture

  /** How he stands, walks, runs and falls when no move says otherwise. */
  carriage(dt, time) {
    const b = this.body, { gait = {}, rest: habit, weapon } = this.figure, speed = Math.hypot(b.vel[0], b.vel[2]) / this.size;
    const sliding = this.action && !this.action.move.legs && this.action.t < (this.action.move.cancel ?? this.action.move.time);
    const going = sliding ? 0 : clamp(speed / WALK, 0, 1), rush = sliding ? 0 : clamp((speed - WALK) / (RUN - WALK), 0, 1);
    // Turning on the spot he picks up his feet instead of swivelling.
    const pivot = b.grounded && !sliding ? clamp((this.spin - 0.7) / 5, 0, 0.42) * (1 - going) : 0;
    this.stride = lerp(this.stride, b.grounded ? Math.max(going, pivot) : 0, damp(12, dt));
    const { stride } = this, rest = 1 - stride;
    // Feet are on the ground for less of each step the faster he goes; above a jog both are in the air at once.
    const reach = lerp(0.2, lerp(WALK_STRIDE, RUN_STRIDE, rush), going) * (gait.stride ?? 1), duty = lerp(0.58, 0.40, rush);
    const before = Math.floor(this.phase / Math.PI);
    // Cadence follows from stride length, so a planted foot does not slide.
    if (!sliding) this.phase += (dt * (speed + pivot * 1.9) * Math.PI * duty) / reach;
    if (b.grounded && speed > 1 && Math.floor(this.phase / Math.PI) !== before) {
      this.fx.dust(b.pos, rush > 0.5 ? 3 : 1, this.wading);
      this.fx.cue('step', { pos: b.pos, rush });
    }
    this.squash = lerp(this.squash, 0, damp(9, dt));
    this.ready = lerp(this.ready, this.drawn && this.alert > 0 && rush < 0.4 ? 1 : 0, damp(7, dt));

    // Lean into speeding up and stopping, and into turns.
    if (dt > 0) {
      const push = clamp((speed - this.lastSpeed) / dt, -30, 30), turn = clamp(angleDelta(this.lastYaw, this.yaw) / dt, -8, 8);
      this.lean[0] = lerp(this.lean[0], sliding ? 0 : push * 0.007, damp(8, dt));
      this.lean[1] = lerp(this.lean[1], -turn * 0.030 * going, damp(8, dt));
      this.spin = lerp(this.spin, Math.abs(turn), damp(10, dt));
      this.lastSpeed = speed;
      this.lastYaw = this.yaw;
    }

    const f = this.forward, h = speed > 0.3 ? [b.vel[0] / speed, b.vel[2] / speed] : [f[0], f[2]];
    const ahead = h[0] * f[0] + h[1] * f[2], aside = h[0] * f[2] - h[1] * f[0];
    const foot = (side) => {
      const c = (((this.phase / TAU + (side > 0 ? 0 : 0.5)) % 1) + 1) % 1, planted = c < duty, t = planted ? c / duty : (c - duty) / (1 - duty);
      const way = (planted ? 1 - 2 * t : -Math.cos(t * Math.PI)) * reach * stride;
      const lift = planted ? 0 : Math.sin(t * Math.PI) ** 0.8 * lerp(0.07, 0.26, rush) * stride;
      // Down on the heel, roll over the foot, push off with the toes, and swing through.
      const strike = lerp(-0.34, -0.12, rush), off = lerp(0.62, 0.85, rush);
      const pitch = planted ? (t < 0.2 ? strike * (1 - t / 0.2) : off * smoothstep(0.55, 1, t)) : lerp(off, strike, smoothstep(0, 0.9, t));
      return [side * lerp(0.115, 0.075, rush * stride) + aside * way, rest * side * 0.03 + ahead * way, lift, pitch * stride * Math.sign(ahead + 0.3)];
    };
    const swing = Math.cos(this.phase) * stride, sway = Math.sin(this.phase) * stride, breath = Math.sin(time * 1.9) * rest, shift = Math.sin(time * 0.42) * rest;
    // Walking, the body rides highest over the standing leg; running, it is highest in the air.
    const bob = lerp(Math.abs(Math.sin(this.phase)) * 0.042 - 0.045, -0.040 * Math.cos(2 * (this.phase - Math.PI * duty)) - 0.070, rush) * stride;
    const armSwing = swing * lerp(0.42, 0.95, rush) * (ahead < -0.2 ? -1 : 1) + 0.06, arm = lerp(0.468, 0.385, rush * stride);
    let pose = {
      hip: [sway * lerp(0.020, 0.008, rush) + shift * 0.016, bob - 0.018 + breath * 0.004, 0],
      body: [0.03 + 0.035 * going * ahead + 0.21 * rush + this.lean[0] + breath * 0.006, swing * lerp(0.13, 0.24, rush), this.lean[1] - shift * 0.012],
      head: [breath * 0.012, shift * 0.05, 0], level: [0.75], turn: [0], hat: [0], saya: [0.05 * sway - 0.06 * rush + 0.05 * Math.sin(this.phase * 2) * rush], bare: [1],
      fL: foot(1), fR: foot(-1), splay: [0.14 * rest + 0.04, 0.14 * rest + 0.04],
      R: [-0.262 - 0.012 * breath, 1.37 - Math.cos(armSwing) * arm, Math.sin(armSwing) * arm + 0.03 + 0.09 * rush * stride], palmR: [0.93, 0, -0.35], palmL: REST_L.palmL,
      L: add(REST_L.L, [0, 0.006 * breath, -swing * 0.015]), blade: [0, -1, 0.01], edge: [0, 0, 1], two: [0], fingers: [0], bow: [0.1, 1, 0.1], pull: [0], whirl: [0],
    };
    if (weapon?.kind !== 'sword') {
      // No scabbard to rest a hand on: the left arm swings like the right.
      const back = -armSwing + 0.12;
      pose.L = [0.262 + 0.012 * breath, 1.37 - Math.cos(back) * arm, Math.sin(back) * arm + 0.03 + 0.09 * rush * stride];
      pose.palmL = [-0.93, 0, -0.35];
    }
    if (gait.stoop) pose.body[0] += gait.stoop;
    if (gait.sway) {
      // Never quite steady on his feet.
      const s1 = Math.sin(time * 0.83), s2 = Math.sin(time * 1.31 + 1);
      pose.body = add(pose.body, [0.04 * s2 * gait.sway, 0.06 * s1 * gait.sway, 0.09 * s1 * gait.sway]);
      pose.hip = add(pose.hip, [0.035 * s1 * gait.sway, 0, 0.02 * s2 * gait.sway]);
      pose.head = add(pose.head, [0.05 * s2 * gait.sway, 0, -0.07 * s1 * gait.sway]);
    }
    if (habit && !this.drawn) {
      // How this person likes to stand. Some of it is dropped when hurrying.
      const { hold = 0, ...own } = habit, w = 1 - stride * (1 - hold);
      for (const [name, v] of Object.entries(own)) pose[name] = name === 'body' || name === 'head' ? add(pose[name], scale(v, w)) : v.map((x, i) => lerp(pose[name][i], x + (i === 1 && v.length === 3 && !name.startsWith('palm') ? breath * 0.004 : 0), w));
    }
    if (this.drawn) {
      pose = { ...pose, ...LOW, edge: [0.1, -1, 0.2], R: add(LOW.R, [-0.05 * rush, 0.09 * rush - 0.006 * breath, -swing * 0.09 - 0.10 * rush]), blade: normalize(add(LOW.blade, [-0.10 * rush, 0.26 * rush + 0.03 * breath, 0])) };
      if (this.ready > 0.001) {
        const guard = { ...pose, ...READY, edge: restEdge(normalize(READY.blade)), R: add(READY.R, [sway * 0.008, breath * 0.007 + bob * 0.3, 0]), blade: normalize(add(READY.blade, [0.015 * shift, 0.02 * breath, 0])) };
        guard.body = [READY.body[0] + this.lean[0] + 0.03 * going * ahead, READY.body[1] + swing * 0.05, this.lean[1]];
        guard.hip = [pose.hip[0], READY.hip[1] + bob * 0.6 + breath * 0.005, 0];
        if (!this.twoHanded) { guard.two = [0]; guard.L = [0.17, 1.13, 0.27]; guard.palmL = [-0.6, -0.2, 0.7]; }
        for (const n of ['fL', 'fR', 'splay']) guard[n] = READY[n].map((v, i) => lerp(v, pose[n][i], stride));
        pose = mixPose(pose, guard, this.ready);
      }
    }
    if (!b.grounded) {
      const up = clamp(b.vel[1] / 8, -1, 1), w = smoothstep(0, 0.10, Math.min(this.airTime, 0.1) + (up > 0.4 ? 0.06 : 0));
      const air = {
        ...pose, body: [0.10 + 0.10 * Math.max(0, up) + 0.16 * rush, 0.10, 0], hip: [0, 0, 0],
        fL: [0.12, 0.16 + 0.10 * up, 0.30 + 0.12 * up, 0.45], fR: [-0.12, -0.14 - 0.10 * up, 0.12 + 0.05 * up, 0.75 + 0.2 * up],
        L: lerp3(pose.L, [0.44, 1.18, 0.12], clamp(-up * 1.6, 0, 1)), palmL: [0, -1, 0],
      };
      if (!this.drawn) air.R = [-0.42, 1.12 + 0.10 * Math.max(0, -up), 0.14];
      pose = mixPose(pose, air, w);
    }
    return pose;
  }

  get twoHanded() { const w = this.figure.weapon; return !!w && (w.two ?? w.kind === 'sword'); }

  /** Per-frame animation. Returns draw items for the renderer. */
  pose(dt, alpha, time, wind) {
    const b = this.body, raw = b.pos.map((v, i) => lerp(this.prev[i], v, alpha));
    this.height = b.grounded ? lerp(this.height, raw[1], damp(22, dt)) : raw[1];
    this.pos = [raw[0], this.height, raw[2]];

    let pose = this.carriage(dt, time);
    const a = this.action;
    if (a) {
      pose = sample(a.move, a.t, pose, a.move.legs ? 1 : 0);
      // Waiting with a raised sword he still breathes.
      if (a.move.hold === a.t && !a.move.down) pose.R = add(pose.R, [0, Math.sin(time * 3) * 0.004, 0]);
      if (a.move.down && a.t >= a.move.hold && a.name === 'fall') pose.body = add(pose.body, [Math.sin(time * 2.4) * 0.012, 0, 0]);
    }
    if (this.from) {
      this.from.t += dt;
      const k = this.from.t / this.from.time;
      // A full spin ends facing the same way, so it must not unwind.
      const left = this.from.pose, turn = left.turn[0] % TAU, old = { ...left, turn: [turn > Math.PI ? turn - TAU : turn] };
      if (k >= 1) this.from = null; else pose = mixPose(old, pose, smoothstep(0, 1, k));
    }
    this.shown = pose;
    return this.build(dt, time, wind, this.watch(dt, pose));
  }

  /** Turn the head, and a little of the shoulders, towards whoever he is attending to. */
  watch(dt, pose) {
    let want = [0, 0];
    if (this.gaze && !this.action?.move.down) {
      const g = this.gaze, at = Array.isArray(g) ? g : [g.pos[0], g.pos[1] + 1.5 * (g.size ?? 1) + (g.shown ? g.shown.hip[1] : 0), g.pos[2]];
      const eye = [this.pos[0], this.pos[1] + (1.5 + pose.hip[1]) * this.size, this.pos[2]], d = sub(at, eye), level = pose.level[0];
      const base = this.yaw + pose.turn[0] + pose.body[1] * (1 - level) + pose.head[1], side = angleDelta(base, Math.atan2(d[0], d[2]));
      // Nobody looks over his own back; past that he waits until the body has turned.
      if (Math.abs(side) < 2.1) want = [clamp(-Math.atan2(d[1], Math.hypot(d[0], d[2])) - pose.head[0], -0.4, 0.45), clamp(side, -1.05, 1.05)];
    }
    this.glance = this.glance.map((v, i) => lerp(v, want[i], damp(4.5, dt)));
    const [nod, turn] = this.glance;
    if (Math.abs(nod) + Math.abs(turn) < 0.004) return pose;
    return { ...pose, head: [pose.head[0] + nod, pose.head[1] + turn * 0.82, pose.head[2]], body: [pose.body[0], pose.body[1] + turn * 0.18, pose.body[2]] };
  }

  /** Bones, hands and gear for a pose. */
  build(dt, time, wind, P) {
    const yaw = this.yaw + P.turn[0], root = mul(translation(...this.pos), rotY(yaw));
    // Feet first: each stands on whatever is under it, be it stairs, slopes or crates.
    const narrow = this.figure.gait?.tight ?? 1;                  // a long skirt keeps the feet together
    const goals = [P.fL, P.fR].map(([wideX, longZ, up, pitch], i) => {
      const x = wideX * lerp(1, narrow, 0.4), z = longZ * narrow;
      const p = transformPoint(root, [x, 0, z]), floor = clamp((this.physics.supportHeight(this.pos[0] + (p[0] - this.pos[0]) * this.size, this.pos[1], this.pos[2] + (p[2] - this.pos[2]) * this.size, 0.1) - this.pos[1]) / this.size, -0.35, 0.35);
      this.feet[i] = lerp(this.feet[i], this.body.grounded ? floor : 0, damp(20, dt));
      // Rising onto the toes lifts the ankle; coming down on the heel does so a little.
      const roll = up < -0.03 ? 0 : Math.max(0, Math.sin(pitch)) * 0.125 + Math.max(0, -Math.sin(pitch)) * 0.03;
      return { goal: [p[0], this.pos[1] + this.feet[i] + BODY.ankle + up + roll, p[2]], pitch };
    });
    const pelvis = Math.max(0.10, BODY.hip + P.hip[1] - this.squash * 0.24) + Math.min(0, ...this.feet) * 0.8;
    const [pitch, twist, roll] = P.body, level = P.level[0];
    const seat = mul(root, translation(P.hip[0], pelvis, P.hip[2]));
    const torso = mul(seat, rotX(pitch), rotZ(roll), rotY(twist), translation(0, -BODY.hip, 0));
    const head = mul(torso, translation(0, 1.45, 0), rotY(-twist * level + P.head[1]), rotX(-pitch * level + P.head[0]), rotZ(-roll * level + P.head[2]), scaling(...Array(3).fill(this.figure.head ?? 1)), translation(0, -1.45, 0));

    const joints = [];
    const legs = goals.flatMap(({ goal, pitch: heel }, i) => {
      const s = i ? -1 : 1, open = P.splay[i] * s, knee = transformDir(root, [Math.sin(open), 0, Math.cos(open)]), out = transformDir(root, [Math.cos(open), 0, -Math.sin(open)]);
      const hip = transformPoint(mul(seat, rotY(twist * 0.3)), [s * BODY.hipWidth, 0, 0]);
      const { joint, end } = solveLimb(hip, goal, BODY.thigh, BODY.shin, knee);
      joints.push({ hip, knee: joint, ankle: end });
      return [['thigh', along(hip, joint, out, knee)], ['shin', along(joint, end, out, knee)], [i ? 'footR' : 'footL', mul(translation(...end), rotY(yaw + open * 0.45), rotX(heel))]];
    });

    // Arms reach for where the hands should be. Raised hands push the elbows out to the sides.
    const T = (v) => transformDir(torso, v), [wide, sy, sz] = BODY.shoulder, sx = wide * (this.figure.shoulders ?? 1), tx = T([1, 0, 0]), tz = T([0, 0, 1]);
    const arm = (s, goal, y) => {
      const high = smoothstep(1.38, 1.58, y), from = transformPoint(torso, [s * sx, sy, sz]);
      const pole = T(normalize([s * lerp(0.62, 0.95, high), lerp(s > 0 ? -0.18 : -0.45, -0.10, high), lerp(-0.68, 0.10, high)]));
      const { joint, end } = solveLimb(from, goal, BODY.upperArm, BODY.foreArm, pole);
      return { from, joint, end, upper: along(from, joint, tx, tz) };
    };
    const blade = T(normalize(P.blade)), edge = T(P.edge), grip = scale(blade, -1);
    const armR = arm(-1, transformPoint(torso, P.R), P.R[1]);
    const holding = this.drawn || this.taken || (this.action && P.bare[0] < 0.5);
    /** Fist round the grip: knuckles in line with the edge, wrist towards the elbow. */
    const fist = (at, elbow) => upright(at, grip, add(scale(edge, 0.35), normalize(sub(at, elbow))));
    const fistR = fist(armR.end, armR.joint), sword = upright(armR.end, grip, scale(edge, -1));
    const gun = this.figure.weapon ?? {}, two = this.drawn && this.twoHanded ? P.two[0] : 0, free = transformPoint(torso, P.L), onGrip = add(armR.end, scale(grip, gun.grip ?? GRIP));
    const armL = arm(1, free.map((v, i) => lerp(v, onGrip[i], two)), P.L[1]);
    const clasped = two > 0.55 && Math.hypot(...sub(armL.end, onGrip)) < 0.09;
    const open = (limb, s, palm) => {
      const face_ = T(palm), x = scale(face_, -s), fore = along(limb.joint, limb.end, x, tz), down = normalize(sub(limb.end, limb.joint));
      const way = normalize(add(scale(down, 1 - P.fingers[0]), scale(T([0, 1, 0]), P.fingers[0]))), wrist = add(limb.joint, scale(down, BODY.foreArm - 0.054));
      return { fore, hand: along(wrist, add(wrist, way), x, tz) };
    };
    const handR = holding ? { fore: along(armR.joint, armR.end, tx, tz), hand: fistR } : open(armR, -1, P.palmR);
    /** The left hand can hold something of its own: a bow, a second fan, a chain, a lantern. */
    const limb = T(normalize(P.bow)), mirrored = T(normalize([-P.blade[0], P.blade[1], P.blade[2]])), carrying = gun.left && this.drawn || this.figure.holdL && !this.drawn && !P.fingers[0];
    const leftUp = gun.kind === 'bow' && this.drawn ? limb : gun.left === 'mirror' && this.drawn ? scale(mirrored, -1) : [0, 1, 0];
    const leftFist = upright(armL.end, leftUp, gun.kind === 'bow' && this.drawn ? normalize(sub(armL.end, armL.joint)) : add(scale(T([0, 0, 1]), 0.4), normalize(sub(armL.end, armL.joint))));
    const handL = carrying && !clasped ? { fore: along(armL.joint, armL.end, tx, tz), hand: leftFist } : clasped ? { fore: along(armL.joint, armL.end, tx, tz), hand: fist(armL.end, armL.joint) } : open(armL, 1, P.palmL);
    // The shoulder armour hangs from its cords, and is only nudged by the arm below it.
    const hang = sub(armL.joint, armL.from), droop = T([0.09, -0.27, 0]);
    const sode = along(armL.from, add(armL.from, droop.map((v, i) => lerp(v, hang[i], 0.42))), tx, tz);
    const hangR = sub(armR.joint, armR.from), droopR = T([-0.09, -0.27, 0]), sodeR = along(armR.from, add(armR.from, droopR.map((v, i) => lerp(v, hangR[i], 0.42))), tx, tz);

    const m = this.meshes, bounds = { center: add(this.pos, [0, 0.95, 0]), radius: 1.8 };
    const item = (mesh, model, extra) => ({ mesh, model, fine: true, bounds, ...extra }), items = [];
    /** Not everyone has every part. */
    const put = (name, model) => { if (m[name] && !this.hide.has(name)) items.push(item(m[name], model)); };
    const sayas = mul(torso, translation(0.170, 1.050, 0.120), rotX(P.saya[0]), translation(-0.170, -1.050, -0.120));
    put('torso', torso); put('head', head);
    put('upperArmR', armR.upper); put('foreArmR', handR.fore); put(holding ? 'fistR' : 'palmR', handR.hand); put('sodeR', sodeR);
    put('upperArmL', armL.upper); put('foreArmL', handL.fore); put(clasped || carrying ? 'fistL' : 'palmL', handL.hand); put('sodeL', sode);
    for (const [name, model] of legs) put(name, model);
    put(this.cover && this.drawn && m.cover ? 'shortSaya' : 'sayas', sayas);
    const hung = Object.fromEntries(Object.entries(this.dangles).map(([name, d]) => [name, d.update(torso, dt)]));
    const lying = P.hat[0], blink = (time * 0.23 + 0.06 * Math.sin(time * 0.7)) % 1 < 0.028 || this.doing === 'pray' && lying < 0.1 && this.action.t > 1.8 || this.doing === 'die' && this.action.t > 1.6;
    if (blink) put('lids', head);
    if (this.hat && m.hat) {
      // Tipped forward it comes to rest over his face; backwards it slides off onto his neck.
      const tip = this.figure.fitted ? head : mul(head, translation(0, lerp(1.652, 1.600, Math.abs(lying)), Math.max(0, lying) * 0.115), rotX(lying * Math.PI / 2), translation(0, -1.652, 0));
      put('hat', tip);
      if (Math.abs(lying) < 0.15) put('cords', head);
    }
    if (hung.tags) put(this.taken === 'tag' ? 'tagsLeft' : 'tags', hung.tags);
    if (m.gourd) put('gourd', this.taken === 'gourd' ? mul(sword, translation(0, this.figure.sip ?? -0.040, 0)) : mul(hung.gourd ?? torso, this.figure.gourdAt ?? GOURD));
    for (const name of Object.keys(hung)) if (name !== 'tags' && name !== 'gourd') put(name, hung[name]);
    if (this.taken && this.taken !== 'gourd' && this.taken !== 'tag') put(this.taken, sword);
    if (this.taken === 'tag') put('tag', upright(add(armR.end, add(scale(blade, 0.047), T([0.022, 0, 0.020]))), blade, T([0, 0.25, -1])));

    if (gun.kind === 'sword') {
      if (this.drawn) {
        const bare = clamp(P.bare[0], 0.02, 1);
        put('hilt', sword);
        if (this.cover && m.cover) put('cover', sword);
        else put('blade', bare > 0.99 ? sword : mul(sword, translation(0, -0.069, 0), scaling(1, bare, Math.max(bare, 0.35)), translation(0, 0.069, 0)));
      } else put('hilt', mul(sayas, upright(HILT, scale(INTO, -1), [0, -1, 0])));
    } else if (gun.kind === 'bow') put('weapon', this.drawn ? leftFist : mul(torso, gun.carry));
    else if (gun.kind) {
      put('weapon', this.drawn ? sword : mul(torso, gun.carry));
      if (gun.left) put('weaponL', this.drawn ? leftFist : mul(torso, gun.carryL ?? gun.carry));
    }
    // Long skirts hang from the hips, however far he bows; only when he lies down do they go with the body.
    const tilt = pitch * smoothstep(0.55, 1.25, Math.abs(pitch));
    const frames = { hips: mul(seat, rotX(tilt), rotY(twist * 0.5), translation(0, -BODY.hip, 0)), torso, head, foreL: handL.fore, foreR: handR.fore, handL: handL.hand, handR: handR.hand, holdL: leftFist, upperL: armL.upper, upperR: armR.upper };
    for (const g of this.figure.gear ?? []) if (!g.when || g.when === (this.drawn ? 'drawn' : 'stowed') || g.when === this.taken || g.when === this.doing) put(g.mesh, g.at ? mul(frames[g.on], g.at) : frames[g.on]);
    if (this.ropeMesh) {
      const mb = new MeshBuilder();
      this.figure.rope(mb, { P, T, armL, armR, blade, limb, torso, time, dt, frames, drawn: this.drawn, person: this });
      this.renderer.updateMesh(this.ropeMesh, mb.build());
      items.push(item(this.ropeMesh, undefined));
    }
    this.swordAt = add(armR.end, scale(blade, 0.55));

    this.updateTrail(dt, armR.end, blade);
    this.garments.update(dt, torso, joints, armShape([handR.fore, handL.fore]), wind, this.pos[1] + Math.min(0, ...this.feet) + 0.02, frames);
    const all = [...items, ...this.garments.items().map((i) => ({ ...i, bounds })), item(this.trailMesh, undefined, { noShadow: true })];
    if (this.size === 1) return all;
    // Bigger and smaller people are worked out at normal size and then scaled about the spot they stand on.
    const grow = mul(translation(...this.pos), scaling(this.size, this.size, this.size), translation(...this.pos.map((v) => -v)));
    this.swordAt = transformPoint(grow, this.swordAt);
    return all.map((i) => ({ ...i, model: i.model ? mul(grow, i.model) : grow, loose: i.loose || !i.model }));
  }

  /** The light a fast blade leaves behind. */
  updateTrail(dt, hand, blade) {
    for (const p of this.trail) p.age += dt;
    const { action: a } = this, life = a?.move.heavy ? 0.17 : 0.12;
    this.trail = this.trail.filter((p) => p.age < life);
    if (a?.move.trail && a.t > a.move.trail[0] && a.t < a.move.trail[1] && this.drawn && !this.cover && !a.move.dull) {
      const reach = this.figure.weapon?.reach ?? 1.04, tip = add(hand, scale(blade, reach));
      this.trail.push({ tip, base: add(hand, scale(blade, reach * 0.4)), age: 0 });
      this.fx.spark(tip, scale(normalize(sub(tip, add(this.pos, [0, 1, 0]))), 2.5));
    }
    const mb = new MeshBuilder(), n = this.trail.length;
    if (n > 1) {
      // Few frames fall inside a cut, so the arc between them is rounded off.
      const tip = curve(this.trail.map((p) => p.tip)), base = curve(this.trail.map((p) => p.base)), segs = (n - 1) * 5;
      const age = (t) => { const f = t * (n - 1), i = Math.min(n - 2, Math.floor(f)); return lerp(this.trail[i].age, this.trail[i + 1].age, f - i); };
      for (let i = 0; i < segs; i++) {
        const t0 = i / segs, t1 = (i + 1) / segs, inner = (t) => lerp3(tip(t), base(t), clamp(1 - age(t) / life, 0, 1) ** 1.5 * 0.62), fade = clamp(1 - age(t1) / life, 0, 1);
        mb.paint(MAT.FIRE, [1.1 * fade, 0.85 * fade * fade, 0.55 * fade * fade]).quad(inner(t0), tip(t0), tip(t1), inner(t1));
      }
    }
    this.renderer.updateMesh(this.trailMesh, mb.build());
  }
}
const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
