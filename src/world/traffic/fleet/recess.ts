/**
 * Modelled recesses for the near level. Openings recorded from the painted lamps and grilles are
 * cut out of the shell in the shader and backed by real walls, floors, slats and lamp units.
 */
import { fillet, polyD, type Chan, type View } from './atlas';
import type { Hull } from './hull';
import { M, mix, norm, type Mesh, type V2, type V3 } from './kit';
import { Wrap, type ModelDef, type Views } from './spec';

export interface Opening { end: -1 | 1; kind: 'lamp' | 'grille' | 'vent'; pts: V2[]; guides: V2[][]; proj: [number, number, number][]; blink?: V2[] }

/** Lowest height at which dark front trim becomes an opening. */
export const MAX_CUTS = 6;
/** Bounds of an opening in end coordinates; rear openings are shifted by 10. */
export function cutBox(o: Opening): number[] {
  const us = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]), k = o.end > 0 ? 10 : 0;
  return [Math.min(...us) - 0.01 + k, Math.min(...ys) - 0.01, Math.max(...us) + 0.01 + k, Math.max(...ys) + 0.01 + (o.kind === 'lamp' ? 10 : 0)];
}

type Rec = View & { all?: Opening[]; rec?: Opening[]; end?: -1 | 1; grille?: number[] };

function recorder(end: -1 | 1, rec: Opening[], grille?: number[], all?: Opening[]): View {
  const r: any = { cur: 'dark', op: 'add', rec, end, grille, all };
  const self = () => r;
  r.on = (c: Chan, op = 'add') => { r.cur = c; r.op = op; return r; };
  for (const k of ['rect', 'ring', 'circle', 'line', 'outline', 'sdf', 'poly']) r[k] = self;
  return r;
}
const nop = () => { const r: any = {}; for (const k of ['on', 'rect', 'ring', 'circle', 'line', 'outline', 'sdf', 'poly']) r[k] = () => r; return r as View; };

export function record(fn: (v: Views) => void, grille?: number[], all?: Opening[]): Opening[] {
  const rec: Opening[] = [], n = nop();
  fn({ side: n, left: n, top: n, both: () => {}, front: recorder(-1, rec, grille, all), rear: recorder(1, rec, undefined, all), fu: (d) => d });
  return rec;
}

/** Deeply concave outlines stay painted, since a fanned floor would not fill them. */
function solid(p: V2[]) {
  let a = 0; for (let i = 0; i < p.length; i++) { const u = p[i], v = p[(i + 1) % p.length]; a += u[0] * v[1] - v[0] * u[1]; }
  const us = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const cu = us.reduce((x, y) => x + y) / p.length, cy = ys.reduce((x, y) => x + y) / p.length;
  const box = (Math.max(...us) - Math.min(...us)) * (Math.max(...ys) - Math.min(...ys));
  return polyD(p, cu, cy) < 0 && (Math.abs(a) / 2 / box > 0.45 || Math.max(...ys) - Math.min(...ys) < 0.2);
}
export function noteLamp(v: View, shape: V2[], r: number, guides: V2[][], proj: [number, number, number][], blink?: V2[]) {
  const q = v as Rec;
  q.all?.push({ end: q.end!, kind: 'lamp', pts: shape, guides, proj, blink });
  if (q.rec && q.rec.length < MAX_CUTS && solid(shape)) q.rec.push({ end: q.end!, kind: 'lamp', pts: r > 0 ? fillet(shape, r, 3) : shape, guides, proj });
  return !!q.rec;
}
export function noteDark(v: View, shape: V2[], r: number) {
  const q = v as Rec;
  if (!q.rec) return false;
  if (q.end !== -1) return true;
  const ys = shape.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo < 0.24 || hi - lo < 0.075 || q.rec.length >= MAX_CUTS) return true;
  const g = q.grille, cu = shape.reduce((a, p) => a + p[0], 0) / shape.length, cy = (lo + hi) / 2;
  const inside = !!g && cu < g[2] && cy > g[1] && cy < g[3];
  q.rec.push({ end: -1, kind: inside ? 'grille' : 'vent', pts: fillet(shape, r, 3), guides: [], proj: [] });
  return true;
}

