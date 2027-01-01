// Lays open railings and low edges along a stretch of the street-race kit.
import type { Track } from '../../../../sim/track';
import type { Item, Module } from '../street-b/kit';
import { Rng, edgeAt, type Ground, type Layout, type V3 } from '../street-b/layout';
import type { Span } from '../street-b/plan';
import { openFrom } from './plan';

type Edge = 'sfrail' | 'sfguard' | 'sfwall' | 'sffaced';

interface Look {
  edge: Edge;
  rail: number;
  /** Half length of the solid stretch around each apex, in metres. */
  solid: number;
  /** A street lined with onlookers: a faced and fenced wall round the outside of each corner, amber signs above it. */
  high?: boolean;
  /** Stretches across a closed junction that take the faced corner wall and a fuller row of signs. */
  closed?: [number, number, number][];
}

const GREEN = 0x22382c, RED = 0x9a4a40, PALE = 0xc8c6be, BELT = 0x74403a;
const BOARDS = ['b0', 'b4', 'b7', 'b10', 'b13'];

const LOOKS: Record<string, Look> = {
  start: { edge: 'sfrail', rail: GREEN, solid: 7 },
  quay: { edge: 'sfrail', rail: GREEN, solid: 7 },
  merchant: { edge: 'sfrail', rail: GREEN, solid: 8, closed: [[644, 696, -1]] },
  central: { edge: 'sfguard', rail: 0xb4b8bc, solid: 0, high: true },
  meadows: { edge: 'sfrail', rail: GREEN, solid: 9 },
};

/** Lay a stretch, keeping the kit's own layout before the station where the open edges start. */
export function layFixed(t: Track, span: Span, mods: Record<string, Module>, G: Ground, banner: string, stands: [number, number, number, number][], old: () => Layout): Layout {
  const from = openFrom(span) ?? span.s0;
  if (from <= span.s0) return layOpen(t, span, mods, G, banner, stands);
  const A = old(), B = layOpen(t, { ...span, s0: from }, mods, G, banner, stands);
  const before = (p: V3) => t.locateOn(0, p[0], p[1], p[2], from).s < from;
  return {
    items: [...A.items.filter((it) => it.at < from), ...B.items],
    shades: [...A.shades.filter((q) => before(q.pts[q.pts.length >> 1]!)), ...B.shades],
  };
}

