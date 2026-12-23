import { THEMES, randomId } from '../maps/generate.js';
import { LIBRARY, deleteMap, savedMaps } from '../maps/index.js';

const STORY = { id: 'episode-1', name: 'The Eighth Name', blurb: 'The story. Episode 1: The Man Who Buries Names.' };

/** The map picker: hand-made maps, saved maps, and new random ones. */
export class MapMenu {
  constructor(dialog, { open, onToggle }) {
    this.dialog = dialog;
    this.open = open;
    dialog.addEventListener('close', () => onToggle(false));
    this.onToggle = onToggle;
    const form = dialog.querySelector('form.random'), theme = form.elements.theme, seed = form.elements.seed;
    for (const t of Object.keys(THEMES)) theme.append(new Option(t, t));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.go(randomId(theme.value, Math.max(1, Math.floor(Number(seed.value)) || 1 + Math.floor(Math.random() * 99999))));
    });
  }
  go(id) { this.dialog.close(); this.open(id); }

  toggle(current) {
    if (this.dialog.open) return this.dialog.close();
    const list = this.dialog.querySelector('ul');
    list.replaceChildren(...[STORY, ...LIBRARY, ...savedMaps()].map((m) => {
      const li = document.createElement('li'), b = document.createElement('button'), name = document.createElement('b'), about = document.createElement('span');
      name.textContent = m.name;
      about.textContent = m.id === current ? 'You are here.' : m.blurb;
      b.append(name, about);
      b.addEventListener('click', () => this.go(m.id));
      li.append(b);
      if (m.id.startsWith('my-')) {
        const x = document.createElement('button');
        x.className = 'delete';
        x.textContent = 'Delete';
        x.setAttribute('aria-label', `Delete ${m.name}`);
        x.addEventListener('click', () => {
          if (x.dataset.sure) { deleteMap(m.id); li.remove(); return; }
          x.dataset.sure = '1';
          x.textContent = 'Really delete?';
        });
        li.append(x);
      }
      return li;
    }));
    this.dialog.showModal();
    this.onToggle(true);
  }
}
