// Direct light from the hall's pendants, stall fronts and column uplights, without looping over all of them per pixel.
// One half-float texture holds:
//  - a coarse volume of the light from every fitting beyond a few metres, as a mean and a direction;
//  - for each cell in plan, the few nearest fittings, which are evaluated exactly per pixel;
//  - the floor and ceiling light of light.webp;
//  - for each floor cell and view direction, the fittings whose reflections can land there.
// The shader reads it through `lpsDirect` and `lpsFloorGloss`, so another source of irradiance can replace either.
import * as THREE from 'three';
import { getPhotos } from './photos';
import { BEAR0, FRAME_POSTS } from './support';
import { CEIL, COLUMNS, E, LAMPS, STALLS, edgeDist, inRect } from './plan';

type V4 = [number, number, number, number];
const LAMP: V4[] = LAMPS.map(([x, y, z], i) => [x, y, z, 0.75 + 0.45 * (0.5 + 0.5 * Math.sin(i * 2.4))]);
const NEAR = STALLS.filter((s) => s.near && !s.out);
const FRONT: V4[] = NEAR.map((s) => [...inRect(s, -s.w * 0.4, s.d / 2 + 0.15), ...inRect(s, s.w * 0.4, s.d / 2 + 0.15)]);
const TINTS = [[1, 0.95, 0.88], [1, 0.82, 0.62], [0.9, 0.95, 1.05], [1.05, 0.72, 0.6], [1, 0.9, 0.7]];
const FRONT_C: V4[] = NEAR.map((s) => { const c = TINTS[(s.id * 7) % 5]; return [c[0], c[1], c[2], 0.7 + 0.5 * (((s.id * 37) % 11) / 10)]; });
// Uplights on the capitals of the columns near the corridor: where each beam starts.
const CAPS = [...COLUMNS.filter((c) => !c.hung).map((c): [number, number, number] => { const top = c.top - 0.2; return [c.x, c.tall ? 4.82 : (edgeDist(c.x, c.z) < 1.1 ? Math.max(top - 0.85, CEIL - 0.4) : Math.min(top - 1.1, E - 0.9)) + 0.72, c.z]; }), ...FRAME_POSTS.map(([x, z]): [number, number, number] => [x, BEAR0 - 1.5, z])].filter(([x, , z]) => edgeDist(x, z) < 16);

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const f = (v: number) => v.toFixed(4);

// Layout, in texels.
const HALF = 38, W = 512;
const G = 48, GS = (2 * HALF) / G; // volume nodes, node i at -HALF + (i + 0.5) * GS
const LAYERS = [0.4, 1.6, 3.0, 4.6, 6.4, 8.6, 12];
const C = 64, CS = (2 * HALF) / C; // candidate cells
const FC = 19, FS = (2 * HALF) / FC, DIRS = 24; // floor cells and view directions
const ROW_TABLE = 0, ROW_VOL = 1, ROW_PLAN = ROW_VOL + 3 * G, ROW_CELL = ROW_PLAN + G, ROW_FLOOR = ROW_CELL + 3 * C, ROW_LIT = ROW_FLOOR + Math.ceil((FC * FC * DIRS * 3) / W), LIT = 256, H = ROW_LIT + LIT;
const T_LAMP = 0, T_FRONT = 128, T_FRONTC = 192, T_CAP = 256, NONE = 63, NONE_C = 127;
// Each table ends in an empty slot. The shader always evaluates every slot: leaving a loop early
// with `break` costs several milliseconds on some GPUs.
const FLOOR_LAMPS = 8;

