import { createAtlas } from './glyphs.js';
import { FACES, LightShadows, SHADOW_SLOTS } from './light-shadows.js';
import { STRIDE, chunkMesh } from './mesh.js';
import { identity, lookAt, mul, normalize, orthographic, add, length, scale, sphereVisible, sub } from './math.js';
import * as S from './shaders.js';
import * as F from './finish.js';
import { PAINT_FS } from './paint.js';
import { BITS_FS, LEAF_SHADOW_FS, LEAVES_FS, SCENE_FS, SHADOW_FS, SKY_FS, SKY_VS } from './scene.js';
import { SKIES, Textures } from './textures.js';
import { setBeams } from './beams.js';

const SHADOW_SIZE = 2048;
const SHADOW_HALF = 26;
const SHADOW_SNAP = 2;   // metres the hero moves before static shadows are redrawn
const FAR_HALF = 95, FAR_SNAP = 12;   // the coarse shadow map of the country further off
const LAMP_TILE = 320;       // shadow resolution of one cube face of one lantern
const BLOOM = 0.055;         // share of light that lenses and eyes scatter around bright things

/**
 * Compile a set of programs, { name: [vertex, fragment] }. All of them are started before any is asked for
 * its result, because asking waits: this way the browser can work on them side by side.
 */
export function compile(gl, sources) {
  const jobs = Object.entries(sources).map(([name, [vs, fs]]) => {
    const p = gl.createProgram(), shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return { name, p, shaders };
  });
  return Object.fromEntries(jobs.map(({ name, p, shaders }) => [name, finish(gl, name, p, shaders)]));
}

function finish(gl, name, p, shaders) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`Shader "${name}": ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(p)}`);
  }
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

function texture(gl, w, h, internal, format, type) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return t;
}

