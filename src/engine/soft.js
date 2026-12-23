/**
 * Verlet particles joined by distance links. Ropes, cloth and hanging lanterns
 * are all this one thing with different wiring.
 */
export class SoftBody {
  constructor() {
    this.p = [];        // x, y, z per particle
    this.q = [];        // previous positions
    this.inv = [];      // inverse mass, 0 = pinned
    this.radius = [];   // collision radius
    this.sail = [];     // how strongly wind pushes the particle
    this.links = [];    // a, b, rest length
  }

  add([x, y, z], { mass = 1, pinned = false, radius = 0.02, sail = 1 } = {}) {
    this.p.push(x, y, z);
    this.q.push(x, y, z);
    this.inv.push(pinned ? 0 : 1 / mass);
    this.radius.push(radius);
    this.sail.push(sail);
    return this.inv.length - 1;
  }

  /** Switch to typed arrays once the wiring is done. */
  pack() {
    for (const k of ['p', 'q', 'inv', 'radius', 'sail', 'links']) this[k] = Float64Array.from(this[k]);
    this.packed = true;
  }

  link(a, b, slack = 1) {
    const { p } = this;
    this.links.push(a, b, slack * Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]));
  }

  /** Carry a pinned particle to a new place. */
  pin(i, p) { for (let a = 0; a < 3; a++) this.p[i * 3 + a] = this.q[i * 3 + a] = p[a]; }

  /** Ease a particle towards its tailored position, never letting it stray past `reach`. */
  tailor(i, x, y, z, ease, reach) {
    const k = i * 3, { p, q } = this;
    const dx = x - p[k], dy = y - p[k + 1], dz = z - p[k + 2], d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return;
    const f = Math.max(ease, 1 - reach / d);
    p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f;
    q[k] += dx * f * 0.8; q[k + 1] += dy * f * 0.8; q[k + 2] += dz * f * 0.8;
  }

  at(i) { return [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]; }

  /**
   * `wind(x, z)` returns [ax, az]. Capsules are either upright, { pos: feet, radius, height },
   * or a tapered limb between two points, { a, b, r0, r1 }.
   */
  step(dt, wind, capsules = [], iterations = 6) {
    if (!this.packed) this.pack();
    const { p, q, inv, sail, radius, links } = this, g = -9.8 * dt * dt;
    for (let i = 0; i < inv.length; i++) {
      if (!inv[i]) continue;
      const k = i * 3, [wx, wz] = wind(p[k], p[k + 2]);
      const s = sail[i] * dt * dt, x = p[k], y = p[k + 1], z = p[k + 2];
      p[k] += (x - q[k]) * 0.985 + wx * s;
      p[k + 1] += (y - q[k + 1]) * 0.985 + g;
      p[k + 2] += (z - q[k + 2]) * 0.985 + wz * s;
      q[k] = x; q[k + 1] = y; q[k + 2] = z;
    }
    for (let n = 0; n < iterations; n++) {
      for (let l = 0; l < links.length; l += 3) {
        const a = links[l], b = links[l + 1], w = inv[a] + inv[b];
        if (!w) continue;
        const i = a * 3, j = b * 3;
        const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = (d - links[l + 2]) / (d * w);
        p[i] += dx * f * inv[a]; p[i + 1] += dy * f * inv[a]; p[i + 2] += dz * f * inv[a];
        p[j] -= dx * f * inv[b]; p[j + 1] -= dy * f * inv[b]; p[j + 2] -= dz * f * inv[b];
      }
      // Colliding on the last few passes is enough: only the final shape has to be clear.
      if (n < iterations - 3) continue;
      for (const c of capsules) if (c.a) this.collideLimb(c); else this.collide(c, radius, inv);
    }
  }

  collideLimb({ a, b, r0, r1 }) {
    const { p, q, inv, radius } = this, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], uu = ux * ux + uy * uy + uz * uz || 1e-9;
    for (let i = 0; i < inv.length; i++) {
      if (!inv[i]) continue;
      const k = i * 3, x = p[k] - a[0], y = p[k + 1] - a[1], z = p[k + 2] - a[2];
      const t = Math.max(0, Math.min(1, (x * ux + y * uy + z * uz) / uu)), reach = r0 + (r1 - r0) * t + radius[i];
      const dx = x - ux * t, dy = y - uy * t, dz = z - uz * t, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2) || 1e-6, f = reach / d - 1;
      p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f;
      // Contact friction: cloth lying on the body is dragged to rest instead of sliding forever.
      for (let c = 0; c < 3; c++) q[k + c] += (p[k + c] - q[k + c]) * 0.04;
    }
  }

  collide({ pos, radius: r, height }, radius, inv) {
    const { p } = this;
    for (let i = 0; i < inv.length; i++) {
      if (!inv[i]) continue;
      const k = i * 3, reach = r + radius[i];
      if (p[k + 1] < pos[1] - radius[i] || p[k + 1] > pos[1] + height + radius[i]) continue;
      const dx = p[k] - pos[0], dz = p[k + 2] - pos[2], d = Math.hypot(dx, dz);
      if (d >= reach) continue;
      const s = d > 1e-5 ? reach / d : 0;
      p[k] = pos[0] + (s ? dx * s : reach);
      p[k + 2] = pos[2] + dz * s;
    }
  }

  /** Add velocity to every loose particle that `inside(x, y, z)` accepts. */
  kick(inside, velocity, dt) {
    let hit = false;
    for (let i = 0; i < this.inv.length; i++) {
      const k = i * 3;
      if (!this.inv[i] || !inside(this.p[k], this.p[k + 1], this.p[k + 2])) continue;
      for (let a = 0; a < 3; a++) this.q[k + a] -= velocity[a] * dt;
      hit = true;
    }
    return hit;
  }

  /** Rope from a to b. Returns particle indices. */
  static rope(body, a, b, n, slack, opts, pinB = true) {
    const ids = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return body.add(a.map((v, k) => v + (b[k] - v) * t), { ...opts, pinned: i === 0 || (pinB && i === n - 1) });
    });
    for (let i = 1; i < n; i++) body.link(ids[i - 1], ids[i], slack);
    return ids;
  }

  /** Grid of particles from `corner`, spanned by u (across) and v (down). */
  static cloth(corner, u, v, nu, nv, pinned, sail = 1) {
    const body = new SoftBody();
    const id = (i, j) => j * nu + i;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++)
        body.add(corner.map((c, k) => c + (u[k] * i) / (nu - 1) + (v[k] * j) / (nv - 1)), { pinned: pinned(i, j), sail, radius: 0.05 });
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (i + 1 < nu) body.link(id(i, j), id(i + 1, j));
        if (j + 1 < nv) body.link(id(i, j), id(i, j + 1));
        if (i + 1 < nu && j + 1 < nv) { body.link(id(i, j), id(i + 1, j + 1)); body.link(id(i + 1, j), id(i, j + 1)); }
      }
    return Object.assign(body, { nu, nv });
  }
}
