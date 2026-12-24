import { angleDelta, clamp } from '../../engine/math.js';
import { STORY_MOVES } from './moves.js';

/** Numbers that decide how hard it is. Distances in metres, times in seconds. */
export const HERO = { hp: 6, reach: 2.05, arc: 1.15, grace: 0.7, healAfter: 5, healEvery: 2.4 };
const THUG = { hp: 5, near: 1.75, ring: 3.0, pause: [0.7, 1.5], stun: 0.42, parried: 1.15 };
export const BOAR = { straps: 3, near: 2.5, charge: { from: 3.6, run: 12, touch: 1.0 }, winded: [2.7, 2.4, 2.1], rest: [0.9, 0.7, 0.5], parried: 1.1 };

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const towards = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]);
const from = (rand, [a, b]) => a + rand() * (b - a);

/** A thrown blow lands if the target is close enough and in front. */
export function lands(at, yaw, target, reach, arc) {
  const d = flat(at, target);
  return d < reach && Math.abs(at[1] - target[1]) < 1.4 && (d < 0.45 || Math.abs(angleDelta(yaw, towards(at, target))) < arc);
}

/**
 * One fight: the hero against everyone added to it. It owns health and decides what enemies do;
 * how a blow looks is up to the people themselves.
 *
 * events: tell(foe) before an attack, parried(foe), hit(foe, heavy), clang(foe), down(foe), hurt(), dead(), strap(foe, left), won(), freeze(seconds)
 */
export class Fight {
  constructor(hero, { arena, events = {}, rand = Math.random } = {}) {
    Object.assign(this, { hero, arena, rand });
    this.on = new Proxy(events, { get: (e, name) => e[name] ?? (() => {}) });
    this.foes = [];
    this.hp = this.max = HERO.hp;
    this.grace = 0;
    this.calm = 0;
    this.over = false;
    this.turn = null;                    // whose attack it is: only one comes at a time
    this.wait = 1.4;
  }

  add(actor, kind = 'thug', options = {}) {
    const foe = { actor, kind, hp: THUG.hp, state: 'ready', t: 0, side: this.foes.length % 2 ? 1 : -1, slot: this.foes.length, ...options };
    if (kind === 'boar') Object.assign(foe, { straps: BOAR.straps, since: 0, clangs: 0 });
    actor.free = true;
    actor.lazy = 1;
    actor.p.drawn = true;
    actor.p.alert = 1e9;
    actor.p.onSlash = (at, yaw, move) => this.blow(foe, at, yaw, move);
    this.foes.push(foe);
    return foe;
  }
  get standing() { return this.foes.filter((f) => f.state !== 'down'); }

  // ---------------------------------------------------------------- blows

  /** The hero swings. */
  strike(at, yaw, move) {
    if (this.over) return;
    let hit = false;
    for (const foe of this.standing) {
      if (!lands(at, yaw, foe.actor.pos, HERO.reach + (foe.kind === 'boar' ? 0.35 : 0), move.wide ? 4 : HERO.arc)) continue;
      hit = true;
      if (foe.kind === 'boar') this.strikeBoar(foe); else this.strikeThug(foe, at, move);
    }
    if (hit) this.on.freeze(move.heavy ? 0.10 : 0.06);
  }
  strikeThug(foe, at, move) {
    foe.hp -= move.heavy ? 2 : 1;
    this.on.hit(foe, !!move.heavy);
    if (this.turn === foe) this.turn = null;
    if (foe.hp <= 0) {
      foe.state = 'down';
      foe.actor.want = [0, 0];
      foe.actor.p.hit({ from: at, hard: true });
      this.on.down(foe);
      if (!this.standing.length) { this.over = true; this.on.won(); }
      return;
    }
    foe.actor.p.hit({ from: at });
    this.set(foe, 'stunned', THUG.stun);
  }
  /** Armour turns every blow, except while he is getting his breath back. */
  strikeBoar(foe) {
    if (foe.state !== 'winded') {
      foe.clangs++;
      return this.on.clang(foe);
    }
    foe.straps--;
    this.on.strap(foe, foe.straps);
    foe.since = 0;
    if (foe.straps <= 0) {
      foe.state = 'down';
      foe.actor.want = [0, 0];
      this.over = true;
      return this.on.won();
    }
    foe.actor.p.play('hurt');
    this.set(foe, 'shaken', 0.8);
  }