function layOpen(t: Track, span: Span, mods: Record<string, Module>, G: Ground, banner: string, stands: [number, number, number, number][] = []): Layout {
  const look = LOOKS[span.id] ?? LOOKS.start!;
  const out: Layout = { items: [], shades: [] };
  const rng = new Rng(Math.round(span.s0) * 13 + 5);
  const P = (s: number, d: number): V3 => { const p = t.pointAt(0, s, d); return [p.x, p.y, p.z]; };
  const O = (s: number, side: number, e: number): V3 => { const p = P(s, side * (edgeAt(t, s, side) + e)); p[1] += G.dy(s, side, e); return p; };
  const bends = t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 40 && c.s1 > span.s0 - 30 && c.s0 < span.s1 + 120);
  const outside = (s: number, side: number, pad = 0) => bends.find((c) => c.dir === -side && s > c.s0 - pad && s < c.s1 + pad * 0.5);
  const put = (at: number, it: Item) => { out.items.push({ k: rng.r(0.96, 1.03), seed: rng.r(0.1, 9), ...it, at }); };

  const along = (m: string, a: number, b: number, side: number, e: number, o: Partial<Item> = {}) => {
    const p = O(a, side, e), q = O(b, side, e), c = P((a + b) / 2, 0);
    const dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz);
    if (L < 0.3) return;
    const x = (p[0] + q[0]) / 2, z = (p[2] + q[2]) / 2;
    let fx = -dz / L, fz = dx / L;
    if (fx * (c[0] - x) + fz * (c[2] - z) < 0) { fx = -fx; fz = -fz; }
    const sgn = fz * dx - fx * dz > 0 ? 1 : -1;
    put((a + b) / 2, { m, x, y: (p[1] + q[1]) / 2, z, fx, fz, sx: L / (mods[m]?.len || L), tilt: (sgn * (q[1] - p[1])) / L, ...o });
  };
  const facing = (m: string, s: number, side: number, e: number, back: number, turn: number, o: Partial<Item> = {}) => {
    const p = O(s, side, e), c = P(s - back, 0), r = P(s, 0);
    let ax = c[0] - p[0], az = c[2] - p[2], bx = r[0] - p[0], bz = r[2] - p[2];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    put(s, { m, x: p[0], y: p[1], z: p[2], fx: bx + (ax - bx) * turn, fz: bz + (az - bz) * turn, ...o });
    return p;
  };
  const blob = (p: V3, r: number, a = 0.35) => out.shades.push({ pts: [[p[0] - r, p[1], p[2]], [p[0], p[1], p[2]], [p[0] + r, p[1], p[2]]], nrm: [[0, 1], [0, 1], [0, 1]], hw: r, a, round: true });
  const clearAt = (s: number, side: number, e: number, r: number) => { if (G.room(s, side) < e + r) return false; const p = O(s, side, e); return G.free(p[0], p[2], r); };
  const closedAt = (s: number, side: number) => !!look.closed?.some(([a, b, d]) => d === side && s > a && s < b);
  const inSpan = (s: number, pad = 2) => s > span.s0 + pad && s < span.s1 - pad;

  // Bleachers carry seated spectators and stay.
  for (const [a, b, side, e] of stands) {
    if (!inSpan((a + b) / 2, 0)) continue;
    const p = P(a, side * (edgeAt(t, a, side) + e)), q = P(b, side * (edgeAt(t, b, side) + e)), c = P((a + b) / 2, 0);
    const dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 4));
    let fx = -dz / L, fz = dx / L;
    if (fx * (c[0] - p[0]) + fz * (c[2] - p[2]) < 0) { fx = -fx; fz = -fz; }
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      put(a + (b - a) * u, { m: 'bleacher', x: p[0] + dx * u, y: p[1] + (q[1] - p[1]) * u, z: p[2] + dz * u, fx, fz, sx: L / n / 4, a: 0x4a5666, sign: 'b10' });
    }
  }

  for (const s of span.gantries ?? []) {
    const e = 1.6;
    if (!clearAt(s, 1, e, 0.7) || !clearAt(s, -1, e, 0.7)) continue;
    const l = O(s, 1, e), r = O(s, -1, e), c = P(s, 0), back = P(s - 5, 0);
    const fx = back[0] - c[0], fz = back[2] - c[2], fl = Math.hypot(fx, fz);
    const L = Math.hypot(l[0] - r[0], l[2] - r[2]), y = Math.max(l[1], r[1]);
    for (const p of [l, r]) { put(s, { m: 'trussleg', x: p[0], y: p[1], z: p[2], fx, fz, a: 0x4a4f56, sy: (y - p[1] + 7.6) / 7.6 }); blob(p, 1.1); }
    const n = Math.ceil(L / 4);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      put(s, { m: 'trussspan', x: l[0] + (r[0] - l[0]) * u, y: y + 7.35, z: l[2] + (r[2] - l[2]) * u, fx, fz, sx: L / n / 4 });
    }
    put(s, { m: 'gantryboard', x: (l[0] + r[0]) / 2 + (fx / fl) * 0.3, y: y + 5.6, z: (l[2] + r[2]) / 2 + (fz / fl) * 0.3, fx, fz, sign: banner });
  }

  // ---- corner cues: road-sized signs, fewer of them
  for (const c of bends) {
    const side = -c.dir, sign = (c.dir > 0 ? 'chevL' : 'chevR') + (look.high ? '2' : '');
    const shut = closedAt(c.s0 + 10, side);
    const len = c.s1 - c.s0, n = c.turnDeg > 120 ? 9 : c.turnDeg > 75 || shut ? 4 : 3;
    const lead = c.s0 + 9 > span.s1 - 3 && c.s0 < span.s1 + 20;
    const at: number[] = [];
    if (lead) at.push(span.s1 - 8);
    else if (look.high) for (let s = c.s0 + 6; s < c.s1 - 3; s += 11) at.push(s);
    else if (shut) for (let i = 0; i < n; i++) at.push(c.s0 + 10 + 13 * i);
    else for (let i = 0; i < n; i++) at.push(c.s0 + len * (0.16 + (0.74 * i) / (n - 1)));
    for (const s0 of at) {
      if (!inSpan(s0, 3) || !G.walled(s0, side)) continue;
      const e = look.high ? Math.max(1.3, Math.min(2.0, G.room(s0, side) - 0.6)) : Math.max(1.0, Math.min(1.3, G.room(s0, side) - 0.5));
      let s = s0;
      for (const d of [0, 2, -2, 4, -4]) { const p = O(s0 + d, side, e); if (G.free(p[0], p[2], 0.6)) { s = s0 + d; break; } }
      blob(facing(look.high || shut ? 'sfchevhi' : 'sfchev', s, side, e, look.high ? 50 : 40, 1, { sign }), 0.8, 0.25);
    }
    const mark = c.s0 - 50;
    if (look.high && inSpan(mark, 3) && G.walled(mark, side) && clearAt(mark, side, 1.2, 0.3)) blob(facing('dist', mark, side, 1.2, 60, 1, { sign: 'd50', s: 0.85 }), 0.5);
  }

  // ---- the edge
  const kindAt = (s: number, side: number): Edge => {
    if (closedAt(s, side)) return 'sffaced';
    const bend = outside(s, side);
    // The wall starts inside the bend, so the hedges along the approach stay in view.
    if (look.high) return bend && s > bend.s0 + 6 ? 'sffaced' : look.edge;
    if (bend && bend.turnDeg > 60) {
      // Long sweepers take the impact on entry; shorter bends around the apex.
      const mid = bend.turnDeg > 120 ? bend.s0 + (bend.apex - bend.s0) * 0.45 : bend.apex;
      if (Math.abs(s - mid) < look.solid) return 'sfwall';
    }
    return look.edge;
  };

  for (const side of [1, -1]) {
    const runs: { a: number; b: number; k: Edge }[] = [];
    for (let s = span.s0; s < span.s1 - 0.01; s += 1) {
      const b = Math.min(span.s1, s + 1);
      if (!G.walled(s + 0.5, side)) continue;
      const k = kindAt(s + 0.5, side), last = runs[runs.length - 1];
      if (last && last.k === k && Math.abs(last.b - s) < 0.01) last.b = b; else runs.push({ a: s, b, k });
    }
    for (let i = runs.length - 1; i > 0; i--) if (runs[i]!.b - runs[i]!.a < 6 && Math.abs(runs[i - 1]!.b - runs[i]!.a) < 0.01) { runs[i - 1]!.b = runs[i]!.b; runs.splice(i, 1); }

    for (const run of runs) {
      const mod = mods[run.k]!, len = run.b - run.a, solid = run.k === 'sfwall' || run.k === 'sffaced';
      const n = Math.max(1, Math.round(len / mod.len)), w = len / n, e = mod.depth / 2 + 0.04;
      for (let i = 0; i < n; i++) {
        const a = run.a + i * w;
        if (run.k === 'sffaced') {
          const g = Math.floor(i / 2);
          if (g % 2) along('sfwallad', a, a + w, side, e, { sign: BOARDS[(g >> 1) % BOARDS.length], k: 0.85 });
          else along(run.k, a, a + w, side, e, { a: BELT });
        } else along(run.k, a, a + w, side, e, { a: solid ? (i % 2 ? PALE : RED) : look.rail });
      }
      if (run.k === 'sffaced' && look.high) {
        const f = Math.max(1, Math.round(len / 4)), fw = len / f;
        for (let i = 0; i < f; i++) along('fence', run.a + i * fw, run.a + (i + 1) * fw, side, 0.85, { sy: 0.72 });
      }
      const pts: V3[] = [], nrm: [number, number][] = [];
      const steps = Math.max(1, Math.ceil(len / 3));
      for (let i = 0; i <= steps; i++) {
        const s = run.a + (len * i) / steps, p = O(s, side, e), q = O(s, side, e + 1), l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
        pts.push(p); nrm.push([(q[0] - p[0]) / l, (q[2] - p[2]) / l]);
      }
      out.shades.push({ pts, nrm, hw: mod.depth / 2 + 0.35, a: solid ? 0.45 : 0.3 });
    }
  }
  return out;
}
