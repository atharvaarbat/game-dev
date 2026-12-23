export default {
  id: 'lake', name: 'Maple Lake', blurb: 'An island shrine at dawn, ringed by autumn trees.', seed: 88,
  bounds: { x0: -30, x1: 30, z0: -26, z1: 28 },
  start: { x: -24, z: 3 }, look: { base: 'dawn', palette: { leaf: [0.62, 0.36, 0.16], bamboo: [0.48, 0.46, 0.24] } },
  weather: { kind: 'none' },
  ground: { hills: 1.1 }, grass: { short: 1, reeds: 1 },
  // One ring of water around the shrine's island. The small ponds inside it are home to koi.
  rivers: [{ still: true, width: 8.6, points: Array.from({ length: 13 }, (_, i) => [Math.cos((i / 6) * Math.PI) * 10.2, 1 + Math.sin((i / 6) * Math.PI) * 10.2]) }],
  ponds: [{ x: 0, z: 11.2, r: 4.2, koi: true }, { x: 9.6, z: 4.6, r: 4.2, koi: true }, { x: 3.6, z: -8.6, r: 4.2 }, { x: -7, z: 8.4, r: 4.2 }],
  paths: [
    { points: [[-29, 3], [-22, 4], [-19, -1]], width: 2 }, { points: [[-19, -1], [-17.6, -1]], width: 2 },
    { points: [[-20, 3], [-19, 13], [-10, 19.5], [4, 21.5], [16, 17], [21.5, 5], [20, -8], [10, -15.5], [-6, -18], [-17, -12], [-19, -2]], width: 1.8 },
    { points: [[21, 3], [29, 2]], width: 2 },
  ],
  objects: [
    { type: 'bridge', x: -10.6, z: -1, length: 13.6, rise: 1.0 },
    { type: 'shrine', x: 0.6, z: 1 }, { type: 'torii', x: -18.9, z: -1, turn: 90, lantern: true },
    { type: 'lantern', x: -2.8, z: 1.6 }, { type: 'lantern', x: -2.8, z: -2 },
    { type: 'boat', x: 13, z: 5.5, turn: 60 }, { type: 'boat', x: 1, z: 13.5, turn: 15 },
    { type: 'house', x: 13, z: -20.6, w: 7, roof: 'thatch' }, { type: 'stall', x: -25.6, z: 7.4 }, { type: 'campfire', x: 18, z: 21 }, { type: 'woodpile', x: 21, z: 19.6, turn: 40 },
    { type: 'lantern', x: -21.6, z: 14 }, { type: 'lantern', x: 5, z: 23.6 }, { type: 'lantern', x: 24, z: 6 }, { type: 'lantern', x: 17.6, z: -13 }, { type: 'lantern', x: -8, z: -20.4 }, { type: 'lantern', x: -16.6, z: 1.4 },
    { type: 'jizo', x: -21.4, z: -9.6 }, { type: 'jizo', x: -21.4, z: -8.6 },
    { type: 'pier', x: -3.4, z: 14.8, length: 5, turn: 90 }, { type: 'barrel', x: 8.6, z: -20.2 }, { type: 'garden', x: 21.4, z: -20, w: 4.4, d: 3.2 }, { type: 'laundry', x: 13, z: -25 },
    { type: 'signpost', x: -23.6, z: 1.6, turn: 30 }, { type: 'log', x: 14.8, z: 22.4, turn: 30 }, { type: 'stump', x: 22.8, z: 18 }, { type: 'cart', x: -28.2, z: 11.4, turn: 60 },
    { type: 'crate', x: -23, z: 8 }, { type: 'jar', x: -27.8, z: 6.6, size: 0.7 }, { type: 'crate', x: 17.6, z: -18.6 }, { type: 'crate', x: 20.4, z: 22.2 }, { type: 'jar', x: 8.8, z: -18.4, size: 0.7 },
  ],
  scatter: [
    { type: 'tree', count: 16, area: 'edge', gap: 1.0, kind: ['maple', 'maple', 'sakura', 'pine'], h: [6, 8] },
    { type: 'tree', count: 10, gap: 1.5, kind: ['maple', 'maple', 'willow'], h: [5, 7] },
    { type: 'bush', count: 14, gap: 0.6, r: [0.4, 0.8], flower: ['none', 'red', 'gold', 'white'] }, { type: 'fern', count: 14, gap: 0.3, r: [0.5, 0.8] }, { type: 'log', count: 3, gap: 0.8 },
    { type: 'rock', count: 22, gap: 0.5, r: [0.4, 1.2] },
  ],
  exits: [{ x: -27.6, z: 3.2, turn: 90, to: 'village' }, { x: 27.6, z: 2.2, turn: 90, to: 'pass' }],
};
