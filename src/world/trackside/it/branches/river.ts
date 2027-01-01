// The sand barge shortcut across the Boat Quay basin on river-run.
// Everything stays low so the embankments, the quay frontages and the towers remain in view.
import { Frame, UP, add, clamp, lerp, mul, norm, shade, sub, type Mat, type V3 } from '../../geo';
import type { TracksideCut } from '../../types';
import { LAND } from '../stunts/kit';
import type { Dressing } from './build';
import { faceBack, put } from './common';
import { M, cable, facing, type B, type Works } from './kit';
import { totem } from './pieces';
import type { Branch, Run } from './site';

const ROOT = 'river-run-setpieces';

/** Walled stretches exactly as the track's own decks draw them. */
function walledRuns(S: Branch, side: number): [number, number][] {
  const out: [number, number][] = [];
  let a = -1, last = 0;
  for (const q of S.pi.p.samples) {
    const on = side > 0 ? q.wallL : q.wallR;
    if (on && a < 0) a = q.s;
    if (!on && a >= 0) { out.push([a, last]); a = -1; }
    last = q.s;
  }
  if (a >= 0) out.push([a, last]);
  return out.filter(([p, q]) => q - p > 2);
}

function bitt(b: B, p: V3, k = 1) {
  const f = Frame.at(p, 0, k), m = M.paint(0x2a2c2e, 0.5);
  b.turn(f, [[0.2, 0, 0.14, 0.08, m], [0.14, 0.08, 0.13, 0.4, m], [0.2, 0.4, 0.2, 0.48, m], [0.2, 0.48, 0.01, 0.52, m]], 10);
}
function fender(b: B, f: Frame, R = 0.3, r = 0.12) {
  b.ring(f, R, r, M.rubber(0x232324));
  if (b.fine) b.t(f.p(0, R, 0), f.p(0, R + 0.4, -0.2), 0.02, M.rope(0x6a604e), 3);
}

