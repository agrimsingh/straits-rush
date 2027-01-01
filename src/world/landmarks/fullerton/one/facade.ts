// Facade systems: curtain wall, coursed cladding, louvres, lettering and fixtures.
import * as THREE from 'three';
import type { BakeLight, Surface, Vec2 } from '../../_kit/kit';
import { GLYPHS } from './glyphs';
import { D3, HOSE_WALL, L, MODULE, P3, hash, lerp, ventColumn } from './layout';
import type { Mats } from './mats';
import { DOWN, UP, at, face, fn, type Face, type Mesh, type P } from './mesh';

/** Where the high tier adds trim; recording these leaves the baked geometry untouched. */
export interface Sites {
  mullions: { f: Face; u: number; y0: number; y1: number; d: number; hw: number }[];
  transoms: { f: Face; u0: number; u1: number; y: number; d: number; blade: boolean }[];
  lamps: { p: P; r: number }[];
  vents: { f: Face; u0: number; u1: number; y0: number; y1: number }[];
  /** Solid cladding blocks and bands. */
  blocks: { f: Face; u0: number; u1: number; y0: number; y1: number; band: boolean }[];
}
export interface Ctx { m: Mesh; M: Mats; lights: BakeLight[]; sites?: Sites }

export const WHITE = 0xfff6ec, AMBER = 0xffdcb8;
const W = (p: P) => P3(p[0], p[1], p[2]);
const WD = (p: P) => D3(p[0], p[1], p[2]);

/** Recessed downlight in a soffit at p. */
export function downlight(c: Ctx, p: P, o: { i?: number; reach?: number; range?: number; cone?: number; color?: number; dir?: P; halo?: number; r?: number; share?: boolean; soft?: boolean } = {}) {
  const { m, M } = c, r = o.r ?? 0.11;
  c.sites?.lamps.push({ p, r });
  if (m.near) {
    m.disc(M.dark, [p[0], p[1] - 0.03, p[2]], r * 1.45, 8);
    m.disc(M.lamp, [p[0], p[1] - 0.05, p[2]], r, 8);
  }
  const reach = o.reach ?? 4;
  c.lights.push({ type: 'spot', pos: W([p[0], p[1] - 0.25, p[2]]), dir: WD(o.dir ?? DOWN), color: o.color ?? WHITE, intensity: o.i ?? 1.6, reach, range: o.range ?? reach * 3, cone: (o.cone ?? 38) * (o.soft ? 1 : 0.85), feather: o.soft ? 1 : 0.7, soften: o.soft ? 0.6 : 0.25, wrap: o.soft ? 0.45 : 0.2, radius: o.soft ? 0.3 : 0.1, share: o.share });
  // Spill around the fitting on the soffit itself.
  if (o.halo !== 0) c.lights.push({ type: 'point', pos: W([p[0], p[1] - 0.6, p[2]]), color: o.color ?? WHITE, intensity: o.halo ?? 1.4, reach: 0.8, range: 2.4, soften: 0.4, shadows: false });
}
export function uplight(c: Ctx, p: P, target: P, i = 2, reach = 3, cone = 35, color = WHITE, soft = false) {
  if (c.m.near) c.m.box(c.M.dark, p[0] - 0.1, p[0] + 0.1, p[1] - 0.15, p[1], p[2] - 0.1, p[2] + 0.1);
  c.lights.push({ type: 'uplight', pos: W([p[0], p[1] + 0.15, p[2]]), target: W(target), color, intensity: i, reach, range: reach * 3.5, cone, feather: soft ? 1 : 0.8, soften: soft ? 0.7 : 0.4, wrap: soft ? 0.5 : 0.35, radius: soft ? 0.3 : 0.12 });
}
export function glowAt(c: Ctx, p: P, i: number, reach: number, color = AMBER, o: Partial<BakeLight> = {}) {
  c.lights.push({ type: 'point', pos: W(p), color, intensity: i, reach, range: reach * 3, soften: 0.3, wrap: 0.2, radius: 0.2, ...o } as BakeLight);
}
/** Light spilling out of a glazed opening. */
export function spill(c: Ctx, f: Face, u0: number, u1: number, y0: number, y1: number, i = 1, reach = 2.5, color = AMBER) {
  const h = (u1 - u0) / 2;
  c.lights.push({ type: 'area', pos: W(at(f, (u0 + u1) / 2, (y0 + y1) / 2, 0.35)), u: WD([f.t[0] * h, 0, f.t[1] * h]), v: [0, (y1 - y0) / 2, 0], dir: WD([f.n[0], 0, f.n[1]]), color, intensity: i * 0.8, reach, range: reach * 3.5, soften: 0.3 });
}
export function strip(c: Ctx, pts: P[], i: number, reach: number, dir?: P, color = WHITE) {
  c.lights.push({ type: 'strip', points: pts.map(W), dir: dir && WD(dir), color, intensity: i, reach, range: reach * 4, wrap: 0.3, shadows: false });
}

