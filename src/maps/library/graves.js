const row = (x, z, n, step = 1.7) => Array.from({ length: n }, (_, i) => ({ type: 'grave', x: x + i * step, z: z + ((i * 7) % 3) * 0.12, turn: ((i * 37) % 13) - 6 }));

export default {
  id: 'graves', name: 'Forgotten Graves', blurb: 'Leaning headstones in thick mist, deep in the bamboo.', seed: 44,
  bounds: { x0: -25, x1: 25, z0: -22, z1: 24 },
  start: { x: -20, z: 8 }, look: 'haunted',
  weather: { kind: 'none' },
  ground: { hills: 1.3 }, grass: { short: 1.2, reeds: 0.8 },
  ponds: [{ x: 14, z: 13, r: 3.6 }],
  paths: [
    { points: [[-24, 8], [-15, 7], [-6, 9], [0, 6], [1, -2], [0, -9]], width: 1.8 },
    { points: [[0, 4], [9, 2], [16, 3], [19, -4], [18, -11]], width: 1.5 },
    { points: [[-14, 7], [-14, -3]], width: 1.4 },
  ],
  objects: [
    { type: 'shrine', x: 0, z: -13.5 }, { type: 'torii', x: 0.9, z: -5.4 }, { type: 'torii', x: -18, z: 7.4, turn: 90 },
    { type: 'pagoda', x: 18, z: -16.5, floors: 2 },
    ...row(-11, 2, 5), ...row(-11, -0.6, 5), ...row(-11, -3.2, 5), ...row(-11, -6, 4), ...row(4.4, -2.4, 6), ...row(4.4, -5, 6), ...row(5.2, -7.6, 4), ...row(-20.5, 0, 3), ...row(-20.5, -2.6, 3),
    { type: 'jizo', x: -13, z: 9.4 }, { type: 'jizo', x: -12.2, z: 9.5 }, { type: 'jizo', x: -11.4, z: 9.5 }, { type: 'jizo', x: -10.6, z: 9.6 }, { type: 'jizo', x: 12.6, z: 5.3 },
    { type: 'lantern', x: -2.4, z: -8.8 }, { type: 'lantern', x: 2.6, z: -8.8 }, { type: 'lantern', x: -4.4, z: 11.2 }, { type: 'lantern', x: 13.6, z: 0.6 }, { type: 'lantern', x: -16, z: -4 }, { type: 'lantern', x: 15, z: -11 },
    { type: 'wall', x: -8, z: -9.6, length: 10 }, { type: 'wall', x: 9.2, z: -10.4, length: 8 },
    { type: 'well', x: -18.6, z: 13 }, { type: 'tree', x: -4, z: -1.6, kind: 'dead', h: 6.5 }, { type: 'tree', x: 9.6, z: 8.4, kind: 'dead', h: 7 }, { type: 'tree', x: 18, z: 14.5, kind: 'willow', h: 6 },
    { type: 'incense', x: 3.9, z: -9.6 }, { type: 'signpost', x: -20.4, z: 5.2, turn: 80 }, { type: 'log', x: 7.4, z: 6.4, turn: 35 }, { type: 'barrel', x: -20.4, z: 14.4 },
    { type: 'jar', x: -1.6, z: -9.9, size: 0.55 }, { type: 'jar', x: 1.7, z: -9.9, size: 0.6 }, { type: 'jar', x: -9.8, z: 10, size: 0.5 }, { type: 'stone', x: 6.6, z: 0.2, size: 0.6 }, { type: 'stone', x: -15.6, z: 1.2, size: 0.55 },
  ],
  scatter: [
    { type: 'tree', count: 7, gap: 1.6, kind: 'dead', h: [4.5, 7] },
    { type: 'bamboo', count: 150, area: 'edge', gap: 0.1, h: [6, 9] },
    { type: 'bamboo', count: 46, area: [-24, 14, 6, 24], gap: 0.35, h: [6, 9] },
    { type: 'fern', count: 34, gap: 0.15, r: [0.5, 0.9] }, { type: 'stump', count: 4, gap: 0.6 }, { type: 'bush', count: 9, gap: 0.5, r: [0.4, 0.7] },
    { type: 'rock', count: 10, gap: 0.7, r: [0.4, 1.1] },
  ],
  exits: [{ x: -22.6, z: 7.8, turn: 90, to: 'temple' }],
};
