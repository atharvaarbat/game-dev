import { add, clamp, lerp, mul, rotX, rotY, rotZ, scaling, translation } from '../../engine/math.js';
import { MeshBuilder } from '../../engine/mesh.js';
import { LOOKS } from '../../maps/format.js';
import { person } from '../cast/index.js';
import { Actor, cast } from './actor.js';
import { Fight } from './combat.js';
import { Director } from './director.js';

const LIGHT = ['sun', 'dir', 'sky', 'earth', 'mist', 'paper', 'lamps', 'sound'];
const SKIP = 0.8;                        // seconds to hold the key
const ease = (t) => t * t * (3 - 2 * t);
/** Reading time for a line of dialogue. */
export const reading = (text) => clamp(1.3 + text.length * 0.052, 1.9, 7);

/**
 * Everything a script can use: people, things, the camera, words on screen, light and weather. Scripts get it
 * as `s`. Methods starting with * wait and are called with yield*.
 */
export class Stage {
  /** `game`: { renderer, fx, player, camera, weather, screen, loadMap(id) -> level, getLevel(), music(on), store } */
  constructor(game) {
    Object.assign(this, game);
    this.hero = new Actor('toma', game.player);
    this.people = new Map();             // everyone built so far, kept between parts
    this.things = new Map();
    this.meshes = new Map();
    this.lamps = [];
    this.director = new Director(this);
    this.clock = 0;
    this.pace = 1;
    this.freeze = 0;
    this.hold = 0;
  }
  get active() { return this.director.active; }
  /** The hero may be steered. */
  get playing() { return this.active && !this.director.filming && !this.director.failed; }
  get skipping() { return this.director.skipping; }
  get level() { return this.getLevel(); }
  get physics() { return this.level.physics; }

  /** Load and build everyone an episode needs, a person at a time so the page stays alive. */
  async prepare(ids, onStep = () => {}) {
    for (const [i, id] of ids.entries()) {
      const [who, figure = who] = id.split(':');
      if (!this.people.has(who)) { this.people.set(who, cast(this.renderer, this.fx, who, await person(figure))); this.people.get(who).visible = false; }
      onStep((i + 1) / ids.length);
      await new Promise((r) => setTimeout(r));
    }
  }

  // ---------------------------------------------------------------- between parts

  clear() {
    for (const a of this.people.values()) { a.visible = false; a.free = false; a.lazy = 1; a.route = null; Object.assign(a.p, { hide: new Set(a.p.figure.hide), drawn: false, alert: 0, onSlash() {} }); a.p.relax(); }
    const { p } = this.hero;
    p.hide = new Set(p.figure.hide);
    Object.assign(p, { hat: true, cover: false, unarmed: false, drawn: false });
    p.relax();
    this.hero.visible = true;
    this.hero.free = false;
    this.hero.route = null;
    this.things.clear();
    this.lamps = [];
    this.fight = null;
    this.spot = null;
    this.quarry = null;                  // someone to keep a mark over while playing
    this.pressed = this.nudged = false;
    this.pace = 1;
    this.freeze = 0;
    this.take = null;
    this.camera.film(null);
    this.weather.roof = 0;
    this.screen.clear();
    this.music(false);
  }
  save(id) { this.store.set(this.director.episode.id, id); }
  finished(episode) { this.onEnd?.(episode); }

  /** Be on a map, with its own light or another look's. The map is only rebuilt when it is a different one. */
  place(map, { light, rain = false, moon = 1 } = {}) {
    if (this.level?.def.id !== map || this.stale) { this.loadMap(map); this.day = { ...this.level.def.look }; this.stale = false; }
    const { def } = this.level;
    def.look = { ...this.day, ...(light && Object.fromEntries(LIGHT.filter((k) => LOOKS[light][k] !== undefined).map((k) => [k, LOOKS[light][k]]))) };
    // More moonlight where the player has to see what he is doing.
    for (const k of ['sun', 'sky', 'earth']) def.look[k] = def.look[k].map((c) => c * moon);
    this.renderer.resetShadows();
    this.fx.flies = [];                  // no fireflies in a film about rain
    this.weather.begin({ kind: rain ? 'rain' : 'none', start: rain, fall: 1e9, clear: 1e9 });
  }