/** Lit strip of height w centred on a polyline; the shader widens it with distance. */
export function ledLine(c: Ctx, pts: readonly P[], out: (p: P) => P, w = 0.07) {
  const { m, M } = c, h = w / 2;
  m.use(M.led);
  const row = (k: number) => {
    const ids: number[] = [];
    m.with({ phase: 100 + k * h }, () => pts.forEach((p, i) => ids.push(m.v([p[0], p[1] + k * h, p[2]], out(p), i, k))));
    return ids;
  };
  const lo = row(-1), hi = row(1);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], n = out(a);
    const [p, q, r, s] = (a[2] - b[2]) * n[0] + (b[0] - a[0]) * n[2] >= 0 ? [lo[i], lo[i + 1], hi[i + 1], hi[i]] : [lo[i], hi[i], hi[i + 1], lo[i + 1]];
    m.b.tri(p, q, r); m.b.tri(p, r, s);
  }
}

/** Chain of faces along a polyline, sharing a running u. */
export function chain(pts: readonly Vec2[], lean = 0, y0 = 0): Face[] {
  const out: Face[] = [];
  let u = 0;
  for (let i = 0; i + 1 < pts.length; i++) { const f = face(pts[i], pts[i + 1], lean, y0, u); out.push(f); u += f.L; }
  return out;
}

export type Top = number | ((u: number) => number);
const val = (t: Top, u: number) => (typeof t === 'number' ? t : t(u));

/** Wall panel between two heights that may vary along u. */
export function panel(m: Mesh, s: Surface, f: Face, u0: number, u1: number, y0: Top, y1: Top, d = 0, back = false) {
  const a0 = val(y0, u0), b0 = val(y0, u1), a1 = Math.max(a0, val(y1, u0)), b1 = Math.max(b0, val(y1, u1));
  if (a1 - a0 < 1e-3 && b1 - b0 < 1e-3) return;
  m.quad(s, at(f, u0, a0, d), at(f, u1, b0, d), at(f, u1, b1, d), at(f, u0, a1, d), fn(f, 0, 0, back ? -1 : 1),
    [[f.u0 + u0, a0], [f.u0 + u1, b0], [f.u0 + u1, b1], [f.u0 + u0, a1]]);
}

export interface Curtain {
  bay?: number; row?: number;
  /** Surface of the pane in bay i, row j. */
  pane?: (i: number, j: number, y: number) => Surface;
  glass?: Surface;
  /** Depth of projecting sunshade blades on the given rows. */
  blades?: (j: number) => number;
  /** Heavier mullion every n bays. */
  heavy?: number;
  depth?: number;
  /** Skip the last mullion (the next face draws it). */
  open?: boolean;
  frame?: Surface;
  /** First row height when the grid should align to an absolute level. */
  grid?: number;
  glow?: (i: number) => number;
}

