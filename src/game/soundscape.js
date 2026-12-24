import { MAT, family } from '../engine/materials.js';
import { clamp, lerp, smoothstep } from '../engine/math.js';
import { Physics } from '../engine/physics.js';
import { plotDistance } from '../maps/geometry.js';
import { plotOf } from '../maps/layout.js';

/** Background per map look: how loud each bed is, and which animals call. */
const MOODS = {
  night: { crickets: 0.55, wind: 0.30, birds: 0, drone: 0, calls: ['night-bird', 'frog'] },
  day: { crickets: 0, wind: 0.24, birds: 0.60, drone: 0, calls: ['crow', 'frog'] },
  dusk: { crickets: 0.25, wind: 0.24, birds: 0.35, drone: 0, calls: ['crow', 'frog'] },
  dawn: { crickets: 0.08, wind: 0.24, birds: 0.70, drone: 0, calls: ['frog'] },
  haunted: { crickets: 0.10, wind: 0.45, birds: 0, drone: 0.42, calls: ['crow', 'night-bird', 'crow'] },
  forest: { crickets: 0.06, wind: 0.34, birds: 0.75, drone: 0, calls: ['crow'] },
  winter: { crickets: 0, wind: 0.75, birds: 0, drone: 0, calls: ['crow'] },
};
/** Loudness of falling rain: kept soft, so it never covers footsteps or the wind. 0 mutes it. */
const RAIN_VOLUME = 0.65;
const ROOFED = new Set(['house', 'hall', 'shrine', 'pagoda', 'tower', 'stall', 'gate', 'well']);
const between = (a, b) => a + Math.random() * (b - a);
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Heavy things sound lower. */
const pitchOf = (mass) => clamp(1.28 - Math.sqrt(mass) * 0.045, 0.6, 1.25);

