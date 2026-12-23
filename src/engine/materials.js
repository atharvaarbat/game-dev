// Every material owns a character set (15 at most). At startup the glyphs are rendered,
// their ink is measured, and each cell of the image picks the closest one by density and
// by shape. `edges` materials also get | / - \ outlines where the geometry has a silhouette.
// Full-width bars (- = _) and short letters (x o c) line up into stripes on flat areas,
// so floors use glyphs that fill the height of the cell.

const defs = [
  ['VOID', '.', false],
  ['GRASS', '.,\'`"^/\\|vyYVW', false],
  ['PAVING', '.,\':;/\\+()XZ0%#', false],
  ['STONE', '.,:;/\\!i[]IH%N#', true],
  ['WOOD', '.:!|/\\il1tTfFE', true],
  ['ROOF', '.,-~^/\\nvumMW', true],
  ['PLASTER', '.,:;/\\![]I+HN', true],
  ['PAPER', ':+ocO0GH#', false],
  ['FOLIAGE', '.,\':*/\\o%c&8@', false],
  ['WATER', '.,-~^\'/\\<>', false],
  ['CLOTH', '.,:/\\|xsSzZN%#', false],
  ['STRAW', '.:/\\|cCO%08', false],
  ['METAL', '.:/\\|xXH#N', false],
  ['FIRE', '.\'^*xX%#', false],
  ['SKIN', '.:/\\coeEB', false],
  ['BAMBOO', '.:|!/\\lI[]H', false],
  ['LACQUER', '.:;|/\\tT7YFE', true],
  ['RAIN', '.\',|', false],
  ['SNOW', '.,\':;/\\()%08&#', false],
  ['DIRT', '.,\':;`/\\(%&', false],
  ['SKY', '.,\'`:;!/\\()', false],
  ['THATCH', '.\'/|\\!lIWM#', false],
  ['MASONRY', '.,:;/\\!i[]IH%N#', true],      // stone laid in courses, with joints
  ['PLANKS', '.:!|/\\il1tTfFE', true],        // boards side by side
  ['BARK', '.:;!|/\\(){}iY%', true],
  ['CERAMIC', '.:/\\ocCO08', false],
];

export const MATERIALS = defs.map(([name, chars, edges], id) => ({ id, name, chars, edges }));
/** @type {Record<string, number>} */
export const MAT = Object.fromEntries(MATERIALS.map((m) => [m.name, m.id]));

/** Broad family of a material, for how it sounds when hit or walked on. */
export function family(mat) {
  if ([MAT.WOOD, MAT.PLANKS, MAT.BARK, MAT.LACQUER, MAT.BAMBOO, MAT.FOLIAGE, MAT.PLASTER, MAT.PAPER].includes(mat)) return 'wood';
  if (mat === MAT.CLOTH || mat === MAT.THATCH) return 'soft';
  return mat === MAT.METAL ? 'metal' : 'stone';
}
