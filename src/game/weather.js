import { damp, lerp, smoothstep } from '../engine/math.js';

/** Alternates wet and dry spells of rain or snow, as the map asks. Stone stays wet for a while. */
export class Weather {
  constructor(calm) {
    this.calm = calm;            // reduced motion: no lightning
    this.gust = 1;
    this.roof = 0;
    this.time = 0;
    this.begin({ kind: 'rain', start: false, fall: 75, clear: 80 });
  }

  /** Start a map's weather straight away, without fading over from the last map. */
  begin(plan) {
    this.plan = plan;
    this.falling = plan.start && plan.kind !== 'none';
    this.amount = this.falling ? 1 : 0;
    this.wet = this.falling && plan.kind === 'rain' ? 0.8 : 0;
    this.clock = 0;
    this.flash = 0;
    this.nextBolt = 14;
    this.bolt = undefined;
  }
  toggle() { this.falling = !this.falling; this.clock = 0; }
  /** `roof` 0..1 keeps the rain out, for scenes filmed indoors. */
  get rain() { return this.plan.kind === 'snow' ? 0 : this.amount * (1 - this.roof); }
  get snow() { return this.plan.kind === 'snow' ? this.amount : 0; }

  update(dt) {
    this.time += dt;
    this.clock += dt;
    const { kind, fall, clear } = this.plan, raining = this.falling && kind !== 'snow';
    if (kind !== 'none' && this.clock > (this.falling ? fall : clear)) this.toggle();
    this.amount = lerp(this.amount, this.falling ? 1 : 0, damp(0.7, dt));
    this.wet = lerp(this.wet, raining ? 1 : 0, damp(raining ? 0.25 : 0.035, dt));
    this.gust = 1 + this.amount * (kind === 'snow' ? 0.4 : 0.9);
    this.nextBolt -= dt * this.rain;
    if (this.nextBolt < 0) { this.nextBolt = 16 + Math.random() * 22; this.bolt = 0; }
    // One soft swell of light per bolt, never a strobe.
    if (this.bolt !== undefined) {
      this.bolt += dt;
      this.flash = this.calm ? 0 : smoothstep(0, 0.09, this.bolt) * (1 - smoothstep(0.12, 0.9, this.bolt));
      if (this.bolt > 1) this.bolt = undefined;
    }
  }

  /** Wind acceleration for ropes and cloth. Mirrors the sway in the vertex shader. */
  wind = (x, z) => {
    const t = this.time, wave = Math.sin(x * 0.35 + z * 0.22 - t * 1.1) * 0.6 + 0.6;
    const flutter = Math.sin(t * 4.3 + x * 2.1 + z * 1.3);
    return [(wave * 2.6 + flutter * 1.1) * this.gust, (wave * 1.3 + Math.cos(t * 3.1 + z * 2.3 + x) * 1.2) * this.gust];
  };
}
