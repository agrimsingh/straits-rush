// A roadside edge on the kit's barrier line: painted kerb stones, a drain cover and a granite parapet
// with a handrail, with a footway and planting behind.
import * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import { detectCorners } from '../../../trackside/ctx';
import { offerEdge, type EdgeRun } from '../../../trackside/it/duskverges/hook';
import type { Layout } from '../../../trackside/street/layout';
import type { Trackside } from '../../../trackside/types';
import { lineOf, registry, trunksNear, type ResolvedPlant, type XYZ } from '../../../vegetation/core/api';
import { photoLayer, type PhotoBuilt, type PhotoContext, type Rect, type Stretch } from '../core/api';

class Soup {
  /** Lifts the normals of upright faces so they take more of the sky. */
  lift = 0;
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, k = 1) {
    if (this.lift && ny < 0.9) { ny += this.lift; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.uv.push(u, w); this.col.push(k, k, k);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.quad(a, b, c, c); this.idx.splice(-3, 3); }
  quad(a: number, b: number, c: number, d: number) {
    const P = this.pos, N = this.nrm, i = a * 3, j = b * 3, k = c * 3;
    const ux = P[j]! - P[i]!, uy = P[j + 1]! - P[i + 1]!, uz = P[j + 2]! - P[i + 2]!, vx = P[k]! - P[i]!, vy = P[k + 1]! - P[i + 1]!, vz = P[k + 2]! - P[i + 2]!;
    const f = (uy * vz - uz * vy) * N[i]! + (uz * vx - ux * vz) * N[i + 1]! + (ux * vy - uy * vx) * N[i + 2]!;
    if (f < 0) this.idx.push(a, c, b, a, d, c); else this.idx.push(a, b, c, a, c, d);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** A station on the barrier line; (ox, oz) points away from the road. */
interface St { s: number; x: number; y: number; z: number; ox: number; oz: number; d: number }
interface Span { side: 1 | -1; pts: { s: number; d: number; y: number }[]; s0: number; s1: number }

/** The kit's barriers along the main route, joined end to end and clipped to the stretch. */
function spansOf(t: Track, ts: Trackside, S: Stretch): Span[] {
  const raw: Span[] = [];
  for (const b of ts.edgeCover?.barriers ?? []) {
    if (b.kind === 'foam' || b.points.length < 2) continue;
    let pts: Span['pts'] = [], side: 1 | -1 = 1, len = 0;
    const flush = () => {
      if (pts.length > 1) {
        if (pts[0]!.s > pts[pts.length - 1]!.s) pts.reverse();
        const s0 = pts[0]!.s, s1 = pts[pts.length - 1]!.s;
        if (s1 - s0 > len * 0.8 && s1 > S.s0 && s0 < S.s1) raw.push({ side, pts, s0, s1 });
      }
      pts = []; len = 0;
    };
    let prev: number[] | null = null;
    for (const p of b.points) {
      const l = t.locateOn(0, p[0], p[1], p[2]), d = Math.abs(l.offset);
      if (l.s < S.s0 - 30 || l.s > S.s1 + 30 || d - l.halfWidth > 3.5 || Math.abs(p[1] - l.y) > 1.5) { flush(); prev = null; continue; }
      side = l.offset > 0 ? 1 : -1;
      if (prev) len += Math.hypot(p[0] - prev[0]!, p[2] - prev[2]!);
      prev = p; pts.push({ s: l.s, d, y: p[1] - l.y });
    }
    flush();
  }
  raw.sort((a, b) => a.side - b.side || a.s0 - b.s0);
  const out: Span[] = [];
  for (const r of raw) {
    const l = out[out.length - 1];
    if (l && l.side === r.side && r.s0 - l.s1 < 2) { l.pts.push(...r.pts.filter((p) => p.s > l.s1 + 0.05)); l.s1 = Math.max(l.s1, r.s1); }
    else out.push(r);
  }
  // Leave out the ends that swing away from the route into a branch.
  const trim = (r: Span): Span => {
    const ds = r.pts.map((p) => p.d).sort((a, b) => a - b), lim = ds[ds.length >> 1]! + 0.6;
    let i = 0, j = r.pts.length - 1;
    while (i < j && r.pts[i]!.d > lim) i++;
    while (j > i && r.pts[j]!.d > lim) j--;
    return { ...r, s0: Math.max(r.pts[i]!.s, S.s0), s1: Math.min(r.pts[j]!.s, S.s1) };
  };
  return out.map(trim).filter((r) => r.s1 - r.s0 > 4);
}

/** Spans of s where the kit marks the shoulder of a corner on one side, by the kit's own rule. */
function cornerMarks(t: Track, side: 1 | -1): [number, number][] {
  const given = (t.data.corners ?? []).filter((c) => c.path === 0), out: [number, number][] = [];
  for (const c of given.length ? given : detectCorners(t.data.paths[0]!)) {
    if (c.turnDeg < 25 || c.radius > 160) continue;
    const L = c.length || c.s1 - c.s0;
    if (c.dir > 0 === side > 0) out.push([c.apex - Math.max(10, L * 0.4), c.apex + Math.max(10, L * 0.35)]);
    else {
      out.push([c.apex + L * 0.05, c.s1 + Math.min(25, L * 0.5)]);
      if (c.turnDeg > 50 && c.radius < 70) out.push([c.s0 - 6, c.apex + L * 0.3]);
    }
  }
  return out;
}

function station(t: Track, sp: Span, s: number): St {
  const P = sp.pts; let i = 0;
  while (i < P.length - 2 && P[i + 1]!.s < s) i++;
  const a = P[i]!, b = P[i + 1]!, f = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s || 1)));
  const d = a.d + (b.d - a.d) * f, p = t.pointAt(0, s, sp.side * d), q = t.pointAt(0, s, sp.side * (d + 1));
  const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
  return { s, x: p.x, y: p.y + a.y + (b.y - a.y) * f, z: p.z, ox: (q.x - p.x) / l, oz: (q.z - p.z) / l, d };
}
function line(t: Track, sp: Span, a: number, b: number, step = 2): St[] {
  const n = Math.max(1, Math.ceil((b - a) / step));
  return Array.from({ length: n + 1 }, (_, i) => station(t, sp, a + ((b - a) * i) / n));
}

