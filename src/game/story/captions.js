/** Captions: how speech is cut into readable pieces, and which sounds are written out. */

export const LINE = 38;                  // characters, as television uses; two lines at most

/** Two lines as even as they can be, the first the longer, broken where the sentence breathes. */
export function wrap(text) {
  if (text.length <= LINE) return [text];
  let best = null;
  for (let i = 1; i < text.length; i++) {
    if (text[i] !== ' ') continue;
    const a = i, b = text.length - i - 1;
    if (a > LINE || b > LINE) continue;
    const cost = Math.abs(a - b) + (b > a ? 5 : 0) - (/[.,;:?!…]/.test(text[i - 1]) ? 12 : 0);
    if (!best || cost < best.cost) best = { cost, i };
  }
  return best ? [text.slice(0, best.i), text.slice(best.i + 1)] : [text];
}

/** Cut a speech into captions of one or two lines each, at sentences first, then at commas, then between words. */
export function cut(text) {
  const fits = (t) => t.length <= LINE || wrap(t).length === 2, out = [];
  const add = (piece, glue = true) => { const last = out[out.length - 1]; if (glue && last && fits(`${last} ${piece}`)) out[out.length - 1] = `${last} ${piece}`; else out.push(piece); };
  for (const sentence of text.split(/(?<=[.?!]["’]?)\s+/)) {
    if (fits(sentence)) { add(sentence); continue; }
    for (const part of sentence.split(/(?<=[,;:])\s/)) {
      if (fits(part)) { add(part); continue; }
      let piece = '';
      for (const word of part.split(' ')) { if (piece && !fits(`${piece} ${word}`)) { out.push(piece); piece = word; } else piece = piece ? `${piece} ${word}` : word; }
      if (piece) add(piece, false);
    }
  }
  return out;
}
/** Seconds a caption stays: long enough to read it and still look at the picture. */
export const reading = (text) => Math.min(6, Math.max(1.3, 0.9 + text.length * 0.055));

/** Sounds that tell the player something, by cue name. `rank` decides who wins when several come at once. */
export const SOUNDS = {
  bell: { text: 'A small bell rings', rank: 9 }, wood: { text: 'Wooden tags knock together', rank: 8 }, longdraw: { text: 'A blade slides free', rank: 8 }, gong: { text: 'A gong, from the square', rank: 7 },
  strap: { text: 'A strap snaps', rank: 7 }, mud: { text: 'The tags land in the mud', rank: 7 }, roar: { text: 'Daihachi roars', rank: 6 }, crash: { text: 'He crashes into the fence', rank: 6 },
  coins: { text: 'Coins, very quietly', rank: 6 }, pour: { text: 'Sake runs over stone', rank: 3 }, dig: { text: 'A spade bites into wet earth', rank: 3 }, spit: { text: 'The crowd spits', rank: 5 }, murmur: { text: 'The crowd murmurs', rank: 5 },
  rain: { text: 'Rain', rank: 1 }, river: { text: 'The river. Birds', rank: 2 }, drums: { text: 'Music begins', rank: 5 }, hush: { text: 'The music stops', rank: 9 },
};
/** Each speaker keeps one color, so a glance is enough. */
export const VOICES = { Toma: '#f0a552', Suzu: '#6fd3b4', Daihachi: '#ea7f66', Crier: '#b9b5e6', 'Boat mender': '#c9b98a', 'Noodle seller': '#c9b98a', Messenger: '#a9b8c9' };
