import { MAT } from '../../engine/materials.js';
import { mul, rotZ, translation } from '../../engine/math.js';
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
    s.shot([-34.9, y + 0.55, -1.2], [-36.5, y + 0.95, -5.0], 36);
    yield 1.6;
    for (let i = 0; i < 2; i++) { s.cue('dig'); yield 0.8; s.cue('toss'); yield 0.8; }
    s.hero.do('spadeRest');
    s.screen.black(false, 2.5);
    yield 2.2;
    s.shot([-33.6, y + 1.9, -0.2], [-37.2, y + 1.0, -5.4], 38, 22);
    for (let i = 0; i < 4; i++) {
      yield* s.press(i ? 'Dig' : 'Dig the grave');
      s.hero.do('dig');
      yield 1.6;
      s.hero.do('spadeRest');
      yield 0.15;
    }
    yield 0.7;
    s.shot([-34.2, y + 1.7, -1.4], [-39.6, y + 1.2, -7.4], 44, 3);
    yield 3.4;
    s.put('toma', -36.1, -5.9, 180);

    // Seven of the eight get a cup.
    s.play({ goal: 'Pour sake for the seven' });
    for (let i = 6; i >= 0; i--) {
      const [x, z] = STONES[i];
      yield* s.use('Pour', x, z, 1.0);
      s.hero.free = false;
      s.hero.look(Math.PI);
      s.hero.do('pour');
      yield { play: () => !s.hero.p.action || s.hero.p.action.t > 2.35 };
      s.hero.free = true;
      s.screen.goal(i ? `Pour sake for the seven: ${i} left` : undefined);
    }
    s.screen.goal('One stone is left');
    yield* s.use('Drink', ...STONES[7], 1.0);

    s.film();
    const [x, z] = STONES[7], h = ground(s, x, z);
    s.put('toma', x, z, 180);
    s.shot([x - 1.5, h + 1.25, z - 1.9], [x, h + 1.45, z], 32);
    yield 0.8;
    s.hero.do('drink');
    yield 3.3;
    s.on('toma', { angle: -28, dist: 1.5, up: 1.55, rise: -0.10, time: 3 });
    yield 2.6;
    s.shot([x + 4.6, h + 2.9, z + 5.4], [x - 3.4, h + 0.5, z - 1.2], 42);
    s.screen.card('The Man Who Buries Names', 'Episode 1');
    yield 4.6;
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
    const y = ground(s, -27.4, -7.6), tags = s.things.get('tags');
    s.shot([TAGS_AT[0] + 0.42, y + 1.72, TAGS_AT[2] + 0.72], [TAGS_AT[0], y + 1.62, TAGS_AT[2]], 30);
    s.screen.black(false, 1.4);
    yield 2.6;
    s.shot([-26.7, y + 1.3, -3.3], [-27.7, y + 0.8, -8.0], 40, 5);
    yield 1.4;
    s.who('suzu').go([[-26.0, -5.0], [-26.6, -6.2], [-26.85, -8.55]], { speed: 1.25, face: Math.PI / 2 });
    yield () => !s.who('suzu').walking;
    s.who('suzu').arrive();
    s.who('suzu').do('rummage');
    yield 2.2;
    s.cue('coins', 'suzu');
    s.on('toma', { angle: 74, dist: 1.2, up: 0.42, rise: 0.25, fov: 34, lead: -0.55 });
    yield 2.2;
    yield* s.say(null, 'He lets her take the money.');
    s.who('suzu').stop();
    s.who('suzu').look(Math.PI);
    s.shot([-26.2, y + 1.5, -6.9], [-27.2, y + 1.45, -9.0], 36);
    yield 0.9;
    s.who('suzu').do('reach');
    yield 0.75;
    tags.visible = false;
    yield 0.6;
    s.cue('wood', 'suzu');
    s.hero.do('sitUp');
    s.on('toma', { angle: 26, dist: 1.5, up: 0.86, rise: 0.05, fov: 28 });
    yield 1.6;
    s.over('toma', 'suzu', { up: 0.95, at: 1.35, back: 0.7, out: 0.5 });
    s.who('suzu').look(s.hero);
    yield 1.1;
    yield* s.say('Suzu', 'Go back to sleep, old man.');
    s.cue('step', 'suzu', { rush: 1 });
    s.who('suzu').go([[-26.6, -6.4], [-25.2, -4.4], [-22.8, -4.0]], { speed: 5.6 });
    s.shot([-23.0, y + 1.2, -1.6], [-26.4, y + 1.0, -6.4], 44);
    yield 1.3;
    yield* s.say('Toma', 'Not those.', { time: 1.6 });
    yield* s.black(true, 0.25);
  },
};