/** One stretch of hold wall: plating, stiffeners, capping, side deck and hull. */
function holdWall(w: Works, b: B, r: Run, full: Run, room: (s: number) => number, top: (s: number) => number, o: { hull: Mat; rib: Mat; cap: Mat; i: number; rail?: Mat; hang?: number; band?: number }) {
  const l = r.line, L = l.length, G = 0.5, n = Math.max(1, Math.round(L / (b.fine ? 2.4 : 4.8))), step = L / n;
  const off = full.d(r.s0);
  const H = (d: number) => lerp(0.7, top(r.at(d)), clamp(Math.min(off + d, full.line.length - off - d) / 8, 0, 1));
  const E = (d: number) => room(r.at(d));
  for (let i = 0; i < n; i++) {
    const d0 = i * step, d1 = d0 + step, h0 = H(d0), h1 = H(d1), e0 = E(d0), e1 = E(d1), out = l.o((d0 + d1) / 2), inn = mul(out, -1), u0 = off + d0, u1 = off + d1;
    const P = (d: number, e: number, h: number) => l.at(d, e, h);
    b.quad(P(d0, 0.1, -0.1), P(d1, 0.1, -0.1), P(d1, 0.1, h1), P(d0, 0.1, h0), inn, o.hull, [u0, -0.1, u1, -0.1, u1, h1, u0, h0], 0.6, 1);
    b.quad(P(d0, 0.22, G), P(d1, 0.22, G), P(d1, 0.22, h1), P(d0, 0.22, h0), out, o.hull, [u0, G, u1, G, u1, h1, u0, h0], 0.7, 1);
    b.quad(P(d0, 0.22, G), P(d1, 0.22, G), P(d1, e1, G), P(d0, e0, G), UP, M.tread(0x5a5a58), [u0, 0, u1, 0, u1, 1, u0, 1]);
    b.quad(P(d0, e0, -0.6), P(d1, e1, -0.6), P(d1, e1, G), P(d0, e0, G), out, shade(o.hull, 0.8), [u0, -0.6, u1, -0.6, u1, G, u0, G], 0.6, 1);
    b.bar(P(d0, 0.16, h0 + 0.04), P(d1, 0.16, h1 + 0.04), 0.3, 0.09, o.cap, out);
    b.bar(P(d0, e0 + 0.05, G - 0.1), P(d1, e1 + 0.05, G - 0.1), 0.14, 0.2, M.rubber(0x1e1e1e), out);
    const k = b.fine ? 2 : 1, f = norm(sub(P(d1, 0, 0), P(d0, 0, 0)));
    for (let j = 0; j < k; j++) {
      const d = d0 + (j / k) * step, h = H(d), e = E(d);
      b.bar(P(d, 0.04, -0.05), P(d, 0.04, h - 0.02), 0.1, 0.14, o.rib, f);
      if (b.fine) b.bar(P(d, -0.03, -0.05), P(d, -0.03, h - 0.02), 0.18, 0.03, o.rib, f);
      if (e > 0.8 && h > G + 0.3) {
        const A = P(d, 0.22, G), C = P(d, Math.min(e - 0.3, 0.8), G), T = P(d, 0.22, h - 0.1);
        for (const s of [-1, 1]) b.tri(add(A, f, s * 0.04), add(C, f, s * 0.04), add(T, f, s * 0.04), mul(f, s), o.rib, 0.8);
        b.quad(add(C, f, -0.04), add(C, f, 0.04), add(T, f, 0.04), add(T, f, -0.04), add(out, UP), o.rib);
      }
    }
    if (b.fine && h0 > 1.1 && h1 > 1.1) b.bar(P(d0, 0.05, 0.6), P(d1, 0.05, 0.6), 0.1, 0.1, o.rib, out);
    const clear = o.hang !== undefined && r.at(d0) > o.hang && h0 > 0.75;
    if (clear && o.band !== undefined) {
      const y0 = Math.min(h0, h1) - 0.36, y1 = y0 + 0.26;
      b.use(step, 0.26, i);
      b.quad(P(d0 + 0.1, 0.07, y0), P(d1 - 0.1, 0.07, y0), P(d1 - 0.1, 0.07, y1), P(d0 + 0.1, 0.07, y1), inn, M.hazard(o.band, 0.6), [0, 0, step - 0.2, 0, step - 0.2, 0.26, 0, 0.26]);
      b.use();
    } else if (clear && (i + o.i) % 2 === 0) {
      // Tyre fenders hung inside the hold.
      const c = (d0 + d1) / 2, f2 = facing(l, c, -0.12, Math.min(0.62, h0 - 0.42));
      b.ring(f2, 0.3, 0.13, M.rubber(0x232324));
      if (b.fine) b.t(f2.p(0, 0.36, 0), P(c, 0.1, h0 + 0.05), 0.022, M.rope(0x6a604e), 3);
    }
    if (o.rail && e0 > 0.9 && e1 > 0.9) {
      b.t(P(d0, e0 - 0.12, G), P(d0, e0 - 0.12, G + 0.85), 0.025, o.rail, 4);
      for (const y of [0.45, 0.85]) b.t(P(d0, e0 - 0.12, G + y), P(d1, e1 - 0.12, G + y), 0.022, o.rail, 4);
    }
    if (e0 > 1.1 && (i + o.i) % 3 === 1) fender(b, facing(l, (d0 + d1) / 2, e0 + 0.2, 0.22).child(0, 0, 0, Math.PI), 0.36, 0.15);
    if (e0 > 1.1 && (i + o.i) % 5 === 3) bitt(b, P((d0 + d1) / 2, e0 - 0.35, G));
  }
  for (const [d, sg] of [[0, -1], [L, 1]] as const) {
    if ((sg < 0 && off > 0.5) || (sg > 0 && full.line.length - off - L > 0.5)) continue;
    const f = mul(norm(sub(l.at(Math.min(L, d + 1)), l.at(Math.max(0, d - 1)))), sg), h = H(d), e = E(d);
    b.quad(l.at(d, 0.1, -0.6), l.at(d, e, -0.6), l.at(d, e, G), l.at(d, 0.1, G), f, o.hull);
    b.quad(l.at(d, 0.1, G), l.at(d, 0.22, G), l.at(d, 0.22, h), l.at(d, 0.1, h), f, o.hull);
    b.quad(l.at(d, 0.1, -0.1), l.at(d, 0.22, -0.1), l.at(d, 0.22, G), l.at(d, 0.1, G), f, o.hull);
  }
  if (b.fine) w.wake(l.samples(5, 1.4), 0.1, 0.8, 0.6);
}

