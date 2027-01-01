// Large-scale articulation for towers: channels, sky breaks, loggias, projecting volumes, frames and braces.
import { Rng, clamp, mixHex, pointInPoly, rayRing, shadeHex } from '../../core/geom';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameOf, subFrame } from '../../core/sink';
import type { Frame, Surf } from '../../core/sink';
import type { Edge, Hex, Material, Vec2 } from '../../core/types';
import { GREEN, SHELL, SLAB, fwall } from './common';
import type { T } from './common';
import { showFaces } from './form';
import { bevPr, nearRelief, post, postEnd, rail, strut } from './relief';
import type { Hole, RFace } from './relief';
import { signed } from './signs';
import { recessDetail } from './detail';
import { panels } from './finish';
import { bed } from './planting';
import { closeOnly } from '../../core/detail';

export type Mass = 'channel' | 'oriel' | 'stack' | 'portal' | 'piers' | 'core' | 'edges' | 'loggia' | 'bite' | 'ledge' | 'none';

export const cladMat = (t: T): Material => (t.cladding === 'metal' ? 'paint' : t.cladding);
export const cladCol = (t: T): Hex => t.ch?.clad ?? (t.p.mat === 'glass' ? t.p.trim : mixHex(t.p.wall, t.p.trim, 0.5));
/** Cladding surface of this tower's massing. */
export const cladSurf = (t: T, k = 1, ao = 1): Surf => {
  const c = k === 1 ? cladCol(t) : shadeHex(cladCol(t), k);
  if (!t.ch) return { mat: cladMat(t), color: c, ao };
  // stone keeps its panel joints and takes only grain from the scan
  const sc = t.ch.cladScan;
  if (sc === 'limestone' || sc === 'granite') return { mat: sc === 'limestone' ? 'stone' : 'granite', color: c, ao };
  // broad architectural cladding is coated metal, closer to satin paint than to bare aluminium
  return sc === 'aluminium' || sc === 'bronze' || sc === 'steel-dark' ? { mat: 'paint', color: c, ao } : { scan: sc, color: c, ao };
};
export const P2 = (e: Edge, s: number, d: number): Vec2 => [e.a[0] + e.t[0] * s + e.n[0] * d, e.a[1] + e.t[1] * s + e.n[1] * d];
export const grid = (t: T, e: Edge) => { const n = Math.max(1, Math.round(e.len / t.p.bay)); return { n, w: e.len / n }; };
const snap = (t: T, y: number) => t.v0 + Math.round((y - t.v0) / t.floor) * t.floor;
const floorAt = (t: T, y: number) => Math.ceil((y - t.v0) / t.floor - 1e-3);
const Y = (t: T, i: number) => t.v0 + i * t.floor;

const usable = (t: T, y0: number, y1: number) => (t.hero || (!!t.ch && t.part.top > 60 && t.part.area > 400)) && y1 - y0 > t.floor * 7 && t.part.obb.hv > 6.5 && !t.part.holes.length;
/** Lowest exposed height on an edge. */
const foot = (t: T, e: Edge, y0: number) => Math.max(y0, t.ctx.b.groundY + e.ctx.abut);
/** Highest point massing may reach, leaving room for crown signs. */
const head = (t: T, y1: number) => (signed(t) ? y1 - 8 : y1);
const faces = (t: T, y0: number, y1: number, n: number, min = 16) => showFaces(t, 8).filter((e) => e.len >= min && !e.curved && y1 - foot(t, e, y0) > t.floor * 7).slice(0, n);
const clash = (hs: (Hole & { e: number })[], e: number, q: Hole) => hs.some((m) => m.e === e && m.s0 < q.s1 + 2 && m.s1 > q.s0 - 2 && m.h0 < q.h1 + 2 && m.h1 > q.h0 - 2);
/** Depth available behind a span. */
function room(t: T, e: Edge, s0: number, s1: number, want: number) {
  let free = Infinity;
  for (const s of [s0 + 0.3, (s0 + s1) / 2, s1 - 0.3]) { const q = P2(e, s, -0.05); free = Math.min(free, rayRing(q[0], q[1], -e.n[0], -e.n[1], t.part.poly)); }
  const d = Math.min(want, free * 0.3);
  return d >= 1.5 && [s0, s1].every((s) => { const a = P2(e, s, -d - 0.5); return pointInPoly(a[0], a[1], t.part.poly); }) ? d : 0;
}

