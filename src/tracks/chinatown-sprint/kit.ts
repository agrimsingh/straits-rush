import * as THREE from 'three';
import { GAME_TITLE } from '../../core/brand';
import { applyRenderHooks, pbrGlsl, pbrUniforms } from '../../render/materials';

export type V = [number, number, number];
export const v3 = (p: { x: number; y: number; z: number }): V => [p.x, p.y, p.z];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const up = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[0 + 1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Surface patterns drawn by the shared shader. */
export const P = { plain: 0, iron: 1, plaster: 2, boards: 3, roof: 4, tile: 5, peranakan: 6, shutters: 7, ribbed: 8, sign: 9, menu: 10, clock: 11, shop: 12, window: 13, grate: 14, filigree: 15, glow: 16, wood: 17, cloth: 18, paper: 19, fabric: 20, motif: 21, leaf: 22, lantern: 23, lacquer: 24, interior: 25, gravel: 26, stone: 27, stock: 28, drawers: 29, clay: 30, checker: 31, walltile: 32, menuBoard: 33, brick: 34, awning: 35 } as const;

/** Plan frame: local x right, z forward-ish (three.js rotation.y). */
export interface F { x: number; y: number; z: number; c: number; s: number }
export const frame = (o: V, yaw: number): F => ({ x: o[0], y: o[1], z: o[2], c: Math.cos(yaw), s: Math.sin(yaw) });
export const at = (f: F, x: number, y: number, z: number): V => [f.x + x * f.c + z * f.s, f.y + y, f.z - x * f.s + z * f.c];
export const child = (f: F, x: number, y: number, z: number, yaw: number): F => frame(at(f, x, y, z), Math.atan2(f.s, f.c) + yaw);

const tmp = new THREE.Color();
const ROWS = 40;

/** Merged vertex-coloured geometry carrying per-vertex pattern, emission and baked fill. */
export class Mesh {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; mat: number[] = []; idx: number[] = [];
  private c: V = [1, 1, 1];
  private pat = 0; private em = 0;
  /** Baked lamp fill and enclosure (0 open sky, 1 roofed). */
  fill = 0; cover = 0;
  /** Optional per-vertex fill override. */
  fillAt: ((p: V) => number) | null = null;
  /** Unit UVs (0..1 across each face) for panels. */
  unit = false;
  seed = 0;
  sign(row: number, em: number) { this.m(0xffffff, P.sign, em); this.seed = row / ROWS; return this; }
  /** Plants handed to the vegetation layer; without it pots grow their own leaves. */
  plants?: { species: string; position: V; height: number; crown: number }[];

  m(hex: number, pat: number = P.plain, em = 0, k = 1) {
    tmp.setHex(hex);
    // Weathered paint and masonry are less saturated than their swatches.
    const l = 0.2126 * tmp.r + 0.7152 * tmp.g + 0.0722 * tmp.b, keep = pat === P.lantern || pat === P.glow || pat === P.paper ? 0.9 : 0.72, ch = (v: number) => (l + (v - l) * keep) * k;
    this.c = [ch(tmp.r), ch(tmp.g), ch(tmp.b)]; this.pat = pat; this.em = em;
    this.unit = (pat >= P.sign && pat <= P.window) || pat === P.stock || pat === P.drawers || pat === P.menuBoard || pat === P.fabric || pat === P.motif;
    this.seed = (this.seed * 7 + 13.37 + this.pos.length * 0.001) % 1;
    return this;
  }
  get tris() { return this.idx.length / 3; }

  vert(p: V, n: V, u: number, v: number, k = 1) {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.col.push(this.c[0] * k, this.c[1] * k, this.c[2] * k);
    this.mat.push(this.pat + Math.min(this.seed, 0.98) * 0.9, this.em, this.fillAt ? this.fillAt(p) : this.fill, this.cover);
    return i;
  }

  /** Quad a→b→c→d. When `inside` is given the face is turned away from it. k0 darkens a,b and k1 darkens c,d. */
  quad(a: V, b: V, c: V, d: V, inside?: V, k0 = 1, k1 = 1) {
    let n = cross(sub(b, a), sub(d, a));
    if (len(n) < 1e-8) n = cross(sub(c, b), sub(d, b));
    n = norm(n);
    const flip = inside ? dot(sub(mix(a, c, 0.5), inside), n) < 0 : false;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const w = this.unit ? 1 : len(sub(b, a)), h = this.unit ? 1 : len(sub(d, a));
    const o = this.unit ? 0 : (a[0] * 0.37 + a[1] * 0.61) % 8;
    const i = this.vert(a, n, o, o, k0); this.vert(b, n, o + w, o, k0); this.vert(c, n, o + w, o + h, k1); this.vert(d, n, o, o + h, k1);
    if (flip) this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Subdivided quad facing away from `inside`, so per-vertex fill can carry pools of light. */
  grid(a: V, b: V, c: V, d: V, nu: number, nv: number, inside: V, ao = 0.3) {
    let n = norm(cross(sub(b, a), sub(d, a)));
    const flip = dot(sub(mix(a, c, 0.5), inside), n) < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const w = len(sub(b, a)), h = len(sub(d, a)), i0 = this.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, edge = Math.min(u, 1 - u) * w, edge2 = Math.min(v, 1 - v) * h;
      this.vert(mix(mix(a, b, u), mix(d, c, u), v), n, u * w, v * h, 1 - ao * (1 - Math.min(1, Math.min(edge, edge2) / 0.7)));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = i0 + j * (nu + 1) + i, l = k + nu + 1;
      if (flip) this.idx.push(k, l + 1, k + 1, k, l, l + 1); else this.idx.push(k, k + 1, l + 1, k, l + 1, l);
    }
  }
  tri(a: V, b: V, c: V, inside?: V) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    const flip = inside ? dot(sub(a, inside), n) < 0 : false;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const t = norm(sub(b, a)), s = cross(n, t), r = sub(c, a);
    const i = this.vert(a, n, 0, 0); this.vert(b, n, this.unit ? 1 : len(sub(b, a)), 0); this.vert(c, n, this.unit ? 0.5 : dot(r, t), this.unit ? 1 : Math.abs(dot(r, s)));
    if (flip) this.idx.push(i, i + 2, i + 1); else this.idx.push(i, i + 1, i + 2);
  }
  hexa(b: V[], t: V[], k0 = 1, caps = 3) {
    const mid = mix(b[0], t[2], 0.5);
    for (let i = 0; i < 4; i++) { const j = (i + 1) & 3; this.quad(b[i], b[j], t[j], t[i], mid, k0, 1); }
    if (caps & 1) this.quad(t[0], t[1], t[2], t[3], mid);
    if (caps & 2) this.quad(b[0], b[1], b[2], b[3], mid, k0, k0);
  }
  /** Box from its base. caps: 1 top, 2 bottom. */
  box(f: F, x: number, y: number, z: number, w: number, h: number, d: number, k0 = 1, caps = 3) {
    const r = (yy: number) => [at(f, x - w / 2, yy, z - d / 2), at(f, x + w / 2, yy, z - d / 2), at(f, x + w / 2, yy, z + d / 2), at(f, x - w / 2, yy, z + d / 2)];
    this.hexa(r(y), r(y + h), k0, caps);
  }
  /** Vertical panel in the frame's xy plane facing +z (or -z with face -1). */
  panel(f: F, x: number, y: number, z: number, w: number, h: number, face = 1) {
    const a = (face * w) / 2;
    this.quad(at(f, x - a, y, z), at(f, x + a, y, z), at(f, x + a, y + h, z), at(f, x - a, y + h, z));
  }
  beam(a: V, b: V, w: number, h = w, sides = 4) {
    const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d);
    const r = (p: V) => sides === 3
      ? [add(p, u, h / 2), add(add(p, s, w / 2), u, -h / 2), add(add(p, s, -w / 2), u, -h / 2)]
      : [add(add(p, s, -w / 2), u, -h / 2), add(add(p, s, w / 2), u, -h / 2), add(add(p, s, w / 2), u, h / 2), add(add(p, s, -w / 2), u, h / 2)];
    const A = r(a), B = r(b), mid = mix(a, b, 0.5);
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; this.quad(A[i], A[j], B[j], B[i], mid); }
  }
  /** Box with chamfered vertical edges. */
  prism(f: F, x: number, y: number, z: number, w: number, h: number, d: number, c = 0.06, k0 = 1) {
    const a = w / 2, b = d / 2, ring = [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]];
    const mid = at(f, x, y + h / 2, z), top = at(f, x, y + h, z);
    for (let i = 0; i < 8; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % 8];
      this.quad(at(f, x + x0, y, z + z0), at(f, x + x1, y, z + z1), at(f, x + x1, y + h, z + z1), at(f, x + x0, y + h, z + z0), mid, k0, 1);
      this.tri(top, at(f, x + x0, y + h, z + z0), at(f, x + x1, y + h, z + z1), mid);
    }
  }
  /** Smooth lathe about a vertical axis through o. */
  lathe(o: V, prof: [number, number][], n = 8, rot = 0, flat = false, arc = Math.PI * 2) {
    let acc = o[1];
    for (let q = 0; q < prof.length - 1; q++) {
      const [r0, y0] = prof[q], [r1, y1] = prof[q + 1], dl = Math.hypot(r1 - r0, y1 - y0) || 1;
      const nr = (y1 - y0) / dl, ny = (r0 - r1) / dl;
      const P_ = (r: number, y: number, t: number): V => [o[0] + Math.cos(t) * r, o[1] + y, o[2] + Math.sin(t) * r];
      const v0 = this.unit ? q / (prof.length - 1) : acc, v1 = this.unit ? (q + 1) / (prof.length - 1) : acc + dl;
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * arc, b = rot + ((i + 1) / n) * arc, md = (a + b) / 2;
        const N = (t: number): V => { const k = flat ? md : t; return [Math.cos(k) * nr, ny, Math.sin(k) * nr]; };
        const u0 = this.unit ? 0 : (i / n) * 6.283 * Math.max(r0, r1), u1 = this.unit ? 1 : ((i + 1) / n) * 6.283 * Math.max(r0, r1);
        const k = this.vert(P_(r0, y0, a), N(a), u0, v0); this.vert(P_(r0, y0, b), N(b), u1, v0); this.vert(P_(r1, y1, b), N(b), u1, v1); this.vert(P_(r1, y1, a), N(a), u0, v1);
        this.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
      acc += dl;
    }
  }
  /** Lathe with shared vertices and smooth normals; u runs once around and v from 0 to 1. */
  shell(o: V, prof: [number, number][], n: number, rot = 0) {
    const i0 = this.pos.length / 3, m = prof.length;
    for (let q = 0; q < m; q++) {
      const [r, y] = prof[q], a = prof[Math.max(0, q - 1)], b = prof[Math.min(m - 1, q + 1)];
      const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[1] - a[1]) / dl, ny = (a[0] - b[0]) / dl;
      for (let i = 0; i <= n; i++) { const t = rot + (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); this.vert([o[0] + c * r, o[1] + y, o[2] + s * r], [c * nr, ny, s * nr], i / n, q / (m - 1)); }
    }
    for (let q = 0; q < m - 1; q++) for (let i = 0; i < n; i++) { const k = i0 + q * (n + 1) + i, l = k + n + 1; this.idx.push(k, l + 1, k + 1, k, l, l + 1); }
  }
  /** Disc in the frame's xy plane, unit UVs. */
  disc(f: F, x: number, y: number, z: number, r: number, n = 16, face = 1, from = 0, to = Math.PI * 2) {
    const nn: V = [f.s * face, 0, f.c * face], c = this.vert(at(f, x, y, z), nn, 0.5, 0.5);
    for (let i = 0; i <= n; i++) {
      const t = from + ((to - from) * i) / n, cs = Math.cos(t), sn = Math.sin(t);
      this.vert(at(f, x + cs * r * face, y + sn * r, z), nn, 0.5 + cs / 2, 0.5 + sn / 2);
      if (i) this.idx.push(c, c + i, c + i + 1);
    }
  }
  /** Soft contact shadow on the ground, collected for one blended draw. */
  shade?: Mesh;
  contact(o: V, rx: number, rz = rx, yaw = 0, a = 0.6) {
    const s = this.shade;
    if (!s) return;
    const f = frame(o, yaw), i = s.pos.length / 3;
    for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) s.vert(at(f, x * rx, 0.04, z * rz), [0, 1, 0], x, z, a);
    s.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const HEAD = /* glsl */ `
varying vec2 vUvK; varying vec4 vMatK; varying vec3 vWK;
uniform sampler2D uSigns; uniform vec3 uFillK; uniform float uNightK, uInvK, uInK;
float kH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float kN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(kH(i), kH(i + vec2(1, 0)), f.x), mix(kH(i + vec2(0, 1)), kH(i + vec2(1, 1)), f.x), f.y); }
float kLine(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0); }
float kGrid(vec2 p, float w, float fw) { vec2 d = fract(p + 0.5) - 0.5; return max(kLine(d.x, w, fw), kLine(d.y, w, fw)); }
#ifdef K_SCAN
void kSpot(int id, vec2 m, vec2 cell, vec2 size, float chance, float seed, float amt, vec2 dx, vec2 dy, inout vec3 alb, inout float rough) {
  vec3 r; vec2 uv = pbrScatter(m, cell, size, chance, seed, r); if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return;
  pbrApplyDecal(pbrDecal(id, uv, dx / size, dy / size), amt, alb, rough); }
#endif
float kBox(vec2 p, vec2 h, float fw) { vec2 d = abs(p) - h; return clamp(0.5 - max(d.x, d.y) / fw, 0.0, 1.0); }
`;

