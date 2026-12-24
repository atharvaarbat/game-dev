import list from '../maps/plant-list.js';
import { HEAD, MAX_LIGHTS, WIND } from './shaders.js';
import { sphereVisible } from './math.js';
import { MAT } from './materials.js';
import { TREAD_SIZE } from './tread.js';

/**
 * Trees, bushes and grass from scanned models (tools/bake-plants.mjs).
 *
 * A map only holds places: which plant, where, how big, which way round. Every frame the places in view are gathered by
 * distance into three lists, near ones for the full model, further ones for a plainer model and the rest for a picture
 * of the plant, and each list is drawn in one go. Around each distance one model shrinks into the ground while the
 * next grows out of it, so nothing pops.
 */
export const MODELS = new Map(list.models.map((m) => [m.name, m]));
/**
 * How far each kind is drawn as a full model, as a plain one and as a picture. swing: how much wind moves it. bend: how much
 * it gives way to feet. shade: casts a shadow. cell: metres of the grid its places are kept in.
 */
export const KINDS = {
  turf: { reach: [5, 12, 40], swing: 0.16, bend: 1, cell: 7 }, dry: { reach: [5.5, 13, 44], swing: 0.22, bend: 1, cell: 7 }, tall: { reach: [7, 16, 64], swing: 0.42, bend: 0.92, cell: 8 },
  weed: { reach: [6, 14, 26], swing: 0.10, bend: 0.9, cell: 9 }, flower: { reach: [6, 14, 30], swing: 0.16, bend: 0.9, cell: 9 }, fern: { reach: [9, 20, 40], swing: 0.12, bend: 0.8, cell: 9 },
  bush: { reach: [12, 28, 95], swing: 0.13, bend: 0.34, shade: true, cell: 14 }, heather: { reach: [9, 22, 60], swing: 0.10, bend: 0.5, shade: true, cell: 12 },
  tree: { reach: [15, 38, 1e4], swing: 0.24, bend: 0, shade: true, cell: 18 }, fir: { reach: [15, 38, 1e4], swing: 0.18, bend: 0, shade: true, cell: 18 }, pine: { reach: [15, 38, 1e4], swing: 0.20, bend: 0, shade: true, cell: 18 },
};
const GRASS = new Set(['turf', 'dry', 'tall']);
const BYTES = 20;                        // a corner of a model
const MAX = 40000;                       // places drawn in one frame, all lists together