  /** An enemy's blow reaches the point where it would land. */
  blow(foe, at, yaw, move) {
    if (this.over || foe.state === 'down') return null;
    const reach = (foe.actor.p.figure.weapon?.reach ?? 0.9) + (foe.kind === 'boar' ? 1.35 : 1.0);
    if (!lands(at, yaw, this.hero.body.pos, reach, move.wide ? 1.5 : 0.75)) return null;
    const became = this.wound(foe, foe.kind === 'boar' && !move.wide ? 2 : 1, { hard: !!move.heavy });
    if (became === 'parried') {
      this.on.parried(foe);
      foe.actor.p.play('hurt');
      this.set(foe, 'stunned', foe.kind === 'boar' ? BOAR.parried : THUG.parried);
      if (this.turn === foe) this.turn = null;
    }
    return became;
  }
  wound(foe, amount, how = {}) {
    if (this.grace > 0) return 'dodged';
    const { hero } = this;
    if (hero.safe) return 'dodged';
    const guarded = hero.doing === 'guard' && !how.crush;
    const fatal = !guarded && this.hp - amount <= 0;
    const became = hero.hit({ from: foe.actor.pos, ...how, fatal });
    if (became !== 'hurt') return became;
    this.hp = Math.max(0, this.hp - amount);
    this.grace = HERO.grace + (how.hard ? 0.9 : 0);
    this.calm = 0;
    if (how.hard && !fatal) this.lift = 0.75;          // seconds on the ground before he gets up
    this.on.freeze(0.09);
    this.on.hurt();
    if (this.hp <= 0) { this.over = true; for (const f of this.foes) f.actor.want = [0, 0]; this.on.dead(); }
    return became;
  }

  // ---------------------------------------------------------------- what they do

  set(foe, state, t = 0) { foe.state = state; foe.t = t; foe.actor.want = [0, 0]; foe.actor.run = false; }

  update(dt) {
    this.grace = Math.max(0, this.grace - dt);
    if (this.lift > 0 && this.hero.doing === 'fall') { this.lift -= dt; if (this.lift <= 0) { this.hero.getUp(); this.grace = 1.3; } }
    if (this.over) return;
    this.calm += dt;
    if (this.calm > HERO.healAfter && this.hp < this.max) { this.hp++; this.calm = HERO.healAfter - HERO.healEvery; }
    this.wait -= dt;
    for (const foe of this.standing) { foe.t -= dt; if (foe.kind === 'boar') this.boar(foe, dt); else this.thug(foe, dt); }
    this.keepApart();
    this.contain(this.hero.body.pos, 0);
    for (const f of this.foes) this.contain(f.actor.pos, 0.3);
  }

