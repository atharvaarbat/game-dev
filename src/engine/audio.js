import { clamp } from './math.js';

/** Loudness from 1 at the source to exactly 0 at `range`, dropping fastest close by. */
export const falloff = (distance, range) => Math.pow(clamp(1 - distance / range, 0, 1), 1.9);

/**
 * Plays recordings in the world. Everything is placed relative to a listener: farther
 * means quieter and duller, sideways means panned. Past its range a sound is not
 * just turned down but stopped, so distant loops cost nothing.
 */
export class AudioEngine {
  /** `base` is where the files live. `shots` and `loops` as in game/sounds.js. */
  constructor(base, shots, loops, loopPad, Context = globalThis.AudioContext) {
    Object.assign(this, { base, shots, loops, loopPad });
    this.buffers = new Map();
    this.loopers = new Set();
    this.last = {};
    this.listener = { pos: [0, 0, 0], right: [1, 0, 0] };
    this.volume = 0.8;
    this.muted = false;
    if (!Context) return;
    const ctx = this.ctx = new Context({ latencyHint: 'interactive' });
    this.master = ctx.createGain();
    // Stops a smashed crate in a thunderstorm from clipping.
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, knee: 8, ratio: 8, attack: 0.003, release: 0.18 });
    this.master.connect(limiter).connect(ctx.destination);
    this.buses = Object.fromEntries(['action', 'ambience', 'ui'].map((name) => {
      const g = ctx.createGain();
      g.connect(this.master);
      return [name, g];
    }));
    // Echo off mountains and courtyard walls: a duller copy that comes back late.
    this.echoSend = ctx.createGain();
    this.echoDelay = new DelayNode(ctx, { maxDelayTime: 1, delayTime: 0.28 });
    this.echoBack = new GainNode(ctx, { gain: 0.32 });
    const dull = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500 });
    this.echoSend.gain.value = 0;
    this.echoSend.connect(this.echoDelay).connect(dull).connect(this.master);
    dull.connect(this.echoBack).connect(this.echoDelay);
    this.applyVolume(0);
  }

  /** Fetch and decode everything. Missing files are reported once and then stay silent. */
  async load() {
    if (!this.ctx) return;
    const names = [...Object.entries(this.shots).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `${n}-${i + 1}`)), ...Object.keys(this.loops).map((n) => `loop-${n}`)];
    const failed = [];
    await Promise.all(names.map(async (n) => {
      try {
        const res = await fetch(`${this.base}/${n}.ogg`);
        if (!res.ok) throw new Error(res.status);
        this.buffers.set(n, await this.ctx.decodeAudioData(await res.arrayBuffer()));
      } catch { failed.push(n); }
    }));
    if (failed.length) console.warn(`Sounds that could not be loaded: ${failed.join(', ')}`);
  }

  /** Browsers keep audio off until the first key or click. */
  resume() { if (this.ctx?.state === 'suspended') this.ctx.resume(); }
  suspend() { this.ctx?.suspend(); }
  setVolume(v) { this.volume = clamp(v, 0, 1); this.applyVolume(); }
  setMuted(m) { this.muted = m; this.applyVolume(); }
  applyVolume(ease = 0.05) {
    if (!this.ctx) return;
    const v = this.muted ? 0 : this.volume ** 2;           // squared, so the slider feels even
    if (ease) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, ease); else this.master.gain.value = v;
  }
  /** 0 = open field, 1 = strong late echo. `delay` in seconds is the distance of the far wall. */
  setEcho(amount, delay = 0.28) {
    if (!this.ctx) return;
    this.echoSend.gain.setTargetAtTime(amount, this.ctx.currentTime, 0.2);
    this.echoDelay.delayTime.value = delay;
  }

  /** Loudness, pan and brightness of a point as heard by the listener. */
  hear(at, range) {
    const { pos, right } = this.listener, d = at.map((v, i) => v - pos[i]), distance = Math.hypot(...d);
    const side = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
    return {
      gain: falloff(distance, range),
      pan: clamp(side / (distance + 2.5), -1, 1) * 0.85,
      cutoff: 900 + 17000 * Math.pow(1 - clamp(distance / range, 0, 1), 1.6),
    };
  }

  /**
   * Play one take of a sound. Never the same take twice running, and never quite the
   * same pitch or level. Options: at (world position), range, gain, rate, delay, bus, echo.
   */
  play(name, { at, range = 24, gain = 1, rate = 1, vary = 0.07, delay = 0, bus = 'action', echo = 1 } = {}) {
    const takes = this.shots[name];
    if (!this.ctx || !takes || this.ctx.state !== 'running') return false;
    let take = Math.floor(Math.random() * takes);
    if (takes > 1 && take === this.last[name]) take = (take + 1) % takes;
    this.last[name] = take;
    const buffer = this.buffers.get(`${name}-${take + 1}`), heard = at ? this.hear(at, range) : { gain: 1, pan: 0, cutoff: 18000 };
    const level = heard.gain * gain * (1 - Math.random() * vary * 1.5);
    if (!buffer || level < 0.004) return false;
    const { ctx } = this, src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    const out = new GainNode(ctx, { gain: level });
    src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: heard.cutoff })).connect(new StereoPannerNode(ctx, { pan: heard.pan })).connect(out);
    out.connect(this.buses[bus]);
    if (echo && bus === 'action') out.connect(this.echoSend);
    src.start(ctx.currentTime + delay);
    return true;
  }

  /** A looping sound whose level is set every frame. Starts and stops itself as needed. */
  loop(name, bus = 'ambience') {
    const l = new Loop(this, name, bus);
    this.loopers.add(l);
    return l;
  }
  /** Names of loops sounding right now, for checks and debugging. */
  get playing() { return [...this.loopers].filter((l) => l.src).map((l) => l.name); }
}