export interface Channel extends Hole { e: number; depth: number; open: number; channel: true; kind: 'slot' | 'break' | 'loggia' }

/** Recessed slots, colonnaded sky breaks and stacked loggias. */
export function channels(t: T, y0: number, y1: number, taken: (Hole & { e: number })[]): Channel[] {
  const out: Channel[] = [], m = t.form.mass;
  if (!usable(t, y0, y1)) return out;
  const top = head(t, y1), r = new Rng(t.seed + 401), busy = () => [...taken, ...out];
  const add = (e: Edge, q: Hole, want: number, kind: Channel['kind']) => {
    if (q.h0 < foot(t, e, y0) + 1 || q.h1 > top - 1 || clash(busy(), e.i, q)) return;
    const depth = room(t, e, q.s0, q.s1, want); if (depth) out.push({ ...q, e: e.i, depth, open: 0, channel: true, kind });
  };
  for (const [h, n] of t.ch?.breaks ?? []) {
    const h0 = snap(t, t.ctx.b.groundY + h);
    for (const e of t.part.edges) if (e.len >= 12 && !e.curved) { const { w } = grid(t, e), i = Math.min(w, 3); add(e, { s0: i, s1: e.len - i, h0, h1: h0 + n * t.floor }, 4.5, 'break'); }
  }
  if (m === 'channel') {
    const pos = r.pick([0.33, 0.5, 0.66]), depth = r.range(2.4, 3.8), a = r.int(1, 2), b = r.int(1, 2), twin = r.chance(0.25);
    for (const e of faces(t, y0, top, 3)) {
      const { n, w } = grid(t, e), k = clamp(Math.round((e.len * 0.14) / w), 1, 4); if (n < k + 4) continue;
      const h0 = Y(t, floorAt(t, foot(t, e, y0)) + a), h1 = Y(t, Math.floor((top - t.v0) / t.floor) - b);
      for (const u of twin && e.len > 36 ? [0.3, 0.7] : [pos]) { const i = clamp(Math.round(n * u - k / 2), 2, n - k - 2); add(e, { s0: i * w, s1: (i + k) * w, h0, h1 }, depth, 'slot'); }
    }
  } else if (m === 'loggia') {
    const step = r.int(5, 7), share = r.range(0.3, 0.45);
    for (const e of faces(t, y0, top, 2, 20)) {
      const { n, w } = grid(t, e), k = clamp(Math.round(n * share), 2, n - 2);
      let j = 0;
      for (let i = floorAt(t, foot(t, e, y0)) + 2; Y(t, i + 2) < top - t.floor && j < 6; i += step, j++) { const s = j % 2 ? n - 1 - k : 1; add(e, { s0: s * w, s1: (s + k) * w, h0: Y(t, i), h1: Y(t, i + 2) }, 3.2, 'loggia'); }
    }
  }
  return out;
}

