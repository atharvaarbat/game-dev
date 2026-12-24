import { MAT } from '../engine/materials.js';
import { clamp, lerp, transformPoint } from '../engine/math.js';
import { STRIDE } from '../engine/mesh.js';
import { SoftBody } from '../engine/soft.js';
import { BODY } from './figure.js';

const STEP = 1 / 120;
const ITERATIONS = 7;
const FINE = 4;                                   // cloth is drawn this many times smoother than it is simulated
const RIM = 22;                                   // particles around a coat
const SQUASH = 0.86;

/**
 * Cloth going all the way round the hips: coat tails, or a long skirt. `waist` and `hem` are [height, radius].
 * `soft` blends colors from point to point, for painted patterns; otherwise edges are crisp.
 * `color(u, v)` paints and `folds(u, v)` adds creases, with u going round from his left side by way of the front, v down.
 */
export function skirt({ waist, hem, rows = 6, color, folds, pleat = 0.024, squash = SQUASH, fine = FINE, legs = 1, bias = 1, soft }) {
  const long = rows > 6, T = long ? Array.from({ length: rows }, (_, j) => j / (rows - 1)) : [0, 0.22, 0.45, 0.68, 0.88, 1];
  return {
    nu: RIM, nv: rows, wrap: true, fine, soft, color, folds, legs, shape: long ? 'long' : 'coat', hang: long ? 'hips' : 'torso', radius: 0.016, sail: 0.25,
    rest: (i, j) => { const a = (i / RIM) * Math.PI * 2, t = T[j], r = lerp(waist[1], hem[1], t ** bias); return [Math.cos(a) * r, lerp(waist[0], hem[0], t), Math.sin(a) * r * squash]; },
    lift: (i, j) => (i % 2 ? pleat * T[j] : 0.002),          // every other column stands proud, which reads as pleats
    // It is cut to hang a certain way, so it settles back after a jump or a gust.
    hold: (j) => [0.07, 0.04 + (long ? 0.30 : 0.17) * T[j]],
  };
}
/** Cloth fixed along one edge: scarf, cloak, sleeve or open coat. `rest(i, t)` places column i at 0..1 of its length. */
export function strip({ cols = 3, rows = 14, rest, color, folds, lift, sail = 0.8, radius = 0.022, frame = 'torso', shape = 'scarf', hold, hang, soft, fine = FINE, legs = 1 }) {
  return { hang, soft, nu: cols, nv: rows, wrap: false, fine, color, folds, lift, sail, radius, frame, shape, legs, hold, rest: (i, j) => rest(i, j / (rows - 1)) };
}

/** Someone's loose clothing, draped over the moving body. `cloth` is a list made with `skirt` and `strip`. */
export class Garments {
  /** `coarse`: half the steps and fewer passes, for people in a crowd. */
  constructor(renderer, cloth, coarse = false) {
    this.renderer = renderer;
    this.pace = coarse ? STEP * 2 : STEP;
    this.passes = coarse ? 4 : ITERATIONS;
    this.cloths = cloth.map((spec) => {
      const sheet = new Sheet(spec.nu, spec.nv, spec.wrap, spec);
      return { spec, sheet, data: new Float32Array(sheet.size), mesh: renderer.mesh(new Float32Array(0), undefined, sheet.weave), body: null };
    });
    this.last = null;
  }

