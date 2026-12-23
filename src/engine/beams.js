export const MAX_BEAMS = 6;

/**
 * Sunlight through gaps in a forest canopy. Each gap is an ellipse on the ground; the light
 * that lands there arrives as a slanted column along the sun's direction. The same shape
 * decides what is sunlit (`sunGap`) and where the lit air is seen from the side (`beamAir`),
 * so a beam always ends exactly on the patch it lights.
 *
 * Needs uMoonDir and vnoise. With no gaps, everything is lit as usual.
 */
export const BEAMS = `
uniform int uBeamCount;
uniform vec4 uBeamAt[${MAX_BEAMS}];      // middle of the lit patch, strength of the visible beam
uniform vec4 uBeamShape[${MAX_BEAMS}];   // cos, sin of its turn, 1 / half width, 1 / half depth
uniform vec3 uBeamCore, uBeamEdge;       // color the lit air adds, in the middle and at the rim

vec2 beamAxes(int i, vec3 v) {
  v.xz -= uMoonDir.xz * (v.y / uMoonDir.y);
  vec4 s = uBeamShape[i];
  return vec2(v.x * s.x - v.z * s.y, v.x * s.y + v.z * s.x) * s.zw;
}
/** How sunlit a point is, and how much of that comes from a visible beam. */
vec2 sunGap(vec3 p) {
  if (uBeamCount == 0) return vec2(1.0, 0.0);
  vec2 lit = vec2(0.0);
  for (int i = 0; i < uBeamCount; i++) {
    vec2 b = beamAxes(i, p - uBeamAt[i].xyz), leafy = b / uBeamShape[i].zw;
    float r = length(b) + (vnoise(leafy * 0.9 + float(i) * 7.0) - 0.5) * 0.34 + (vnoise(leafy * 3.1) - 0.5) * 0.12;
    // The open clearing fades out towards its rim; narrow beams end abruptly.
    float v = uBeamAt[i].w > 0.0 ? smoothstep(1.02, 0.90, r) : smoothstep(1.05, 0.62, r) * (0.62 + 0.38 * smoothstep(0.75, 0.1, r));
    lit = max(lit, vec2(v, uBeamAt[i].w > 0.0 ? v : 0.0));
  }
  return lit;
}
/** Where a view ray is inside one column: from, to, and the longest such stretch. */
vec3 beamSpan(int i, vec3 from, vec3 dir, float reach, float size) {
  vec2 o = beamAxes(i, from - uBeamAt[i].xyz), d = beamAxes(i, dir);
  float dd = max(dot(d, d), 1e-6), mid = -dot(o, d) / dd, off = dot(o, o) - dot(o, d) * dot(o, d) / dd;
  if (off >= size * size) return vec3(0.0);
  float h = sqrt((size * size - off) / dd);
  return vec3(max(mid - h, 0.0), min(mid + h, reach), 2.0 * size / sqrt(dd));
}
/** Flat bands with a crisp edge and a greener rim, the way a poster painter draws light. */
float beamBand(vec3 s) { return smoothstep(0.04, 0.34, max(s.y - s.x, 0.0) / max(s.z, 1e-3)); }
vec3 addAir(vec3 c, vec3 air) { return c + air * (1.0 - c); }
`;

/** Uniforms for BEAMS. */
export function setBeams(gl, u, look) {
  const beams = (look.beams ?? []).slice(0, MAX_BEAMS);
  gl.uniform1i(u.uBeamCount, beams.length);
  if (!beams.length) return;
  gl.uniform4fv(u.uBeamAt, beams.flatMap((b) => [b.x, b.y ?? 0, b.z, b.haze ?? 1]));
  gl.uniform4fv(u.uBeamShape, beams.flatMap((b) => {
    const a = ((b.turn ?? 0) * Math.PI) / 180;
    return [Math.cos(a), Math.sin(a), 2 / b.w, 2 / b.d];
  }));
  if (u.uBeamCore) gl.uniform3fv(u.uBeamCore, look.beamColors[0]);
  if (u.uBeamEdge) gl.uniform3fv(u.uBeamEdge, look.beamColors[1]);
}