export function drawChannel(t: T, e: Edge, q: Channel) {
  const { g, lod } = t, f = frameOf(e, q.h0), H = q.h1 - q.h0, W = q.s1 - q.s0, d = -q.depth, P = (s: number, h: number, k: number) => at(f, s, h, k);
  const k = (Math.max(1, Math.round(W / t.p.bay)) * t.p.bay) / W, uv: [number, number, number] = [-q.s0 * k, q.h0 - t.v0, k];
  const open = q.kind !== 'slot', lining = t.ch?.lining ?? '#8a8478';
  if (open) g.surf({ mat: 'timber', color: lining, glow: 0.2 }); else g.surf(cladSurf(t, 0.8));
  g.quad(P(q.s0, 0, 0), P(q.s0, 0, d), P(q.s0, H, d), P(q.s0, H, 0), [0.9, 0.55, 0.55, 0.9]);
  g.quad(P(q.s1, 0, d), P(q.s1, 0, 0), P(q.s1, H, 0), P(q.s1, H, d), [0.55, 0.9, 0.9, 0.55]);
  if (open) g.surf({ mat: 'timber', color: lining, glow: 0.45 });
  g.quad(P(q.s0, H, d), P(q.s1, H, d), P(q.s1, H, 0), P(q.s0, H, 0), [0.45, 0.45, 0.7, 0.7]);
  g.surf('paving', '#8a847c'); g.quad(P(q.s0, 0, 0), P(q.s1, 0, 0), P(q.s1, 0, d), P(q.s0, 0, d), [0.95, 0.95, 0.6, 0.6]);
  g.facade(t.dark); g.rect(f, q.s0, 0, q.s1, H, d, uv, 0.6, 0.7);
  if (open) {
    const n = Math.max(1, Math.round(W / 9)), w = W / n;
    g.surf({ scan: 'paint', color: mixHex(cladCol(t), '#d8d8d4', 0.5) });
    if (q.kind === 'break') for (let i = 1; i < n; i++) {
      const s = q.s0 + i * w;
      if (t.ch?.vee) { strut(g, f, s, 0, s - w * 0.3, H, 0.5, -0.9, 0.5); strut(g, f, s, 0, s + w * 0.3, H, 0.5, -0.9, 0.5); }
      else g.box(f, s - 0.5, 0, -1.4, s + 0.5, H, -0.4, lod ? F_FRONT : SHELL | F_BACK, 1);
    }
    g.surf(cladSurf(t)); g.box(f, q.s0, H - 0.8, -1.5, q.s1, H, 0, lod ? F_FRONT : SLAB);
    g.box(f, q.s0, 0, -0.4, q.s1, 0.9, 0, lod ? F_FRONT : SLAB);
    g.surf('foliage', GREEN[(t.seed + e.i) % 4], 0.9);
    if (lod) g.rect(f, q.s0 + 0.3, 0.9, q.s1 - 0.3, 2.2, -0.8);
    else {
      bed(g, f, q.s0 + 0.3, q.s1 - 0.3, 0.6, -1.3, new Rng(t.seed + e.i + Math.round(q.h0) + 1), 1.1, 5);
      g.light('#ffe6c8', 2); for (let s = q.s0 + 1; s < q.s1 - 0.5; s += 2.5) { g.box(f, s - 0.15, H - 0.05, d * 0.55, s + 0.15, H, d * 0.55 + 0.3, F_BOTTOM, 1); g.rect(f, s - 0.1, 0.6, s + 0.1, 0.72, 0.02); }
      if (t.high) recessDetail(t, f, q.s0, q.s1, H, d, lining, true, new Rng(t.seed + e.i + Math.round(q.h0)));
    }
    return;
  }
  if (lod) return;
  g.surf('paint', shadeHex(t.p.frame, 0.8));
  for (let h = t.floor; h < H - 1; h += t.floor) g.box(f, q.s0, h - 0.08, d, q.s1, h + 0.08, d + 0.25, SLAB);
  g.surf(cladSurf(t));
  if ((t.seed >>> 5) % 2) for (let h = t.floor * 8; h < H - t.floor * 3; h += t.floor * 8) g.box(f, q.s0, h - 0.5, d, q.s1, h + 0.5, -0.4, SLAB);
  // lips framing the slot
  for (const s of [q.s0 - 0.4, q.s1]) { post(g, f, -0.4, H + 0.4, bevPr(s, s + 0.4, 0.4)); postEnd(g, f, s, s + 0.4, -0.4, 0.4, false); postEnd(g, f, s, s + 0.4, H + 0.4, 0.4, true); }
}

export interface Vol extends Hole { e: Edge; d: number; solid?: boolean }

