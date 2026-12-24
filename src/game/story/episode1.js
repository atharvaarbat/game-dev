import { MAT } from '../../engine/materials.js';
import { clamp, lerp, mul, rotZ, translation } from '../../engine/math.js';
import { nameTag } from '../samurai.js';

/** Where things are on the river town map. */
const STONES = Array.from({ length: 8 }, (_, i) => [-43.2 + i * 1.5, -6.3]);
const SQUARE = { x0: 4, x1: 20.6, z0: 8.6, z1: 17.4 };
const NAMES = ['Captain Morinaga Tadaoki.', 'Goro.', 'Heikichi.', 'Shinpei.', 'Brother Enku.', 'Matsuda Matabei.', 'Sakuma Ren.'];
const CROWD = [['villager1', 9.2, 11.4], ['villager2', 10.6, 12.4], ['villager3', 13.6, 11.5], ['villager4', 15.2, 12.6], ['villager5:villager2', 14.4, 14.0], ['villager6:villager1', 8.2, 13.2], ['villager7:villager4', 11.8, 11.0], ['villager8:villager3', 16.6, 11.4]];
const idOf = (who) => who.split(':')[0];

/** Seven wooden tags on one cord, fanned out a little. */
function bundle(mb) {
  for (let i = 0; i < 7; i++) mb.at(mul(translation((i - 3) * 0.0245, -0.046 - (i % 2) * 0.012, (i % 2) * 0.007), rotZ((i - 3) * 0.05)), () => nameTag(mb, i));
  mb.paint(MAT.CLOTH, [0.45, 0.10, 0.08]).beam([-0.078, -0.012, 0.002], [0.078, -0.012, 0.002], 0.0024, 0.0024, 6);
  for (const x of [-0.05, 0.05]) mb.beam([x, -0.014, 0.004], [0, 0.042, 0.002], 0.0026, 0.0026, 6);
}
const plate = (color) => (mb) => mb.paint(MAT.METAL, color).surface(8, 8, (u, v) => [(u - 0.5) * 0.40, 0.03 + 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), (v - 0.5) * 0.34]).surface(8, 8, (u, v) => [(u - 0.5) * 0.40, 0.02 + 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), (v - 0.5) * 0.34], true);

/** Light to fight by: the square is lit from its corners, with a pool in the middle. */
function torches(s) {
  s.lamp([12, 5.2, 12.6], 15, [1.55, 1.08, 0.66], 0.05);
  s.lamp([12.8, 2.1, 15.2], 5, [0.72, 0.46, 0.27], 0.07);
  for (const x of [5, 19.6]) s.lamp([x, 3.2, 14.5], 8, [1.0, 0.60, 0.30], 0.08);
}
const ground = (s, x, z) => s.physics.groundHeight(x, z);
/** He passes for a gravedigger: a straw cape over the crest, and no swords or tags on him. */
function asYohei({ hero: { p } }) {
  p.unarmed = true;
  p.hide = new Set(['tags', 'tagsLeft', 'sayas', 'shortSaya', 'hilt', 'blade']);
}
/** Out of bed in a hurry: swords, no cape, and the tags are somewhere ahead of him. */
function asHimself({ hero: { p } }, { armed = true, tags = false } = {}) {
  p.unarmed = !armed;
  p.hide = new Set(['cape', ...(tags ? [] : ['tags', 'tagsLeft'])]);
}

// ---------------------------------------------------------------- 1. the grave field

/** What he says at each stone, from the last to the first. No names: saying them is forbidden, even here. */
const TOASTS = ['For you.', 'For the captain. The ears are still wrong.', 'For the one who never stopped complaining.', 'For the worst singer in the north.', 'For the one who still owes me money.', 'For the cook. Too much ginger.', 'For the one who laughed at everything.'];

