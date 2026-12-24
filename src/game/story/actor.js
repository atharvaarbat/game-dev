import { angleDelta, clamp, damp, lerp } from '../../engine/math.js';
import { Player } from '../player.js';
import { STORY_MOVES } from './moves.js';

const FAR = 34;                          // metres from what is being filmed at which nobody is drawn
const JUMP = { walk: 0.35, run: 0.85 };  // height of the arc over a gap

/**
 * Someone in a scene. The body, clothes and moves are a `Player`; this adds somewhere to go.
 * On a route he follows it exactly, so a scene always plays the same; off it he stands where he was put,
 * or, with `free`, is steered by whoever sets `want` and collides like the hero.
 */
export class Actor {
  constructor(id, player) {
    this.id = id;
    this.p = player;
    player.extra = STORY_MOVES;
    this.visible = true;
    this.free = false;
    this.want = [0, 0];                  // world direction to walk in while free
    this.run = false;
    this.route = null;
    this.lazy = 1;                       // redraw his pose only every so many frames
    this.age = Math.floor(Math.random() * 8);
    this.skipped = 0;
    this.last = null;
  }
  get pos() { return this.p.body.pos; }
  get yaw() { return this.p.yaw; }

  /** Stand him somewhere, facing `yaw`, with nothing left of what he was doing. */
  put(physics, x, z, yaw = 0, y) {
    const own = Object.create(physics);
    own.moveCharacter = (b, dt) => { if (this.route) this.follow(b, dt); else if (this.free) physics.moveCharacter(b, dt); else { b.vel = [0, 0, 0]; b.grounded = true; } };
    this.route = null;
    this.want = [0, 0];
    this.last = null;
    this.turn = undefined;
    this.turnV = 0;
    this.p.gaze = null;
    this.p.glance = [0, 0];
    this.p.queue = null;
    this.p.enter(own, x, z, yaw);
    this.world = physics;
    // enter() finds the floor; on a roof or a boat the height has to be said.
    if (y !== undefined) { const top = physics.supportHeight(x, y, z, 0.3); Object.assign(this.p.body, { pos: [x, top, z] }); this.p.prev = [x, top, z]; this.p.pos = [x, top, z]; this.p.height = top; }
    return this;
  }

  /**
   * Walk through points: [x, z] or [x, z, { jump: true, y }]. A jump leaves from the point before it.
   * `speed` in metres per second, or a function asked every step. `face` is the yaw to end with.
   * `on`: still under way when the player takes over, so skipping the scene must not put him at the end.
   */
  go(points, { speed = 1.7, face, on = false } = {}) {
    if (this.p.action?.move.calm) this.p.rest();
    this.turn = undefined;
    this.route = { points, i: 0, speed, face, on, leg: null };
    return this;
  }
  get walking() { return !!this.route; }

  /** Be at the end of the route now, as when a scene is skipped. */
  arrive() {
    const r = this.route;
    if (!r) return;
    const end = r.points[r.points.length - 1], before = r.points[r.points.length - 2] ?? this.pos.filter((_, i) => i !== 1);
    const yaw = r.face ?? Math.atan2(end[0] - before[0], end[1] - before[1]);
    this.put(this.world, end[0], end[1], yaw, r.points.findLast((q) => q[2]?.y !== undefined)?.[2].y ?? this.pos[1] + 0.15);
  }

