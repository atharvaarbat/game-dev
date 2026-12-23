/** Place things as the high camera sees them: `r` metres to the right, `a` metres away up the slope. */
const at = (r, a) => ({ x: Math.round((r - a) * 70.71) / 100, z: Math.round((-r - a) * 70.71) / 100 });
const xz = (r, a) => { const p = at(r, a); return [p.x, p.z]; };

export default {
  id: 'forest', name: 'Forest Mountain', blurb: 'A sunlit clearing on a steep slope, deep in old pines.', seed: 21,
  bounds: { x0: -30, x1: 30, z0: -28, z1: 28 },
  start: at(1.5, -0.5),
  view: { pitch: 21, distance: 40 },
  look: {
    base: 'forest',
    // The first gap lights the clearing. The others are the beams that fall between the trees.
    beams: [
      { ...at(-1, -0.2), w: 33, d: 12, turn: 45, haze: 0 },
      { ...at(-3.5, 7), w: 5, d: 15, turn: 45, haze: 1 },
      { ...at(6.4, 7.4), w: 3.1, d: 15, turn: 45, haze: 0.95 },
      { ...at(-13.6, 6), w: 3.4, d: 14, turn: 45, haze: 0.85 },
    ],
  },
  weather: { kind: 'none' },
  // Uphill is away from the high camera. The clearing sits on a gentler shelf.
  ground: { hills: 0.5, slope: { turn: 225, rise: 0.5, tilt: -0.2, shelf: [-5.5, 6], shelfRise: 0.07 } },
  grass: { short: 2.2, reeds: 0.55 },
  paths: [{ points: [[-28, 16], [-22, 13], xz(-17, 1), xz(-9, 1.4)], width: 1.1 }],
  clear: [{ ...at(-5, 0), w: 40, d: 11.5, turn: 45 }, { ...at(1, -10.2), w: 24, d: 9.5, turn: 45 }],
  objects: [
    { type: 'tree', kind: 'fir', h: 11, ...at(-9.6, -8) }, { type: 'tree', kind: 'fir', h: 9, ...at(-13.4, -7.6) },
    // Tips that peep in along the bottom of the picture, short enough to leave the clearing in view.
    ...[[-12.6, -12.4, 8], [-9, -13, 8.6], [-5.4, -11.6, 6.6], [-1.6, -13.2, 7.4], [1.4, -12, 5], [4.2, -13, 7], [7.4, -11.4, 5.6], [10.4, -11.8, 7.8], [13.6, -10.4, 8.6]].map(([r, a, h]) => ({ type: 'tree', kind: 'fir', h, ...at(r, a) })),
    ...[[-11.5, 8], [-7.4, 8.6], [-3.4, 8], [0.6, 8.8], [4.4, 7.8], [8, 8.6], [11.6, 7.9], [-15.4, 8.4]].map(([r, a], i) => ({ type: 'tree', kind: 'fir', h: 5 + (i * 1.3) % 2.4, ...at(r, a) })),
    { type: 'rock', ...at(9.6, 3.6), r: 0.7 }, { type: 'rock', ...at(-12.6, 4.4), r: 0.9 }, { type: 'jizo', ...at(-15.4, 3.4), turn: 45 },
  ],
  scatter: [
    { type: 'tree', count: 165, gap: 0.3, kind: 'fir', h: [6, 9.5] },
    { type: 'tree', count: 50, gap: 0, kind: 'fir', h: [2.6, 4.6] },
    { type: 'fern', count: 46, gap: 0, r: [0.5, 0.9] }, { type: 'log', count: 7, gap: 0.1 }, { type: 'stump', count: 5, gap: 0.2 },
    { type: 'rock', count: 14, gap: 0.3, r: [0.4, 1.1] },
  ],
  woods: { kind: 'fir', h: [6.5, 10], spacing: 3.8, reach: 30 },
  exits: [{ x: -26.6, z: 15.4, turn: 90, to: 'pass' }],
};