  /** People are solid to each other, but nobody is a wall. */
  keepApart() {
    const all = [{ p: this.hero, pos: this.hero.body.pos, w: 0.35 }, ...this.standing.map((f) => ({ p: f.actor.p, pos: f.actor.pos, w: f.kind === 'boar' ? 0.15 : 0.6 }))];
    const moved = new Set();
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2], d = Math.hypot(dx, dz) || 0.01, over = 0.78 - d;
      if (over <= 0) return;
      const s = over / d / (a.w + b.w);
      a.pos[0] -= dx * s * a.w; a.pos[2] -= dz * s * a.w;
      b.pos[0] += dx * s * b.w; b.pos[2] += dz * s * b.w;
      moved.add(a.p); moved.add(b.p);
    }));
    // Being shoved must not put anyone into a wall.
    for (const p of moved) p.physics.pushOut(p.body);
  }
  contain(pos, slack) {
    const a = this.arena;
    if (!a) return;
    pos[0] = clamp(pos[0], a.x0 - slack, a.x1 + slack);
    pos[2] = clamp(pos[2], a.z0 - slack, a.z1 + slack);
  }

  face(foe, dt, speed = 7) {
    const p = foe.actor.p;
    p.yaw += clamp(angleDelta(p.yaw, towards(foe.actor.pos, this.hero.body.pos)), -speed * dt, speed * dt);
  }
  walk(foe, yaw, pace = 1) { foe.actor.want = [Math.sin(yaw) * pace, Math.cos(yaw) * pace]; }

  thug(foe, dt) {
    const me = foe.actor.pos, you = this.hero.body.pos, d = flat(me, you), to = towards(me, you), p = foe.actor.p;
    if (foe.state === 'stunned') {
      if (foe.t > 0) return;
      this.set(foe, 'ready');
    }
    if (foe.state === 'attack') {
      if (!foe.told && p.action?.t > (foe.blow === 'poke' ? 0.30 : 0.36)) { foe.told = true; this.on.tell(foe); }
      // He commits to a direction shortly before the blow, so stepping aside works.
      if (p.action && p.action.t < (foe.blow === 'poke' ? 0.42 : 0.56)) this.face(foe, dt, 5);
      if (p.doing === foe.blow) return;
      this.set(foe, 'ready');
      if (this.turn === foe) { this.turn = null; this.wait = from(this.rand, THUG.pause); }
    }
    this.face(foe, dt);
    if (this.turn === foe) {
      const near = foe.actor.p.twoHanded ? THUG.near + 0.35 : THUG.near;
      if (d > near) { foe.actor.run = d > 4; return this.walk(foe, to, 0.85); }
      this.set(foe, 'attack');
      foe.blow = p.twoHanded || this.rand() < 0.3 ? 'poke' : 'chop';
      p.play(foe.blow);
      foe.told = false;
      return;
    }
    if (!this.turn && this.wait <= 0 && this.nearest() === foe) { this.turn = foe; return; }
    // Everyone else circles, spread out round him.
    const off = d - THUG.ring, lean = clamp(off * 0.9, -1, 1);
    if (Math.abs(off) > 0.5) this.walk(foe, to, lean * 0.5); else this.walk(foe, to + (Math.PI / 2) * foe.side, 0.22);
  }
  /** The next to attack: closest first, but not the same man twice while others stand. */
  nearest() {
    const ready = this.standing.filter((f) => f.kind === 'thug' && f.state === 'ready'), fresh = ready.filter((f) => f !== this.lastTurn);
    const pick = (fresh.length ? fresh : ready).sort((a, b) => flat(a.actor.pos, this.hero.body.pos) - flat(b.actor.pos, this.hero.body.pos))[0];
    this.lastTurn = pick;
    return pick;
  }

  boar(foe, dt) {
    const { actor } = foe, { p } = actor, me = actor.pos, you = this.hero.body.pos, d = flat(me, you), to = towards(me, you), hurt = BOAR.straps - foe.straps;
    foe.since += dt;
    switch (foe.state) {
      case 'stunned': case 'shaken':
        if (foe.t > 0) return;
        p.leave(); p.blendOver(0.2);
        return this.set(foe, 'ready', foe.state === 'shaken' ? 0.2 : 0.4);
      case 'ready':
        this.face(foe, dt, 5);
        if (foe.t > 0) return;
        // He cannot leave it alone: every third thing he does at most is a charge.
        if ((foe.blows ?? 0) >= 2 || (d > BOAR.charge.from && foe.since > 2.2)) {
          foe.blows = 0;
          return this.set(foe, 'back', 1.5);
        }
        if (d > BOAR.near) return this.walk(foe, to, hurt ? 1 : 0.8);
        foe.blows = (foe.blows ?? 0) + 1;
        foe.blow = this.rand() < 0.5 ? 'smash' : 'sweep';
        this.set(foe, 'attack');
        foe.told = false;
        return void p.play(foe.blow, STORY_MOVES[foe.blow]);
      case 'attack':
        if (!foe.told && p.action?.t > 0.36) { foe.told = true; this.on.tell(foe); }
        if (p.action && p.action.t < 0.5) this.face(foe, dt, 4);
        if (p.doing !== foe.blow) this.set(foe, 'ready', BOAR.rest[hurt]);
        return;
      case 'back': {
        // Room for a run-up, or nobody could get out of the way. With a fence behind him he goes round.
        this.face(foe, dt, 6);
        const mid = this.arena ? Math.atan2((this.arena.x0 + this.arena.x1) / 2 - me[0], (this.arena.z0 + this.arena.z1) / 2 - me[2]) : to + Math.PI;
        const away = to + Math.PI, edge = Math.abs(angleDelta(away, mid)) > 1.9;
        this.walk(foe, edge ? away + Math.sign(angleDelta(away, mid)) * 1.5 : away, 0.95);
        if (d < BOAR.charge.from + 1 && foe.t > 0) return;
        this.set(foe, 'roar', 1.35);
        p.play('bellow', { ...p.known('roar'), calm: false });
        return this.on.roar(foe);
      }
      case 'roar':
        this.face(foe, dt, 6);
        if (foe.t > 0) return;
        foe.way = to;
        foe.start = [...me];
        this.set(foe, 'charge', 2.4);
        p.yaw = to;
        return void p.play('charge', STORY_MOVES.charge);
      case 'charge': {
        this.walk(foe, foe.way);
        actor.run = true;
        // At first he still bends his run a little towards the hero.
        const ran = flat(me, foe.start), past = (you[0] - me[0]) * Math.sin(foe.way) + (you[2] - me[2]) * Math.cos(foe.way);
        if (ran < 1.6) foe.way += clamp(angleDelta(foe.way, to), -0.9 * dt, 0.9 * dt);
        if (d < BOAR.charge.touch && past > -0.2 && !foe.struck) {
          const became = this.wound(foe, 2, { hard: true, crush: true });
          if (became === 'hurt') { foe.struck = true; if (this.over) return; }
        }
        const a = this.arena, wall = a && (me[0] <= a.x0 + 0.1 || me[0] >= a.x1 - 0.1 || me[2] <= a.z0 + 0.1 || me[2] >= a.z1 - 0.1);
        if (ran < BOAR.charge.run && past > -2.2 && !wall && foe.t > 0) return;
        const missed = !foe.struck;
        foe.struck = false;
        if (wall) this.on.crash(foe);
        if (missed) { this.set(foe, 'winded', BOAR.winded[hurt]); p.play('winded', STORY_MOVES.winded); this.on.winded(foe); }
        else { p.leave(); p.blendOver(0.25); this.set(foe, 'ready', 1.2); }
        return;
      }
      case 'winded':
        if (foe.t > 0) return;
        p.leave(); p.blendOver(0.3);
        foe.since = 0;
        return this.set(foe, 'ready', 0.3);
    }
  }
}