/** Projecting volumes, in absolute heights. */
export function volumes(t: T, y0: number, y1: number, taken: (Hole & { e: number })[]): Vol[] {
  const m = t.form.mass; if ((m !== 'oriel' && m !== 'stack' && m !== 'core' && m !== 'ledge') || !usable(t, y0, y1)) return [];
  const top = head(t, y1), r = new Rng(t.seed + 402), out: Vol[] = [], d = r.range(1.4, 2.4), share = r.range(0.4, 0.6), side = r.int(0, 2), a0 = r.int(1, 3), b0 = r.int(1, 3), per = r.int(6, 10);
  for (const e of faces(t, y0, top, m === 'core' ? 2 : 3)) {
    const lo = floorAt(t, foot(t, e, y0)) + a0, hi = Math.floor((top - t.v0) / t.floor) - b0;
    const { n, w } = grid(t, e); if (n < 5) continue;
    const k = m === 'core' ? clamp(Math.round(5 / w), 1, 3) : clamp(Math.round(n * share), 2, n - 2);
    const at2 = (s: number) => (s === 0 ? 1 : s === 1 ? n - 1 - k : Math.floor((n - k) / 2));
    const add = (i: number, a: number, b: number, dd: number) => { const q = { s0: i * w, s1: (i + k) * w, h0: Y(t, a), h1: Y(t, b) }; if (b - a >= 3 && !clash(taken, e.i, q)) out.push({ ...q, e, d: dd, solid: m === 'core' }); };
    if (m === 'ledge') {
      // one deep cantilevered block wrapping most of the face
      const nF = clamp(Math.round((hi - lo) * 0.3), 3, 8), s = lo + Math.round((hi - lo - nF) * r.range(0.35, 0.8)), q = { s0: w, s1: (n - 1) * w, h0: Y(t, s), h1: Y(t, s + nF) };
      if (!clash(taken, e.i, q)) out.push({ ...q, e, d: 3 });
      break;
    }
    if (m === 'core') add(at2(side), lo - a0, Math.floor((top - t.v0) / t.floor), 0.6);
    else if (m === 'oriel') add(at2(side), lo, hi, d);
    else { const blocks = clamp(Math.round((hi - lo) / per), 2, 4); for (let b = 0; b < blocks; b++) add(at2((b + side) % 2), lo + Math.round(((hi - lo) * b) / blocks), lo + Math.round(((hi - lo) * (b + 1)) / blocks) - (b < blocks - 1 ? 1 : 0), d * (b % 2 ? 0.75 : 1)); }
  }
  return out;
}

export function drawVolumes(t: T, vs: Vol[], allow: number) {
  const { g, lod, p } = t;
  let slot = t.side !== t.main && !t.form.ends ? t.side : t.main, bay = slot === t.main ? p.bay : t.sideBay;
  if (vs.length && t.ch && slot === t.main && !vs[0].solid && lod < 2) {
    // projecting boxes read as a separate element
    slot = t.spec(p.mat === 'glass' ? { pattern: 'mullion', win: [0.98, 0.9], glassSpandrel: true, frame: cladCol(t), reflect: (t.base.reflect ?? 1) * 1.1, structure: 0, strips: 0, frit: 0 } : { pattern: 'ribbon', win: [0.98, 0.7], sill: 0.15, wall: cladCol(t), trim: cladCol(t), group: 1, structure: 0 });
    bay = p.bay;
  }
  for (const v of vs) {
    const f = frameOf(v.e, v.h0), H = v.h1 - v.h0, W = v.s1 - v.s0, front = subFrame(f, v.s0, 0, v.d, W), off = 900 + v.e.i * 120;
    g.surf(cladSurf(t));
    if (v.solid) {
      g.box(f, v.s0, 0, 0, v.s1, H, v.d, lod ? SHELL : SHELL | F_TOP | F_BOTTOM, 0.7);
      if (!lod) panelRun(t, front, 0, W, 0, H, 0);
      continue;
    }
    fwall(t, slot, front, bay, W, 0, H, 0, W, off, false);
    g.surf(cladSurf(t));
    g.box(f, v.s0, 0, 0, v.s1, H, v.d, F_LEFT | F_RIGHT | F_TOP | F_BOTTOM, 0.7);
    const c = lod ? 0.5 : 0.4;
    if (lod) { g.rect(front, 0, H - 0.6, W, H, 0.15); g.rect(front, 0, 0, W, 0.6, 0.15); continue; }
    for (const s of [0, W - c]) { post(g, front, 0, H, bevPr(s, s + c, 0.35)); postEnd(g, front, s, s + c, H, 0.35, true); postEnd(g, front, s, s + c, 0, 0.35, false); }
    rail(g, front, c, W - c, bevPr(0, 0.5, 0.33)); rail(g, front, c, W - c, bevPr(H - 0.5, H, 0.33));
    const e: Edge = { ...v.e, len: W };
    nearRelief(t, [{ e, f: front, lo: v.h0 + 0.5, ns: [], fits: true, slot, bay, off }], [], v.h0, v.h1 - 0.5, allow / vs.length, 0, true);
  }
}