/** Surface point under an end-view coordinate. */
function mapper(h: Hull, wrapR: number) {
  const w = new Wrap(h.o.L, h.o.W / 2, wrapR);
  return (end: number, u: number, y: number): { p: V3; n: V3 } => {
    u = Math.max(0, u);
    let ox: number, od: number, dx: number, dd: number;
    if (u <= w.cx) { ox = u; od = w.r; dx = 0; dd = -1; }
    else if (u <= w.cx + w.arc) { const a = (u - w.cx) / w.r; ox = w.cx; od = w.r; dx = Math.sin(a); dd = -Math.cos(a); }
    else { ox = w.cx; od = u + w.off; dx = 1; dd = 0; }
    od += h.rake(y, end);
    const z = end < 0 ? h.zf + od : h.zr - od, dz = end < 0 ? dd : -dd;
    const f = h.tub;
    // march outward from the core, then bisect
    let a = 0, b = 0.05;
    if (f(ox, y, z) > 0) {
      // core outside the solid at this height: search along the ray from outside in
      let t = 1.2; while (t > 0 && f(ox + dx * t, y, z + dz * t) > 0) t -= 0.02;
      a = Math.max(0, t); b = a + 0.02;
    } else while (b < 1.6 && f(ox + dx * b, y, z + dz * b) < 0) { a = b; b += 0.05; }
    for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (f(ox + dx * m, y, z + dz * m) < 0) a = m; else b = m; }
    const p: V3 = [ox + dx * a, y, z + dz * a];
    return { p, n: h.grad(p[0], p[1], p[2], f, 0.03) };
  };
}

function resample(pts: V2[], step: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(l / step));
    for (let k = 0; k < n; k++) out.push([mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)]);
  }
  return out.filter((p, i) => { const q = out[(i + out.length - 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > step * 0.3; });
}

/** Horizontal extent of a polygon at height y. */
function span(pts: V2[], y: number): [number, number] | null {
  let lo = 1e9, hi = -1e9;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j], b = pts[i];
    if ((a[1] > y) !== (b[1] > y)) { const x = a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]); lo = Math.min(lo, x); hi = Math.max(hi, x); }
  }
  return hi > lo ? [lo, hi] : null;
}

