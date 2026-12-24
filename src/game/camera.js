import {
  add, angleDelta, clamp, cross, damp, dot, lerp, lookAt, mul, normalize, perspective, project, scale, smoothstep, sub,
} from '../engine/math.js';
import { Physics } from '../engine/physics.js';

const rad = (deg) => (deg * Math.PI) / 180;

/** High, locked view: a drone looking down. The ground reads as a diamond. */
const DRONE = { azimuth: rad(45), pitch: rad(38), distance: 28, fov: rad(27), look: 0.8 };
/** Third person: behind the hero, turned with the mouse. */
const CHASE = {
  distance: 4.6, fov: rad(58), pivot: 1.5, side: 0.45, pitch: rad(13), minPitch: rad(-14), maxPitch: rad(68),
  sensitivity: 0.0024, idle: 1.4, follow: 1.7,
};
const FRAME = 1.6;                       // width to height that cutscenes are framed for
/** How far the wheel moves the camera in and out, as a share of its usual distance. Never close enough to fill the picture with him. */
const ZOOM = { chase: [0.68, 1.9], drone: [0.6, 1.4], film: [0.85, 1.3] };
const SWOOP = 0.9;                       // seconds to fly from one view to the other

const around = (azimuth, pitch, d) => [Math.sin(azimuth) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(azimuth) * Math.cos(pitch) * d];

/** How far a camera can sit from `from` along `dir` before a wall or the ground is in the way. */
export function clearDistance(physics, from, dir, distance) {
  for (let d = 0.3; d <= distance; d += 0.12) {
    const [x, y, z] = add(from, scale(dir, d));
    if (y < Math.max(physics.groundHeight(x, z), physics.waterHeight(x, z)) + 0.28) return Math.max(0.8, d - 0.12);
    for (const s of physics.near(x, z, 0.2)) {
      // Poles and stems are too thin to hide the hero. Untagged colliders are the map's invisible edge.
      if (!s.tag || s.reach < 0.2 || s.y1 < y - 0.12 || s.y0 > y + 0.12) continue;
      // Small things nearer to the lens than to him are not drawn (see `near` in aim), so they need not push it up against his back.
      if (s.reach < 1.4 && d > distance * 0.48) continue;
      if (Physics.footprint(s, x, z).d < 0.22) return Math.max(0.8, d - 0.25);
    }
  }
  return distance;
}

export class GameCamera {
  constructor() {
    this.drone = DRONE;
    this.mode = 'drone';
    this.blend = 0;                      // 0 = drone, 1 = third person, in between while swooping
    this.focus = [0, DRONE.look, 0];
    this.pivot = [0, CHASE.pivot, 0];
    this.azimuth = 0;                    // where the chase camera sits around the hero
    this.pitch = CHASE.pitch;
    this.reach = CHASE.distance;
    this.idle = 0;
    this.shift = [0, 0];                 // accumulated ground motion in pixels
    this.jolt = 0;                       // shaking left over from a blow
    this.clock = 0;
    this.wheel = 1;                      // zoom asked for with the mouse wheel, and where the camera has got to
    this.zoom = 1;
    this.steady = false;                 // reduced motion: never shake
    this.duel = 0;                       // 1 while a fight is framed from behind
    this.bias = null;                    // someone to keep in the picture beside the hero: { pos, weight }
    this.aim();
  }

  get chasing() { return this.mode === 'chase'; }
  /** Direction from the hero to the camera, on the ground. Movement keys follow it. */
  get heading() { return this.chasing ? this.azimuth : DRONE.azimuth; }
  /** Yaw the hero needs to face away from the camera. */
  get facing() { return this.heading + Math.PI; }

  toggle(heroYaw) {
    this.mode = this.chasing ? 'drone' : 'chase';
    if (!this.chasing) return;
    this.azimuth = heroYaw + Math.PI;
    this.pitch = CHASE.pitch;
    this.idle = CHASE.idle;
  }

  /** Let a map choose its own height and distance for the drone view. */
  frame({ pitch, distance } = {}) {
    this.drone = { ...DRONE, ...(pitch && { pitch: rad(pitch) }), ...(distance && { distance }) };
  }

  /** Jump straight to a new place, as when changing maps. */
  snap(pos, groundY, yaw) {
    this.focus = [pos[0], groundY + DRONE.look, pos[2]];
    this.pivot = [pos[0], pos[1] + CHASE.pivot, pos[2]];
    if (yaw !== undefined) this.azimuth = yaw + Math.PI;
    this.reach = CHASE.distance;
    this.size = null;
  }

  /** Mouse movement in pixels. */
  turn(dx, dy) {
    if (!this.chasing || (!dx && !dy)) return;
    this.azimuth -= dx * CHASE.sensitivity;
    this.pitch = clamp(this.pitch + dy * CHASE.sensitivity, CHASE.minPitch, CHASE.maxPitch);
    this.idle = 0;
  }

