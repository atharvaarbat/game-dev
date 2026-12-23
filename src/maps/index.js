import { generateMap, parseRandomId } from './generate.js';
import forest from './library/forest.js';
import graves from './library/graves.js';
import lake from './library/lake.js';
import pass from './library/pass.js';
import temple from './library/temple.js';
import village from './library/village.js';
import paperRoom from './story/paper-room.js';
import rivertown from './story/rivertown.js';

/** Hand-made maps, in menu order. Add a file to library/ and list it here. */
export const LIBRARY = [temple, village, graves, pass, lake, forest];

/** Places that belong to the story. They have no gates and are not in the menu. */
export const STORY_MAPS = [rivertown, paperRoom];

const KEY = 'ascii-ronin-maps';
/** Maps saved from the in-game editor, kept in this browser. */
export const savedMaps = () => {
  try { return Object.values(JSON.parse(localStorage.getItem(KEY)) ?? {}); } catch { return []; }
};
const store = (maps) => localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(maps.map((m) => [m.id, m]))));
export const saveMap = (map) => store([...savedMaps().filter((m) => m.id !== map.id), map]);
export const deleteMap = (id) => store(savedMaps().filter((m) => m.id !== id));

/** Find a map by id: hand-made, generated ("random-village-12") or saved. */
export function findMap(id) {
  const random = parseRandomId(id);
  if (random) return generateMap(random.theme, random.seed);
  return [...LIBRARY, ...STORY_MAPS].find((m) => m.id === id) ?? savedMaps().find((m) => m.id === id) ?? null;
}