/** Emits the right half of every opening; mirror with both(). */
export function emitRecesses(m: Mesh, h: Hull, wrapR: number, list: Opening[], style: number) {
  const at = mapper(h, wrapR);
  for (const o of list) {
    const lamp = o.kind === 'lamp', depth = lamp ? 0.035 : o.kind === 'grille' ? 0.07 : 0.05;
    // keep a margin outside the cut so no gap shows at the rim
    const crosses = o.pts.some((p) => p[0] < 0);
    let pts = o.pts.map(([u, y]): V2 => [Math.max(0, u), y]);
    const cu = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    pts = resample(pts, lamp ? 0.09 : 0.11);
    const N = pts.length;
    const grow = (p: V2, k: number): V2 => { const du = p[0] - cu, dy = p[1] - cy, l = Math.hypot(du, dy) || 1; return [crosses && p[0] <= 0.001 ? 0 : Math.max(0, p[0] + (du / l) * k), p[1] + (dy / l) * k]; };
    const S = pts.map((p) => at(o.end, ...grow(p, 0.025)));
    const I = pts.map((p) => at(o.end, ...grow(p, 0.015)));
    const C = at(o.end, cu, cy);
    const push = (s: { p: V3; n: V3 }, d: number): V3 => [Math.max(0, s.p[0] - s.n[0] * d), s.p[1] - s.n[1] * d, s.p[2] - s.n[2] * d];
    const inward = (p: V3): V3 => norm([C.p[0] - p[0], C.p[1] - p[1], C.p[2] - p[2]]);

    // walls
    if (lamp) m.use(o.end < 0 ? M.metal : M.gloss, o.end < 0 ? 0x3c3e42 : 0x3a0606); else m.use(M.solid, 0x141414);
    let base = m.count;
    for (let i = 0; i < N; i++) {
      const a = push(S[i], lamp ? 0.02 : 0.014), b = push(I[i], depth), n = inward(a);
      m.v(...a, ...n, 0, 0, 0.8); m.v(...b, ...n, 0, 0, 0.35);
    }
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      if (crosses && pts[i][0] <= 0.001 && pts[j][0] <= 0.001) continue;
      m.q(base + i * 2, base + j * 2, base + j * 2 + 1, base + i * 2 + 1);
    }
    // floor, shaded with the markings of the surface above it
    m.use(M.skin); m.sink = Math.round(depth * 1000);
    base = m.count;
    const mid = pts.map((p) => at(o.end, mix(cu, p[0], 0.55), mix(cy, p[1], 0.55)));
    const fl = (s: { p: V3; n: V3 }) => { const p = push(s, depth); m.v(...p, ...s.n, 0, 0, lamp ? 0.8 : 0.45); };
    I.forEach(fl); mid.forEach(fl); fl(C);
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; m.q(base + i, base + j, base + N + j, base + N + i); m.tri(base + N + i, base + N + j, base + 2 * N); }
    m.sink = 0;

    const ys = o.pts.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (!lamp) {
      const chrome = o.kind === 'grille' && (style === 3 || style === 4);
      m.use(chrome ? M.chrome : M.gloss, chrome ? 0xffffff : 0x1c1d1f);
      const vertical = o.kind === 'grille' && style === 2;
      const slat = (a: V2, b: V2, t: number, d0: number) => {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.04) return;
        const n = Math.max(1, Math.ceil(len / 0.16)), nu = -(b[1] - a[1]) / len, nv = (b[0] - a[0]) / len;
        const b0 = m.count;
        for (let k = 0; k <= n; k++) {
          const u = mix(a[0], b[0], k / n), y = mix(a[1], b[1], k / n);
          const s1 = at(o.end, u + nu * t, y + nv * t), s2 = at(o.end, u - nu * t, y - nv * t);
          const e: V3 = norm([s1.p[0] - s2.p[0], s1.p[1] - s2.p[1], s1.p[2] - s2.p[2]]);
          const f1 = push(s1, d0), f2 = push(s2, d0), k1 = push(s1, depth);
          m.v(...k1, ...e, 0, 0, 0.4); m.v(...f1, ...norm([e[0] + s1.n[0], e[1] + s1.n[1], e[2] + s1.n[2]]), 0, 0, 1);
          m.v(...f2, ...norm([s2.n[0] - e[0], s2.n[1] - e[1], s2.n[2] - e[2]]), 0, 0, 1);
        }
        for (let k = 0; k < n; k++) { const i = b0 + k * 3; m.q(i, i + 3, i + 4, i + 1); m.q(i + 1, i + 4, i + 5, i + 2); }
      };
      if (vertical) {
        const sp = span(o.pts, cy);
        if (sp) for (let u = Math.max(0.03, sp[0] + 0.05); u < sp[1] - 0.03; u += 0.07) {
          const tr = span(o.pts.map(([a, b]): V2 => [b, a]), u);
          if (tr) slat([u, tr[0]], [u, tr[1]], 0.008, 0.02);
        }
      } else {
        const gap = o.kind === 'vent' ? 0.06 : style === 4 ? 0.065 : 0.05, n = Math.max(1, Math.min(5, Math.floor((y1 - y0) / gap)));
        for (let k = 0; k < n; k++) {
          const y = mix(y0, y1, (k + 0.5) / n), sp = span(o.pts, y);
          if (sp) slat([Math.max(0, sp[0]), y], [sp[1], y], chrome ? 0.011 : 0.008, 0.022);
        }
      }
    } else {
      // lamp units standing inside the housing
      const units = o.proj.length ? o.proj : o.end < 0 && polyD(o.pts, cu, cy) < -0.025 ? [[cu, cy, 0.022] as [number, number, number]] : [];
      for (const [u, y, r] of units) {
        const s = at(o.end, u, y);
        m.use(M.chrome); m.tube([push(s, depth), push(s, depth * 0.45)], [r * 1.5, r * 1.25], 12);
        m.use(M.lens);
        const t1 = norm([s.n[2], 0, -s.n[0]]), t2: V3 = [s.n[1] * t1[2] - s.n[2] * t1[1], s.n[2] * t1[0] - s.n[0] * t1[2], s.n[0] * t1[1] - s.n[1] * t1[0]];
        const cc = push(s, depth * 0.3), ci = m.v(...cc, ...s.n, 0, 0);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2, x = Math.cos(a), yy = Math.sin(a), R = r * 1.25, e = push(s, depth * 0.45);
          m.v(e[0] + (t1[0] * x + t2[0] * yy) * R, e[1] + (t1[1] * x + t2[1] * yy) * R, e[2] + (t1[2] * x + t2[2] * yy) * R, ...s.n, x, yy);
        }
        for (let k = 0; k < 12; k++) m.tri(ci, ci + 1 + k, ci + 1 + ((k + 1) % 12));
      }
      for (const g of o.guides) {
        if (g.length > 8) continue;
        m.use(o.end < 0 ? M.guide : M.tail);
        m.tube(g.map(([u, y]) => push(at(o.end, u, y), depth * 0.6)), o.end < 0 ? 0.01 : 0.006, 3);
      }
    }
  }
}

/** Where the light of one end's right lamp sits. */
interface LampSpot { p: V3; u: number; y: number; ru: number; ry: number }