class Loop {
  constructor(engine, name, bus) { Object.assign(this, { engine, name, bus, src: null, quiet: 0 }); }

  /** gain 0 fades out and then stops the source. */
  set(gain, { pan = 0, cutoff = 18000, rate = 1, ease = 0.12 } = {}) {
    const { ctx } = this.engine;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (gain < 0.002) {
      if (!this.src) return;
      if (!this.quiet) { this.quiet = now; this.out.gain.setTargetAtTime(0, now, ease); }
      if (now - this.quiet > ease * 5) this.stop();
      return;
    }
    this.quiet = 0;
    if (!this.src && !this.start(pan, cutoff)) return;
    this.out.gain.setTargetAtTime(gain, now, ease);
    this.panner.pan.setTargetAtTime(pan, now, ease);
    this.filter.frequency.setTargetAtTime(cutoff, now, ease);
    this.src.playbackRate.setTargetAtTime(rate, now, ease);
  }

  /** Same, but coming from a place in the world. `muffle` 0..1 is how much stands in between. */
  setAt(at, range, gain, muffle = 0, rate = 1) {
    const h = this.engine.hear(at, range);
    this.set(h.gain * gain * (1 - muffle * 0.55), { pan: h.pan, cutoff: h.cutoff * (1 - muffle) + 420 * muffle, rate });
  }

  start(pan, cutoff) {
    const { ctx, buffers, buses, loops, loopPad } = this.engine, buffer = buffers.get(`loop-${this.name}`);
    if (!buffer) return false;
    const period = loops[this.name];
    this.src = new AudioBufferSourceNode(ctx, { buffer, loop: true, loopStart: loopPad, loopEnd: loopPad + period });
    this.filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cutoff });
    this.panner = new StereoPannerNode(ctx, { pan });
    this.out = new GainNode(ctx, { gain: 0 });
    this.src.connect(this.filter).connect(this.panner).connect(this.out).connect(buses[this.bus]);
    this.src.start(0, loopPad + Math.random() * period);      // two fires should not crackle in step
    return true;
  }
  stop() {
    this.src?.stop();
    this.out?.disconnect();
    this.src = null;
    this.quiet = 0;
  }
  dispose() { this.stop(); this.engine.loopers.delete(this); }
}