const graves = {
  id: 'graves', name: 'The grave field', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { rain: true });
    asYohei(s);
    s.put('toma', -36.35, -4.95, 0, { does: 'spadeRest' });
    const y = ground(s, -38, -6);
    s.lamp([-37.6, y + 2.3, -4.6], 7, [0.50, 0.40, 0.30], 0.03); s.lamp([-41.6, y + 2.6, -4.9], 6, [0.26, 0.28, 0.36], 0.02);
  },
  *run(s) {
    const y = ground(s, -36, -3);
    s.screen.black(true, 0);
    s.shot([-29.4, y + 2.9, 4.2], [-37.6, y + 0.9, -5.2], 34);
    s.heard('rain');
    yield 2.6;
    s.cue('dig'); yield 0.8; s.cue('toss'); yield 1.0;
    s.screen.black(false, 2.6);
    s.hero.do('dig');
    yield 1.6;
    s.hero.do('spadeRest');
    yield 2.6;
    s.shot([-33.1, y + 1.15, -0.4], [-36.9, y + 0.72, -5.2], 38);
    for (let i = 0; i < 4; i++) {
      yield* s.press(i ? 'Dig' : 'Dig the grave');
      s.hero.do('dig');
      yield 1.5;
      s.hero.do('spadeRest');
      yield 0.2;
    }
    yield 0.6;
    // The spade stays behind, standing in the heap.
    s.meshes.set('spade', s.hero.p.meshes.spade);
    Object.assign(s.thing('spade', () => {}), { at: [-34.9, ground(s, -34.9, -3.5) + 0.86, -3.5], turn: [0.16, 0.7, -0.2] });
    s.hero.stop();
    s.hero.look(Math.PI);
    s.shot([-32.6, y + 2.3, -0.6], [-38.6, y + 0.8, -6.8], 44, 2.6);
    yield 2.9;

    // Seven of the eight get a cup.
    s.play({ goal: 'Pour sake for the seven' });
    for (let i = 6; i >= 0; i--) {
      const [x, z] = STONES[i];
      yield* s.use('Pour', x, z, 1.0);
      s.hero.free = false;
      s.hero.look(Math.PI);
      s.hero.do('pour');
      s.bark('Toma', TOASTS[i], i ? 2.6 : 3.4);
      yield* s.linger(i ? 2.3 : 3.2);
      s.hero.free = true;
      s.screen.goal(i ? `Pour sake for the seven: ${i} left` : undefined);
    }
    s.screen.goal('One stone is left');
    yield* s.use('Drink', ...STONES[7], 1.0);

    // Nothing is said at the eighth.
    s.film();
    const [x, z] = STONES[7], h = ground(s, x, z);
    s.hero.free = false;
    s.hero.go([[x, z]], { speed: 1.2, face: Math.PI });
    s.shot([x + 2.9, h + 1.35, z + 2.7], [x - 0.7, h + 0.85, z - 0.5], 36, 2.2);
    yield 2.6;
    s.hero.arrive();
    yield 1.0;
    s.hero.do('drink');
    yield 3.9;
    s.shot([x - 1.0, h + 3.3, z + 7.6], [x - 3.2, h + 0.6, z - 1.2], 42, 4.5);
    yield 1.4;
    s.screen.card('The Man Who Buries Names', 'Episode 1');
    yield 4.8;
    s.screen.card();
    yield* s.black(true, 1.2);
  },
};

// ---------------------------------------------------------------- 2. the thief

const TAGS_AT = [-26.95, 1.72, -9.13];
const shed = {
  id: 'shed', name: 'The thief', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { rain: true });
    asYohei(s);
    s.hero.p.hide.add('cape');
    s.put('toma', -28.5, -7.0, 0, { does: 'lie' });
    s.put('suzu', -25.0, -3.4, 225);
    s.who('suzu').p.hide.add('weapon');
    s.weather.roof = 0.85;
    const t = s.thing('tags', bundle), y = ground(s, -27.4, -7.6);
    Object.assign(t, { at: [TAGS_AT[0], y + TAGS_AT[1], TAGS_AT[2]], size: 2.3 });
    s.lamp([-27.2, y + 1.6, -6.6], 4.5, [0.55, 0.36, 0.20], 0.1);
  },
  *run(s) {
    const y = ground(s, -27.4, -7.6), tags = s.things.get('tags'), suzu = s.who('suzu');
    s.shot([TAGS_AT[0] + 0.5, y + 1.72, TAGS_AT[2] + 1.0], [TAGS_AT[0], y + 1.62, TAGS_AT[2]], 32);
    s.screen.black(false, 1.4);
    yield 2.8;
    // One picture for all of it: the man asleep on the left, the girl at work on the right.
    s.shot([-26.7, y + 1.45, -2.7], [-27.6, y + 0.85, -8.0], 40);
    yield 1.0;
    suzu.go([[-26.0, -5.0], [-26.7, -6.2], [-26.96, -8.55]], { speed: 1.25, face: Math.PI / 2 });
    yield () => !suzu.walking;
    suzu.arrive();
    yield 0.4;
    suzu.do('rummage');
    yield 1.9;
    s.cue('coins', 'suzu');
    yield 2.6;
    suzu.stop();
    yield 0.5;
    suzu.look(Math.PI);
    s.shot([-25.9, y + 1.55, -5.5], [-27.0, y + 1.25, -8.9], 36);
    yield 1.3;
    suzu.do('reach');
    yield 0.75;
    tags.visible = false;
    yield 0.35;
    s.cue('wood', 'suzu');
    yield 0.9;
    // The money he let go. This he does not.
    s.pair('toma', 'suzu', { side: -1, dist: 3.5, up: 0.85, rise: 0.4, fov: 40 });
    yield 0.5;
    s.hero.do('sitUp');
    yield 1.5;
    s.talk('toma', 'suzu');
    suzu.look(s.hero);
    s.hero.p.gaze = suzu.p; suzu.p.gaze = s.hero.p;
    yield 1.0;
    yield* s.say('Suzu', 'Go back to sleep, old man.');
    s.hero.stop();
    suzu.p.gaze = null;
    suzu.go([[-26.5, -6.6], [-25.2, -4.4], [-22.6, -4.0]], { speed: 5.6 });
    s.shot([-22.6, y + 1.5, -0.6], [-26.2, y + 0.95, -6.2], 46);
    yield 1.1;
    s.hero.go([[-27.3, -6.2], [-26.6, -4.9]], { speed: 2.4 });
    yield 0.5;
    yield* s.say('Toma', 'Not those.', { time: 1.7 });
  },
};

