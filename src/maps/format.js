import { CATALOG } from './catalog.js';
import { plot } from './geometry.js';

/**
 * A map is plain data, so it can be written by hand, generated, edited in the game,
 * or loaded from JSON. Metres throughout; the camera looks along -x -z, so +x runs
 * down-right and +z down-left on screen. Buildings face +z, and `turn` is in degrees.
 *
 * {
 *   id, name, blurb, seed,
 *   bounds: { x0, x1, z0, z1 },            playable area
 *   start: { x, z },
 *   look: { ... },                          light and colors, see LOOKS
 *   weather: { kind: 'rain' | 'snow' | 'none', start: true, fall: 75, clear: 80 },
 *   ground: { hills, scale, rim },          bumpiness, and slopes past the edge
 *                                           slope: { turn, rise, tilt, shelf, shelfRise } for a mountainside
 *   view: { pitch, distance },              high camera, if this map needs its own
 *   ponds: [{ x, z, r, koi }],
 *   rivers: [{ points, width, still }],     still: a lake shaped by a line, with no current
 *   floors: [{ x, z, w, d }],               paved areas
 *   paths: [{ points, width, style: 'dirt' | 'stones' | 'paved' }],
 *   grass: { short, reeds },                0..1 densities; reeds is the tall grass that can be cut
 *   objects: [{ type, x, z, turn, ...options }],
 *   scatter: [{ type, count, area, gap, ...options }],
 *   clear: [{ x, z, w, d, turn }],          areas that scatter and woods keep out of
 *   woods: { kind, h, spacing, reach },     forest past the edge, for looks only
 *   exits: [{ x, z, turn, to }],            gates to other maps
 * }
 *
 * `scatter` fills an area with copies that avoid everything already placed. `area` is
 * 'edge', [x0, z0, x1, z1], { x, z, r }, or left out for the whole map. Options may be
 * [min, max] for a random number or ['a', 'b'] for a random pick.
 */

/**
 * sun / dir: main light and where it comes from. sky / earth: ambient from above and below.
 * paper: 0 draws glyphs on black, 1 on the scene's own color; daylight needs it near 1.
 * beams: gaps in a forest roof, [{ x, z, w, d, turn, haze }]. With any, the sun only reaches the ground
 *   there, and `haze` shows the slanted beam above it. The first is the main clearing, whose light
 *   bounces onto the trees around it. beamColors: what lit air adds, in the middle and at the rim.
 * paint: exact colors the painted style may use, as '#rrggbb'.
 * photo: which photographed sky hangs over it, 'day', 'dusk' or 'rain' (textures.js). It takes on the color of `sky`.
 * exposure: how bright the picture is developed. bloom: strength of the glow round bright things, 0.16 unless given.
 * plants: tint of all scanned plants, [1, 1, 1] unless given.
 * hills: trees on the country beyond the map, as kinds of tree, or false for bare hills.
 * lamps: strength of lanterns and windows, which fade against the sun.
 */
