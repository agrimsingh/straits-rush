// Turns an authored HeroMesh into tessellated chunks with a shared slot table.
import { hexToRgb } from '../../core/geom';
import type { Hex, Vec3 } from '../../core/types';
import { HERO_MATS, HERO_ROOMS } from '../api';
import type { HeroInstance, HeroLight, HeroMesh, HeroSign, HeroSurface, HeroWindow } from '../api';
import { SLOT_TEXELS } from '../format';
import { atlasUse } from './atlas';
import { glazeIndex } from './photoglaze';
import type { GlazeInfo } from './photoglaze';
import type { AtlasInfo } from './atlas';
import { sculptRepeat, sculptSlot, sculptSurface, sculptWin } from '../sculpt/bake';
import { tracedSlot, tracedSurface } from '../traced/bake';

export const lin = (h: Hex): Vec3 => hexToRgb(h).map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Vec3;

export function kelvin(k: number): Vec3 {
  const t = Math.min(12000, Math.max(1500, k)) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const c = [r, g, b].map((v) => (Math.min(255, Math.max(0, v)) / 255) ** 2.2);
  // keep some neutrality so warm rooms do not turn orange
  return c.map((v) => 0.25 + 0.75 * v) as Vec3;
}
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

const DEFAULT_K: Record<string, number> = { office: 4200, 'office-open': 4200, meeting: 4000, lobby: 3300, shop: 3500, cafe: 2900, restaurant: 2800, hotel: 2900, plant: 4500, dark: 3500, home: 3000, kopitiam: 4000 };
const GROUND_ROOMS = new Set(['lobby', 'shop', 'cafe', 'restaurant', 'kopitiam']);

export interface WinInfo { w: HeroWindow; size: [number, number]; seed: number }