type Prof = [number, number, number?][];
/** Extrude a profile listed from the road side over the top. `uv` maps (fraction along, profile index, metres across). */
function sweep(g: Soup, A: St[], prof: Prof, uv: (f: number, j: number, across: number, a: St) => [number, number]) {
  const s0 = A[0]!.s, L = A[A.length - 1]!.s - s0 || 1;
  let acc = 0;
  for (let j = 0; j + 1 < prof.length; j++) {
    const [o0, h0, k0 = 1] = prof[j]!, [o1, h1, k1 = 1] = prof[j + 1]!;
    const len = Math.hypot(o1 - o0, h1 - h0) || 1, no = -(h1 - h0) / len, ny = (o1 - o0) / len;
    let prev = -1;
    for (const a of A) {
      const f = (a.s - s0) / L, [u0, v0] = uv(f, j, acc, a), [u1, v1] = uv(f, j + 1, acc + len, a);
      const b = g.v(a.x + a.ox * o0, a.y + h0, a.z + a.oz * o0, a.ox * no, ny, a.oz * no, u0, v0, k0);
      g.v(a.x + a.ox * o1, a.y + h1, a.z + a.oz * o1, a.ox * no, ny, a.oz * no, u1, v1, k1);
      if (prev >= 0) g.quad(prev, prev + 1, b + 1, b);
      prev = b;
    }
    acc += len;
  }
}
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;


interface Spec {
  tex: string; kerb: Rect[]; gutter: Rect; wall: Rect; slabs: string; soil: string;
  faces: string; cells: Record<string, Rect[]>;
  /** Height of the solid barrier and of the handrail above it (0 for none). */
  height: number; rail: number;
  /** Metres from the barrier line to the beds. */
  bed: number; beds: boolean;
  /** [s, lateral] of people and cues that planting keeps clear of. */
  busy?: [number, number][];
  reach?: number;
  gain?: Record<string, number>;
  plants?: string[];
}
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }

const hash = (a: number, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const at = (a: St, o: number, y: number): XYZ => [a.x + a.ox * o, y, a.z + a.oz * o];
const shift = (a: St, y: number): St => ({ ...a, y });
const pick = <T>(l: T[], f: number) => l[Math.min(l.length - 1, Math.floor(f * l.length))]!;
/** Round bar from p to q. */
function bar(g: Soup, p: XYZ, q: XYZ, r: number, n = 6) {
  const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
  const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), w = new THREE.Vector3().crossVectors(d, u);
  let prev = -1;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = u.x * c + w.x * s, ny = u.y * c + w.y * s, nz = u.z * c + w.z * s;
    const b = g.v(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, 0.5, 0.5);
    g.v(q[0] + nx * r, q[1] + ny * r, q[2] + nz * r, nx, ny, nz, 0.5, 0.5);
    if (prev >= 0) g.quad(prev, prev + 1, b + 1, b);
    prev = b;
  }
}

/** Maps a face cell seen from the road, so lettering reads left to right on both sides. */
const across = (r: Rect, side: number, f: number) => lerp(r[0], r[2], side > 0 ? f : 1 - f);
const down = (r: Rect, f: number) => lerp(r[1], r[3], f);

/** Closes the end of a solid at station `s`, facing `dir` along the route. */
function cap(g: Soup, sp: Span, s: St, dir: number, P: [number, number][], r: Rect, k = 0.8) {
  const fx = s.oz * dir * sp.side, fz = -s.ox * dir * sp.side;
  const o0 = Math.min(...P.map((p) => p[0])), top = Math.max(...P.map((p) => p[1]));
  const id = P.map(([o, y]) => g.v(...at(s, o, s.y + y), fx, 0, fz, lerp(r[0], r[2], 0.4 + (o - o0) / 3), down(r, 1 - Math.max(0, y) / top), k));
  for (let i = 1; i + 1 < id.length; i++) g.tri(id[0]!, id[i]!, id[i + 1]!);
}

