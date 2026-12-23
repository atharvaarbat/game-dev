import { MAT } from '../engine/materials.js';
import {
  add, angleDelta, clamp, damp, lerp, mul, normalize, rotX, rotY, rotZ, scale, smoothstep, sub, transformPoint, translation,
} from '../engine/math.js';
import { MeshBuilder } from '../engine/mesh.js';
import { boneMatrix, solveLimb } from '../engine/ik.js';
import { Garments, armShape } from './garments.js';
import { BODY, buildSamurai } from './samurai.js';

const WALK = 3.4, RUN = 6.4, JUMP = 7.4;
const SLASH_TIME = 0.34, SLASH_HIT = 0.12;
const WALK_STRIDE = 0.40, RUN_STRIDE = 0.68;   // half the distance a planted foot covers
const TAU = Math.PI * 2;

const ease = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

export class Player {
  constructor(renderer, effects) {
    this.fx = effects;
    this.renderer = renderer;
    this.body = { pos: [0, 0.1, 0], vel: [0, 0, 0], radius: 0.3, height: 1.75, grounded: true };
    this.prev = [...this.body.pos];
    this.pos = [...this.body.pos];   // interpolated, used for rendering
    this.height = this.pos[1];       // smoothed over stair steps
    this.yaw = Math.PI / 4;
    this.phase = 0;
    this.stride = 0;
    this.slash = null;
    this.combo = 0;
    this.airTime = 0;
    this.squash = 0;
    this.trail = [];
    this.feet = [0, 0];              // smoothed ground height under each foot
    this.meshes = buildSamurai(renderer);
    this.garments = new Garments(renderer);
    this.trailMesh = renderer.mesh(new Float32Array(0));
    this.onSlash = () => {};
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
    this.feet = [0, 0];
    this.slash = null;
    this.trail = [];
    this.garments.last = null;
  }

  get wading() { const [x, y, z] = this.body.pos; return y < this.physics.waterHeight(x, z) - 0.12; }

  startSlash(aimYaw) {
    if (this.slash && this.slash.t < SLASH_TIME * 0.75) return;
    this.combo = (this.combo + 1) % 2;
    this.slash = { t: 0, side: this.combo ? 1 : -1, hit: false };
    if (aimYaw !== undefined) this.yaw = aimYaw;
    this.fx.cue('swing', { pos: this.body.pos, side: this.slash.side });
    const f = [Math.sin(this.yaw), 0, Math.cos(this.yaw)];
    this.body.vel = add(this.body.vel, scale(f, this.body.grounded ? 3.2 : 1));
  }

  /** Fixed-rate simulation. `move` is a world-space xz direction of length <= 1. */
  step(dt, move, run) {
    const b = this.body;
    this.prev = [...b.pos];
    const top = (this.wading ? 0.55 : 1) * (run ? RUN : WALK) * (this.slash ? 0.35 : 1);
    const k = damp(b.grounded ? 13 : 3.5, dt);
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
    if (Math.hypot(...move) > 0.05 && !this.slash)
      this.yaw += angleDelta(this.yaw, Math.atan2(move[0], move[1])) * damp(14, dt);

    if (this.slash) {
      this.slash.t += dt;
      if (!this.slash.hit && this.slash.t > SLASH_HIT) { this.slash.hit = true; this.onSlash(b.pos, this.yaw); }
      if (this.slash.t > SLASH_TIME) this.slash = null;
    }
  }

  /** `coyote` time lets a jump pressed just after leaving a ledge still count. */
  jump() {
    if (this.airTime > 0.09 || this.body.vel[1] > 0.5) return false;
    this.body.vel[1] = this.wading ? JUMP * 0.7 : JUMP;
    this.body.grounded = false;
    this.airTime = 1;
    this.fx.dust(this.body.pos, 5, this.wading);
    this.fx.cue('jump', { pos: this.body.pos });
    return true;
  }