export class Table {
  data: number[] = []; keys = new Map<string, number>();
  /** per slot metadata for the baker */
  aoK: number[] = [];
  atlas: AtlasInfo | null = null;
  glaze: GlazeInfo | null = null; glazeIds: number[] = [];
  /** Extra surface channel for buildings with `finish`. */
  finish?: (s: HeroSurface) => number;
  finishMore?: (s: HeroSurface) => number[];
  finishWin?: (w: HeroWindow, slot: number) => number;
  /** Settings kept beside the table: `key` tells otherwise equal slots apart, `keep` records them for the slot. */
  finishExtra?: (s: HeroSurface | HeroWindow, v: number[]) => { key: string; keep: (slot: number) => void } | undefined;
  get n() { return this.aoK.length; }
  private add(v: number[], ao = 1, glaze = 0, src?: HeroSurface | HeroWindow) {
    while (v.length < SLOT_TEXELS * 4) v.push(0);
    const x = src && this.finishExtra?.(src, v);
    const k = v.map((x) => Math.round(x * 1e4)).join(',') + (glaze ? `|${glaze}` : '') + (x ? `|x${x.key}` : '');
    let i = this.keys.get(k);
    if (i === undefined) { i = this.aoK.push(ao) - 1; this.glazeIds.push(glaze); this.keys.set(k, i); for (const x of v) this.data.push(x); x?.keep(i); }
    return i;
  }
  surf(s0: HeroSurface) {
    const s = tracedSurface(sculptSurface(s0));
    let m = HERO_MATS.indexOf(s.mat);
    if (m < 0) { console.warn(`[hero] unknown material '${s.mat}'`); m = 0; }
    const t = s.tint ? lin(s.tint) : [1, 1, 1];
    const glow = s.glow ?? (s.mat === 'emissive' ? 1 : 0);
    const gc = s.glowColor ? lin(s.glowColor) : s.tint ? t : [1, 0.85, 0.65];
    const A = atlasUse(s, this.atlas);
    if (A) {
      // the average colour stands in for runtimes without atlas support; the author's tint rides packed in the last float
      const avg = this.atlas!.avg, base = avg ? avg.map((c, k) => c * t[k]) : t;
      const hex = s.tint ? parseInt(s.tint.slice(1), 16) || 1 : 0;
      const v = [...base, m + (avg || s.tint ? 100 : 0), 1 / (s.scale || 1), s.wear ?? 0.15, glow, s.rough ?? -1, ...gc, s.indoor ?? 0, 0, 1 - Math.min(1, Math.max(0, A.scan)), s.metal === undefined ? 0 : s.metal + 1, this.atlas!.maps, 0, 0, this.finish?.(s) ?? 0, 0, A.mix, A.normal, A.ao, hex]; sculptSlot(s, v); tracedSlot(s, v);
      return this.add(v, s.ao ?? 1, 0, s);
    }
    const v = [...t, m + (s.tint ? 100 : 0), 1 / (s.scale || 1), s.wear ?? 0.15, glow, s.rough ?? -1, ...gc, s.indoor ?? 0, s.frost ?? 0, 1 - Math.min(1, Math.max(0, s.detail ?? 1)), s.metal === undefined ? 0 : s.metal + 1, 0, 0, 0, this.finish?.(s) ?? 0, s.ao ?? 1]; sculptSlot(s, v);
    // `sculpt` owns float 20 on the surfaces it claims
    if (this.finishMore && v.length === 20) v.push(...this.finishMore(s));
    return this.add(v, s.ao ?? 1, glazeIndex(this.glaze, s.photo), s);
  }
  win({ w, size, seed }: WinInfo) {
    let r = HERO_ROOMS.indexOf(w.room);
    if (r < 0) { console.warn(`[hero] unknown room '${w.room}'`); r = 0; }
    const ground = GROUND_ROOMS.has(w.room);
    const t = w.tint ? lin(w.tint) : [-1, -1, -1];
    const sd = Math.abs(Math.floor(seed * 7919) % 9973) + 1;
    const lc = kelvin(w.kelvin ?? DEFAULT_K[w.room] ?? 3800);
    const cx = w.cell ? Math.max(1, Math.round(size[0] / w.cell[0])) : 0, cy = w.cell ? Math.max(1, Math.round(size[1] / w.cell[1])) : 0;
    const v = [...t, 200 + r, w.lit, hash(sd), w.blind ?? 0, w.depth ?? 0, ...lc, w.reflect ?? (ground ? 0.15 : 0.5),
      size[0], size[1], cx, cy, w.bars?.[0] ?? 0, w.bars?.[1] ?? 0, w.litShare ?? 0.25, sd, ...(w.frameColor ? lin(w.frameColor) : [0.3, 0.3, 0.3]), Math.round((w.frame?.[0] ?? 0) * 100) + 128 * Math.round((w.frame?.[1] ?? 0) * 100)]; sculptWin(w, v);
    const slot = this.add(v, 1, glazeIndex(this.glaze, w.photo), w);
    return this.finishWin ? this.finishWin(w, slot) : slot;
  }
}

/** Growable tessellated geometry. */
export class Geo {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; slot: number[] = [];
  /** sample offset toward the face interior, per vertex */
  bias: number[] = [];
  /** outward direction code (1..8) of panel corners, used to close hairline joints at distance */
  grow = new Map<number, number>();
  idx: number[] = []; clear: number[] = [];
  escape?: Float32Array;
  /** faces eligible for relief: vertex range and frame */
  faces: { v0: number; v1: number; i0: number; i1: number; clear: boolean }[] = [];
  vert(p: ArrayLike<number>, n: ArrayLike<number>, u: number, v: number, slot: number, b: ArrayLike<number>) {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, v); this.slot.push(slot); this.bias.push(b[0], b[1], b[2]);
    return this.slot.length - 1;
  }
}

export interface Tess { step: (y: number, x: number, z: number) => number; max: number }

const P = (m: HeroMesh, i: number): Vec3 => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
const N = (m: HeroMesh, i: number): Vec3 => [m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]];
const d3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const toward = (p: Vec3, c: Vec3, k = 0.12): Vec3 => { const l = d3(p, c); if (l < 1e-6) return [0, 0, 0]; const s = Math.min(k, l * 0.3) / l; return [(c[0] - p[0]) * s, (c[1] - p[1]) * s, (c[2] - p[2]) * s]; };