const lampDist = (i: number, x: number, z: number) => Math.hypot(LAMP[i][0] - x, LAMP[i][2] - z);
function frontAt(i: number, x: number, z: number): [number, number] {
  const [ax, az, bx, bz] = FRONT[i], ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
  return [ax + ex * t, az + ez * t];
}
const frontDist = (i: number, x: number, z: number) => { const [qx, qz] = frontAt(i, x, z); return Math.hypot(qx - x, qz - z); };
const lampE = (i: number, d2: number, ly: number) => (d2 > 200 ? 0 : ((LAMP[i][3] * 30) / (d2 + 5)) * (1 - ss(80, 200, d2)) * (0.35 + 0.65 * ss(-0.2, 0.8, ly)));
const frontE = (i: number, d2: number) => (d2 > 120 ? 0 : ((FRONT_C[i][3] * 7) / (d2 + 2.5)) * (1 - ss(50, 120, d2)));

/** Radius inside which fittings are exact, and the (at most four) fittings that reach into each cell. */
function split(n: number, dist: (i: number, x: number, z: number) => number, keep: number, cap: number) {
  const R = new Float32Array(G * G), ds: number[] = [];
  const node = (i: number) => -HALF + (i + 0.5) * GS;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    ds.length = 0;
    for (let k = 0; k < n; k++) ds.push(dist(k, node(i), node(j)));
    ds.sort((a, b) => a - b);
    R[j * G + i] = Math.min(cap, 0.85 * (ds[keep] ?? cap * 2));
  }
  const at = (x: number, z: number) => {
    const u = Math.min(G - 1.001, Math.max(0, (x + HALF) / GS - 0.5)), v = Math.min(G - 1.001, Math.max(0, (z + HALF) / GS - 0.5));
    const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * G + i;
    return { r: (R[o] * (1 - s) + R[o + 1] * s) * (1 - t) + (R[o + G] * (1 - s) + R[o + G + 1] * s) * t, o };
  };
  const cells: number[][] = [];
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const x0 = -HALF + i * CS, z0 = -HALF + j * CS, near: number[] = [];
    for (let k = 0; k < n; k++) if (dist(k, x0 + CS / 2, z0 + CS / 2) < cap + CS) near.push(k);
    for (let pass = 0; ; pass++) {
      const hit = new Set<number>(), touched = new Set<number>();
      for (let a = 0; a <= 2; a++) for (let b = 0; b <= 2; b++) {
        const x = x0 + (a * CS) / 2, z = z0 + (b * CS) / 2, { r, o } = at(x, z);
        for (const k of near) if (dist(k, x, z) < r) { hit.add(k); for (const q of [o, o + 1, o + G, o + G + 1]) touched.add(q); }
      }
      if (hit.size <= 4 || pass > 30) { cells.push([...hit].slice(0, 4)); break; }
      for (const q of touched) R[q] *= 0.9;
    }
  }
  return { R, cells, at: (x: number, z: number) => at(x, z).r };
}