  // ---------------------------------------------------------------- people and things

  who(id) { return id === 'toma' ? this.hero : this.people.get(id); }
  /** Bring someone on. `yaw` in degrees, 0 looks towards +z. */
  put(id, x, z, yaw = 0, { y, does, lazy = 1 } = {}) {
    const a = this.who(id);
    a.visible = true;
    a.free = false;
    a.lazy = lazy;
    a.put(this.physics, x, z, (yaw * Math.PI) / 180, y);
    if (does) a.do(does);
    return a;
  }
  /** Walk someone somewhere and wait for it. */
  *walk(id, points, options) {
    const a = this.who(id).go(points, options);
    yield () => !a.walking;
    a.arrive();
  }

  /** A small object: built once, then placed with { at: [x, y, z], turn: [x, y, z], size }. */
  thing(name, build) {
    if (!this.meshes.has(name)) { const mb = new MeshBuilder(); build(mb); this.meshes.set(name, this.renderer.mesh(mb.build())); }
    const t = { mesh: this.meshes.get(name), at: [0, 0, 0], turn: [0, 0, 0], size: 1, visible: true };
    this.things.set(name, t);
    return t;
  }
  /** Extra light for a scene. */
  lamp(pos, radius, base, flicker = 0.05) { const l = { pos, radius, base, flicker, phase: 3, halo: 0 }; this.lamps.push(l); return l; }

  // ---------------------------------------------------------------- camera

  /** Film from `eye` towards `at`. With `time` the camera glides there from where it is. */
  shot(eye, at, fov = 32, time = 0) {
    const to = { eye, target: at, fov }, from = time && this.take ? this.current() : to;
    this.take = { from, to, t: 0, time, cut: !time };
    this.film();
  }
  /** Film one person. `angle` in degrees round from their front, `up` the height of what is looked at. */
  on(id, { angle = 25, dist = 1.6, up = 1.52, rise = 0.05, fov = 28, side = 0, time = 0, lead = 0 } = {}) {
    const a = this.who(id), size = a.p.size, yaw = a.turn ?? a.yaw, way = yaw + (angle * Math.PI) / 180, [x, y, z] = a.pos;
    const at = [x + Math.cos(way) * side + Math.sin(yaw) * lead, y + up * size, z - Math.sin(way) * side + Math.cos(yaw) * lead];
    this.shot(add(at, [Math.sin(way) * dist, rise, Math.cos(way) * dist]), at, fov, time);
  }
  /** Over one person's shoulder at another. */
  over(id, other, { side = 1, back = 1.1, out = 0.55, up = 1.62, at = 1.48, fov = 30, time = 0 } = {}) {
    const a = this.who(id).pos, b = this.who(other).pos, yaw = Math.atan2(b[0] - a[0], b[2] - a[2]), s = Math.sin(yaw), c = Math.cos(yaw);
    this.shot([a[0] - s * back + c * out * side, a[1] + up, a[2] - c * back - s * out * side], [b[0], b[1] + at * this.who(other).p.size, b[2]], fov, time);
  }
  current() {
    const { from, to, t, time } = this.take, k = time ? ease(clamp(t / time, 0, 1)) : 1, mix = (a, b) => a.map((v, i) => lerp(v, b[i], k));
    return { eye: mix(from.eye, to.eye), target: mix(from.target, to.target), fov: lerp(from.fov, to.fov, k), cut: this.take.cut };
  }
  /** What the picture is about: the hero, or what is being filmed. */
  get focus() { return this.take ? this.current().target : this.hero.p.pos; }

  // ---------------------------------------------------------------- telling