  follow(b, dt) {
    const r = this.route, to = r.points[r.i], opts = to[2] ?? {}, speed = typeof r.speed === 'function' ? r.speed() : r.speed;
    const [x, y, z] = b.pos, dx = to[0] - x, dz = to[1] - z, left = Math.hypot(dx, dz);
    if (opts.jump) {
      const leg = r.leg ??= { from: [x, y, z], t: 0, land: this.world.supportHeight(to[0], opts.y ?? y + 1, to[1], 0.3), time: Math.max(0.3, left / Math.max(3.2, speed)) };
      const before = leg.t, arc = (t) => lerp(leg.from[1], leg.land, t) + 4 * (speed > 3 ? JUMP.run : JUMP.walk) * t * (1 - t);
      leg.t = Math.min(1, leg.t + dt / leg.time);
      b.pos = [lerp(leg.from[0], to[0], leg.t), arc(leg.t), lerp(leg.from[2], to[1], leg.t)];
      b.vel = [(to[0] - leg.from[0]) / leg.time, (arc(leg.t) - arc(before)) / Math.max(dt, 1e-4), (to[1] - leg.from[2]) / leg.time];
      b.grounded = leg.t >= 1;
      if (b.grounded) { b.vel[1] = 0; r.leg = null; this.next(b); }
      return;
    }
    // He gets going, rounds his corners and slows down to stop, as anyone does.
    const last = r.i === r.points.length - 1, exact = last || r.points[r.i + 1][2]?.jump, acc = speed > 3 ? 11 : 4.5;
    const top = last ? Math.min(speed, Math.sqrt(2 * acc * left) + 0.12) : speed;
    r.v ??= Math.hypot(b.vel[0], b.vel[2]);
    r.v += clamp(top - r.v, -acc * 1.6 * dt, acc * dt);
    const to_ = left > 1e-5 ? [dx / left, dz / left] : r.dir ?? [0, 0], ease = exact && left < 0.9 ? 1 : damp(speed > 3 ? 11 : 7, dt);
    const dir = r.dir ? r.dir.map((v, i) => lerp(v, to_[i], ease)) : to_, l = Math.hypot(...dir) || 1;
    r.dir = [dir[0] / l, dir[1] / l];
    const step = Math.min(left, r.v * dt);
    b.pos = [x + r.dir[0] * step, y, z + r.dir[1] * step];
    b.pos[1] = this.world.supportHeight(b.pos[0], y + 0.15, b.pos[2], 0.3);
    b.vel = [r.dir[0] * r.v, 0, r.dir[1] * r.v];
    b.grounded = true;
    if (left <= step + 1e-3 || (!exact && left < Math.min(0.6, 0.12 + speed * 0.07))) this.next(b);
  }
  next(b) {
    const r = this.route;
    if (++r.i < r.points.length) return;
    this.route = null;
    b.vel = [0, 0, 0];
    this.turn = r.face;
    this.turnV = 0;
  }

  /** Turn on the spot towards a yaw, or a person. */
  look(at) { this.turn = typeof at === 'number' ? at : Math.atan2(at.pos[0] - this.pos[0], at.pos[2] - this.pos[2]); }

  do(name) { this.last = null; return this.p.play(name, STORY_MOVES[name] ?? this.p.known(name)); }
  /** Stop a sitting or repeating move. */
  stop() { if (this.p.action) this.p.rest(); }

  step(dt) {
    if (!this.visible) return;
    let move = this.want, run = this.run;
    if (this.route) {
      const to = this.route.points[this.route.i], dx = to[0] - this.pos[0], dz = to[1] - this.pos[2], l = Math.hypot(dx, dz) || 1;
      move = [dx / l, dz / l];
      run = true;
    } else if (!this.free) move = [0, 0];
    const v = this.p.body.vel;
    if (this.route?.dir && !this.route.leg) move = this.route.dir;
    this.p.step(dt, move, run);
    if (!this.route && !this.free) v.fill(0);
    if (this.turn !== undefined && !this.route) {
      // A turn starts and ends gently, and never whips round.
      const off = angleDelta(this.p.yaw, this.turn);
      this.turnV = clamp((this.turnV ?? 0) + (off * 38 - (this.turnV ?? 0) * 11.5) * dt, -5, 5);
      this.p.yaw += this.turnV * dt;
      if (Math.abs(off) < 0.01 && Math.abs(this.turnV) < 0.05) { this.turn = undefined; this.turnV = 0; }
    }
  }

  /** Draw items for this frame. People far from `focus` are left out; those a long way from the lens move at half the rate, which nobody can see. */
  items(dt, alpha, time, wind, focus, eye = focus) {
    if (!this.visible) return [];
    if (Math.hypot(this.pos[0] - focus[0], this.pos[2] - focus[2]) > FAR) { this.last = null; return []; }
    this.skipped += dt;
    const away = Math.hypot(this.pos[0] - eye[0], this.pos[2] - eye[2]);
    if (this.last && this.lazy > 1 && away > 9 && !this.route && ++this.age % 2) return this.last;
    this.last = this.p.pose(clamp(this.skipped, 0, 0.06), alpha, time, wind);
    this.skipped = 0;
    return this.last;
  }
}

/** Build someone new for a scene. */
export const cast = (renderer, fx, id, figure) => new Actor(id, new Player(renderer, fx, figure));