// ---------------------------------------------------------------- 3. the chase

/** Suzu waits for nobody, but she is never quite out of sight. */
const flight = (s) => () => {
  const a = s.who('suzu').pos, b = s.hero.pos, d = Math.hypot(a[0] - b[0], a[2] - b[2]);
  return clamp(7.35 - d * 0.235, 3.4, 6.7);
};
const ROOFS = [[-22.4, -4.0], [-16.4, -4.0, { y: 3.4 }], [-12, -5.2], [-8.3, -5.3], [-5.7, -5.3, { jump: true, y: 4.6 }], [1.7, -5.2], [4.4, -5.3, { jump: true, y: 4.6 }], [11.4, -4.6], [13.4, -0.3, { jump: true, y: 0.4 }], [17.4, 0.0], [22, -1.4]];
const BOATS = [[23.3, -6.6], [23.4, -9.3], [24.8, -9.6], [28.4, -9.6, { y: 0.4 }], [29.4, -8.2, { jump: true, y: 0.4 }], [29.4, -6.0], [29.2, -3.4, { jump: true, y: 0.4 }], [29.2, -1.0], [29.0, 1.6, { jump: true, y: 0.4 }], [29.0, 3.9], [26.0, 7.2, { jump: true, y: 0.5 }]];
/** Follow her until `near`, or lose her. `calls`: what she shouts, each once its test on her position passes. */
function* pursue(s, near, calls) {
  let seen = s.clock;
  const waiting = [...calls];
  s.quarry = 'suzu';
  yield { play: () => {
    const a = s.who('suzu').pos, b = s.hero.pos, d = Math.hypot(a[0] - b[0], a[2] - b[2]);
    if (d < 22) seen = s.clock;
    s.screen.goal(d > 15 ? 'She is getting away' : a[0] < -8 ? 'Catch the thief: Shift to run, Space to jump' : 'Catch the thief');
    if (waiting[0]?.[0](a)) { const [, text, then] = waiting.shift(); s.bark('Suzu', text); then?.(); }
    if (s.clock - seen > 3.5) { s.screen.goal('You lost her'); s.screen.black(true, 1); s.director.fail(1.2); }
    return near(d);
  } };
}
const chase = {
  id: 'chase', name: 'Wet roofs', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { rain: true, moon: 1.7 });
    asHimself(s, { armed: false });
    s.put('toma', -26.4, -4.8, 70);
    s.put('suzu', -22.8, -4.0, 90);
    s.who('suzu').p.hide.add('weapon');
  },
  *run(s) {
    const y = ground(s, -26.4, -4.8), suzu = s.who('suzu');
    s.shot([-29.4, y + 1.9, -3.1], [-22, y + 1.0, -4.3], 42);
    suzu.go(ROOFS, { speed: () => (s.director.filming ? 4.2 : flight(s)()), on: true });
    yield 1.5;
    s.play();
    yield* pursue(s, () => !suzu.walking || s.hero.pos[0] > 19, [[(p) => p[0] > -3, 'You’re old! Why are you fast?'], [(p) => p[0] > 14, 'It’s only wood! Nobody buys wood!']]);
  },
};
const boats = {
  id: 'boats', name: 'Moored boats', map: 'rivertown', seamless: true,
  setup(s) {
    s.place('rivertown', { rain: true, moon: 1.7 });
    asHimself(s, { armed: false });
    s.put('toma', 17.0, -1.4, 90);
    s.put('suzu', 21.8, -1.4, 90);
    s.who('suzu').p.hide.add('weapon');
  },
  *run(s) {
    const suzu = s.who('suzu');
    s.play({ goal: 'Catch the thief' });
    const left = suzu.route;
    suzu.go([...(left ? left.points.slice(left.i) : []), ...BOATS], { speed: flight(s) });
    yield* pursue(s, (d) => !suzu.walking && d < 2.6, [[(p) => p[0] > 27 && p[2] > -7, 'Fine! Have the money back!', () => s.cue('coins', 'suzu')]]);

    // He has her by the wrist, and the bell rings.
    s.film();
    s.put('suzu', 25.35, 7.6, 200, { does: 'caught' });
    s.put('toma', 25.05, 6.85, 20, { does: 'hold' });
    s.talk('toma', 'suzu');
    s.hero.p.gaze = suzu.p; suzu.p.gaze = s.hero.p;
    s.pair('toma', 'suzu', { side: 1, dist: 3.7, up: 1.0, rise: 0.25, fov: 34 });
    yield 0.35;
    s.cue('bell', 'suzu');
    yield 1.1;
    // He looks at the bell, not at her, and his hand opens.
    s.hero.p.gaze = [25.2, s.hero.pos[1] + 1.05, 7.3];
    yield 1.5;
    s.hero.stop();
    yield 1.3;
    suzu.stop();
    yield 0.7;
    s.over('toma', 'suzu');
    yield* s.say('Suzu', 'They’re bits of wood! You left the money and chased me for bits of wood?');
    s.over('suzu', 'toma', { up: 1.4 });
    yield* s.say('Toma', 'Count them.', { still: true });
    s.over('toma', 'suzu');
    yield* s.say('Suzu', 'What?', { time: 1.3 });
    s.over('suzu', 'toma', { up: 1.4 });
    yield* s.say('Toma', 'Count them. If there are seven, you can go.', { still: true });
    s.pair('toma', 'suzu', { side: 1, dist: 3.4, up: 0.98, rise: 0.2, skew: 0.8 });
    suzu.do('tally');
    suzu.p.gaze = null;
    const t = s.thing('tags', bundle);
    t.visible = false;
    yield 0.45;
    inHand(s, t);
    s.cue('wood', 'suzu');
    yield 2.6;
    s.cue('gong');
    s.talk();
    s.hero.p.gaze = [12, 3, 8]; suzu.p.gaze = [12, 3, 8];
    yield 2.6;
    yield* s.black(true, 0.8);
  },
};
/** The bundle of tags in Suzu's hands. */
function inHand(s, t) {
  const { p } = s.who('suzu'), a = p.yaw, k = p.size, [x, y, z] = p.body.pos;
  Object.assign(t, { visible: true, size: 1.5, at: [x + (Math.sin(a) * 0.33 + Math.cos(a) * 0.03) * k, y + 1.30 * k, z + (Math.cos(a) * 0.33 - Math.sin(a) * 0.03) * k] });
  t.turn[1] = a + Math.PI;
}
/** Something thrown: an arc from one place to another, turning as it goes. */
function* toss(s, t, from, to, { time = 0.55, high = 0.5, spin = 5, turn = [0, 0, 0] } = {}) {
  const start = s.clock;
  Object.assign(t, { visible: true, at: from });
  yield () => {
    const u = Math.min(1, (s.clock - start) / time);
    t.at = from.map((v, i) => v + (to[i] - v) * u + (i === 1 ? 4 * high * u * (1 - u) : 0));
    t.turn = turn.map((v, i) => v + (1 - u) * spin * [1, 0.6, 0.3][i]);
    return u >= 1;
  };
  Object.assign(t, { at: to, turn });
}