async function buildStreet(h: PhotoContext): Promise<PhotoBuilt> {
  const { ctx, track: t, stretch: S, manifest: M } = h, X = M.extra?.street as Spec;
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!ts?.cut) throw new Error('no trackside');
  if (!X?.cells) throw new Error('layer.json has no extra.street.cells');
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const layout = (ts.group.userData.street as { shared?: { layout: Layout } } | undefined)?.shared?.layout;
  const [atlas, slabs, soil, faces] = await Promise.all([X.tex, X.slabs, X.soil].map((f) => h.texture(f, { repeat: true })).concat(h.texture(X.faces)));
  const undo: (() => void)[] = [];
  const root = new THREE.Group(); root.name = 'photo-china-edge'; root.userData.perfLayer = 'lookdev';
  const spans = spansOf(t, ts, S);
  const stone = new Soup(), face = new Soup(), ground = new Soup(), walk = new Soup(), bed = new Soup(), steel = new Soup();
  const plants: ResolvedPlant[] = [];
  const runs: EdgeRun[] = [], bedWalls: [number, number][] = [];
  const C = X.cells, H = X.height;
  face.lift = 0.7; stone.lift = 0.4;
  const K = 0.16, D = 0.4;
  const reach = X.reach ?? 4, BW = 1.0, BH = 0.3;
  const kinds = X.plants ?? ['mix-tropical', 'hedge-low'];

  const y0 = t.pointAt(0, S.s0, 0).y;
  const props = (ts.footprints ?? []).filter((f) => { const l = t.locateOn(0, f.x, y0, f.z); return l.s > S.s0 - 10 && l.s < S.s1 + 10 && Math.abs(l.offset) < 20; });
  const rowAt = (s: number) => layout?.rows[Math.round(s)];
  const busy = [...(X.busy ?? [])];
  for (const p of h.spectators()) { const l = h.locate(p.p[0], p.p[2]); if (l) busy.push([l.s, l.lateral]); }

  for (const sp of spans) {
    const k = sp.side > 0 ? 0 : 1, len = sp.s1 - sp.s0;
    // The shoulder between the limit line and the barrier line. Marked corner shoulders and branch mouths stay clear.
    const marks = cornerMarks(t, sp.side), base = Math.floor(sp.s0) - 8;
    const held = Array.from({ length: Math.ceil(len) + 17 }, (_, i) => { const s = base + i; return !!rowAt(s)?.mouth[k] || marks.some(([p, q]) => s > p - 1 && s < q + 1); });
    const room = (a: St) => {
      let gap = 6;
      for (let d = -5; d <= 5; d++) if (held[Math.round(a.s) - base + d]) gap = Math.min(gap, Math.abs(d));
      return Math.max(0, Math.min(1.2, a.d - t.sampleAt(0, a.s).halfWidth)) * Math.min(1, Math.max(0, (gap - 1) / 5));
    };

    // Kerb stones.
    const n = Math.max(1, Math.round(len)), L = len / n;
    for (let i = 0; i < n; i++) {
      const a = station(t, sp, sp.s0 + i * L), b = station(t, sp, sp.s0 + (i + 1) * L);
      const r = pick(X.kerb, hash(i, sp.side)), cell = (i % 2) + 2 * Math.floor(hash(i, 7) * 3);
      const u0 = cell / 6, u1 = (cell + 1) / 6, tone = 0.92 + 0.14 * hash(i, sp.side + 3), top = K + (hash(i, 11) - 0.5) * 0.008;
      const f0 = -room(a), f1 = -room(b);
      if (f0 > -0.3 && f1 > -0.3) continue;
      const P: Prof = [[0, -0.3, 0.6], [0, 0.02, 0.85], [0, top - 0.035, 1], [0.035, top, 1], [0.24, top, 0.95]];
      const V = [1, 1, 0.45, 0.3, 0.05];
      const move = (q: St, o: number): St => ({ ...q, x: q.x + q.ox * o, z: q.z + q.oz * o });
      sweep(stone, [move(a, f0), move(b, f1)], P.map(([o, y, c]) => [o, y, c! * tone]), (f, j) => [lerp(u0, u1, f), lerp(r[1], r[3], V[j]!)]);
    }

    // Barrier units.
    const m = Math.max(1, Math.round(len / 2.4)), U = len / m;
    for (let i = 0; i < m; i++) {
      const s0 = sp.s0 + i * U, s1 = s0 + U, A = line(t, sp, s0, s1, 1.5), a = A[0]!, z = A[A.length - 1]!;
      const tone = 0.93 + 0.12 * hash(i, sp.side + 5);

      // Drain covers between kerb and parapet.
      const strip = (r: Rect, e0: (q: St) => number, e1: (q: St) => number, y: number, k0: number, k1: number, v0: number, v1: number) => {
        let prev = -1;
        for (const q of A) {
          const u = across(r, sp.side, (q.s - s0) / U);
          const b = ground.v(...at(q, e0(q), q.y + y), 0, 1, 0, u, down(r, v0), k0);
          ground.v(...at(q, e1(q), q.y + y), 0, 1, 0, u, down(r, v1), k1);
          if (prev >= 0) ground.quad(prev, prev + 1, b + 1, b);
          prev = b;
        }
      };
      if (A.some((q) => room(q) > 0.3)) strip(C.drain![0]!, (q) => Math.min(0.05, 0.24 - room(q)), () => D, K - 0.005, 1, 0.7, 0.03, 0.97);

      // One masonry for a long run, so the courses carry on.
      const list = C.stone!, r = list[(Math.floor(i / 12) + (sp.side > 0 ? 0 : 2)) % list.length]!;
      const flip = i % 2 ? -sp.side : sp.side;
      const F: Prof = [[0.05, -0.2, 0.6], [0.05, room(a) > 0.3 ? K : 0.03, 0.85], [0.05, K + H - 0.09, 0.95], [0.02, K + H - 0.09, 0.7], [0.02, K + H, 1], [0.38, K + H, 1], [0.38, K + H - 0.09, 0.9], [0.35, K + H - 0.09, 0.8], [0.35, -0.3, 0.6]];
      const V = [1, 1, 0.14, 0.12, 0.01, 0.1, 0.01, 0.14, 1];
      sweep(face, A, F.map(([o, y, c2]) => [o, y, c2! * tone]), (f, j) => [across(r, flip, f), down(r, V[j]!)]);
      const ring: [number, number][] = [[0.03, -0.2], [0.03, K + H], [0.37, K + H], [0.37, -0.2]];
      if (i === 0) cap(face, sp, a, -1, ring, r);
      if (i === m - 1) cap(face, sp, z, 1, ring, r);
      if (X.rail > 0) {
        const top = X.rail;
        for (const q of i === m - 1 ? [A[0]!, A[1]!, z] : A.slice(0, -1)) bar(steel, at(q, 0.2, q.y + K + H - 0.02), at(q, 0.2, q.y + top), 0.03);
        for (let j = 0; j + 1 < A.length; j++) for (const [y, w] of [[top, 0.035], [lerp(K + H, top, 0.5), 0.022]] as const) bar(steel, at(A[j]!, 0.2, A[j]!.y + y), at(A[j + 1]!, 0.2, A[j + 1]!.y + y), w);
      }
    }

    // Footway.
    const A = line(t, sp, sp.s0, sp.s1, 1.5);
    const G = X.gutter;
    const cols = Math.ceil((reach - D) / 0.6);
    const rows = A.map((a) => {
      const end = Math.min(1, (a.s - sp.s0) / 4, (sp.s1 - a.s) / 4);
      const ys: number[] = [], es: number[] = [];
      let stop = reach;
      for (let c = 0; c <= cols; c++) {
        const e = D + ((reach - D) * c) / cols, [x, , zz] = at(a, e, 0);
        const q = roads?.surfaceAt?.(x, zz, a.y);
        const gy = q && Math.abs(q.y - a.y) < 1.5 ? q.y : a.y;
        if (stop === reach && c > 0 && ts.site?.inBuilding?.(x, zz, 0.2)) stop = es[c - 1]!;
        // Level behind the barrier, then easing onto the ground.
        const level = a.y + K - 0.01, f = Math.min(1, Math.max(0, (e - D - 0.3) / 1.2));
        const y = Math.max(gy + 0.04, lerp(level, gy + 0.04, f));
        es.push(e); ys.push(lerp(Math.max(gy, a.y) + 0.02, y, end));
      }
      return { a, es, ys, stop };
    });
    // Smooth widths and heights along the route.
    const W = rows.map((_, i) => Math.min(...rows.slice(Math.max(0, i - 2), i + 3).map((r) => r.stop)));
    const Y = rows.map((r, i) => r.ys.map((_, c) => { const p = rows[Math.max(0, i - 1)]!, q = rows[Math.min(rows.length - 1, i + 1)]!; return Math.max(r.ys[c]! - 0.02, (p.ys[c]! + 2 * r.ys[c]! + q.ys[c]!) / 4); }));
    const height = (i: number, e: number) => { const u = Math.min(cols - 1e-6, Math.max(0, ((e - D) / (reach - D)) * cols)), c = Math.floor(u); return lerp(Y[i]![c]!, Y[i]![c + 1]!, u - c); };
    const id: number[][] = rows.map((r, i) => r.es.map((e0, c) => {
      const e = Math.min(e0, W[i]!), [x, y, zz] = at(r.a, e, Y[i]![c]!);
      const c0 = Math.max(0, c - 1), c1 = Math.min(cols, c + 1), sl = (Y[i]![c1]! - Y[i]![c0]!) / (r.es[c1]! - r.es[c0]!), l = Math.hypot(sl, 1);
      return walk.v(x, y, zz, (-r.a.ox * sl) / l, 1 / l, (-r.a.oz * sl) / l, (r.a.s - S.s0) / 2.4, e / 2.4, c === 0 ? 0.75 : 1);
    }));
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let c = 0; c < cols; c++) if (rows[i]!.es[c]! < Math.max(W[i]!, W[i + 1]!)) walk.quad(id[i]![c]!, id[i]![c + 1]!, id[i + 1]![c + 1]!, id[i + 1]![c]!);
      // Skirt down to the ground at the outer edge.
      const p = rows[i]!.a, q = rows[i + 1]!.a, e0 = W[i]!, e1 = W[i + 1]!, h0 = height(i, e0), h1 = height(i + 1, e1);
      const v = (s: St, e: number, y: number, w: number) => stone.v(...at(s, e, y), s.ox, 0, s.oz, (s.s - S.s0) / 6, lerp(G[1], G[3], w), 0.7);
      stone.quad(v(p, e0, h0, 0), v(q, e1, h1, 0), v(q, e1, h1 - 0.6, 1), v(p, e0, h0 - 0.6, 1));
    }
    runs.push({ side: sp.side, s0: sp.s0, s1: sp.s1, at: (s) => station(t, sp, s), walk: (s, e) => height(Math.min(rows.length - 1, Math.max(0, Math.round(((s - sp.s0) / len) * (rows.length - 1)))), e) });
    if (!X.beds) continue;
    const w0 = stone.idx.length;

    // Planted beds where nobody stands and the footway is clear.
    const b0 = X.bed, b1 = b0 + BW, bm = (b0 + b1) / 2;
    const here = busy.filter(([s, l]) => l * sp.side > 0 && s > sp.s0 - 5 && s < sp.s1 + 5);
    const free = rows.map((r, i) => {
      const a = r.a, [x, , zz] = at(a, bm, 0), row = rowAt(a.s);
      if (a.s < sp.s0 + 5 || a.s > sp.s1 - 5 || W[i]! < b1 + 0.8) return false;
      if (row && (row.open || row.mouth[k] || row.cross)) return false;
      if (here.some(([s, l]) => Math.abs(s - a.s) < 1.5 && Math.abs(l) - a.d < b1 + 1.5)) return false;
      if (props.some((f) => Math.hypot(f.x - x, f.z - zz) < f.r + 0.9)) return false;
      return !trunksNear(x, zz, 1.2).length;
    });
    let i = 0, nth = sp.side > 0 ? 0 : 1;
    while (i < rows.length) {
      if (!free[i]) { i++; continue; }
      let j = i; const max = 7 + Math.floor(hash(i, sp.side) * 4);
      while (j + 1 < rows.length && free[j + 1] && j - i < max) j++;
      if (j - i >= 2) {
        const base = Array.from({ length: j - i + 1 }, (_, q) => shift(rows[i + q]!.a, Math.max(height(i + q, b0), height(i + q, b1)) - 0.04));
        const R = X.wall, P: Prof = [[b0, -0.5, 0.7], [b0, 0, 0.85], [b0, BH, 1], [b0 + 0.12, BH, 1], [b0 + 0.12, BH - 0.06, 0.6]];
        const V = [1, 1, 0, 0.18, 0.3];
        const uv = (_f: number, q: number, _c: number, s: St): [number, number] => [(s.s - S.s0) / 4, lerp(R[1], R[3], V[q]!)];
        sweep(stone, base, P, uv);
        sweep(stone, base, [[b1 - 0.12, BH - 0.06, 0.6], [b1 - 0.12, BH, 1], [b1, BH, 1], [b1, 0, 0.85], [b1, -0.5, 0.7]], (f, q, c, s) => uv(f, 4 - q, c, s));
        for (const [s, dir] of [[base[0]!, -sp.side], [base[base.length - 1]!, sp.side]] as const) {
          const fx = -s.oz * dir, fz = s.ox * dir;
          const v = (o: number, y: number) => stone.v(...at(s, o, s.y + y), fx, 0, fz, o / 4, lerp(R[1], R[3], y > 0 ? 0 : 1), y > 0 ? 1 : 0.7);
          stone.quad(v(b0, -0.4), v(b1, -0.4), v(b1, BH), v(b0, BH));
        }
        sweep(bed, base, [[b0 + 0.1, BH - 0.05, 0.7], [bm, BH + 0.08, 1], [b1 - 0.1, BH - 0.05, 0.7]], (_f, _q, c, s) => [(s.s - S.s0) / 2, c / 2]);
        const kind = kinds[nth++ % kinds.length]!, pts = base.map((s) => at(s, bm, s.y + BH - 0.04));
        if (kind.startsWith('mix')) {
          plants.push(...lineOf(kind, pts, { spacing: 0.8, jitter: 0.25, scale: [0.6, 0.8] }));
          plants.push(...lineOf('groundcover', pts, { spacing: 1.0, scale: [0.8, 1] }));
        } else plants.push(...lineOf(kind, pts, { scale: [1, 1], flip: sp.side < 0 }));
        i = j + 3;
      } else i = j + 1;
    }
    bedWalls.push([w0, stone.idx.length]);
  }

  const add = async (name: string, g: Soup, map: THREE.Texture, k: number, layer: 'edge' | 'verge') => {
    if (!g.idx.length) return;
    const m = await h.material({ map, scale: X.gain?.[name] ?? k, layer });
    m.vertexColors = true;
    const geo = g.geometry();
    const mesh = new THREE.Mesh(geo, m); mesh.name = `china-edge-${name}`;
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.userData.noReflection = true;
    root.add(mesh);
    undo.push(() => { mesh.geometry.dispose(); m.dispose(); });
  };
  await add('stone', stone, atlas!, 0.95, 'edge');
  await add('face', face, faces!, 1.1, 'edge');
  await add('ground', ground, faces!, 0.8, 'verge');
  await add('walk', walk, slabs!, 0.6, 'verge');
  await add('bed', bed, soil!, 1, 'verge');
  const grey = new THREE.DataTexture(new Uint8Array([120, 124, 126, 255]), 1, 1); grey.colorSpace = THREE.SRGBColorSpace; grey.needsUpdate = true;
  undo.push(() => grey.dispose());
  await add('steel', steel, grey, 1, 'edge');

  // The kit's railing goes; chevrons, signs and posts stay.
  const signs = props.filter((f) => f.kind === 'sign');
  for (const sp of spans) h.hide('edge', {
    s: [sp.s0, sp.s1], side: sp.side > 0 ? 'left' : 'right', reach: 4,
    test(x, y, z) {
      const l = h.locate(x, z);
      if (!l) return false;
      const q = station(t, sp, l.s), e = Math.abs(l.lateral) - q.d, up = y - q.y;
      return e > -0.25 && e < 0.75 && up > -0.7 && up < 1.3 && !(up > 0.3 && signs.some((f) => Math.hypot(f.x - x, f.z - z) < Math.min(f.r, 1.2)));
    },
  });
  let on = false;
  const show = () => { if (!on && plants.length) { registry.plants.add(plants); registry.version++; on = true; } };
  const hide = () => { if (on) { registry.plants.delete(plants); registry.version++; on = false; } };
  show();
  let bedsOn = true;
  undo.push(offerEdge({ c: h, root, runs, beds(v) {
    bedsOn = v;
    const b = root.getObjectByName('china-edge-bed'), I = (root.getObjectByName('china-edge-stone') as THREE.Mesh | undefined)?.geometry.index;
    if (b) b.visible = v;
    if (I) { for (const [i0, i1] of bedWalls) for (let i = i0; i < i1; i++) I.array[i] = stone.idx[v ? i : i - (i % 3)]!; I.needsUpdate = true; }
    if (v && root.visible) show(); else hide();
  } }));
  return {
    object: root,
    setEnabled(v) { root.visible = v; if (v && bedsOn) show(); else hide(); },
    dispose() { hide(); root.removeFromParent(); undo.splice(0).reverse().forEach((f) => f()); },
  };
}

export default photoLayer({ layer: 'edge', name: 'china-edge', build: buildStreet });
