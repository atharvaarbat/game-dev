import { MAT } from '../engine/materials.js';
import { add, clamp, length, mul, quatToMat, scale, scaling, sub, transformDir, transformPoint } from '../engine/math.js';
import { MeshBuilder } from '../engine/mesh.js';
import { bar } from '../maps/parts.js';
import { applyImpulse, wake } from '../engine/physics.js';

const MAX_DEBRIS = 70;
const RESPAWN = 45;            // seconds, and only while the hero is far away
const r = (s = 1) => (Math.random() * 2 - 1) * s;

// density in kg per cubic metre of bounding box; anything above ~400 sinks.
const KINDS = {
  crate: { hits: 2, shatter: 12, density: 40, pieces: 'plank' },
  chest: { hits: 4, shatter: 18, density: 95, pieces: 'plank' },
  jar: { hits: 1, shatter: 6.5, density: 85, pieces: 'shard' },
  stone: { hits: Infinity, shatter: Infinity, density: 900 },
};
const SLASH_PUSH = 150;        // newton-seconds in one sword blow, whatever it hits
const SLASH_TOP_SPEED = 7.5;

function meshes(renderer) {
  const build = (fn) => { const mb = new MeshBuilder(); fn(mb); return renderer.mesh(mb.build()); };
  return {
    crate: build((mb) => {
      mb.paint(MAT.PLANKS, [0.68, 0.45, 0.30]).box(0, 0, 0, 0.92, 0.92, 0.92);
      mb.paint(MAT.LACQUER, [0.42, 0.29, 0.20]);
      for (const a of [-0.44, 0.44]) for (const b of [-0.44, 0.44]) {
        mb.box(a, b, 0, 0.12, 0.12, 1); mb.box(a, 0, b, 0.12, 1, 0.12); mb.box(0, a, b, 1, 0.12, 0.12);
      }
      // A diagonal brace on each side, and nail heads at the corners.
      for (const s of [-1, 1]) {
        bar(mb, [-0.38, -0.38 * s, s * 0.468], [0.38, 0.38 * s, s * 0.468], 0.11, 0.05); bar(mb, [s * 0.468, -0.38 * s, -0.38], [s * 0.468, 0.38 * s, 0.38], 0.05, 0.11);
      }
      mb.paint(MAT.METAL, [0.34, 0.34, 0.38]);
      for (const s of [-1, 1]) for (const a of [-0.44, 0.44]) for (const b of [-0.44, 0.44]) mb.box(a, b, s * 0.503, 0.04, 0.04, 0.012).box(s * 0.503, a, b, 0.012, 0.04, 0.04).box(a, s * 0.503, b, 0.04, 0.012, 0.04);
    }),
    chest: build((mb) => {
      mb.paint(MAT.PLANKS, [0.44, 0.28, 0.20]).box(0, 0, 0, 0.94, 0.94, 0.94);
      mb.paint(MAT.METAL, [0.50, 0.52, 0.60]);
      for (const a of [-0.32, 0.32]) mb.box(a, 0, 0, 0.13, 1, 1).box(0, a, 0, 1, 0.13, 1);
      // Iron corners, and a dark seam where the lid closes.
      for (const a of [-0.45, 0.45]) for (const b of [-0.45, 0.45]) for (const c of [-0.45, 0.45]) mb.box(a, b, c, 0.125, 0.125, 0.125);
      mb.paint(MAT.WOOD, [0.10, 0.07, 0.06]).box(0, 0.20, 0, 0.952, 0.035, 0.952);
      mb.paint(MAT.METAL, [1.0, 0.72, 0.30]).box(0, 0, 0.49, 0.16, 0.2, 0.04).box(0.49, 0, 0, 0.04, 0.2, 0.16);
    }),
    stone: build((mb) => {
      // Quarried block: corners knocked off, worn unevenly.
      mb.paint(MAT.STONE, [0.62, 0.63, 0.69]).surface(20, 12, (u, v) => {
        const a = -u * Math.PI * 2, b = (v - 0.5) * Math.PI, d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
        const flat = 0.5 / Math.max(...d.map(Math.abs)), k = Math.min(flat, 0.70) * (0.97 + 0.03 * Math.sin(d[0] * 9 + d[1] * 7) * Math.sin(d[2] * 8));
        return d.map((c) => c * k);
      });
    }),
    jar: build((mb) => {
      mb.paint(MAT.CERAMIC, [0.70, 0.38, 0.25]).turned([[0, -0.5], [0.24, -0.5], [0.36, -0.28], [0.42, -0.06], [0.40, 0.18], [0.30, 0.31], [0.20, 0.36], [0.20, 0.40], [0.25, 0.46], [0, 0.44]], 26);
      mb.paint(MAT.CLOTH, [0.85, 0.80, 0.70]).lathe([[0.425, 0.02], [0.43, 0.06], [0.42, 0.10]], 14);
      mb.paint(MAT.CLOTH, [0.75, 0.70, 0.60]).lathe([[0.26, 0.42], [0.25, 0.48], [0, 0.53]], 12);
    }),
    plank: build((mb) => mb.paint(MAT.WOOD, [0.66, 0.48, 0.32]).box(0, 0, 0, 1, 1, 1)),
    shard: build((mb) => mb.paint(MAT.CERAMIC, [0.66, 0.35, 0.24]).box(0, 0, 0, 1, 1, 1)),
  };
}

