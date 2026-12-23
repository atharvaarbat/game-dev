import { MAT } from '../engine/materials.js';
import { mul, rotY, scaling, translation } from '../engine/math.js';
import { MeshBuilder } from '../engine/mesh.js';
import { CATALOG } from '../maps/catalog.js';
import { saveMap } from '../maps/index.js';
import { plotDistance } from '../maps/geometry.js';
import { plotOf, round } from '../maps/layout.js';

/** Extra choices for types that come in several looks. */
const VARIANTS = {
  tree: ['maple', 'oak', 'sakura', 'willow', 'pine', 'dead'].map((kind) => [`tree, ${kind}`, { kind, h: 6 }]),
  house: [['house, thatched', { roof: 'thatch' }], ['house, tiled', { roof: 'tile' }]],
  torii: [['torii', {}], ['torii with lantern', { lantern: true }], ['torii with curtain', { curtain: true }]],
  banner: [['banner, red', { color: 'red' }], ['banner, blue', { color: 'blue' }]],
  bush: [['bush', {}], ['bush, pink', { flower: 'pink' }], ['bush, white', { flower: 'white' }], ['bush, gold', { flower: 'gold' }]],
  hall: [['hall, small', { w: 15 }], ['hall, large', { w: 30 }]],
  fence: [['fence', { length: 8 }], ['fence with lamps', { length: 8, lamps: 2 }], ['fence, plain', { length: 8, style: 'plain' }]],
};

/** Place and remove map objects while playing. Edits rebuild the level around the hero. */
export class Editor {
  constructor(renderer, panel, { getLevel, rebuild, pick }) {
    Object.assign(this, { renderer, panel, getLevel, rebuild, pick });
    this.active = false;
    this.turn = 0;
    this.history = [];
    this.brushes = Object.entries(CATALOG).flatMap(([type, { group }]) =>
      (VARIANTS[type] ?? [[type.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`), {}]]).map(([label, options]) => ({ type, group, label, options })));
    const mb = new MeshBuilder().paint(MAT.FIRE, [0.35, 0.95, 0.45]);
    for (const s of [-1, 1]) mb.box(0, 0, s * 0.5, 1, 1, 0.03).box(s * 0.5, 0, 0, 0.03, 1, 1);
    mb.paint(MAT.FIRE, [1.0, 0.75, 0.25]).box(0, 0, 0.56, 0.3, 1, 0.08);      // marks the front
    this.marker = renderer.mesh(mb.build());

    const $ = (q) => panel.querySelector(q);
    this.select = $('select');
    this.status = $('output');
    const groups = Map.groupBy?.(this.brushes, (b) => b.group) ?? this.brushes.reduce((m, b) => m.set(b.group, [...(m.get(b.group) ?? []), b]), new Map());
    for (const [group, brushes] of groups) {
      const el = document.createElement('optgroup');
      el.label = group;
      for (const b of brushes) el.append(new Option(b.label, String(this.brushes.indexOf(b))));
      this.select.append(el);
    }
    this.select.addEventListener('change', () => this.select.blur());      // hand the keyboard back to the game
    $('[data-do=turn]').addEventListener('click', () => this.rotate());
    $('[data-do=undo]').addEventListener('click', () => this.undo());
    $('[data-do=save]').addEventListener('click', () => this.save());
    $('[data-do=copy]').addEventListener('click', () => this.copy());
    $('[data-do=close]').addEventListener('click', () => this.toggle());
    panel.addEventListener('click', (e) => e.target.closest('button')?.blur());
  }

  get brush() { return this.brushes[Number(this.select.value)]; }
  say(text) { this.status.textContent = text; }

  toggle() {
    this.active = !this.active;
    this.panel.hidden = !this.active;
    if (!this.active) return;
    this.history = [];
    this.say('');
  }
  rotate() { this.turn = (this.turn + 15) % 360; }

  /** Current map with scatter rules replaced by the objects they made, so each can be edited. */
  snapshot() {
    const { map, world } = this.getLevel();
    return { ...map, objects: world.objects, scatter: [] };
  }
  ghost(pointer) {
    const p = this.pick(pointer.x, pointer.y), { type, options } = this.brush;
    return { type, x: round(p[0]), z: round(p[2]), turn: this.turn, ...options };
  }

  place(pointer) {
    const map = this.snapshot(), o = this.ghost(pointer), { x0, x1, z0, z1 } = this.getLevel().def.bounds;
    if (o.x < x0 || o.x > x1 || o.z < z0 || o.z > z1) return this.say('Outside the map.');
    this.commit({ ...map, objects: [...map.objects, o] }, `Placed ${this.brush.label}.`);
  }
  remove(pointer) {
    const map = this.snapshot(), p = this.pick(pointer.x, pointer.y);
    const near = map.objects.map((o, i) => ({ i, o, d: plotDistance(plotOf(o), p[0], p[2]) })).sort((a, b) => a.d - b.d)[0];
    if (!near || near.d > 0.8) return this.say('Nothing there to remove.');
    this.commit({ ...map, objects: map.objects.filter((_, i) => i !== near.i) }, `Removed ${near.o.type}.`);
  }
  commit(map, message) {
    this.history.push(this.getLevel().map);
    if (this.history.length > 50) this.history.shift();
    this.rebuild(map);
    this.say(message);
  }
  undo() {
    const map = this.history.pop();
    if (!map) return this.say('Nothing to undo.');
    this.rebuild(map);
    this.say('Undone.');
  }

  /** Library and generated maps are saved as a copy, so the originals stay as they were. */
  save() {
    const map = this.snapshot(), mine = map.id.startsWith('my-');
    const copy = mine ? map : { ...map, id: `my-${Date.now().toString(36)}`, name: `${map.name} (edited)` };
    try { saveMap(copy); } catch { return this.say('Could not save: this browser is out of storage.'); }
    if (!mine) this.rebuild(copy);
    this.say(`Saved as "${copy.name}". Find it in the map menu.`);
  }
  async copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(this.snapshot(), null, 1));
      this.say('Map data copied.');
    } catch { this.say('The browser blocked the clipboard.'); }
  }

  /** Outline under the cursor, with a bar on the front side. */
  items(pointer) {
    if (!this.active) return [];
    const o = this.ghost(pointer), [w, d] = CATALOG[o.type].size(o), y = this.getLevel().world.terrain.surface(o.x, o.z);
    return [{ mesh: this.marker, noShadow: true, model: mul(translation(o.x, y + 0.12, o.z), rotY((o.turn * Math.PI) / 180), scaling(w, 0.1, d)) }];
  }
}