  film() { this.director.film(); this.spot = this.quarry = null; this.screen.film(true); }
  /** Hand over to the player. `close` brings the high camera nearer, for fights. */
  play({ goal, close } = {}) {
    if (this.playing && this.hero.free) return this.screen.goal(goal);        // already in control, as between two seamless parts
    if (this.director.play()) for (const a of [this.hero, ...this.people.values()]) { a.arrive(); if (!this.fight?.foes.some((f) => f.actor === a) && a.p.action) { a.p.relax(); a.last = null; } }
    else if (this.hero.p.action?.move.calm) this.hero.p.rest();
    this.take = null;
    this.camera.film(null);
    this.camera.frame({ distance: close ? 17 : 22 });
    this.camera.snap(this.hero.pos, this.physics.groundHeight(this.hero.pos[0], this.hero.pos[2]), this.hero.yaw);
    this.hero.free = true;
    this.hero.turn = undefined;
    this.screen.film(false);
    this.screen.black(false);
    this.screen.line();
    this.screen.goal(goal);
    this.pressed = false;
  }
  /** A line of dialogue. It moves on by itself, or sooner when a key is pressed. */
  *say(name, text, { time = reading(text), does } = {}) {
    if (this.skipping) return;
    const id = name?.toLowerCase(), a = this.who(id);
    if (does && a) a.do(does);
    this.screen.line(name, text);
    const end = this.clock + time;
    this.nudged = false;
    yield () => this.nudged || this.clock >= end;
    this.nudged = false;
    this.screen.line();
    yield 0.12;
  }
  /** Wait for the action key, without giving up the camera. */
  *press(label) {
    this.screen.prompt(label);
    this.pressed = false;
    yield () => this.pressed;
    this.pressed = false;
    this.screen.prompt();
  }
  /** Wait until the player walks to a place and presses the action key there. */
  *use(label, x, z, reach = 1.3) {
    this.spot = { label, x, z, reach };
    this.pressed = false;
    yield { play: () => this.pressed && this.near(x, z, reach) };
    this.pressed = false;
    this.spot = null;
    this.screen.prompt();
  }
  /** Let play go on for a while. */
  *linger(seconds) { const end = this.clock + seconds; yield { play: () => this.clock >= end }; }
  near(x, z, reach) { const [hx, , hz] = this.hero.pos; return Math.hypot(hx - x, hz - z) < reach; }
  *black(on, time = 0.7) { this.screen.black(on, this.skipping ? 0 : time); yield time; }
  cue(name, id, detail) { this.fx.cue(name, { pos: Array.isArray(id) ? id : this.who(id ?? 'toma').pos, ...detail }); }
  /** Start a fight. Returns it; wait with `yield { play: () => fight.over }`. */
  battle(arena, foes, events = {}) {
    const { screen, fx, hero } = this, chest = (f) => add(f.actor.pos, [0, 1.15, 0]);
    this.fight = new Fight(hero.p, { arena, events: {
      freeze: (t) => { this.freeze = t; },
      hit: (f, heavy) => { fx.cue(hero.p.cover ? 'thump' : 'slice', { pos: f.actor.pos }); fx.dust(chest(f), heavy ? 6 : 3); },
      clang: (f) => { fx.cue('clang', { pos: f.actor.pos, on: 'metal' }); fx.sparks(chest(f), 16); hero.p.body.vel[0] -= Math.sin(hero.p.yaw) * 4; hero.p.body.vel[2] -= Math.cos(hero.p.yaw) * 4; },
      crash: (f) => { fx.cue('crash', { pos: f.actor.pos }); fx.dust(f.actor.pos, 16); },
      roar: (f) => fx.cue('roar', { pos: f.actor.pos }),
      hurt: () => screen.hurt(),
      dead: () => { screen.line(); this.director.fail(2.4); screen.black(true, 2.2); },
      ...events,
    } });
    for (const [id, kind, options] of foes) this.fight.add(this.who(id), kind, options);
    return this.fight;
  }

  // ---------------------------------------------------------------- the game loop