// ---------------------------------------------------------------- 4. the edict

const crowd = (s) => { for (const [who, x, z] of CROWD) s.put(idOf(who), x, z, 180, { lazy: 2 }); };
/** Not all at once: a crowd is made of people. */
function* spit(s, ids) {
  s.cue('spit', ids[0]);
  s.heard('spit');
  for (const id of ids) { s.who(id).do('spit'); yield 0.16; }
  yield 0.55;
}
const square = {
  id: 'square', name: 'The Edict of Ash', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { rain: true, moon: 1.35 });
    asHimself(s);
    crowd(s);
    s.put('crier', 12, 6.5, 0, { does: 'read' });
    s.put('toma', 11.4, 15.7, 180);
    s.put('suzu', 12.5, 15.9, 180, { does: 'tally' });
    s.who('suzu').p.hide.add('weapon');
    inHand(s, s.thing('tags', bundle));
    s.lamp([12, 3.4, 9.4], 7, [0.9, 0.55, 0.28], 0.08);
    s.lamp([12, 2.6, 17.6], 6, [0.42, 0.34, 0.28], 0.04);
    s.lamp([11.2, 2.3, 14.0], 4.5, [0.62, 0.44, 0.28], 0.06);
  },
  *run(s) {
    const y = ground(s, 12, 12), toma = s.hero, suzu = s.who('suzu'), boar_ = s.who('daihachi');
    s.shot([17.5, y + 4.4, 19.5], [12, y + 1.1, 8.6], 40);
    s.screen.black(false, 1);
    s.shot([14.9, y + 3.0, 17.4], [12, y + 1.4, 7.6], 38, 9);
    yield 1.6;
    yield* s.say('Crier', 'By order of the Regent. On the winter solstice, ten years after the fire, he will be crowned in Hinagi.', { still: true });
    s.on('crier', { angle: 20, dist: 3.6, up: 1.15, rise: -0.45, fov: 32 });
    yield* s.say('Crier', 'So that the three thousand dead may rest, the families of the eight traitors will burn that same night.', { still: true });
    s.shot([8.6, y + 1.7, 8.8], [13.2, y + 1.1, 12.6], 40);
    yield* s.say('Crier', 'Morinaga Chiyo, a captain’s daughter.', { still: true });
    yield* spit(s, ['villager1', 'villager7', 'villager2']);
    yield* s.say('Crier', 'Onatsu of Tanokura, and her son.', { still: true });
    yield* spit(s, ['villager4', 'villager6', 'villager2', 'villager5']);
    // The two of them at the back. She is counting; he has stopped moving.
    s.shot([12.0, y + 1.45, 12.0], [11.95, y + 0.95, 15.8], 34);
    yield* s.say('Crier', 'Sahei of Isohama.', { still: true });
    yield 0.7;
    // From behind him: the crest on his back, and past it the man reading out his mother.
    s.shot([12.9, y + 1.95, 19.0], [11.7, y + 1.15, 13.6], 36);
    yield* s.say('Crier', 'And the last. Akiyama Fumi, mother of the traitor Toma.', { still: true });
    toma.p.gaze = [11.4, y - 0.4, 14.2];
    yield 2.4;
    s.pair('toma', 'suzu', { side: 1, dist: 3.4, up: 1.0, rise: 0.2 });
    suzu.p.gaze = [12.4, y + 0.7, 15.3];
    yield 1.6;
    suzu.p.gaze = toma.p;
    yield 1.0;
    suzu.look(toma);
    yield 0.7;
    yield* s.say('Suzu', '...These are them.', { still: true, time: 2 });
    yield* s.say('Suzu', 'Why do you have them?', { still: true, time: 2.2 });
    yield 0.8;

    // She is not the only one who has noticed.
    s.put('daihachi', 12.4, 21.4, 188);
    s.shot([12.7, y + 1.8, 19.2], [11.5, y + 1.24, 15.7], 34);
    s.shot([12.4, y + 1.7, 18.4], [11.45, y + 1.26, 15.7], 24, 3.2, { drift: 0 });
    yield 1.4;
    yield* s.say('Daihachi', 'A mountain, under the moon!', { still: true });
    s.put('daihachi', 12.2, 18.6, 180);
    s.lamp([11.5, y + 1.5, 16.7], 4.5, [0.95, 0.52, 0.26], 0.10);
    s.shot([12.0, y + 0.95, 16.0], [12.2, y + 1.15, 18.6], 48);
    s.cue('roar', 'daihachi');
    yield* s.say('Daihachi', 'Two years I’ve been looking for that on a man’s back.', { does: 'roar' });
    toma.look(boar_); suzu.look(boar_);
    toma.p.gaze = suzu.p.gaze = boar_.p;
    for (const [who] of CROWD) { const a = s.who(idOf(who)); a.look(0.05); a.p.gaze = toma.p; }
    s.heard('murmur');
    s.shot([12.6, y + 1.5, 15.0], [10.9, y + 1.0, 11.9], 40);
    yield 0.9;
    yield* s.say('Boat mender', 'Yohei? But he buried my wife.');
    // Everyone runs for the nearer side in a lane of his own, so that nobody runs through anybody.
    for (const side of [-1, 1]) CROWD.filter(([, x]) => (x < 12 ? -1 : 1) === side).sort((a, b) => a[2] - b[2]).forEach(([who, x, z], k) => {
      const lane = 8.6 + k * 0.85;
      s.who(idOf(who)).go([[12 + side * 6.2, lerp(z, lane, 0.6)], [12 + side * (10.9 - (k % 2) * 0.8), lane]], { speed: 2.6 + Math.abs(x - 12) * 0.22, face: -side * Math.PI / 2 });
    });
    s.shot([14.8, y + 5.4, 25.2], [11.8, y + 0.6, 14.2], 40);
    yield* s.say('Daihachi', 'One of the eight, alive, and digging graves. Do you know what they pay for you?');
    s.put('thug1', 2.6, 12.4, 90); s.put('thug2', 21.8, 12.0, -90); s.put('thug3', 12.6, 7.9, 0);
    s.lamp([5.4, y + 1.9, 13.4], 4.5, [0.80, 0.48, 0.25], 0.08); s.lamp([18.9, y + 1.9, 13.0], 4.5, [0.80, 0.48, 0.25], 0.08);
    s.who('thug1').go([[4.2, 12.4]], { speed: 1.5 }); s.who('thug2').go([[20.2, 12.0]], { speed: 1.5 });
    s.shot([7.8, y + 0.9, 13.6], [4.0, y + 1.0, 12.4], 38);
    yield 1.8;
    s.shot([16.4, y + 0.9, 13.4], [20.3, y + 1.0, 12.0], 38);
    yield 1.4;
    yield* s.say('Daihachi', 'Boys. Leave the back in one piece.', { still: true });
  },
};

