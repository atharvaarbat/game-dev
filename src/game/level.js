import { Physics } from '../engine/physics.js';
import { buildMap } from '../maps/build.js';
import { Hangings } from './hangings.js';
import { Koi } from './koi.js';
import { Props } from './props.js';

/** One grass tuft: two crossed cards that carry a picture of many blades, as flat xyz triangles. */
const BLADES = [[1, 0], [0, 1]].flatMap(([x, z]) => [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]].flatMap(([s, y]) => [s * x, y, s * z]));

/** A map brought to life: its geometry on the GPU plus everything in it that moves. */
export class Level {
  constructor(renderer, map, effects, wind) {
    this.renderer = renderer;
    this.map = map;
    this.world = buildMap(map);
    this.def = this.world.def;
    this.physics = this.world.physics;
    effects.enter(this.world);
    this.fx = effects;
    this.ground = { static: true, mesh: renderer.level(this.world.mesh) };
    this.reeds = renderer.instanced(BLADES, this.world.grass.reeds);
    this.grass = [renderer.instanced(BLADES, this.world.grass.short), this.reeds];
    this.props = new Props(renderer, this.world, effects);
    this.hangings = new Hangings(renderer, this.world.hangings, wind);
    this.koi = this.world.ponds.filter((p) => p.koi).map((p) => new Koi(renderer, p, effects));
    this.lights = [...this.world.lights, ...this.hangings.lights];
    renderer.resetShadows();
  }

  dispose() {
    for (const m of [this.ground.mesh, ...this.grass]) this.renderer.free(m);
    for (const part of [this.props, this.hangings, ...this.koi]) part.dispose();
  }

  update(dt, player, time) {
    this.props.update(dt, player.pos);
    this.hangings.update(dt, player.body);
    for (const k of this.koi) k.update(dt, player.pos, player.wading, time);
  }

  items() {
    return [...this.props.items(), ...this.hangings.items(), ...this.koi.flatMap((k) => k.items())];
  }

  /** Sword swing, or a blunt kick: cut reeds, knock props, swing whatever hangs. */
  slash(at, yaw, inArc, blunt = false) {
    const r = this.world.grass.reeds;
    let cut = 0;
    if (!blunt) for (let i = 0; i < r.length; i += 8) {
      if (r[i + 3] < 0.4 || Math.abs(r[i + 1] - at[1]) > 1 || !inArc(r[i], r[i + 2], 2.2)) continue;
      this.fx.chaff([r[i], r[i + 1], r[i + 2]]);
      r[i + 3] = 0.16 + Math.random() * 0.14;
      r[i + 7] = 0;
      cut++;
    }
    const tip = [at[0] + Math.sin(yaw) * 1.2, at[1] + 1, at[2] + Math.cos(yaw) * 1.2];
    if (cut) {
      this.renderer.updateInstances(this.reeds, r, r.length / 8);
      this.fx.cue('cut', { pos: tip, count: cut });
    }
    this.props.slash(at, inArc);
    if (this.hangings.slash(inArc, at, yaw)) this.fx.cue('flap', { pos: tip });
    // Blade against something that does not move: a wall, a tree, a lantern.
    const wall = [...this.physics.near(tip[0], tip[2], 0.4)].find((s) => s.tag && s.y1 > tip[1] && s.y0 < tip[1] && Physics.footprint(s, tip[0], tip[2]).d < 0.35);
    if (!wall || blunt) return;
    this.fx.cue('clang', { pos: tip, on: wall.tag });
    if (wall.tag === 'stone' || wall.tag === 'metal') this.fx.sparks(tip, 9);
  }

  /** The gate the hero is standing in, if any. */
  exitAt([x, , z]) {
    return this.def.exits.find((e) => Math.hypot(x - e.x, z - e.z) < 1.3);
  }

  /** Where to appear when arriving from map `from`: just inside the gate that leads back. */
  static arrival({ exits, start, bounds }, from) {
    const gate = exits.find((e) => e.to === from);
    if (!gate) return start;
    const cx = (bounds.x0 + bounds.x1) / 2 - gate.x, cz = (bounds.z0 + bounds.z1) / 2 - gate.z;
    const a = ((gate.turn ?? 0) * Math.PI) / 180, out = [Math.sin(a), Math.cos(a)], s = Math.sign(out[0] * cx + out[1] * cz) || 1;
    return { x: gate.x + out[0] * s * 2.6, z: gate.z + out[1] * s * 2.6 };
  }
}
