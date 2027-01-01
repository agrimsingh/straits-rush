/**
 * Generates a simple development set. Not for shipping.
 * node tools/eval/lib/node.mjs tools/characters/runtime/testset.ts [--out=DIR]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { encodeMesh, HELPER, LANDMARKS as LM, MAT, TINT, type CharacterDef, type CharacterPart, type CharacterSet, type CharMesh, type LodName } from '../../../src/characters/shared/format';
import { B, type V3 } from '../../../src/world/crowds/people/rig';

const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? 'public/__cursor/assets/characters/test';
mkdirSync(out, { recursive: true });

// ---- png
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Buffer) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255]! ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t: string, d: Buffer) => { const h = Buffer.alloc(8), c = Buffer.alloc(4); h.writeUInt32BE(d.length); h.write(t, 4); c.writeUInt32BE(crc(Buffer.concat([h.subarray(4), d]))); return Buffer.concat([h, d, c]); };
function png(file: string, n: number, px: Uint8Array) {
  const raw = Buffer.alloc((n * 4 + 1) * n);
  for (let y = 0; y < n; y++) raw.set(px.subarray(y * n * 4, (y + 1) * n * 4), y * (n * 4 + 1) + 1);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 6;
  writeFileSync(join(out, file), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const fbm = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const cl = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sm = (a: number, b: number, x: number) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const g2 = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);

// Atlas: 4x4 tiles of the body sheet; the face gets its own 2x2 block.
const TILES = ['face', '', 'top', 'bottom', '', '', 'skin', 'hair', 'shoe', 'eye', 'accent', 'sole', 'lip', 'metal', 'brow', 'x'];
const tile = (n: string) => { const i = TILES.indexOf(n), s = n === 'face' ? 0.5 : 0.25; return [(i % 4) / 4, Math.floor(i / 4) / 4, s] as const; };

interface Spec { id: string; sex: 'f' | 'm'; age: 'adult' | 'senior'; years: number; group: string; outfits: string[]; build: number; skin: string; hair: string; top: string; bottom: string; accent: string; shoe: string; sleeve: number; style: 'short' | 'long' | 'scarf' | 'grey'; tags?: string[] }
const SPECS: Spec[] = [
  { id: 'office-m', sex: 'm', age: 'adult', years: 30, group: 'cn', outfits: ['office', 'smart'], build: 0, skin: '#b68d77', hair: '#262322', top: '#b5c4d4', bottom: '#33363b', accent: '#5a4636', shoe: '#2a2422', sleeve: 0.95, style: 'short' },
  { id: 'casual-f', sex: 'f', age: 'adult', years: 25, group: 'in', outfits: ['tee', 'smart'], build: -0.2, skin: '#976e57', hair: '#242120', top: '#b98a7c', bottom: '#46566c', accent: '#8a7458', shoe: '#c4c0b8', sleeve: 0.3, style: 'long' },
  { id: 'modest-f', sex: 'f', age: 'adult', years: 40, group: 'my', outfits: ['modest', 'modestOffice'], build: 0.3, skin: '#ab836b', hair: '#262322', top: '#6e7a86', bottom: '#3a3d44', accent: '#b9a79a', shoe: '#3a302a', sleeve: 0.97, style: 'scarf', tags: ['scarf'] },
  { id: 'senior-m', sex: 'm', age: 'senior', years: 68, group: 'cn', outfits: ['senior', 'tee'], build: 1.1, skin: '#b18872', hair: '#8e8c88', top: '#c9c2b2', bottom: '#5e5a50', accent: '#4a3a2e', shoe: '#3a3a3c', sleeve: 0.35, style: 'grey' },
  { id: 'tee-m', sex: 'm', age: 'adult', years: 28, group: 'cn', outfits: ['tee'], build: 0.1, skin: '#b08871', hair: '#252322', top: '#3a3b3e', bottom: '#4a5468', accent: '#3a3b3e', shoe: '#b8b6b0', sleeve: 0.3, style: 'short' },
];

function sheet(s: Spec, n: number) {
  const A = new Uint8Array(n * n * 4), N = new Uint8Array(n * n * 4), O = new Uint8Array(n * n * 4), H = new Float32Array(n * n);
  const col: Record<string, number[]> = { face: hex(s.skin), skin: hex(s.skin), top: hex(s.top), bottom: hex(s.bottom), hair: hex(s.hair), shoe: hex(s.shoe), eye: [165, 152, 144], accent: hex(s.accent), sole: [60, 56, 52], lip: hex(s.skin).map((v, i) => v * [0.88, 0.7, 0.7][i]!), metal: [170, 165, 155], brow: hex(s.hair), x: [128, 128, 128] };
  const rough: Record<string, number> = { face: 0.5, skin: 0.55, top: 0.85, bottom: 0.88, hair: 0.5, shoe: 0.55, eye: 0.1, accent: 0.8, sole: 0.8, lip: 0.4, metal: 0.35, brow: 0.7, x: 0.8 };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, name = u < 0.5 && v < 0.5 ? 'face' : TILES[Math.floor(v * 4) * 4 + Math.floor(u * 4)]!;
    const [tu, tv, ts] = tile(name), a = (u - tu) / ts, b = (v - tv) / ts;
    let c = [...col[name]!], r = rough[name]!, ao = 1, mask = 1, h = 0;
    const k = (f: number) => { c = c.map((q) => q * f); };
    const to = (t: number[], w: number) => { c = c.map((q, i) => mix(q, t[i]!, w)); };
    const nz = fbm(u * 30, v * 30) - 0.5;
    if (name === 'face') {
      // Face tile maps x in [-0.1, 0.1], y in [1.46, 1.70].
      const fx = (a - 0.5) * 0.2, fy = 1.7 - b * 0.24, ax = Math.abs(fx);
      k(1 + nz * 0.08);
      const red = g2(ax, fy, 0.042, 1.555, 0.02, 0.016) + g2(ax, fy, 0, 1.556, 0.012, 0.012);
      c[1] *= 1 - red * 0.05; c[2] *= 1 - red * 0.04;
      const sock = g2(ax, fy, LM.eyeX, LM.eyeY, 0.02, 0.012); k(1 - sock * 0.15); ao -= sock * 0.3;
      const by = LM.eyeY + 0.019 + 0.004 * Math.sin(cl((ax - 0.012) / 0.04) * 3) - (ax - 0.03) * 0.1;
      const brow = (1 - sm(0.002, 0.005, Math.abs(fy - by))) * sm(0.01, 0.016, ax) * (1 - sm(0.046, 0.054, ax));
      to(hex(s.hair), brow * (0.45 + 0.35 * noise(fx * 900, fy * 300))); mask -= brow * 0.7;
      const lip = g2(ax, fy, 0, LM.mouthY, 0.024, 0.008); to(col.lip!, cl(lip * 1.3) * 0.8); r -= lip * 0.12;
      k(1 - 0.5 * g2(ax, fy, 0, LM.mouthY, 0.026, 0.0015));
      k(1 - 0.5 * g2(ax, fy, 0.008, 1.547, 0.004, 0.002));
      if (s.sex === 'm') to([90, 80, 78], 0.1 * sm(1.55, 1.52, fy) * (1 - lip) * sm(1.47, 1.5, fy));
      if (s.style !== 'scarf') { const hl = sm(1.64, 1.665, fy + ax * 0.1); to(hex(s.hair), hl * 0.85); mask -= hl * 0.8; }
      r -= 0.08 * g2(ax, fy, 0, 1.6, 0.015, 0.05);
      h = s.age === 'senior' ? Math.sin(fy * 500 + nz * 4) * 0.12 * sm(1.61, 1.63, fy) : 0;
      const lidl = g2(ax, fy, LM.eyeX, LM.eyeY + 0.005, 0.014, 0.003); k(1 - 0.6 * lidl);
    } else if (name === 'top' || name === 'bottom' || name === 'accent') {
      const fold = Math.sin((a * 5 + b * 3 + fbm(a * 3, b * 3) * 3) * 3.14) * fbm(a * 4 + 9, b * 4);
      h = fold * 1.2 + (hash(x, y) - 0.5) * 0.1; k(1 + nz * 0.08 + fold * 0.04); ao = 1 - Math.max(0, -fold) * 0.15; r += nz * 0.1;
    } else if (name === 'hair' || name === 'brow') { const st = noise(a * 120 + noise(a * 8, b * 3) * 6, b * 6); k(0.85 + st * 0.3); h = st * 0.8; }
    else if (name === 'eye') {
      const d = Math.hypot(a - 0.5, b - 0.5) * 2; mask = 0;
      if (d < 0.52) { c = [62, 42, 30].map((q) => q * (0.7 + 0.6 * noise(Math.atan2(b - 0.5, a - 0.5) * 12, d * 5)) * (1 - sm(0.38, 0.48, d) * 0.6)); }
      if (d < 0.2) c = [12, 10, 10];
      ao = 0.8 - sm(0.6, 0.3, b) * 0.45 - sm(0.5, 1, Math.abs(a - 0.5) * 2) * 0.3;
    } else if (name === 'skin') k(1 + nz * 0.08);
    else if (name === 'shoe') { k(1 + nz * 0.2); h = nz * 2; }
    const i = (y * n + x) * 4; H[y * n + x] = h;
    A.set([cl(c[0]!, 0, 255), cl(c[1]!, 0, 255), cl(c[2]!, 0, 255), 255], i);
    O.set([ao * 255, cl(r) * 255, name === 'metal' ? 255 : 0, cl(mask) * 255], i);
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const at = (i: number, j: number) => H[cl(j, 0, n - 1) * n + cl(i, 0, n - 1)]!;
    const dx = (at(x - 1, y) - at(x + 1, y)) * 1.5, dy = (at(x, y + 1) - at(x, y - 1)) * 1.5, l = Math.hypot(dx, dy, 1);
    N.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * n + x) * 4);
  }
  png(`${s.id}-a.png`, n, A); png(`${s.id}-n.png`, n, N); png(`${s.id}-o.png`, n, O);
}

function cards(s: Spec, n: number) {
  const A = new Uint8Array(n * n * 4), c = hex(s.hair);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, id = Math.floor(x / 2), len = 0.65 + 0.35 * hash(id, 3), edge = sm(0, 0.2, u) * sm(1, 0.8, u);
    const on = v < len && hash(id, 7) < 0.35 + edge * 0.6 ? 255 : 0, f = 0.7 + 0.6 * hash(id, 1);
    A.set([cl(c[0]! * f, 0, 255), cl(c[1]! * f, 0, 255), cl(c[2]! * f, 0, 255), on], (y * n + x) * 4);
  }
  png(`${s.id}-cards.png`, n, A);
}

// ---- mesh
type W = [number, number][];
interface Surf { t: string; mat: number; tint?: number }
class Mesh {
  p: number[] = []; uv: number[] = []; j: number[] = []; w: number[] = []; inf: number[] = []; idx: number[] = []; seam: [number, number][] = [];
  v(p: V3, uv: [number, number], w: W, s: Surf, sway = 0) {
    this.p.push(...p); this.uv.push(...uv);
    const ws = w.filter((e) => e[1] > 0.01).sort((a, b) => b[1] - a[1]).slice(0, 4), tot = ws.reduce((a, e) => a + e[1], 0);
    const q = ws.map((e) => Math.round((e[1] / tot) * 255)); q[0]! += 255 - q.reduce((a, b) => a + b, 0);
    for (let k = 0; k < 4; k++) { this.j.push(ws[k]?.[0] ?? 0); this.w.push(q[k] ?? 0); }
    this.inf.push(s.mat, s.tint ?? 0, Math.round(sway * 255), 0);
    return this.p.length / 3 - 1;
  }
  /** Grid of nu x nv quads. fn(u, v) -> point. */
  grid(nu: number, nv: number, s: Surf, fn: (u: number, v: number) => V3, w: (p: V3, u: number, v: number) => W, o: { open?: boolean; uv?: (p: V3, u: number, v: number) => [number, number]; sway?: (v: number) => number; raw?: boolean; skip?: (p: V3) => boolean; center?: V3; invert?: boolean } = {}) {
    const b0 = this.p.length / 3, [tu, tv, ts] = o.raw ? [0, 0, 1] : tile(s.t), m = o.raw || s.t === 'face' || s.t === 'eye' ? 0 : 0.03;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = fn(u, v), [a, b] = o.uv ? o.uv(p, u, v) : [u, v];
      this.v(p, [tu + (m + cl(a) * (1 - 2 * m)) * ts, tv + (m + cl(b) * (1 - 2 * m)) * ts], w(p, u, v), s, o.sway?.(v) ?? 0);
    }
    if (!o.open) for (let j = 0; j <= nv; j++) this.seam.push([b0 + j * (nu + 1), b0 + j * (nu + 1) + nu]);
    const P = (i: number): V3 => [this.p[i * 3]!, this.p[i * 3 + 1]!, this.p[i * 3 + 2]!];
    // Pick winding from one quad relative to the row centre.
    let flip = false;
    { const j = nv >> 1, a = P(b0 + j * (nu + 1)), b = P(b0 + j * (nu + 1) + 1), c = P(b0 + (j + 1) * (nu + 1) + 1), ctr = o.center ?? fn(0.5, (j + 0.5) / nv).map((x, k) => (x + fn(0, (j + 0.5) / nv)[k]!) / 2) as V3;
      const e = b.map((x, k) => x - a[k]!), f = c.map((x, k) => x - a[k]!), n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
      flip = (n.reduce((t, x, k) => t + x * (a[k]! - ctr[k]!), 0) < 0) !== !!o.invert; }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = b0 + j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1;
      if (o.skip?.(P(a))) continue;
      if (flip) this.idx.push(a, c, b, a, d, c); else this.idx.push(a, b, c, a, c, d);
    }
  }
  done(): CharMesh {
    const n = this.p.length / 3, N = new Float32Array(n * 3), p = this.p;
    for (let i = 0; i < this.idx.length; i += 3) {
      const [a, b, c] = [this.idx[i]! * 3, this.idx[i + 1]! * 3, this.idx[i + 2]! * 3];
      const e = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), f = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
      const g = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
      for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q + k] += g[k]!;
    }
    for (const [a, b] of this.seam) for (let k = 0; k < 3; k++) N[a * 3 + k] = N[b * 3 + k] = N[a * 3 + k]! + N[b * 3 + k]!;
    const normal = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!) || 1; for (let k = 0; k < 3; k++) normal[i * 4 + k] = Math.round((N[i * 3 + k]! / l) * 127); }
    return { count: n, position: new Float32Array(p), normal, uv: new Float32Array(this.uv), joints: new Uint8Array(this.j), weights: new Uint8Array(this.w), info: new Uint8Array(this.inf), index: new Uint32Array(this.idx) };
  }
}