function isQuad(m: HeroMesh, st: number, cnt: number) {
  if (cnt !== 6) return false; const I = m.idx, a = I[st];
  return I[st + 1] === a + 1 && I[st + 2] === a + 2 && I[st + 3] === a && I[st + 4] === a + 2 && I[st + 5] === a + 3;
}

/** Room rectangles for windows of one mesh; panes sharing seed and room on one plane merge. */
export function rooms(m: HeroMesh, wins: HeroWindow[], salt: number) {
  const out = new Map<number, { info: WinInfo; uv: number[] }>();
  const groups = new Map<string, number[]>();
  m.faces.forEach((f, fi) => {
    if (f.win < 0) return; const w = wins[f.win];
    if (w.seed !== undefined && !w.crop && !w.cell) {
      const i = m.idx[f.start], n = N(m, i), p = P(m, i);
      const k = `${w.room}|${w.seed}|${Math.round(n[0] * 20)}|${Math.round(n[2] * 20)}|${Math.round((n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) * 2)}`;
      const g = groups.get(k); if (g) g.push(fi); else groups.set(k, [fi]);
    }
    const i = m.idx[f.start], uv = m.uv.slice(i * 2, i * 2 + 8);
    const [u0, v0, u1, v1] = w.crop ?? [0, 0, 1, 1];
    out.set(fi, { info: { w, size: [f.size[0] / Math.max(1e-3, Math.abs(u1 - u0)), f.size[1] / Math.max(1e-3, Math.abs(v1 - v0))], seed: w.seed ?? salt + f.win * 0.618 }, uv });
  });
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const i0 = m.idx[m.faces[g[0]].start], a = P(m, i0), b = P(m, i0 + 1), c = P(m, i0 + 3);
    const lu = d3(a, b) || 1, lv = d3(a, c) || 1, U = [(b[0] - a[0]) / lu, (b[1] - a[1]) / lu, (b[2] - a[2]) / lu], V = [(c[0] - a[0]) / lv, (c[1] - a[1]) / lv, (c[2] - a[2]) / lv];
    const items = g.map((fi) => {
      const i = m.idx[m.faces[fi].start], r: number[] = [], bb = [Infinity, Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 4; k++) {
        const p = P(m, i + k), q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], x = q[0] * U[0] + q[1] * U[1] + q[2] * U[2], y = q[0] * V[0] + q[1] * V[1] + q[2] * V[2];
        r.push(x, y); bb[0] = Math.min(bb[0], x); bb[2] = Math.max(bb[2], x); bb[1] = Math.min(bb[1], y); bb[3] = Math.max(bb[3], y);
      }
      return { fi, r, bb };
    }).sort((p, q) => p.bb[1] - q.bb[1] || p.bb[0] - q.bb[0]);
    // only touching panes join; seeds reused elsewhere on the facade stay separate rooms
    const clusters: { bb: number[]; it: typeof items }[] = [];
    for (const t of items) {
      const cl = clusters.find((k) => t.bb[0] < k.bb[2] + 1 && t.bb[2] > k.bb[0] - 1 && t.bb[1] < k.bb[3] + 0.6 && t.bb[3] > k.bb[1] - 0.6
        && Math.max(k.bb[2], t.bb[2]) - Math.min(k.bb[0], t.bb[0]) < 24 && Math.max(k.bb[3], t.bb[3]) - Math.min(k.bb[1], t.bb[1]) < 12);
      if (cl) { cl.it.push(t); cl.bb = [Math.min(cl.bb[0], t.bb[0]), Math.min(cl.bb[1], t.bb[1]), Math.max(cl.bb[2], t.bb[2]), Math.max(cl.bb[3], t.bb[3])]; }
      else clusters.push({ bb: t.bb.slice(), it: [t] });
    }
    for (const { bb: [x0, y0, x1, y1], it } of clusters) {
      if (it.length < 2) continue;
      for (const t of it) { const o = out.get(t.fi)!; o.info.size = [x1 - x0, y1 - y0]; o.uv = t.r.map((v, j) => (j & 1 ? (v - y0) / (y1 - y0) : (v - x0) / (x1 - x0))); }
    }
  }
  return out;
}

