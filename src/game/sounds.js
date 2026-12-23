// What is in the sounds/ folder. All CC0; see sounds/CREDITS.md for who made what.

/** One-shot sounds: name -> number of takes, stored as name-1.ogg, name-2.ogg, ... */
export const SHOTS = {
  blade: 2, 'break-jar': 3, 'break-wood': 2, chime: 2, cloth: 4, 'crack-wood': 3, creak: 4,
  crow: 1, cut: 3, frog: 1, gong: 2, 'hit-jar': 2, 'hit-metal': 3, 'hit-stone': 3,
  'hit-wood': 5, 'knock-jar': 2, 'knock-plank': 4, 'knock-stone': 3, 'knock-wood': 4, land: 1, 'night-bird': 1,
  page: 3, 'splash-big': 3, 'splash-small': 4, 'step-dirt': 6, 'step-grass': 6, 'step-snow': 6, 'step-stone': 6,
  'step-water': 3, 'step-wood': 4, swing: 4, thunder: 1,
};

/**
 * Loops, stored as loop-name.ogg, with their exact period in seconds. Files carry
 * LOOP_PAD of extra sound on both ends, because compression muddies the very edges.
 */
export const LOOPS = {
  birds: 28.8, crickets: 10.17494, drone: 6.7, fire: 26.8, music: 18.62, pond: 6.2,
  rain: 24.5, river: 24.8, 'scrape-stone': 1.1, 'scrape-wood': 0.85594, wind: 16.3,
};
export const LOOP_PAD = 0.1;