/** Mooring winch on the side deck. */
function winch(b: B, f: Frame, m: Mat) {
  b.box(f, 0, 0.08, 0, 1.3, 0.16, 0.7, m);
  for (const s of [-0.5, 0.5]) b.box(f, s, 0.4, 0, 0.1, 0.6, 0.6, m);
  b.g.tube(f.p(-0.45, 0.45, 0), f.p(0.45, 0.45, 0), 0.24, 0.24, M.rope(0x7a6c54), b.fine ? 10 : 6);
  b.box(f, 0.85, 0.3, 0, 0.4, 0.45, 0.45, M.paint(0x4a5048));
}

/** Coil of mooring rope on the deck. */
function coil(b: B, p: V3) {
  const f = Frame.at(p, 0), m = M.rope(0x8a7a5c);
  b.turn(f, [[0.34, 0, 0.34, 0.16, m], [0.34, 0.16, 0.16, 0.18, m], [0.16, 0.18, 0.14, 0.02, shade(m, 0.6)]], 10);
}

/** Low lighter heaped with sand, moored alongside. */
function lighter(w: Works, b: B, f: Frame, hull: Mat, cap: Mat) {
  const hx = 7, hz = 2.4, G = 0.7;
  b.box(f, 0, (G - 0.6) / 2, 0, hx * 2, G + 0.6, hz * 2, hull, 0.06);
  for (const s of [-1, 1]) {
    b.box(f, 0, G + 0.35, s * (hz - 0.5), hx * 2 - 2.4, 0.7, 0.12, hull);
    b.box(f, 0, G + 0.73, s * (hz - 0.5), hx * 2 - 2.3, 0.08, 0.24, cap, 0, true);
    b.box(f, s * (hx - 1.2), G + 0.35, 0, 0.12, 0.7, hz * 2 - 1, hull);
    b.bar(f.p(-hx, G - 0.12, s * (hz + 0.05)), f.p(hx, G - 0.12, s * (hz + 0.05)), 0.14, 0.2, M.rubber(0x1e1e1e));
    if (b.fine) for (let x = -hx + 1.6; x < hx - 1.4; x += 1.2) b.bar(f.p(x, G, s * (hz - 0.15)), f.p(x, G + 0.65, s * (hz - 0.44)), 0.08, 0.08, hull, f.x);
    for (const x of [-hx + 0.6, hx - 0.6]) bitt(b, f.p(x, G, s * (hz - 0.6)));
  }
  for (const x of [-4, 0, 4]) fender(b, f.child(x, 0.35, hz + 0.2), 0.36, 0.15);
  const heap = (u: number, v: number): V3 => {
    const x = lerp(-hx + 1.3, hx - 1.3, u), z = lerp(-hz + 0.6, hz - 0.6, v);
    const across = 1 - Math.abs(v * 2 - 1) ** 1.6, along = Math.min(1, Math.min(u, 1 - u) * 5);
    return f.p(x, G + 0.5 + (0.75 + 0.3 * Math.sin(u * 9.4)) * across * along, z);
  };
  b.grid(b.fine ? 16 : 6, b.fine ? 6 : 2, heap, M.sand(0xa69278), UP, (u, v) => [u * 12, v * 4], (_u, v) => 0.75 + 0.25 * (1 - Math.abs(v * 2 - 1)));
  if (b.fine) w.foam(f, hx, hz, 1, 0.7);
}