/** Append a mesh to `g`, subdividing large opaque faces. */
export function emit(g: Geo, m: HeroMesh, tess: Tess | null, slotOf: (fi: number) => number, uvOf: (fi: number) => number[] | undefined, atlas: AtlasInfo | null = null) {
  m.faces.forEach((f, fi) => {
    const slot = slotOf(fi), clear = f.win < 0 && m.surfs[f.surf].mat === 'glass-clear';
    const A = f.win < 0 ? atlasUse(tracedSurface(sculptSurface(m.surfs[f.surf])), atlas) : null, R = A?.rect;
    // repeated tiles take the face's metre UVs, carried on past the edges of the region
    const rep = R ? sculptRepeat(m.surfs[f.surf]) : null;
    const ru = (u: number) => (R ? R[0] + (R[2] - R[0]) * (rep?.[0] ? u / rep[0] : u) : u), rv = (v: number) => (R ? R[1] + (R[3] - R[1]) * (rep?.[1] ? v / rep[1] : v) : v);
    const out = clear ? g.clear : g.idx, v0 = g.slot.length, i0 = out.length;
    const T = f.win < 0 && !clear ? tess : null;
    if (isQuad(m, f.start, f.count)) {
      const a = m.idx[f.start], p = [0, 1, 2, 3].map((k) => P(m, a + k)), n = N(m, a), uv = rep ? [0, 0, 1, 0, 1, 1, 0, 1].map((c, k) => (k & 1 ? rv(rep[1] ? m.uv[a * 2 + k] : c) : ru(rep[0] ? m.uv[a * 2 + k] : c))) : R ? [R[0], R[1], R[2], R[1], R[2], R[3], R[0], R[3]] : uvOf(fi) ?? m.uv.slice(a * 2, a * 2 + 8);
      const c = lerp3(p[0], p[2], 0.5), w = d3(p[0], p[1]), h = d3(p[0], p[3]);
      let nu = 1, nv = 1;
      if (T) {
        let st = Infinity;
        for (let k = 0; k <= 4; k++) for (let j = 0; j <= 4; j++) { const q = lerp3(lerp3(p[0], p[1], k / 4), lerp3(p[3], p[2], k / 4), j / 4); st = Math.min(st, T.step(q[1], q[0], q[2])); }
        // thin strips only split along their length
        nu = w > st * 1.5 ? Math.min(T.max, Math.round(w / st)) : 1; nv = h > st * 1.5 ? Math.min(T.max, Math.round(h / st)) : 1;
        if (Math.min(w, h) < 0.4) { nu = Math.ceil(nu / 3); nv = Math.ceil(nv / 3); }
      }
      const panel = !!T && Math.min(w, h) > 0.3 && Math.max(w, h) < 12 && m.surfs[f.surf].mat !== 'emissive';
      let ft: number[] = [1, 0, 0]; if (Math.abs(n[1]) <= 0.98) { const l = Math.hypot(n[2], n[0]); ft = [n[2] / l, 0, -n[0] / l]; }
      const fb = [n[1] * ft[2] - n[2] * ft[1], n[2] * ft[0] - n[0] * ft[2], n[0] * ft[1] - n[1] * ft[0]];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const s = i / nu, t = j / nv, q = lerp3(lerp3(p[0], p[1], s), lerp3(p[3], p[2], s), t);
        if (panel && (i === 0 || i === nu || j === 0 || j === nv)) {
          const su = i === 0 ? -1 : i === nu ? 1 : 0, sv = j === 0 ? -1 : j === nv ? 1 : 0;
          const e = [0, 1, 2].map((k) => ((p[1][k] - p[0][k]) / w) * su + ((p[3][k] - p[0][k]) / h) * sv);
          const a = Math.round(e[0] * ft[0] + e[1] * ft[1] + e[2] * ft[2]), b = Math.round(e[0] * fb[0] + e[1] * fb[1] + e[2] * fb[2]);
          g.grow.set(g.slot.length, (a + 1) * 3 + (b + 1) + 1);
        }
        const U = (k: number) => (uv[k] * (1 - s) + uv[2 + k] * s) * (1 - t) + (uv[6 + k] * (1 - s) + uv[4 + k] * s) * t;
        g.vert(q, n, U(0), U(1), slot, toward(q, c));
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = v0 + j * (nu + 1) + i; out.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
    } else {
      const map = new Map<number, number>(), mids = new Map<string, number>();
      const c: Vec3 = [0, 0, 0]; for (let k = 0; k < f.count; k++) { const q = P(m, m.idx[f.start + k]); c[0] += q[0] / f.count; c[1] += q[1] / f.count; c[2] += q[2] / f.count; }
      // bias along the surface toward adjacent triangles; the centroid of a closed shell lies inside it
      const pull = new Map<number, number[]>();
      for (let k = 0; k + 2 < f.count; k += 3) {
        const ids = [m.idx[f.start + k], m.idx[f.start + k + 1], m.idx[f.start + k + 2]], ps = ids.map((i) => P(m, i));
        const tc = [0, 1, 2].map((a) => (ps[0][a] + ps[1][a] + ps[2][a]) / 3);
        ids.forEach((i, j) => { let s = pull.get(i); if (!s) pull.set(i, (s = [0, 0, 0, 0])); for (let a = 0; a < 3; a++) s[a] += tc[a] - ps[j][a]; s[3]++; });
      }
      const along = (q: Vec3, n: Vec3, v: ArrayLike<number>): Vec3 => {
        const dn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
        return toward(q, [q[0] + v[0] - n[0] * dn, q[1] + v[1] - n[1] * dn, q[2] + v[2] - n[2] * dn]);
      };
      const get = (i: number) => { let r = map.get(i); if (r === undefined) { const q = P(m, i), n = N(m, i), s = pull.get(i)!; r = g.vert(q, n, ru(m.uv[i * 2]), rv(m.uv[i * 2 + 1]), slot, along(q, n, [s[0] / s[3], s[1] / s[3], s[2] / s[3]])); map.set(i, r); } return r; };
      const gp = (i: number): Vec3 => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]];
      const mid = (i: number, j: number) => {
        const key = i < j ? `${i}_${j}` : `${j}_${i}`; let r = mids.get(key); if (r !== undefined) return r;
        const q = lerp3(gp(i), gp(j), 0.5), nn: Vec3 = [g.nrm[i * 3] + g.nrm[j * 3], g.nrm[i * 3 + 1] + g.nrm[j * 3 + 1], g.nrm[i * 3 + 2] + g.nrm[j * 3 + 2]], l = Math.hypot(...nn) || 1;
        r = g.vert(q, [nn[0] / l, nn[1] / l, nn[2] / l], (g.uv[i * 2] + g.uv[j * 2]) / 2, (g.uv[i * 2 + 1] + g.uv[j * 2 + 1]) / 2, slot, along(q, [nn[0] / l, nn[1] / l, nn[2] / l], [c[0] - q[0], c[1] - q[1], c[2] - q[2]])); mids.set(key, r); return r;
      };
      const st = T ? T.step(c[1], c[0], c[2]) * 1.5 : Infinity;
      const split = (i: number, j: number, k: number, depth: number) => {
        if (T && depth < 14) {
          const A = gp(i), B = gp(j), C = gp(k), e = [d3(A, B), d3(B, C), d3(C, A)], mx = Math.max(...e);
          if (mx > st) {
            if (e[0] === mx) { const q = mid(i, j); split(i, q, k, depth + 1); split(q, j, k, depth + 1); }
            else if (e[1] === mx) { const q = mid(j, k); split(i, j, q, depth + 1); split(i, q, k, depth + 1); }
            else { const q = mid(k, i); split(i, j, q, depth + 1); split(q, j, k, depth + 1); }
            return;
          }
        }
        out.push(i, j, k);
      };
      for (let k = 0; k + 2 < f.count; k += 3) split(get(m.idx[f.start + k]), get(m.idx[f.start + k + 1]), get(m.idx[f.start + k + 2]), 0);
    }
    g.faces.push({ v0, v1: g.slot.length, i0, i1: out.length, clear: clear || !!A });
  });
}