  /** Mouse wheel in pixels: away from you goes in, towards you goes out. */
  zoomBy(pixels) { if (pixels) this.wheel = clamp(this.wheel * Math.exp(clamp(pixels, -400, 400) * 0.0011), ...ZOOM[this.shot ? 'film' : this.mode]); }
  /** The zoom as far as this kind of view allows it. */
  zoomed(kind) { return clamp(this.zoom, ...ZOOM[kind]); }

  /** Film from a fixed place instead of following the hero: { eye, target, fov in degrees }. null goes back to him. */
  film(shot) {
    this.leaving = null;
    if (!shot) { if (this.shot) this.size = null; this.shot = null; return; }
    this.shot = shot;
    if (shot.cut) this.size = null;
  }
  /** Stop filming and fly to where the player's camera belongs, so a scene runs into play without a seam. */
  release(seconds = 1.15) {
    if (!this.shot) return;
    this.leaving = { eye: this.eye, target: this.target, fov: this.fov, t: 0, time: seconds };
    this.shot = null;
  }
  /** Knock the picture: 1 is a heavy blow. */
  shake(force) { if (!this.steady) this.jolt = Math.max(this.jolt, force); }
  /** Where a world point is on screen, in 0..1. Off screen or behind the lens, `angle` still says which way it lies. */
  locate(p) {
    const d = sub(p, this.eye), depth = dot(d, this.forward), t = Math.tan(this.fov / 2), aspect = this.aspect ?? 1.6;
    const right = dot(d, this.right), up = dot(d, this.up), z = Math.max(1e-3, Math.abs(depth)), x = 0.5 + right / z / t / aspect / 2, y = 0.5 - up / z / t / 2;
    const ahead = depth > 0.1;
    // Behind the lens a projection flips, so the direction is taken from the camera's own axes.
    return { x, y, ahead, inside: ahead && x > 0 && x < 1 && y > 0 && y < 1, angle: ahead ? Math.atan2((y - 0.5), (x - 0.5) * aspect) : Math.atan2(Math.max(0.35 * Math.abs(depth), -up), right) };
  }

  /** hero: { pos, vel, yaw, moving }. Hills lift the drone slowly; jumps and stairs do not. */
  update(dt, { pos, vel, yaw, moving }, physics, w, h) {
    const k = damp(5, dt);
    this.zoom = lerp(this.zoom, this.wheel, damp(9, dt));
    const w2 = this.bias?.weight ?? 0, pull = [0, 2].map((i) => (this.bias ? clamp((this.bias.pos[i] - pos[i]) * w2, -2.4, 2.4) : 0));
    this.focus[0] = lerp(this.focus[0], pos[0] + vel[0] * 0.22 + pull[0], this.bias ? k * 0.6 : k);
    this.focus[2] = lerp(this.focus[2], pos[2] + vel[2] * 0.22 + pull[1], this.bias ? k * 0.6 : k);
    this.focus[1] = lerp(this.focus[1], physics.groundHeight(pos[0], pos[2]) + DRONE.look, damp(1.8, dt));

    // Leave the mouse alone while running and the camera drifts back behind the hero. The more
    // sideways he goes the more it turns; running at the camera does not flip it round.
    this.idle += dt;
    if (this.chasing && moving && !this.bias && this.idle > CHASE.idle) {
      const off = angleDelta(this.azimuth, yaw + Math.PI);
      this.azimuth += clamp(Math.sin(off), -1, 1) * (Math.abs(off) > 2.6 ? 0 : 1) * CHASE.follow * dt;
      this.pitch = lerp(this.pitch, CHASE.pitch, damp(0.8, dt));
    }
    // In a fight he stands to one side of the picture and the enemy to the other, and the view swings round after them.
    this.duel = lerp(this.duel, this.chasing && this.bias ? 1 : 0, damp(2.2, dt));
    if (this.chasing && this.bias && this.idle > 0.9) {
      const dx = pos[0] - this.bias.pos[0], dz = pos[2] - this.bias.pos[2];
      if (Math.hypot(dx, dz) > 0.9) this.azimuth += angleDelta(this.azimuth, Math.atan2(dx, dz) + 0.42) * damp(1.9, dt);
    }
    const follow = damp(16, dt);
    this.pivot = this.pivot.map((v, i) => lerp(v, pos[i] + (i === 1 ? CHASE.pivot : 0), i === 1 ? damp(9, dt) : follow));

    if (this.shot) {
      const { eye, target, fov = 34, near = 0.12, far = 150 } = this.shot;
      // Shots are composed for a wide picture. In a narrower window the lens opens until as much fits from side to side.
      const wide = clamp(FRAME / (w / h), 1, 2.4), lens = 2 * Math.atan(Math.tan(rad(fov) / 2) * wide * this.zoomed('film'));
      Object.assign(this, { eye, target, fov: lens, near, far, view: 1 });
      this.face();
    } else {
      this.blend = clamp(this.blend + ((this.chasing ? 1 : -1) * dt) / SWOOP, 0, 1);
      this.aim(physics, dt);
      this.view = this.blend;
      if (this.leaving) {
        const from = this.leaving, u = clamp((from.t += dt) / from.time, 0, 1), s = u * u * u * (u * (u * 6 - 15) + 10), mix = (a, b) => a.map((v, i) => lerp(v, b[i], s));
        this.eye = mix(from.eye, this.eye); this.target = mix(from.target, this.target); this.fov = lerp(from.fov, this.fov, s);
        this.near = lerp(0.15, this.near, s ** 4); this.far = Math.max(150, this.far); this.view = Math.max(this.blend, 1 - s);
        this.face();
        if (u >= 1) this.leaving = null;
      }
    }
    this.clock += dt;
    if (this.jolt > 0.002) {
      const a = this.jolt * Math.hypot(...sub(this.target, this.eye)) * 0.011, x = Math.sin(this.clock * 71) * a, y = Math.sin(this.clock * 93 + 1) * a, by = add(scale(this.right, x), scale(this.up, y));
      this.eye = add(this.eye, by); this.target = add(this.target, by);
      this.jolt *= Math.exp(-dt * 9);
    }
    this.aspect = w / h;

    const old = this.size === `${w}x${h}` ? this.viewProj : null, anchor = this.anchor;
    this.size = `${w}x${h}`;
    this.viewProj = mul(perspective(this.fov, w / h, this.near, this.far), lookAt(this.eye, this.target));
    this.anchor = add(this.eye, scale(this.forward, this.shot ? Math.hypot(...sub(this.target, this.eye)) : lerp(this.drone.distance * this.zoomed('drone'), 14, this.blend)));
    // Scroll the glyph grid with what it covers, so characters stick to the world.
    if (old && anchor) {
      const a = project(old, anchor), b = project(this.viewProj, anchor);
      if (Math.abs(b[0]) < 2 && Math.abs(b[1]) < 2) {
        this.shift[0] += (b[0] - a[0]) * 0.5 * w;
        this.shift[1] += (b[1] - a[1]) * 0.5 * h;
      }
    }
  }

