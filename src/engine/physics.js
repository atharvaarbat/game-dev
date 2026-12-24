import { boxBox } from './collide.js';
import { add, clamp, cross, dot, length, normalize, quatIntegrate, quatToMat, scale, sub, transformDir, transformPoint } from './math.js';

export const GRAVITY = -22;
const FLUID_DENSITY = 400;      // kg per cubic metre; thinner than water so props ride visibly low
const FRICTION = 0.55;
const SLOP = 0.004;             // overlap left alone so resting contacts stay put
const HERO_MASS = 75;
const HERO_PUSH = 1000;         // newtons the hero can shove with
const STEP_HEIGHT = 0.36;
const HASH = 4;

/**
 * Static world colliders are yaw-rotated boxes and upright cylinders over a
 * height-field ground. The hero is an upright cylinder, props are rigid boxes
 * solved with sequential impulses.
 */
export class Physics {
  constructor(groundHeight = () => 0) {
    this.groundHeight = groundHeight;
    this.grid = new Map();
    this.bodies = [];
    /** Water surface height at (x, z), or -Infinity on dry land. */
    this.waterHeight = () => -Infinity;
  }

  insert(shape, r) {
    shape.reach = r;
    for (let i = Math.floor((shape.x - r) / HASH); i <= Math.floor((shape.x + r) / HASH); i++)
      for (let j = Math.floor((shape.z - r) / HASH); j <= Math.floor((shape.z + r) / HASH); j++) {
        const k = `${i},${j}`;
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(shape);
      }
    return shape;
  }
  /** Box from its center and full size. */
  addBox(x, y, z, sx, sy, sz, yaw = 0) {
    return this.insert({
      box: true, x, z, y0: y - sy / 2, y1: y + sy / 2, hx: sx / 2, hz: sz / 2, c: Math.cos(yaw), s: Math.sin(yaw),
    }, Math.hypot(sx, sz) / 2);
  }
  addCylinder(x, z, r, y0, y1) {
    return this.insert({ box: false, x, z, r, y0, y1 }, r);
  }
  near(x, z, r) {
    const out = new Set();
    for (let i = Math.floor((x - r) / HASH); i <= Math.floor((x + r) / HASH); i++)
      for (let j = Math.floor((z - r) / HASH); j <= Math.floor((z + r) / HASH); j++)
        for (const s of this.grid.get(`${i},${j}`) ?? []) out.add(s);
    return out;
  }

  /** Signed distance and outward normal from a collider's footprint to a point. */
  static footprint(s, x, z) {
    const dx = x - s.x, dz = z - s.z;
    if (!s.box) {
      const d = Math.hypot(dx, dz);
      return d > 1e-6 ? { d: d - s.r, nx: dx / d, nz: dz / d } : { d: -s.r, nx: 1, nz: 0 };
    }
    const lx = s.c * dx - s.s * dz, lz = s.s * dx + s.c * dz;
    const ox = Math.abs(lx) - s.hx, oz = Math.abs(lz) - s.hz;
    let nx, nz, d;
    if (ox > 0 && oz > 0) {
      d = Math.hypot(ox, oz);
      nx = (Math.sign(lx) * ox) / d;
      nz = (Math.sign(lz) * oz) / d;
    } else if (ox > oz) { d = ox; nx = Math.sign(lx) || 1; nz = 0; }
    else { d = oz; nx = 0; nz = Math.sign(lz) || 1; }
    return { d, nx: s.c * nx + s.s * nz, nz: -s.s * nx + s.c * nz };
  }