/** Curtain wall with a deep mullion grid. Returns the bay edges. */
export function curtain(c: Ctx, f: Face, u0: number, u1: number, y0: number, top: Top, o: Curtain = {}): number[] {
  const { m, M } = c;
  const n = Math.max(1, Math.round((u1 - u0) / (o.bay ?? 2.7))), w = (u1 - u0) / n;
  const edges = Array.from({ length: n + 1 }, (_, i) => u0 + i * w);
  const glass = o.glass ?? M.glassUp, frame = o.frame ?? M.frame;
  const T = edges.map((u) => Math.max(y0, val(top, u)));
  if (!m.near) {
    const k = m.lod === 2 ? Math.max(1, Math.ceil(n / 3)) : 1;
    for (let i = 0; i < n; i += k) {
      const j = Math.min(n, i + k);
      m.with({ glow: o.glow?.(i) ?? 1 }, () => panel(m, glass, f, edges[i], edges[j], y0, (u) => (u === edges[i] ? T[i] : T[j])));
    }
    if (m.lod === 1 && o.blades) for (let j = 0; j < 12; j++) {
      const d = o.blades(j), y = y0 + j * (o.row ?? 1.1);
      if (d) m.fbox(frame, f, u0, u1, y - 0.06, y + 0.06, 0, d, 'blr');
    }
    if (m.lod === 1) for (let i = 0; i <= n; i += 2) m.fbox(frame, f, edges[i] - 0.08, edges[i] + 0.08, y0, T[i], 0, 0.15, 'btd');
    return edges;
  }
  const row = o.row ?? 1.1, g0 = o.grid ?? y0, dep = o.depth ?? 0.16;
  const rows: number[] = [y0];
  const maxT = Math.max(...T);
  for (let y = g0 + row; y < maxT - 0.25; y += row) if (y > y0 + 0.3) rows.push(y);
  for (let i = 0; i < n; i++) {
    const a = edges[i], b = edges[i + 1], ta = T[i], tb = T[i + 1];
    const tp = (u: number) => (u === a ? ta : tb);
    m.with({ glow: o.glow?.(i) ?? 1 }, () => {
      // Merge consecutive rows of the same surface.
      let start = y0, cur: Surface | null = null;
      for (let j = 0; j < rows.length; j++) {
        const y = rows[j];
        if (y >= Math.max(ta, tb)) break;
        const s = o.pane?.(i, j, y) ?? glass;
        if (cur && s !== cur) { panel(m, cur, f, a, b, start, (u) => Math.min(y, tp(u))); start = y; }
        cur = s;
      }
      if (cur) panel(m, cur, f, a, b, start, tp);
    });
    // Head rail following the slope.
    if (Math.max(ta, tb) > y0 + 0.05) {
      const q = (u: number, y: number, d: number) => at(f, u, y, d);
      m.quad(frame, q(a, ta - 0.14, 0.1), q(b, tb - 0.14, 0.1), q(b, tb + 0.05, 0.1), q(a, ta + 0.05, 0.1), fn(f));
      m.quad(frame, q(a, ta - 0.14, 0), q(b, tb - 0.14, 0), q(b, tb - 0.14, 0.1), q(a, ta - 0.14, 0.1), DOWN);
    }
  }
  // Transoms run unbroken across neighbouring bays.
  rows.forEach((y, j) => {
    let i = 0;
    const ok = (k: number) => Math.min(T[k], T[k + 1]) > y + (j ? 0.25 : 0.05);
    while (i < n) {
      if (!ok(i)) { i++; continue; }
      let k = i; while (k < n && ok(k)) k++;
      const bl = o.blades?.(j) ?? 0;
      c.sites?.transoms.push({ f, u0: edges[i], u1: edges[k], y, d: bl || dep * 0.7, blade: !!bl });
      if (bl) {
        m.fbox(frame, f, edges[i], edges[k], y - 0.05, y + 0.05, 0.02, bl, 'b');
        m.fbox(M.blade, f, edges[i], edges[k], y + 0.05, y + 0.07, 0.1, bl - 0.08, 'bd');
      } else m.fbox(frame, f, edges[i], edges[k], y - 0.04, y + 0.04, 0, dep * 0.7, 'blr');
      i = k;
    }
  });
  for (let i = 0; i <= (o.open ? n - 1 : n); i++) {
    if (T[i] <= y0 + 0.05) continue;
    const hv = o.heavy && i % o.heavy === 0, hw = hv ? (o.heavy === 1 ? 0.08 : 0.12) : 0.045;
    c.sites?.mullions.push({ f, u: edges[i], y0, y1: T[i], d: hv ? dep + 0.1 : dep, hw });
    m.fbox(frame, f, edges[i] - hw, edges[i] + hw, y0, T[i], hv ? -0.05 : 0, hv ? dep + 0.1 : dep, 'btd');
  }
  return edges;
}

/** Recessed louvre panel. */
export function louvre(c: Ctx, f: Face, u0: number, u1: number, y0: number, y1: number, d = 0, pitch = 0.13, blade: Surface = c.M.blade, bays?: number) {
  const { m, M } = c;
  if (!m.near) { m.rect(blade === M.blade ? M.louvre : M.louvrePale, f, u0, u1, y0, y1, d + 0.02); return; }
  m.rect(M.void, f, u0, u1, y0, y1, d);
  const n = Math.max(2, Math.round((y1 - y0) / pitch)), h = (y1 - y0) / n, top = bays ? 0.7 : 0.85;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    m.quad(blade, at(f, u0, y + 0.01, d + 0.09), at(f, u1, y + 0.01, d + 0.09), at(f, u1, y + h * top, d + 0.01), at(f, u0, y + h * top, d + 0.01), fn(f, 0, bays ? 0.5 : 0.8, 1));
  }
  const k = bays ?? Math.round((u1 - u0) / 1.5), hw = bays ? 0.05 : 0.03;
  for (let i = 1; i < k; i++) { const u = lerp(u0, u1, i / k); m.fbox(blade, f, u - hw, u + hw, y0, y1, d, d + 0.11, 'btd'); }
}

