/**
 * Episode 1. A grave field on the slope in the west, a row of tiled roofs down to the market,
 * and the river in the east. The story's own positions are in game/story/episode1.js.
 */
const HOMES = { type: 'house', d: 5, roof: 'tile' };

export default {
  id: 'rivertown', name: 'The Grey River Town', blurb: 'Rain on tiled roofs, and a grave field above them.', seed: 63,
  bounds: { x0: -47, x1: 40, z0: -22, z1: 21 },
  start: { x: -36, z: 0 },
  look: { base: 'night', sun: [0.30, 0.35, 0.49], sky: [0.046, 0.058, 0.098], earth: [0.022, 0.020, 0.024], mist: 1.1, sound: { crickets: 0.10, wind: 0.34, calls: ['night-bird'] } },
  weather: { kind: 'rain', start: true, fall: 1e9, clear: 1e9 },
  ground: { hills: 0.45, slope: { turn: 270, rise: 0.24, shelf: [-300, 24], shelfRise: 0 } },
  grass: { short: 0.9, reeds: 0.45 },
  rivers: [{ points: [[31, -40], [30.5, -18], [31, 0], [31, 14], [29.5, 36]], width: 9.5 }],
  paths: [
    { points: [[-41, 0.5], [-36, 0.2], [-29, -0.8], [-22, 1.4], [-12, 1.6], [0, 1.4], [12, 1.4], [23.5, 1.2]], width: 3 },
    { points: [[-36, 0], [-36.2, -2.6]], width: 1.5 },
    { points: [[-28, -1.2], [-27.6, -4]], width: 1.4 },
    { points: [[2, 12], [12, 12.2], [22, 12]], width: 11.5 },               // the square: trodden earth, mud in this weather
    { points: [[12, 2], [12, 7]], width: 3.6 }, { points: [[21, 10.5], [25.4, 9]], width: 3 }, { points: [[-10, 2], [-11, 10], [-9, 20]], width: 1.8 },
  ],
  objects: [
    // The grave field. Eight stones nobody could write on, and the older ones around them.
    ...Array.from({ length: 8 }, (_, i) => ({ type: 'blankStone', x: -43.2 + i * 1.5, z: -7.4 + (i % 3) * 0.12, h: 0.78 + ((i * 5) % 4) * 0.06, lean: (((i * 7) % 5) - 2) * 0.022 })),
    { type: 'openGrave', x: -36, z: -3.6 },
    ...[[-44, 5], [-42.2, 5.2], [-40.4, 5], [-44, 8], [-42.2, 8.1], [-40.3, 7.8], [-38.4, 8], [-36.4, 7.8], [-34.6, 8.2], [-38.6, 5.2], [-33.4, 5.3], [-31.6, 5.2]].map(([x, z], i) => ({ type: 'grave', x, z, turn: ((i * 37) % 13) - 6 })),
    { type: 'jizo', x: -31.2, z: 1.6 }, { type: 'jizo', x: -30.4, z: 1.7 }, { type: 'lantern', x: -38.8, z: 2.6 }, { type: 'lantern', x: -32.6, z: -4.4 }, { type: 'torii', x: -24.2, z: 1.0, turn: 90 },
    { type: 'hut', x: -27.4, z: -7.6 }, { type: 'woodpile', x: -23.4, z: -7.6, turn: 90 }, { type: 'tree', x: -45, z: -1, kind: 'dead', h: 6.5 }, { type: 'tree', x: -31, z: -11, kind: 'pine', h: 7 },
    // The street. The roofs of the first three houses are the way Suzu runs.
    { type: 'ramp', x: -19.4, z: -4.0, length: 6.4, rise: 3.25 },
    { ...HOMES, x: -12, z: -6.4, w: 7, walk: true }, { ...HOMES, x: -2, z: -6.4, w: 7, walk: true }, { ...HOMES, x: 8, z: -6.4, w: 7, walk: true },
    { type: 'house', x: -17, z: -16, w: 7, roof: 'thatch' }, { ...HOMES, x: -5.5, z: -16.5, w: 8, lit: false }, { type: 'house', x: 6, z: -16.5, w: 7, roof: 'thatch' }, { ...HOMES, x: 18, z: -16, w: 8 },
    { type: 'house', x: -17.5, z: 9, w: 6, roof: 'thatch' }, { type: 'house', x: -3.8, z: 10.6, w: 6, turn: 90, roof: 'tile' }, { type: 'house', x: -16.5, z: 17, w: 7, roof: 'tile', lit: false },
    // The market, shut for the night.
    { type: 'stall', x: 15.6, z: -5.8 }, { type: 'stall', x: 20, z: -5.6 }, { type: 'stall', x: 17.6, z: 4.6, turn: 180 }, { type: 'cart', x: 15.2, z: -2.0, turn: 14 },
    { type: 'barrel', x: 13.2, z: -4.6 }, { type: 'barrel', x: 22.6, z: -4.4 }, { type: 'signpost', x: 9.4, z: 3.4, turn: -12 }, { type: 'well', x: -9.6, z: 5.6 },
    { type: 'lanternLine', x: -7, z: 1.5, length: 7, turn: 90, count: 2 }, { type: 'lanternLine', x: 3.4, z: 1.4, length: 7, turn: 90, count: 2 }, { type: 'lanternLine', x: 22.6, z: 0.4, length: 7, turn: 90, count: 2 },
    // The river: a jetty, three moored boats, and the steps where the washing is done.
    { type: 'pier', x: 26.6, z: -9.6, length: 5 }, { type: 'boat', x: 29.4, z: -7.2, turn: 90, afloat: true }, { type: 'boat', x: 29.2, z: -2.2, turn: 90, afloat: true }, { type: 'boat', x: 29.0, z: 2.8, turn: 90, afloat: true }, { type: 'boat', x: 33.4, z: -12, turn: 74, afloat: true },
    { type: 'riverSteps', x: 26.6, z: 8.2 }, { type: 'quay', x: 23.6, z: 14.6, length: 5 },
    // The square.
    { type: 'stand', x: 12, z: 6.6 }, { type: 'lantern', x: 8.2, z: 6.6 }, { type: 'lantern', x: 15.8, z: 6.6 }, { type: 'lantern', x: 3, z: 18.4 }, { type: 'lantern', x: 21, z: 18.2 }, { type: 'lantern', x: 22.4, z: 6.4 },
    { type: 'fence', x: 7.5, z: 19.4, length: 7, style: 'plain' }, { type: 'fence', x: 15.5, z: 19.4, length: 7, style: 'plain' }, { type: 'banner', x: 1.6, z: 6.8 },
    ...[['crate', 23.4, -3.2], ['crate', 24.2, -3.6], ['jar', 18.2, -3.8], ['jar', 11.8, -2.2], ['crate', -6.8, -2.6], ['jar', 2.8, -2.8], ['jar', 3.4, -2.4], ['crate', 14.4, 4.9], ['jar', -20.6, 6.6]].map(([type, x, z]) => ({ type, x, z, size: type === 'jar' ? 0.62 : 0.75 })),
  ],
  clear: [{ x: -37, z: -4.5, w: 16, d: 9 }, { x: -27, z: -3, w: 9, d: 9 }, { x: 12, z: 12, w: 22, d: 14 }, { x: 26, z: 8, w: 7, d: 16 }, { x: -19, z: -4, w: 9, d: 4 }, { x: 18, z: -1, w: 16, d: 8 }],
  scatter: [
    { type: 'tree', count: 16, area: 'edge', gap: 1.2, kind: ['pine', 'maple', 'dead'], h: [5.5, 8] },
    { type: 'tree', count: 4, area: [-46, 10, -28, 20], gap: 1.4, kind: ['dead', 'pine'], h: [5, 7] },
    { type: 'tree', count: 3, area: [23, 15, 27, 20], gap: 1, kind: 'willow', h: [5, 6] },
    { type: 'bamboo', count: 60, area: [-47, -22, -30, -12], gap: 0.25, h: [6, 8.5] },
    { type: 'bush', count: 14, gap: 0.5, r: [0.4, 0.8] }, { type: 'rock', count: 12, gap: 0.6, r: [0.4, 1] }, { type: 'fern', count: 18, area: [-47, -14, -24, 20], gap: 0.2, r: [0.5, 0.9] },
    { type: 'tree', count: 5, area: [36, -20, 40, 20], gap: 0.8, kind: ['willow', 'pine'], h: [5, 7] },
  ],
};
