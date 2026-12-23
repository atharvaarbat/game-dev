import { TOMA } from '../samurai.js';

/**
 * Everyone in the story. A figure is plain data plus functions that model its parts:
 *
 *   id, name, role, about
 *   scale      size of the whole person, head: size of the head on top of that
 *   parts      { torso, head, lids, thigh, shin, ... } each (meshBuilder, side) => void, in standing position.
 *              upperArm, foreArm, fist, palm, foot and sode are built for both sides. Leave out what they lack.
 *   cloth      moving clothes, made with skirt() and strip() from garments.js
 *   weapon     { kind: 'sword' | 'held' | 'bow', two: both hands, carry: matrix on the torso when put away,
 *                left: 'mirror' | 'hang' for a second one in the left hand, reach, grip }
 *   rest       how they like to stand, as pose fields from moves.js; `hold` 0..1 is how much stays while walking
 *   gait       { stride, stoop, sway }
 *   dangles    { mesh: [pivot, angle, length] } things swinging from the belt
 *   gear       [{ mesh, on: 'torso' | 'head' | 'foreL' | 'holdL' ..., at: matrix, when: 'drawn' | 'stowed' }]
 *   moves      their own versions of moves, or new ones; signature: { label: move } lists the special ones
 *   rope       (meshBuilder, state) => void for strings and chains, drawn anew each frame
 *
 * Figures are loaded when first needed, since each one takes a moment to build.
 */
const town = () => import('./townsfolk.js');
export const CAST = [
  { group: 'The travellers', people: { toma: async () => TOMA, suzu: async () => (await import('./suzu.js')).default, banzo: async () => (await import('./banzo.js')).default, chiyo: async () => (await import('./chiyo.js')).default, fumi: async () => (await import('./fumi.js')).default } },
  { group: 'The Regent and his people', people: { mumei: async () => (await import('./mumei.js')).default, shigemori: async () => (await import('./shigemori.js')).default, kanbei: async () => (await import('./kanbei.js')).default } },
  { group: 'The hunters', people: { daihachi: async () => (await import('./daihachi.js')).default, aya: async () => (await import('./tides.js')).AYA, maya: async () => (await import('./tides.js')).MAYA, tsubaki: async () => (await import('./tsubaki.js')).default, ogata: async () => (await import('./ogata.js')).default } },
  { group: 'The river town', people: { thug1: async () => town().then((t) => t.THUGS[0]), thug2: async () => town().then((t) => t.THUGS[1]), thug3: async () => town().then((t) => t.THUGS[2]), crier: async () => town().then((t) => t.CRIER), messenger: async () => town().then((t) => t.MESSENGER),
    villager1: async () => town().then((t) => t.VILLAGERS[0]), villager2: async () => town().then((t) => t.VILLAGERS[1]), villager3: async () => town().then((t) => t.VILLAGERS[2]), villager4: async () => town().then((t) => t.VILLAGERS[3]) } },
];
export const NAMES = {
  toma: 'Toma', suzu: 'Suzu', banzo: 'Banzo', chiyo: 'Chiyo', fumi: 'Fumi', mumei: 'Mumei', shigemori: 'Shigemori', kanbei: 'Kanbei',
  daihachi: 'Daihachi', aya: 'Aya', maya: 'Maya', tsubaki: 'Tsubaki', ogata: 'Ogata',
  thug1: 'Club man', thug2: 'Spear man', thug3: 'Young man', crier: 'Crier', messenger: 'Messenger', villager1: 'Noodle seller', villager2: 'Boat mender', villager3: 'Old man', villager4: 'Innkeeper',
};
/** @returns {Promise<object>} the figure with this id */
export const person = (id) => CAST.map(({ people }) => people[id]).find(Boolean)();