const LIT_INPUTS = `uniform highp sampler2DShadow uShadow, uMidShadow;
uniform mat4 uShadowMat, uMidMat;
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec3 uLightCol[${MAX_LIGHTS}];
out vec4 vLit;                           // lamp light, and how much sun gets here: for grass, worked out here once per corner
`;
// texture(), not textureLod(): on Windows the latter turns into something Direct3D will not take in a vertex shader,
// and the browser then drops the whole page's graphics.
const LIT = `  vLit = vec4(0.0, 0.0, 0.0, 1.0);
  if (uKind == ${MAT.GRASS}) {
    // Blades are so slim that light hardly changes across one, and so many that working it out per pixel is what makes grass dear.
    vec3 at = vec3(root.x, aPlace.y + own.y * 0.8 + 0.05, root.z), a = (uShadowMat * vec4(at, 1.0)).xyz * 0.5 + 0.5, b = (uMidMat * vec4(at, 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(a.xy, vec2(0.02))) && all(lessThan(a.xy, vec2(0.98)))) vLit.a = texture(uShadow, vec3(a.xy, a.z - 0.0012));
    else if (all(greaterThan(b.xy, vec2(0.02))) && all(lessThan(b.xy, vec2(0.98)))) vLit.a = texture(uMidShadow, vec3(b.xy, b.z - 0.0015));
    for (int i = 0; i < uLightCount; i++) {
      vec3 l = uLightPos[i].xyz - p;
      float far = length(l), k = far / uLightPos[i].w;
      if (k >= 1.0) continue;
      float fall = (1.0 - k * k); fall *= fall * 1.12 / (0.7 + far * far * 0.27);
      vLit.rgb += uLightCol[i] * fall * (0.30 + 0.50 * abs(dot(n, l / far)));
    }
  }
`;
const plantVs = (lit) => `${HEAD}
layout(location=0) in vec4 aPos;         // place in the model, and how far it gives way
layout(location=1) in vec3 aNormal;
layout(location=2) in float aLayer;
layout(location=3) in vec2 aUv;
layout(location=4) in vec4 aPlace;       // xyz, size
layout(location=5) in vec4 aTurn;        // cos, sin, brightness, height
layout(location=6) in vec2 aRoot;        // where the blade this corner belongs to leaves the ground
uniform mat4 uViewProj;
uniform vec3 uEye, uTint;
uniform float uScale, uSwing, uBend;
uniform vec4 uReach;                     // where this model starts and ends, and how gradually
uniform int uKind;
${lit ? LIT_INPUTS : ''}uniform sampler2D uTread;                // which way the ground has been trodden, see tread.js
uniform vec2 uTreadAt;
${WIND}
out vec3 vPos, vLocal, vNormal, vTurn, vColor;
out vec2 vUv;
flat out ivec2 vKind;
void main() {
  float d = distance(aPlace.xyz, uEye);
  float there = smoothstep(uReach.x - uReach.z, uReach.x, d) * (1.0 - smoothstep(uReach.y - uReach.w, uReach.y, d));
  vKind = ivec2(uKind, 0); vUv = aUv; vColor = vec3(0.0); vNormal = vTurn = vec3(0.0, 1.0, 0.0); vPos = vLocal = aPlace.xyz;
${lit ? '  vLit = vec4(0.0);' : ''}
  if (there <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }      // belongs to another list
  float flex = max(aPos.w, 0.0), size = aPlace.w * uScale;
  vec3 own = aPos.xyz * vec3(1.0, aTurn.w, 1.0) * size, n = aNormal;
  own = vec3(aTurn.x * own.x + aTurn.y * own.z, own.y * there, aTurn.x * own.z - aTurn.y * own.x);
  n.xz = vec2(aTurn.x * n.x + aTurn.y * n.z, aTurn.x * n.z - aTurn.y * n.x);
  vec2 foot = aRoot * size;
  foot = vec2(aTurn.x * foot.x + aTurn.y * foot.y, aTurn.x * foot.y - aTurn.y * foot.x);
  vec3 root = vec3(aPlace.x + foot.x, aPlace.y, aPlace.z + foot.y);
  own.xyz += wind(root) * flex * uSwing * vec3(1.0, 0.0, 1.0);
  float shade = 1.0;
  if (uBend > 0.0) {
    vec2 off = abs(root.xz - uTreadAt);
    if (max(off.x, off.y) < ${(TREAD_SIZE / 2 - 0.5).toFixed(1)}) {
      vec2 way = textureLod(uTread, root.xz / ${TREAD_SIZE.toFixed(1)}, 0.0).xy;
      float down = min(length(way), 1.0);
      if (down > 0.01) {
        // The stem keeps its length: it leans over from the root, more towards the tip, and never through the ground.
        float lean = min(down * 1.12, 1.0) * uBend * 1.50 * (0.72 + 0.28 * flex), up = own.y;
        // Pressed blades fold in towards the way they lie instead of fanning out.
        own.xz = mix(own.xz, foot, down * 0.45) + way / max(length(way), 1e-4) * sin(lean) * up;
        own.y = max(up * cos(lean), min(up, 0.03 + 0.05 * flex));
        n = normalize(n + vec3(way.x, 0.0, way.y) * 0.5);
        shade = 1.0 - 0.18 * down;
      }
    }
  }
  vec3 p = aPlace.xyz + own;
  bool wood = aLayer > 127.5;
  int kind = wood ? ${MAT.BARK} : uKind;
  vKind = ivec2(kind, int(aLayer + 0.5) & 127);
  // Little light gets down between the blades, or into the middle of a crown.
  float open_ = uKind == ${MAT.GRASS} ? mix(0.38, 1.12, smoothstep(0.0, 0.75, flex)) : wood ? 0.92 : mix(0.60, 1.08, smoothstep(0.10, 0.45, flex));
  vColor = uTint * aTurn.z * open_ * shade;
  vPos = p; vLocal = p; vNormal = n; vTurn = n;
${lit ? LIT : ''}  gl_Position = uViewProj * vec4(p, 1.0);
}`;
export const PLANT_VS = plantVs(true);
/** For drawing into the shadow maps: it must not read them, and has no use for light. */
export const PLANT_SHADOW_VS = plantVs(false);
export const PLANT_SHADOW_FS = `${HEAD}
precision highp sampler2DArray;
in vec2 vUv;
flat in ivec2 vKind;
uniform sampler2DArray uPlants;
void main() { if (vKind.x != ${MAT.BARK} && texture(uPlants, vec3(vUv, float(vKind.y))).a < 0.4) discard; }`;

