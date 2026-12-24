/**
 * Runs an episode. An episode is { id, name, parts }, and a part is
 *
 *   { id, name, map, setup(s), *run(s), seamless }
 *
 * `setup` puts everything in place without looking at what came before, so any part can be started on its own.
 * `run` is a script. It yields what it waits for:
 *
 *   yield 1.5                   seconds
 *   yield () => boolean         until true
 *   yield { play: () => ... }   until true, and never skipped: something the player has to do
 *
 * A script begins as a film. `play()` hands over control and `film()` takes it back. Skipping runs a film
 * at once up to the next `play()` or the end of the part. When the player fails, the part is set up again
 * and its opening film is skipped, so only the lost fight is repeated.
 */
export class Director {
  constructor(stage) {
    this.stage = stage;                  // what a script can use; see stage.js. Tests pass a stand-in.
    this.episode = null;
    this.part = null;
    this.gen = null;
    this.filming = false;
    this.skipping = false;
  }
  get active() { return !!this.episode; }

  start(episode, partId) {
    this.episode = episode;
    this.enter(episode.parts.find((p) => p.id === partId) ?? episode.parts[0]);
  }
  enter(part, again = false) {
    this.part = part;
    this.gen = null;
    this.failed = null;
    this.filming = true;
    this.skipping = false;
    this.stage.clear();
    part.setup(this.stage);
    this.stage.save?.(part.id);
    this.pending = 0;
    this.gen = part.run(this.stage);
    this.skipping = again;
  }
  stop() {
    this.gen?.return();
    this.gen = this.episode = this.part = null;
    this.filming = this.skipping = false;
    this.failed = null;
    this.stage.clear();
  }

  play() {
    const skipped = this.skipping;
    this.filming = this.skipping = false;
    return skipped;
  }
  film() { this.filming = true; }
  skip() { if (this.filming && this.gen) this.skipping = true; }

  /** The player lost. `delay` leaves time to see it happen. */
  fail(delay = 2.2) { this.failed ??= { wait: delay }; }

  update(dt) {
    if (!this.gen) return;
    if (this.failed) {
      this.failed.wait -= dt;
      if (this.failed.wait > 0) return;
      this.enter(this.part, true);
    }
    // Many steps can happen at once while skipping, but a script that never waits is a mistake.
    for (let n = 0; n < 20000; n++) {
      if (!this.ready(dt)) return;
      dt = 0;
      const { done, value } = this.gen.next();
      if (!this.gen) return;             // the script itself ended the story
      if (done) {
        // The next part begins in this same frame, or its first picture would come one frame late.
        this.finish();
        if (!this.gen) return;
        continue;
      }
      this.pending = value;
    }
    throw new Error(`Part "${this.part.id}" never waits for anything`);
  }
  ready(dt) {
    const p = this.pending;
    if (typeof p === 'number') { this.pending = p - dt; return this.skipping || this.pending <= 0; }
    if (typeof p === 'function') return this.skipping || !!p();
    if (p?.play) return !!p.play();
    return true;
  }
  finish() {
    const next = this.episode.parts[this.episode.parts.indexOf(this.part) + 1];
    if (next?.seamless) {                // straight on, with everyone where they are; `setup` is only for coming back to it
      this.part = next;
      this.stage.save?.(next.id);
      this.pending = 0;
      this.gen = next.run(this.stage);
      return;
    }
    if (next) return this.enter(next);
    const { episode } = this;
    this.stop();
    this.stage.finished?.(episode);
  }
}