// ---------------------------------------------------------------- 5. three men

const three = {
  id: 'three', name: 'Three men', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { rain: true, moon: 2.0 });
    asHimself(s);
    s.hero.p.cover = true;
    s.put('toma', 12, 13.4, 180);
    s.put('suzu', 14.2, 18.9, 180);
    s.who('suzu').p.hide.add('weapon');
    s.put('daihachi', 11.4, 18.9, 180);
    s.put('thug1', 7.0, 12.4, 90); s.put('thug2', 17.2, 12.0, -90); s.put('thug3', 12.6, 9.4, 0);
    torches(s);
  },
  *run(s) {
    const y = ground(s, 12, 13), h = s.hero, suzu = s.who('suzu'), foe = s.who('daihachi');
    s.shot([17.4, y + 2.2, 17.2], [11.4, y + 0.7, 12.0], 40);
    s.music(true);
    for (const [i, id] of ['thug1', 'thug2', 'thug3'].entries()) { yield i * 0.12; s.who(id).p.toggleSword(); }
    yield 1.0;
    s.shot([15.4, y + 1.1, 12.0], [12.1, y + 1.0, 12.9], 36);
    yield 0.4;
    h.p.play('unsheathe');
    yield 1.0;
    yield* s.say('Suzu', 'It’s still in the... why is it still in the scabbard?');

    let down = 0;
    const fight = s.battle(SQUARE, [['thug1', 'thug'], ['thug2', 'thug'], ['thug3', 'thug']], {
      down: () => { down++; if (down === 1) { s.bark('Daihachi', 'He has a stick! You have weapons!'); s.screen.goal('Hold them off'); } if (down === 2) s.bark('Suzu', 'Behind you! No, the other behind!'); },
      won: () => { s.slow = 0.9; },
    });
    s.play({ goal: 'Hold them off. Click to strike, right button to guard, Q to dodge', close: true });
    h.p.alert = 1e9;
    yield { play: () => fight.over && fight.hp > 0 };
    yield* s.linger(1.3);

    // The tags go into the mud.
    s.film();
    s.fight = null;
    s.put('toma', 12, 13.0, 0);
    h.p.drawn = true; h.p.cover = true;
    s.put('daihachi', 12.4, 17.6, 180, { does: 'seize' });
    s.put('suzu', 12.02, 17.12, 160, { does: 'caught' });
    h.p.gaze = foe.p;
    s.shot([15.8, y + 1.3, 14.6], [12.2, y + 1.0, 17.1], 34);
    yield 0.5;
    yield* s.say('Suzu', 'Let go of me, you walking pot!', { still: true });
    s.shot([10.4, y + 1.9, 10.6], [12.3, y + 1.0, 17.0], 34);
    yield* s.say('Daihachi', 'And what are these? Seven little names. You carry them about with you?', { still: true });
    const tags = s.thing('tags', bundle);
    tags.visible = false;
    tags.size = 1.7;
    foe.do('throwDown');
    yield 0.40;
    s.shot([14.3, y + 0.75, 13.7], [12.4, y + 0.35, 15.8], 38);
    yield* toss(s, tags, [12.1, y + 1.15, 16.9], [12.4, y + 0.10, 15.2], { turn: [-1.45, 0.5, 0.2] });
    s.music(false);
    s.cue('mud', [12.4, y, 15.2]);
    s.fx.dust([12.4, y, 15.3], 4, false);
    yield 2.2;
    // Low, from behind the tags: the mud in front, and him.
    s.shot([12.75, y + 0.34, 17.0], [12.1, y + 0.82, 13.0], 34);
    h.p.gaze = [12.4, y, 15.2];
    yield 1.4;
    h.p.play('sheathe');
    yield 1.75;
    h.p.cover = false;
    h.p.drawn = false;
    yield 0.5;
    h.p.gaze = foe.p;
    s.shot([12.95, y + 1.12, 14.4], [12.14, y + 1.02, 13.0], 28);
    h.do('slowDraw');
    yield 2.35;
    s.shot([14.9, y + 0.85, 16.0], [12, y + 1.0, 13.0], 34);
    yield 2.2;
    s.axis = null;
    s.shot([10.7, y + 1.75, 10.8], [12.3, y + 1.1, 17.2], 34);
    yield* s.say('Daihachi', 'Ha! There he is.', { does: 'roar' });
  },
};