const prof = (t: [number, number][], x: number) => { if (x <= t[0]![0]) return t[0]![1]; for (let i = 1; i < t.length; i++) if (x <= t[i]![0]) { const [a, p] = t[i - 1]!, [b, q] = t[i]!; return mix(p, q, sm(a, b, x) * 0.5 + ((x - a) / (b - a)) * 0.5); } return t[t.length - 1]![1]; };
const one = (b: number) => (): W => [[b, 1]];
const TAU = Math.PI * 2;

function headPt(s: Spec, th: number, ph: number, grow = 0): V3 {
  // th 0 = front, ph 0 = crown .. PI = under chin
  const sp = Math.sin(ph), cp = Math.cos(ph), f = Math.cos(th), sd = Math.sin(th);
  let y = 1.588 + cp * 0.112, rx = 0.076, rz = 0.096;
  const low = sm(1.58, 1.48, y);
  rx *= 1 - low * (s.sex === 'f' ? 0.3 : 0.2) + s.build * 0.05 * low;
  let x = sd * sp * rx, z = -f * sp * rz + 0.008 - low * 0.03;
  if (f > 0) {
    const ax = Math.abs(x);
    z += 0.018 * g2(ax, y, LM.eyeX, LM.eyeY, 0.016, 0.0055);
    z -= 0.006 * g2(ax, y, 0.03, 1.607, 0.03, 0.008);
    z -= 0.022 * g2(ax, y, 0, 1.558, 0.011, 0.016) + 0.01 * g2(ax, y, 0, 1.578, 0.008, 0.015) + 0.008 * g2(ax, y, 0.014, 1.552, 0.007, 0.007);
    z -= 0.008 * g2(ax, y, 0, LM.mouthY, 0.024, 0.012) + 0.008 * g2(ax, y, 0, 1.492, 0.02, 0.014) + 0.006 * g2(ax, y, 0.045, 1.565, 0.018, 0.015);
  }
  const l = Math.hypot(x, y - 1.588, z - 0.008) || 1;
  return [x + (x / l) * grow, y + ((y - 1.588) / l) * grow, z + ((z - 0.008) / l) * grow];
}
const EYE_Z = -0.0675;