/** What each cue sounds like. Cues come from the player, props, hangings and so on. */
const CUES = {
  step(s, { pos, rush = 0 }) {
    const on = s.surface(pos), gain = 0.42 + rush * 0.3;
    s.play(`step-${on}`, pos, { gain, rate: 1 + rush * 0.06, range: 18 });
    if (on === 'water') s.play('splash-small', pos, { gain: 0.16 + rush * 0.25 });
    else if (s.wet > 0.4 && on !== 'snow' && on !== 'wood') s.play('step-water', pos, { gain: 0.22 * s.wet });
    if (rush > 0.4 && Math.random() < 0.5) s.play('cloth', pos, { gain: 0.10 });
    if (on === 'grass' && s.reedsNear(pos)) s.play('cut', pos, { gain: 0.10 + rush * 0.08, rate: 0.75 });
    s.disturb(rush * 0.3);
  },
  jump(s, { pos }) {
    s.play('cloth', pos, { gain: 0.30, rate: 1.1 });
    s.play(`step-${s.surface(pos)}`, pos, { gain: 0.4, rate: 1.1 });
  },
  land(s, { pos, force }) {
    const on = s.surface(pos);
    if (on === 'water') return s.play('splash-big', pos, { gain: 0.35 + force * 0.4 });
    s.play('land', pos, { gain: 0.22 + force * 0.5, rate: 1.1 - force * 0.2 });
    s.play(`step-${on}`, pos, { gain: 0.5 + force * 0.4, rate: 0.88 });
    s.disturb(0.2);
  },
  swing(s, { pos, side = 1, heavy, dull }) {
    s.play('swing', pos, { gain: heavy ? 0.75 : 0.55, rate: (heavy ? 0.80 : 1) * (side > 0 ? 1.06 : 0.94) });
    if (!dull) s.play('blade', pos, { gain: 0.20, delay: 0.03 });
    s.disturb(0.25);
  },
  draw(s, { pos }) {
    s.play('blade', pos, { gain: 0.42, rate: 1.12 });
    s.play('cloth', pos, { gain: 0.28, rate: 1.15 });
    s.disturb(0.2);
  },
  flick(s, { pos }) { s.play('swing', pos, { gain: 0.30, rate: 1.25 }); },
  slide(s, { pos }) { s.play('blade', pos, { gain: 0.22, rate: 0.78 }); },
  click(s, { pos }) { s.play('knock-wood', pos, { gain: 0.34, rate: 1.7 }); s.play('hit-metal', pos, { gain: 0.10, rate: 1.7 }); },
  /** Sword caught on sword. */
  parry(s, { pos }) {
    s.play('hit-metal', pos, { gain: 0.70, rate: 1.22, range: 30 });
    s.play('blade', pos, { gain: 0.35, delay: 0.02 });
    s.disturb(0.6);
  },
  dodge(s, { pos }) {
    s.play('cloth', pos, { gain: 0.45, rate: 1.05 });
    s.play(`step-${s.surface(pos)}`, pos, { gain: 0.5, rate: 0.92 });
    s.disturb(0.15);
  },
  kick(s, { pos }) { s.play('cloth', pos, { gain: 0.5, rate: 0.9 }); s.play('swing', pos, { gain: 0.25, rate: 0.75 }); },
  hurt(s, { pos }) { s.play('land', pos, { gain: 0.45, rate: 1.25 }); s.play('cloth', pos, { gain: 0.4, rate: 0.85 }); s.disturb(0.4); },
  thud(s, { pos }) { s.play('land', pos, { gain: 0.65, rate: 0.85 }); s.play('cloth', pos, { gain: 0.35, rate: 0.8 }); s.play('knock-wood', pos, { gain: 0.18, rate: 0.9, delay: 0.05 }); },
  knees(s, { pos }) { s.play('land', pos, { gain: 0.35, rate: 1.05 }); s.play('cloth', pos, { gain: 0.3, rate: 0.9 }); },
  cloth(s, { pos }) { s.play('cloth', pos, { gain: 0.26, rate: 0.95 }); },
  tag(s, { pos }) { s.play('knock-plank', pos, { gain: 0.16, rate: 1.5 }); },
  grab(s, { pos }) { s.play('cloth', pos, { gain: 0.2, rate: 1.1 }); },
  drink(s, { pos }) { s.play('splash-small', pos, { gain: 0.07, rate: 0.7 }); },
  /** Sword on a prop. */
  strike(s, { pos, kind, mass }) {
    const rate = pitchOf(mass);
    if (kind === 'jar') s.play('hit-jar', pos, { gain: 0.6, rate });
    else if (kind === 'stone') { s.play('hit-stone', pos, { gain: 0.65 }); s.play('knock-stone', pos, { gain: 0.4, rate }); }
    else {
      s.play('hit-wood', pos, { gain: 0.75, rate });
      if (kind === 'chest') s.play('hit-metal', pos, { gain: 0.45, rate: 0.9 });
    }
    s.disturb(0.5);
  },
  /** Sword on a wall, tree or post. */
  clang(s, { pos, on }) {
    if (on === 'soft') s.play('cloth', pos, { gain: 0.5, rate: 0.85 });
    else if (on === 'wood') s.play('hit-wood', pos, { gain: 0.55, rate: 0.85 });
    else s.play('hit-stone', pos, { gain: 0.55 });
    s.disturb(0.4);
  },
  shatter(s, { pos, kind, mass }) {
    if (kind === 'jar') s.play('break-jar', pos, { gain: 0.8, range: 30 });
    else {
      s.play('break-wood', pos, { gain: 0.9, rate: pitchOf(mass), range: 34 });
      s.play('crack-wood', pos, { gain: 0.5, delay: 0.06 });
      if (kind === 'chest') s.play('hit-metal', pos, { gain: 0.4, rate: 0.75, delay: 0.09 });
    }
    s.disturb(1);
  },
  /** A loose object bumping into something. */
  knock(s, { pos, kind, mass, jolt }) {
    const name = { plank: 'knock-plank', shard: 'knock-jar', jar: 'knock-jar', stone: 'knock-stone' }[kind] ?? 'knock-wood';
    const small = kind === 'plank' || kind === 'shard';
    s.play(name, pos, { gain: clamp((jolt - 1) / 8, 0.05, 1) * (small ? 0.35 : 0.8), rate: small ? between(0.9, 1.25) : pitchOf(mass) });
  },
  splash(s, { pos, strength }) { s.play(strength > 0.45 ? 'splash-big' : 'splash-small', pos, { gain: 0.25 + strength * 0.6, rate: 1.15 - strength * 0.25 }); },
  plop(s, { pos }) { s.play('splash-small', pos, { gain: 0.3, rate: 1.2 }); },
  cut(s, { pos, count }) { s.play('cut', pos, { gain: clamp(0.25 + count * 0.02, 0, 0.6) }); },
  flap(s, { pos }) { s.play('cloth', pos, { gain: 0.6 }); s.play('creak', pos, { gain: 0.18, rate: 1.2 }); },
  arrive(s) { s.play('gong', null, { gain: 0.22, rate: 0.72, vary: 0 }); },
  gate(s, { pos }) { s.play('creak', pos, { gain: 0.35, rate: 0.8 }); },
  page(s) { s.engine.play('page', { gain: 0.35, bus: 'ui', echo: 0 }); },
  place(s) { s.engine.play('knock-wood', { gain: 0.35, bus: 'ui', echo: 0 }); },
  // ---------------------------------------------------------------- the story
  /** Suzu's bell. Nothing else in the game may ever sound like it. */
  /** A weapon about to come down. */
  tell(s, { pos }) { s.play('blade', pos, { gain: 0.30, rate: 1.7, range: 26 }); },
  spit(s, { pos }) { s.play('splash-small', pos, { gain: 0.16, rate: 1.9 }); },
  bell(s, { pos, soft = 1 }) { for (const [delay, gain] of [[0, 0.75], [0.13, 0.5], [0.29, 0.62], [0.47, 0.3]]) s.play('chime', pos, { gain: gain * soft, rate: 2.15, delay, range: 60, vary: 0.02, echo: 1 }); },
  dig(s, { pos }) { s.play('step-dirt', pos, { gain: 0.9, rate: 0.62 }); s.play('knock-stone', pos, { gain: 0.14, rate: 0.8, delay: 0.05 }); },
  toss(s, { pos }) { s.play('step-dirt', pos, { gain: 0.6, rate: 0.8 }); s.play('cloth', pos, { gain: 0.3 }); },
  pour(s, { pos }) { for (let i = 0; i < 4; i++) s.play('splash-small', pos, { gain: 0.26, rate: 1.5 + i * 0.1, delay: i * 0.16 }); },
  coins(s, { pos }) { for (const d of [0, 0.12, 0.2, 0.36]) s.play('hit-metal', pos, { gain: 0.16, rate: 1.9, delay: d }); },
  gong(s, { pos }) { s.play('gong', pos, { gain: 0.5, rate: 0.8, range: 60 }); },
  /** Wooden tags knocking together. */
  wood(s, { pos }) { for (const d of [0, 0.09, 0.2]) s.play('knock-wood', pos, { gain: 0.5, rate: 1.9, delay: d, range: 40 }); },
  mud(s, { pos }) { s.play('step-water', pos, { gain: 0.8, rate: 0.7 }); s.play('knock-wood', pos, { gain: 0.4, rate: 1.7 }); },
  wash(s, { pos }) { s.play('splash-small', pos, { gain: 0.4, rate: 0.9 }); },
  /** The sword comes out for the first time in ten years. */
  longdraw(s, { pos }) { s.play('knock-wood', pos, { gain: 0.35, rate: 1.7 }); s.play('blade', pos, { gain: 0.75, rate: 0.62, delay: 0.55, range: 60, vary: 0 }); },
  thump(s, { pos }) { s.play('hit-wood', pos, { gain: 0.55, rate: 0.8 }); s.play('land', pos, { gain: 0.5, rate: 1.2 }); },
  slice(s, { pos }) { s.play('cut', pos, { gain: 0.8, rate: 0.8 }); s.play('cloth', pos, { gain: 0.5, rate: 0.7 }); },
  strap(s, { pos }) { s.play('cut', pos, { gain: 0.9, rate: 0.65 }); s.play('hit-metal', pos, { gain: 0.8, rate: 0.6, delay: 0.25, range: 40 }); },
  roar(s, { pos }) { s.play('gong', pos, { gain: 0.45, rate: 0.42, range: 50 }); s.play('land', pos, { gain: 0.8, rate: 0.6 }); },
  crash(s, { pos }) { s.play('break-wood', pos, { gain: 0.6, rate: 0.8 }); s.play('hit-metal', pos, { gain: 0.6, rate: 0.7 }); s.play('land', pos, { gain: 0.9, rate: 0.6 }); },
};