function build() {
  const out = new Float32Array(W * H * 4);
  const put = (x: number, y: number, a: number, b: number, c: number, d: number) => { const o = (y * W + x) * 4; out[o] = a; out[o + 1] = b; out[o + 2] = c; out[o + 3] = d; };
  const ids = (l: number[], none = NONE): V4 => [l[0] ?? none, l[1] ?? none, l[2] ?? none, l[3] ?? none];
  // The empty slot is far away and dark.
  put(T_LAMP + NONE_C, ROW_TABLE, 0, -500, 0, 0);
  put(T_FRONT + NONE, ROW_TABLE, 0, -500, 1, -500);
  LAMP.forEach((l, i) => put(T_LAMP + i, ROW_TABLE, ...l));
  FRONT.forEach((q, i) => { put(T_FRONT + i, ROW_TABLE, ...q); put(T_FRONTC + i, ROW_TABLE, ...FRONT_C[i]); });
  CAPS.forEach((c, i) => put(T_CAP + i, ROW_TABLE, c[0], c[1], c[2], 0));
  put(T_CAP + NONE_C, ROW_TABLE, 0, -500, 0, 0);

  const L = split(LAMP.length, lampDist, 3, 8), F = split(FRONT.length, frontDist, 3, 7);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = -HALF + (i + 0.5) * GS, z = -HALF + (j + 0.5) * GS, rl = L.R[j * G + i], rf = F.R[j * G + i];
    put(i, ROW_PLAN + j, rl, rf, 0, 0);
    const ls = LAMP.map((_, k) => k).filter((k) => lampDist(k, x, z) < 14.2), fs = FRONT.map((_, k) => k).filter((k) => frontDist(k, x, z) < 11);
    LAYERS.forEach((y, s) => {
      const X = s * G + i;
      let a = 0, bx = 0, by = 0, bz = 0;
      for (const k of ls) {
        const dx = LAMP[k][0] - x, dy = LAMP[k][1] - y, dz = LAMP[k][2] - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1;
        const e = lampE(k, d2, dy / d) * ss(0.5 * rl, rl, Math.hypot(dx, dz));
        a += e; bx += (e * dx) / d; by += (e * dy) / d; bz += (e * dz) / d;
      }
      put(X, ROW_VOL + j, bx * 0.5, by * 0.5, bz * 0.5, a * 0.25);
      let cr = 0, cg = 0, cb = 0;
      a = bx = by = bz = 0;
      for (const k of fs) {
        const [qx, qz] = frontAt(k, x, z), dx = qx - x, dy = 2.6 - y, dz = qz - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2 + 1e-3);
        const e = frontE(k, d2) * ss(0.5 * rf, rf, Math.hypot(dx, dz));
        a += e; bx += (e * dx) / d; by += (e * dy) / d; bz += (e * dz) / d;
        cr += e * FRONT_C[k][0]; cg += e * FRONT_C[k][1]; cb += e * FRONT_C[k][2];
      }
      put(X, ROW_VOL + G + j, bx * 0.5, by * 0.5, bz * 0.5, a * 0.25);
      if (a > 1e-5) put(X, ROW_VOL + 2 * G + j, cr / a, cg / a, cb / a, 1); else put(X, ROW_VOL + 2 * G + j, 1, 0.9, 0.8, 1);
    });
  }
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const x = -HALF + (i + 0.5) * CS, z = -HALF + (j + 0.5) * CS;
    put(i, ROW_CELL + j, ...ids(L.cells[j * C + i], NONE_C));
    put(i, ROW_CELL + C + j, ...ids(F.cells[j * C + i]));
    const caps = CAPS.map((c, k) => [Math.hypot(c[0] - x, c[2] - z), k]).filter(([d]) => d < Math.sqrt(5) + CS * 0.71).sort((p, q) => p[0] - q[0]).map(([, k]) => k);
    put(i, ROW_CELL + 2 * C + j, ...ids(caps, NONE_C));
  }

  // Reflections in the floor: rank fittings for each cell and view direction with a widened lobe.
  const score = new Float32Array(LAMP.length), fscore = new Float32Array(FRONT.length);
  const top = (s: Float32Array, n: number) => { const l: number[] = []; for (let k = 0; k < s.length; k++) if (s[k] > 0.002) l.push(k); return l.sort((p, q) => s[q] - s[p]).slice(0, n); };
  let t = ROW_FLOOR * W;
  const next = (v: V4) => { put(t % W, Math.floor(t / W), ...v); t++; };
  for (let j = 0; j < FC; j++) for (let i = 0; i < FC; i++) {
    const x = -HALF + (i + 0.5) * FS, z = -HALF + (j + 0.5) * FS;
    for (let b = 0; b < DIRS; b++) {
      const az = ((b + 0.5) / DIRS) * Math.PI * 2, tx = Math.sin(az), tz = Math.cos(az);
      score.fill(0); fscore.fill(0);
      for (const el of [0.08, 0.15, 0.3]) {
        const ce = Math.cos(el), vy = Math.sin(el), vx = tx * ce, vz = tz * ce;
        for (let k = 0; k < LAMP.length; k++) {
          const dx = LAMP[k][0] - x, dy = LAMP[k][1], dz = LAMP[k][2] - z, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 1600) continue;
          const d = Math.sqrt(d2), hx = dx / d + vx, hy = dy / d + vy, hz = dz / d + vz, h = Math.hypot(hx, hy, hz);
          const al = (hx * tx + hz * tz) / h, ac = (-hx * tz + hz * tx) / h;
          score[k] = Math.max(score[k], LAMP[k][3] * Math.exp((-al * al) / 0.08 - (ac * ac) / 0.05) * (1 - ss(500, 1600, d2)));
        }
        for (let k = 0; k < FRONT.length; k++) {
          const [ax, az0, bx, bz] = FRONT[k], ex = bx - ax, ez = bz - az0, d0 = frontDist(k, x, z), d2 = d0 * d0 + 6.76;
          if (d2 > 1600) continue;
          const rx = -tx, rz = -tz, nx = -rz, nz = rx, den = ex * nx + ez * nz;
          const s = Math.abs(den) > 1e-3 ? Math.min(1, Math.max(0, ((x - ax) * nx + (z - az0) * nz) / den)) : 0.5;
          const qx = ax + ex * s - x, qz = az0 + ez * s - z, along = qx * rx + qz * rz, across = qx * nx + qz * nz;
          if (along <= 0) continue;
          const e = Math.atan2(2.6, along) - el, wd = 1.6 + along * 0.12;
          fscore[k] = Math.max(fscore[k], FRONT_C[k][3] * Math.exp((-across * across) / (wd * wd)) * Math.exp((-e * e) / 0.08) * (1 - ss(900, 1600, d2)));
        }
      }
      const l = top(score, FLOOR_LAMPS);
      next(ids(l, NONE_C)); next(ids(l.slice(4), NONE_C)); next(ids(top(fscore, 4)));
    }
  }
  // Floor and roof light from light.webp, decoded here so that it needs no sampler of its own.
  const img = getPhotos().light;
  let px: Uint8ClampedArray | null = null;
  if (img) {
    const c = document.createElement('canvas');
    c.width = 2 * LIT; c.height = LIT;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 2 * LIT, LIT);
    px = g.getImageData(0, 0, 2 * LIT, LIT).data;
  }
  for (let i = 0; i < 2 * LIT * LIT; i++) {
    const v = (k: number) => (px ? (px![i * 4 + k] / 255) ** 2 * 4 : 1.09);
    put(i % W, ROW_LIT + Math.floor(i / W), v(0), v(1), v(2), 1);
  }
  const half = new Uint16Array(out.length);
  for (let i = 0; i < out.length; i++) half[i] = THREE.DataUtils.toHalfFloat(out[i]);
  return half;
}