  build(frames) {
    for (const c of this.cloths) {
      const { nu, nv, wrap, rest, radius, sail, frame = 'torso' } = c.spec, body = new SoftBody(), M = frames[frame];
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) body.add(transformPoint(M, rest(i, j)), { pinned: j === 0, radius, sail });
      const id = (i, j) => j * nu + (wrap ? i % nu : i), wide = wrap ? 1.12 : 1, cross = wrap ? 1.05 : 1;      // a little spare width so a skirt can fold
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const next = wrap || i + 1 < nu;
          if (next && (j || !wrap)) body.link(id(i, j), id(i + 1, j), wide);
          if (j + 1 === nv) continue;
          body.link(id(i, j), id(i, j + 1));
          if (next) { body.link(id(i, j), id(i + 1, j + 1), cross); body.link(id(i + 1, j), id(i, j + 1), cross); }
        }
      c.body = body;
    }
  }

  /** Capsules { a, b, r0, r1 } that stand in for the body, in world space. */
  static bodyShape(torso, legs, arms, slim = 1) {
    const T = (p) => transformPoint(torso, p), mid = (p, q) => p.map((v, i) => (v + q[i]) / 2);
    const [l, r] = legs;
    const trunk = [
      { a: T([-0.065, 1.08, 0]), b: T([-0.075, 1.36, 0]), r0: 0.145, r1: 0.150 },
      { a: T([0.065, 1.08, 0]), b: T([0.075, 1.36, 0]), r0: 0.145, r1: 0.150 },
      { a: T([-0.05, 0.93, 0]), b: T([0.05, 0.93, 0]), r0: 0.150, r1: 0.150 },
      { a: T([0, 1.05, -0.16]), b: T([0, 0.80, -0.18]), r0: 0.075, r1: 0.055 },      // sash knot
    ];
    const thighs = legs.map(({ hip, knee }) => ({ a: hip, b: knee, r0: 0.135 * slim, r1: 0.168 * slim }));
    // Fills the gap between the legs so cloth spans it instead of falling in.
    thighs.push({ a: mid(l.hip, r.hip), b: mid(l.knee, r.knee), r0: 0.135 * slim, r1: 0.120 * slim });
    const shins = legs.map(({ knee, ankle }) => ({ a: knee, b: ankle, r0: 0.165 * slim, r1: 0.150 * slim }));
    const calves = { a: mid(l.knee, r.knee), b: mid(l.ankle, r.ankle), r0: 0.120 * slim, r1: 0.100 * slim };
    return { long: [...thighs, ...shins, calves, trunk[2]], coat: [...thighs, trunk[2]], scarf: [...trunk, { a: T([0, 0.99, -0.02]), b: T([0, 0.76, -0.05]), r0: 0.195, r1: 0.290 }, ...thighs, ...shins, ...arms] };
  }

  /** `ground` is the height nothing may hang below, for when he sits or lies down. `frames` are limbs that cloth hangs from. */
  update(dt, torso, legs, arms, wind, ground = -Infinity, frames = {}) {
    frames = { ...frames, torso };
    const shapes = this.cloths.map(({ spec }) => Garments.bodyShape(torso, legs, arms, spec.legs)[spec.shape]), now = { frames, shapes };
    const jump = this.last && Math.hypot(...[12, 13, 14].map((k) => torso[k] - this.last.frames.torso[k])) > 1;
    if (!this.last || jump) { this.build(frames); this.last = now; }

    // Move the body smoothly through the substeps: cloth hates being teleported into.
    const steps = clamp(Math.round(dt / this.pace), 1, 6), from = this.last;
    const blend = (p, q, t) => p.map((v, i) => lerp(v, q[i], t));
    const between = (A, B, t) => A.map((c, i) => ({ a: blend(c.a, B[i].a, t), b: blend(c.b, B[i].b, t), r0: c.r0, r1: c.r1 }));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      this.cloths.forEach(({ spec, body }, n) => {
        const { nu, nv, rest, hold, frame = 'torso', hang = frame } = spec, M = blend(from.frames[frame], frames[frame], t), H = hang === frame ? M : blend(from.frames[hang], frames[hang], t);
        for (let i = 0; i < nu; i++) body.pin(i, transformPoint(M, rest(i, 0)));
        if (hold) for (let j = 1; j < nv; j++) { const [ease, reach] = hold(j); for (let i = 0; i < nu; i++) body.tailor(j * nu + i, ...transformPoint(H, rest(i, j)), ease, reach); }
        body.step(this.pace, wind, between(from.shapes[n], shapes[n], t), this.passes);
        for (let k = 1; k < body.p.length; k += 3) if (body.p[k] < ground) body.p[k] = ground;
        if (spec.shape === 'scarf') Garments.lid(body, nu, torso);
      });
    }
    this.last = now;
    this.write();
  }

  /** Scarves and cloaks fly up behind him when he falls, but no higher than the chin: above that are his head and his hat. */
  static lid({ p, q }, pinned, torso) {
    const top = transformPoint(torso, [0, 1.54, 0]), foot = transformPoint(torso, [0, 0.54, 0]), up = top.map((v, i) => v - foot[i]), l2 = up[0] ** 2 + up[1] ** 2 + up[2] ** 2;
    for (let k = pinned * 3; k < p.length; k += 3) {
      const over = ((p[k] - top[0]) * up[0] + (p[k + 1] - top[1]) * up[1] + (p[k + 2] - top[2]) * up[2]) / l2;
      if (over > 0) for (let c = 0; c < 3; c++) { p[k + c] -= up[c] * over; q[k + c] += (p[k + c] - q[k + c]) * 0.5; }
    }
  }

  write() { for (const { sheet, body, data, mesh } of this.cloths) this.renderer.updateMesh(mesh, sheet.fill(body, data)); }

  items() { return this.cloths.map(({ mesh }) => ({ mesh, fine: true, loose: true })); }
}