// ---------------------------------------------------------------- 6. the Iron Boar

/** What falls off with each strap, and what it uncovers. */
const PIECES = [['sodeL', 'sodeR'], ['hat'], ['dangle']];
const boar = {
  id: 'boar', name: 'The Iron Boar', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { rain: true, moon: 2.0 });
    asHimself(s);
    s.put('toma', 12, 12.4, 0);
    s.hero.p.drawn = true;
    s.hero.p.alert = 60;
    s.put('daihachi', 12, 16.8, 180);
    s.who('daihachi').p.drawn = true;
    s.who('daihachi').p.alert = 60;
    s.put('suzu', 16.6, 18.9, 200);
    s.who('suzu').p.hide.add('weapon');
    const y = ground(s, 12, 15.2);
    Object.assign(s.thing('tags', bundle), { at: [12.4, y + 0.10, 15.2], turn: [-1.45, 0.5, 0.2], size: 1.7 });
    torches(s);
  },
  *run(s) {
    const y = ground(s, 12, 13), foe = s.who('daihachi'), h = s.hero, suzu = s.who('suzu');
    // Face to face across the square, the tags between them.
    s.shot([17.2, y + 1.05, 14.9], [12.0, y + 0.95, 14.6], 44);
    yield 2.4;
    let clangs = 0;
    const fight = s.battle(SQUARE, [['daihachi', 'boar']], {
      clang: (f) => {
        s.cue('clang', 'daihachi', { on: 'metal' });
        s.fx.sparks([f.actor.pos[0], f.actor.pos[1] + 1.2, f.actor.pos[2]], 16);
        const p = h.p; p.body.vel[0] -= Math.sin(p.yaw) * 4; p.body.vel[2] -= Math.cos(p.yaw) * 4;
        if (++clangs === 2 && fight.foes[0].straps === 3) { s.bark('Suzu', 'The straps! It’s only held on with straps!'); s.screen.goal('His armour turns the blade. Let him charge, and step aside'); }
      },
      winded: () => s.screen.goal('Now. Cut the strap'),
      strap: (f, left) => {
        s.cue('strap', 'daihachi');
        s.slow = left ? 0.35 : 1.1;
        s.camera.shake(1.4);
        s.fx.sparks([f.actor.pos[0], f.actor.pos[1] + 1.3, f.actor.pos[2]], 26);
        for (const n of PIECES[2 - left]) foe.p.hide.add(n);
        const [x, , z] = f.actor.pos, a = f.actor.yaw + 1.6;
        Object.assign(s.thing(`plate${left}`, plate([[0.27, 0.27, 0.29], [0.40, 0.165, 0.08], [0.44, 0.075, 0.055]][left])), { at: [x + Math.sin(a) * 0.9, s.physics.groundHeight(x, z) + 0.01, z + Math.cos(a) * 0.9], turn: [0.1, a, 0.15] });
        if (left) s.bark('Daihachi', left === 2 ? 'That was my good shoulder!' : 'Stand still and be worth something!');
        s.screen.goal(left ? 'Let him charge again' : undefined);
      },
    });
    s.play({ goal: 'Bring down the Iron Boar', close: true });
    h.p.alert = 1e9;
    yield { play: () => fight.over && fight.hp > 0 };
    yield* s.linger(0.8);

    s.film();
    s.fight = null;
    s.put('daihachi', 10.4, 14.8, 180);
    for (const n of PIECES.flat()) foe.p.hide.add(n);
    foe.p.hide.add('weapon');
    foe.p.drawn = false;
    s.settle(foe, 'beaten');
    s.put('toma', 10.6, 12.5, 0);
    h.p.drawn = true;
    h.p.alert = 60;
    s.put('suzu', 14.6, 16.6, 215);
    suzu.p.hide.add('weapon');
    s.talk('toma', 'daihachi');
    h.p.gaze = foe.p; foe.p.gaze = h.p;
    s.pair('toma', 'daihachi', { side: 1, dist: 4.6, up: 0.85, rise: 0.35, fov: 36 });
    yield 1.6;
    s.over('toma', 'daihachi', { at: 0.72, back: 2.2 });
    yield* s.say('Daihachi', 'Ten years a coward! You could’ve stayed dead! Who digs himself up?', { still: true });
    s.over('daihachi', 'toma', { up: 1.15, back: 2.3, out: 1.9 });
    h.p.play('sheathe');
    yield 1.7;
    yield* s.say('Toma', 'Someone who forgot to do his job.', { still: true });
    s.talk();
    s.shot([15.3, y + 0.75, 14.2], [12.2, y + 0.55, 15.0], 40);
    yield* s.walk('toma', [[11.5, 13.2], [12.3, 14.62]], { speed: 1.7, face: 0 });
    h.do('pickup');
    yield 0.75;
    s.things.get('tags').visible = false;
    s.cue('wood');
    yield 1.4;
    yield* s.black(true, 1.4);
  },
};

