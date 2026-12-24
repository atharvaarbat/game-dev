import { dot, sub } from './math.js';
import { MAX_LIGHTS, TILES } from './shaders.js';

const [ACROSS, UP] = TILES;

/**
 * Which part of the picture a ball takes up: [left, right, bottom, top] in -1..1, a little generous. null when none of it
 * is in view. `camera`: { eye, forward, right, up, fov }, `aspect`: width to height.
 */
export function ballOnScreen(camera, aspect, pos, r) {
  const d = sub(pos, camera.eye), z = dot(d, camera.forward), t = Math.tan(camera.fov / 2), near = z - r;
  if (z + r <= 0) return null;
  const side = (at, size) => {
    if (near < 0.05) return [-1, 1];                    // the lens is inside it, or nearly
    const a = at - r, b = at + r;
    return [Math.min(a / near, a / (z + r)) / size, Math.max(b / near, b / (z + r)) / size];
  };
  const x = side(dot(d, camera.right), t * aspect), y = side(dot(d, camera.up), t);
  return x[0] > 1 || x[1] < -1 || y[0] > 1 || y[1] < -1 ? null : [...x, ...y];
}

/**
 * The lamps worth lighting: every one whose light falls into the picture, up to `range` metres from the camera, nearest
 * first when there are more than the shaders take. Those at the end fade out, so that none goes out with a jump.
 */
export function chooseLamps(lamps, camera, aspect, range = 90) {
  const seen = lamps.map((l) => ({ l, d: Math.hypot(...sub(l.pos, camera.eye)) })).filter(({ l, d }) => d < range && ballOnScreen(camera, aspect, l.pos, l.radius)).sort((a, b) => a.d - b.d);
  const end = Math.min(range, seen[MAX_LIGHTS]?.d ?? range);
  return seen.slice(0, MAX_LIGHTS).map(({ l, d }) => ({ l, k: Math.max(0, Math.min(1, (end - d) / 8)) }));
}

/** One bit per lamp for every tile of the picture, bottom row first. */
export function lampTiles(lamps, camera, aspect, out = new Uint32Array(ACROSS * UP)) {
  out.fill(0);
  lamps.forEach((l, i) => {
    const b = ballOnScreen(camera, aspect, l.pos, l.radius);
    if (!b) return;
    const cell = (v, n) => Math.max(0, Math.min(n - 1, Math.floor((v * 0.5 + 0.5) * n)));
    for (let y = cell(b[2], UP); y <= cell(b[3], UP); y++) for (let x = cell(b[0], ACROSS); x <= cell(b[1], ACROSS); x++) out[y * ACROSS + x] |= 1 << i;
  });
  return out;
}