  /** Per-frame animation. Returns draw items for the renderer. */
  pose(dt, alpha, time, wind) {
    const b = this.body;
    const raw = b.pos.map((v, i) => lerp(this.prev[i], v, alpha));
    this.height = b.grounded ? lerp(this.height, raw[1], damp(22, dt)) : raw[1];
    this.pos = [raw[0], this.height, raw[2]];

    const speed = Math.hypot(b.vel[0], b.vel[2]);
    const going = clamp(speed / WALK, 0, 1), rush = clamp((speed - WALK) / (RUN - WALK), 0, 1);
    this.stride = lerp(this.stride, b.grounded ? going : 0, damp(12, dt));
    // Cadence follows from stride length, so a planted foot does not slide.
    const reachLen = lerp(0.2, lerp(WALK_STRIDE, RUN_STRIDE, rush), going);
    const before = Math.floor(this.phase / Math.PI);
    this.phase += (dt * speed * Math.PI) / (2 * reachLen);
    if (b.grounded && speed > 1 && Math.floor(this.phase / Math.PI) !== before) {
      this.fx.dust(b.pos, rush > 0.5 ? 3 : 1, this.wading);
      this.fx.cue('step', { pos: b.pos, rush });
    }
    this.squash = lerp(this.squash, 0, damp(9, dt));

    const swing = Math.cos(this.phase) * this.stride;
    const rest = 1 - this.stride;
    const air = b.grounded ? 0 : clamp(b.vel[1] / 8, -1, 1);
    const breath = Math.sin(time * 2) * rest;

    // Arms: shoulder yaw/pitch/splay and elbow, in radians.
    let twist = swing * 0.16, armYaw = 0, armPitch = 0.16 + swing * 0.3 + rush * 0.35, elbow = 0.35 + rush * 0.2, wrist = 1.45, reach = 0;
    if (this.slash) {
      const t = this.slash.t / SLASH_TIME, sweep = ease(smoothstep(0.08, 0.75, t));
      const from = 2.0 * this.slash.side;
      reach = smoothstep(0, 0.15, t) * (1 - smoothstep(0.8, 1, t));
      armYaw = lerp(from, -from * 0.75, sweep) * reach;
      twist = armYaw * 0.4;
      armYaw *= 0.6;
      armPitch = lerp(armPitch, -1.42, reach);
      elbow = lerp(elbow, 0.08, reach);
      wrist = lerp(wrist, 0.05, reach);
    }

    const root = mul(translation(...this.pos), rotY(this.yaw));
    const legs = this.placeLegs(dt, root, reachLen, rush, air, reach);
    const lean = 0.04 + 0.06 * going + 0.2 * rush + reach * 0.14;
    const torso = mul(root, translation(0, legs.pelvis + breath * 0.006, 0), rotX(lean), rotY(twist), translation(0, -BODY.hip, 0));
    const head = mul(torso, translation(0, 1.45, 0), rotX(-lean * 0.7), rotY(-twist * 0.7), translation(0, -1.45, 0));

    const [sx, sy, sz] = BODY.shoulder;
    const upperR = mul(torso, translation(-sx, sy, sz), rotY(armYaw), rotX(armPitch), rotZ(-0.30 * (1 - reach)));
    const foreR = mul(upperR, translation(0, -BODY.upperArm, 0), rotX(-elbow));
    // The left hand steadies the scabbard, then swings back as a counterweight.
    const upperL = mul(torso, translation(sx, sy, sz), rotX(0.22 - swing * 0.3 * (0.4 + rush) + reach * 0.5), rotZ(0.34 + Math.max(0, -air) * 0.6));
    const foreL = mul(upperL, translation(0, -BODY.upperArm, 0), rotX(lerp(-0.95, -0.5, reach)), rotZ(-0.25));
    const sword = mul(foreR, translation(0, -BODY.foreArm, 0), rotX(wrist));

    this.updateTrail(dt, sword);
    this.garments.update(dt, torso, legs.joints, armShape([foreR, foreL]), wind);

    const m = this.meshes, bounds = { center: add(this.pos, [0, 0.95, 0]), radius: 1.5 };
    const item = (mesh, model, extra) => ({ mesh, model, fine: true, bounds, ...extra });
    return [
      item(m.torso, torso), item(m.head, head),
      item(m.upperArmR, upperR), item(m.foreArm, foreR), item(m.upperArmL, upperL), item(m.foreArm, foreL),
      ...legs.bones.map(([name, model]) => item(m[name], model)),
      item(m.sword, sword), ...this.garments.items().map((i) => ({ ...i, bounds })), item(this.trailMesh, undefined, { noShadow: true }),
    ];
  }