/** Listens to the game and decides what should be heard, from where and how clearly. */
export class Soundscape {
  constructor(engine) {
    this.engine = engine;
    this.beds = Object.fromEntries(['wind', 'crickets', 'birds', 'drone', 'rain'].map((n) => [n, engine.loop(n)]));
    this.leaves = engine.loop('wind');        // the same wind, pitched up, heard in nearby trees
    this.river = engine.loop('river');
    this.pond = engine.loop('pond');
    this.scrapes = { wood: engine.loop('scrape-wood', 'action'), stone: engine.loop('scrape-stone', 'action') };
    this.tune = engine.loop('music');
    this.playing = false;                     // music, when a story scene asks for it
    this.fires = [];
    this.unrest = 0;                          // animals hush after noise, then slowly start again
    this.shelter = 0;
    this.wet = 0;
    this.time = 0;
    this.bursts = 0;
  }

  enter(world) {
    this.world = world;
    const { def, objects, canopies, hangings } = world, look = def.look;
    this.mood = { ...MOODS[look.base] ?? MOODS.night, ...look.sound };
    for (const f of this.fires) f.loop.dispose();
    this.fires = world.fires.map((pos) => ({ pos, loop: this.engine.loop('fire'), muffle: 0 }));
    this.roofs = objects.filter((o) => ROOFED.has(o.type)).map((o) => plotOf(o));
    this.stillLines = world.terrain.rivers.filter((r) => r.still);
    this.flowing = world.terrain.rivers.filter((r) => !r.still);
    const at = (types, y) => objects.filter((o) => types.includes(o.type)).map((o) => [o.x, world.terrain.surface(o.x, o.z) + y, o.z]);
    // Small sounds that happen now and then at places the wind can reach.
    this.fidgets = [
      { name: 'cloth', at: hangings.cloths.map((c) => c.corner), every: [0.9, 2.6], range: 9, gain: 0.22 },
      { name: 'creak', at: hangings.lines.map((l) => l.a), every: [5, 11], range: 8, gain: 0.12, rate: 1.15 },
      { name: 'creak', at: at(['bamboo'], 3), every: [3, 8], range: 9, gain: 0.13, rate: 0.75 },
      { name: 'creak', at: at(['tower', 'boat', 'gate'], 2), every: [6, 13], range: 11, gain: 0.16, rate: 0.7 },
      { name: 'chime', at: at(['shrine', 'pagoda', 'hall'], 3), every: [2.5, 7], range: 15, gain: 0.16, rate: 0.9 },
      { name: 'gong', at: at(['pagoda', 'hall'], 3), every: [45, 80], range: 40, gain: 0.25, rate: 0.62 },
    ].filter((f) => f.at.length).map((f) => ({ ...f, wait: between(...f.every) }));
    this.trees = canopies.filter((c) => c.sheds !== undefined);
    this.callWait = between(4, 10);
    this.unrest = 0;
    // Mountains throw sound back late and long; elsewhere there is only a hint of walls.
    if (def.ground.rim > 2 || def.ground.slope) this.engine.setEcho(0.42, 0.46); else this.engine.setEcho(objects.some((o) => o.type === 'hall') ? 0.14 : 0.05, 0.17);
  }

