/** Far away: where the Regent's executioner lives. Only ever seen in a cutscene. */
export default {
  id: 'paper-room', name: 'A Room of White Paper', blurb: 'Somewhere far from the river.', seed: 8,
  bounds: { x0: -12, x1: 12, z0: -12, z1: 12 }, start: { x: 0, z: 1.5 },
  look: { base: 'night', hills: false, mist: 0.1, sun: [0.06, 0.07, 0.10], sky: [0.030, 0.032, 0.042], earth: [0.030, 0.022, 0.016], sound: { crickets: 0.12, wind: 0.10, calls: [] } },
  weather: { kind: 'none' }, ground: { hills: 0 }, grass: { short: 0, reeds: 0 },
  objects: [{ type: 'paperRoom', x: 0, z: 0 }],
};
