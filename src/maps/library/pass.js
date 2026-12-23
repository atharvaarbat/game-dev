export default {
  id: 'pass', name: 'Snow Pass', blurb: 'A frozen checkpoint between two mountains.', seed: 63,
  bounds: { x0: -28, x1: 28, z0: -20, z1: 22 },
  start: { x: 22, z: 4 }, look: 'winter',
  weather: { kind: 'snow', start: true, fall: 140, clear: 35 },
  ground: { hills: 1.5, rim: 7 }, grass: { short: 0.35, reeds: 0.35 },
  ponds: [{ x: -14, z: 13.5, r: 4.5 }],
  floors: [{ x: -13, z: -6, w: 16, d: 9 }],
  paths: [{ points: [[27, 4], [16, 5], [8, 2], [2, 2], [-5, 3], [-14, 4], [-27, 5]], width: 2.6 }, { points: [[9, 2.4], [10, 7], [8.6, 14], [9, 20.6]], width: 1.8 }, { points: [[-12, 3.6], [-12, -2]], width: 2.2, style: 'paved' }],
  objects: [
    { type: 'wall', x: 2, z: -9.5, length: 19, turn: 90 }, { type: 'wall', x: 2, z: 12.4, length: 16, turn: 90 }, { type: 'gate', x: 2, z: 2.1, turn: 90 },
    { type: 'tower', x: 5.4, z: -2.6, h: 5.5 }, { type: 'tower', x: 5.4, z: 7.4, h: 4.6 },
    { type: 'hall', x: -13, z: -13.6, w: 15 }, { type: 'house', x: -24.6, z: -5, w: 5, roof: 'thatch' }, { type: 'house', x: 16, z: -4, w: 6, roof: 'thatch' },
    { type: 'campfire', x: -7.6, z: 8 }, { type: 'campfire', x: 12.4, z: 9.6 }, { type: 'woodpile', x: -5, z: 6.4, turn: 90 }, { type: 'woodpile', x: 20, z: -1.4 },
    { type: 'banner', x: -20.4, z: -2.6, color: 'blue' }, { type: 'banner', x: -5.6, z: -2.6, color: 'blue' }, { type: 'banner', x: 3.6, z: -0.6 }, { type: 'banner', x: 3.6, z: 5.2 },
    { type: 'lantern', x: -10.2, z: 0.8 }, { type: 'lantern', x: -14, z: 0.8 }, { type: 'lantern', x: 9.4, z: 4.4 }, { type: 'lantern', x: -20, z: 7.2 }, { type: 'jizo', x: 20.4, z: 7 },
    { type: 'bale', x: -21, z: -3.9 }, { type: 'boat', x: -10.4, z: 18.6, turn: 20 },
    ...[['chest', -7, -8], ['chest', -7, -7], ['crate', -8.1, -7.8], ['crate', -19.4, -8.2], ['crate', -19.3, -7.2], ['jar', -18.2, -8.4], ['crate', 14, 11.4], ['crate', 14.9, 10.6], ['stone', -0.6, -3], ['stone', -0.6, 7], ['jar', 13.6, -0.4]]
      .map(([type, x, z]) => ({ type, x, z, size: type === 'jar' ? 0.7 : 0.8 })),
  ],
  scatter: [
    { type: 'tree', count: 20, area: 'edge', gap: 1.2, kind: 'pine', h: [5.5, 8.5] },
    { type: 'tree', count: 9, gap: 1.6, kind: ['pine', 'pine', 'dead'], h: [4.5, 7] },
    { type: 'rock', count: 20, gap: 0.6, r: [0.5, 1.5] },
  ],
  exits: [{ x: 25.6, z: 4, turn: 90, to: 'village' }, { x: -25.6, z: 5, turn: 90, to: 'lake' }, { x: 9, z: 19.4, turn: 0, to: 'forest' }],
};