  /** A key the story takes for itself. Returns true when the game should not see it. */
  key(code) {
    if (!this.active) return false;
    const go = ['KeyE', 'Enter', 'Space', 'Click'].includes(code);
    if (this.director.filming) { if (go) { this.nudged = true; if (code !== 'Click') this.pressed = true; } return !['KeyC', 'KeyF', 'KeyM', 'KeyN', 'KeyV', 'KeyH', 'BracketLeft', 'BracketRight'].includes(code); }
    if (code === 'KeyE' || code === 'Enter') { this.pressed = true; return true; }
    return code === 'KeyR';
  }
  /** Fixed-rate simulation. Returns true when the hero has been moved here and not by the player. */
  step(dt, move, run) {
    for (const a of this.people.values()) a.step(dt);
    const { hero } = this;
    if (hero.visible) { hero.want = this.playing ? move : [0, 0]; hero.run = run; hero.step(dt); }
    this.fight?.update(dt);
  }
  struck(at, yaw, move) { if (this.playing) this.fight?.strike(at, yaw, move); }

  /** `dt` is story time, slowed by hits; `real` is not. `held` says whether the skip key is down. */
  update(dt, real = dt, held = false) {
    this.clock += dt;
    this.freeze = Math.max(0, this.freeze - real);
    // Hold to skip, so that a tap to hurry a line along never throws away the scene.
    if (!held) this.hold = 0;
    else if (this.active && this.director.filming && !this.skipping) this.hold += real;
    this.screen.holding(clamp(this.hold / SKIP, 0, 1));
    if (this.hold > SKIP) { this.hold = -1e9; this.director.skip(); }
    if (this.take) this.take.t += dt;
    this.director.update(dt);
    this.pressed = this.pressed && !this.director.filming ? false : this.pressed;
    if (this.take) { this.camera.film(this.current()); this.take.cut = false; }
    this.screen.skippable(this.active && this.director.filming && !this.skipping);
  }
  /** Prompts and marks that follow places on screen. Runs after the camera has moved. */
  overlay(w, h) {
    const { spot, screen } = this;
    if (this.playing && spot) {
      const close = this.near(spot.x, spot.z, spot.reach), y = this.physics.supportHeight(spot.x, 9, spot.z, 0.2) + 1.6;
      screen.prompt(close ? spot.label : undefined);
      screen.mark(close ? null : this.camera.toScreen([spot.x, y, spot.z], w, h).map((v, i) => v / (i ? h : w)));
    } else if (this.playing && this.quarry) {
      const [x, y, z] = this.who(this.quarry).pos;
      screen.mark(this.camera.toScreen([x, y + 2.1, z], w, h).map((v, i) => v / (i ? h : w)));
    } else screen.mark(null);
    if (this.fight) screen.fight(this.playing ? this.fight : null);
  }
  items(dt, alpha, time, wind) {
    const focus = this.focus, out = [];
    for (const a of this.people.values()) out.push(...a.items(dt, alpha, time, wind, focus));
    for (const t of this.things.values()) if (t.visible) out.push({ mesh: t.mesh, fine: true, model: mul(translation(...t.at), rotY(t.turn[1]), rotX(t.turn[0]), rotZ(t.turn[2]), scaling(t.size, t.size, t.size)), bounds: { center: t.at, radius: 1 } });
    return out;
  }

  /** The picture behind the title: the grave field in the rain, and nobody in it. */
  backdrop() {
    this.clear();
    this.place('rivertown', { rain: true });
    this.hero.visible = false;
    this.put('toma', -36, -1, 180);
    this.hero.visible = false;
    const y = this.physics.groundHeight(-38, -6);
    this.take = { from: { eye: [-31.5, y + 2.6, 1.5], target: [-38.5, y + 0.6, -7], fov: 38 }, to: { eye: [-34.5, y + 1.7, 0.5], target: [-39.5, y + 0.6, -7.2], fov: 36 }, t: 0, time: 60, cut: true };
  }

  /** Leave the story and give the hero back to the open maps. */
  leave() {
    if (this.active) this.director.stop(); else this.clear();
    this.take = null;
    this.stale = true;
  }
}
