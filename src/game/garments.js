import { MAT } from '../engine/materials.js';
import { clamp, lerp, transformPoint } from '../engine/math.js';
import { STRIDE } from '../engine/mesh.js';
import { SoftBody } from '../engine/soft.js';
import { BODY, COLORS } from './samurai.js';

const STEP = 1 / 120;
const ITERATIONS = 7;
const RIM = 22;                                   // particles around the coat
const ROWS = [0, 0.22, 0.45, 0.68, 0.88, 1];      // waist to hem, the last band is trim
const WAIST = { y: 1.0, r: 0.182 }, HEM = { y: 0.72, r: 0.31 }, SQUASH = 0.86;
const SCARF_COLS = 3, SCARF_ROWS = 14, SCARF_LENGTH = 1.12;
const SCARF = [1.0, 0.27, 0.14];

/** The hero's loose clothing: a scarf and coat tails that drape over his moving body. */
export class Garments {
  constructor(renderer) {
    this.renderer = renderer;
    this.meshes = [renderer.mesh(new Float32Array(0)), renderer.mesh(new Float32Array(0))];
    this.scarfData = new Float32Array((SCARF_COLS - 1) * (SCARF_ROWS - 1) * 6 * STRIDE);
    this.coatData = new Float32Array(RIM * (ROWS.length - 1) * 6 * STRIDE);
    this.last = null;
    this.debt = 0;
  }

  /** Rest pose in torso space. The first row of each garment is pinned to the body. */
  static coatRest(i, j) {
    const a = (i / RIM) * Math.PI * 2, t = ROWS[j], r = lerp(WAIST.r, HEM.r, t);
    return [Math.cos(a) * r, lerp(WAIST.y, HEM.y, t), Math.sin(a) * r * SQUASH];
  }
  static scarfRest(i, j) {
    const t = j / (SCARF_ROWS - 1);
    return [(i - 1) * lerp(0.055, 0.085, t), 1.455 - t * SCARF_LENGTH, -0.155 - Math.min(t * 5, 1) * 0.10];
  }

  build(torso) {
    this.coat = new SoftBody();
    for (let j = 0; j < ROWS.length; j++)
      for (let i = 0; i < RIM; i++) this.coat.add(transformPoint(torso, Garments.coatRest(i, j)), { pinned: j === 0, radius: 0.016, sail: 0.25 });
    for (let j = 1; j < ROWS.length; j++)
      for (let i = 0; i < RIM; i++) {
        const k = j * RIM + i, n = j * RIM + ((i + 1) % RIM), up = k - RIM, upNext = n - RIM;
        this.coat.link(k, up);
        this.coat.link(k, n, 1.12);               // a little spare width so it can fold
        this.coat.link(k, upNext, 1.05);
        this.coat.link(n, up, 1.05);
      }
    this.scarf = new SoftBody();
    const id = (i, j) => j * SCARF_COLS + i;
    for (let j = 0; j < SCARF_ROWS; j++)
      for (let i = 0; i < SCARF_COLS; i++) this.scarf.add(transformPoint(torso, Garments.scarfRest(i, j)), { pinned: j === 0, radius: 0.022, sail: 0.8 });
    for (let j = 0; j < SCARF_ROWS; j++)
      for (let i = 0; i < SCARF_COLS; i++) {
        if (i + 1 < SCARF_COLS) this.scarf.link(id(i, j), id(i + 1, j));
        if (j + 1 === SCARF_ROWS) continue;
        this.scarf.link(id(i, j), id(i, j + 1));
        if (i + 1 < SCARF_COLS) { this.scarf.link(id(i, j), id(i + 1, j + 1)); this.scarf.link(id(i + 1, j), id(i, j + 1)); }
      }
  }

  /** Capsules { a, b, r0, r1 } that stand in for the body, in world space. */
  static bodyShape(torso, legs, arms) {
    const T = (p) => transformPoint(torso, p), mid = (p, q) => p.map((v, i) => (v + q[i]) / 2);
    const [l, r] = legs;
    const trunk = [
      { a: T([-0.065, 1.08, 0]), b: T([-0.075, 1.36, 0]), r0: 0.145, r1: 0.150 },
      { a: T([0.065, 1.08, 0]), b: T([0.075, 1.36, 0]), r0: 0.145, r1: 0.150 },
      { a: T([-0.05, 0.93, 0]), b: T([0.05, 0.93, 0]), r0: 0.150, r1: 0.150 },
      { a: T([0, 1.05, -0.16]), b: T([0, 0.80, -0.18]), r0: 0.075, r1: 0.055 },      // sash knot
    ];
    const thighs = legs.map(({ hip, knee }) => ({ a: hip, b: knee, r0: 0.135, r1: 0.168 }));
    // Fills the gap between the legs so cloth spans it instead of falling in.
    thighs.push({ a: mid(l.hip, r.hip), b: mid(l.knee, r.knee), r0: 0.135, r1: 0.120 });
    const shins = legs.map(({ knee, ankle }) => ({ a: knee, b: ankle, r0: 0.165, r1: 0.150 }));
    return { coat: [...thighs, trunk[2]], scarf: [...trunk, ...thighs, ...shins, ...arms] };
  }