  groundNormal(x, z) {
    const e = 0.1, h = this.groundHeight;
    return normalize([h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)]);
  }

  /** Highest surface under (x, z) that a walker with feet at `y` can stand on. */
  supportHeight(x, y, z, radius) {
    let top = this.groundHeight(x, z);
    this.under = null;
    this.footing = null;            // material tag of the collider stood on, if it has one
    for (const s of this.near(x, z, radius))
      if (s.y1 > top && s.y1 <= y + STEP_HEIGHT && Physics.footprint(s, x, z).d < radius * 0.5) { top = s.y1; this.footing = s.tag ?? null; }
    for (const b of this.bodies) {
      if (b.debris) continue;
      const t = bodyTop(b);
      if (t <= top || t > y + STEP_HEIGHT || Math.hypot(x - b.pos[0], z - b.pos[2]) > b.radius + radius) continue;
      const m = quatToMat(b.rot), rel = [x - b.pos[0], t - 0.03 - b.pos[1], z - b.pos[2]];
      const over = b.half.every((h, i) => Math.abs(dot(rel, [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]])) < h + radius * 0.4);
      if (over) { top = t; this.under = b; }
    }
    return top;
  }

  /** Lowest underside above a walker's head at `y`, or Infinity in the open. */
  ceiling(x, y, z, radius) {
    let low = Infinity;
    for (const s of this.near(x, z, radius)) if (s.y0 >= y - 0.02 && s.y0 < low && Physics.footprint(s, x, z).d < radius) low = s.y0;
    return low;
  }

  /** Move a walker out of every wall, post and rail he overlaps, and take away the speed that carried him in. */
  pushOut(ch) {
    for (let pass = 0; pass < 3; pass++) {
      for (const s of this.near(ch.pos[0], ch.pos[2], ch.radius)) {
        if (s.y1 <= ch.pos[1] + STEP_HEIGHT || s.y0 >= ch.pos[1] + ch.height) continue;
        const { d, nx, nz } = Physics.footprint(s, ch.pos[0], ch.pos[2]);
        const pen = ch.radius - d;
        if (pen <= 0) continue;
        ch.pos[0] += nx * pen;
        ch.pos[2] += nz * pen;
        const vn = ch.vel[0] * nx + ch.vel[2] * nz;
        if (vn < 0) { ch.vel[0] -= vn * nx; ch.vel[2] -= vn * nz; }
      }
    }
  }

  /**
   * ch: { pos, vel, radius, height, grounded, head, brim }. `height` is what walls stop. `head` is how tall he is to the
   * crown of his hat and `brim` how wide up there: that much stays below any roof or beam when he jumps.
   */
  moveCharacter(ch, dt) {
    ch.vel[1] += GRAVITY * dt;
    // Jumping under something stops at it; without this he would end up inside it and be thrown out sideways.
    const rise = ch.vel[1] * dt, head = ch.head ?? ch.height, brim = ch.brim ?? ch.radius;
    const room = rise > 0 ? this.ceiling(ch.pos[0], ch.pos[1] + ch.height, ch.pos[2], brim) - head - ch.pos[1] : Infinity;
    if (rise > room) ch.vel[1] = Math.max(0, room) / dt;
    ch.pos = add(ch.pos, scale(ch.vel, dt));
    if (rise > room) ch.vel[1] = 0;
    this.pushOut(ch);
    // Carried sideways under an eave in mid-air: he ducks under it.
    if (!ch.grounded && head > ch.height) {
      const low = this.ceiling(ch.pos[0], ch.pos[1] + ch.height, ch.pos[2], brim) - head;
      if (low < ch.pos[1]) { ch.pos[1] = low; ch.vel[1] = Math.min(0, ch.vel[1]); }
    }
    const top = this.supportHeight(...ch.pos, ch.radius);
    // While grounded, stick to small drops so stairs and slopes stay walkable.
    const stick = ch.grounded && ch.vel[1] <= 0 ? STEP_HEIGHT : 0;
    if (ch.vel[1] <= 0 && ch.pos[1] <= top + stick) {
      ch.pos[1] = top;
      ch.vel[1] = 0;
      ch.grounded = true;
      // Standing on something afloat presses it down.
      const raft = this.under;
      if (raft?.wet) applyImpulse(raft, [0, HERO_MASS * GRAVITY * dt, 0], sub(ch.pos, raft.pos));
    } else ch.grounded = false;
    for (const b of this.bodies) this.pushBody(ch, b, dt);
  }

  /** The hero shoves with limited force: light things fly ahead, heavy ones slow or stop him. */
  pushBody(ch, b, dt) {
    const reach = b.radius + ch.radius;
    if (Math.hypot(b.pos[0] - ch.pos[0], b.pos[2] - ch.pos[2]) > reach) return;
    if (ch.pos[1] >= bodyTop(b) - 0.12 || b.pos[1] - b.radius > ch.pos[1] + ch.height) return;
    const m = quatToMat(b.rot, b.pos);
    const p = add(ch.pos, [0, clamp(b.pos[1] - ch.pos[1], 0.1, 1.4), 0]), rel = sub(p, b.pos);
    const local = [0, 1, 2].map((i) => dot(rel, [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]]));
    const q = transformPoint(m, local.map((v, i) => clamp(v, -b.half[i], b.half[i])));
    let n = [q[0] - p[0], 0, q[2] - p[2]], d = Math.hypot(n[0], n[2]);
    if (d >= ch.radius || Math.abs(q[1] - p[1]) > 0.4) return;
    if (d < 1e-4) { n = [b.pos[0] - p[0], 0, b.pos[2] - p[2]]; d = 0; }
    const dir = normalize(n[0] || n[2] ? n : [1, 0, 0]);
    // Small debris is kicked aside; anything with real weight moves him, not itself.
    ch.pos = sub(ch.pos, scale(dir, (ch.radius - d) * clamp(b.mass / 12, 0.1, 1)));
    const r = sub(q, b.pos), closing = dot(sub(ch.vel, pointVelocity(b, r)), dir);
    if (closing <= 0) return;
    const j = Math.min(closing / (1 / HERO_MASS + 1 / b.mass), HERO_PUSH * dt);
    const holds = FRICTION * b.mass * -GRAVITY * dt;
    if (!b.asleep || j > holds) { wake(b); applyImpulse(b, scale(dir, j), r); this.pushing = b; }
    const left = closing - j / b.mass;
    const share = clamp(b.mass / 12, 0, 1);
    ch.vel[0] -= dir[0] * left * share;
    ch.vel[2] -= dir[2] * left * share;
  }

  /** Dynamic box prop. `half` = half extents in metres. */
  addBody(pos, half, mass, extra = {}) {
    const [x, y, z] = half, k = mass / 3;
    const points = [];
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const l of [-1, 1]) points.push([i * x, j * y, l * z]);
    const b = {
      pos: [...pos], rot: [0, 0, 0, 1], vel: [0, 0, 0], spin: [0, 0, 0], half, mass, points,
      radius: Math.hypot(x, y, z),
      invInertia: [1 / (k * (y * y + z * z)), 1 / (k * (x * x + z * z)), 1 / (k * (x * x + y * y))],
      asleep: false, still: 0, volume: 8 * x * y * z, wet: 0, overlap: 0, ...extra,
    };
    this.bodies.push(b);
    return b;
  }

  removeBody(b) {
    this.bodies.splice(this.bodies.indexOf(b), 1);
    for (const o of this.bodies) if (length(sub(o.pos, b.pos)) < o.radius + b.radius + 0.3) wake(o);
  }

  /** Archimedes: lift from the displaced volume, so density decides what floats. */
  float(b, dt) {
    const surface = this.waterHeight(b.pos[0], b.pos[2]);
    b.wet = 0;
    if (b.pos[1] - b.radius > surface) return;
    const m = b.matrix, tall = (Math.abs(m[1]) * b.half[0] + Math.abs(m[5]) * b.half[1] + Math.abs(m[9]) * b.half[2]) / 2;
    for (const local of b.points) {
      const p = transformPoint(m, scale(local, 0.5)), sunk = clamp((surface - p[1] + tall) / (2 * tall), 0, 1) / 8;
      if (!sunk) continue;
      applyImpulse(b, [0, -GRAVITY * FLUID_DENSITY * b.volume * sunk * dt, 0], sub(p, b.pos));
      b.wet += sunk;
    }
    b.vel = scale(b.vel, Math.max(0, 1 - 3.0 * b.wet * dt));
    b.spin = scale(b.spin, Math.max(0, 1 - 3.5 * b.wet * dt));
  }

  stepBodies(dt) {
    const { bodies } = this, contacts = [];
    for (const b of bodies) {
      if (b.asleep && b.axes) continue;
      refresh(b);
      if (b.asleep) continue;
      b.vel[1] += GRAVITY * dt;
      this.float(b, dt);
    }
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.asleep) this.touchWorld(b, contacts);
      for (let k = i + 1; k < bodies.length; k++) {
        const o = bodies[k];
        if (b.asleep && o.asleep) continue;
        const dx = b.pos[0] - o.pos[0], dy = b.pos[1] - o.pos[1], dz = b.pos[2] - o.pos[2], r = b.radius + o.radius;
        if (dx * dx + dy * dy + dz * dz > r * r) continue;
        const hit = boxBox(b, o);
        if (!hit) continue;
        // A sleeping body wakes when something hits, digs into, or drives against it.
        const deep = hit.points.some((c) => c.depth > 0.02);
        if (b.asleep && (deep || length(o.vel) > 0.4)) wake(b);
        if (o.asleep && (deep || length(b.vel) > 0.4)) wake(o);
        for (const c of hit.points) contacts.push(contact(b, o, c.p, hit.n, c.depth));
      }
    }
    for (let it = 0; it < 10; it++) for (const c of contacts) solveContact(c);
    for (const b of bodies) {
      b.shift = [0, 0, 0];
      b.overlap = 0;
    }
    for (let it = 0; it < 4; it++) for (const c of contacts) separate(c);
    for (const b of bodies) {
      if (b.asleep) continue;
      b.vel = scale(b.vel, 1 - 0.15 * dt);
      b.spin = scale(b.spin, 1 - 0.8 * dt);
      b.pos = add(add(b.pos, scale(b.vel, dt)), b.shift);
      b.rot = quatIntegrate(b.rot, b.spin, dt);
      const calm = length(b.vel) < 0.12 && length(b.spin) < 0.25 && b.overlap < 0.015 && !b.wet;
      b.still = calm ? b.still + dt : 0;
      if (b.still > 0.5) { b.asleep = true; b.vel = [0, 0, 0]; b.spin = [0, 0, 0]; refresh(b); }
    }
  }

  /** Contacts against the ground and the fixed level geometry. */
  touchWorld(b, out) {
    for (const local of b.points) {
      const p = transformPoint(b.matrix, local), g = this.groundHeight(p[0], p[2]) - p[1];
      if (g > 0) out.push(contact(b, null, p, this.groundNormal(p[0], p[2]), g));
    }
    for (const s of this.near(b.pos[0], b.pos[2], b.radius)) {
      if (b.pos[1] - b.radius > s.y1 || b.pos[1] + b.radius < s.y0) continue;
      const hit = boxBox(b, staticBox(s, b));
      if (hit) for (const c of hit.points) out.push(contact(b, null, c.p, hit.n, c.depth));
    }
  }
}

