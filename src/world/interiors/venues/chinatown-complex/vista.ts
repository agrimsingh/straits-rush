import * as THREE from 'three';
import type { Rect } from '../../kit/atlas';

/** An opening onto a part of the food centre that lies beyond the built hall. */
export interface Opening { x: number; y: number; z: number; ry: number; w: number; h: number; /** Half width and depth of the room seen through it. */ half: number; depth: number; green: boolean; seed: number }

const f = (v: number) => v.toFixed(5);
const rect = (r: Rect) => `vec4(${r.map(f).join(', ')})`;

/**
 * Draws the rooms behind openings by tracing each view ray through a virtual box: tiled floor, beamed
 * ceiling, rows of stalls on the walls and columns and tables in between. The hall fills its podium, so
 * this depth cannot be built as geometry.
 */
export function vistaMesh(list: Opening[], sheet: THREE.Texture, red: Rect, green: Rect, k: THREE.Vector4) {
  const pos: number[] = [], loc: number[] = [], room: number[] = [], dir: number[] = [], idx: number[] = [];
  for (const o of list) {
    const c = Math.cos(o.ry), s = Math.sin(o.ry), n = pos.length / 3;
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const a = (u * o.w) / 2, y = v * o.h;
      pos.push(o.x + a * c, o.y + y, o.z - a * s); loc.push(a, y); room.push(o.half, o.depth, o.green ? 1 : 0, o.seed); dir.push(c, s);
    }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aLoc', new THREE.Float32BufferAttribute(loc, 2));
  g.setAttribute('aRoom', new THREE.Float32BufferAttribute(room, 4));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 2));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tPhoto: { value: sheet }, uK: { value: k } },
    vertexShader: /* glsl */ `
attribute vec2 aLoc, aDir; attribute vec4 aRoom;
varying vec3 vO, vD; varying vec4 vRoom;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 d = transpose(mat3(modelMatrix)) * (w.xyz - cameraPosition);
  vO = vec3(aLoc, 0.0);
  vD = vec3(d.x * aDir.x - d.z * aDir.y, d.y, -(d.x * aDir.y + d.z * aDir.x));
  vRoom = aRoom;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D tPhoto; uniform vec4 uK;
varying vec3 vO, vD; varying vec4 vRoom;
const float TOP = 4.15, ROW = 3.5, LEN = 12.4;
const vec4 RED = ${rect(red)}, GRN = ${rect(green)};
float hs(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 stalls(float u, float y, float lod) {
  if (y > ROW) return vec3(0.3, 0.29, 0.27) * (0.6 + 0.4 * smoothstep(TOP, ROW, y));
  vec4 R = vRoom.z > 0.5 ? GRN : RED;
  // Shuffle the four stalls of the row so the repeat is less regular.
  float bay = floor(u / (LEN / 4.0)), grp = floor(bay / 4.0), pick = mod(mod(bay, 4.0) * (mod(grp, 2.0) < 0.5 ? 1.0 : 3.0) + grp + floor(vRoom.w), 4.0);
  float q = (pick + clamp(fract(u / (LEN / 4.0)), 0.01, 0.99)) / 4.0;
  return textureLod(tPhoto, mix(R.xy, R.zw, vec2(q, clamp(y / ROW, 0.0, 1.0))), lod).rgb * (0.8 + 0.35 * hs(vec2(bay, 7.0)));
}
// Distance to an axis-aligned box, or -1.
float box(vec3 o, vec3 inv, vec3 c, vec3 e, out vec3 n) {
  vec3 a = (c - e - o) * inv, b = (c + e - o) * inv, lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), lo.z), t1 = min(min(hi.x, hi.y), hi.z);
  n = t0 == lo.x ? vec3(-sign(inv.x), 0, 0) : t0 == lo.y ? vec3(0, -sign(inv.y), 0) : vec3(0, 0, -sign(inv.z));
  return t1 > max(t0, 0.0) ? t0 : -1.0;
}
// Distance to an upright disc of small thickness.
float disc(vec3 o, vec3 d, vec3 c, float r, out float up) {
  float t = (c.y - o.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y);
  up = 1.0;
  if (t > 0.0 && length((o + d * t).xz - c.xz) < r) return t;
  vec2 q = o.xz - c.xz; float a = dot(d.xz, d.xz), b = dot(q, d.xz), h = b * b - a * (dot(q, q) - r * r);
  if (h < 0.0) return -1.0;
  t = (-b - sqrt(h)) / a; up = 0.0;
  float y = o.y + d.y * t;
  return y < c.y && y > c.y - 0.05 ? t : -1.0;
}
// Pools of light under the fittings.
float pool(vec2 p) { vec2 q = (fract(p / vec2(2.6, 3.0)) - 0.5) * vec2(2.6, 3.0); return 0.7 + 0.5 / (1.0 + dot(q, q) * 0.8); }
void main() {
  vec3 o = vO, d = normalize(vD);
  d.z = max(d.z, 1e-3);
  vec3 inv = 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-5);
  float px = length(fwidth(vO.xy));
  float hw = vRoom.x, dep = vRoom.y, seed = vRoom.w;
  bool gz = vRoom.z > 0.5;
  float tx = ((d.x > 0.0 ? hw : -hw) - o.x) * inv.x, ty = ((d.y > 0.0 ? TOP : 0.0) - o.y) * inv.y, tz = dep * inv.z;
  float t = min(min(tx, ty), tz);
  vec3 p = o + d * t;
  float foot = px * (1.0 + t / max(length(vD), 0.5));
  vec3 col;
  float gain = mix(0.35, 1.0, uK.w);
  if (t == ty) {
    float graze = foot / max(abs(d.y), 0.05);
    if (d.y < 0.0) {
      vec2 g = p.xz / 0.3, e = abs(fract(g) - 0.5);
      float sharp = 1.0 - smoothstep(0.02, 0.12, graze);
      float line = smoothstep(0.46, 0.5, max(e.x, e.y)) * sharp;
      col = vec3(0.095, 0.092, 0.088) * pool(p.xz) * (1.0 + (hs(floor(g)) - 0.5) * 0.12 * sharp) * (1.0 - 0.3 * line);
      float wd = min(hw - abs(p.x), dep - p.z);
      col *= 0.55 + 0.45 * smoothstep(0.0, 1.5, wd);
      col += vec3(0.03, 0.025, 0.02) * exp(-wd / 1.5) * uK.w;
    } else {
      vec2 q = abs(fract(p.xz / vec2(2.6, 3.0)) - 0.5) * vec2(2.6, 3.0);
      float tube = (1.0 - smoothstep(0.6, 0.6 + graze, q.x)) * (1.0 - smoothstep(0.04, 0.04 + graze, q.y)) * clamp(0.1 / (0.1 + graze), 0.3, 1.0);
      float beam = 1.0 - smoothstep(0.15, 0.2 + graze, abs(fract(p.z / 6.0 + 0.5) - 0.5) * 6.0);
      float duct = 1.0 - smoothstep(0.4, 0.4 + graze, abs(fract(p.x / 9.6) - 0.5) * 9.6);
      col = vec3(0.1, 0.097, 0.092) * pool(p.xz) * (1.0 - 0.45 * beam) * (1.0 - 0.3 * duct) + vec3(1.5, 1.45, 1.4) * tube * (1.0 - duct);
    }
    col *= uK.x;
  } else {
    float u = (t == tz ? p.x : p.z * sign(d.x)) + seed * 3.1;
    float lod = clamp(log2(max(foot * 82.0 / max(t == tz ? d.z : abs(d.x), 0.15), 1.0)), 0.0, 4.0);
    col = stalls(u, p.y, lod) * (t == tz ? 0.36 : 0.3) * gain;
  }
  // Columns and tables on a grid, walked cell by cell.
  vec3 tint = gz ? vec3(0.09, 0.11, 0.05) : vec3(0.1, 0.016, 0.012), seat = gz ? vec3(0.13, 0.18, 0.15) : tint, band = gz ? vec3(0.02, 0.08, 0.045) : vec3(0.2, 0.06, 0.035);
  const vec2 CELL = vec2(3.2, 3.0);
  vec2 st = sign(d.xz + 1e-6), cell = floor((o.xz + d.xz * 0.01) / CELL);
  float best = t;
  for (int i = 0; i < 14; i++) {
    vec2 cc = (cell + 0.5) * CELL;
    if (cc.y > dep - 1.5 || abs(cc.x) > hw - 1.0) break;
    vec3 n; float h;
    if (cell.y > 0.5 && mod(cell.y + floor(seed), 3.0) < 0.5 && mod(cell.x, 3.0) < 0.5) {
      h = box(o, inv, vec3(cc.x, TOP * 0.5, cc.y), vec3(0.27, TOP * 0.5, 0.27), n);
      if (h > 0.0 && h < best) { best = h; float y = o.y + d.y * h; col = (y > 1.6 ? band : vec3(0.2, 0.195, 0.185)) * (abs(n.x) > 0.5 ? 0.7 : 1.0) * (0.6 + 0.4 * smoothstep(0.0, 1.0, y)) * uK.x; }
    } else if (cc.y > 4.0 && hs(cell + seed) > 0.2) {
      for (int j = 0; j < 2; j++) {
        vec2 c2 = cc + vec2(0.0, float(j) * 1.4 - 0.7);
        h = box(o, inv, vec3(c2.x, 0.74, c2.y), vec3(0.6, 0.025, 0.36), n);
        if (h > 0.0 && h < best) { best = h; col = tint * (n.y > 0.5 ? 1.0 : 0.3) * uK.x; }
        h = box(o, inv, vec3(c2.x, 0.36, c2.y), vec3(0.05, 0.36, 0.05), n);
        if (h > 0.0 && h < best) { best = h; col = vec3(0.01); }
        for (int s = 0; s < 4; s++) {
          vec2 sc = c2 + vec2(s < 2 ? -0.3 : 0.3, (s & 1) == 0 ? -0.56 : 0.56);
          float up; h = disc(o, d, vec3(sc.x, 0.46, sc.y), 0.15, up);
          if (h > 0.0 && h < best) { best = h; col = seat * (up > 0.5 ? 1.0 : 0.5) * uK.x; }
          h = box(o, inv, vec3(sc.x, 0.21, sc.y), vec3(0.03, 0.21, 0.03), n);
          if (h > 0.0 && h < best) { best = h; col = vec3(0.01); }
        }
      }
    }
    vec2 nb = ((cell + step(0.0, st)) * CELL - o.xz) * inv.xz;
    float tn = min(nb.x, nb.y);
    if (best < tn || tn > t) break;
    if (nb.x < nb.y) cell.x += st.x; else cell.y += st.y;
  }
  col *= 1.0 - 0.3 * smoothstep(6.0, 30.0, best);
  gl_FragColor = vec4(col * uK.z, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const m = new THREE.Mesh(g, mat);
  m.name = 'vistas'; m.matrixAutoUpdate = false; m.userData.noReflection = true;
  return m;
}