const SURF = /* glsl */ `
int kp = int(floor(vMatK.x)); float ks = fract(vMatK.x);
vec2 kuv = vUvK; vec2 kfw2 = max(fwidth(kuv), vec2(1e-4)); float kfw = max(kfw2.x, kfw2.y);
float kfar = smoothstep(0.04, 0.2, kfw);
vec3 alb = diffuseColor.rgb; float rgh = 0.75, met = 0.0, gl = vMatK.y; vec2 bmp = vec2(0.0);
float n1 = kN(kuv * 1.3), n2 = mix(kN(kuv * 9.0), 0.5, kfar);
vec2 kdx = dFdx(kuv), kdy = dFdy(kuv); int sc = -1; float sk = 1.0; float above = vWK.y - 4.0;
vec3 emc = vec3(1.0);
if (kp == 1) { sc = PBR_PAINTED_METAL; sk = 0.8; rgh = 0.5 + n1 * 0.25; met = 0.2; alb *= 0.82 + 0.32 * n1; alb = mix(alb, vec3(0.2, 0.18, 0.15), 0.25 * (1.0 - smoothstep(0.0, 0.6, above))); }
else if (kp == 2) { sc = PBR_PLASTER_WEATHERED; sk = 0.4; alb *= 0.9 + 0.14 * n1 + 0.06 * (n2 - 0.5); rgh = 0.9;
  float streak = kN(vec2(kuv.x * 3.0, kuv.y * 0.25)) * kN(kuv * 0.5);
  alb *= 1.0 - 0.14 * smoothstep(0.25, 0.6, streak); alb *= 0.93 + 0.12 * kN(vWK.xz * 0.15 + vWK.y * 0.2); alb *= mix(0.68, 1.0, smoothstep(0.0, 0.9 + n1 * 0.5, above)); rgh = 0.82 + 0.14 * n1; }
else if (kp == 3) { sc = PBR_TIMBER_GRAIN; sk = 0.7; float b = kuv.x / 0.16; float l = kLine(fract(b + 0.5) - 0.5, 0.05, kfw / 0.16 + 0.02); alb *= mix(0.92 + 0.14 * kH(vec2(floor(b), 1.0)), 1.0, kfar) * (1.0 - 0.35 * l * (1.0 - kfar) - 0.05 * kfar); }
else if (kp == 4) { sc = PBR_CAST_STONE; sk = 0.8; vec2 t = kuv / vec2(0.22, 0.3); float r = sin(t.x * 6.2832); bmp.x = cos(t.x * 6.2832) * 0.5 * (1.0 - kfar);
  alb *= mix(0.8 + 0.25 * r + 0.2 * (kH(floor(t)) - 0.5) - 0.25 * step(0.9, fract(t.y)), 0.85, kfar) * (0.8 + 0.35 * kN(kuv * 0.4)); rgh = 0.8; }
else if (kp == 5) { sc = PBR_GRANITE_GRAIN; vec2 t = kuv / vec2(1.2, 0.6); t.x += 0.5 * floor(t.y); float l = kGrid(t, 0.008, kfw); alb *= 0.9 + 0.15 * kH(floor(t)) + 0.1 * (kN(kuv * vec2(1.0, 14.0)) - 0.5); alb *= 1.0 - 0.3 * l; rgh = 0.55 + 0.25 * n1 + 0.1 * kH(floor(t)); }
else if (kp == 6) { sc = PBR_GRANITE_GRAIN; sk = 0.35; vec2 t = kuv / 0.2; vec2 c = fract(t) - 0.5; float f = kfw / 0.2; float fade = smoothstep(0.15, 0.6, f);
  float pet = ks > 0.45 ? (abs(c.x) + abs(c.y)) * 0.8 : length(c) + 0.08 * cos(4.0 * atan(c.y, c.x)); float cor = length(abs(c) - 0.5);
  vec3 cr = vec3(0.52, 0.47, 0.39), bl = ks > 0.45 ? vec3(0.3, 0.17, 0.13) : vec3(0.16, 0.22, 0.23), oc = ks > 0.45 ? vec3(0.2, 0.24, 0.2) : vec3(0.42, 0.29, 0.18);
  vec3 tc = mix(cr, bl, 1.0 - smoothstep(0.26 - f, 0.26 + f, pet)); tc = mix(tc, oc, max(1.0 - smoothstep(0.1 - f, 0.1 + f, pet), 1.0 - smoothstep(0.24 - f, 0.24 + f, cor)));
  float th = kH(floor(t)), worn = smoothstep(0.35, 0.75, kN(kuv * vec2(0.9, 0.25)));
  tc = mix(tc, vec3(0.4, 0.38, 0.34), 0.35 * worn + 0.2 * th);
  tc *= 1.0 - 0.3 * kGrid(t, 0.02, f); tc *= 0.86 + 0.24 * th;
  alb *= mix(tc, vec3(0.4, 0.375, 0.33), fade) * (0.86 + 0.24 * kN(kuv * 0.45)); rgh = 0.5 + 0.25 * n1 + 0.12 * th - 0.1 * worn; }
else if (kp == 7) { sc = PBR_TIMBER_GRAIN; sk = 0.6; float l = fract(kuv.y / 0.07); alb *= mix(0.7 + 0.5 * l, 0.95, kfar); bmp.y = (l - 0.5) * 0.6; rgh = 0.6; }
else if (kp == 8) { float r = 0.5 + 0.5 * sin(kuv.y * 62.0); gl *= mix(0.75 + 0.35 * r, 0.92, kfar); alb *= 0.8; }
else if (kp == 9) { float row = floor(ks / 0.9 * 40.0 + 0.5); alb = texture2D(uSigns, vec2(clamp(kuv.x, 0.01, 0.99), 1.0 - (row + 1.0 - clamp(kuv.y, 0.04, 0.96)) / 40.0)).rgb;
  alb = mix(vec3(dot(alb, vec3(0.3, 0.6, 0.1))), alb, 0.75) * (0.9 + 0.12 * kN(vWK.xy * 3.0)); gl *= 0.7; rgh = 0.55; }
else if (kp == 10) { vec2 g = kuv * vec2(6.0, 1.0); vec2 gf = fract(g); float h = kH(vec2(floor(g.x), floor(ks * 50.0)));
  vec3 dish = mix(vec3(0.75, 0.35, 0.1), vec3(0.35, 0.45, 0.12), h) * (0.7 + 0.6 * kN(kuv * 40.0));
  float pl = 1.0 - smoothstep(0.3, 0.34, length((gf - vec2(0.5, 0.6)) * vec2(1.0, 1.3)));
  alb = mix(vec3(0.9, 0.86, 0.78), dish, pl) * (0.5 + 0.5 * kBox(gf - 0.5, vec2(0.47, 0.45), kfw * 4.0)); }
else if (kp == 11) { vec2 c = kuv * 2.0 - 1.0; float r = length(c), a = atan(c.y, c.x); float tk = (r > 0.74 && r < 0.9) ? 1.0 - smoothstep(0.02, 0.05, abs(fract(a / 0.5236 + 0.5) - 0.5) * r) : 0.0;
  vec2 h1 = vec2(0.26, 0.97), h2 = vec2(-0.86, -0.5);
  float hd = max(kLine(dot(c, vec2(-h1.y, h1.x)), 0.035, 0.02) * step(0.0, dot(c, h1)) * step(r, 0.72), kLine(dot(c, vec2(-h2.y, h2.x)), 0.05, 0.02) * step(0.0, dot(c, h2)) * step(r, 0.5));
  float ink = max(max(tk, hd), max(step(0.92, r), 1.0 - step(0.08, r))); gl *= 1.0 - 0.95 * ink; alb *= 1.0 - 0.9 * ink; }
else if (kp == 12) { // impression of a lit interior behind the opening
  vec2 q = kuv; float id = floor(ks * 97.0);
  float depth = 0.55 + 0.45 * smoothstep(0.0, 0.35, min(q.x, 1.0 - q.x));
  float ceil = smoothstep(0.72, 1.0, q.y);
  vec2 cell = vec2(q.x * 18.0, q.y * 5.0); vec2 ci = floor(cell); float hh = kH(ci + id);
  vec3 goods = mix(vec3(0.32, 0.16, 0.08), vec3(0.55, 0.42, 0.25), hh); goods = mix(goods, vec3(0.4, 0.08, 0.06), step(0.8, hh));
  float item = kBox(fract(cell) - vec2(0.5, 0.4), vec2(0.32, 0.18 + 0.2 * hh), 0.08) * step(1.0, ci.y) * step(ci.y, 3.0);
  float shelf = kLine(fract(cell.y) - 0.08, 0.05, 0.05) * step(q.y, 0.8);
  vec3 back = vec3(0.5, 0.36, 0.24) * (0.7 + 0.5 * kN(q * vec2(6.0, 3.0) + id));
  vec3 c = mix(back, goods, item * 0.85) * (1.0 - 0.5 * shelf);
  c = mix(c, vec3(1.0, 0.85, 0.65), ceil * 0.8 * (0.6 + 0.4 * step(0.5, fract(q.x * 6.0))));
  alb *= mix(c * depth * 1.3, vec3(0.5, 0.38, 0.28), smoothstep(0.02, 0.06, kfw) * 0.6); gl *= 0.7 + 0.6 * q.y; }
else if (kp == 13) { float mull = max(kLine(kuv.x - 0.5, 0.025, kfw), kLine(kuv.y - 0.62, 0.015, kfw)); float cur = smoothstep(0.1, 0.35, abs(kuv.x - 0.5));
  gl *= (0.5 + 0.6 * kuv.y) * (1.0 - 0.6 * cur) * (1.0 - mull); alb = vec3(0.05, 0.05, 0.06); emc = vec3(11.0, 7.5, 4.0); rgh = 0.15; }
else if (kp == 14) { vec2 t = kuv / vec2(1.0, 0.8); float l = kGrid(t, 0.03, kfw / 0.9); alb *= 1.0 - 0.7 * l; gl *= 1.0 - 0.9 * l; rgh = 0.2; }
else if (kp == 15) { // pierced cast-iron scrollwork
  vec2 c = vec2(fract(kuv.x / 0.6) - 0.5, kuv.y) ; float r = length(vec2(c.x * 0.6, fract(kuv.y / 0.6) * 0.6 - 0.3));
  #if defined(K_CUT)
if (uSolidK < 0.5 && kfar < 0.7 && abs(r - 0.2) > 0.035 && r > 0.05 && abs(abs(c.x) - 0.5) > 0.04) discard;
#elif !defined(K_SOLID)
if (kfar < 0.7 && abs(r - 0.2) > 0.035 && r > 0.05 && abs(abs(c.x) - 0.5) > 0.04) discard;
#endif
 rgh = 0.45; met = 0.25; }
else if (kp == 16) { alb *= 0.6; }
else if (kp == 17) { sc = PBR_TIMBER_GRAIN; alb *= 0.82 + 0.3 * kN(kuv * vec2(2.0, 30.0)); rgh = 0.6 + 0.25 * n1; }
else if (kp == 18) { sc = PBR_FABRIC; alb *= 0.75 + 0.5 * step(0.5, fract(kuv.x / 0.5)); rgh = 0.95; }
else if (kp == 19) { // paper lantern lit from inside: v 0..1 bottom to top
  float v = clamp(kuv.y, 0.0, 1.0), facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
  float rib = 0.5 + 0.5 * sin(v * 110.0), rf = smoothstep(0.012, 0.035, kfw2.y);
  float body = smoothstep(0.0, 0.3, v) * smoothstep(1.0, 0.72, v), dv = (v - 0.56) * 4.0, core = exp(-dv * dv) * facing * facing;
  float ink = step(0.55, ks) * smoothstep(0.62, 0.7, kN(vec2(kuv.x * 14.0, v * 9.0) + ks * 50.0)) * body * (1.0 - rf);
  gl *= (0.3 + 0.45 * body + 0.75 * core) * (0.55 + 0.45 * facing) * mix(0.8 + 0.28 * rib, 0.94, rf) * (1.0 - 0.55 * ink);
  emc = mix(vec3(1.0, 0.86, 0.8), vec3(1.05, 1.08, 1.0), core); alb *= 0.45 * (1.0 - 0.5 * ink); rgh = 0.85; }
else if (kp == 20) { sc = PBR_FABRIC; sk = 0.5; // printed event fabric, unit UVs
  float band = step(0.72, kuv.y) + step(abs(kuv.y - 0.66), 0.015), chev = step(abs(fract((kuv.y - abs(kuv.x - 0.5) * 0.35) * 5.0) - 0.5), 0.16) * step(0.2, kuv.y) * step(kuv.y, 0.6) * step(abs(kuv.x - 0.5), 0.3);
  alb = mix(alb, vec3(0.72, 0.7, 0.66), clamp(band + chev, 0.0, 1.0)) * (0.9 + 0.12 * kN(kuv * 6.0 + ks * 9.0)); rgh = 0.9; }
else if (kp == 21) { // backlit festive plaque, unit UVs centred on 0.5
  vec2 c = kuv * 2.0 - 1.0; float r = length(c), a = atan(c.y, c.x);
  float petal = 0.5 + 0.5 * cos(a * 8.0), ring = smoothstep(0.8, 0.84, r), inner = 1.0 - smoothstep(0.5 + 0.14 * petal, 0.54 + 0.14 * petal, r);
  float line_ = kLine(r - 0.74, 0.03, 0.03) + kLine(r - 0.3, 0.03, 0.03) + (1.0 - smoothstep(0.1, 0.14, r));
  alb = mix(mix(alb, alb * vec3(1.0, 0.55, 0.5), inner * 0.7), vec3(0.9, 0.42, 0.06), clamp(ring + line_, 0.0, 1.0)); gl *= 0.7 + 0.35 * (1.0 - r); rgh = 0.5; }
else if (kp == 22) { sc = PBR_FOLIAGE; sk = 1.4; rgh = 0.7; alb *= 0.7 + 0.6 * kN(kuv * 5.0); }
else if (kp == 23) { // silk lantern: v 0..1 bottom to top
  float rib = 0.5 + 0.5 * sin(kuv.y * 75.0), gore = abs(kuv.x - 0.5);
  float body = sin(clamp(kuv.y, 0.0, 1.0) * 3.1416);
  float hot = body * body;
  gl *= (0.35 + 0.95 * hot) * mix(0.72 + 0.4 * rib, 0.92, kfar) * (0.85 + 0.15 * smoothstep(0.0, 0.12, 0.5 - gore));
  emc = mix(vec3(0.9, 0.6, 0.6), vec3(1.0, 1.35, 1.3), hot); gl *= 0.8; alb *= 0.5; rgh = 0.6; }
else if (kp == 24) { sc = PBR_PAINT; sk = 0.6; rgh = 0.45 + 0.25 * n1 + 0.1 * n2; alb *= 0.88 + 0.2 * n1; }
else if (kp == 25) { rgh = 0.8; alb *= 0.85 + 0.25 * n1; }
else if (kp == 26) { sc = PBR_SOIL; sk = 1.1; rgh = 0.95; alb *= 0.8 + 0.35 * kN(kuv * 0.4); }
else if (kp == 28) { // rows of tins and jars on the back shelving
  vec2 c = kuv * vec2(16.0, 4.0); vec2 ci = floor(c), cf = fract(c); float hh = kH(ci + floor(ks * 61.0));
  float ht = 0.5 + 0.35 * hh, x = (cf.x - 0.5) / 0.4, y = cf.y / ht;
  float prof = hh > 0.5 ? 1.0 - 0.55 * smoothstep(0.6, 0.9, y) : 0.9;
  float in_ = step(abs(x), prof) * step(y, 1.0);
  float sh = sqrt(max(0.0, 1.0 - x * x / (prof * prof)));
  vec3 tint = mix(vec3(0.55, 0.16, 0.1), vec3(0.2, 0.34, 0.26), fract(hh * 7.0)); tint = mix(tint, vec3(0.75, 0.62, 0.4), step(0.7, fract(hh * 13.0)));
  tint = mix(tint, vec3(0.8, 0.74, 0.6), step(0.3, y) * step(y, 0.55) * 0.7);
  vec3 c3 = mix(vec3(0.07, 0.045, 0.03) * (0.6 + cf.y), tint * (0.35 + 0.75 * sh) * (0.7 + 0.3 * y), in_);
  alb *= mix(c3, vec3(0.25, 0.17, 0.11), smoothstep(0.01, 0.03, kfw)); rgh = 0.5; }
else if (kp == 29) { // apothecary drawers
  vec2 c = kuv * vec2(14.0, 8.0); vec2 cf = fract(c) - 0.5; float hh = kH(floor(c));
  float face_ = kBox(cf, vec2(0.45, 0.43), 0.04), lab = kBox(cf - vec2(0.0, 0.15), vec2(0.2, 0.1), 0.04), knob = 1.0 - smoothstep(0.05, 0.09, length(cf + vec2(0.0, 0.15)));
  vec3 c3 = vec3(0.26, 0.12, 0.05) * (0.75 + 0.5 * hh) * (0.25 + 0.75 * face_); c3 = mix(c3, vec3(0.7, 0.6, 0.45), lab); c3 = mix(c3, vec3(0.8, 0.6, 0.25), knob);
  alb *= mix(c3, vec3(0.24, 0.13, 0.07), smoothstep(0.01, 0.03, kfw)); rgh = 0.5; }
else if (kp == 30) { // terracotta floor tiles laid on the diagonal
  sc = PBR_GRANITE_GRAIN; sk = 0.4; vec2 t = mat2(0.7071, 0.7071, -0.7071, 0.7071) * kuv / 0.3; float f = kfw / 0.3, th = kH(floor(t));
  float worn = smoothstep(0.3, 0.8, kN(kuv * vec2(0.7, 0.2) + 4.0));
  alb *= mix(0.84 + 0.26 * th, 0.97, smoothstep(0.2, 0.7, f)) * (1.0 - 0.35 * kGrid(t, 0.018, f)) * (0.88 + 0.2 * n1);
  alb = mix(alb, vec3(dot(alb, vec3(0.333))), 0.3 * worn); rgh = 0.62 + 0.2 * n1 + 0.1 * th - 0.08 * worn; }
else if (kp == 31) { // chequered cement tiles
  sc = PBR_GRANITE_GRAIN; sk = 0.35; vec2 t = kuv / 0.25; float f = kfw / 0.25, ch = mod(floor(t.x) + floor(t.y), 2.0), th = kH(floor(t));
  alb *= mix(mix(1.0, 0.42, ch), 0.71, smoothstep(0.25, 0.8, f)) * (0.9 + 0.16 * th) * (1.0 - 0.25 * kGrid(t, 0.015, f)) * (0.86 + 0.24 * kN(kuv * 0.5));
  rgh = 0.55 + 0.2 * n1 + 0.1 * th; }
else if (kp == 32) { // small glazed wall tiles
  vec2 t = kuv / 0.15; float f = kfw / 0.15; alb *= (0.94 + 0.1 * kH(floor(t))) * (1.0 - 0.3 * kGrid(t, 0.03, f)); rgh = 0.35 + 0.15 * n1; }
else if (kp == 33) { // backlit menu board: a row of dishes over lines of prices
  vec2 g = kuv * vec2(4.0, 1.0); vec2 gf = fract(g); float h = kH(vec2(floor(g.x), floor(ks * 40.0)));
  float dish = 1.0 - smoothstep(0.24, 0.27, length((gf - vec2(0.5, 0.68)) * vec2(1.3, 1.0)));
  vec3 food = mix(vec3(0.6, 0.3, 0.1), vec3(0.45, 0.42, 0.15), h) * (0.6 + 0.7 * kN(kuv * vec2(90.0, 30.0)));
  float ln = step(0.5, fract(gf.y * 14.0)) * step(0.12, gf.x) * step(gf.x, 0.55 + 0.3 * kH(vec2(floor(gf.y * 14.0), floor(g.x)))) * step(gf.y, 0.36) * step(0.08, gf.y);
  alb = mix(mix(vec3(0.85, 0.8, 0.7), vec3(0.25, 0.08, 0.05), ln * (1.0 - kfar)), food, dish); rgh = 0.4; }
else if (kp == 34) { sc = PBR_CAST_STONE; sk = 0.6; vec2 t = kuv / vec2(0.23, 0.075); t.x += 0.5 * mod(floor(t.y), 2.0); float f = kfw / 0.075;
  alb *= mix((0.8 + 0.35 * kH(floor(t))) * (1.0 - 0.4 * kGrid(t, 0.05, f)), 0.9, smoothstep(0.3, 0.9, f)); rgh = 0.85; }
else if (kp == 35) { sc = PBR_FABRIC; sk = 0.6; alb *= (0.9 + 0.14 * n1) * (1.0 - 0.15 * kLine(fract(kuv.x / 1.2 + 0.5) - 0.5, 0.01, kfw)); rgh = 0.92; }
else if (kp == 27) { sc = PBR_CAST_STONE; sk = 1.2; rgh = 0.72 + 0.2 * n1; alb *= 0.86 + 0.22 * n1; }
#ifdef K_SCAN
if (sc >= 0 && pbrReady() > 0.0) {
  PbrSample ps = pbrSample(sc, kuv, kdx, kdy);
  pbrApply(ps, sk, 1.0, alb, rgh, met);
  alb *= mix(1.0, ps.ao, 0.5 * min(sk, 1.0)); bmp += ps.normal * sk;
#ifdef K_RICH
  if (kp == 1 || kp == 24) alb *= 1.0 - 0.25 * pbrWear(kuv, kdx, kdy, above);
  if (kp == 2) { alb *= 1.0 - 0.3 * pbrWear(kuv, kdx, kdy, above); kSpot(PBRD_LEAK, kuv, vec2(5.0, 6.0), vec2(1.6, 2.2), 0.3, 3.0, 0.5, kdx, kdy, alb, rgh); }
  if (kp == 5 || kp == 6) kSpot(PBRD_STAIN, kuv, vec2(3.0), vec2(1.4), 0.45, 7.0, 0.6, kdx, kdy, alb, rgh);
#endif
}
#endif
diffuseColor.rgb = alb; roughnessFactor = rgh; metalnessFactor = met;
float klit = mix(mix(0.08, 1.0, smoothstep(0.0, 0.5, uNightK)), 1.0, vMatK.w);
totalEmissiveRadiance = alb * emc * gl * klit * uInvK;
`;