/** Coursed composite cladding: plain bands alternating with jointed blocks, louvres and studs. */
export function cladding(c: Ctx, f: Face, u0: number, u1: number, top: Top, holes: [number, number, number][] = [], seed = 0) {
  c.m.with({ phase: typeof top === 'number' ? top : val(top, (u0 + u1) / 2) }, () => courses(c, f, u0, u1, top, holes, seed));
}
function courses(c: Ctx, f: Face, u0: number, u1: number, top: Top, holes: [number, number, number][], seed: number) {
  const { m, M } = c, H = L.course, hr = MODULE.reveal / 2, hg = MODULE.gap / 2, back = -0.14;
  // Split the run at hole edges.
  const cuts = [u0, u1, ...holes.flatMap((h) => [h[0], h[1]])].filter((u) => u >= u0 && u <= u1).sort((a, b) => a - b);
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a = cuts[k], b = cuts[k + 1];
    if (b - a < 0.01) continue;
    const hole = holes.find((h) => h[0] <= a + 0.01 && h[1] >= b - 0.01), y0 = hole ? hole[2] : 0;
    const ta = val(top, a), tb = val(top, b), tp = (u: number) => lerp(ta, tb, (u - a) / (b - a));
    const cols = Math.max(1, Math.round((b - a) / MODULE.pitch)), w = (b - a) / cols;
    const mid = at(f, (a + b) / 2, 0)[0], plain = !!hole || (mid > HOSE_WALL[0] && mid < HOSE_WALL[1]);
    const col0 = (seed * 2 + k) % 5;
    if (!hole) m.rect(M.groove, f, a, b, -1.5, 0.0);
    if (!m.near) {
      // The shader reads the same columns from u; negative u marks a run without vents.
      const n = typeof top === 'number' ? 1 : Math.max(1, Math.round((b - a) / 4));
      const U = (u: number) => (col0 + (plain ? -60 : 0) + (u - a) / w) * MODULE.pitch;
      for (let i = 0; i < n; i++) {
        const p = lerp(a, b, i / n), q = lerp(a, b, (i + 1) / n), t0 = Math.max(y0, val(top, p)), t1 = Math.max(y0, val(top, q));
        m.quad(M.clad, at(f, p, y0), at(f, q, y0), at(f, q, t1), at(f, p, t0), fn(f), [[U(p), y0], [U(q), y0], [U(q), t1], [U(p), t0]]);
      }
      continue;
    }
    const seg = typeof top === 'number' ? 1 : Math.max(1, Math.round((b - a) / 3));
    for (let i = 0; i < seg; i++) panel(m, M.groove, f, lerp(a, b, i / seg), lerp(a, b, (i + 1) / seg), y0, top, back);
    const tmax = typeof top === 'number' ? top : Math.max(ta, tb, val(top, (a + b) / 2));
    for (let r = Math.round(y0 / H); r * H < tmax - 0.05; r++) {
      const ya = r * H + hr, yb = (r + 1) * H - hr;
      if (r % 2 === 0) {
        // Continuous band.
        const n = typeof top === 'number' ? 1 : Math.max(1, Math.round((b - a) / 1.5));
        for (let i = 0; i < n; i++) {
          const p = lerp(a, b, i / n), q = lerp(a, b, (i + 1) / n);
          const t0 = Math.min(yb, val(top, p)), t1 = Math.min(yb, val(top, q));
          if (Math.max(t0, t1) <= ya) continue;
          panel(m, M.clad, f, p, q, ya, (u) => (u === p ? t0 : t1));
          m.quad(M.cladBlock, at(f, p, ya, back), at(f, q, ya, back), at(f, q, ya, 0), at(f, p, ya, 0), DOWN);
          if (t0 === yb && t1 === yb) {
            m.quad(M.cladBlock, at(f, p, yb, back), at(f, q, yb, back), at(f, q, yb, 0), at(f, p, yb, 0), UP);
            if (!plain) c.sites?.blocks.push({ f, u0: p, u1: q, y0: ya, y1: yb, band: true });
          }
        }
        if (typeof top === 'number') for (const [u, s] of [[a, -1], [b, 1]]) m.quad(M.cladBlock, at(f, u, ya, back), at(f, u, ya, 0), at(f, u, Math.min(yb, tp(u)), 0), at(f, u, Math.min(yb, tp(u)), back), fn(f, s, 0, 0));
        continue;
      }
      for (let i = 0; i < cols; i++) {
        const p = a + i * w + hg, q = a + (i + 1) * w - hg;
        const t0 = Math.min(yb, val(top, p)), t1 = Math.min(yb, val(top, q));
        if (Math.min(t0, t1) < yb - 0.01) { if (Math.max(t0, t1) > ya) panel(m, M.cladBlock, f, p, q, ya, (u) => (u === p ? t0 : t1)); continue; }
        const hsh = hash(seed * 31 + r * 7.1 + i * 3.3 + a);
        if (!plain && (r === 1 || r === 3) && ventColumn(col0 + i)) {
          // A louvre fills the whole block, split by one mullion.
          m.fbox(M.blade, f, p, q, ya, yb, back, -0.02, 'fb');
          louvre(c, f, p, q, ya, yb, back + 0.01, 0.135, M.blade, 2);
          c.sites?.vents.push({ f, u0: p, u1: q, y0: ya, y1: yb });
        } else {
          m.with({ tint: 0.94 + 0.06 * hsh }, () => m.fbox(M.cladBlock, f, p, q, ya, yb, back, 0.0, 'b'));
          if (!plain) c.sites?.blocks.push({ f, u0: p, u1: q, y0: ya, y1: yb, band: false });
        }
        if (r === 3 && i < cols - 1) {
          // Pyramid stud in the joint.
          const u = a + (i + 1) * w, y = yb - 0.1, s = 0.13, tip = at(f, u, y, 0.1);
          const cs = [at(f, u - s, y - s, -0.02), at(f, u + s, y - s, -0.02), at(f, u + s, y + s, -0.02), at(f, u - s, y + s, -0.02)];
          for (let e = 0; e < 4; e++) { const A = cs[e], B = cs[(e + 1) % 4]; m.poly(M.frame, [A, B, tip], [tip[0] - at(f, u, y, -0.3)[0] + (A[0] + B[0]) / 2 - tip[0], (A[1] + B[1]) / 2 - y, tip[2] - at(f, u, y, -0.3)[2] + (A[2] + B[2]) / 2 - tip[2]]); }
        }
      }
    }
  }
}

