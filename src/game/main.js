import { AudioEngine } from '../engine/audio.js';
import { angleDelta, clamp } from '../engine/math.js';
import { Renderer } from '../engine/renderer.js';
import { MAX_LIGHTS } from '../engine/shaders.js';
import { findMap } from '../maps/index.js';
import { GameCamera } from './camera.js';
import { Editor } from './editor.js';
import { Effects } from './effects.js';
import { Governor } from './governor.js';
import { Input } from './input.js';
import { Level } from './level.js';
import { MapMenu } from './menu.js';
import { Player } from './player.js';
import { LOOPS, LOOP_PAD, SHOTS } from './sounds.js';
import { Soundscape } from './soundscape.js';
import episode1 from './story/episode1.js';
import { Screen, Title } from './story/screen.js';
import { Stage } from './story/stage.js';
import { Weather } from './weather.js';

const STEP = 1 / 120;
const FADE = 0.35;               // seconds to fade out before a map change
const FIRST_MAP = 'temple';
const STORY = /^episode-1(?:\/(\w+))?$/;     // #episode-1 is the title screen, #episode-1/square starts at a part
const $ = (q) => document.querySelector(q);

function start() {
  const canvas = $('#game'), hint = $('#hint'), veil = $('#veil'), title = $('#title');
  const renderer = new Renderer(canvas);
  const effects = new Effects(renderer);
  const player = new Player(renderer, effects);
  const camera = new GameCamera();
  const input = new Input(canvas);
  const weather = new Weather(matchMedia('(prefers-reduced-motion: reduce)').matches);
  const governor = new Governor(renderer);
  const audio = new AudioEngine('sounds', SHOTS, LOOPS, LOOP_PAD), sound = new Soundscape(audio);
  effects.cue = (name, detail) => { sound.cue(name, detail); story?.heard(name); };
  audio.load();
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => audio.resume());
  document.addEventListener('visibilitychange', () => (document.hidden ? audio.suspend() : audio.resume()));
  bindVolume(audio);
  let story = null, level = null, trip = null, last = performance.now(), debt = 0, time = 0, jumpBuffer = 0, wasGuard = false, wasHeavy = false;

  /** Swap in a map. `spot(def)` says where the hero appears; without it he stays put. */
  function load(map, spot) {
    const next = new Level(renderer, map, effects, weather.wind);
    level?.dispose();
    level = next;
    sound.enter(level.world);
    if (!spot) { player.physics = level.physics; return; }
    const { bounds } = level.def, at = spot(level.def);
    player.enter(level.physics, at.x, at.z, Math.atan2((bounds.x0 + bounds.x1) / 2 - at.x, (bounds.z0 + bounds.z1) / 2 - at.z));
    camera.frame(level.def.view);
    camera.snap(player.pos, level.physics.groundHeight(at.x, at.z), player.yaw);
    weather.begin(level.def.weather);
    sound.cue('arrive');
    title.textContent = level.def.name;
    title.classList.remove('show');
    void title.offsetWidth;      // restart the animation
    title.classList.add('show');
    document.title = `${level.def.name} - ASCII Ronin`;
  }

  // ---------------------------------------------------------------- the story
  const progress = {
    get: (id) => localStorage.getItem(`ascii-ronin-${id}`),
    set: (id, part) => localStorage.setItem(`ascii-ronin-${id}`, part),
  };
  story = new Stage({
    renderer, fx: effects, player, camera, weather, screen: new Screen(), store: progress, getLevel: () => level, music: (on) => { if (story && sound.playing !== on) story.heard(on ? 'drums' : 'hush'); sound.playing = on; },
    loadMap(id) {
      level?.dispose();
      level = new Level(renderer, findMap(id), effects, weather.wind);
      sound.enter(level.world);
    },
  });
  camera.steady = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const captions = $('#captions');
  captions.value = story.screen.captions = localStorage.getItem('ascii-ronin-captions') ?? 'all';
  captions.addEventListener('change', () => { story.screen.captions = captions.value; localStorage.setItem('ascii-ronin-captions', captions.value); story.screen.line(); story.screen.sound(); });
  story.onEnd = () => { progress.set(episode1.id, episode1.parts[0].id); openTitle(true); };
  const opening = new Title({
    begin: () => tell(episode1.parts[0].id), resume: () => tell(progress.get(episode1.id)),
    explore: () => travel(FIRST_MAP),
  });
  let ready = null;                    // everyone in the episode, once they are built
  function openTitle(again = false) {
    story.backdrop();
    story.titled = true;
    document.body.classList.add('telling');
    const at = episode1.parts.findIndex((p) => p.id === progress.get(episode1.id));
    opening.show({ name: `Episode 1: ${episode1.name}`, saved: at > 0 ? episode1.parts[at].name : null, again });
    input.enabled = false;
    input.unlock();
    document.title = 'The Eighth Name - ASCII Ronin';
  }
  /** Start the episode at a part, once its people are there. */
  async function tell(part) {
    opening.loading(0);
    ready ??= story.prepare(episode1.people, (k) => opening.loading(k));
    await ready;
    if (!story.titled) return;         // went somewhere else while waiting
    story.titled = false;
    opening.hide();
    input.enabled = true;
    input.down.clear();
    story.director.start(episode1, part);
    updateMouse();
  }

  /** Load a map by id. `from` is the map the hero walked out of, if any. */
  function enterMap(id, from) {
    const told = STORY.exec(id);
    if (told) {
      if (story.active) story.leave();
      openTitle();
      history.replaceState(null, '', '#episode-1');
      if (told[1]) tell(told[1]);
      return;
    }
    if (story.active || story.titled) {
      story.leave();
      story.titled = false;
      document.body.classList.remove('telling');
      opening.hide();
      input.enabled = true;
      camera.film(null);
    }
    const map = findMap(id) ?? findMap(FIRST_MAP);
    load(map, (def) => (from ? Level.arrival(def, from) : def.start));
    history.replaceState(null, '', `#${map.id}`);
  }

  /** Fade to black, change maps, fade back in. */
  function travel(id, from) {
    if (trip) return;
    trip = { id, from, t: 0 };
    veil.classList.add('dark');
  }
  function updateTrip(dt) {
    if (!trip) {
      const gate = !editor.active && !story.active && !story.titled && level.exitAt(player.pos);
      if (gate) {
        sound.cue('gate', { pos: player.pos });
        travel(gate.to, level.def.id);
      }
      return;
    }
    trip.t += dt;
    if (trip.t < FADE) return;
    enterMap(trip.id, trip.from);
    trip = null;
    veil.classList.remove('dark');
  }

  const pickGround = (x, y) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const at = (height) => camera.pick((x / w) * 2 - 1, 1 - (y / h) * 2, w / h, height);
    const p = at(player.pos[1]);
    return at(level.world.terrain.surface(p[0], p[2]));      // second pass follows the slope
  };
  const editor = new Editor(renderer, $('#editor'), { getLevel: () => level, rebuild: (map) => { load(map); sound.cue('place'); }, pick: pickGround });
  const menu = new MapMenu($('#maps'), { open: (id) => travel(id), onToggle: (shown) => { if (shown) input.unlock(); input.enabled = !shown && !story.titled; input.down.clear(); sound.cue('page'); } });

  /** How the picture is drawn: ASCII characters, the painted look, or the 3D picture as it is. */
  const STYLES = ['ascii', 'painted', 'plain'];
  const styles = $('#style');
  function setStyle(style) {
    if (!STYLES.includes(style)) style = 'ascii';
    styles.value = style;
    renderer.raw = style === 'plain';
    renderer.style = style === 'painted' ? 'painted' : 'ascii';
    localStorage.setItem('ascii-ronin-style', style);
  }
  setStyle(localStorage.getItem('ascii-ronin-style'));
  styles.addEventListener('change', () => setStyle(styles.value));

  /** The third-person view needs the mouse, but menus and the editor need the cursor. */
  function updateMouse() {
    input.wantsLock = camera.chasing && !editor.active;
    if (!input.wantsLock) input.unlock();
  }
  function setView() {
    camera.toggle(player.yaw);
    localStorage.setItem('ascii-ronin-view', camera.mode);
    updateMouse();
  }
  // Mouse capture is only granted straight from a key press or click, not from the game loop.
  addEventListener('keydown', (e) => { if (e.code === 'KeyC' && !e.repeat && input.enabled && !camera.chasing && !editor.active) input.lock(); });

  player.onSlash = (at, yaw, move) => { story.struck(at, yaw, move); swing(at, yaw, move); };
  const swing = (at, yaw, { wide, blunt }) => level.slash(at, yaw, (x, z, reach) => {
    const dx = x - at[0], dz = z - at[2], d = Math.hypot(dx, dz);
    return d < reach && (d < 0.5 || Math.abs(angleDelta(yaw, Math.atan2(dx, dz))) < (wide ? 4 : blunt ? 0.7 : 1.6));
  }, blunt);

  /** Where he should strike or guard: away from the camera behind him, or at the cursor from above. */
  const aim = ({ x, y } = input.pointer) => {
    if (camera.chasing) return camera.facing;
    const w = canvas.clientWidth, h = canvas.clientHeight, p = camera.pick((x / w) * 2 - 1, 1 - (y / h) * 2, w / h, player.pos[1] + 0.9);
    return Math.atan2(p[0] - player.pos[0], p[2] - player.pos[2]);
  };
  const EVERYDAY = ['bow', 'sit', 'pray', 'lie', 'drink', 'tags', 'pickup', 'talk', 'brim'];

  const handle = (e) => {
    if (story.key(e.code)) return;
    if (e.code === 'KeyJ') player.startSlash(story.assist());
    else if (e.code === 'Click') {
      if (editor.active) return editor.place(e);
      player.startSlash(story.assist(aim(e)));
    } else if (e.code === 'RightClick') { if (editor.active) editor.remove(e); }
    else if (e.code === 'Space') jumpBuffer = 0.12;
    else if (e.code === 'KeyC') setView();
    else if (e.code === 'KeyF') setStyle(STYLES[(STYLES.indexOf(styles.value) + 1) % STYLES.length]);
    else if (e.code === 'KeyR') weather.toggle();
    else if (e.code === 'KeyM') menu.toggle(level.def.id);
    else if (e.code === 'KeyE') { editor.toggle(); updateMouse(); }
    else if (e.code === 'KeyQ') { if (editor.active) editor.rotate(); else player.dodge(input.moving ? camera.toWorld(input.move) : undefined); }
    else if (e.code === 'KeyT') player.thrust(story.assist(aim()));
    else if (e.code === 'KeyG') player.kick(story.assist(aim()));
    else if (e.code === 'KeyX') player.toggleSword();
    else if (/^Digit[1-9]$/.test(e.code)) player.act(EVERYDAY[e.code.slice(5) - 1]);
    else if (e.code === 'KeyN') audio.setMuted(!audio.muted);
    else if (e.code === 'KeyV') setStyle(styles.value === 'plain' ? 'ascii' : 'plain');
    else if (e.code === 'BracketLeft') renderer.cellCss = Math.max(3, renderer.cellCss - 1);
    else if (e.code === 'BracketRight') renderer.cellCss = Math.min(16, renderer.cellCss + 1);
    else if (e.code === 'KeyH') hint.hidden = !hint.hidden;
  };

  /** Nearest lights to the hero. They fade out before losing their slot, so none pop. */
  const pickLights = (time, at) => {
    const near = [...level.lights, ...story.lamps]
      .map((l) => ({ l, d: Math.hypot(l.pos[0] - at[0], l.pos[2] - at[2]) }))
      .sort((a, b) => a.d - b.d);
    const limit = Math.min(24, near[MAX_LIGHTS]?.d ?? 24);
    return near.slice(0, MAX_LIGHTS).map(({ l, d }) => {
      const flicker = 1 + l.flicker * (Math.sin(time * 9 + l.phase) * 0.5 + Math.sin(time * 15.7 + l.phase * 2) * 0.5);
      const k = flicker * clamp((limit - d) / 2.5, 0, 1);
      // Flames lean about, which makes the shadows around a fire dance.
      const pos = l.sway ? [l.pos[0] + Math.sin(time * 5.3) * l.sway, l.pos[1] + Math.sin(time * 7.7) * l.sway, l.pos[2] + Math.cos(time * 4.1) * l.sway] : l.pos;
      return { id: l, pos, radius: l.radius, halo: l.halo ?? 1, color: l.base.map((c) => c * k * level.def.look.lamps) };
    });
  };

  /** Everyone whose feet press down the grass. */
  const walkers = () => {
    const feet = (p, reach = 0.56) => (p.body.grounded ? [{ pos: p.body.pos, vel: p.body.vel, reach, weight: 0.97 }] : []);
    const people = story.active || story.titled ? [...story.people.values()].filter((a) => a.visible && a !== story.hero).flatMap((a) => feet(a.p, 0.56 * (a.p.size ?? 1))) : [];
    return [...(player.doing === 'lie' || player.action?.move.down ? [{ pos: player.body.pos, vel: [0, 0, 0], reach: 1.1, weight: 1 }] : feet(player)), ...people];
  };

  function frame(now) {
    // The first frame's timestamp can be older than `last`, and time must never run backwards.
    const dt = clamp((now - last) / 1000, 0, 0.05);
    if (now > last) governor.frame((now - last) / 1000);
    last = now;
    advance(dt);
    requestAnimationFrame(frame);
  }

  // A fight should not go on behind a menu or another window.
  let away = false;
  addEventListener('blur', () => { away = true; });
  for (const e of ['focus', 'pointerdown', 'keydown']) addEventListener(e, () => { away = false; });

  function advance(real) {
    const told = story.active || story.titled;
    if (story.active && (menu.dialog.open || away)) real = 0;
    const dt = story.active ? real * story.tempo : real;
    time += dt;
    input.take().forEach(handle);
    updateTrip(dt);
    jumpBuffer -= dt;
    if (jumpBuffer > 0 && player.jump()) jumpBuffer = 0;

    camera.turn(...input.takeMouse());
    const keys = input.move, move = camera.toWorld(keys);
    // Buttons that act for as long as they are held.
    const steer = !told || story.playing;
    const guard = steer && !editor.active && (input.down.has('KeyL') || input.guard), heavy = steer && input.down.has('KeyK');
    if (guard !== wasGuard) player.guard(wasGuard = guard);
    if (heavy !== wasHeavy) player.heavy(wasHeavy = heavy, aim());
    if (steer) player.face(aim(), dt);
    for (debt += dt; debt >= STEP; debt -= STEP) {
      if (told) story.step(STEP, move, input.run); else player.step(STEP, move, input.run);
      level.physics.stepBodies(STEP);
      level.props.afterStep();
    }
    renderer.resize();
    weather.update(dt);
    level.update(dt, player, time);
    if (told) story.update(dt, real, input.down.has('Enter'));
    const heroItems = told && !story.hero.visible ? [] : player.pose(dt, debt / STEP, time, weather.wind), focus = told ? story.focus : player.pos;
    effects.ambient(dt, focus, weather);
    effects.update(dt, time, weather);
    const hero = { pos: player.pos, vel: player.body.vel, yaw: player.yaw, moving: keys[0] !== 0 || keys[1] !== 0 };
    camera.update(dt, hero, level.physics, renderer.w, renderer.h);
    if (told) story.overlay(renderer.w, renderer.h);

    sound.update(dt, player, camera, weather);

    renderer.render({
      dt, time, camera, hero: focus, lights: pickLights(time, focus), walkers: walkers(), particles: effects.inst,
      items: [level.ground, ...heroItems, ...(told ? story.items(dt, debt / STEP, time, weather.wind) : []), ...level.items(), ...editor.items(input.pointer)],
      weather, look: level.def.look, ripples: effects.rippleData,
      worldShift: camera.shift,
      heroShift: camera.toScreen(focus, renderer.w, renderer.h),
    });
  }

  if (localStorage.getItem('ascii-ronin-view') === 'chase') { camera.toggle(0); camera.blend = 1; updateMouse(); }
  enterMap(location.hash.slice(1) || episode1.id);
  addEventListener('hashchange', () => travel(location.hash.slice(1)));
  requestAnimationFrame(frame);
  // Handy in the console, and used to drive the game from automated checks.
  window.game = {
    story, tell, player, camera, renderer, input, weather, effects, governor, audio, sound, editor, menu, advance, travel, load, enterMap,
    get level() { return level; },
  };
}

/** The volume slider in the map menu. The setting is remembered in this browser. */
function bindVolume(audio) {
  const slider = $('#volume'), key = 'ascii-ronin-volume';
  const saved = localStorage.getItem(key);
  if (saved !== null) audio.setVolume(Number(saved));
  slider.value = audio.volume;
  slider.addEventListener('input', () => {
    audio.setMuted(false);
    audio.setVolume(Number(slider.value));
    localStorage.setItem(key, slider.value);
  });
}

try {
  start();
} catch (err) {
  const box = $('#error');
  box.hidden = false;
  box.textContent = err.message;
  throw err;
}