export const xfPoint = (I: HeroInstance, x: number, y: number, z: number): Vec3 => { const a = x * I.scale[0], c = z * I.scale[2]; return [I.o[0] + I.t[0] * a + I.n[0] * c, I.o[1] + y * I.scale[1], I.o[2] + I.t[1] * a + I.n[1] * c]; };
export const xfDir = (I: HeroInstance, x: number, y: number, z: number): Vec3 => { const a = x / I.scale[0], b = y / I.scale[1], c = z / I.scale[2], l = Math.hypot(a, b, c) || 1; return [(I.t[0] * a + I.n[0] * c) / l, b / l, (I.t[1] * a + I.n[1] * c) / l]; };
export const instSurfs = (I: HeroInstance): HeroSurface[] => { const o = I.opts.surf; return o ? I.mod.mesh.surfs.map((s) => ({ ...s, ...((typeof o === 'function' ? o(s) : o) ?? {}) })) : I.mod.mesh.surfs; };
export const instWins = (I: HeroInstance): HeroWindow[] => { const o = I.opts.win; return o ? I.mod.mesh.wins.map((w, i) => ({ ...w, ...((typeof o === 'function' ? o(w, i) : o) ?? {}) })) : I.mod.mesh.wins; };

/** All instances of a mesh, with nested placements flattened. */
export function flatInstances(m: HeroMesh): HeroInstance[] {
  const out: HeroInstance[] = [];
  const walk = (I: HeroInstance, depth: number) => {
    out.push(I); if (depth > 4) return;
    for (const c of I.mod.mesh.instances) {
      const t: [number, number] = [I.t[0] * c.t[0] + I.n[0] * c.t[1], I.t[1] * c.t[0] + I.n[1] * c.t[1]];
      walk({ mod: c.mod, o: xfPoint(I, ...c.o), t, n: [-t[1], t[0]], scale: [c.scale[0] * I.scale[0], c.scale[1] * I.scale[1], c.scale[2] * I.scale[2]], opts: { win: c.opts.win ?? I.opts.win, surf: c.opts.surf ?? I.opts.surf } }, depth + 1);
    }
  };
  for (const I of m.instances) walk(I, 0);
  return out;
}

