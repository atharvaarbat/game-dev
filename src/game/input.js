const MOVE = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export class Input {
  constructor(canvas) {
    this.down = new Set();
    this.pressed = [];
    this.pointer = { x: 0, y: 0 };
    this.guard = false;
    this.enabled = true;               // off while a menu has the keyboard
    this.canvas = canvas;
    this.mouse = [0, 0];               // movement since last read, while looking around
    this.wheel = 0;                    // turned since last read, in pixels of scrolling
    this.wantsLock = false;            // set in the third-person view: a click captures the mouse
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea')) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.pressed.push({ code: e.code });
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.guard = false; });
    addEventListener('pointerup', (e) => { if (e.button === 2) this.guard = false; });
    canvas.addEventListener('pointerdown', (e) => {
      // The click that captures the mouse is only that, not also a sword swing.
      if (e.button === 0 && this.wantsLock && !this.locked && !this.refused) return this.lock();
      if (e.button === 0) this.pressed.push({ code: 'Click', x: e.clientX, y: e.clientY });
      if (e.button === 2) this.guard = true;             // right button: sword up for as long as it is held
      if (e.button === 2) this.pressed.push({ code: 'RightClick', x: e.clientX, y: e.clientY });
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.enabled) this.wheel += e.deltaY * [1, 33, 400][e.deltaMode];
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointermove', (e) => {
      this.pointer = { x: e.clientX, y: e.clientY };
      if (this.locked || (this.wantsLock && e.buttons & 2)) { this.mouse[0] += e.movementX; this.mouse[1] += e.movementY; }
    });
  }

  get locked() { return document.pointerLockElement === this.canvas; }
  /** Capture the mouse for looking around. Where that is not allowed, dragging with the right button works. */
  lock() {
    const refuse = () => { this.refused = true; };       // then clicks go back to being sword swings
    if (!this.canvas.requestPointerLock) return refuse();
    this.canvas.requestPointerLock()?.catch?.((e) => { if (e.name !== 'SecurityError') refuse(); });
  }
  unlock() { if (this.locked) document.exitPointerLock(); }
  takeWheel() { const v = this.wheel; this.wheel = 0; return v; }
  takeMouse() { return this.mouse.splice(0, 2, 0, 0); }
  /** Screen-space direction: x right, y up, length <= 1. */
  get move() {
    let x = 0, y = 0;
    for (const [code, d] of Object.entries(MOVE)) if (this.down.has(code)) { x += d[0]; y += d[1]; }
    x = Math.sign(x); y = Math.sign(y);
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  }
  get moving() { return this.move[0] !== 0 || this.move[1] !== 0; }
  get run() { return this.down.has('ShiftLeft') || this.down.has('ShiftRight'); }
  take() { return this.pressed.splice(0); }
}