export interface KitUniforms { [k: string]: THREE.IUniform; uFillK: THREE.IUniform<THREE.Color>; uNightK: THREE.IUniform<number>; uInvK: THREE.IUniform<number>; uInK: THREE.IUniform<number>; uSigns: THREE.IUniform<THREE.Texture> }

/** Rows of the sign atlas. */
export const SIGN = { kopi: 6, cut: 7, kiosk: 8, shops: 9, arcade: 14, tinsingFront: 15, nanyang: 16, nanyangZh: 17, tinsing: 18, tinsingZh: 19, more: 20, moreN: 8, tailor: 28, blade: 29, bladeN: 3, race: 32, raceN: 3, marshal: 35, way: 36, fork: 37, festive: 38, moon: 39 };
function signAtlas(): THREE.Texture {
  const rows = [
    ['HAINAN CHICKEN RICE', '雞飯', '#a8231c', '#fff4dc'], ['CHAR KWAY TEOW', '炒粿條', '#1f1f1f', '#ffd27a'], ['FISHBALL NOODLES', '魚圓麵', '#f1e6cc', '#9a1c16'],
    ['NASI BRIYANI', 'PRATA', '#1e5a3c', '#fff1c8'], ['PRAWN NOODLE', '蝦麵', '#c25a14', '#fff6e0'], ['WANTON MEE', '雲吞麵', '#e8b93a', '#5a1410'],
    ['KOPITIAM', '咖啡店', '#f4efe4', '#1c4a7a'], ['BOOST CUT', '', '#0f3f3a', '#5ff0d6'], ['KOPI & TEH', 'DRINKS', '#1c4a34', '#f6e7c0'],
    ['TEA HOUSE', '茶莊', '#5c1410', '#f0c060'], ['GOLDSMITH', '金莊', '#1a1a1a', '#f0c868'], ['HERBAL HALL', '藥行', '#21402e', '#f0d890'],
    ['SILK & BATIK', '絲綢', '#1e2c50', '#f4e4c0'], ['BAK KWA', '肉乾', '#a8201a', '#ffe8b0'], ['FIVE-FOOT WAY', '', '#dcc89c', '#4a1a14'], ['天成金鋪', '', '#e4e0d6', '#6a5a40'],
    ['NANYANG OLD COFFEE', '', '#1e1c1a', '#efe8d8'], ['南洋老咖啡', '', '#b8506a', '#f6f0e6'], ['TIN SING GOLDSMITHS', '', '#e4e0d6', '#8a3a2c'], ['天成金鋪', '', '#8a3a2c', '#f0e6cc'],
    ['SOUVENIRS', '禮品', '#7a2a22', '#f2e6c8'], ['TAILOR', '裁縫', '#22324e', '#e8d890'], ['PROVISION SHOP', '雜貨', '#d8c8a0', '#6a1c14'], ['JADE & CURIO', '玉器', '#1e3e34', '#e8d8a8'],
    ['DRIED GOODS', '海味', '#e0d8c4', '#1e1e1e'], ['CALLIGRAPHY', '書畫', '#2a2420', '#d8c8a0'], ['NOODLE HOUSE', '麵家', '#c8a040', '#5a1410'], ['JOSS STICKS', '香燭', '#8a2a1a', '#f0d890'],
    ['TAILOR SHOP', '', '#22324e', '#e8d890'], ['茶', '', '#6a1c14', '#f0d890'], ['藥', '', '#1e3e34', '#f0e0b0'], ['布', '', '#22324e', '#f0e6cc'],
    [GAME_TITLE.toUpperCase(), '', '#7a2e28', '#f4ece0'], ['FIVE-FOOT DASH', '', '#1f2c34', '#f0d8a0'], ['KRETA AYER', '牛車水', '#b08a3c', '#2a1a10'], ['MARSHAL POST', '', '#d8d4c8', '#8a2a20'],
    ['FIVE-FOOT WAY', '', '#6e1410', '#ffd070'], ['WAY', '', '#dcc89c', '#4a1a14'], ['吉祥如意', '', '#a81814', '#ffc040'], ['中秋', '', '#3a2a6a', '#ffe8b0'],
  ];
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96 * ROWS;
  const x = c.getContext('2d')!;
  const font = (px: number) => `700 ${px}px "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", Arial, sans-serif`;
  rows.forEach(([t, sub, bg, fg], i) => {
    const y = i * 128; x.save(); x.scale(1, 0.75);
    x.fillStyle = bg; x.fillRect(0, y, 1024, 128);
    if (i === SIGN.festive || i === SIGN.moon) { [...t].forEach((ch, k) => { x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(128 + k * 256, y + 66); x.scale(2, 1); x.font = font(92); x.fillText(ch, 0, 0); x.restore(); }); x.restore(); return; }
    if (i === SIGN.arcade || i === SIGN.way || i === SIGN.fork) {
      // Heavy lettering that fills the cell, for boards read from far off.
      x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.translate(512, y + 70);
      x.font = `900 112px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
      const w = x.measureText(t).width, k = i !== SIGN.fork ? 960 / w : Math.min(960 / w, 1.9);
      x.scale(k, 1); x.fillText(t, 0, 0);
      x.restore(); return;
    }
    const bare = i >= 15 && i <= 19;
    if (!bare) { x.strokeStyle = fg; x.lineWidth = 3; x.strokeRect(14, y + 10, 996, 108); }
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    // Atlas cells are 8:1; the panels that show them are about 4.5:1.
    if (i === SIGN.tinsingZh) { [...t].forEach((ch, k) => { x.save(); x.translate(128 + k * 256, y + 66); x.scale(2, 1); x.font = font(96); x.fillText(ch, 0, 0); x.restore(); }); x.restore(); return; }
    x.translate(512, y + 66); x.scale(i === SIGN.tinsing ? 1.1 : 1.7, 1);
    if (sub) { x.font = font(58); x.fillText(sub, 0, -19, 500); x.font = font(28); x.fillText(t, 0, 32, 540); }
    else { x.font = font(74); x.fillText(t, 0, 2, i === SIGN.tinsing ? 880 : 540); }
    x.restore();
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const NO_SCAN = [...new Set(SURF.match(/PBR_[A-Z_]+/g))].map((n) => `#define ${n} -1\n`).join('');
/** Let a paired kit material pierce its scrollwork again. Call on both members of the pair. */
export function piercePair(m: THREE.MeshStandardMaterial) { m.defines = { ...m.defines, K_CUT: '' }; m.needsUpdate = true; }

/** One material for every set piece: procedural surfaces, per-vertex emission and baked fill.
 * `detail`: 0 procedural only, 1 lean scans, 2 full scans with wear decals. */
export function kitMaterial(detail = 1, share?: KitUniforms, pair = false) {
  // `share` makes a second, fully opaque variant for pre-lit interiors.
  // `pair` gives both variants one program, solid unless `piercePair` is called.
  const solid = pair ? '#ifndef K_CUT\n#define K_SOLID\n#else\nuniform float uSolidK;\n#endif\n' : share ? '#define K_SOLID\n' : '';
  const defs = (detail >= 2 ? '#define K_SCAN\n#define K_RICH\n' : detail === 1 ? '#define K_SCAN\n#define PBR_ONE_SAMPLER\n' : '') + solid;
  const u: KitUniforms = share ? { ...share, uInK: { value: 1 } } : { uFillK: { value: new THREE.Color(1, 0.9, 0.8) }, uNightK: { value: 1 }, uInvK: { value: 1 }, uInK: { value: 1 }, uSigns: { value: signAtlas() } };
  if (pair) u.uSolidK = { value: share ? 1 : 0 };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, detail ? pbrUniforms : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec2 vUvK; varying vec4 vMatK; varying vec3 vWK;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUvK = uv; vMatK = aMat; vWK = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${defs}${detail ? pbrGlsl : NO_SCAN}\n${HEAD}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${SURF}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = kdx, s1 = kdy;
if (bmp.x != 0.0 || bmp.y != 0.0) {
  vec3 T = cross(q1, normal) * s0.x + cross(normal, q0) * s1.x, B = cross(q1, normal) * s0.y + cross(normal, q0) * s1.y;
  float dt = max(dot(T, T), dot(B, B)); if (dt > 0.0) normal = normalize(normal + (T * bmp.x + B * bmp.y) * inversesqrt(dt)); }`)
      .replace('#include <lights_fragment_begin>', `vec3 kfill = uFillK * vMatK.z * uFillK_I;
#ifdef SR_LIT
srSkyVis = 1.0 - 0.65 * vMatK.w; srWetMask *= 1.0 - vMatK.w; srPuddleMask *= 1.0 - vMatK.w;
srLocalIrradiance = kfill;
#endif
#include <lights_fragment_begin>`.replace('uFillK_I', 'mix(uNightK, uInK, vMatK.w) * uInvK'))
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#ifndef SR_LIT\nreflectedLight.directDiffuse += kfill * 0.318 * material.diffuseContribution;\n#endif');
  };
  m.customProgramCacheKey = () => `chinatown-kit-4-${detail}${pair ? 'p' : share ? 's' : ''}`;
  return { material: applyRenderHooks(m, { wetness: 0.25, porosity: 0.4 }), u };
}

/** Blended material for the contact shadows gathered by `Mesh.contact`. */
export function shadeMaterial() {
  return new THREE.ShaderMaterial({
    vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vQ; varying float vA; void main() { vQ = uv; vA = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vQ; varying float vA; void main() { float r = length(vQ); gl_FragColor = vec4(0.0, 0.0, 0.0, vA * (1.0 - smoothstep(0.25, 1.0, r))); }',
  });
}