export function allLights(m: HeroMesh): HeroLight[] {
  return [...m.lights, ...flatInstances(m).flatMap((I) => I.mod.mesh.lights.map((l) => ({ ...l, pos: xfPoint(I, ...l.pos), dir: l.dir && xfDir(I, ...l.dir) })))];
}
export function allSigns(m: HeroMesh): HeroSign[] {
  return [...m.signs, ...flatInstances(m).flatMap((I) => I.mod.mesh.signs.map((s) => ({ ...s, quad: s.quad.map((q) => xfPoint(I, ...q)) as HeroSign['quad'] })))];
}

/** World-space triangle soup of a mesh and its instances, without clear glass. */
export function soup(m: HeroMesh, out: number[] = [], onWin?: (q: Vec3[], n: Vec3, w: HeroWindow) => void, glass?: number[]): number[] {
  const add = (src: HeroMesh, I: HeroInstance | null) => {
    const S = I ? instSurfs(I) : src.surfs, W = I ? instWins(I) : src.wins;
    const p = (i: number) => (I ? xfPoint(I, src.pos[i * 3], src.pos[i * 3 + 1], src.pos[i * 3 + 2]) : P(src, i));
    for (const f of src.faces) {
      const dst = f.win < 0 && S[f.surf].mat === 'glass-clear' ? glass : out; if (!dst) continue;
      for (let k = 0; k < f.count; k++) { const q = p(src.idx[f.start + k]); dst.push(q[0], q[1], q[2]); }
      if (f.win >= 0 && onWin) { const i = src.idx[f.start], n = N(src, i); onWin([0, 1, 2, 3].map((k) => p(i + k)), I ? xfDir(I, ...n) : n, W[f.win]); }
    }
  };
  add(m, null); for (const I of flatInstances(m)) add(I.mod.mesh, I);
  return out;
}