  /** Something happened. Unknown names are ignored, so callers never have to check. */
  cue(name, detail = {}) { if (this.world) CUES[name]?.(this, detail); }

  play(name, at, options) {
    if (this.bursts > 14) return;             // a collapsing pile needs a few knocks, not eighty
    this.bursts++;
    this.engine.play(name, { at: at ?? undefined, ...options });
  }
  disturb(amount) { this.unrest = Math.min(1.4, this.unrest + amount); }

  /** What is underfoot: water, snow, wood, stone, dirt or grass. */
  surface([x, y, z]) {
    const { physics, terrain, def } = this.world;
    if (y < physics.waterHeight(x, z) - 0.12) return 'water';
    physics.supportHeight(x, y, z, 0.3);
    const on = physics.under ? family(physics.under.kind === 'stone' ? MAT.STONE : MAT.WOOD) : physics.footing;
    if (on === 'wood') return 'wood';
    if (def.look.snow) return 'snow';
    if (on === 'soft') return 'grass';
    if (on || terrain.onFloor(x, z)) return 'stone';
    const path = terrain.pathAt(x, z);
    return path === 'paved' || path === 'stones' ? 'stone' : path === 'dirt' ? 'dirt' : 'grass';
  }

  reedsNear([x, , z]) {
    const r = this.world.grass.reeds;
    for (let i = 0; i < r.length; i += 8) if (r[i + 3] > 0.5 && Math.abs(r[i] - x) < 0.6 && Math.abs(r[i + 2] - z) < 0.6) return true;
    return false;
  }

