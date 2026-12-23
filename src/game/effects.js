import { MAT } from '../engine/materials.js';
import { MAX_RIPPLES } from '../engine/shaders.js';

const MAX = 700;
/** Teardrop, point up: reads as a spark from afar and as a lick of flame up close. */
const DROP = [[0, 0.75], [0.3, 0.15], [0.42, -0.2], [0.22, -0.5], [-0.22, -0.5], [-0.42, -0.2], [-0.3, 0.15]]
  .flatMap((p, i, all) => [0, -0.1, 0, ...p, 0, ...all[(i + 1) % all.length], 0]);
const r = (s = 1) => (Math.random() * 2 - 1) * s;

/** CPU particles, drawn as single small glyphs. */
export class Effects {
  constructor(renderer) {
    this.renderer = renderer;
    this.list = [];
    this.data = new Float32Array(MAX * 8);
    this.inst = renderer.instanced(DROP, this.data);
    this.inst.count = 0;
    this.fireDebt = 0;
    this.dropDebt = 0;
    this.leafDebt = 0;
    this.ripples = [];
    this.rippleData = new Float32Array(MAX_RIPPLES * 4);
    this.flies = [];
    /** Everything that happens in the game is announced here; the soundscape listens. */
    this.cue = () => {};
  }

  /** Point at a new map and clear everything left over from the last one. */
  enter(world) {
    this.world = world;
    this.list = [];
    this.ripples = [];
    // Motes drift in sunbeams; fireflies keep to ponds, or failing that to the trees.
    const { beams } = world.def.look;
    const homes = world.def.look.snow ? [] : beams.length ? beams.map((b) => ({ x: b.x, z: b.z, r: Math.min(b.w, b.d) * 0.4 })) : world.ponds.length ? world.ponds : world.canopies.slice(0, 6).map((c) => ({ x: c.x, z: c.z, r: 3 }));
    this.flies = homes.length ? Array.from({ length: 26 }, (_, i) => {
      const h = homes[i % homes.length];
      return { x: h.x + r(h.r * 1.4), z: h.z + r(h.r * 1.4), s: i * 1.7 };
    }).map((f) => ({ ...f, y: Math.max(world.terrain.height(f.x, f.z), -0.3) + 0.6 + Math.random() * 1.4 })) : [];
  }

  emit(p) {
    if (this.list.length < MAX - 40) this.list.push({ age: 0, gravity: 0, drag: 1, mat: MAT.FIRE, size: 0.1, ...p });
  }
  spark(at, vel) {
    const hot = Math.random();
    this.emit({
      pos: [...at], vel: [vel[0] + r(1.6), vel[1] + r(1.6) + 1, vel[2] + r(1.6)], life: 0.25 + Math.random() * 0.45,
      color: [1.3, 0.22 + hot * 0.4, 0.04], size: 0.09 + Math.random() * 0.06, gravity: -7, drag: 2.5,
    });
  }
  sparks(at, n) {
    for (let i = 0; i < n; i++) this.spark(at, [r(3), 2, r(3)]);
  }
  /** Expanding ring on the pond surface. */
  ripple(x, z, strength) {
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift();
    this.ripples.push({ x, z, age: 0, strength });
  }
  splash(at, strength) {
    this.ripple(at[0], at[2], strength);
    this.cue('splash', { pos: at, strength });
    this.dust(at, Math.round(8 + strength * 18), true);
  }
  dust(at, n, water) {
    if (water && n < 4) this.ripple(at[0], at[2], 0.35);
    for (let i = 0; i < n; i++) this.emit({
      pos: [at[0] + r(0.2), (water ? this.world.physics.waterHeight(at[0], at[2]) : at[1]) + 0.06, at[2] + r(0.2)], vel: [r(1.1), 0.5 + Math.random() * (water ? 2.4 : 0.6), r(1.1)],
      life: 0.35 + Math.random() * 0.3, color: water ? [0.45, 0.6, 0.85] : [0.5, 0.48, 0.45],
      mat: water ? MAT.RAIN : MAT.PAVING, size: 0.11, gravity: water ? -9 : -0.6, drag: 2.5,
    });
  }
  chaff(at) {
    for (let i = 0; i < 2; i++) this.emit({
      pos: [at[0], at[1] + 0.3 + Math.random() * 0.7, at[2]], vel: [r(1.8), 1 + Math.random() * 2, r(1.8)],
      life: 0.7 + Math.random() * 0.8, color: [0.95, 0.85, 0.5], mat: MAT.GRASS, size: 0.13, gravity: -3, drag: 2.2,
    });
  }

