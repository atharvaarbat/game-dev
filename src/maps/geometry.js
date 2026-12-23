// 2D helpers for laying out maps. Points are [x, z].

/** Rounded curve through the given points, sampled about every `step` metres. */
export function smoothLine(points, step = 0.8) {
  if (points.length < 3) return densify(points, step);
  const out = [], P = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i + 2 < P.length; i++) {
    const [a, b, c, d] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
function densify([a, b], step) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
}

/** Distance from a point to a polyline. */
export function lineDistance(line, x, z) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], ux = line[i][0] - ax, uz = line[i][1] - az, uu = ux * ux + uz * uz;
    const t = uu ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / uu)) : 0;
    const dx = x - ax - ux * t, dz = z - az - uz * t, d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Unit direction of a polyline at index i. */
export function tangent(line, i) {
  const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** Rectangle turned by `turn` degrees, in the form Physics.footprint understands. */
export const plot = (x, z, w, d, turn = 0) => {
  const a = (turn * Math.PI) / 180;
  return { box: true, x, z, hx: w / 2, hz: d / 2, c: Math.cos(a), s: Math.sin(a) };
};

/** Signed distance from a point to a plot: negative inside. */
export function plotDistance(p, x, z) {
  const dx = x - p.x, dz = z - p.z;
  const ox = Math.abs(p.c * dx - p.s * dz) - p.hx, oz = Math.abs(p.s * dx + p.c * dz) - p.hz;
  return ox > 0 && oz > 0 ? Math.hypot(ox, oz) : Math.max(ox, oz);
}

/** Points around the border of a plot (plus its middle), for overlap tests. */
export function plotSamples(p, gap = 0) {
  const out = [[p.x, p.z]], hx = p.hx + gap, hz = p.hz + gap;
  const nx = Math.max(1, Math.ceil(hx)), nz = Math.max(1, Math.ceil(hz));
  const add = (lx, lz) => out.push([p.x + p.c * lx + p.s * lz, p.z - p.s * lx + p.c * lz]);
  for (let i = -nx; i <= nx; i++) for (const s of [-1, 1]) add((i / nx) * hx, s * hz);
  for (let i = -nz; i <= nz; i++) for (const s of [-1, 1]) add(s * hx, (i / nz) * hz);
  return out;
}

/** Whether two plots come within `gap` of each other. */
export const plotsTouch = (a, b, gap = 0) => {
  const reach = Math.hypot(a.hx, a.hz) + Math.hypot(b.hx, b.hz) + gap;
  if (Math.hypot(a.x - b.x, a.z - b.z) > reach) return false;
  return plotSamples(a).some(([x, z]) => plotDistance(b, x, z) < gap) || plotSamples(b).some(([x, z]) => plotDistance(a, x, z) < gap);
};
