import { MATERIALS } from './materials.js';

/** Glyph columns per material, blank included. Edge glyphs follow in the atlas. */
export const MAX_GLYPHS = 16;
export const EDGE_GLYPHS = ['|', '/', '-', '\\'];
export const ATLAS_COLS = MAX_GLYPHS + EDGE_GLYPHS.length;
export const ZONE_COLS = 2, ZONE_ROWS = 3;

const FONT = '"Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace';

/**
 * Describe a character set for matching. `measure(ch)` returns the ink in each of the
 * 2x3 zones of the cell, top left first. Result is sorted by density and starts blank:
 * `rank` is the density step from 0 to 1, `shape` how far each zone is above or below
 * the glyph's own average (0 everywhere means the ink is spread evenly).
 */
export function describeGlyphs(chars, measure) {
  const mean = (z) => z.reduce((a, b) => a + b, 0) / z.length;
  const inked = [...new Set(chars)].filter((ch) => ch !== ' ')
    .map((ch) => ({ ch, zones: measure(ch) }))
    .sort((a, b) => mean(a.zones) - mean(b.zones));
  return [
    { ch: ' ', rank: 0, shape: Array(ZONE_COLS * ZONE_ROWS).fill(0) },
    ...inked.map(({ ch, zones }, i) => {
      const m = mean(zones) || 1;
      return { ch, rank: (i + 1) / inked.length, shape: zones.map((z) => Math.min(1.5, z / m - 1)) };
    }),
  ];
}

/** Rasterize one texture atlas: a row per material, a column per glyph, then edges. */
export function createAtlas(gl, cellW, cellH) {
  const canvas = document.createElement('canvas');
  canvas.width = cellW * ATLAS_COLS;
  canvas.height = cellH * MATERIALS.length;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Stretch the font so capitals fill the cell in both directions: rows then sit close
  // together and flat areas read as a surface instead of ruled lines.
  const size = cellH * 2;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  const advance = ctx.measureText('M').width, cap = ctx.measureText('H').actualBoundingBoxAscent || size * 0.7;
  const sx = (cellW * 1.04) / advance, sy = (cellH * 0.84) / cap;

  const draw = (ch, x, y) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cellW, cellH);
    ctx.clip();
    ctx.translate(x + cellW / 2, y + cellH * 0.9);
    ctx.scale(sx, sy);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  };

  const cache = new Map();
  const measure = (ch) => {
    if (!cache.has(ch)) {
      ctx.clearRect(0, 0, cellW, cellH);
      draw(ch, 0, 0);
      const { data } = ctx.getImageData(0, 0, cellW, cellH);
      const ink = Array(ZONE_COLS * ZONE_ROWS).fill(0), area = [...ink];
      for (let y = 0; y < cellH; y++)
        for (let x = 0; x < cellW; x++) {
          const z = Math.floor(((y + 0.5) / cellH) * ZONE_ROWS) * ZONE_COLS + Math.floor(((x + 0.5) / cellW) * ZONE_COLS);
          ink[z] += data[(y * cellW + x) * 4 + 3] / 255;
          area[z]++;
        }
      cache.set(ch, ink.map((v, i) => v / area[i]));
    }
    return cache.get(ch);
  };
  const sets = MATERIALS.map((m) => describeGlyphs(m.chars, measure));

  // Two texels per glyph: shape zones 0-2 + rank, then shape zones 3-5 + glyph count.
  const table = new Float32Array(MAX_GLYPHS * 2 * MATERIALS.length * 4);
  sets.forEach((set, row) => set.forEach(({ rank, shape }, col) =>
    table.set([...shape.slice(0, 3), rank, ...shape.slice(3), set.length], (row * MAX_GLYPHS + col) * 8)));

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  sets.forEach((set, row) => {
    set.forEach(({ ch }, col) => draw(ch, col * cellW, row * cellH));
    EDGE_GLYPHS.forEach((ch, i) => draw(ch, (MAX_GLYPHS + i) * cellW, row * cellH));
  });

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const shapes = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shapes);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAX_GLYPHS * 2, MATERIALS.length, 0, gl.RGBA, gl.FLOAT, table);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const dispose = () => { gl.deleteTexture(texture); gl.deleteTexture(shapes); };
  return { texture, shapes, sets, dispose };
}
