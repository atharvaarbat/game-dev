import { MAT } from '../../engine/materials.js';
import { add, angleDelta, clamp, lerp, mul, rotX, rotY, rotZ, scaling, translation } from '../../engine/math.js';
import { MeshBuilder } from '../../engine/mesh.js';
import { Physics } from '../../engine/physics.js';
import { LOOKS } from '../../maps/format.js';
import { person } from '../cast/index.js';
import { Actor, cast } from './actor.js';
import { SOUNDS, cut, reading } from './captions.js';
import { Fight } from './combat.js';
import { Director } from './director.js';

const LIGHT = ['sun', 'dir', 'sky', 'earth', 'mist', 'paper', 'lamps', 'sound'];
const SKIP = 0.8;                        // seconds to hold the key
const ease = (t) => t * t * (3 - 2 * t);
/** No close-ups: every picture shows at least this many metres from top to bottom where its subject stands. */
export const WIDE = 3.7;
const GAP = 0.25;                        // seconds between two captions, so the change is seen
const BODIES = { crier: 'Crier', messenger: 'Messenger', villager1: 'Noodle seller', villager2: 'Boat mender' };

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
    this.company = [];                   // who is in the conversation, and so looks at whoever speaks
    this.barked = null;
    this.heardAt = {};
    this.axis = null;
    this.camera.bias = null;
    this.pressed = this.nudged = false;
    this.pace = 1;
    this.freeze = 0;
    this.slow = 0;
    this.speaker = this.sound = null;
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
    if (this.level?.def.id !== map || this.stale || !this.day) { this.loadMap(map); this.day = { ...this.level.def.look }; this.stale = false; }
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
    if (does) this.settle(a, does);
    return a;
  }
  /** Have someone already in the middle of something, without the moments that led to it. */
  settle(a, name) {
    a.do(name);
    const { action } = a.p;
    a.p.from = null;
    if (!action?.move.loop) return;
    action.t = action.move.loop[0];
    for (const [t, what] of action.move.on ?? []) if (t <= action.t && what.startsWith('take ')) a.p.event(what);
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

  /** Film from `eye` towards `at`. With `time` the camera glides there from where it is, also out of play.
   * A held shot is never quite still: it leans in by `drift` of its distance, too slowly to notice. */
  shot(eye, at, fov = 34, time = 0, { drift = 0.035 } = {}) {
    [eye, fov] = this.stepBack(eye, at, fov);
    const { camera } = this, now = () => (this.take ? this.current() : { eye: camera.eye, target: camera.target, fov: (2 * Math.atan(Math.tan(camera.fov / 2) / Math.max(1, Math.min(2.4, 1.6 / (camera.aspect ?? 1.6)))) * 180) / Math.PI });
    const to = { eye, target: at, fov }, from = time ? now() : to;
    this.take = { from, to, t: 0, time, cut: !time, drift };
    this.onShot?.({ part: this.director.part?.id, eye, at, fov, time });
    this.film();
  }
  /**
   * Move a lens that is too close away from what it films until the picture is WIDE. Where a wall or the ground is in the
   * way it goes round a little, or up, or takes a wider lens.
   */
  stepBack(eye, at, fov) {
    const far = (f) => WIDE / 2 / Math.tan((f * Math.PI) / 360), d = eye.map((v, i) => v - at[i]), l = Math.hypot(...d);
    if (l >= far(fov)) return [eye, fov];
    const flat = Math.hypot(d[0], d[2]) || 1e-3, way = Math.atan2(d[0], d[2]), up = Math.atan2(d[1], flat);
    for (const f of [Math.max(fov, 36), 42, 48, 55]) for (const lift of [0, 0.1, 0.22, 0.36]) for (const swing of [0, 0.15, -0.15, 0.32, -0.32]) {
      const r = Math.max(l, far(f)), a = Math.max(up, -0.05) + lift, to = [at[0] + Math.sin(way + swing) * Math.cos(a) * r, at[1] + Math.sin(a) * r, at[2] + Math.cos(way + swing) * Math.cos(a) * r];
      if (this.sees(to, at)) return [to, f];
    }
    return [eye, (Math.atan(WIDE / 2 / l) * 360) / Math.PI];
  }
  /** Nothing solid and nobody else between a lens and what it films, and room for the lens itself. */
  sees(eye, at) {
    const { physics } = this, d = at.map((v, i) => v - eye[i]), l = Math.hypot(...d);
    if (eye[1] < Math.max(physics.groundHeight(eye[0], eye[2]), physics.waterHeight(eye[0], eye[2])) + 0.3) return false;
    for (const a of [this.hero, ...this.people.values()]) {
      const top = a.pos[1] + 1.8 * a.p.size, x = a.pos[0] - eye[0], z = a.pos[2] - eye[2], flat = Math.hypot(d[0], d[2]) || 1, along = (x * d[0] + z * d[2]) / flat;
      if (!a.visible || Math.hypot(a.pos[0] - at[0], a.pos[2] - at[2]) < 0.9) continue;
      if (Math.hypot(x, z) < 1.4 && eye[1] < top + 0.5) return false;
      if (along > 0 && along < flat && Math.abs(x * d[2] - z * d[0]) / flat < 0.45 && eye[1] + (d[1] * along) / flat < top) return false;
    }
    for (let k = 0; k < l - 0.7; k += 0.1) {
      const [x, y, z] = eye.map((v, i) => v + (d[i] / l) * k), room = k < 0.3 ? 0.3 : 0.08;
      if (y < physics.groundHeight(x, z) + 0.12) return false;
      for (const c of physics.near(x, z, room)) if (c.tag && (c.reach > 0.25 || k < 0.3) && c.y1 > y && c.y0 < y && Physics.footprint(c, x, z).d < room) return false;
    }
    return true;
  }
  /** Film one person, head to foot and some room around. `angle` in degrees round from their front, `up` the height looked at. */
  on(id, { angle = 32, dist = 3.6, up = 1.12, rise = 0.10, fov = 32, side = 0, time = 0, lead = 0 } = {}) {
    const a = this.who(id), size = a.p.size, yaw = a.turn ?? a.yaw, way = yaw + (angle * Math.PI) / 180, [x, y, z] = a.pos;
    const at = [x + Math.cos(way) * side + Math.sin(yaw) * lead, y + up * size, z - Math.sin(way) * side + Math.cos(yaw) * lead];
    this.shot(add(at, [Math.sin(way) * dist, rise, Math.cos(way) * dist]), at, fov, time);
  }
  /**
   * Two people in one picture, filmed from one `side` of the line between them. That side is kept for every
   * `over` that follows, so nobody seems to swap places between shots.
   */
  pair(id, other, { side = 1, dist = 4.2, up = 1.02, rise = 0.28, skew = 0, fov = 34, time = 0 } = {}) {
    const a = this.who(id).pos, b = this.who(other).pos, dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, n = [(dz / l) * side, (-dx / l) * side];
    this.axis = n;
    const at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + up, (a[2] + b[2]) / 2];
    this.shot([at[0] + n[0] * dist + (dx / l) * skew, at[1] + rise, at[2] + n[1] * dist + (dz / l) * skew], at, fov, time);
  }
  /** Past one person at another, from well behind, with both in the picture. */
  over(id, other, { back = 1.7, out = 1.75, up = 1.5, at = 1.08, fov = 36, time = 0 } = {}) {
    const a = this.who(id).pos, b = this.who(other).pos, dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, n = this.axis ?? [dz / l, -dx / l];
    this.shot([a[0] - (dx / l) * back + n[0] * out, a[1] + up, a[2] - (dz / l) * back + n[1] * out], [lerp(a[0], b[0], 0.86), b[1] + at * this.who(other).p.size, lerp(a[2], b[2], 0.86)], fov, time);
  }
  current() {
    const { from, to, t, time, drift = 0 } = this.take, k = time ? ease(clamp(t / time, 0, 1)) : 1, mix = (a, b) => a.map((v, i) => lerp(v, b[i], k));
    const eye = mix(from.eye, to.eye), target = mix(from.target, to.target), held = Math.max(0, t - time), lean = this.camera.steady ? 0 : drift * (1 - Math.exp(-held / 9));
    return { eye: eye.map((v, i) => lerp(v, target[i], lean)), target, fov: lerp(from.fov, to.fov, k), cut: this.take.cut };
  }
  /** What the picture is about: the hero, or what is being filmed. */
  get focus() { return this.take ? this.current().target : this.hero.p.pos; }

  // ---------------------------------------------------------------- telling

  film() { this.director.film(); this.spot = this.quarry = null; this.camera.bias = null; this.screen.film(true); }
  /** Hand over to the player. `close` brings the high camera nearer, for fights. */
  play({ goal, close } = {}) {
    if (this.playing && this.hero.free) return this.screen.goal(goal);        // already in control, as between two seamless parts
    const skipped = this.director.play();
    if (skipped) for (const a of [this.hero, ...this.people.values()]) { if (!a.route?.on) a.arrive(); if (!this.fight?.foes.some((f) => f.actor === a) && a.p.action) { a.p.relax(); a.last = null; } }
    else if (this.hero.p.action?.move.calm) this.hero.p.rest();
    this.camera.frame({ distance: close ? 17 : 22 });
    this.camera.snap(this.hero.pos, this.physics.groundHeight(this.hero.pos[0], this.hero.pos[2]), this.hero.yaw);
    // The last picture of the scene becomes the first of play.
    if (skipped || !this.take) this.camera.film(null); else this.camera.release();
    this.take = null;
    this.hero.p.gaze = null;
    this.hero.free = true;
    this.hero.turn = undefined;
    this.screen.film(false);
    this.screen.black(false);
    this.screen.line();
    this.screen.goal(goal);
    this.pressed = false;
  }
  /** Who is meant by a name in a caption: an id, or a trade. */
  voice(name) { return this.who(name.toLowerCase()) ?? this.people.get(Object.keys(BODIES).find((id) => BODIES[id] === name)); }
  /** These people are talking: they look at whoever speaks, and the speaker looks back. */
  talk(...ids) { for (const a of this.company) a.p.gaze = null; this.company = ids.map((id) => this.who(id)); }
  attend(a, to) {
    if (!a || !this.company.includes(a)) return;
    const listener = this.who(to) ?? (this.spoke !== a && this.company.includes(this.spoke) ? this.spoke : this.company.find((b) => b !== a));
    for (const b of this.company) b.p.gaze = b === a ? listener?.p ?? null : a.p;
    this.spoke = a;
  }
  /**
   * Speech. Long lines become several captions; each moves on by itself, or sooner when a key is pressed.
   * `does`: a move to make; without one the speaker finds a small gesture, unless `still`. `to`: who it is said to.
   */
  *say(name, text, { time, does, to, still = false } = {}) {
    if (this.skipping) return;
    const a = name ? this.voice(name) : null;
    this.barked = null;
    this.attend(a, to);
    if (does && a) a.do(does); else if (a && !still && !a.p.action && !a.walking) a.do(this.turnOf = this.turnOf === 'speakA' ? 'speakB' : 'speakA');
    this.speaker = a;
    for (const piece of cut(text)) {
      this.screen.line(name, piece);
      const end = this.clock + (time ?? reading(piece));
      this.nudged = false;
      yield () => this.nudged || this.clock >= end;
      this.nudged = false;
      this.screen.line();
      yield GAP;
    }
    this.speaker = null;
  }
  /** Something said while everything goes on. It waits for nobody, and gives way to `say`. */
  bark(name, text, time = reading(text)) {
    if (this.skipping) return;
    this.speaker = this.voice(name);
    this.barked = { end: this.clock + time };
    this.screen.line(name, text);
  }
  /** A sound worth writing down has been made. The same one is not repeated straight away. */
  heard(cue) {
    const c = SOUNDS[cue];
    if (!this.active || !c || this.skipping || this.clock - (this.heardAt[cue] ?? -99) < 7) return;
    this.heardAt[cue] = this.clock;
    if (this.sound && this.sound.end > this.clock && this.sound.rank > c.rank) return;
    this.sound = { end: this.clock + 2.4, rank: c.rank };
    this.screen.sound(c.text);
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
      freeze: (t) => { this.freeze = t; this.camera.shake(t * 7); },
      // A glint on the weapon just before it moves: the moment to guard or step aside.
      tell: (f) => { fx.cue('tell', { pos: f.actor.pos }); if (f.actor.p.swordAt) fx.emit({ pos: [...f.actor.p.swordAt], vel: [0, 0.2, 0], life: 0.32, color: [2.4, 2.2, 1.7], size: 0.30, gravity: 0, drag: 1 }); },
      parried: (f) => { this.freeze = 0.12; this.slow = 0.28; this.camera.shake(0.9); },
      hit: (f, heavy) => { fx.cue(hero.p.cover ? 'thump' : 'slice', { pos: f.actor.pos }); fx.dust(chest(f), heavy ? 6 : 3); },
      clang: (f) => { fx.cue('clang', { pos: f.actor.pos, on: 'metal' }); fx.sparks(chest(f), 16); hero.p.body.vel[0] -= Math.sin(hero.p.yaw) * 4; hero.p.body.vel[2] -= Math.cos(hero.p.yaw) * 4; },
      crash: (f) => { fx.cue('crash', { pos: f.actor.pos }); fx.dust(f.actor.pos, 16); this.camera.shake(1.6); },
      roar: (f) => fx.cue('roar', { pos: f.actor.pos }),
      hurt: () => { screen.hurt(); this.camera.shake(1.3); },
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
  groundAt(x, z) { return this.physics.supportHeight(x, this.physics.groundHeight(x, z) + 0.3, z, 0.2); }
  /** A ring of light on the ground where the player is wanted. It lies on the slope and is hidden by whatever stands in front of it. */
  ring(time) {
    const { spot } = this;
    if (!spot || !this.playing) return [];
    this.ringMesh ??= this.renderer.mesh(new Float32Array(0));
    const mb = new MeshBuilder(), beat = 0.5 + 0.5 * Math.sin(time * 3.2), close = this.near(spot.x, spot.z, spot.reach), r = 0.52 + (close ? 0 : 0.05 * beat), glow = close ? 1.5 : 0.75 + 0.45 * beat, n = 40;
    const at = (i, q) => { const a = (i / n) * Math.PI * 2, x = spot.x + Math.cos(a) * q, z = spot.z + Math.sin(a) * q; return [x, this.physics.groundHeight(x, z) + 0.07, z]; };
    mb.paint(MAT.FIRE, [1.25 * glow, 0.72 * glow, 0.24 * glow]);
    for (let i = 0; i < n; i++) if (close || i % 10 < 8) mb.quad(at(i, r + 0.09), at(i + 1, r + 0.09), at(i + 1, r), at(i, r));
    this.renderer.updateMesh(this.ringMesh, mb.build());
    return [{ mesh: this.ringMesh, fine: true, noShadow: true, loose: true }];
  }

  // ---------------------------------------------------------------- the feel of a fight

  /** Turn a swing towards the enemy it was meant for, and carry the hero the last step to him. */
  assist(aim) {
    const f = this.playing && this.fight, { p } = this.hero;
    if (!f || f.over) return aim;
    const from = aim ?? p.yaw, me = p.body.pos;
    const best = f.standing.map((foe) => { const q = foe.actor.pos, d = Math.hypot(q[0] - me[0], q[2] - me[2]), yaw = Math.atan2(q[0] - me[0], q[2] - me[2]); return { d, yaw, off: Math.abs(angleDelta(from, yaw)) }; })
      .filter((c) => c.d < 3.6 && c.off < 1.1).sort((a, b) => a.off * 1.6 + a.d * 0.35 - (b.off * 1.6 + b.d * 0.35))[0];
    if (!best) return aim;
    if (!p.busy && best.d > 1.55) { const v = Math.min(5.2, (best.d - 1.45) * 4.2); p.body.vel[0] += Math.sin(best.yaw) * v; p.body.vel[2] += Math.cos(best.yaw) * v; }
    return best.yaw;
  }

  /** Fixed-rate simulation. Returns true when the hero has been moved here and not by the player. */
  step(dt, move, run) {
    for (const a of this.people.values()) a.step(dt);
    const { hero } = this;
    if (hero.visible) { hero.want = this.playing ? move : [0, 0]; hero.run = run; hero.step(dt); }
    this.fight?.update(dt);
    if (this.playing) this.elbow();
  }
  /** The hero walks round people, not through them. In a fight the fight sees to it. */
  elbow() {
    const p = this.hero.p, at = p.body.pos, foes = this.fight?.foes ?? [];
    let touched = false;
    for (const a of this.people.values()) {
      if (a === this.hero || !a.visible || foes.some((f) => f.actor === a)) continue;
      const dx = at[0] - a.pos[0], dz = at[2] - a.pos[2], d = Math.hypot(dx, dz) || 0.01, over = 0.62 * (a.p.size ?? 1) - d;
      if (over <= 0 || Math.abs(at[1] - a.pos[1]) > 1.5) continue;
      at[0] += (dx / d) * over; at[2] += (dz / d) * over;
      const into = (p.body.vel[0] * dx + p.body.vel[2] * dz) / d;
      if (into < 0) { p.body.vel[0] -= (into * dx) / d; p.body.vel[2] -= (into * dz) / d; }
      touched = true;
    }
    if (touched) p.physics.pushOut(p.body);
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
    if (this.barked && this.clock > this.barked.end) { this.barked = null; this.speaker = null; this.screen.line(); }
    if (this.sound && this.clock > this.sound.end) { this.sound = null; this.screen.sound(); }
    if (this.slow > 0) this.slow -= real;
    this.director.update(dt);
    if (this.playing && this.fight && !this.fight.over) {
      // Keep whoever matters most in the picture beside the hero.
      const { standing, turn } = this.fight, foe = turn ?? standing[0];
      this.camera.bias = foe ? { pos: foe.actor.pos, weight: foe.kind === 'boar' ? 0.42 : 0.25 } : null;
    } else this.camera.bias = null;
    this.pressed = this.pressed && !this.director.filming ? false : this.pressed;
    if (this.take) { this.camera.film(this.current()); this.take.cut = false; }
    this.screen.skippable(this.active && this.director.filming && !this.skipping);
  }
  /** How fast story time runs: slowed for the moment after a parry or a last blow. */
  get tempo() { return this.freeze > 0 ? 0.06 : this.slow > 0 ? 0.42 : this.pace; }
  /** Prompts and marks that follow places on screen. Runs after the camera has moved. */
  overlay(w, h) {
    const { spot, screen, quarry } = this, goal = this.playing && (spot ? [spot.x, this.groundAt(spot.x, spot.z), spot.z] : quarry && this.who(quarry).pos);
    if (goal) {
      const [hx, hy, hz] = this.hero.p.pos, close = !!spot && this.near(spot.x, spot.z, spot.reach), away = Math.hypot(goal[0] - hx, goal[2] - hz);
      const tip = [goal[0], goal[1] + (spot ? 0.55 : 2.05 * this.who(quarry).p.size), goal[2]];
      screen.mark({ ...this.camera.locate(tip), away, close, label: spot?.label });
    } else screen.mark(null);
    if (this.fight) screen.fight(this.playing ? this.fight : null);
    // Someone speaking out of the picture gets an arrow to where they are.
    const who = this.speaker && this.camera.locate(add(this.speaker.pos, [0, 1.4, 0]));
    screen.aside(!who || who.inside ? 0 : Math.cos(who.angle) < 0 ? -1 : 1);
  }
  items(dt, alpha, time, wind) {
    const focus = this.focus, out = this.ring(time);
    for (const a of this.people.values()) out.push(...a.items(dt, alpha, time, wind, focus, this.camera.eye));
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