/** Panel joints on broad cladding: coarse in the base mesh, finer up close. */
function panelRun(t: T, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number) {
  const g = t.g, c = cladCol(t), tall = h1 - h0 > s1 - s0;
  if (!t.ch || t.ch.cladScan === 'perforated') return;
  panels(g, f, s0, h0, s1, h1, d, c, tall ? 1.5 : 3, tall ? t.floor / 2 : 3, t.seed, 0.04);
  if (t.high && tall && f.y + h0 < t.ctx.b.groundY + 60) closeOnly(t.ctx, () => { g.color(shadeHex(c, 0.65)); for (let h = h0 + t.floor / 4; h < Math.min(h1, t.ctx.b.groundY + 70 - f.y); h += t.floor / 2) g.rect(f, s0, h, s1, h + 0.025, d + 0.02); });
}

/** Deep perimeter frames, edge blades or heavy piers. */
export function drawFrames(t: T, fr: RFace[], y0: number, y1: number) {
  const m = t.form.mass; if ((m !== 'portal' && m !== 'piers' && m !== 'edges') || !usable(t, y0, y1)) return;
  const { g, lod } = t, r = new Rng(t.seed + 403), w = r.range(1.1, 1.8), d = r.range(1.0, 1.6), top = head(t, y1), pitch = t.ch?.pitch ?? r.pick([9, 12, 15]);
  const chosen = new Set(faces(t, y0, top, m === 'portal' ? 4 : 8, 12).map((e) => e.i));
  g.surf(cladSurf(t));
  const col = (fc: RFace, s: number, a: number, b: number, ww: number, dd = d) => {
    if (fc.ns.some((q) => q.s0 < s + ww + 0.5 && q.s1 > s - 0.5 && q.h1 - y0 > a && q.h0 - y0 < b)) return;
    if (lod) g.box(fc.f, s, a, 0, s + ww, b, dd, F_FRONT | F_LEFT | F_RIGHT);
    else { post(g, fc.f, a, b, bevPr(s, s + ww, dd, 0.15)); postEnd(g, fc.f, s, s + ww, a, dd, false); postEnd(g, fc.f, s, s + ww, b, dd, true); panelRun(t, fc.f, s + 0.15, s + ww - 0.15, a, b, dd); g.surf(cladSurf(t)); }
  };
  const bar = (fc: RFace, s0: number, s1: number, a: number, b: number) => {
    if (fc.ns.some((q) => q.h0 - y0 < b && q.h1 - y0 > a && q.s0 < s1 && q.s1 > s0)) return;
    if (lod) g.box(fc.f, s0, a, 0, s1, b, d, F_FRONT | F_BOTTOM); else { rail(g, fc.f, s0, s1, bevPr(a, b, d - 0.05, 0.15)); panelRun(t, fc.f, s0, s1, a + 0.15, b - 0.15, d - 0.05); g.surf(cladSurf(t)); }
  };
  for (const fc of fr) {
    if (!chosen.has(fc.e.i)) continue;
    const L = fc.e.len, base = fc.lo - y0, a = Math.max(base, snap(t, fc.lo + t.floor * 1.5) - y0), b = top - y0;
    if (b - a < 20) continue;
    if (m === 'portal') {
      col(fc, 0.3, a, b, w); col(fc, L - 0.3 - w, a, b, w);
      bar(fc, 0.3 + w, L - 0.3 - w, a, a + w); bar(fc, 0.3 + w, L - 0.3 - w, b - w, b);
      if (b - a > 90) { const h = snap(t, y0 + (a + b) / 2) - y0; bar(fc, 0.3 + w, L - 0.3 - w, h - w / 2, h + w / 2); }
    } else if (m === 'edges') {
      const ww = clamp(L * 0.06, 1.2, 2.6);
      col(fc, 0, base, b, ww, d * 0.8); col(fc, L - ww, base, b, ww, d * 0.8);
      if ((t.seed >>> 6) % 2) bar(fc, ww, L - ww, b - 1.2, b);
    } else {
      const { n, w: bw } = grid(t, fc.e), every = Math.max(1, Math.round(pitch / bw)), cnt = Math.max(2, Math.round(n / every));
      for (let i = 1; i < cnt; i++) col(fc, Math.round((i * n) / cnt) * bw - w * 0.4, base, b, w * 0.8, d * 0.7);
    }
  }
}