/** Cache the world-space frame of a body for this step. */
function refresh(b) {
  const m = b.matrix = quatToMat(b.rot, b.pos);
  b.axes = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]];
}

/** Level collider as an oriented box. Cylinders become a box turned to face the body. */
function staticBox(s, b) {
  const pos = [s.x, (s.y0 + s.y1) / 2, s.z], hy = (s.y1 - s.y0) / 2;
  if (s.box) return (s.obb ??= { pos, half: [s.hx, hy, s.hz], axes: [[s.c, 0, -s.s], [0, 1, 0], [s.s, 0, s.c]] });
  const dx = b.pos[0] - s.x, dz = b.pos[2] - s.z, d = Math.hypot(dx, dz) || 1, c = dx / d, k = dz / d;
  return { pos, half: [s.r, hy, s.r], axes: [[c, 0, k], [0, 1, 0], [-k, 0, c]] };
}

/** Highest point of a box body. */
function bodyTop(b) {
  const m = quatToMat(b.rot);
  return b.pos[1] + Math.abs(m[1]) * b.half[0] + Math.abs(m[5]) * b.half[1] + Math.abs(m[9]) * b.half[2];
}
export function wake(b) { b.asleep = false; b.still = 0; }
export const pointVelocity = (b, r) => add(b.vel, cross(b.spin, r));