/**
 * Turns a grid of particles into smooth cloth: curves are drawn through the particles in both directions.
 * Runs every frame, so everything that does not depend on the particles is worked out once, up front.
 * `wrap` joins the last column to the first. `lift(i, j)` raises single particles, `folds(u, v)` adds
 * creases too fine to simulate, and `color(u, v)` paints; u and v go 0..1 across and down.
 */
class Sheet {
  constructor(nu, nv, wrap, { color, lift = () => 0, folds = () => 0, fine: FINE, soft = false }) {
    this.step = FINE;
    const mu = wrap ? nu * FINE : (nu - 1) * FINE + 1, mv = (nv - 1) * FINE + 1, across = wrap ? mu : mu - 1;
    const col = (i, n) => (wrap ? (i + n) % n : clamp(i, 0, n - 1));
    Object.assign(this, { nu, nv, mu, mv });
    this.knots = new Float32Array(nu * nv * 3);
    this.wide = new Float32Array(mu * nv * 3);
    this.points = new Float32Array(mu * mv * 3);
    this.normals = new Float32Array(mu * mv * 3);
    /** Four neighbours of each grid point (left, right, up, down), as offsets into a list of positions. */
    const around = (w, h) => Int32Array.from({ length: w * h * 4 }, (_, k) => {
      const at = k >> 2, i = at % w, j = Math.floor(at / w);
      return 3 * [j * w + col(i - 1, w), j * w + col(i + 1, w), Math.max(0, j - 1) * w + i, Math.min(h - 1, j + 1) * w + i][k & 3];
    });
    this.coarse = around(nu, nv);
    this.fine = around(mu, mv);
    this.lift = Float32Array.from({ length: nu * nv }, (_, k) => lift(k % nu, Math.floor(k / nu)));
    this.folds = Float32Array.from({ length: mu * mv }, (_, k) => folds((k % mu) / across, Math.floor(k / mu) / (mv - 1)));
    this.spanU = Int32Array.from({ length: mu * nv * 4 }, (_, k) => { const i = (k >> 2) % mu, j = Math.floor((k >> 2) / mu); return 3 * (j * nu + col(Math.floor(i / FINE) + (k & 3) - 1, nu)); });
    this.spanV = Int32Array.from({ length: mu * mv * 4 }, (_, k) => { const i = (k >> 2) % mu, j = Math.floor((k >> 2) / mu); return 3 * (clamp(Math.floor(j / FINE) + (k & 3) - 1, 0, nv - 1) * mu + i); });
    const corners = [], colors = [], weave = [], WIDE = nu * 0.085, LONG = nv * 0.085;      // the particles hang about that far apart
    for (let j = 0; j + 1 < mv; j++)
      for (let i = 0; i < across; i++) {
        const n = (i + 1) % mu, c = color((i + 0.5) / across, (j + 0.5) / (mv - 1));
        for (const k of [j * mu + i, j * mu + n, (j + 1) * mu + n, j * mu + i, (j + 1) * mu + n, (j + 1) * mu + i]) { weave.push(0.01 + ((k % mu === 0 && i + 1 === mu ? mu : k % mu) / across) * WIDE, 0.01 + (Math.floor(k / mu) / (mv - 1)) * LONG); corners.push(k * 3); colors.push(...(soft ? color((k % mu === 0 && i + 1 === mu ? mu : k % mu) / across, Math.floor(k / mu) / (mv - 1)) : c)); }
      }
    this.corners = Int32Array.from(corners);
    this.weave = Float32Array.from(weave);
    this.colors = Float32Array.from(colors);
  }