/** Extruded capitals. `place(u, y, d)` maps letter space to the building. */
export function letters(c: Ctx, text: string, h: number, place: (u: number, y: number, d: number) => P, depth = 0.22, track = 0.08, bigO = 1.25) {
  const { m, M } = c;
  const adv = (ch: string, i: number) => (ch === ' ' ? 0.45 : GLYPHS[ch].w / 1000) * h * (i === 0 ? bigO : 1) + track * h;
  const total = [...text].reduce((s, ch, i) => s + adv(ch, i), 0) - track * h;
  let x = -total / 2;
  [...text].forEach((ch, i) => {
    const g = GLYPHS[ch], k = (h * (i === 0 ? bigO : 1)) / 1000;
    if (g) for (const poly of m.near ? g.hi : g.lo) {
      const rings = poly.map((r) => { const o: THREE.Vector2[] = []; for (let j = 0; j < r.length; j += 2) o.push(new THREE.Vector2(r[j], r[j + 1])); return o; });
      const tris = THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1));
      const all = rings.flat(), x0 = x;
      const P_ = (v: THREE.Vector2, d: number) => place(x0 + v.x * k, v.y * k, d);
      const o = place(x0, 0, 0), e = place(x0, 0, 1), N: P = [e[0] - o[0], e[1] - o[1], e[2] - o[2]];
      m.use(M.letter);
      const ids = all.map((v) => m.v(P_(v, depth), N, v.x * k, v.y * k));
      for (const [a, b, d] of tris) {
        const A = all[a], B = all[b], C = all[d];
        (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0 ? m.b.tri(ids[a], ids[b], ids[d]) : m.b.tri(ids[a], ids[d], ids[b]);
      }
      if (m.lod < 2) rings.forEach((r, ri) => {
        const ccw = !THREE.ShapeUtils.isClockWise(r), sgn = (ri === 0) === ccw ? 1 : -1;
        for (let j = 0; j < r.length; j++) {
          const A = r[j], B = r[(j + 1) % r.length], dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1;
          const p0 = P_(A, 0), p1 = place(x0 + A.x * k + (dy / l) * sgn, A.y * k - (dx / l) * sgn, 0);
          m.quad(M.letterSide, p0, P_(B, 0), P_(B, depth), P_(A, depth), [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
        }
      });
    }
    x += adv(ch, i);
  });
  return total;
}
