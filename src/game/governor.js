/**
 * Lowers the resolution of the hidden 3D image when frames run long. Glyphs stay
 * the same size, so the change is hard to see. If a step down does not make frames
 * faster, something else is the limit (such as a capped display), so it is undone.
 */
export class Governor {
  constructor(renderer, steps = [1, 0.82, 0.68, 0.56]) {
    this.renderer = renderer;
    this.steps = steps;
    this.level = 0;
    this.reset();
    this.before = 0;
    this.done = false;
  }
  reset() { this.total = 0; this.frames = 0; }

  /** Feed the real time between frames, in seconds. */
  frame(dt) {
    if (this.done || dt > 0.25) return;      // a long gap means the tab was hidden
    this.total += dt;
    if (++this.frames < 90) return;
    const mean = this.total / this.frames;
    this.reset();
    if (this.before && mean > this.before * 0.93) {
      this.level--;
      this.done = true;
    } else if (mean > 1 / 52 && this.level < this.steps.length - 1) {
      this.before = mean;
      this.level++;
    } else this.before = 0;
    this.renderer.quality = this.steps[this.level];
  }
}
