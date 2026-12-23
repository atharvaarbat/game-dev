import { MAT } from '../engine/materials.js';
import { angleDelta, damp, lerp, mul, rotY, translation } from '../engine/math.js';
import { MeshBuilder } from '../engine/mesh.js';
import { WATER_Y } from '../maps/terrain.js';

const COATS = [[1.1, 0.42, 0.12], [1.0, 0.92, 0.85], [1.1, 0.62, 0.16], [1.0, 0.36, 0.14]];

/** Koi wander the pond and bolt when the hero wades close. */
export class Koi {
  constructor(renderer, pond, effects) {
    this.pond = pond;
    this.renderer = renderer;
    this.fx = effects;
    this.meshes = COATS.map((c, k) => {
      const mb = new MeshBuilder().paint(MAT.CLOTH, c).blob([0, 0, 0.05], 0.12, 0.02, 0.32, 0, k, 9);
      mb.tri([0, 0.01, -0.22], [-0.13, 0.01, -0.46], [0.13, 0.01, -0.46], [0, 1, 0]);
      mb.paint(MAT.CLOTH, COATS[(k + 1) % 4]).blob([0.02, 0.015, 0.10], 0.07, 0.015, 0.10, 0, k, 7);
      return renderer.mesh(mb.build());
    });
    this.fish = Array.from({ length: 8 }, (_, i) => ({
      x: pond.x + Math.cos(i * 2.4) * pond.r * 0.5, z: pond.z + Math.sin(i * 2.4) * pond.r * 0.5, yaw: i, speed: 0.5, turn: 0, beat: i, mesh: this.meshes[i % 4],
    }));
  }
  dispose() { this.meshes.forEach((m) => this.renderer.free(m)); }
  update(dt, hero, wading, time) {
    for (const [i, f] of this.fish.entries()) {
      const dx = f.x - this.pond.x, dz = f.z - this.pond.z;
      const hx = f.x - hero[0], hz = f.z - hero[2], scared = wading && Math.hypot(hx, hz) < 2.6;
      let want = f.yaw + Math.sin(time * 0.5 + i * 2.1) * 0.9, rate = 1.2;
      if (Math.hypot(dx, dz) > this.pond.r - 1.7) { want = Math.atan2(-dx, -dz); rate = 3; }
      else if (scared) { want = Math.atan2(hx, hz); rate = 9; }
      if (scared && f.speed < 1) {
        this.fx.ripple(f.x, f.z, 0.5);
        this.fx.cue('plop', { pos: [f.x, WATER_Y, f.z] });
      }
      f.yaw += angleDelta(f.yaw, want) * damp(rate, dt);
      f.speed = lerp(f.speed, scared ? 3.6 : 0.45 + 0.25 * Math.sin(time * 0.7 + i), damp(scared ? 8 : 1.5, dt));
      f.beat += dt * (3 + f.speed * 5);
      f.x += Math.sin(f.yaw) * f.speed * dt;
      f.z += Math.cos(f.yaw) * f.speed * dt;
    }
  }
  items() {
    return this.fish.map((f) => ({ mesh: f.mesh, noShadow: true, model: mul(translation(f.x, WATER_Y + 0.012, f.z), rotY(f.yaw + Math.sin(f.beat) * 0.22)) }));
  }
}