  update(dt, torso, legs, arms, wind) {
    const shape = Garments.bodyShape(torso, legs, arms), now = { torso, shape };
    const jump = this.last && Math.hypot(...[12, 13, 14].map((k) => torso[k] - this.last.torso[k])) > 1;
    if (!this.last || jump) { this.build(torso); this.last = now; }

    // Move the body smoothly through the substeps: cloth hates being teleported into.
    const steps = clamp(Math.round(dt / STEP), 1, 6), from = this.last;
    const blend = (p, q, t) => p.map((v, i) => lerp(v, q[i], t));
    const between = (A, B, t) => A.map((c, i) => ({ a: blend(c.a, B[i].a, t), b: blend(c.b, B[i].b, t), r0: c.r0, r1: c.r1 }));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, frame = blend(from.torso, torso, t);
      for (let i = 0; i < RIM; i++) this.coat.pin(i, transformPoint(frame, Garments.coatRest(i, 0)));
      for (let i = 0; i < SCARF_COLS; i++) this.scarf.pin(i, transformPoint(frame, Garments.scarfRest(i, 0)));
      // The coat is cut to hang a certain way, so it settles back after a jump or a gust.
      for (let j = 1; j < ROWS.length; j++)
        for (let i = 0; i < RIM; i++) this.coat.tailor(j * RIM + i, ...transformPoint(frame, Garments.coatRest(i, j)), 0.07, 0.04 + 0.17 * ROWS[j]);
      this.coat.step(STEP, wind, between(from.shape.coat, shape.coat, t), ITERATIONS);
      this.scarf.step(STEP, wind, between(from.shape.scarf, shape.scarf, t), ITERATIONS);
    }
    this.last = now;
    this.write();
  }

  write() {
    const coatColor = (j) => (j === ROWS.length - 2 ? COLORS.trim : COLORS.robe);
    // Every other column stands proud of the cloth, which reads as pleats.
    const pleat = (i, j) => (i % 2 ? 0.020 * ROWS[j] : 0.002);
    this.renderer.updateMesh(this.meshes[0], sheet(this.coat, RIM, ROWS.length, true, coatColor, pleat, this.coatData));
    this.renderer.updateMesh(this.meshes[1], sheet(this.scarf, SCARF_COLS, SCARF_ROWS, false, () => SCARF, () => 0, this.scarfData));
  }

  items() { return this.meshes.map((mesh) => ({ mesh, fine: true })); }
}

/** Triangulate a grid of particles with smooth normals. `wrap` joins the last column to the first. */
function sheet(body, nu, nv, wrap, color, lift, out) {
  const at = (i, j) => body.at(j * nu + (wrap ? (i + nu) % nu : clamp(i, 0, nu - 1)));
  const points = [], normals = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = at(i - 1, j), b = at(i + 1, j), c = at(i, Math.max(0, j - 1)), d = at(i, Math.min(nv - 1, j + 1)), p = at(i, j);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
      const k = lift(i, j);
      for (let c2 = 0; c2 < 3; c2++) { n[c2] /= l; p[c2] += n[c2] * k; }
      points.push(p); normals.push(n);
    }
  let o = 0;
  for (let j = 0; j + 1 < nv; j++)
    for (let i = 0; i < (wrap ? nu : nu - 1); i++) {
      const n = (i + 1) % nu, quad = [j * nu + i, j * nu + n, (j + 1) * nu + n, j * nu + i, (j + 1) * nu + n, (j + 1) * nu + i];
      for (const k of quad) { out.set(points[k], o); out.set(normals[k], o + 3); out.set(color(j), o + 6); out[o + 9] = MAT.CLOTH; out[o + 10] = 0; o += STRIDE; }
    }
  return out;
}

/** Forearm capsules, from the arm matrices. */
export const armShape = (matrices) => matrices.map((m) => ({
  a: transformPoint(m, [0, 0, 0]), b: transformPoint(m, [0, -BODY.foreArm * 0.6, 0]), r0: 0.085, r1: 0.105,
}));