  /** Axes of the lens, from eye and target. */
  face() {
    this.forward = normalize(sub(this.target, this.eye));
    this.right = normalize(cross(this.forward, [0, 1, 0]));
    this.up = cross(this.right, this.forward);
  }

  /** Work out eye, target and lens for the current mix of the two views. */
  aim(physics, dt = 0) {
    const t = smoothstep(0, 1, this.blend), high = this.drone.distance * this.zoomed('drone'), back = this.zoomed('chase');
    const droneEye = add(this.focus, around(this.drone.azimuth, this.drone.pitch, high));
    // Look past his shoulder rather than at the back of his hat.
    const right = [Math.cos(this.azimuth), 0, -Math.sin(this.azimuth)], dir = around(this.azimuth, this.pitch, 1);
    const far_ = lerp(CHASE.distance, 6.1, this.duel) * back, aside = lerp(CHASE.side, 0.95, this.duel);
    if (physics && this.blend > 0) {
      const free = clearDistance(physics, this.pivot, normalize(add(scale(dir, far_), scale(right, aside))), far_);
      this.reach = free < this.reach ? free : lerp(this.reach, free, damp(3, dt));       // duck in at once, ease back out
    }
    const near = clamp(this.reach / far_, 0, 1);
    const chaseTarget = add(this.pivot, scale(right, aside * near)), chaseEye = add(chaseTarget, scale(dir, this.reach));
    const mix = (a, b) => a.map((v, i) => lerp(v, b[i], t));
    this.eye = mix(droneEye, chaseEye);
    this.target = mix(this.focus, chaseTarget);
    this.fov = lerp(DRONE.fov, CHASE.fov, t);
    // Banners, leaves and posts can hang between lens and hero. Drawing starts almost halfway to him,
    // which leaves them out, but never so far that the ground at our feet would be cut away.
    const height = physics ? this.eye[1] - Math.max(physics.groundHeight(this.eye[0], this.eye[2]), physics.waterHeight(this.eye[0], this.eye[2])) : 1;
    this.near = this.blend > 0 ? clamp(Math.min(this.reach * 0.48, height * 0.85), 0.25, 3) : 6;
    this.far = this.blend > 0 ? 150 : high + 62;
    this.forward = normalize(sub(this.target, this.eye));
    this.right = normalize(cross(this.forward, [0, 1, 0]));
    this.up = cross(this.right, this.forward);
  }

  toScreen(p, w, h) {
    const q = project(this.viewProj, p);
    return [(q[0] * 0.5 + 0.5) * w, (q[1] * 0.5 + 0.5) * h];
  }

  /** World point at height `y` under a normalized (-1..1) screen position. */
  pick(nx, ny, aspect, y) {
    const t = Math.tan(this.fov / 2);
    const ray = add(this.forward, add(scale(this.right, nx * t * aspect), scale(this.up, ny * t)));
    // Above the horizon there is no ground to hit, so settle for a point well ahead.
    const d = ray[1] < -1e-3 ? (y - this.eye[1]) / ray[1] : Infinity;
    return add(this.eye, scale(ray, Math.min(d, 60)));
  }

  /** Keys (x right, y forward) -> world xz direction. */
  toWorld([x, y]) {
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    return [x * c - y * s, -x * s - y * c];
  }
}