  get size() { return this.corners.length * STRIDE; }

  static normals(p, near, out) {
    for (let k = 0, q = 0; k < out.length; k += 3, q += 4) {
      const a = near[q], b = near[q + 1], c = near[q + 2], d = near[q + 3];
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1;
      out[k] = x / l; out[k + 1] = y / l; out[k + 2] = z / l;
    }
  }
  static raise(p, n, by) { for (let k = 0; k < by.length; k++) for (let c = 0; c < 3; c++) p[k * 3 + c] += n[k * 3 + c] * by[k]; }

  /** Catmull-Rom curves through `from`; `step(k)` says how far along its span point k lies. */
  static curves(from, span, out, step) {
    for (let k = 0; k * 3 < out.length; k++) {
      const t = step(k), a = span[k * 4], b = span[k * 4 + 1], c = span[k * 4 + 2], d = span[k * 4 + 3];
      for (let x = 0; x < 3; x++) {
        const A = from[a + x], B = from[b + x], C = from[c + x], D = from[d + x];
        out[k * 3 + x] = B + 0.5 * t * (C - A + t * (2 * A - 5 * B + 4 * C - D + t * (3 * (B - C) + D - A)));
      }
    }
  }

  fill(body, out) {
    const { mu, step: FINE, knots, wide, points, normals, corners, colors } = this;
    for (let k = 0; k < this.lift.length; k++) knots.set(body.at(k), k * 3);
    const flat = normals.subarray(0, knots.length);
    Sheet.normals(knots, this.coarse, flat);
    Sheet.raise(knots, flat, this.lift);
    Sheet.curves(knots, this.spanU, wide, (k) => (k % mu % FINE) / FINE);
    Sheet.curves(wide, this.spanV, points, (k) => (Math.floor(k / mu) % FINE) / FINE);
    Sheet.normals(points, this.fine, normals);
    Sheet.raise(points, normals, this.folds);
    Sheet.normals(points, this.fine, normals);
    for (let i = 0, o = 0; i < corners.length; i++, o += STRIDE) {
      const k = corners[i], c = i * 3;
      out[o] = points[k]; out[o + 1] = points[k + 1]; out[o + 2] = points[k + 2];
      out[o + 3] = normals[k]; out[o + 4] = normals[k + 1]; out[o + 5] = normals[k + 2];
      out[o + 6] = colors[c]; out[o + 7] = colors[c + 1]; out[o + 8] = colors[c + 2];
      out[o + 9] = MAT.CLOTH; out[o + 10] = 0;
    }
    return out;
  }
}

/** Forearm capsules, from the arm matrices. */
export const armShape = (matrices) => matrices.map((m) => ({
  a: transformPoint(m, [0, 0, 0]), b: transformPoint(m, [0, -BODY.foreArm * 0.6, 0]), r0: 0.085, r1: 0.105,
}));
