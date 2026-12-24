import { mul } from './math.js';

export const SHADOW_SLOTS = 4;          // lights that cast shadows at once
export const FACES = 6;
const NEAR = 0.1;
const MOVED = 0.05;                     // metres a light drifts before its cached map is redrawn
const FADE = 0.35;                      // seconds for a shadow to fade in or out

// Cube faces as right / up / forward, laid side by side in one atlas row per light.
// The shader holds the same table. The upward face is never drawn: nothing there matters.
export const CUBE = [
  { r: [0, 0, 1], u: [0, 1, 0], f: [1, 0, 0] }, { r: [0, 0, -1], u: [0, 1, 0], f: [-1, 0, 0] },
  { r: [-1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] }, { r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1] },
  { r: [1, 0, 0], u: [0, 0, 1], f: [0, 1, 0] }, { r: [-1, 0, 0], u: [0, 0, 1], f: [0, -1, 0] },
];
const UP = 4;
/** Slightly wider than 90 degrees, so filtering never reads past a tile's edge. */
export const FACE_SCALE = 0.98;

export function faceMatrix(pos, face, far) {
  const { r, u, f } = CUBE[face], dot = (a) => a[0] * pos[0] + a[1] * pos[1] + a[2] * pos[2];
  const view = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r), -dot(u), dot(f), 1];
  const proj = [FACE_SCALE, 0, 0, 0, 0, FACE_SCALE, 0, 0, 0, 0, (far + NEAR) / (NEAR - far), -1, 0, 0, (2 * far * NEAR) / (NEAR - far), 0];
  return mul(proj, view);
}

/** Decides which lights own a shadow slot, and which cached maps need redrawing. */
export class LightShadows {
  constructor() { this.slots = Array(SHADOW_SLOTS).fill(null); }

  /** Lights are { id, pos, radius, color }. Brightest at the hero wins. */
  assign(lights, hero, dt) {
    const score = (l) => {
      const d = Math.hypot(...l.pos.map((v, i) => v - hero[i]));
      return d > l.radius + 2 ? 0 : Math.max(...l.color) / (1 + d * d * 0.15);
    };
    const wanted = lights.filter((l) => l.id && score(l) > 0.02).sort((a, b) => score(b) - score(a)).slice(0, SHADOW_SLOTS);
    this.slots.forEach((s, i) => {
      if (!s) return;
      const light = lights.find((l) => l.id === s.id);
      const keep = wanted.some((l) => l.id === s.id);
      if (light) s.power = score(light);
      if (s.ready) s.weight = Math.max(0, Math.min(1, s.weight + (keep ? dt : -dt) / FADE));
      if (!light || (!keep && s.weight <= 0)) { this.slots[i] = null; return; }
      if (Math.hypot(...light.pos.map((v, k) => v - s.pos[k])) > MOVED) s.next = light.pos;
    });
    for (const l of wanted) {
      if (this.slots.some((s) => s?.id === l.id)) continue;
      const free = this.slots.indexOf(null);
      if (free < 0) break;
      this.slots[free] = { id: l.id, pos: [...l.pos], next: l.pos, radius: l.radius, power: score(l), weight: 0, ready: false, age: 0 };
    }
  }

  /** At most `n` slots to redraw this frame, longest-waiting first. Updates their position. */
  stale(n) {
    const due = this.slots.map((s, i) => ({ s, i })).filter(({ s }) => s?.next).sort((a, b) => b.s.age - a.s.age);
    for (const { s } of due) s.age++;
    return due.slice(0, n).map(({ s, i }) => {
      s.pos = [...s.next];
      s.next = null;
      s.age = 0;
      s.ready = true;
      return i;
    });
  }

  /** Faces of slot `i` as { face, matrix }. */
  faces(i) {
    const s = this.slots[i];
    return CUBE.flatMap((_, face) => (face === UP ? [] : [{ face, matrix: faceMatrix(s.pos, face, s.radius) }]));
  }
}
