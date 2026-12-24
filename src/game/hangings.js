import { MAT } from '../engine/materials.js';
import { boneMatrix } from '../engine/ik.js';
import { STRIDE, MeshBuilder } from '../engine/mesh.js';
import { SoftBody } from '../engine/soft.js';

const STEP = 1 / 60;
const NEAR = 21;                // only simulate what can be on screen
const ROPE = [0.42, 0.34, 0.26];
const GLOW = [2.0, 0.88, 0.32];
const SLACK_ITER = 14;

/** Everything soft that hangs in the world: lantern ropes, banners and curtains. */
export class Hangings {
  constructor(renderer, spots, wind) {
    this.renderer = renderer;
    this.wind = wind;
    this.debt = 0;
    this.lanterns = [];
    this.ropes = spots.lines.map((l) => this.line(l));
    this.cloths = spots.cloths.map((c) => {
      const s = SoftBody.cloth(c.corner, c.across, c.down, c.nu, c.nv, c.pinned, c.sail ?? 1);
      return { s, paint: c.paint, x: c.corner[0] + c.across[0] / 2, z: c.corner[2] + c.across[2] / 2 };
    });
    const mb = new MeshBuilder();
    mb.paint(MAT.LACQUER, [0.05, 0.035, 0.03]).cylinder(0.11, 0.11, -0.06, 0.02, 18);
    mb.paint(MAT.PAPER, [1.0, 0.50, 0.20]).hooped([[0.10, -0.50], [0.19, -0.42], [0.225, -0.28], [0.19, -0.13], [0.10, -0.05]], 24);
    mb.paint(MAT.LACQUER, [0.05, 0.035, 0.03]).cylinder(0.11, 0.11, -0.55, -0.49, 18);
    mb.paint(MAT.CLOTH, [0.9, 0.25, 0.15]).beam([0, -0.55, 0], [0, -0.74, 0], 0.03, 0.045, 5);
    this.lanternMesh = renderer.mesh(mb.build());
    const quads = this.ropes.reduce((n, r) => n + r.s.links.length / 3, 0) + this.cloths.reduce((n, { s }) => n + (s.nu - 1) * (s.nv - 1), 0);
    this.data = new Float32Array(quads * 6 * STRIDE);
    this.mesh = renderer.mesh(new Float32Array(0));
  }

  dispose() { [this.lanternMesh, this.mesh].forEach((m) => this.renderer.free(m)); }

  /** Rope from a to b (or just hanging from a) with lanterns at the given nodes. */
  line({ a, b, n = 2, slack = 1, lanterns = [] }) {
    const s = new SoftBody();
    const ids = b ? SoftBody.rope(s, a, b, n, slack, { mass: 0.6, sail: 0.5 }) : [s.add(a, { pinned: true })];
    for (const i of lanterns) {
      const top = s.at(ids[i]), neck = s.add([top[0], top[1] - 0.18, top[2]], { mass: 0.5, sail: 0.3 });
      const base = s.add([top[0], top[1] - 0.68, top[2]], { mass: 1.4, radius: 0.2, sail: 0.55 });
      s.link(ids[i], neck); s.link(neck, base);
      this.lanterns.push({ s, neck, base, light: { pos: [0, 0, 0], radius: 7, base: GLOW, flicker: 0.1, phase: this.lanterns.length * 3.7 } });
    }
    const mid = b ? [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2] : [a[0], a[2]];
    for (let i = 0; i < 90; i++) s.step(STEP, this.wind, [], SLACK_ITER);
    return { s, x: mid[0], z: mid[1] };
  }

  get lights() { return this.lanterns.map((l) => l.light); }

  slash(inArc, at, yaw) {
    const v = [Math.sin(yaw) * 5.5, 1.5, Math.cos(yaw) * 5.5];
    const inside = (x, y, z) => y > at[1] + 0.2 && y < at[1] + 2.7 && inArc(x, z, 2.0);
    let hit = false;
    for (const { s } of [...this.ropes, ...this.cloths]) hit = s.kick(inside, v, STEP) || hit;
    return hit;
  }

  update(dt, hero) {
    const active = [...this.ropes, ...this.cloths].filter((o) => Math.hypot(o.x - hero.pos[0], o.z - hero.pos[2]) < NEAR);
    const capsule = { pos: hero.pos, radius: 0.34, height: 1.72 };
    for (this.debt = Math.min(this.debt + dt, STEP * 3); this.debt >= STEP; this.debt -= STEP)
      for (const o of active) {
        const near = Math.hypot(o.x - hero.pos[0], o.z - hero.pos[2]) < (o.s.nu ? 3 : 8);
        o.s.step(STEP, this.wind, near ? [capsule] : [], o.s.nu ? 5 : SLACK_ITER);
      }
    for (const l of this.lanterns) {
      const p = l.s.at(l.neck), q = l.s.at(l.base);
      l.model = boneMatrix(p, q, [0.7, 0, 0.7]);
      l.light.pos = [q[0], q[1] + 0.1, q[2]];
    }
    this.write(active);
  }

  /** Rebuild the one dynamic mesh that holds every rope and cloth near the hero. */
  write(active) {
    const d = this.data;
    let o = 0;
    const chunks = [];
    const vert = (x, y, z, n, c, mat) => {
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = n[0]; d[o + 4] = n[1]; d[o + 5] = n[2];
      d[o + 6] = c[0]; d[o + 7] = c[1]; d[o + 8] = c[2]; d[o + 9] = mat; d[o + 10] = 0;
      o += STRIDE;
    };
    const quad = (a, b, c, e, n, color, mat) => { for (const p of [a, b, c, a, c, e]) vert(p[0], p[1], p[2], n, color, mat); };
    const close = (s, first) => {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      s.p.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
      chunks.push({ first, count: o / STRIDE - first, center: lo.map((v, i) => (v + hi[i]) / 2), radius: Math.hypot(...lo.map((v, i) => hi[i] - v)) / 2 + 0.05 });
    };
    for (const { s, paint } of active) {
      const first = o / STRIDE;
      if (!s.nu) {
        // Camera yaw is locked, so ropes can be flat ribbons turned towards it.
        for (let l = 0; l < s.links.length; l += 3) {
          const a = s.at(s.links[l]), b = s.at(s.links[l + 1]), w = 0.022;
          quad([a[0], a[1] - w, a[2]], [a[0], a[1] + w, a[2]], [b[0] + w * 0.7, b[1] + w, b[2] - w * 0.7], [b[0] + w * 0.7, b[1] - w, b[2] - w * 0.7], [0.5, 0.7, 0.5], ROPE, MAT.WOOD);
        }
        close(s, first);
        continue;
      }
      const { nu, nv } = s;
      for (let j = 0; j + 1 < nv; j++)
        for (let i = 0; i + 1 < nu; i++) {
          const a = s.at(j * nu + i), b = s.at(j * nu + i + 1), c = s.at((j + 1) * nu + i + 1), e = s.at((j + 1) * nu + i);
          const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - b[0], vy = e[1] - b[1], vz = e[2] - b[2];
          const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], len = Math.hypot(...n) || 1;
          n[0] /= len; n[1] /= len; n[2] /= len;
          quad(a, b, c, e, n, paint((i + 0.5) / (nu - 1), (j + 0.5) / (nv - 1)), MAT.CLOTH);
        }
      close(s, first);
    }
    this.renderer.updateMesh(this.mesh, d.subarray(0, o));
    this.mesh.chunks = chunks;
  }

  items() {
    return [{ mesh: this.mesh }, ...this.lanterns.map((l) => ({ mesh: this.lanternMesh, model: l.model, noShadow: true }))];
  }
}