// ---------------------------------------------------------------- 7. the names

const dawn = {
  id: 'dawn', name: 'Seven names', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { light: 'dawn' });
    asHimself(s, { tags: true });
    s.put('toma', 25.75, 8.2, 90, { does: 'kneel' });
    s.hero.p.hat = false;
    s.put('suzu', 24.16, 13.4, 90, { does: 'eat' });
    s.who('suzu').p.hide.add('weapon');
    // His breakfast, in her hands.
    const her = s.who('suzu').pos;
    s.thing('bowl', (mb) => { mb.paint(MAT.CERAMIC, [0.34, 0.24, 0.20]).lathe([[0.030, -0.030], [0.034, -0.024], [0.066, 0.022], [0.060, 0.022], [0, 0.004]], 18); mb.paint(MAT.CLOTH, [0.86, 0.83, 0.74]).blob([0, 0.014, 0], 0.052, 0.020, 0.052, 0.2, 2, 12); }).at = [her[0] + 0.31, her[1] + 0.765, her[2] - 0.055];
  },
  *run(s) {
    const y = s.hero.pos[1], toma = s.hero, suzu = s.who('suzu');
    s.shot([32.4, y + 1.9, 13.4], [25.0, y + 0.8, 9.6], 36);
    s.screen.black(false, 2.4);
    s.heard('river');
    yield 3.6;
    s.shot([29.0, y + 1.05, 10.0], [25.6, y + 0.72, 8.3], 34);
    for (const [i, name] of NAMES.entries()) {
      // By the fourth name she has stopped eating.
      if (i === 3) { s.shot([28.7, y + 1.3, 5.0], [25.0, y + 0.72, 9.9], 36); suzu.p.gaze = toma.p; }
      // The last is said to the river, with his back to us.
      if (i === 6) s.shot([22.9, y + 1.65, 10.2], [26.6, y + 0.75, 7.9], 36);
      yield* s.press(i ? 'Next name' : 'Wash the mud off');
      toma.do('rinse');
      toma.p.queue = 'kneel';
      yield i === 6 ? 2.3 : 1.5;
      yield* s.say('Toma', name, { time: i === 6 ? 2.8 : 1.6, still: true });
    }
    yield 1.4;
    toma.stop();
    yield 0.9;
    s.shot([29.0, y + 1.6, 13.6], [24.7, y + 0.85, 11.8], 38, 2.4);
    yield* s.walk('toma', [[25.0, 8.6], [25.5, 11.5]], { speed: 1.45, face: -0.62 });
    s.talk('toma', 'suzu');
    s.pair('toma', 'suzu', { side: 1, dist: 3.9, up: 0.86, rise: 0.35 });
    yield* s.say('Suzu', 'You’re not supposed to say them. Not out loud.', { still: true });
    yield* s.say('Toma', 'No.', { time: 1.4, still: true });
    s.over('toma', 'suzu', { at: 0.80, back: 1.9 });
    yield* s.say('Suzu', 'Who were they?', { still: true, time: 1.9 });
    s.over('suzu', 'toma', { up: 1.2, back: 1.8, out: 1.7 });
    yield 0.8;
    yield* s.say('Toma', 'My friends.', { still: true, time: 2.2 });
    yield 0.6;
    s.pair('toma', 'suzu', { side: 1, dist: 3.6, up: 0.86, rise: 0.25, skew: -0.6 });
    yield* s.say('Suzu', 'Sixty days. Seven houses. You don’t even have a map.', { still: true });
    yield* s.say('Toma', 'Do you?', { still: true, time: 1.5 });
    yield* s.say('Suzu', 'I stole one.', { still: true, time: 2.2 });
    yield 0.7;
    s.talk();
    toma.p.hat = true;
    s.put('toma', 10.5, 1.6, -90); s.put('suzu', 11.8, 2.6, -90);
    s.things.get('bowl').visible = false;
    toma.go([[-7, 1.5]], { speed: 1.5 }); suzu.go([[-6, 2.4]], { speed: 1.55 });
    s.shot([14.2, ground(s, 14, 2) + 1.5, 0.6], [6, ground(s, 6, 2) + 1.2, 1.9], 38);
    yield 0.1;
    s.shot([14.2, ground(s, 14, 2) + 3.6, 0.4], [2, ground(s, 2, 2) + 1.4, 1.4], 42, 7);
    yield 2.6;
    suzu.p.gaze = toma.p;
    yield 3.0;
    yield* s.black(true, 1.6);
  },
};