/** Loose rigid props: crates and jars that can be knocked about, floated and smashed. */
export class Props {
  constructor(renderer, world, effects) {
    this.world = world;
    this.physics = world.physics;
    this.fx = effects;
    this.renderer = renderer;
    this.meshes = meshes(renderer);
    this.live = [];
    this.debris = [];
    this.waiting = [];
    for (const s of world.propSpots) this.spawn(s);
  }

  dispose() { Object.values(this.meshes).forEach((m) => this.renderer.free(m)); }

  spawn(spot) {
    const { kind, x, z, size: s, level = 0, turn = 0 } = spot;
    const half = kind === 'jar' ? [s * 0.32, s / 2, s * 0.32] : [s / 2, s / 2, s / 2];
    const y = this.physics.supportHeight(x, this.physics.groundHeight(x, z) + 0.3, z, 0.1) + s * (level + 0.5) + 0.01;
    const body = this.physics.addBody([x, y, z], half, KINDS[kind].density * 8 * half[0] * half[1] * half[2], { kind });
    body.rot = [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)];
    this.live.push({ kind, body, spot, scale: [s, s, s], hp: KINDS[kind].hits, vel: [0, 0, 0], wet: 0 });
  }

  /** Sword hit. `inArc(x, z, reach)` tests the swing. */
  slash(at, inArc) {
    for (const p of [...this.live, ...this.debris]) {
      const { body } = p;
      if (!inArc(body.pos[0], body.pos[2], 1.9 + body.half[0]) || Math.abs(body.pos[1] - at[1] - 0.8) > 1.5) continue;
      const dx = body.pos[0] - at[0], dz = body.pos[2] - at[2], d = Math.hypot(dx, dz) || 1;
      // Same blow for everything: a jar flies, a stone block barely shifts.
      const j = Math.min(SLASH_PUSH, body.mass * SLASH_TOP_SPEED);
      wake(body);
      applyImpulse(body, [(dx / d) * j, j * 0.5, (dz / d) * j], [r(0.1), body.half[1] * 0.4, r(0.1)]);
      p.vel = [...body.vel];
      if (!p.kind) continue;
      this.fx.sparks([body.pos[0] - (dx / d) * body.half[0], body.pos[1] + 0.2, body.pos[2] - (dz / d) * body.half[2]], p.kind === 'stone' ? 22 : 12);
      this.fx.cue('strike', { pos: body.pos, kind: p.kind, mass: body.mass });
      if (--p.hp <= 0) this.shatter(p);
    }
  }

  shatter(p) {
    const { body, kind, spot } = p;
    this.live.splice(this.live.indexOf(p), 1);
    this.physics.removeBody(body);
    this.waiting.push({ spot, t: RESPAWN });
    const m = quatToMat(body.rot, body.pos), s = spot.size;
    const piece = (mesh, local, half, mass, burst) => {
      const b = this.physics.addBody(transformPoint(m, local), half, mass, { debris: true });
      b.rot = [...body.rot];
      b.vel = add(scale(body.vel, 0.7), add(transformDir(m, scale(local, burst / s)), [r(0.8), 1 + Math.random() * 1.5, r(0.8)]));
      b.spin = [r(9), r(9), r(9)];
      this.debris.push({ body: b, mesh, scale: half.map((h) => h * 2), vel: [...b.vel], wet: 0, jammed: 0 });
    };
    if (KINDS[kind].pieces === 'plank') {
      const each = body.mass / 12;
      const long = s * 0.48, wide = s * 0.11, thin = 0.025, face = s * 0.45;
      for (const side of [-1, 1])
        for (const o of [-0.27, 0.27]) {
          piece('plank', [side * face, o * s, 0], [thin, wide, long], each, 5);
          piece('plank', [o * s, side * face, 0], [wide, thin, long], each, 5);
          piece('plank', [0, o * s, side * face], [long, wide, thin], each, 5);
        }
    } else {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, k = 0.05 + Math.random() * 0.05;
        piece('shard', [Math.cos(a) * s * 0.3, (i / 9 - 0.45) * s, Math.sin(a) * s * 0.3], [k * s * 1.6, k * s * 1.3, 0.02], body.mass / 9, 7);
      }
    }
    while (this.debris.length > MAX_DEBRIS) this.physics.removeBody(this.debris.shift().body);
    this.fx.dust(body.pos, 14);
    this.fx.cue('shatter', { pos: body.pos, kind, mass: body.mass });
  }

  /** Call after each fixed physics step: spots hard landings and water entry. */
  afterStep() {
    this.tick = (this.tick ?? 0) + 1;
    for (const p of [...this.live, ...this.debris]) {
      const b = p.body;
      if (b.asleep) continue;
      const jolt = length(sub(b.vel, p.vel));
      p.vel = [...b.vel];
      // Bumps, at most one per object every eighth of a second.
      if (jolt > 1.4 && !b.wet && this.tick - (p.heard ?? -99) > 15) {
        p.heard = this.tick;
        this.fx.cue('knock', { pos: b.pos, kind: p.kind ?? p.mesh, mass: b.mass, jolt });
      }
      if (b.wet && !p.wet && Math.abs(b.vel[1]) > 0.8) this.fx.splash(b.pos, clamp(b.mass / 40, 0.25, 1));
      p.wet = b.wet;
      if (p.kind && !b.wet && jolt > KINDS[p.kind].shatter) this.shatter(p);
    }
  }

  update(dt, hero) {
    // A splinter crushed under something heavy has nowhere to go: turn it to dust.
    for (const p of [...this.debris]) {
      p.jammed = p.body.overlap > 0.03 ? p.jammed + dt : 0;
      if (p.jammed < 0.6) continue;
      this.debris.splice(this.debris.indexOf(p), 1);
      this.physics.removeBody(p.body);
      this.fx.dust(p.body.pos, 4);
    }
    for (const w of [...this.waiting]) {
      w.t -= dt;
      if (w.t > 0 || Math.hypot(w.spot.x - hero[0], w.spot.z - hero[2]) < 16) continue;
      this.waiting.splice(this.waiting.indexOf(w), 1);
      this.spawn(w.spot);
    }
  }

  items() {
    return [...this.live, ...this.debris].map((p) => ({
      mesh: this.meshes[p.mesh ?? p.kind], model: mul(quatToMat(p.body.rot, p.body.pos), scaling(...p.scale)),
      bounds: { center: p.body.pos, radius: p.body.radius },
    }));
  }
}