let tex: THREE.DataTexture | undefined;
export function lightField(): THREE.Texture {
  if (!tex) {
    const live = typeof document !== 'undefined';
    tex = new THREE.DataTexture(live ? build() : new Uint16Array(4), live ? W : 1, live ? H : 1, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
  }
  return tex;
}

// Piecewise map from height to volume layer.
const layer = LAYERS.slice(1).map((y, i) => `clamp((y - ${f(LAYERS[i])}) / ${f(y - LAYERS[i])}, 0.0, 1.0)`).join(' + ');

const FIELD_BASE = /* glsl */`
uniform highp sampler2D uLpsField;
vec4 lfAt(int i) { return texelFetch(uLpsField, ivec2(i, ${ROW_TABLE}), 0); }
vec4 lfTap(vec2 g, float row) { return textureLod(uLpsField, (g + vec2(0.5, row + 0.5)) / vec2(${f(W)}, ${f(H)}), 0.0); }
// Light on the floor (roof 0) and on the ceiling (roof 1).
vec3 lpsLit(vec2 p, float roof) { return lfTap(clamp((p / 80.0 + 0.5) * ${f(LIT)} - 0.5, 0.0, ${f(LIT - 1)}) + vec2(roof * ${f(LIT)}, 0.0), ${f(ROW_LIT)}).rgb; }
vec4 lfVol(vec2 g, float s, float row) {
  float s0 = min(floor(s), ${f(LAYERS.length - 2)});
  vec2 o = g + vec2(s0 * ${f(G)}, 0.0);
  return mix(lfTap(o, row), lfTap(o + vec2(${f(G)}, 0.0), row), s - s0);
}
// Baked share of the direct light at p on a surface facing n: pendants in .x, stall fronts in rgb.
void lpsBaked(vec3 p, vec3 n, vec2 g, out float lamps, out vec3 fronts) {
  float y = p.y, s = ${layer};
  vec4 a = lfVol(g, s, ${f(ROW_VOL)});
  lamps = max(a.w + dot(a.xyz, n), 0.0);
  fronts = vec3(0.0);
  if (y < 7.5) {
    vec4 b = lfVol(g, s, ${f(ROW_VOL + G)});
    float e = max(b.w + dot(b.xyz, n), 0.0);
    if (e > 0.001) fronts = e * lfTap(g + vec2(floor(s + 0.5) * ${f(G)}, 0.0), ${f(ROW_VOL + 2 * G)}).rgb;
  }
}
`;

const four = (body: (c: string) => string) => ['x', 'y', 'z', 'w'].map((c) => `{ float k0 = id.${c}; ${body(c)} }`).join('\n');

export const FIELD_PARS = FIELD_BASE + /* glsl */`
// Up to four column uplights reaching p.
float lpsCaps(vec3 p, vec3 n) {
  float cap = 0.0;
  if (p.y <= 3.0 || p.y > 12.0) return cap;
  ivec2 c = clamp(ivec2((p.xz + ${f(HALF)}) / ${f(CS)}), ivec2(0), ivec2(${C - 1}));
  vec4 id = texelFetch(uLpsField, c + ivec2(0, ${ROW_CELL + 2 * C}), 0);
  // two fittings on opposite sides of the shaft
  float lobe = (0.5 + 0.5 * abs(dot(n.xz, vec2(0.6, 0.8)))) * (0.7 + 0.3 * clamp(0.5 - n.y, 0.0, 1.0));
  ${four(() => `vec3 d = p - lfAt(${T_CAP} + int(k0)).xyz; float r2 = dot(d.xz, d.xz), h = d.y, wd = 0.4 + max(h, 0.0) * 0.3;
  // a tight beam grazing up the post from the top of the capital
  cap += step(r2, 5.0) * smoothstep(-0.1, 0.25, h) * exp(-r2 / (wd * wd) - max(h - 0.3, 0.0) / 0.75) * lobe;`)}
  return cap;
}
// Direct light on any surface but the floor. spec: highlights of the nearest pendants; cap: column uplights.
void lpsDirect(vec3 p, vec3 n, vec3 R, bool glossy, bool diffuse, out float lamps, out vec3 fronts, out float spec, out float cap) {
  lamps = 0.0; fronts = vec3(0.0); spec = 0.0; cap = 0.0;
  vec2 g = clamp((p.xz + ${f(HALF)}) / ${f(GS)} - 0.5, 0.0, ${f(G - 1)});
  ivec2 c = clamp(ivec2((p.xz + ${f(HALF)}) / ${f(CS)}), ivec2(0), ivec2(${C - 1}));
  if (diffuse) lpsBaked(p, n, g, lamps, fronts);
  vec2 reach = lfTap(g, ${f(ROW_PLAN)}).xy;
  vec4 id = texelFetch(uLpsField, c + ivec2(0, ${ROW_CELL}), 0);
  float gl = glossy ? 4.5 : 0.0;
  ${four(() => `vec4 Lm = lfAt(${T_LAMP} + int(k0)); vec3 d = Lm.xyz - p; float d2 = dot(d, d); vec3 Ld = d * inversesqrt(max(d2, 1e-4));
  float E0 = Lm.w * 30.0 / (d2 + 5.0) * (1.0 - smoothstep(0.5 * reach.x, reach.x, length(d.xz)));
  lamps += E0 * max(dot(n, Ld), 0.0) * mix(0.35, 1.0, smoothstep(-0.2, 0.8, Ld.y));
  spec += E0 * gl * pow(max(dot(R, Ld), 1e-4), 30.0);`)}
  if (!diffuse) return;
  if (p.y < 7.5) {
    id = texelFetch(uLpsField, c + ivec2(0, ${ROW_CELL + C}), 0);
    ${four(() => `vec4 Fq = lfAt(${T_FRONT} + int(k0)), Fc = lfAt(${T_FRONTC} + int(k0)); vec2 e = Fq.zw - Fq.xy;
    vec2 q = Fq.xy + e * clamp(dot(p.xz - Fq.xy, e) / dot(e, e), 0.0, 1.0);
    vec3 d = vec3(q.x, 2.6, q.y) - p; float d2 = dot(d, d), k = 1.0 - smoothstep(0.5 * reach.y, reach.y, length(d.xz));
    fronts += Fc.rgb * (Fc.w * k * max(dot(n, d * inversesqrt(d2 + 1e-3)), 0.0) * 7.0 / (d2 + 2.5));`)}
  }
  cap = lpsCaps(p, n);
}
// Reflections of the fittings that matter for this patch of floor and this view direction.
void lpsFloorGloss(vec3 p, vec3 V, out float spec, out vec3 fronts) {
  spec = 0.0; fronts = vec3(0.0);
  vec2 tv = normalize(V.xz + 1e-5), tn = vec2(-tv.y, tv.x);
  ivec2 c = clamp(ivec2((p.xz + ${f(HALF)}) / ${f(FS)}), ivec2(0), ivec2(${FC - 1}));
  int dir = int(mod(floor(atan(tv.x, tv.y) / 6.2831853 * ${f(DIRS)}), ${f(DIRS)}));
  int t = ${ROW_FLOOR * W} + ((c.y * ${FC} + c.x) * ${DIRS} + dir) * 3;
  vec4 id;
  ${Array.from({ length: FLOOR_LAMPS / 4 }, (_, h) => `id = texelFetch(uLpsField, ivec2((t + ${h}) % ${W}, (t + ${h}) / ${W}), 0);
  ` + four(() => `vec4 Lm = lfAt(${T_LAMP} + int(k0)); vec3 d = Lm.xyz - p; float d2 = dot(d, d); vec3 Hh = normalize(d * inversesqrt(d2) + V);
  float al = dot(Hh.xz, tv), ac = dot(Hh.xz, tn);
  spec += Lm.w * (exp(-(al * al) / 0.03 - (ac * ac) / 0.008) * 0.3 + exp(-(al * al) / 0.08 - (ac * ac) / 0.03) * 0.12) * (1.0 - smoothstep(500.0, 1600.0, d2));`)).join('\n')}
  id = texelFetch(uLpsField, ivec2((t + 2) % ${W}, (t + 2) / ${W}), 0);
  vec2 rd = -tv, rn = vec2(-rd.y, rd.x);
  float ev = atan(V.y, length(V.xz));
  ${four(() => `vec4 Fq = lfAt(${T_FRONT} + int(k0)), Fc = lfAt(${T_FRONTC} + int(k0)); vec2 e = Fq.zw - Fq.xy;
  vec2 q = Fq.xy + e * clamp(dot(p.xz - Fq.xy, e) / dot(e, e), 0.0, 1.0) - p.xz;
  float d2 = dot(q, q) + 6.76, den = dot(e, rn);
  float s = abs(den) > 1e-3 ? clamp(dot(p.xz - Fq.xy, rn) / den, 0.0, 1.0) : 0.5;
  vec2 rel = Fq.xy + e * s - p.xz;
  float along = dot(rel, rd), across = dot(rel, rn), el = atan(2.6, max(along, 1e-3)) - ev, wdt = 0.8 + max(along, 0.0) * 0.08;
  fronts += Fc.rgb * (step(0.0, along) * Fc.w * exp(-across * across / (wdt * wdt) - el * el / 0.05) * (1.0 - smoothstep(900.0, 1600.0, d2)));`)}
}
`;