export const LOOKS = {
  night: {
    sun: [0.216, 0.252, 0.36], dir: [-0.42, 0.78, 0.46], sky: [0.034, 0.044, 0.080], earth: [0.016, 0.014, 0.018],
    mist: 1, snow: 0, paper: 0, lamps: 1, ground: [0.19, 0.22, 0.21], dirt: [0.38, 0.31, 0.25],
    blades: [[0.20, 0.27, 0.22], [0.42, 0.44, 0.34]], ripe: [0.95, 0.72, 0.42], palette: {},
  },
  day: {
    sun: [1.55, 1.42, 1.18], dir: [-0.40, 0.76, 0.52], sky: [0.200, 0.265, 0.370], earth: [0.095, 0.090, 0.070],
    mist: 0.2, paper: 1, lamps: 0.22, ground: [0.17, 0.30, 0.10], dirt: [0.52, 0.41, 0.28],
    blades: [[0.17, 0.33, 0.10], [0.42, 0.52, 0.18]], ripe: [0.92, 0.78, 0.40],
  },
  dusk: {
    photo: 'dusk', exposure: 1.1,
    sun: [1.85, 1.02, 0.50], dir: [-0.50, 0.50, 0.64], sky: [0.130, 0.150, 0.265], earth: [0.070, 0.055, 0.050],
    mist: 0.35, paper: 0.92, lamps: 0.8, ground: [0.17, 0.25, 0.10], dirt: [0.46, 0.34, 0.24],
    blades: [[0.20, 0.30, 0.12], [0.48, 0.47, 0.20]],
  },
  dawn: {
    photo: 'dusk',
    sun: [1.30, 0.94, 0.74], dir: [0.55, 0.52, 0.66], sky: [0.130, 0.170, 0.260], earth: [0.060, 0.055, 0.052],
    mist: 0.5, paper: 0.92, lamps: 0.6, ground: [0.24, 0.26, 0.13], dirt: [0.44, 0.35, 0.25],
    blades: [[0.30, 0.32, 0.14], [0.62, 0.46, 0.20]],
  },
  haunted: {
    photo: 'rain',
    sun: [0.30, 0.52, 0.45], dir: [-0.30, 0.80, 0.52], sky: [0.044, 0.082, 0.088], earth: [0.020, 0.030, 0.027],
    plants: [0.72, 0.95, 0.82], mist: 2.2, ground: [0.15, 0.19, 0.16], dirt: [0.33, 0.32, 0.28], blades: [[0.15, 0.24, 0.18], [0.33, 0.38, 0.28]], ripe: [0.7, 0.75, 0.6],
  },
  // Colors measured from references/Forest Mountain.png.
  forest: {
    sun: [2.7, 2.35, 0.72], dir: [-0.42, 0.70, 0.62], sky: [0.022, 0.112, 0.098], earth: [0.010, 0.050, 0.048],
    mist: 0.12, paper: 0.95, lamps: 0.6, ground: [0.20, 0.27, 0.10], dirt: [0.27, 0.25, 0.13],
    blades: [[0.22, 0.29, 0.10], [0.40, 0.42, 0.15]], ripe: [0.50, 0.56, 0.36],
    exposure: 0.85, plants: [1.10, 1.12, 0.72],
    beamColors: [[0.185, 0.215, 0.080], [0.070, 0.195, 0.070]],
    paint: ['#050f13', '#08181b', '#0b1f1d', '#0c2826', '#12332b', '#194231', '#19492c', '#264c36', '#2c452b', '#364d2e', '#346150', '#3b6334', '#445e38',
      '#5a6f34', '#578037', '#657937', '#677d5a', '#758b36', '#6c923a', '#929937', '#9ea538', '#92aa40', '#c1b248', '#c5be49', '#d6bf5d', '#e4d564', '#ebd489', '#fef2b3'],
  },
  winter: {
    photo: 'rain',
    sun: [0.30, 0.38, 0.56], dir: [-0.42, 0.72, 0.55], sky: [0.055, 0.070, 0.115], earth: [0.040, 0.046, 0.062],
    plants: [1.25, 1.15, 1.02], mist: 0.6, snow: 1, paper: 0.3, ground: [0.62, 0.68, 0.80], dirt: [0.40, 0.42, 0.48], blades: [[0.44, 0.44, 0.40], [0.66, 0.62, 0.52]], ripe: [0.8, 0.75, 0.62],
  },
};

/** Fill in defaults and check the parts that would otherwise fail deep in a builder. */
export function normalizeMap(map) {
  const look = typeof map.look === 'string' ? { base: map.look } : map.look ?? {};
  const base = look.base ?? 'night';
  if (!LOOKS[base]) throw new Error(`Map "${map.id}": unknown look "${base}"`);
  const def = {
    name: map.id, blurb: '', seed: 1, start: { x: 0, z: 0 }, ponds: [], rivers: [], floors: [], paths: [], objects: [], scatter: [], exits: [],
    ...map,
    clear: (map.clear ?? []).map((c) => plot(c.x, c.z, c.w, c.d, c.turn)),
    bounds: { x0: -30, x1: 30, z0: -30, z1: 30, ...map.bounds },
    ground: { hills: 0.8, scale: 1, rim: 0, ...map.ground },
    grass: { short: 1, reeds: 1, ...map.grass },
    weather: { kind: 'rain', start: false, fall: 75, clear: 80, ...map.weather },
    look: { beams: [], ...LOOKS.night, ...LOOKS[base], base, ...look },
  };
  for (const o of [...def.objects, ...def.scatter]) {
    if (!Object.hasOwn(CATALOG, o.type)) throw new Error(`Map "${map.id}": unknown object type "${o.type}"`);
  }
  for (const o of def.objects) {
    if (!Number.isFinite(o.x) || !Number.isFinite(o.z)) throw new Error(`Map "${map.id}": ${o.type} needs numeric x and z`);
  }
  return def;
}