// ---------------------------------------------------------------- 3. the chase

/** Suzu waits for nobody, but she is never quite out of sight. */
const flight = (s) => () => {
  const a = s.who('suzu').pos, b = s.hero.pos, d = Math.hypot(a[0] - b[0], a[2] - b[2]);
  return d < 4 ? 6.7 : d < 8 ? 5.9 : d < 13 ? 4.8 : 3.4;
};
const ROOFS = [[-22.4, -4.0], [-16.4, -4.0, { y: 3.4 }], [-12, -5.2], [-8.3, -5.3], [-5.7, -5.3, { jump: true, y: 4.6 }], [1.7, -5.2], [4.4, -5.3, { jump: true, y: 4.6 }], [11.4, -4.6], [13.4, -0.9, { jump: true, y: 0.4 }], [18, -1.2], [22, -1.4]];
const BOATS = [[23.4, -6.6], [24.6, -9.5], [28.4, -9.6, { y: 0.4 }], [29.4, -8.2, { jump: true, y: 0.4 }], [29.4, -6.0], [29.2, -3.4, { jump: true, y: 0.4 }], [29.2, -1.0], [29.0, 1.6, { jump: true, y: 0.4 }], [29.0, 3.9], [26.0, 7.2, { jump: true, y: 0.5 }]];
/** Follow her until `near`, or lose her. */
function* pursue(s, near) {
  let seen = s.clock;
  s.quarry = 'suzu';
  yield { play: () => {
    const a = s.who('suzu').pos, b = s.hero.pos, d = Math.hypot(a[0] - b[0], a[2] - b[2]);
    if (d < 22) seen = s.clock;
    s.screen.goal(d > 15 ? 'She is getting away' : 'Catch the thief');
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
    s.put('suzu', -21.6, -4.0, 90);
    s.who('suzu').p.hide.add('weapon');
  },
  *run(s) {
    s.play({ goal: 'Catch the thief' });
    s.screen.goal("Shift to run, Space to jump");
    s.who('suzu').go(ROOFS, { speed: flight(s) });
    yield* s.linger(3.2);
    s.screen.prompt();
    yield* pursue(s, () => !s.who('suzu').walking || s.hero.pos[0] > 19);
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
    s.play({ goal: 'Catch the thief' });
    const left = s.who('suzu').route;
    s.who('suzu').go([...(left ? left.points.slice(left.i) : []), ...BOATS], { speed: flight(s) });
    yield* pursue(s, (d) => !s.who('suzu').walking && d < 2.6);

    s.film();
    s.put('suzu', 25.35, 7.6, 200);
    s.put('toma', 25.05, 6.85, 20);
    s.hero.do('hold');
    s.who('suzu').do('caught');
    s.cue('bell', 'suzu');
    const y = s.hero.pos[1];
    s.shot([26.5, y + 1.42, 6.5], [25.2, y + 1.22, 7.25], 24);
    yield 2.4;
    s.on('toma', { angle: 30, dist: 1.3, up: 1.54, time: 0 });
    yield 2.0;
    yield* s.say('Suzu', 'They’re bits of wood! You left the money and chased me for bits of wood?');
    s.over('suzu', 'toma', { up: 1.42, at: 1.52, side: -1 });
    yield* s.say('Toma', 'Count them.');
    s.on('suzu', { angle: 38, dist: 1.3, up: 1.44 });
    yield* s.say('Suzu', 'What?', { time: 1.3 });
    s.on('toma', { angle: 20, dist: 1.25, up: 1.54 });
    yield* s.say('Toma', 'Count them. If there are seven, you can go.');
    s.hero.stop();
    s.who('suzu').stop();
    s.who('suzu').do('tally');
    const t = s.thing('tags', bundle);
    const inHand = () => { const p = s.who('suzu'), a = p.yaw, k = p.p.size; t.at = [p.pos[0] + (Math.sin(a) * 0.33 + Math.cos(a) * 0.03) * k, p.pos[1] + 1.30 * k, p.pos[2] + (Math.cos(a) * 0.33 - Math.sin(a) * 0.03) * k]; t.turn[1] = a + Math.PI; };
    inHand();
    t.size = 1.5;
    s.on('suzu', { angle: 44, dist: 1.4, up: 1.40 });
    yield 2.0;
    s.cue('gong');
    yield* s.say(null, 'A gong, from the square.');
    yield* s.black(true, 0.8);
  },
};

// ---------------------------------------------------------------- 4. the edict

function crowd(s, spread = 0) {
  for (const [who, x, z] of CROWD) s.put(idOf(who), x, z + spread, 180, { lazy: 3 });
}
const spit = (s, ids) => ids.forEach((id) => s.who(id).do('spit'));
const square = {
  id: 'square', name: 'The Edict of Ash', map: 'rivertown',
  setup(s) {
    s.place('rivertown', { rain: true, moon: 1.25 });
    asHimself(s);
    crowd(s);
    s.put('crier', 12, 6.5, 0, { does: 'read' });
    s.put('toma', 11.4, 15.7, 180);
    s.put('suzu', 12.5, 15.9, 180, { does: 'tally' });
    s.who('suzu').p.hide.add('weapon');
    s.put('daihachi', 12, 25, 180);
    s.lamp([12, 3.4, 9.4], 7, [0.9, 0.55, 0.28], 0.08);
    s.lamp([12, 2.6, 17.6], 6, [0.42, 0.34, 0.28], 0.04);
    s.lamp([11.2, 2.3, 14.0], 4.5, [0.62, 0.44, 0.28], 0.06);
  },
  *run(s) {
    const y = ground(s, 12, 12);
    s.shot([17.5, y + 4.4, 19.5], [12, y + 1.1, 8.6], 40);
    s.screen.black(false, 1);
    s.shot([14.6, y + 2.6, 16.4], [12, y + 1.5, 7.2], 36, 9);
    yield 1.4;
    yield* s.say('Crier', 'By order of the Regent. On the winter solstice, ten years after the fire, he will be crowned in Hinagi.');
    s.on('crier', { angle: 18, dist: 2.2, up: 1.45, rise: -0.25 });
    yield* s.say('Crier', 'So that the three thousand dead may rest, the families of the eight traitors will burn that same night.');
    s.shot([9.0, y + 1.6, 9.2], [13.2, y + 1.3, 12.4], 38);
    yield* s.say('Crier', 'Morinaga Chiyo, a captain’s daughter.');
    spit(s, ['villager1', 'villager2', 'villager7']); s.cue('wash', 'villager1');
    yield 0.8;
    yield* s.say('Crier', 'Onatsu of Tanokura, and her son.');
    spit(s, ['villager4', 'villager6', 'villager2', 'villager5']); s.cue('wash', 'villager4');
    yield 0.8;
    s.on('toma', { angle: 24, dist: 1.7, up: 1.52, time: 0 });
    yield* s.say('Crier', 'Sahei of Isohama.');
    s.on('toma', { angle: 14, dist: 1.15, up: 1.55, time: 5 });
    yield 0.6;
    yield* s.say('Crier', 'And the last. Akiyama Fumi, mother of the traitor Toma.');
    yield 1.4;
    s.shot([13.6, y + 1.5, 13.9], [12.0, y + 1.25, 15.9], 28);
    yield 1.6;
    s.on('suzu', { angle: 22, dist: 1.2, up: 1.45 });
    yield 1.4;
    s.who('suzu').stop();
    s.who('suzu').look(s.hero);
    yield 0.5;
    s.over('toma', 'suzu', { up: 1.62, at: 1.42, side: -1 });
    yield* s.say('Suzu', '...These are them. Why do you have them?');
    s.over('suzu', 'toma', { up: 1.45, at: 1.54 });
    yield 1.4;

    // He is not alone in having noticed.
    s.put('daihachi', 12.2, 18.6, 180);
    s.cue('roar', 'daihachi');
    s.lamp([11.5, y + 1.5, 16.7], 4.5, [0.95, 0.52, 0.26], 0.10);
    s.shot([11.9, y + 0.95, 16.1], [12.2, y + 1.45, 18.6], 42);
    yield 0.8;
    yield* s.say('Daihachi', 'A mountain under the moon! Two years I’ve been looking for that on a man’s back.', { does: 'roar' });
    s.hero.look(s.who('daihachi'));
    s.who('suzu').look(s.who('daihachi'));
    for (const [who, x] of CROWD) { const a = s.who(idOf(who)); a.go([[x < 12 ? 4.5 : 19.5, 9.4], [x < 12 ? 1.5 : 22.5, 8.4]], { speed: 3 + Math.abs(x - 12) * 0.1 }); }
    s.shot([14.8, y + 5.4, 25.2], [11.8, y + 0.6, 14.2], 40);
    yield* s.say('Daihachi', 'One of the eight, alive, and digging graves. Do you know what they pay for you?');
    s.put('thug1', 3.6, 12.4, 90); s.put('thug2', 20.8, 12.0, -90); s.put('thug3', 12.6, 7.9, 0);
    s.lamp([5.4, y + 1.9, 13.4], 4.5, [0.80, 0.48, 0.25], 0.08); s.lamp([18.9, y + 1.9, 13.0], 4.5, [0.80, 0.48, 0.25], 0.08);
    s.shot([6.6, y + 0.9, 13.4], [3.7, y + 1.25, 12.4], 36);
    yield 1.3;
    s.shot([17.6, y + 0.9, 13.2], [20.7, y + 1.25, 12.0], 36);
    yield 1.2;
    yield* s.say('Daihachi', 'Boys. Leave the back in one piece.');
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
    const y = ground(s, 12, 13);
    s.music(true);
    s.screen.black(false, 0.4);
    s.shot([13.5, y + 1.0, 10.8], [12, y + 1.25, 13.4], 32);
    for (const id of ['thug1', 'thug2', 'thug3']) { const p = s.who(id).p; p.toggleSword(); }
    yield 0.9;
    s.hero.p.play('unsheathe');
    s.shot([14.3, y + 1.15, 12.1], [12.0, y + 1.12, 12.9], 34);
    yield 0.9;
    yield* s.say('Suzu', 'It’s still in the... why is it still in the scabbard?');

    const fight = s.battle(SQUARE, [['thug1', 'thug'], ['thug2', 'thug'], ['thug3', 'thug']]);
    s.play({ goal: 'Hold them off. Click to strike, right button to guard, Q to dodge', close: true });
    s.hero.p.alert = 1e9;
    yield { play: () => fight.over && fight.hp > 0 };
    yield* s.linger(1.1);

    // The tags go into the mud.
    s.film();
    s.fight = null;
    const h = s.hero;
    s.put('toma', 12, 13.0, 0);
    h.p.drawn = true; h.p.cover = true;
    s.put('daihachi', 12.4, 17.6, 180, { does: 'seize' });
    s.put('suzu', 12.02, 17.12, 160, { does: 'caught' });
    s.shot([14.4, y + 1.35, 15.0], [12.2, y + 1.35, 17.4], 32);
    yield* s.say('Suzu', 'Let go of me, you walking pot!');
    s.on('daihachi', { angle: 22, dist: 1.9, up: 1.55, rise: -0.25 });
    yield* s.say('Daihachi', 'And what are these? Seven little names. You carry them about with you?');
    const tags = s.thing('tags', bundle);
    s.who('daihachi').do('throwDown');
    s.shot([12.0, y + 0.62, 14.6], [12.4, y + 0.06, 15.2], 26);
    yield 0.45;
    Object.assign(tags, { at: [12.4, y + 0.10, 15.2], turn: [-1.45, 0.5, 0.2], size: 1.7 });
    s.music(false);
    s.cue('mud', [12.4, y, 15.2]);
    s.fx.dust([12.4, y, 15.3], 3, false);
    yield 2.6;
    h.p.play('sheathe');
    s.on('toma', { angle: 20, dist: 1.5, up: 1.5 });
    yield 1.75;
    h.p.cover = false;
    h.p.drawn = false;
    s.shot([12.6, y + 1.12, 14.0], [12.14, y + 1.06, 13.0], 24);
    h.do('slowDraw');
    yield 2.35;
    s.shot([13.7, y + 1.0, 15.3], [12, y + 1.25, 13.0], 32, 2.4);
    yield 2.4;
    s.shot([11.2, y + 1.6, 11.4], [12.3, y + 1.45, 17.4], 32);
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
    s.put('daihachi', 12, 16.8, 180);
    s.who('daihachi').p.drawn = true;
    s.put('suzu', 16.6, 18.9, 200);
    s.who('suzu').p.hide.add('weapon');
    const y = ground(s, 12, 15.2);
    Object.assign(s.thing('tags', bundle), { at: [12.4, y + 0.10, 15.2], turn: [-1.45, 0.5, 0.2], size: 1.7 });
    torches(s);
  },
  *run(s) {
    const y = ground(s, 12, 13), foe = s.who('daihachi');
    s.screen.black(false, 0.4);
    s.shot([14.2, y + 0.9, 12.2], [12, y + 1.3, 15.2], 40);
    yield 0.8;
    let clangs = 0;
    const fight = s.battle(SQUARE, [['daihachi', 'boar']], {
      clang: (f) => {
        s.cue('clang', 'daihachi', { on: 'metal' });
        s.fx.sparks([f.actor.pos[0], f.actor.pos[1] + 1.2, f.actor.pos[2]], 16);
        const p = s.hero.p; p.body.vel[0] -= Math.sin(p.yaw) * 4; p.body.vel[2] -= Math.cos(p.yaw) * 4;
        if (++clangs === 2) s.screen.goal('His armour turns the blade. Let him charge, and step aside');
      },
      winded: () => s.screen.goal('Now. Cut the strap'),
      strap: (f, left) => {
        s.cue('strap', 'daihachi');
        s.fx.sparks([f.actor.pos[0], f.actor.pos[1] + 1.3, f.actor.pos[2]], 26);
        for (const n of PIECES[2 - left]) foe.p.hide.add(n);
        const [x, , z] = f.actor.pos, a = f.actor.yaw + 1.6;
        Object.assign(s.thing(`plate${left}`, plate([[0.27, 0.27, 0.29], [0.40, 0.165, 0.08], [0.44, 0.075, 0.055]][left])), { at: [x + Math.sin(a) * 0.9, s.physics.groundHeight(x, z) + 0.01, z + Math.cos(a) * 0.9], turn: [0.1, a, 0.15] });
        s.screen.goal(left ? 'Let him charge again' : undefined);
      },
    });
    s.play({ goal: 'Bring down the Iron Boar', close: true });
    s.hero.p.alert = 1e9;
    yield { play: () => fight.over && fight.hp > 0 };
    s.pace = 0.35;
    yield* s.linger(0.6);
    s.pace = 1;

    s.film();
    s.fight = null;
    const h = s.hero;
    s.put('daihachi', 10.4, 14.8, 180);
    for (const n of PIECES.flat()) foe.p.hide.add(n);
    foe.p.hide.add('weapon');
    foe.p.drawn = false;
    foe.do('beaten');
    s.put('toma', 10.6, 12.6, 0);
    h.p.drawn = true;
    s.put('suzu', 14.6, 16.6, 215);
    s.who('suzu').p.hide.add('weapon');
    s.shot([13.6, y + 1.1, 11.6], [10.6, y + 0.85, 14.0], 40);
    yield 1.2;
    s.on('daihachi', { angle: 18, dist: 1.7, up: 1.02, rise: 0.1 });
    yield* s.say('Daihachi', 'Ten years a coward! You could’ve stayed dead! Who digs himself up?');
    h.p.play('sheathe');
    s.on('toma', { angle: 24, dist: 1.5, up: 1.54, rise: -0.12 });
    yield 1.7;
    yield* s.say('Toma', 'Someone who forgot to do his job.');
    s.shot([14.3, y + 0.55, 14.9], [12.3, y + 0.42, 15.05], 40);
    yield* s.walk('toma', [[11.9, 13.4], [12.3, 14.62]], { speed: 1.9, face: 0 });
    h.do('pickup');
    yield 0.75;
    s.things.get('tags').visible = false;
    s.cue('wood');
    yield 1.1;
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
  },
  *run(s) {
    const y = s.hero.pos[1], her = s.who('suzu').pos;
    // His breakfast, in her hands.
    const bowl = s.thing('bowl', (mb) => { mb.paint(MAT.CERAMIC, [0.34, 0.24, 0.20]).lathe([[0.030, -0.030], [0.034, -0.024], [0.066, 0.022], [0.060, 0.022], [0, 0.004]], 18); mb.paint(MAT.CLOTH, [0.86, 0.83, 0.74]).blob([0, 0.014, 0], 0.052, 0.020, 0.052, 0.2, 2, 12); });
    bowl.at = [her[0] + 0.31, her[1] + 0.765, her[2] - 0.055];
    s.shot([31.5, y + 1.6, 12.4], [25.4, y + 0.9, 8.8], 36);
    s.screen.black(false, 2.2);
    s.shot([28.6, y + 1.0, 9.6], [25.7, y + 0.8, 8.2], 34, 7);
    yield 3.4;
    for (const [i, name] of NAMES.entries()) {
      if (i === 1) s.shot([27.4, y + 0.95, 8.9], [25.8, y + 0.85, 8.2], 26, 6);
      if (i === 4) s.shot([26.5, y + 1.15, 7.2], [25.95, y + 0.95, 8.2], 26);
      if (i === 6) s.on('toma', { angle: 16, dist: 1.15, up: 0.98, rise: 0.02 });
      yield* s.press(i ? 'Next' : 'Wash the mud off');
      s.hero.do('rinse');
      s.hero.p.queue = 'kneel';
      yield 1.5;
      yield* s.say('Toma', name, { time: i === 6 ? 2.6 : 1.7 });
    }
    s.shot([29.5, y + 1.9, 5.4], [24.6, y + 0.9, 11.4], 38);
    yield* s.say(null, 'Nobody has said them aloud in ten years.');
    yield 0.6;
    s.hero.stop();
    yield 0.8;
    yield* s.walk('toma', [[24.9, 8.4], [25.2, 11.6]], { speed: 1.6, face: Math.PI * 0.97 });
    s.hero.look(s.who('suzu'));
    s.on('suzu', { angle: 34, dist: 1.7, up: 0.98 });
    yield* s.say('Suzu', 'Sixty days. Seven houses. You don’t even have a map.');
    s.on('toma', { angle: 22, dist: 1.5, up: 1.54 });
    yield* s.say('Toma', 'Do you?');
    s.on('suzu', { angle: 20, dist: 1.25, up: 1.02 });
    yield* s.say('Suzu', 'I stole one.');
    yield 0.5;
    s.hero.p.hat = true;
    s.put('toma', 10.5, 1.6, -90); s.put('suzu', 11.6, 2.5, -90);
    s.hero.go([[-6, 1.5]], { speed: 1.5 }); s.who('suzu').go([[-5, 2.3]], { speed: 1.5 });
    s.shot([14.2, ground(s, 14, 2) + 1.5, 0.6], [6, ground(s, 6, 2) + 1.3, 1.9], 36);
    s.shot([14.2, ground(s, 14, 2) + 3.6, 0.4], [2, ground(s, 2, 2) + 1.4, 1.4], 40, 7);
    yield 5.4;
    yield* s.black(true, 1.6);
  },
};

// ---------------------------------------------------------------- the last shot

const paper = {
  id: 'paper', name: 'A room of white paper', map: 'paper-room',
  setup(s) {
    s.place('paper-room');
    s.hero.visible = false;
    s.put('toma', 0, 3.4, 180);
    s.hero.visible = false;
    const m = s.put('mumei', 0, -1.5, 0);
    m.p.hat = false;
    m.p.drawn = true;
    m.do('polish');
    s.put('messenger', 0.5, 3.2, 180);
    const mask = m.p.meshes.hat;
    s.meshes.set('mask', mask);
    const y = ground(s, 0, 0);
    // The mask is modelled at head height, so it is laid down on the table from there.
    Object.assign(s.thing('mask', () => {}), { at: [0.95, y + 0.43, 1.05], turn: [-Math.PI / 2, 0, 0], size: 1 });
  },
  *run(s) {
    const y = s.who('mumei').pos[1], m = s.who('mumei'), mask = s.things.get('mask');
    s.shot([-0.9, y + 0.85, 0.5], [0.15, y + 0.72, -1.1], 26);
    s.screen.black(false, 2);
    yield 3.4;
    s.shot([2.6, y + 1.3, 3.3], [-0.2, y + 0.8, -1.2], 40, 6);
    s.who('messenger').go([[0.3, 1.4]], { speed: 1.5, face: Math.PI });
    yield () => !s.who('messenger').walking;
    s.who('messenger').arrive();
    s.who('messenger').do('kneelLow');
    yield 1.4;
    yield* s.say('Messenger', 'My lord. The eighth one lives.');
    s.shot([0.7, y + 0.75, 0.2], [0, y + 0.85, -1.4], 30);
    m.p.drawn = false;
    m.p.relax();
    m.do('maskOn');
    m.p.queue = 'kneel';
    yield 0.6;
    mask.visible = false;
    s.on('mumei', { angle: 12, dist: 1.5, up: 0.98, rise: -0.05, fov: 24, time: 3.4 });
    yield 0.92;
    m.p.hat = true;
    yield 3.0;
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
