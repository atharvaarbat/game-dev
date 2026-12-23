const $ = (q) => document.querySelector(q);

/** Words and marks over the picture while the story runs. The markup is in index.html. */
export class Screen {
  constructor() {
    this.root = $('#story');
    this.parts = Object.fromEntries(['line', 'card', 'prompt', 'goal', 'vitals', 'foe', 'mark', 'skip', 'black', 'pain'].map((n) => [n, $(`#story-${n}`)]));
    this.said = {};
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
    for (const n of ['line', 'card', 'prompt', 'goal', 'vitals', 'foe', 'mark', 'skip']) { this.said[n] = undefined; this.parts[n].hidden = true; }
    this.root.classList.remove('film');
  }
  film(on) { this.root.classList.toggle('film', on); if (on) { this.goal(); this.prompt(); } }
  line(name, text) {
    this.text('line', text && `${name}|${text}`, (el) => {
      el.querySelector('b').textContent = name ?? '';
      el.querySelector('span').textContent = text;
      el.classList.toggle('told', !name);
    });
  }
  card(title, sub, foot) {
    this.text('card', title && `${title}|${sub}`, (el) => { el.querySelector('h1').textContent = title; el.querySelector('p').textContent = sub ?? ''; el.querySelector('small').textContent = foot ?? ''; });
  }
  prompt(label) { this.text('prompt', label, (el) => { el.querySelector('span').textContent = label; }); }
  goal(text) { this.text('goal', text, (el) => { el.textContent = text; }); }
  skippable(on) { this.text('skip', on && !this.titled ? 'yes' : undefined, () => {}); }
  holding(k) { this.parts.skip.style.setProperty('--held', k); }
  black(on, seconds = 0.5) { const el = this.parts.black; el.style.transitionDuration = `${seconds}s`; el.classList.toggle('on', on); }
  hurt() { const el = this.parts.pain; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  /** `at` in 0..1 of the screen. Off the edge it stays at the border as a direction. */
  mark(at) {
    const el = this.parts.mark;
    el.hidden = !at;
    if (!at) return;
    const x = Math.min(0.96, Math.max(0.04, at[0])), y = Math.min(0.9, Math.max(0.08, at[1]));
    el.style.left = `${x * 100}%`;
    el.style.top = `${y * 100}%`;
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