  /** 0 in the open, 1 under a roof, in between beneath leaves. */
  shelterAt([x, , z]) {
    let s = 0;
    for (const p of this.roofs) s = Math.max(s, smoothstep(0.5, -0.5, plotDistance(p, x, z)));
    for (const c of this.trees) s = Math.max(s, 0.45 * smoothstep(c.r + 0.8, c.r * 0.4, Math.hypot(c.x - x, c.z - z)));
    return s;
  }

  /** 0 when nothing stands between two points, up to 1 behind a building. */
  muffleBetween(a, b) {
    const n = Math.min(12, Math.ceil(flat(a, b)));
    let hits = 0;
    for (let i = 1; i < n; i++) {
      const t = i / n, x = lerp(a[0], b[0], t), z = lerp(a[2], b[2], t), y = lerp(a[1] + 1.2, b[1] + 0.8, t);
      for (const s of this.world.physics.near(x, z, 0.1)) if (s.reach > 0.9 && s.y1 > y && s.y0 < y && Physics.footprint(s, x, z).d < 0) { hits++; break; }
    }
    return clamp(hits / 2, 0, 1);
  }

  update(dt, player, camera, weather) {
    if (!this.world) return;
    const { engine, mood, world } = this, me = player.pos, ear = [me[0], me[1] + 1.4, me[2]];
    this.time += dt;
    this.bursts = Math.max(0, this.bursts - dt * 60);
    this.unrest = Math.max(0, this.unrest - dt * 0.16);
    this.wet = weather.wet;
    engine.listener.pos = ear;
    engine.listener.right = camera.right ?? engine.listener.right;

    // The gust curve the grass and cloth follow, so what you hear is what you see.
    const [wx, wz] = weather.wind(me[0], me[2]), gust = clamp(Math.hypot(wx, wz) / 7, 0, 1.3);
    this.shelter = lerp(this.shelter, this.shelterAt(me), clamp(dt * 4, 0, 1));
    const open = 1 - this.shelter * 0.75, calm = clamp(1 - this.unrest, 0, 1), dry = 1 - weather.rain * 0.9;
    this.beds.wind.set(mood.wind * (0.45 + gust * 0.8) * lerp(1, 0.5, this.shelter), { cutoff: 700 + 5000 * open * gust, rate: 0.85 + gust * 0.25, ease: 0.4 });
    this.beds.rain.set(RAIN_VOLUME * weather.rain * lerp(0.75, 0.5, this.shelter), { cutoff: lerp(15000, 1300, this.shelter), ease: 0.25 });
    this.beds.crickets.set(mood.crickets * dry * calm * (world.terrain.onFloor(me[0], me[2]) ? 0.5 : 1), { ease: calm < 0.5 ? 0.12 : 1.2 });
    this.beds.birds.set(mood.birds * dry * lerp(0.3, 1, calm) * open, { ease: 1 });
    this.beds.drone.set(mood.drone, { ease: 1.5 });
    this.tune.set(this.playing ? 0.42 : 0, { ease: this.playing ? 1.2 : 0.08 });
    const canopy = this.trees.reduce((m, c) => Math.max(m, smoothstep(c.r + 5, c.r * 0.5, Math.hypot(c.x - me[0], c.z - me[2]))), 0);
    this.leaves.set(canopy * gust * 0.5 * (world.def.look.snow ? 0.4 : 1), { rate: 1.9, ease: 0.3 });

    this.updateWater(me);
    // Only fires in earshot need the line-of-sight check.
    for (const f of this.fires) {
      const d = flat(f.pos, me);
      if (d < 16) f.muffle = lerp(f.muffle, this.muffleBetween(ear, f.pos), clamp(dt * 5, 0, 1));
      f.loop.setAt(f.pos, 14, 1.0, f.muffle);
    }
    this.updateScrape();
    this.updateFidgets(dt, me, gust);
    if ((this.callWait -= dt) < 0) this.call(me, dry * calm);
    this.updateThunder(weather);
  }

