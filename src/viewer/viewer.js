import { clamp, cross, lerp, lookAt, mul, normalize, perspective, project, sub } from '../engine/math.js';
import { MAT } from '../engine/materials.js';
import { MeshBuilder } from '../engine/mesh.js';
import { Renderer } from '../engine/renderer.js';
import { MAX_RIPPLES } from '../engine/shaders.js';
import { MOVES, dodge } from '../game/moves.js';
import { CAST, NAMES, person } from '../game/cast/index.js';
import { Player } from '../game/player.js';

/** A studio for looking at characters up close: a plain floor, soft lamps and a camera that orbits. */
const FOV = (24 * Math.PI) / 180;
const LOOK = {
  sun: [0.62, 0.57, 0.50], dir: [0.45, 0.62, 0.72], sky: [0.085, 0.10, 0.135], earth: [0.050, 0.042, 0.038],
  mist: 0, snow: 0, paper: 0.9, lamps: 1, beams: [], blades: [[0, 0, 0], [0, 0, 0]], ripe: [0, 0, 0],
};
const LIGHTS = [
  { pos: [-2.4, 2.3, -1.8], radius: 7, halo: 0, color: [0.8, 1.05, 1.6] },     // cool light from behind, for the outline
  { pos: [2.6, 1.2, 1.6], radius: 6, halo: 0, color: [0.55, 0.35, 0.20] },
];
/** Camera framings: height looked at, distance, and turn around the figure in degrees. */
const VIEWS = {
  full: [0.93, 5.0, 24], face: [1.60, 1.25, 18], chest: [1.22, 1.9, 24], belt: [0.98, 1.6, 40], hands: [0.95, 1.7, -40], feet: [0.22, 1.7, 30], back: [1.0, 4.6, 200],
};
const FLAT = { groundHeight: () => 0, supportHeight: () => 0, waterHeight: () => -9, moveCharacter() {} };
const SILENT = { cue() {}, dust() {}, spark() {}, sparks() {} };
const slide = (side, ahead) => (p) => p.play('dodge', dodge(side, ahead));
const armed = (name) => (p) => { p.drawn = true; p.play(name); };
const calm = (name) => (p) => { p.drawn = false; p.play(name); };
/** The buttons for one person: `walk` and `run` keep going, the rest play again after a pause. */
function motions({ weapon, parts, moves = {}, signature = {} }) {
  const move = (name) => moves[name] ?? MOVES[name], list = (entries) => Object.fromEntries(Object.entries(entries).map(([label, name]) => [label, { play: (move(name).sword === 'out' ? armed : calm)(name), forever: !!move(name).loop }]));
  const sword = weapon?.kind === 'sword', melee = weapon && weapon.kind !== 'bow';
  return {
    ...(Object.keys(signature).length && { 'Their own': list(signature) }),
    Moving: { Stand: {}, Walk: { move: [0, 1] }, Run: { move: [0, 1], run: true }, ...(weapon && { 'Guard stance': { stance: true }, 'Guard walk': { stance: true, move: [0, 1] }, 'Armed run': { drawn: true, move: [0, 1], run: true } }) },
    Combat: {
      ...(melee && { 'Cut chain': { chain: true }, 'Heavy cut': { hold: 0.9, play: armed('heavy') }, Thrust: { play: armed('thrust') }, 'Running cut': { play: armed('rush') }, 'Falling cut': { play: armed('drop') } }),
      ...(sword && { 'Draw and cut': { play: calm('draw') } }),
      ...(weapon && { [sword ? 'Sheathe' : 'Put away']: { play: armed('sheathe') } }),
      ...(melee && { Guard: { hold: 1.4, play: armed('guard') }, Parry: { play: armed('parry') }, Block: { play: armed('block') } }),
      Kick: { play: (p) => { p.drawn = !!weapon; p.play('kick'); } },
      'Dodge back': { play: slide(0, -1) }, 'Dodge left': { play: slide(1, 0) }, 'Dodge right': { play: slide(-1, 0) }, 'Dodge ahead': { play: slide(0, 1) },
      Hurt: { play: calm('hurt') }, 'Knocked down': { play: calm('fall'), stay: 2.2 }, Die: { play: calm('die'), stay: 4.5 },
    },
    Everyday: list({ Bow: 'bow', Sit: 'sit', Pray: 'pray', 'Lie down': 'lie', ...(parts.gourd && { Drink: 'drink' }), ...(parts.tag && { 'Name tags': 'tags' }), ...(parts.cords && { Hat: 'brim' }), 'Pick up': 'pickup', Talk: 'talk', Point: 'point', Nod: 'nod', Refuse: 'refuse', 'Look around': 'look' }),
  };
}
const $ = (q) => document.querySelector(q);