function figure(s: Spec, q: number): { body: CharMesh; hair: CharMesh | null } {
  const M = new Mesh(), R = (n: number) => Math.max(3, Math.round(n * q));
  const fem = s.sex === 'f', g = 1 + s.build * 0.12;
  const skin: Surf = { t: 'skin', mat: MAT.skin, tint: TINT.skin }, top: Surf = { t: 'top', mat: MAT.cloth, tint: TINT.top }, bot: Surf = { t: 'bottom', mat: MAT.cloth, tint: TINT.bottom };
  const acc: Surf = { t: 'accent', mat: MAT.cloth, tint: TINT.accent }, hair: Surf = { t: 'hair', mat: MAT.hair, tint: TINT.hair };
  const torsoW = (p: V3): W => {
    const y = p[1], c = sm(1.12, 1.28, y), sp = sm(0.98, 1.1, y), arm = sm(0.12, 0.2, Math.abs(p[0])) * sm(1.28, 1.36, y) * 0.5;
    return [[B.pelvis, (1 - sp) * (1 - arm)], [B.spine, sp * (1 - c) * (1 - arm)], [B.chest, c * (1 - arm)], [p[0] < 0 ? HELPER.clavL : HELPER.clavR, arm]];
  };
  const RX: [number, number][] = fem ? [[0.8, 0.1], [0.9, 0.165], [1.08, 0.125], [1.27, 0.145], [1.38, 0.16], [1.43, 0.12], [1.46, 0.055]] : [[0.8, 0.1], [0.9, 0.16], [1.08, 0.145], [1.27, 0.165], [1.38, 0.18], [1.43, 0.13], [1.465, 0.06]];
  const RZ: [number, number][] = [[0.8, 0.07], [0.9, 0.11], [1.08, 0.095], [1.27, 0.115], [1.38, 0.1], [1.43, 0.075], [1.465, 0.058]];
  const torso = (y: number, th: number, e: number): V3 => {
    const sx = Math.sin(th), f = Math.cos(th), belly = Math.max(0, s.build) * 0.035 * g2(0, y, 0, 1.08, 1, 0.12);
    const bust = fem ? 0.025 * g2(Math.abs(sx), y, 0.55, 1.27, 0.3, 0.05) : 0;
    return [sx * (prof(RX, y) * g + e), y, 0.01 - f * (prof(RZ, y) * g + e + (f > 0 ? (belly + bust) * f : 0))];
  };
  const hem = s.style === 'scarf' ? 0.82 : s.id === 'office-m' ? 1.0 : 0.88;
  M.grid(R(28), R(20), top, (u, v) => torso(mix(1.465, hem, v), u * TAU + Math.PI, 0.008 + (hem < 0.95 ? 0.016 * sm(1.05, 0.9, mix(1.465, hem, v)) : 0) + (s.style === 'scarf' ? 0.015 * sm(1.2, 0.85, mix(1.465, hem, v)) : 0)), torsoW);
  M.grid(R(24), R(8), bot, (u, v) => torso(mix(Math.max(hem, 1.0) + 0.03, 0.8, v), u * TAU + Math.PI, 0.002), torsoW);
  if (hem > 0.95) M.grid(R(24), 1, { t: 'accent', mat: MAT.leather, tint: TINT.accent }, (u, v) => torso(mix(1.015, 0.98, v), u * TAU, 0.012), torsoW);
  // neck
  M.grid(R(14), R(5), skin, (u, v) => { const th = u * TAU, r = (fem ? 0.05 : 0.058) * (1 + 0.25 * v * v); return [Math.sin(th) * r, mix(1.54, 1.42, v), 0.005 - Math.cos(th) * r]; }, (p) => { const h = sm(1.48, 1.54, p[1]), c = sm(1.47, 1.42, p[1]); return [[B.head, h], [B.neck, (1 - h) * (1 - c)], [B.chest, c]]; });
  // head: front half uses the face tile
  const faceUv = (p: V3): [number, number] => [p[0] / 0.2 + 0.5, (1.7 - p[1]) / 0.24];
  const headW = (p: V3): W => { const j = p[2] < -0.02 ? sm(LM.mouthY + 0.002, LM.mouthY - 0.012, p[1]) * sm(0.06, 0.03, Math.abs(p[0])) : 0; return [[B.head, 1 - j], [HELPER.jaw, j]]; };
  M.grid(R(40), R(48), { t: 'face', mat: MAT.skin, tint: TINT.skin }, (u, v) => headPt(s, (u - 0.5) * Math.PI * 1.1, mix(0.02, 3.1, v)), headW, { open: true, uv: faceUv, center: [0, 1.588, 0.01] });
  M.grid(R(16), R(16), skin, (u, v) => headPt(s, Math.PI * 0.55 + u * Math.PI * 0.9, mix(0.02, 3.1, v)), one(B.head), { open: true, center: [0, 1.588, 0.01] });
  for (const sd of [-1, 1]) {
    const eb = sd < 0 ? HELPER.eyeL : HELPER.eyeR, c: V3 = [sd * LM.eyeX, LM.eyeY, EYE_Z];
    M.grid(R(14), R(10), { t: 'eye', mat: MAT.eye }, (u, v) => { const th = u * TAU, ph = v * 1.8; return [c[0] + Math.cos(th) * Math.sin(ph) * 0.014, c[1] + Math.sin(th) * Math.sin(ph) * 0.0075, c[2] - Math.cos(ph) * 0.0125]; }, one(eb), { center: c, uv: (p) => [(p[0] - c[0]) / 0.025 + 0.5, 0.5 - (p[1] - c[1]) / 0.025] });
    if (s.style !== 'scarf') M.grid(R(8), R(6), skin, (u, v) => { const th = u * TAU, ph = v * Math.PI; return [sd * (0.073 + 0.004 * Math.sin(th)) + Math.cos(th) * Math.sin(ph) * 0.006, 1.578 + Math.cos(ph) * 0.03, 0.015 + Math.sin(th) * Math.sin(ph) * 0.015]; }, one(B.head));
  }
  // limbs
  for (const sd of [-1, 1]) {
    const o = sd < 0 ? 0 : 3, arm = B.armL + o, fore = arm + 1, hand = arm + 2, k = sd < 0 ? 0 : 1;
    const aw = (p: V3): W => {
      const y = p[1], f = sm(1.15, 1.05, y), h = sm(0.88, 0.83, y), sh = sm(1.36, 1.44, y) * 0.6, tw = sm(1.0, 0.88, y) * 0.8;
      return [[HELPER.clavL + k, sh], [arm, (1 - f) * (1 - sh)], [fore, f * (1 - h) * (1 - tw)], [HELPER.twistL + k, f * (1 - h) * tw], [hand, h]];
    };
    const ar: [number, number][] = [[0.85, 0.026], [1.0, 0.038], [1.1, 0.037], [1.25, 0.045], [1.36, 0.048], [1.4, 0.04], [1.425, 0.02], [1.432, 0.004]];
    const A = (y: number, th: number, e: number): V3 => { const r = prof(ar, y) * (fem ? 0.88 : 1) * g + e; return [sd * (0.178 - 0.045 * sm(1.35, 1.435, y)) + Math.cos(th) * r * 0.95, y, 0.012 + Math.sin(th) * r]; };
    const end = 1.385 - s.sleeve * 0.535;
    M.grid(R(14), R(14), top, (u, v) => A(mix(1.425, end, v), u * TAU, mix(-0.004, 0.008, sm(0, 0.2, v)) + 0.006 * v), aw);
    if (end > 0.87) M.grid(R(12), R(12), skin, (u, v) => A(mix(end + 0.03, 0.85, v), u * TAU, 0), aw);
    const wx = sd * 0.178;
    M.grid(R(10), R(6), skin, (u, v) => { const th = u * TAU; return [wx + Math.cos(th) * 0.014 * (1 - v * 0.2), mix(0.86, 0.755, v), 0.012 + Math.sin(th) * mix(0.03, 0.04, sm(0, 0.5, v))]; }, aw);
    for (let f = 0; f < 4; f++) {
      const z = -0.018 + f * 0.02, len = [0.075, 0.085, 0.08, 0.065][f]!;
      M.grid(R(6), R(4), skin, (u, v) => { const th = u * TAU, r = 0.0095 * (1 - v * v * 0.6); return [wx - sd * v * v * 0.012 + Math.cos(th) * r, 0.765 - v * len, z + Math.sin(th) * r]; }, (_p, _u, v) => [[hand, 1 - sm(0, 0.25, v)], [HELPER.fingersL + k, sm(0, 0.25, v)]]);
    }
    M.grid(R(6), R(4), skin, (u, v) => { const th = u * TAU, r = 0.011 * (1 - v * v * 0.6); return [wx - sd * (0.006 + v * 0.012) + Math.cos(th) * r, 0.83 - v * 0.07, -0.012 - v * 0.03 + Math.sin(th) * r]; }, (_p, _u, v) => [[hand, 1 - sm(0, 0.4, v)], [HELPER.thumbL + k, sm(0, 0.4, v)]]);

    const th0 = sd < 0 ? B.thighL : B.thighR;
    const lw = (p: V3): W => { const y = p[1], h = sm(0.82, 0.95, y) * 0.7, kn = sm(0.55, 0.43, y), ft = sm(0.13, 0.07, y); return [[B.pelvis, h], [th0, (1 - h) * (1 - kn)], [th0 + 1, kn * (1 - ft)], [th0 + 2, ft]]; };
    const lr: [number, number][] = [[0.08, 0.05], [0.35, 0.058], [0.5, 0.06], [0.75, 0.082], [0.92, 0.085]];
    M.grid(R(16), R(18), bot, (u, v) => { const y = mix(0.93, 0.07, v), th = u * TAU, r = (prof(lr, y) * g + 0.006) * (hem < 0.95 ? 1 - 0.2 * sm(hem - 0.03, hem + 0.04, y) : 1); return [sd * 0.088 + Math.cos(th) * r, y, Math.sin(th) * r * 1.05]; }, lw);
    const fw = (p: V3): W => { const t = sm(-0.1, -0.16, p[2]); return [[th0 + 2, 1 - t], [th0 + 3, t]]; };
    const shoe = (u: number, v: number, lo: number): V3 => {
      const z = mix(0.075, -0.2, v), th = u * TAU, w = 0.046 * Math.sqrt(Math.max(0.02, 1 - Math.abs(v * 2 - 1) ** 4)), hgt = prof([[-0.2, 0.04], [-0.1, 0.065], [-0.03, 0.11], [0.08, 0.09]], z);
      const yy = lo ? 0.012 + Math.sin(th) * 0.012 : 0.02 + (Math.sin(th) * 0.5 + 0.5) * (hgt - 0.02) * Math.sqrt(Math.max(0.05, 1 - Math.abs(v * 2 - 1) ** 6));
      return [sd * 0.09 + Math.cos(th) * (w + lo * 0.004), yy, z];
    };
    M.grid(R(12), R(10), { t: 'shoe', mat: MAT.leather, tint: TINT.shoe }, (u, v) => shoe(u, v, 0), fw);
    M.grid(R(10), R(8), { t: 'sole', mat: MAT.hard }, (u, v) => shoe(u, v, 1), fw);
  }
  // hair or scarf
  let H: Mesh | null = null;
  const line = (th: number) => { const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th))); return mix(s.style === 'short' ? 1.1 : 1.08, 1.65, sm(0.3, 1.5, a)) + 0.5 * sm(1.7, 2.6, a); };
  if (s.style === 'scarf') {
    const sw = (p: V3): W => { const h = sm(1.44, 1.52, p[1]); return [[B.head, h], [B.chest, 1 - h]]; };
    M.grid(R(48), R(24), acc, (u, v) => {
      const th = (u - 0.5) * TAU;
      if (v < 0.6) {
        const ph = mix(0.02, 2.3, v / 0.6), y = 1.588 + Math.cos(ph) * 0.112, o = (y - 1.565) / 0.085;
        // Pull the grid out to a smooth oval opening.
        const open = o > -1 && o < 1 ? Math.asin(cl((0.06 * Math.sqrt(1 - o * o)) / (0.09 * Math.sin(ph)))) : 0;
        return headPt(s, Math.sign(th || 1) * mix(open, Math.PI, Math.abs(th) / Math.PI), ph, 0.014);
      }
      const t = (v - 0.6) / 0.4, a = headPt(s, th, 2.3, 0.014), y = mix(a[1], 1.3 + 0.04 * Math.abs(Math.sin(th)), t);
      const r = mix(0.075, 0.2, sm(0, 1, t)), rz = mix(0.08, 0.15, sm(0, 1, t)), b = sm(0, 0.3, t);
      return [mix(a[0], Math.sin(th) * r * 1.1 * g, b), y - 0.06 * t * Math.max(0, Math.cos(th)), mix(a[2], 0.01 - Math.cos(th) * rz * g, b)];
    }, sw, { center: [0, 1.588, 0.01] });
  } else {
    const grow = s.style === 'grey' ? 0.006 : 0.012;
    M.grid(R(28), R(12), hair, (u, v) => { const th = u * TAU; const lump = (noise(Math.cos(th) * 3 + 5, Math.sin(th) * 3 + v * 2.5) - 0.5) * 0.01; return headPt(s, th, mix(0.0, line(th) + lump * 6, v), mix(grow + lump * 0.6 + (s.style === 'short' ? 0.012 * (1 - v * 0.8) * (0.6 + 0.6 * Math.max(0, Math.cos(th))) : 0), -0.002, sm(0.7, 1, v))); }, one(B.head), { center: [0, 1.588, 0.01] });
    if (s.style === 'long') {
      const fall = (a: number, v: number, e: number): V3 => {
        const y = mix(1.64, 1.3, v), t = sm(0, 0.7, v), k = mix(0.8, 1, sm(0, 0.15, v)), rx = (mix(0.088, 0.12, t) + e) * k, rz = (mix(0.108, 0.1, t) + e) * k;
        return [Math.sin(a) * rx, y, mix(0.01, 0.07, t) - Math.cos(a) * rz];
      };
      const hw = (_p: V3, _u: number, v: number): W => [[B.head, 1 - sm(0.1, 0.6, v)], [HELPER.hair, sm(0.1, 0.6, v) * 0.6], [B.chest, sm(0.4, 1, v) * 0.6]];
      M.grid(R(20), R(10), hair, (u, v) => fall(mix(1.5, TAU - 1.5, u), v * 0.92, -0.004), hw, { open: true, center: [0, 1.45, 0.03] });
      M.grid(R(20), R(10), hair, (u, v) => fall(mix(1.5, TAU - 1.5, u), v * 0.92, -0.01), hw, { open: true, center: [0, 1.45, 0.03], invert: true });
      H = new Mesh();
      const n = Math.round(36 * Math.max(0.5, q));
      for (let i = 0; i < n; i++) {
        const a0 = mix(1.45, TAU - 1.45, i / (n - 1)), e = 0.004 + hash(i, 2) * 0.01, L = 0.9 + hash(i, 5) * 0.2;
        H.grid(1, R(6), { t: 'hair', mat: MAT.hair, tint: TINT.hair }, (u, v) => fall(a0 + (u - 0.5) * 0.4, v * L, e), hw, { open: true, raw: true, center: [0, 1.45, 0.03], sway: (v) => v * 0.6 });
      }
    }
  }
  return { body: M.done(), hair: H?.done() ?? null };
}