/** Framebuffer with `n` color targets and optional depth texture. `wide` ones hold light brighter than white. */
function target(gl, w, h, n, withDepth, wide = false) {
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const colors = Array.from({ length: n }, (_, i) => {
    const t = wide ? texture(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) : texture(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    return t;
  });
  let depth = null;
  if (withDepth) {
    depth = texture(gl, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  }
  gl.drawBuffers(colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  if (n === 0) { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer incomplete');
  const dispose = () => {
    for (const t of [...colors, depth]) if (t) gl.deleteTexture(t);
    gl.deleteFramebuffer(fb);
  };
  return { fb, w, h, colors, depth, dispose };
}

/**
 * Frame: shadow maps -> lit 3D scene (linear light, normal, material, depth) -> contact shade, reflections
 *        -> developed picture -> as it is, or two cell grids (world + hero) -> glyph composite, or painted.
 */
export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This game needs WebGL2, which this browser or device does not provide.');
    this.gl = gl;
    this.canvas = canvas;
    this.raw = false;
    this.style = 'ascii';        // or 'painted'
    this.quality = 1;
    this.cellCss = 4;
    // Light has no upper limit, so the 3D picture needs more than eight bits. Nearly every WebGL2 device has this.
    this.wide = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.textures = new Textures(gl);
    this.progs = compile(gl, {
      scene: [S.SCENE_VS, SCENE_FS],
      leaves: [S.SCENE_VS, LEAVES_FS],
      grass: [S.GRASS_VS, LEAVES_FS],
      particles: [S.PARTICLE_VS, BITS_FS],
      rain: [S.RAIN_VS, BITS_FS],
      sky: [SKY_VS, SKY_FS],
      shadow: [S.SCENE_VS, SHADOW_FS],
      leafShadow: [S.SCENE_VS, LEAF_SHADOW_FS],
      paint: [S.FULLSCREEN_VS, PAINT_FS],
      occlusion: [S.FULLSCREEN_VS, F.OCCLUSION_FS],
      spread: [S.FULLSCREEN_VS, F.SPREAD_FS],
      reflect: [S.FULLSCREEN_VS, F.REFLECT_FS],
      develop: [S.FULLSCREEN_VS, F.DEVELOP_FS],
      cells: [S.FULLSCREEN_VS, S.CELLS_FS],
      composite: [S.FULLSCREEN_VS, S.COMPOSITE_FS],
    });
    this.emptyVao = gl.createVertexArray();
    this.staticShadow = target(gl, SHADOW_SIZE, SHADOW_SIZE, 0, true);
    this.shadow = target(gl, SHADOW_SIZE, SHADOW_SIZE, 0, true);
    this.farShadow = target(gl, SHADOW_SIZE, SHADOW_SIZE, 0, true);
    this.lampStatic = target(gl, LAMP_TILE * FACES, LAMP_TILE * SHADOW_SLOTS, 0, true);
    this.lamp = target(gl, LAMP_TILE * FACES, LAMP_TILE * SHADOW_SLOTS, 0, true);
    this.lampShadows = new LightShadows();
    for (const { depth } of [this.shadow, this.farShadow, this.lamp]) {
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    const drops = Float32Array.from({ length: 4000 * 8 }, () => Math.random());
    this.rain = this.instanced([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], drops);
    this.resize();
  }

  /** Rebuild size-dependent textures. Cheap no-op when nothing changed. */
  resize() {
    const { gl, canvas } = this;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(64, Math.round(canvas.clientWidth * dpr)), h = Math.max(64, Math.round(canvas.clientHeight * dpr));
    const key = `${w}x${h}@${dpr}:${this.cellCss}:${this.raw}:${this.quality}:${this.style}`;
    if (key === this.sizeKey) return;
    this.sizeKey = key;
    canvas.width = w;
    canvas.height = h;
    this.w = w;
    this.h = h;
    // The glyph grids do not depend on render quality, so keep them when only that changed.
    const gridKey = `${w}x${h}@${dpr}:${this.cellCss}`;
    for (const t of [this.scene, this.lit, this.half, this.shade]) t?.dispose();
    if (this.litOnly) gl.deleteFramebuffer(this.litOnly);
    // Cells average a 4x4 sample grid, so rendering any finer is wasted work. Painted pixels are
    // built from fewer samples still.
    const s = this.raw ? this.quality : Math.min(1, (this.style === 'painted' ? 2.6 : 4) / Math.round(this.cellCss * dpr)) * this.quality;
    const sw = Math.ceil(w * s), sh = Math.ceil(h * s), hw = Math.ceil(sw / 2), hh = Math.ceil(sh / 2);
    this.scene = target(gl, sw, sh, 2, true, this.wide);
    this.lit = target(gl, sw, sh, 1, false);           // developed: what the screen or the styles start from
    this.shade = target(gl, hw, hh, 1, false);
    this.half = target(gl, hw, hh, 1, false, this.wide);
    gl.bindTexture(gl.TEXTURE_2D, this.half.colors[0]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, this.lit.colors[0]);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    // The same color image without depth or normals attached, so a pass can read those while writing it.
    this.litOnly = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litOnly);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.scene.colors[0], 0);

    if (gridKey === this.gridKey) return;
    this.gridKey = gridKey;
    const makeGrid = (old, cssW) => {
      if (old) { old.out.dispose(); old.atlas.dispose(); }
      const cw = Math.max(4, Math.round(cssW * dpr)), ch = Math.round(cw * 1.6);
      return { cw, ch, atlas: createAtlas(gl, cw, ch), out: target(gl, Math.ceil(w / cw) + 2, Math.ceil(h / ch) + 2, 2, false) };
    };
    this.world = makeGrid(this.world, this.cellCss);
    this.hero = makeGrid(this.hero, this.cellCss * 0.7);
    this.paint?.dispose();
    this.paint = target(gl, Math.ceil(w / this.world.cw) + 2, Math.ceil(h / this.world.cw) + 2, 1, false);
  }

  /** Upload a mesh built by MeshBuilder. */
  mesh(data, usage = this.gl.STATIC_DRAW) {
    const { gl } = this;
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 2, 9]].forEach(([loc, size, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off * 4);
    });
    gl.bindVertexArray(null);
    return { vao, vbo, count: data.length / STRIDE };
  }
  /** Large static mesh, drawn in frustum-culled chunks. */
  level(data) {
    const { data: sorted, chunks } = chunkMesh(data);
    return Object.assign(this.mesh(sorted), { chunks, leafy: chunks.some((c) => c.leafy) });
  }
  /** Release a mesh or instanced batch. */
  free({ vao, vbo, ibo }) {
    const { gl } = this;
    gl.deleteVertexArray(vao);
    for (const b of [vbo, ibo]) if (b) gl.deleteBuffer(b);
  }
  /** Forget cached shadows; call after the level changes. */
  resetShadows() {
    this.shadowKey = this.farKey = null;
    this.lampShadows = new LightShadows();
  }
  updateMesh(mesh, data) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    mesh.count = data.length / STRIDE;
  }

  /** `shape` is a flat xyz triangle list, `instances` holds 8 floats per copy. */
  instanced(shape, instances) {
    const { gl } = this;
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shape), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ARRAY_BUFFER, instances, gl.DYNAMIC_DRAW);
    for (const [loc, off] of [[4, 0], [5, 16]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, verts: shape.length / 3, count: instances.length / 8 };
  }
  updateInstances(inst, data, count) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst.ibo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    inst.count = count;
  }

  /** `stacks` are texture arrays. Only what the program uses is bound. */
  bindTextures(u, map, stacks = {}) {
    const { gl } = this;
    let i = 0;
    for (const [kind, set] of [[gl.TEXTURE_2D, map], [gl.TEXTURE_2D_ARRAY, stacks]]) for (const [name, tex] of Object.entries(set)) {
      if (!u[name]) continue;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(kind, tex);
      gl.uniform1i(u[name], i++);
    }
    gl.activeTexture(gl.TEXTURE0 + 15);        // left free, so that loading a texture never disturbs a bound one
  }

  /** Uniforms of skyColor(): which photographed sky, turned so that its sun stands where the light comes from. */
  setSky(u, { look, weather }) {
    if (!u.uSkyAt) return;
    const { gl } = this, dir = normalize(look.dir), name = look.photo ?? 'day', sky = SKIES[name], rain = SKIES.rain, at = Math.atan2(dir[0], dir[2]) / (2 * Math.PI);
    const up = sky.rise ? (Math.asin(dir[1]) * 2) / Math.PI : 0.5;
    gl.uniform4f(u.uSkyAt, sky.layer, sky.sun - at, up, sky.rise ? sky.height / 90 : 0.5);
    gl.uniform4f(u.uSkyRain, rain.layer, rain.sun - at, name === 'rain' ? 1 : weather.rain, 0);
    gl.uniform3fv(u.uSkyHue, sky.hue);
    gl.uniform3fv(u.uSkyRainHue, rain.hue);
  }

  /** `leafy` picks the chunks made of leaf pictures, which need a program that can leave gaps. */
  drawItems(u, items, viewProj, eye, leafy = false) {
    const { gl } = this;
    for (const it of items) {
      if (!it.mesh.count || (leafy && !it.mesh.leafy)) continue;
      gl.uniformMatrix4fv(u.uModel, false, it.model ?? identity());
      if (u.uFine) gl.uniform1i(u.uFine, it.fine ? 1 : 0);
      if (u.uWorn) gl.uniform1i(u.uWorn, it.fine && it.model && !it.loose ? 1 : 0);
      gl.bindVertexArray(it.mesh.vao);
      if (!it.mesh.chunks) gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      else {
        // Nearest first, so hidden surfaces fail the depth test before they are shaded.
        const seen = it.mesh.chunks.filter((c) => !!c.leafy === leafy && sphereVisible(viewProj, c.center, c.radius));
        if (eye) seen.sort((a, b) => length(sub(a.center, eye)) - length(sub(b.center, eye)));
        for (const c of seen) gl.drawArrays(gl.TRIANGLES, c.first, c.count);
      }
    }
  }

  /** Draw into a shadow map, leaves with their gaps. */
  drawShadows(frame, items, matrix) {
    const { gl, progs } = this, leafy = items.filter((i) => i.mesh.leafy);
    for (const [prog, list, gaps] of [[progs.shadow, items, false], [progs.leafShadow, leafy, true]]) {
      if (!list.length) continue;
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.uViewProj, false, matrix);
      gl.uniform1f(prog.u.uTime, frame.time);
      gl.uniform1f(prog.u.uGust, frame.weather.gust);
      if (gaps) this.bindTextures(prog.u, {}, { uLeaves: this.textures.leaves });
      this.drawItems(prog.u, list, matrix, undefined, gaps);
    }
  }

  /**
   * Shadows of the nearest lanterns. Same idea as the moon: the level is cached per
   * light and only redrawn when that light moves, then moving things go on top.
   */
  drawLampShadows(frame, lights) {
    const { gl, lampShadows } = this;
    lampShadows.assign(lights, frame.hero, frame.dt);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    const tile = (slot, face) => gl.viewport(face * LAMP_TILE, slot * LAMP_TILE, LAMP_TILE, LAMP_TILE);

    const level = frame.items.filter((i) => i.static);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lampStatic.fb);
    const fresh = lampShadows.stale(1);
    for (const slot of fresh) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, slot * LAMP_TILE, LAMP_TILE * FACES, LAMP_TILE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      for (const { face, matrix } of lampShadows.faces(slot)) { tile(slot, face); this.drawShadows(frame, level, matrix); }
    }
    const moving = frame.items.filter((i) => !i.static && !i.noShadow && (i.bounds || i.mesh.chunks));
    // Moving things are redrawn for one or two lamps a frame, the strongest every other time. Nobody can see a lamp
    // shadow run three frames late, and detailed figures times twenty cube faces is most of what a frame would cost.
    this.lampTurn = ((this.lampTurn ?? 0) + 1) % (lampShadows.slots.length * 2 - 2);
    const best = lampShadows.slots.reduce((a, s, i, all) => (s?.ready && (a < 0 || s.weight * s.power > all[a].weight * all[a].power) ? i : a), -1);
    const others = lampShadows.slots.map((_, i) => i).filter((i) => i !== best);
    const due = new Set([...fresh, this.lampTurn % 2 ? others[this.lampTurn >> 1] : best]);
    for (const slot of due) {
      const s = lampShadows.slots[slot];
      if (!s?.ready) continue;
      const y = slot * LAMP_TILE, w = LAMP_TILE * FACES;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.lampStatic.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.lamp.fb);
      gl.blitFramebuffer(0, y, w, y + LAMP_TILE, 0, y, w, y + LAMP_TILE, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.lamp.fb);
      const near = moving.filter((i) => !i.bounds || length(sub(i.bounds.center, s.pos)) < s.radius + i.bounds.radius);
      if (near.length) for (const { face, matrix } of lampShadows.faces(slot)) {
        const seen = near.filter((i) => !i.bounds || sphereVisible(matrix, i.bounds.center, i.bounds.radius));
        if (!seen.length) continue;
        tile(slot, face);
        this.drawShadows(frame, seen, matrix);
      }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  /**
   * frame: { dt, time, camera:{eye,viewProj,right,up,near,far}, hero, lights, items,
   *          weather:{rain,snow,wet,flash,gust}, look (see LOOKS in maps/format.js), ripples: Float32Array of vec4,
   *          grass:[inst], particles, worldShift:[x,y], heroShift:[x,y] }
   */
  render(frame) {
    const { gl, progs } = this;
    const { camera, hero, weather, look } = frame, sunDir = normalize(look.dir);
    gl.enable(gl.DEPTH_TEST);

    // Shadow map. The static level is cached and only redrawn when the hero has
    // moved a couple of metres; moving things are drawn over a copy each frame.
    const c = [Math.round(hero[0] / SHADOW_SNAP) * SHADOW_SNAP, Math.round(hero[1] / 5) * 5, Math.round(hero[2] / SHADOW_SNAP) * SHADOW_SNAP];
    const lightView = lookAt(add(c, scale(sunDir, 45)), c);
    const shadowMat = mul(orthographic(SHADOW_HALF, SHADOW_HALF, 1, 90), lightView);
    // Line the map up with whole texels, or shadow edges would hop each time it moves.
    for (const k of [12, 13]) shadowMat[k] = Math.round((shadowMat[k] * SHADOW_SIZE) / 2) / (SHADOW_SIZE / 2);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    const level = frame.items.filter((i) => i.static);
    if (this.shadowKey !== c.join()) {
      this.shadowKey = c.join();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticShadow.fb);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.drawShadows(frame, level, shadowMat);
    }
    const far = [hero[0], 0, hero[2]].map((v) => Math.round(v / FAR_SNAP) * FAR_SNAP);
    if (this.farKey !== far.join()) {
      this.farKey = far.join();
      this.farMat = mul(orthographic(FAR_HALF, FAR_HALF, 1, 330), lookAt(add(far, scale(sunDir, 165)), far));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.farShadow.fb);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.drawShadows(frame, level, this.farMat);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.staticShadow.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.shadow.fb);
    gl.blitFramebuffer(0, 0, SHADOW_SIZE, SHADOW_SIZE, 0, 0, SHADOW_SIZE, SHADOW_SIZE, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fb);
    this.drawShadows(frame, frame.items.filter((i) => !i.noShadow && !i.static), shadowMat);
    const lights = frame.lights.slice(0, S.MAX_LIGHTS);
    this.drawLampShadows(frame, lights);

    // Lit 3D scene.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fb);
    gl.viewport(0, 0, this.scene.w, this.scene.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const painted = this.style === 'painted', { slots } = this.lampShadows;
    const setup = ({ p, u }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uViewProj, false, camera.viewProj);
      gl.uniformMatrix4fv(u.uShadowMat, false, shadowMat);
      if (u.uFarMat) gl.uniformMatrix4fv(u.uFarMat, false, this.farMat);
      this.setSky(u, frame);
      gl.uniform3fv(u.uCam, camera.eye);
      gl.uniform3fv(u.uHero, hero);
      gl.uniform3fv(u.uMoonDir, sunDir);
      gl.uniform3fv(u.uSunColor, look.sun);
      gl.uniform3fv(u.uSky, look.sky);
      gl.uniform3fv(u.uEarth, look.earth);
      gl.uniform1f(u.uMist, look.mist);
      gl.uniform1f(u.uSnow, look.snow);
      gl.uniform1f(u.uLamps, look.lamps);
      gl.uniform1i(u.uPainted, painted ? 1 : 0);
      setBeams(gl, u, look);
      gl.uniform1f(u.uView, camera.view ?? camera.blend);
      gl.uniform1f(u.uTime, frame.time);
      gl.uniform1f(u.uGust, weather.gust);
      gl.uniform1f(u.uRain, weather.rain);
      gl.uniform1f(u.uWet, weather.wet);
      gl.uniform1f(u.uFlash, weather.flash);
      gl.uniform4fv(u.uRipples, frame.ripples);
      gl.uniform1i(u.uLightCount, lights.length);
      if (lights.length) {
        gl.uniform4fv(u.uLightPos, lights.flatMap((l) => [...l.pos, l.radius]));
        gl.uniform3fv(u.uLightCol, lights.flatMap((l) => l.color));
        gl.uniform3fv(u.uLightSlot, lights.flatMap((l) => {
          const i = slots.findIndex((s) => s?.ready && s.id === l.id);
          return i < 0 ? [-1, 0, l.halo] : [i, slots[i].weight, l.halo];
        }));
        gl.uniform4fv(u.uSlotPos, slots.flatMap((s) => (s ? [...s.pos, s.radius] : [0, 0, 0, 1])));
      }
      const { color, relief, sky, noise, leaves } = this.textures;
      this.bindTextures(u, { uShadow: this.shadow.depth, uFarShadow: this.farShadow.depth, uLampShadow: this.lamp.depth, uNoise: noise }, { uPhoto: color, uRelief: relief, uSkyMap: sky, uLeaves: leaves });
      return u;
    };
    // The level's depth first, then its surfaces: each pixel is lit once, however many walls stand behind each other.
    gl.useProgram(progs.shadow.p);
    gl.uniformMatrix4fv(progs.shadow.u.uViewProj, false, camera.viewProj);
    gl.uniform1f(progs.shadow.u.uTime, frame.time);
    gl.uniform1f(progs.shadow.u.uGust, weather.gust);
    gl.colorMask(false, false, false, false);
    this.drawItems(progs.shadow.u, level, camera.viewProj, camera.eye);
    gl.colorMask(true, true, true, true);
    gl.depthFunc(gl.LEQUAL);
    this.drawItems(setup(progs.scene), [...frame.items].reverse(), camera.viewProj, camera.eye);
    gl.depthFunc(gl.LESS);
    this.drawItems(setup(progs.leaves), frame.items.filter((i) => i.mesh.leafy), camera.viewProj, camera.eye, true);
    let u = setup(progs.grass);
    gl.uniform1i(u.uFine, 0);
    gl.uniform3fv(u.uBladeA, look.blades[0]);
    gl.uniform3fv(u.uBladeB, look.blades[1]);
    gl.uniform3fv(u.uRipe, look.ripe);
    for (const g of frame.grass) {
      gl.bindVertexArray(g.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, g.verts, g.count);
    }
    this.drawOcclusion(camera);
    this.drawReflections(frame);
    if (frame.particles.count) {
      u = setup(progs.particles);
      gl.uniform1f(u.uGrain, this.raw ? 0.32 : 1);
      gl.uniform1i(u.uFine, 1);
      gl.uniform3fv(u.uCamRight, camera.right);
      gl.uniform3fv(u.uCamUp, camera.up);
      gl.bindVertexArray(frame.particles.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, frame.particles.verts, frame.particles.count);
    }

    // Sky fills whatever the scene left empty. The drone view never sees it.
    if ((camera.view ?? camera.blend) > 0) {
      u = setup(progs.sky);
      const t = Math.tan(camera.fov / 2);
      gl.uniform3fv(u.uForward, camera.forward);
      gl.uniform3fv(u.uCamRight, camera.right);
      gl.uniform3fv(u.uCamUp, camera.up);
      gl.uniform2f(u.uLens, (t * this.w) / this.h, t);
      gl.depthFunc(gl.LEQUAL);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthFunc(gl.LESS);
    }

    const falling = Math.max(weather.rain, weather.snow);
    if (falling > 0.02) {
      u = setup(progs.rain);
      gl.uniform1i(u.uFine, 1);
      gl.uniform3fv(u.uCamRight, camera.right);
      gl.uniform1i(u.uFlakes, weather.snow > 0 ? 1 : 0);
      gl.uniform3fv(u.uSunFlake, look.sun.map((v, i) => v * 0.35 + look.sky[i]));
      gl.bindVertexArray(this.rain.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.rain.verts, Math.round(this.rain.count * falling));
    }

    // 3D image -> developed picture -> character cells.
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyVao);
    this.develop(look);
    const toScene = [this.scene.w / this.w, this.scene.h / this.h];
    if (this.raw) { /* shown as it is */ } else if (painted) this.drawPainting(frame, toScene, shadowMat, sunDir);
    else this.drawCells(frame, toScene);

    // Finished cells or pixels -> screen.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    ({ u } = progs.composite);
    gl.useProgram(progs.composite.p);
    const { world: a, hero: b } = this;
    this.bindTextures(u, {
      uInkA: a.out.colors[0], uGlyphA: a.out.colors[1], uAtlasA: a.atlas.texture,
      uInkB: b.out.colors[0], uGlyphB: b.out.colors[1], uAtlasB: b.atlas.texture,
      uColor: this.lit.colors[0], uPaint: this.paint.colors[0],
    });
    gl.uniform1i(u.uPainted, painted ? 1 : 0);
    gl.uniform2f(u.uDab, a.cw, a.cw);
    gl.uniform2fv(u.uDabOrigin, this.paint.origin ?? [0, 0]);
    gl.uniform2f(u.uCellA, a.cw, a.ch);
    gl.uniform2fv(u.uOriginA, a.origin ?? [0, 0]);
    gl.uniform2f(u.uCellB, b.cw, b.ch);
    gl.uniform2fv(u.uOriginB, b.origin ?? [0, 0]);
    gl.uniform2fv(u.uToScene, toScene);
    gl.uniform1f(u.uPaper, look.paper);
    gl.uniform1i(u.uRaw, this.raw ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Uniforms of the passes that work out where in the world a pixel is. */
  setPlace(u, camera, more = {}, stacks = {}) {
    const { gl, scene } = this, t = Math.tan(camera.fov / 2);
    this.bindTextures(u, { uData: scene.colors[1], uDepth: scene.depth, ...more }, stacks);
    gl.uniform2f(u.uNearFar, camera.near, camera.far);
    if (u.uLens) gl.uniform2f(u.uLens, (t * this.w) / this.h, t);
    if (u.uForward) gl.uniform3fv(u.uForward, camera.forward);
    if (u.uCamRight) gl.uniform3fv(u.uCamRight, camera.right);
    if (u.uCamUp) gl.uniform3fv(u.uCamUp, camera.up);
  }

  /** Darken corners and contacts in the lit image. Runs before rain, sparks and sky are added. */
  drawOcclusion(camera) {
    const { gl, progs, scene, shade } = this;
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyVao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shade.fb);
    gl.viewport(0, 0, shade.w, shade.h);
    gl.useProgram(progs.occlusion.p);
    this.setPlace(progs.occlusion.u, camera);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litOnly);
    gl.viewport(0, 0, scene.w, scene.h);
    gl.useProgram(progs.spread.p);
    this.setPlace(progs.spread.u, camera, { uShade: shade.colors[0] });
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
  }

  /** Half-size copy of the lit picture. */
  copyHalf() {
    const { gl, scene, half } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.litOnly);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, half.fb);
    gl.blitFramebuffer(0, 0, scene.w, scene.h, 0, 0, half.w, half.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  }

  /** Add what water and wet ground mirror. Reads the picture from a copy, because it writes to the original. */
  drawReflections(frame) {
    const { gl, progs, scene } = this, { u, p } = progs.reflect, { camera, look } = frame;
    this.copyHalf();
    // The mirror strength sits in the alpha of the picture itself, so that is copied too.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.litOnly);
    this.mirror ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + 15);
    gl.bindTexture(gl.TEXTURE_2D, this.mirror);
    if (this.mirrorSize !== `${scene.w}x${scene.h}`) {
      this.mirrorSize = `${scene.w}x${scene.h}`;
      gl.texImage2D(gl.TEXTURE_2D, 0, this.wide ? gl.RGBA16F : gl.RGBA8, scene.w, scene.h, 0, gl.RGBA, this.wide ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, scene.w, scene.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litOnly);
    gl.useProgram(p);
    this.setPlace(u, camera, { uLit: this.mirror, uHalf: this.half.colors[0] }, { uSkyMap: this.textures.sky });
    this.setSky(u, frame);
    gl.uniformMatrix4fv(u.uViewProj, false, camera.viewProj);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform3fv(u.uSky, look.sky);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
  }

  /** Linear light -> the picture everything after this works from. */
  develop(look) {
    const { gl, progs, lit, half, scene } = this, { u, p } = progs.develop;
    this.copyHalf();
    gl.activeTexture(gl.TEXTURE0 + 15);
    gl.bindTexture(gl.TEXTURE_2D, half.colors[0]);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lit.fb);
    gl.viewport(0, 0, lit.w, lit.h);
    gl.useProgram(p);
    this.bindTextures(u, { uLit: scene.colors[0], uGlow: half.colors[0] });
    gl.uniform1f(u.uBloom, this.raw ? BLOOM : 0);
    // Glyphs and flat dabs lose the fine highlights that make a dark picture readable, so night is developed brighter for them.
    const lift = this.raw ? 1 : 2.3 - 1.1 * Math.min(1, look.paper);
    gl.uniform1f(u.uExposure, (look.exposure ?? 1.25) * lift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** ASCII style: average the 3D image into character cells and pick a glyph for each. */
  drawCells({ camera, weather, worldShift, heroShift }, toScene) {
    const { gl, progs } = this, { u } = progs.cells;
    gl.useProgram(progs.cells.p);
    gl.uniform2fv(u.uToScene, toScene);
    gl.uniform2f(u.uNearFar, camera.near, camera.far);
    gl.uniform1i(u.uFlakes, weather.snow > 0 ? 1 : 0);
    for (const [grid, shift, fine] of [[this.world, worldShift, 0], [this.hero, heroShift, 1]]) {
      const cells = [Math.floor(shift[0] / grid.cw), Math.floor(shift[1] / grid.ch)];
      grid.origin = [Math.floor(shift[0]) - cells[0] * grid.cw - grid.cw, Math.floor(shift[1]) - cells[1] * grid.ch - grid.ch];
      this.bindTextures(u, { uColor: this.lit.colors[0], uData: this.scene.colors[1], uDepth: this.scene.depth, uShapes: grid.atlas.shapes });
      gl.bindFramebuffer(gl.FRAMEBUFFER, grid.out.fb);
      gl.viewport(0, 0, grid.out.w, grid.out.h);
      gl.uniform2f(u.uCell, grid.cw, grid.ch);
      gl.uniform2fv(u.uOrigin, grid.origin);
      gl.uniform2i(u.uCellShift, cells[0], cells[1]);
      gl.uniform1i(u.uFine, fine);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  /** Painted style: one texel per chunky pixel, square and as wide as a character. */
  drawPainting({ camera, weather, look, time, worldShift }, toScene, shadowMat, sunDir) {
    const { gl, progs, paint } = this, { u } = progs.paint, size = this.world.cw;
    const cells = worldShift.map((v) => Math.floor(v / size)), t = Math.tan(camera.fov / 2);
    paint.origin = worldShift.map((v, i) => Math.floor(v) - cells[i] * size - size);
    gl.useProgram(progs.paint.p);
    this.bindTextures(u, { uColor: this.lit.colors[0], uData: this.scene.colors[1], uDepth: this.scene.depth, uShadow: this.shadow.depth });
    gl.bindFramebuffer(gl.FRAMEBUFFER, paint.fb);
    gl.viewport(0, 0, paint.w, paint.h);
    gl.uniformMatrix4fv(u.uShadowMat, false, shadowMat);
    gl.uniform2f(u.uCell, size, size);
    gl.uniform2fv(u.uOrigin, paint.origin);
    gl.uniform2i(u.uCellShift, cells[0], cells[1]);
    gl.uniform2fv(u.uToScene, toScene);
    gl.uniform2f(u.uScreen, this.w, this.h);
    gl.uniform2f(u.uNearFar, camera.near, camera.far);
    gl.uniform2f(u.uLens, (t * this.w) / this.h, t);
    setBeams(gl, u, look);
    const palette = look.paint ?? [];
    gl.uniform1i(u.uPaletteSize, palette.length);
    if (palette.length) gl.uniform3fv(u.uPalette, palette.flatMap((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)));
    for (const [name, v] of Object.entries({ uCam: camera.eye, uForward: camera.forward, uCamRight: camera.right, uCamUp: camera.up, uMoonDir: sunDir, uSunColor: look.sun, uSky: look.sky })) gl.uniform3fv(u[name], v);
    for (const [name, v] of Object.entries({ uTime: time, uMist: look.mist, uRain: weather.rain, uSnow: look.snow, uPaper: look.paper })) gl.uniform1f(u[name], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
