import { createAtlas } from './glyphs.js';
import { FACES, LightShadows, SHADOW_SLOTS } from './light-shadows.js';
import { STRIDE, chunkMesh } from './mesh.js';
import { identity, lookAt, mul, normalize, orthographic, add, length, scale, sphereVisible, sub } from './math.js';
import * as S from './shaders.js';
import { PAINT_FS } from './paint.js';
import { setBeams } from './beams.js';

const SHADOW_SIZE = 2048;
const SHADOW_HALF = 26;
const SHADOW_SNAP = 2;   // metres the hero moves before static shadows are redrawn
const LAMP_TILE = 320;       // shadow resolution of one cube face of one lantern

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

/** Framebuffer with `n` RGBA8 color targets and optional depth texture. */
function target(gl, w, h, n, withDepth) {
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const colors = Array.from({ length: n }, (_, i) => {
    const t = texture(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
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
 * Frame: shadow map -> lit 3D scene (color, normal, material, depth)
 *        -> two cell grids (world + hero) -> glyph composite.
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
    this.progs = compile(gl, {
      scene: [S.SCENE_VS, S.SCENE_FS],
      grass: [S.GRASS_VS, S.BLADES_FS],
      particles: [S.PARTICLE_VS, S.BITS_FS],
      rain: [S.RAIN_VS, S.BITS_FS],
      sky: [S.SKY_VS, S.SKY_FS],
      shadow: [S.SCENE_VS, S.SHADOW_FS],
      paint: [S.FULLSCREEN_VS, PAINT_FS],
      occlusion: [S.FULLSCREEN_VS, S.OCCLUSION_FS],
      cells: [S.FULLSCREEN_VS, S.CELLS_FS],
      composite: [S.FULLSCREEN_VS, S.COMPOSITE_FS],
    });
    this.emptyVao = gl.createVertexArray();
    this.staticShadow = target(gl, SHADOW_SIZE, SHADOW_SIZE, 0, true);
    this.shadow = target(gl, SHADOW_SIZE, SHADOW_SIZE, 0, true);
    this.lampStatic = target(gl, LAMP_TILE * FACES, LAMP_TILE * SHADOW_SLOTS, 0, true);
    this.lamp = target(gl, LAMP_TILE * FACES, LAMP_TILE * SHADOW_SLOTS, 0, true);
    this.lampShadows = new LightShadows();
    for (const { depth } of [this.shadow, this.lamp]) {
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
    this.scene?.dispose();
    if (this.litOnly) gl.deleteFramebuffer(this.litOnly);
    // Cells average a 4x4 sample grid, so rendering any finer is wasted work. Painted pixels are
    // built from fewer samples still.
    const s = this.raw ? 1 : Math.min(1, (this.style === 'painted' ? 2.6 : 4) / Math.round(this.cellCss * dpr)) * this.quality;
    this.scene = target(gl, Math.ceil(w * s), Math.ceil(h * s), 2, true);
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
    return Object.assign(this.mesh(sorted), { chunks });
  }
  /** Release a mesh or instanced batch. */
  free({ vao, vbo, ibo }) {
    const { gl } = this;
    gl.deleteVertexArray(vao);
    for (const b of [vbo, ibo]) if (b) gl.deleteBuffer(b);
  }
  /** Forget cached shadows; call after the level changes. */
  resetShadows() {
    this.shadowKey = null;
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

  bindTextures(u, map) {
    const { gl } = this;
    Object.entries(map).forEach(([name, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u[name], i);
    });
  }

  drawItems(u, items, viewProj, eye) {
    const { gl } = this;
    for (const it of items) {
      if (!it.mesh.count) continue;
      gl.uniformMatrix4fv(u.uModel, false, it.model ?? identity());
      if (u.uFine) gl.uniform1i(u.uFine, it.fine ? 1 : 0);
      if (u.uWorn) gl.uniform1i(u.uWorn, it.fine && it.model && !it.loose ? 1 : 0);
      gl.bindVertexArray(it.mesh.vao);
      if (!it.mesh.chunks) gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      else {
        // Nearest first, so hidden surfaces fail the depth test before they are shaded.
        const seen = it.mesh.chunks.filter((c) => sphereVisible(viewProj, c.center, c.radius));
        if (eye) seen.sort((a, b) => length(sub(a.center, eye)) - length(sub(b.center, eye)));
        for (const c of seen) gl.drawArrays(gl.TRIANGLES, c.first, c.count);
      }
    }
  }

  /**
   * Shadows of the nearest lanterns. Same idea as the moon: the level is cached per
   * light and only redrawn when that light moves, then moving things go on top.
   */
  drawLampShadows(frame, lights) {
    const { gl, lampShadows, progs } = this, u = progs.shadow.u;
    lampShadows.assign(lights, frame.hero, frame.dt);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    const tile = (slot, face) => gl.viewport(face * LAMP_TILE, slot * LAMP_TILE, LAMP_TILE, LAMP_TILE);

    const level = frame.items.filter((i) => i.static);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lampStatic.fb);
    for (const slot of lampShadows.stale(1)) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, slot * LAMP_TILE, LAMP_TILE * FACES, LAMP_TILE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      for (const { face, matrix } of lampShadows.faces(slot)) {
        tile(slot, face);
        gl.uniformMatrix4fv(u.uViewProj, false, matrix);
        this.drawItems(u, level, matrix);
      }
    }
    const w = this.lamp.w, h = this.lamp.h;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.lampStatic.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.lamp.fb);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lamp.fb);
    const moving = frame.items.filter((i) => !i.static && !i.noShadow && (i.bounds || i.mesh.chunks));
    lampShadows.slots.forEach((s, slot) => {
      if (!s?.ready) return;
      const near = moving.filter((i) => !i.bounds || length(sub(i.bounds.center, s.pos)) < s.radius + i.bounds.radius);
      if (near.length) for (const { face, matrix } of lampShadows.faces(slot)) {
        const seen = near.filter((i) => !i.bounds || sphereVisible(matrix, i.bounds.center, i.bounds.radius));
        if (!seen.length) continue;
        tile(slot, face);
        gl.uniformMatrix4fv(u.uViewProj, false, matrix);
        this.drawItems(u, seen, matrix);
      }
    });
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
    gl.useProgram(progs.shadow.p);
    gl.uniformMatrix4fv(progs.shadow.u.uViewProj, false, shadowMat);
    gl.uniform1f(progs.shadow.u.uTime, frame.time);
    gl.uniform1f(progs.shadow.u.uGust, weather.gust);
    if (this.shadowKey !== c.join()) {
      this.shadowKey = c.join();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticShadow.fb);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.drawItems(progs.shadow.u, frame.items.filter((i) => i.static), shadowMat);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.staticShadow.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.shadow.fb);
    gl.blitFramebuffer(0, 0, SHADOW_SIZE, SHADOW_SIZE, 0, 0, SHADOW_SIZE, SHADOW_SIZE, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fb);
    this.drawItems(progs.shadow.u, frame.items.filter((i) => !i.noShadow && !i.static), shadowMat);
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
      gl.uniform1f(u.uView, camera.blend);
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
      this.bindTextures(u, { uShadow: this.shadow.depth, uLampShadow: this.lamp.depth });
      return u;
    };
    this.drawItems(setup(progs.scene), [...frame.items].reverse(), camera.viewProj, camera.eye);
    let u = setup(progs.grass);
    gl.uniform1i(u.uFine, 0);
    gl.uniform1i(u.uBlades, 1);
    gl.uniform3fv(u.uBladeA, look.blades[0]);
    gl.uniform3fv(u.uBladeB, look.blades[1]);
    gl.uniform3fv(u.uRipe, look.ripe);
    for (const g of frame.grass) {
      gl.bindVertexArray(g.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, g.verts, g.count);
    }
    this.drawOcclusion(camera);
    if (frame.particles.count) {
      u = setup(progs.particles);
      gl.uniform1i(u.uFine, 1);
      gl.uniform3fv(u.uCamRight, camera.right);
      gl.uniform3fv(u.uCamUp, camera.up);
      gl.bindVertexArray(frame.particles.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, frame.particles.verts, frame.particles.count);
    }

    // Sky fills whatever the scene left empty. The drone view never sees it.
    if (camera.blend > 0) {
      u = setup(progs.sky);
      const t = Math.tan(camera.fov / 2);
      gl.uniform3fv(u.uForward, camera.forward);
      gl.uniform3fv(u.uCamRight, camera.right);
      gl.uniform3fv(u.uCamUp, camera.up);
      gl.uniform2f(u.uLens, (t * this.w) / this.h, t);
      gl.uniform1i(u.uPainted, painted ? 1 : 0);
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

    // 3D image -> character cells.
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyVao);
    const toScene = [this.scene.w / this.w, this.scene.h / this.h];
    if (painted) this.drawPainting(frame, toScene, shadowMat, sunDir);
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
      uColor: this.scene.colors[0], uPaint: this.paint.colors[0],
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

  /** Darken corners and contacts in the lit image. Runs before rain, sparks and sky are added. */
  drawOcclusion(camera) {
    const { gl, progs, scene } = this, { u } = progs.occlusion, t = Math.tan(camera.fov / 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litOnly);
    gl.useProgram(progs.occlusion.p);
    this.bindTextures(u, { uData: scene.colors[1], uDepth: scene.depth });
    gl.uniform2f(u.uNearFar, camera.near, camera.far);
    gl.uniform2f(u.uLens, (t * this.w) / this.h, t);
    gl.uniform3fv(u.uForward, camera.forward);
    gl.uniform3fv(u.uCamRight, camera.right);
    gl.uniform3fv(u.uCamUp, camera.up);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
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
      this.bindTextures(u, { uColor: this.scene.colors[0], uData: this.scene.colors[1], uDepth: this.scene.depth, uShapes: grid.atlas.shapes });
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
    this.bindTextures(u, { uColor: this.scene.colors[0], uData: this.scene.colors[1], uDepth: this.scene.depth, uShadow: this.shadow.depth });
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