function floor(renderer) {
  const mb = new MeshBuilder();
  mb.paint(MAT.WOOD, [0.17, 0.16, 0.18]).lathe([[1.32, -0.12], [1.25, 0], [0, 0]], 64);
  // A dim wall all round, so dark clothes stand out from it.
  mb.paint(MAT.FIRE, [0.020, 0.023, 0.030]).lathe([[0, -14], [24, -13], [24, 16], [0, 22]], 32);
  return { mesh: renderer.mesh(mb.build()), static: true };
}

function start() {
  const canvas = $('#stage'), renderer = new Renderer(canvas), stage = floor(renderer);
  let player = null, MOTIONS = {}, loading = 0;
  const met = new Map();
  const cam = { y: 0.93, d: 5, turn: 24, tilt: 5 };
  let goal = { ...cam }, motion = {}, time = 0, clock = 0, idle = 0, pace = 1, last = performance.now();

  function setStyle(style) {
    const raw = style === 'model';
    renderer.raw = raw;
    renderer.style = style === 'painted' ? 'painted' : 'ascii';
    // The plain 3D picture has no smoothing of its own, so draw it at double size and shrink it.
    canvas.classList.toggle('double', raw);
    for (const b of document.querySelectorAll('[data-style]')) b.setAttribute('aria-pressed', b.dataset.style === style);
  }
  const find = (label) => Object.values(MOTIONS).map((group) => group[label]).find(Boolean);
  function setMotion(label) {
    motion = find(label);
    clock = idle = 0;
    player.drawn = !!(motion.stance || motion.drawn || motion.chain);
    player.held = player.guarding = false;
    player.queue = player.buffer = null;
    if (player.action) { player.blendOver(0.3); player.leave(); }
    motion.play?.(player);
    for (const b of document.querySelectorAll('[data-motion]')) b.setAttribute('aria-pressed', b.dataset.motion === label);
  }
  /** Keep the chosen motion going. */
  function drive(dt) {
    clock += dt;
    player.quiet = 0;
    if (motion.stance) player.alert = 1;
    if (motion.hold) player.held = clock < motion.hold;
    if (motion.chain && !player.busy) { if (player.doing || (idle += dt) > 0.5) { idle = 0; player.startSlash(); } }
    if (motion.play && !motion.forever) {
      if (player.action?.move.down) { if (clock > motion.stay) player.getUp(); }
      else if (!player.action && !player.queue && (idle += dt) > 0.7) { clock = idle = 0; motion.play(player); }
    }
    player.step(dt, motion.move ?? [0, 0], motion.run);
  }
  function setView(name, now = false) {
    const [y, d, turn] = VIEWS[name], { size, figure } = player, top = name === 'face' ? (1.47 + (y - 1.47) * (figure.head ?? 1)) : y;
    goal = { y: top * size, d: d * (name === 'full' || name === 'back' ? Math.max(1, size) : size) * (figure.roomy ?? 1), turn, tilt: name === 'full' || name === 'back' ? 5 : 3 };
    if (now) Object.assign(cam, goal);
  }
  document.addEventListener('click', ({ target }) => {
    const { style, motion: m, view } = target.dataset ?? {};
    if (style) setStyle(style);
    if (m) setMotion(m);
    if (view) setView(view);
    if (target.dataset?.person) show(target.dataset.person);
    if (target.id === 'remove') { player.hat = !player.hat; target.setAttribute('aria-pressed', !player.hat); }
    if (target.dataset?.slow !== undefined) { pace = pace === 1 ? 0.25 : 1; target.setAttribute('aria-pressed', pace < 1); }
  });
  canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId));
  canvas.addEventListener('pointermove', (e) => {
    if (!e.buttons) return;
    goal.turn -= e.movementX * 0.45;
    goal.tilt = clamp(goal.tilt + e.movementY * 0.3, -12, 70);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    goal.d = clamp(goal.d * Math.exp(e.deltaY * 0.001), 0.7, 8);
  }, { passive: false });

  function camera() {
    const a = (cam.turn * Math.PI) / 180, p = (cam.tilt * Math.PI) / 180, target = [0, cam.y, 0];
    const eye = [Math.sin(a) * Math.cos(p) * cam.d, cam.y + Math.sin(p) * cam.d, Math.cos(a) * Math.cos(p) * cam.d];
    eye[1] = Math.max(eye[1], 0.06);
    const near = 0.2, far = 60, forward = normalize(sub(target, eye)), right = normalize(cross(forward, [0, 1, 0])), up = cross(right, forward);
    return { eye, forward, right, up, near, far, fov: FOV, blend: 0, viewProj: mul(perspective(FOV, renderer.w / renderer.h, near, far), lookAt(eye, target)) };
  }

  function draw(dt) {
    if (!player) return;
    time += dt;
    for (const k of Object.keys(cam)) cam[k] = lerp(cam[k], goal[k], 1 - Math.exp(-9 * dt));
    if (!still) drive(dt);
    renderer.resize();
    const breeze = [Math.sin(time * 0.9) * 0.6, -0.5 + Math.sin(time * 1.7) * 0.4];
    const items = player.pose(dt, 1, time, () => breeze), view = camera();
    const at = project(view.viewProj, [0, 1, 0]), shift = [(at[0] * 0.5 + 0.5) * renderer.w, (at[1] * 0.5 + 0.5) * renderer.h];
    renderer.render({
      dt, time, camera: view, hero: [0, 0, 0], lights: LIGHTS, grass: [], particles: { count: 0 }, items: [stage, ...items],
      weather: { rain: 0, snow: 0, wet: 0, flash: 0, gust: 1 }, look: LOOK, ripples: new Float32Array(MAX_RIPPLES * 4), worldShift: shift, heroShift: shift,
    });
  }
  function frame(now) {
    if (!paused) draw(clamp((now - last) / 1000, 0, 0.05) * pace);
    last = now;
    requestAnimationFrame(frame);
  }
  /** Bring someone on stage. */
  async function show(id) {
    const turn = ++loading;
    for (const b of document.querySelectorAll('[data-person]')) b.setAttribute('aria-pressed', b.dataset.person === id);
    $('#role').textContent = 'One moment...';
    if (!met.has(id)) {
      const figure = await person(id);
      await new Promise((done) => setTimeout(done, 20));      // let the button light up before the heavy work
      if (turn !== loading) return;
      met.set(id, new Player(renderer, SILENT, figure));
    }
    if (turn !== loading) return;
    player = met.get(id);
    player.enter(FLAT, 0, 0, 0);
    const { figure } = player;
    $('h1').textContent = figure.name;
    $('#role').textContent = figure.role;
    $('#about').textContent = figure.about;
    $('#remove').hidden = !player.meshes.hat || !figure.reveal;
    $('#remove').textContent = figure.reveal ?? '';
    $('#remove').setAttribute('aria-pressed', !player.hat);
    MOTIONS = motions(figure);
    $('#moves').replaceChildren(...Object.entries(MOTIONS).map(([title, group]) => {
      const box = document.createElement('div'), head = document.createElement('h2');
      head.textContent = title;
      box.append(head, ...Object.keys(group).map((label) => { const b = Object.assign(document.createElement('button'), { textContent: label }); b.dataset.motion = label; return b; }));
      return box;
    }));
    setMotion('Stand');
    setView('full', true);
    history.replaceState(null, '', `#${id}`);
  }
  $('#people').append(...CAST.map(({ group, people }) => {
    const box = document.createElement('div'), head = document.createElement('h2');
    head.textContent = group;
    box.append(head, ...Object.keys(people).map((id) => { const b = Object.assign(document.createElement('button'), { textContent: NAMES[id] }); b.dataset.person = id; return b; }));
    return box;
  }));
  let paused = false, still = false;
  setStyle('model');
  const first = show(NAMES[location.hash.slice(1)] ? location.hash.slice(1) : 'toma');
  requestAnimationFrame(frame);
  window.viewer = { MOVES, frameOnly() { still = true; time = 2; draw(0); still = false; }, pause(v) { paused = v; }, first, show, get player() { return player; }, renderer, cam, setView, setStyle, setMotion, draw, set(v) { Object.assign(goal, v); Object.assign(cam, goal); } };
}

try { start(); } catch (err) {
  $('#error').hidden = false;
  $('#error').textContent = err.message;
  throw err;
}