/** Metres over which one model gives way to the next. */
const soft = (d) => Math.min(6, d * 0.18), spot = [0, 0, 0];
const toHalf = (v) => { const x = new Uint32Array(new Float32Array([v]).buffer)[0], e = ((x >>> 23) & 255) - 112; return e <= 0 ? 0 : (e << 10) | ((x >>> 13) & 1023); };
/** Sort places (8 floats each) into square cells, in place. */
function grid(places, size, r, h) {
  const cells = new Map();
  for (let i = 0; i < places.length; i += 8) {
    const key = `${Math.floor(places[i] / size)},${Math.floor(places[i + 2] / size)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  const from = places.slice();
  let at = 0;
  return [...cells.values()].map((members) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], first = at;
    for (const i of members) {
      const s = from[i + 3], wide = r * s * 1.2, box = [[from[i] - wide, from[i] + wide], [from[i + 1] - 0.2, from[i + 1] + h * s * from[i + 7] * 1.1], [from[i + 2] - wide, from[i + 2] + wide]];
      box.forEach(([a, b], k) => { lo[k] = Math.min(lo[k], a); hi[k] = Math.max(hi[k], b); });
      places.set(from.subarray(i, i + 8), at);
      at += 8;
    }
    return { first, end: at, center: lo.map((v, k) => (v + hi[k]) / 2), radius: Math.hypot(...lo.map((v, k) => hi[k] - v)) / 2 };
  });
}

export class Plants {
  constructor(gl, base = 'plants') {
    this.gl = gl;
    this.sets = [];
    this.data = new Float32Array(MAX * 8);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.STREAM_DRAW);
    this.loaded = false;
    this.drawn = { full: 0, plain: 0, picture: 0 };
    this.ready = this.load(base).catch((err) => console.warn('No plants:', err));
  }

  async load(base) {
    const { gl } = this, get = async (name) => { const r = await fetch(`${base}/${name}`); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r; };
    const picture = async (name) => createImageBitmap(await (await get(name)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const [bin, leaves, pictures] = await Promise.all([get('models.bin').then((r) => r.arrayBuffer()), picture('leaves.avif'), picture('pictures.avif')]);
    this.leaves = await this.stack(leaves, 512, list.layers.length);
    this.pictures = await this.stack(pictures, 256, list.pictures);
    // Two crossed cards for every picture go at the end of the corners.
    const cards = new DataView(new ArrayBuffer(list.models.length * 8 * BYTES)), order = [];
    list.models.forEach((m, i) => {
      [[1, 0], [0, 1]].forEach(([x, z], k) => [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([s, y], c) => {
        const o = (i * 8 + k * 4 + c) * BYTES, put = (v) => Math.round((v / m.scale) * 32767);
        cards.setInt16(o, put(s * x * m.r), true); cards.setInt16(o + 2, put(y * m.h), true); cards.setInt16(o + 4, put(s * z * m.r), true); cards.setInt16(o + 6, y * (GRASS.has(m.kind) ? 32767 : 11000), true);
        // Lit like the round thing it stands for: from above, and a little to its own side.
        [s * x * 0.55, 0.75, s * z * 0.55].forEach((v, q) => cards.setInt8(o + 8 + q, Math.round(v * 127)));
        cards.setUint8(o + 11, m.picture);
        cards.setUint16(o + 12, toHalf((s + 1) / 2), true); cards.setUint16(o + 14, toHalf(y), true);
      }));
    });
    const split = list.vertices * BYTES, all = new Uint8Array(split + cards.byteLength), triangles = new Uint16Array(bin, split);
    all.set(new Uint8Array(bin, 0, split));
    all.set(new Uint8Array(cards.buffer), split);
    for (const o of [0, 4]) order.push(o, o + 1, o + 2, o, o + 2, o + 3);
    const index = new Uint16Array(triangles.length + order.length);
    index.set(triangles); index.set(order, triangles.length);
    this.corners = gl.createBuffer(); this.order = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    const vao = (base_) => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.order);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
      const at = base_ * BYTES;
      gl.vertexAttribPointer(0, 4, gl.SHORT, true, BYTES, at); gl.vertexAttribPointer(1, 3, gl.BYTE, true, BYTES, at + 8);
      gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, BYTES, at + 11); gl.vertexAttribPointer(3, 2, gl.HALF_FLOAT, false, BYTES, at + 12);
      gl.vertexAttribPointer(6, 2, gl.BYTE, true, BYTES, at + 16);
      for (const loc of [0, 1, 2, 3, 4, 5, 6]) gl.enableVertexAttribArray(loc);
      for (const loc of [4, 5]) gl.vertexAttribDivisor(loc, 1);
      return v;
    };
    this.shapes = new Map(list.models.map((m, i) => [m.name, [...m.lods.map((l) => ({ vao: vao(l.base), first: l.first, count: l.count })), { vao: vao(list.vertices + i * 8), first: triangles.length, count: 12 }]]));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.loaded = true;
    this.onReady?.();
  }
  /** Cut a tall picture into layers, one at a time: whole, it is taller than some graphics chips can take. */
  async stack(image, size, layers) {
    const cuts = await Promise.all(Array.from({ length: layers }, (_, i) => createImageBitmap(image, 0, i * size, size, size, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
    const { gl } = this, t = gl.createTexture(), sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(size) - 1, gl.SRGB8_ALPHA8, size, size, layers);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    cuts.forEach((cut, i) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, cut); cut.close(); });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 2);
    image.close();
    return t;
  }

  /** Take over a map's plants, { name: places }. The places are sorted in place, so the map may go on changing them. */
  plant(sets) {
    this.sets = Object.entries(sets).map(([name, places]) => {
      const model = MODELS.get(name), kind = KINDS[model.kind];
      return { name, model, kind, grass: GRASS.has(model.kind), places, cells: grid(places, kind.cell, model.r, model.h) };
    });
  }

  /**
   * Gather what this view shows. Returns lists to draw: { set, lod, first, count }. `shadow` asks for casters only, in plain
   * models near by and pictures beyond.
   */
  gather(viewProj, eye, shadow = null) {
    if (!this.loaded) return [];
    const { data } = this, lists = [];
    let at = 0;
    for (const set of this.sets) {
      const { reach } = set.kind;
      if (shadow && !set.kind.shade) continue;
      const seen = [];
      for (const c of set.cells) {
        if (!sphereVisible(viewProj, c.center, c.radius)) continue;
        const away = Math.hypot(c.center[0] - eye[0], c.center[1] - eye[1], c.center[2] - eye[2]);
        if (away - c.radius < reach[2]) seen.push([c, away]);
      }
      if (!seen.length) continue;
      if (!shadow) seen.sort((a, b) => a[1] - b[1]);                       // nearest first, so that they hide the rest
      for (let lod = shadow ? 1 : 0; lod < 3; lod++) {
        const from = shadow ? (lod === 1 ? -1 : shadow) : lod ? reach[lod - 1] : -1, to = shadow && lod === 1 ? shadow : reach[lod], first = at / 8;
        for (const [c, away] of seen) {
          const near = from > 0 ? from - soft(from) : -1;
          if (away + c.radius < near || away - c.radius > to || at + c.end - c.first > data.length) continue;
          if (away - c.radius >= near && away + c.radius <= to) { data.set(set.places.subarray(c.first, c.end), at); at += c.end - c.first; continue; }
          // The border runs through this cell: full models are far too dear to send any that would only shrink to nothing.
          const { places, model } = set, near2 = near > 0 ? near * near : -1, to2 = to * to;
          for (let i = c.first; i < c.end; i += 8) {
            const x = places[i], y = places[i + 1], z = places[i + 2], d = (x - eye[0]) ** 2 + (y - eye[1]) ** 2 + (z - eye[2]) ** 2;
            if (d < near2 || d > to2) continue;
            if (lod === 0) { const size = places[i + 3]; spot[0] = x; spot[1] = y + model.h * size * 0.5; spot[2] = z; if (!sphereVisible(viewProj, spot, Math.max(model.r, model.h * 0.6) * size * 1.15)) continue; }
            for (let k = 0; k < 8; k++) data[at + k] = places[i + k];
            at += 8;
          }
        }
        if (at / 8 > first) lists.push({ set, lod, first, count: at / 8 - first, from, to });
      }
    }
    if (at) {
      const { gl } = this;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.STREAM_DRAW);         // a fresh piece of memory: nothing waits for the last draw
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, at);
    }
    return lists;
  }

  /** Draw gathered lists with a program built on PLANT_VS. `unit`: a texture unit that is free for the pictures. */
  draw(u, lists, eye, tint, unit) {
    const { gl } = this;
    gl.uniform3fv(u.uEye, eye);
    gl.uniform1i(u.uPlants, unit);
    let bound = null;
    // Pictures last: they are furthest away, and sit in another stack.
    for (const { set, lod, first, count, from, to } of [...lists].sort((a, b) => a.lod - b.lod)) {
      const stack = lod === 2 ? this.pictures : this.leaves, shape = this.shapes.get(set.name)[lod];
      if (bound !== stack) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindSampler(unit, null); gl.bindTexture(gl.TEXTURE_2D_ARRAY, bound = stack); }
      gl.uniform4f(u.uReach, from, to, from > 0 ? soft(from) : 1e-3, soft(to));
      gl.uniform1f(u.uScale, set.model.scale);
      if (u.uSwing) gl.uniform1f(u.uSwing, set.kind.swing);
      // A picture is too coarse to bend.
      if (u.uBend) gl.uniform1f(u.uBend, lod < 2 ? set.kind.bend : 0);
      gl.uniform1i(u.uKind, set.grass ? MAT.GRASS : MAT.FOLIAGE);
      if (u.uTint) gl.uniform3fv(u.uTint, tint(set.model));
      gl.bindVertexArray(shape.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, first * 32);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, first * 32 + 16);
      gl.drawElementsInstanced(gl.TRIANGLES, shape.count, gl.UNSIGNED_SHORT, shape.first * 2, count);
    }
    gl.bindVertexArray(null);
  }
}