const set: CharacterSet = { format: 'characters', version: 1, id: 'test', textures: {}, parts: [], characters: [] };
for (const s of SPECS) {
  sheet(s, 1024);
  set.textures[s.id] = { albedo: `${s.id}-a.png`, normal: `${s.id}-n.png`, orm: `${s.id}-o.png` };
  const body: CharacterPart = { id: `${s.id}-body`, slot: 'full', lods: {}, tintBase: { skin: s.skin, hair: s.hair, top: s.top, bottom: s.bottom, accent: s.accent, shoe: s.shoe }, pivots: { eyeL: [-LM.eyeX, LM.eyeY, EYE_Z], eyeR: [LM.eyeX, LM.eyeY, EYE_Z], lidL: [-LM.eyeX, LM.eyeY, EYE_Z], lidR: [LM.eyeX, LM.eyeY, EYE_Z] } };
  const hair: CharacterPart = { id: `${s.id}-hair`, slot: 'hair', lods: {}, tintBase: { hair: s.hair } };
  const parts = [body.id];
  for (const [lod, q] of [['hero', 1.35], ['near', 0.78], ['mid', 0.41]] as [LodName, number][]) {
    const f = figure(s, q), file = `${s.id}-${lod}.bin`;
    writeFileSync(join(out, file), new Uint8Array(encodeMesh(f.body)));
    body.lods[lod] = { mesh: file, tex: s.id, tris: f.body.index.length / 3 };
    if (f.hair) { const hf = `${s.id}-hair-${lod}.bin`; writeFileSync(join(out, hf), new Uint8Array(encodeMesh(f.hair))); hair.lods[lod] = { mesh: hf, tex: `${s.id}-cards`, tris: f.hair.index.length / 3 }; }
  }
  set.parts.push(body);
  if (hair.lods.near) { cards(s, 256); set.textures[`${s.id}-cards`] = { albedo: `${s.id}-cards.png`, alphaTest: 0.5, doubleSided: true }; set.parts.push(hair); parts.push(hair.id); }
  const def: CharacterDef = { id: s.id, parts, sex: s.sex, age: s.age, years: s.years, group: s.group, outfits: s.outfits, build: s.build, colors: { skin: s.skin, hair: s.hair, top: s.top, bottom: s.bottom }, recolor: true, tags: s.tags };
  set.characters.push(def);
}
writeFileSync(join(out, 'set.json'), JSON.stringify(set, null, 1));
console.log('wrote', out, set.parts.map((p) => `${p.id}:${p.lods.near!.tris}`).join(' '));
export default () => {};