function invInertiaMul(b, v) {
  const m = quatToMat(b.rot);
  const l = [0, 1, 2].map((i) => dot(v, [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]]) * b.invInertia[i]);
  return transformDir(m, l);
}
export function applyImpulse(b, j, r) {
  b.vel = add(b.vel, scale(j, 1 / b.mass));
  b.spin = add(b.spin, invInertiaMul(b, cross(r, j)));
}

/** Normal points from `o` (or the world) towards `b`. */
function contact(b, o, p, n, pen) {
  const t1 = normalize(Math.abs(n[1]) > 0.7 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0])), t2 = cross(n, t1);
  return { b, o, r: sub(p, b.pos), ro: o && sub(p, o.pos), n, pen, dirs: [n, t1, t2], j: [0, 0, 0], k: null, bounce: 0 };
}

/** Sequential impulses: stop approach along the normal, then friction in the plane. */
function solveContact(c) {
  const { b, r, ro, dirs, j } = c;
  // A sleeping partner acts as part of the world, and a sleeping `b` lets `o` do the moving.
  const A = b.asleep ? null : b, B = c.o && !c.o.asleep ? c.o : null;
  if (!A && !B) return;
  if (!c.k) {
    c.k = dirs.map((d) => {
      let k = 0;
      if (A) k += 1 / A.mass + dot(cross(invInertiaMul(A, cross(r, d)), r), d);
      if (B) k += 1 / B.mass + dot(cross(invInertiaMul(B, cross(ro, d)), ro), d);
      return 1 / k;
    });
    const vn = dot(relative(A, B, r, ro), c.n);
    c.bounce = vn < -1.5 ? -vn * 0.2 : 0;
  }
  for (let i = 0; i < 3; i++) {
    const v = dot(relative(A, B, r, ro), dirs[i]), before = j[i];
    if (i === 0) j[0] = Math.max(0, before + (c.bounce - v) * c.k[0]);
    else { const limit = FRICTION * j[0]; j[i] = clamp(before - v * c.k[i], -limit, limit); }
    const push = scale(dirs[i], j[i] - before);
    if (A) applyImpulse(A, push, r);
    if (B) applyImpulse(B, scale(push, -1), ro);
  }
}
function relative(A, B, r, ro) {
  const v = A ? pointVelocity(A, r) : [0, 0, 0];
  return B ? sub(v, pointVelocity(B, ro)) : v;
}

/** Push overlapping shapes apart by moving them, so fixing overlap never adds speed. */
function separate({ b, o, n, pen }) {
  const wb = b.asleep ? 0 : 1 / b.mass, wo = o && !o.asleep ? 1 / o.mass : 0;
  if (!wb && !wo) return;
  const now = pen + dot(o ? sub(o.shift, b.shift) : scale(b.shift, -1), n);
  b.overlap = Math.max(b.overlap, now);
  if (o) o.overlap = Math.max(o.overlap, now);
  if (now <= SLOP) return;
  const fix = ((now - SLOP) * 0.35) / (wb + wo);
  if (wb) b.shift = add(b.shift, scale(n, fix * wb));
  if (wo) o.shift = sub(o.shift, scale(n, fix * wo));
}