  updateWater(me) {
    const { terrain, ponds } = this.world;
    const nearest = (lines) => {
      let best = null, d = 1e9;
      for (const { line, width } of lines) for (const [x, z] of line) {
        const k = Math.hypot(x - me[0], z - me[2]) - width / 2;
        if (k < d) { d = k; best = [x, 0, z]; }
      }
      // Pull the source to the near bank: you hear the water's edge, not its middle.
      return best && { at: best.map((v, i) => (i === 1 ? v : me[i] + ((v - me[i]) * Math.max(0.2, d)) / (Math.hypot(best[0] - me[0], best[2] - me[2]) || 1))) };
    };
    const flow = nearest(this.flowing);
    if (flow) this.river.setAt(flow.at, 17, 0.75); else this.river.set(0);
    const edge = [...ponds.map((p) => ({ line: [[p.x, p.z]], width: p.r * 2 })), ...this.stillLines];
    const lap = !this.world.def.look.snow && terrain && nearest(edge);
    if (lap) this.pond.setAt(lap.at, 9, 0.42); else this.pond.set(0);
  }

  /** Pushing a crate or jar along the ground. */
  updateScrape() {
    const { physics } = this.world, p = physics.pushing;
    physics.pushing = null;
    const speed = p ? Math.hypot(p.vel[0], p.vel[2]) : 0, hard = p?.kind === 'jar' || p?.kind === 'stone';
    const on = p && !p.wet && speed > 0.25;
    for (const [name, loop] of Object.entries(this.scrapes))
      loop.set(on && (name === 'stone') === hard ? clamp(speed / 3, 0, 1) * clamp(0.25 + p.mass / 110, 0, 0.8) : 0, { rate: pitchOf(p?.mass ?? 1) * (0.8 + speed * 0.08), ease: 0.05 });
  }

  updateFidgets(dt, me, gust) {
    for (const f of this.fidgets) {
      f.wait -= dt * (0.35 + gust);           // busier when it blows
      if (f.wait > 0) continue;
      f.wait = between(...f.every);
      const near = f.at.filter((p) => flat(p, me) < f.range);
      if (near.length) this.play(f.name, near[Math.floor(Math.random() * near.length)], { range: f.range, gain: f.gain * (0.5 + gust * 0.6), rate: f.rate, vary: 0.12 });
    }
  }

  /** An animal somewhere out of sight. They keep quiet in rain and near trouble. */
  call(me, willing) {
    this.callWait = between(7, 19);
    if (!this.mood.calls.length || Math.random() > willing) return;
    const name = this.mood.calls[Math.floor(Math.random() * this.mood.calls.length)];
    if (name === 'frog') {
      const p = this.world.ponds.find((q) => Math.hypot(q.x - me[0], q.z - me[2]) < q.r + 12);
      if (p && !this.world.def.look.snow) for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n; i++) this.play('frog', [p.x + p.r * 0.7, 0, p.z], { gain: 0.35, range: 20, delay: i * between(0.32, 0.4), vary: 0.03 });
      return;
    }
    const a = Math.random() * 6.283, d = between(7, 13), at = [me[0] + Math.cos(a) * d, 4, me[2] + Math.sin(a) * d];
    for (let i = 0, n = name === 'crow' ? 1 + Math.floor(Math.random() * 3) : 1; i < n; i++) this.play(name, at, { gain: 0.6, range: 24, delay: i * 0.62, rate: 0.92 });
  }

  /** Sound is slower than light: the flash comes first, and nearer strikes are louder. */
  updateThunder(weather) {
    const lit = weather.bolt !== undefined;
    if (lit && !this.lit) {
      const wait = between(0.6, 2.8), near = 1 - (wait - 0.6) / 2.2;
      this.engine.play('thunder', { gain: 0.45 + near * 0.55, rate: 0.72 + near * 0.3, delay: wait, bus: 'ambience' });
    }
    this.lit = lit;
  }
}
