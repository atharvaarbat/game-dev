import { add, clamp, cross, dot, length, normalize, scale, sub } from './math.js';

/** Matrix for a part modelled hanging from its origin along -Y, so it runs from `a` to `b`. */
export function boneMatrix(a, b, forward) {
  const y = normalize(sub(a, b));
  const x = normalize(cross(y, forward));
  const z = cross(x, y);
  return [...x, 0, ...y, 0, ...z, 0, ...a, 1];
}

/** Two-bone IK: bend towards `forward` so the chain from `hip` ends at (or points to) `goal`. */
export function solveLimb(hip, goal, l1, l2, forward) {
  const to = sub(goal, hip), dir = normalize(to);
  const d = clamp(length(to), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.002);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const pole = normalize(sub(forward, scale(dir, dot(forward, dir))));
  return { joint: add(add(hip, scale(dir, along)), scale(pole, out)), end: add(hip, scale(dir, d)) };
}