  /** Raindrops bursting on the ground, and leaves coming off nearby trees. */
  ambient(dt, hero, weather) {
    this.dropDebt += dt * 70 * weather.rain;
    for (; this.dropDebt > 1; this.dropDebt--) {
      const x = hero[0] + r(14), z = hero[2] + r(14), y = Math.max(this.world.physics.supportHeight(x, hero[1] + 0.6, z, 0.1), this.world.physics.waterHeight(x, z));
      this.emit({ pos: [x, y + 0.05, z], vel: [r(0.5), 1.2, r(0.5)], life: 0.16, color: [0.13, 0.17, 0.24], mat: MAT.RAIN, size: 0.07, gravity: -9 });
    }
    const near = this.world.canopies.filter((c) => c.sheds && Math.hypot(c.x - hero[0], c.z - hero[2]) < 15);
    this.leafDebt += dt * weather.gust * near.reduce((n, c) => n + c.sheds, 0) * 1.3;
    for (; this.leafDebt > 1; this.leafDebt--) {
      const c = near[Math.floor(Math.random() * near.length)], [wx, wz] = weather.wind(c.x, c.z);
      this.emit({
        pos: [c.x + r(c.r), c.y - Math.random() * 0.8, c.z + r(c.r)], vel: [wx * 0.25, -0.5, wz * 0.25], life: 7 + Math.random() * 4,
        color: c.leaf.map((v) => v * (0.8 + Math.random() * 0.4)), mat: MAT.FOLIAGE, size: 0.085, gravity: -0.12, drag: 0.15, flutter: Math.random() * 6 + 1,
      });
    }
  }

  update(dt, time, weather) {
    this.ripples = this.ripples.filter((p) => (p.age += dt) < 3);
    this.rippleData.fill(0);
    this.ripples.forEach((p, i) => this.rippleData.set([p.x, p.z, p.age, p.strength], i * 4));
    const { fires, terrain } = this.world;
    this.fireDebt += dt * 70;
    for (; this.fireDebt > 1; this.fireDebt--) for (const [x, y, z] of fires) {
      const hot = Math.random();
      this.emit({
        pos: [x + r(0.24), y + r(0.1), z + r(0.24)], vel: [r(0.22), 0.9 + Math.random() * 1.5, r(0.22)], life: 0.3 + Math.random() * 0.7,
        color: [0.8 + hot, 0.06 + hot * hot * 0.55, 0.02 + hot * 0.03], size: 0.09 + Math.random() * 0.13, drag: 0.4,
      });
    }
    let n = 0;
    const put = (p, size, c, mat) => { this.data.set([...p, size, ...c, mat], n++ * 8); };
    this.list = this.list.filter((p) => {
      p.age += dt;
      if (p.age > p.life) return false;
      const k = Math.exp(-p.drag * dt);
      for (let i = 0; i < 3; i++) { p.vel[i] *= k; p.pos[i] += p.vel[i] * dt; }
      p.vel[1] += p.gravity * dt;
      const floor = terrain.surface(p.pos[0], p.pos[2]) + 0.03;
      if (p.flutter) {
        const surface = Math.max(floor, terrain.water(p.pos[0], p.pos[2]) + 0.03);
        if (p.pos[1] <= surface) { p.pos[1] = surface; p.vel = [0, 0, 0]; }
        else {
          p.pos[0] += Math.sin(time * 2.6 + p.flutter * 5) * 0.7 * dt;
          p.pos[2] += Math.cos(time * 2.1 + p.flutter * 7) * 0.7 * dt;
        }
      } else if (p.pos[1] < floor) { p.pos[1] = floor; p.vel[1] *= -0.3; }
      const fade = 1 - p.age / p.life;
      put(p.pos, p.size * (0.5 + 0.5 * fade), p.color.map((c) => c * (0.25 + 0.75 * fade)), p.mat);
      return true;
    });
    for (const f of this.flies) {
      const glow = Math.max(0, Math.sin(time * 1.3 + f.s)) ** 2 * (1 - weather.rain);
      if (glow < 0.05) continue;
      put([f.x + Math.sin(time * 0.4 + f.s) * 1.6, f.y + Math.sin(time * 0.9 + f.s * 2) * 0.35, f.z + Math.cos(time * 0.33 + f.s) * 1.6],
        0.1, [0.75 * glow, 1.1 * glow, 0.3 * glow], MAT.FIRE);
    }
    this.renderer.updateInstances(this.inst, this.data, n);
  }
}