// ---------------------------------------------------------------- the last shot

const paper = {
  id: 'paper', name: 'A room of white paper', map: 'paper-room',
  setup(s) {
    s.place('paper-room');
    s.put('toma', 0, 3.4, 180);
    s.hero.visible = false;
    const m = s.put('mumei', 0, -1.5, 0);
    m.p.hat = false;
    m.p.drawn = true;
    s.settle(m, 'polish');
    s.put('messenger', 0.5, 3.2, 180);
    s.meshes.set('mask', m.p.meshes.hat);
    const y = ground(s, 0, 0);
    // The mask is modelled at head height, so it is laid down on the table from there.
    Object.assign(s.thing('mask', () => {}), { at: [0.95, y + 0.43, 1.05], turn: [-Math.PI / 2, 0, 0], size: 1 });
  },
  *run(s) {
    const m = s.who('mumei'), y = m.pos[1], mask = s.things.get('mask'), rider = s.who('messenger');
    s.shot([2.5, y + 0.75, 1.0], [0.5, y + 0.42, -1.0], 34);
    s.screen.black(false, 2);
    yield 3.8;
    s.shot([2.9, y + 1.5, 3.4], [-0.3, y + 0.7, -1.0], 42, 7);
    rider.go([[0.3, 1.4]], { speed: 1.4, face: Math.PI });
    yield () => !rider.walking;
    rider.arrive();
    rider.do('kneelLow');
    yield 1.8;
    yield* s.say('Messenger', 'My lord. The eighth one lives.', { still: true });
    // The cloth stops.
    m.p.play('kneel');
    m.p.drawn = false;
    yield 1.6;
    s.shot([1.3, y + 0.95, 1.5], [0.05, y + 0.72, -1.4], 32);
    yield 0.8;
    mask.visible = false;
    m.do('maskOn');
    m.p.queue = 'kneel';
    yield 1.55;
    m.p.hat = true;
    s.shot([0.5, y + 0.85, 1.15], [0, y + 0.78, -1.45], 30, 5);
    yield 4.2;
    yield* s.black(true, 0.3);
    s.screen.card('The Eighth Name', 'End of episode 1', 'Next: Goro’s Laugh');
    yield 4.5;
    s.screen.card();
  },
};

export default {
  id: 'episode-1', name: 'The Man Who Buries Names', maps: ['rivertown', 'paper-room'],
  people: ['suzu', 'daihachi', 'thug1', 'thug2', 'thug3', 'crier', ...CROWD.map(([id]) => id), 'mumei', 'messenger'],
  parts: [graves, shed, chase, boats, square, three, boar, dawn, paper],
};