  /** Walk cycle with each foot planted on whatever is under it: stairs, slopes, crates. */
  placeLegs(dt, root, reachLen, rush, air, slash) {
    const b = this.body, forward = [Math.sin(this.yaw), 0, Math.cos(this.yaw)];
    const speed = Math.hypot(b.vel[0], b.vel[2]);
    const heading = speed > 0.3 ? [b.vel[0] / speed, 0, b.vel[2] / speed] : forward;
    const plans = [1, -1].map((side, i) => {
      const cycle = ((this.phase / TAU + (i ? 0.5 : 0)) % 1 + 1) % 1;
      const planted = cycle < 0.5, t = planted ? cycle * 2 : cycle * 2 - 1;
      const along = (planted ? 1 - 2 * t : -Math.cos(t * Math.PI)) * reachLen * this.stride;
      const lift = planted ? 0 : Math.sin(t * Math.PI) * (0.13 + rush * 0.2) * this.stride;
      const stance = (1 - this.stride) * (side * 0.09 + slash * side * 0.16);
      const p = transformPoint(root, [side * (BODY.hipWidth + 0.02 + slash * 0.07), 0, stance]);
      const x = p[0] + heading[0] * along, z = p[2] + heading[2] * along;
      const floor = clamp(this.physics.supportHeight(x, this.pos[1], z, 0.1) - this.pos[1], -0.35, 0.35);
      this.feet[i] = lerp(this.feet[i], b.grounded ? floor : 0, damp(20, dt));
      const tuck = b.grounded ? 0 : side > 0 ? 0.34 + air * 0.1 : 0.12;
      return {
        side, goal: [x, this.pos[1] + this.feet[i] + BODY.ankle + lift + tuck, z],
        pitch: planted ? 0 : Math.cos(t * Math.PI) * 0.75 * this.stride + (b.grounded ? 0 : 0.5),
      };
    });
    const stretch = this.stride * (0.045 + rush * 0.05);
    const pelvis = BODY.hip - 0.025 - stretch + Math.abs(Math.sin(this.phase)) * 0.05 * this.stride
      + Math.min(0, ...this.feet) * 0.8 - this.squash * 0.24 - slash * 0.07;
    const joints = [];
    const bones = plans.flatMap(({ side, goal, pitch }) => {
      const hip = transformPoint(root, [side * BODY.hipWidth, pelvis, 0]);
      const { joint, end } = solveLimb(hip, goal, BODY.thigh, BODY.shin, forward);
      joints.push({ hip, knee: joint, ankle: end });
      return [
        ['thigh', boneMatrix(hip, joint, forward)], ['shin', boneMatrix(joint, end, forward)],
        ['foot', mul(translation(...end), rotY(this.yaw), rotX(pitch))],
      ];
    });
    return { pelvis, bones, joints };
  }

  updateTrail(dt, sword) {
    for (const p of this.trail) p.age += dt;
    this.trail = this.trail.filter((p) => p.age < 0.13);
    const t = this.slash ? this.slash.t / SLASH_TIME : 0;
    if (t > 0.1 && t < 0.72) {
      const tip = transformPoint(sword, [0, -1.2, 0]);
      this.trail.push({ tip, base: transformPoint(sword, [0, -0.55, 0]), age: 0 });
      this.fx.spark(tip, scale(normalize(sub(tip, add(this.pos, [0, 1, 0]))), 2.5));
    }
    const mb = new MeshBuilder();
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1], c = this.trail[i], fade = 1 - c.age / 0.13;
      mb.paint(MAT.FIRE, [1.1 * fade, 0.85 * fade * fade, 0.55 * fade * fade]);
      const inner = (p) => add(p.base, scale(sub(p.tip, p.base), 1 - fade));
      mb.quad(inner(a), a.tip, c.tip, inner(c));
    }
    this.renderer.updateMesh(this.trailMesh, mb.build());
  }
}
