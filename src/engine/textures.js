import { rng } from './math.js';

/** Photo layers, in the order they sit on the GPU. tools/bake-textures.py makes the files. */
export const PHOTOS = ['wood', 'boards', 'plaster', 'clay', 'bark', 'scales', 'rock', 'stone', 'thatch', 'turf', 'dirt', 'mud', 'litter', 'gravel', 'metal', 'linen', 'snow'];
/** `#define P_WOOD 0.0` and so on, for the shaders. */
export const PHOTO_DEFINES = PHOTOS.map((name, i) => `#define P_${name.toUpperCase()} ${i}.0`).join('\n');
/** Twigs and tufts with see-through gaps: tiles of textures/leaves.avif. */
export const LEAF = { maple: 0, broad: 1, fir: 2, pine: 3, blossom: 4, willow: 5, bamboo: 6, grass: 7 };

/**
 * Photographed skies. sun: where the sun is in the picture, as a share of a full turn and in degrees above the
 * horizon. `rise` stretches the picture so its sun stands where the map's light comes from. hue: average color.
 */
export const SKIES = {
  day: { layer: 0, sun: 0.5951, height: 47.9, rise: true, hue: [0.762, 0.914, 1.324] },
  dusk: { layer: 1, sun: 0.6119, height: 4.6, hue: [0.617, 0.920, 1.463] },
  rain: { layer: 2, sun: 0.5817, height: 23.2, hue: [0.850, 0.959, 1.191] },
};
const SIZE = 1024, TILE = 512, SKY = [3072, 768], NOISE = 256;

/** All pictures the shaders read. They load while the game already runs; until then surfaces are plain paint. */
export class Textures {
  constructor(gl, base = 'textures') {
    this.gl = gl;
    this.base = base;
    const levels = Math.log2(SIZE) + 1;
    this.color = this.array(SIZE, SIZE, PHOTOS.length, levels, gl.SRGB8_ALPHA8, [137, 137, 137, 255]);
    this.relief = this.array(SIZE, SIZE, PHOTOS.length, levels, gl.RGBA8, [128, 128, 200, 255]);
    this.leaves = this.array(TILE, TILE, 8, 8, gl.SRGB8_ALPHA8, [137, 137, 137, 255]);
    this.sky = this.array(...SKY, 3, 9, gl.RGBA8, [74, 74, 74, 255]);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (const t of [this.leaves]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE); }
    this.noise = this.makeNoise();
    this.ready = this.load();
  }

  array(w, h, layers, levels, format, [r, g, b, a]) {
    const { gl } = this, t = gl.createTexture(), sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, w, h, layers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    const flat = new Uint8Array(w * h * 4);
    new Uint32Array(flat.buffer).fill(((a << 24) | (b << 16) | (g << 8) | r) >>> 0);
    for (let i = 0; i < layers; i++) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, flat);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    return t;
  }

  /** Random numbers to blend between: one lookup does what four hashes and three mixes did. */
  makeNoise() {
    const { gl } = this, t = gl.createTexture(), rand = rng(7), data = Float32Array.from({ length: NOISE * NOISE }, rand);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, NOISE, NOISE, 0, gl.RED, gl.FLOAT, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    return t;
  }

  async load() {
    const { gl } = this;
    const picture = async (name) => {
      const res = await fetch(`${this.base}/${name}.avif`);
      if (!res.ok) throw new Error(`${name}: ${res.status}`);
      return createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    };
    /** Upload one array, a layer at a time, so that no frame has to wait for all of them. */
    const fill = async (texture, names, height = 0) => {
      const got = await Promise.allSettled(names.map(async (name, layer) => {
        const img = await picture(name);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        if (height) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, img.width, height, img.height / height, gl.RGBA, gl.UNSIGNED_BYTE, img);
        else gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, img.width, img.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, img);
        img.close();
      }));
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      for (const r of got) if (r.status === 'rejected') console.warn('Texture missing, using plain paint:', r.reason);
    };
    await Promise.all([
      fill(this.sky, Object.keys(SKIES).map((n) => `sky-${n}`)), fill(this.leaves, ['leaves'], TILE),
      fill(this.color, PHOTOS.map((n) => `color/${n}`)), fill(this.relief, PHOTOS.map((n) => `surface/${n}`)),
    ]);
  }
}
