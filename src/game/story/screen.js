import { VOICES, wrap } from './captions.js';

const $ = (q) => document.querySelector(q);

/** Words and marks over the picture while the story runs. The markup is in index.html. */
export class Screen {
  constructor() {
    this.root = $('#story');
    this.parts = Object.fromEntries(['line', 'sound', 'card', 'prompt', 'goal', 'vitals', 'foe', 'mark', 'skip', 'black', 'pain'].map((n) => [n, $(`#story-${n}`)]));
    this.said = {};
    this.captions = 'all';                // 'all', 'speech' or 'off'
  }
  /** Set text only when it changes, so this can be called every frame. */
  text(name, key, fill) {
    if (this.said[name] === key) return;
    this.said[name] = key;
    const el = this.parts[name];
    el.hidden = !key;
    if (key) fill(el);
  }
  clear() {
    this.spot = null;
    for (const n of ['line', 'sound', 'card', 'prompt', 'goal', 'vitals', 'foe', 'mark', 'skip']) { this.said[n] = undefined; this.parts[n].hidden = true; }
    this.root.classList.remove('film');
  }
  film(on) { this.root.classList.toggle('film', on); if (on) { this.goal(); this.prompt(); } }
  line(name, text) {
    this.text('line', this.captions === 'off' ? undefined : text && `${name}|${text}`, (el) => {
      const b = el.querySelector('b');
      b.textContent = name ?? '';
      b.style.color = VOICES[name] ?? '#ecdcc4';
      el.querySelector('span').replaceChildren(...wrap(text).map((t) => { const s = document.createElement('i'); s.textContent = t; return s; }));
      el.classList.toggle('told', !name);
    });
  }
  /** A sound, written out. */
  sound(text) { this.text('sound', this.captions === 'all' ? text : undefined, (el) => { el.textContent = `[${text}]`; }); }
  /** -1 or 1 when the speaker is out of the picture to the left or right. */
  aside(way) { if (this.way === way) return; this.way = way; this.parts.line.dataset.way = way < 0 ? 'left' : way > 0 ? 'right' : ''; }
  card(title, sub, foot) {
    this.text('card', title && `${title}|${sub}`, (el) => { el.querySelector('h1').textContent = title; el.querySelector('p').textContent = sub ?? ''; el.querySelector('small').textContent = foot ?? ''; });
  }
  prompt(label) { this.text('prompt', label, (el) => { el.querySelector('span').textContent = label; }); }
  goal(text) { this.text('goal', text, (el) => { el.textContent = text; }); }
  skippable(on) { this.text('skip', on && !this.titled ? 'yes' : undefined, () => {}); }
  holding(k) { this.parts.skip.style.setProperty('--held', k); }
  black(on, seconds = 0.5) { const el = this.parts.black; el.style.transitionDuration = `${seconds}s`; el.classList.toggle('on', on); }
  hurt() { const el = this.parts.pain; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  /**
   * Where to go. `m` comes from GameCamera.locate: on screen a pin stands over the place, off screen an arrow at the
   * edge points the way round. `away` in metres; `close` swaps the pin for the key to press.
   */
  mark(m) {
    const el = this.parts.mark;
    if (!m) { if (!el.hidden) el.hidden = true; this.spot = null; return; }
    const w = innerWidth, h = innerHeight, side = 46, top = 84, bottom = 96;
    let x = m.x * w, y = m.y * h;
    const inside = m.ahead && x > side && x < w - side && y > top && y < h - bottom;
    if (!inside) {
      // Out from the middle of the screen along the direction, to where it meets the safe edge.
      const dx = Math.cos(m.angle), dy = Math.sin(m.angle), k = Math.min((dx > 0 ? w / 2 - side : side - w / 2) / (dx || 1e-6), (dy > 0 ? h / 2 - bottom : top - h / 2) / (dy || 1e-6));
      x = w / 2 + dx * k; y = h / 2 + dy * k;
    }
    const state = inside ? (m.close ? 'close' : 'pin') : 'edge';
    // Follow at once on screen, slide along the edge otherwise, so it never jumps about.
    const old = this.spot, ease = old && (state === 'edge' || old.state === 'edge') ? 0.22 : 1;
    this.spot = { state, x: old ? old.x + (x - old.x) * ease : x, y: old ? old.y + (y - old.y) * ease : y };
    el.hidden = false;
    el.className = state;
    el.style.transform = `translate(${this.spot.x.toFixed(1)}px, ${this.spot.y.toFixed(1)}px)`;
    el.style.setProperty('--way', `${m.angle}rad`);
    el.querySelector('span').textContent = state === 'close' ? m.label ?? '' : `${Math.max(1, Math.round(m.away))} m`;
  }
  fight(f) {
    this.text('vitals', f && `${f.hp}/${f.max}`, (el) => {
      el.setAttribute('aria-label', `Health ${f.hp} of ${f.max}`);
      el.replaceChildren(...Array.from({ length: f.max }, (_, i) => { const s = document.createElement('i'); if (i >= f.hp) s.className = 'gone'; return s; }));
    });
    const boar = f?.foes.find((e) => e.kind === 'boar');
    this.text('foe', boar && `${boar.straps}`, (el) => {
      el.querySelector('b').textContent = 'Daihachi the Iron Boar';
      el.querySelector('div').replaceChildren(...Array.from({ length: 3 }, (_, i) => { const s = document.createElement('i'); if (i >= boar.straps) s.className = 'gone'; return s; }));
      el.querySelector('span').textContent = `${boar.straps} ${boar.straps === 1 ? 'strap' : 'straps'} left`;
    });
  }
}

/** The opening screen: begin, go on from where you were, or just walk around. */
export class Title {
  constructor({ begin, resume, explore }) {
    this.el = $('#opening');
    this.list = this.el.querySelector('div');
    Object.assign(this, { begin, resume, explore });
  }
  get open() { return !this.el.hidden; }
  show({ name, saved, again }) {
    const button = (label, note, run) => { const b = document.createElement('button'), s = document.createElement('span'); b.type = 'button'; b.append(label); s.textContent = note; b.append(s); b.addEventListener('click', run); return b; };
    this.list.replaceChildren(...[
      saved && button('Continue', saved, () => this.resume()),
      button(saved || again ? 'Start over' : 'Begin', name, () => this.begin()),
      button('Explore the maps', 'No story, just places to walk', () => this.explore()),
    ].filter(Boolean));
    this.el.querySelector('p').textContent = again ? 'End of episode 1. Next: Goro’s Laugh.' : 'A samurai story in ten episodes';
    this.el.classList.remove('loading');
    this.el.hidden = false;
    this.list.querySelector('button').focus();
  }
  loading(k) { this.el.classList.add('loading'); this.el.style.setProperty('--done', k); }
  hide() { this.el.hidden = true; }
}