/**
 * Centroid of the lit lens of the right lamp of one end, measured on the body itself and weighted
 * toward the part that faces along the road. `zone` is the brake cell of a tail lamp.
 */
function lampCentre(h: Hull, wrapR: number, list: Opening[], end: number, zone?: number[]): LampSpot | null {
  const at = mapper(h, wrapR);
  const lamps = list.filter((o) => o.kind === 'lamp' && o.end === end);
  const measure = (zoned: boolean) => {
    const pts: { p: V3; u: number; y: number; w: number }[] = [];
    for (const o of lamps) {
      const us = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]);
      const u0 = Math.max(0.35, Math.min(...us)), u1 = Math.max(...us), y0 = Math.min(...ys), y1 = Math.max(...ys);
      for (let u = u0 + 0.015; u < u1; u += 0.03) for (let y = y0 + 0.0075; y < y1; y += 0.015) {
        const d = -polyD(o.pts, u, y);
        if (d <= 0 || (o.blink && polyD(o.blink, u, y) < 0.015)) continue;
        let w = 0.4 + Math.min(1, d / 0.03);
        if (zone && zoned) {
          // near the brake cell, but free to settle on the part seen from behind
          const tall = zone[2] < 0, off = Math.abs((tall ? y : u) - zone[1]) / Math.max(Math.abs(zone[2]), 0.12);
          if (off > (tall ? 1.5 : 4)) continue;
          w *= Math.exp(-off * off * (tall ? 0.8 : 0.3));
        }
        if (end < 0) for (const [pu, py] of o.proj) w += 2 * Math.max(0, 1 - Math.hypot(u - pu, y - py) / 0.08);
        const s = at(end, u, y);
        const face = Math.max(0, s.n[2] * end);
        w *= 0.01 + face ** 4;
        // keep clear of the silhouette
        if (end > 0) w *= 1 - 0.97 * Math.min(1, Math.max(0, (s.p[0] / (h.o.W / 2) - 0.78) / 0.1));
        pts.push({ p: s.p, u, y, w });
      }
    }
    return pts;
  };
  let pts = measure(true);
  if (!pts.length) pts = measure(false);
  if (!pts.length) return null;
  let W = 0; const m = [0, 0, 0, 0, 0];
  for (const q of pts) { W += q.w; [q.p[0], q.p[1], q.p[2], q.u, q.y].forEach((v, i) => (m[i] += v * q.w)); }
  for (let i = 0; i < 5; i++) m[i] /= W;
  let su = 0, sy = 0;
  for (const q of pts) { su += q.w * (q.u - m[3]) ** 2; sy += q.w * (q.y - m[4]) ** 2; }
  const ru = Math.max(0.05, Math.sqrt(su / W) * 1.3), ry = Math.max(0.03, Math.sqrt(sy / W) * 1.3);
  // settle on the densest lit spot, clear of any indicator set into the lens
  const a = Math.min(0.12, Math.max(0.08, ru)), b = Math.min(0.08, Math.max(0.04, ry));
  let top = pts[0], most = -1;
  for (const q of pts) {
    let sum = 0;
    for (const o of pts) sum += o.w * Math.exp(-(((o.u - q.u) / a) ** 2) - ((o.y - q.y) / b) ** 2);
    if (sum > most) { most = sum; top = q; }
  }
  return { p: top.p, u: top.u, y: top.y, ru, ry };
}

/** Head and tail lamp centres for the base and alternate markings of a model. */
export function lampCentres(def: ModelDef): [[V3, V3], [V3, V3]] | undefined {
  const h = def.hull, ly = def.lampY ?? [0.75, 0.95], x = def.W * 0.4;
  if (!h || !def.paint) return undefined;
  const r = def.wrapR ?? 0.45;
  def.lampCore = [];
  const of = (fn: (v: Views) => void, zone?: number[]): [V3, V3] => {
    const all: Opening[] = [];
    record(fn, undefined, all);
    const a = lampCentre(h, r, all, -1), b = lampCentre(h, r, all, 1, zone);
    def.lampCore!.push(a ? [a.u, a.y, a.ru, a.ry] : [0, 0, 1, 1], b ? [b.u, b.y, b.ru, b.ry] : [0, 0, 1, 1]);
    return [a?.p ?? [x, ly[0], h.zf + 0.1], b?.p ?? [x, ly[1], h.zr - 0.1]];
  };
  const a = of(def.paint, def.tailZone);
  const b = def.alt ? of(def.alt.lamps, def.alt.tailZone ?? def.tailZone) : a;
  if (!def.alt) def.lampCore.push(...def.lampCore);
  return [a, b];
}