export function barge(S: Branch): Dressing {
  const wy = S.p(S.len / 2)[1];
  const g1 = S.clearAt(S.join, 2.5, -1);
  const room = (side: number) => (s: number) => (side === S.outer ? 1.3 : clamp(S.gap(S.out(s, side, 0), s), 0.4, 1.3));
  const walls = S.cut([], -2, S.len + 2, -0.15, 2.0, -1.2, 2.6);
  // Material 10 is the sand heaped against the walls, which stays.
  const cut: TracksideCut = { ...walls, hit: (x, y, z, v, g) => { const m = g.attributes.aM?.getX(v); return m !== undefined && m !== 10 && walls.hit(x, y, z, v, g); } };
  const sand = S.pi.p.samples.filter((q) => q.surface === 'sand'), sand0 = sand[0]?.s ?? 20, sand1 = sand[sand.length - 1]?.s ?? 48;
  return {
    label: { id: S.id, side: S.outer, scheme: { bg: '#2e3032', fg: '#eeece6', acc: '#c8a860' } },
    cuts: S.stockCuts(),
    own: [{ root: ROOT, cut }],
    build(w: Works) {
      w.water = wy;
      const hull = w.open ? M.hull(0x46586a, 0.5) : M.hull(0x5c6264, 0.7), rib = w.open ? M.hull(0x3e4e5e, 0.5) : M.hull(0x5a504a, 0.8);
      const cap = M.paint(w.open ? 0xb8b8b2 : 0x9a8450, 0.6), low = w.open ? 0.9 : 1.15;
      // The wall keeps its height only where sand is heaped against it.
      const top = (s: number) => lerp(low, 1.45, clamp(Math.min(s - sand0 + 6, sand1 + 8 - s) / 6, 0, 1));
      let i = 0, inner0 = S.fork;
      for (const side of [1, -1]) for (const [a, c] of walledRuns(S, side)) {
        if (side === S.inner) inner0 = Math.min(inner0, a);
        const full = S.edge(a, c, side, 0, 2.5);
        for (const r of S.pieces(full, 20)) {
          const k = i++;
          w.draw(S.key((r.s0 + r.s1) / 2), 200 + k, (b) => holdWall(w, b, r, full, room(side), top, { hull, rib, cap, i: k, rail: w.open && r.s0 > sand1 + 8 ? M.paint(0xb0b2b0) : undefined, hang: sand1 + 6, band: w.open && side === S.inner ? 0xa88a40 : undefined }));
        }
      }
      // Tyre cushion where the inner wall begins.
      if (!S.gateNose) put(w, S, inner0, S.across(inner0 + 0.5, S.inner * (S.hw(inner0 + 0.5, S.inner) + 0.35)), (b, f) => {
        b.box(f, 0, -0.2, 0.7, 1.3, 0.6, 1.8, hull, 0.05);
        for (const [x, z] of [[0, 1.2], [-0.34, 0.55], [0.34, 0.55]]) b.tyres(f.p(x!, 0.1, z!), 3);
        if (b.fine) w.foam(f.child(0, 0, 0.7), 0.65, 0.9, 0.7, 0.6);
      });
      for (const s of [sand1 + 14, g1 - 6]) {
        if (s > S.start + 4 && s < g1 + 4) put(w, S, s, S.beside(s, S.outer, 0.85, 0, 0.5), (b, f) => { winch(b, f, M.paint(0x5a5e5e)); coil(b, f.p(-1.8, 0, 0)); });
      }
      if (!w.open) {
        // One loaded lighter lies alongside where the water is clear.
        for (const sd of [S.outer, S.inner]) {
          let at = -1;
          for (let s = sand1 + 10; s < g1 + 6 && at < 0; s += 4) if ([-7, -3.5, 0, 3.5, 7].every((d) => [2.6, 4.8, 7.2].every((e) => S.free(S.out(s + d, sd, e), 0.6, { wet: true })))) at = s;
          if (at < 0) continue;
          put(w, S, at, S.beside(at, sd, 4.8), (b, f) => {
            lighter(w, b, f, M.hull(0x4a4c4c, 0.85), cap);
            for (const k of [-1, 1]) { const p = f.p(k * 6.4, 1.1, 1.8), q = S.loc(p[0], p[1], p[2], at).s; cable(b, p, S.out(q + (q - at) * 0.4, sd, 1.0, 0.9), 0.03, M.rope(0x8a7a5c), 0.3); }
          });
          break;
        }
      }
      const x = g1 - 12;
      put(w, S, x, faceBack(S, x, S.outer, 2.3, 30, true), (b, f) => {
        b.box(f, 0, -0.15, 0, 2.0, 0.7, 1.2, hull, 0.05);
        if (b.fine) w.foam(f, 1, 0.6, 0.7, 0.6);
        totem(w, b, f.child(0, 0.2, 0), w.signs.exit[S.id]!, { h: 2.0, drop: 0 });
      });
      w.water = LAND;
    },
  };
}