/** Diagonal braces and climbing plants laid over the facade. */
export function drawSkin(t: T, fr: RFace[], y0: number, y1: number) {
  const ch = t.ch; if (!ch || (!ch.brace && !ch.vines) || y1 - y0 < 30) return;
  const { g, lod } = t, r = new Rng(t.seed + 404 + t.part.index);
  for (const fc of fr) {
    const L = fc.e.len, a = fc.lo - y0 + 2, b = y1 - y0 - 2; if (b - a < 20) continue;
    if (ch.brace && L >= 14) {
      g.surf('metal', ch.brace);
      const n = Math.max(1, Math.round((b - a) / 34)), h = (b - a) / n;
      for (let i = 0; i < n; i++) { const u = a + i * h, flip = i % 2 === 1; strut(g, fc.f, flip ? L - 1 : 1, u, flip ? 1 : L - 1, u + h, lod ? 0.7 : 0.45, 0.9, lod ? 0 : 0.5); }
    }
    if (ch.vines && L >= 1) climbers(t, fc.f, fc.e.s0, a, b, 0.6, r, (s, h0, h1) => fc.ns.some((q) => q.s0 < s + 0.5 && q.s1 > s - 0.5 && q.h0 - y0 < h1 && q.h1 - y0 > h0));
  }
}

/** Climbers on a mesh screen: narrow tapered strands, denser in loose drifts, with the screen showing between. */
export function climbers(t: T, f: Frame, u0: number, a: number, b: number, d: number, r: Rng, skip?: (s: number, h0: number, h1: number) => boolean) {
  const { g, lod } = t, cols = Math.max(1, Math.round(f.len / (lod ? 2.6 : 1.1))), cw = f.len / cols, sh = lod ? 9 : 5;
  g.surf({ mat: 'foliage', color: VINE[0], ao: 0.95 });
  for (let i = 0; i < cols; i++) {
    const s = (i + 0.5) * cw, u = u0 + s;
    for (let h = a + r.range(0, sh * 0.6); h < b - 2; h += sh) {
      const v = Math.sin(h * 0.09 + u * 0.13) + Math.sin(h * 0.23 - u * 0.31 + 1.3) * 0.6 + r.range(-0.8, 0.8);
      if (v < 0.1) continue;
      const h1 = Math.min(b, h + sh * r.range(0.7, 1.6)), w = cw * (lod ? 0.45 : r.range(0.35, 0.6)), m = h + (h1 - h) * 0.35;
      if (skip?.(s, h, h1)) continue;
      g.color(VINE[r.int(0, VINE.length - 1)]);
      const dd = d + (i % 2) * 0.06;
      g.quad(at(f, s - w * 0.3, h, dd), at(f, s + w, m, dd), at(f, s + w * 0.2, h1, dd), at(f, s - w, m, dd), [0.85, 1, 1, 0.95]);
    }
  }
}
export const VINE = ['#3c4e26', '#46582a', '#34462a', '#52602e', '#3e522c'];

/** Top of the articulated base zone on a tower standing on the ground, or y0 when there is none. */
export function baseTop(t: T, y0: number, y1: number) {
  if (!t.form.skirt || !t.part.onGround || y1 - y0 < 30 || t.part.area < 300) return y0;
  return t.v0 + Math.ceil((y0 - t.v0) / t.floor - 0.1 + t.form.skirt) * t.floor;
}
