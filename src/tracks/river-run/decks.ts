// The two shortcuts across the Boat Quay basin: a landing stage paved in grey granite over a dark
// float, with tyre fenders, lamp columns and life rings, and a sand barge with tall, dark, closely ribbed steel walls, large tyre fenders
// and muted sand heaped inside.
// The kit keeps the jetty's metal balustrade, lamps and boost pad.
import type { Track, TrackSample, Vec3 } from '../../sim/track';
import { add, cross, mix, norm, sub, UP, type Soup, type V } from './meshkit';
import { M } from './surface';

const v = (p: Vec3): V => [p.x, p.y, p.z];
const LIFT = 0.035;
const SAND = 0xa69278, STEEL = 0x222426, RIB = 0x2e3032;
/** Height of the barge walls above the deck and how far its hull reaches out from the wall line. */
const HOLD = 1.9;
export const BARGE_SIDE = 1.3;

export function buildDecks(g: Soup, track: Track, water: number, fine: boolean) {
  for (const p of track.data.paths) if (p.branch) {
    const barge = p.id === 'barge-cut';
    if (!barge && p.id !== 'jetty-cut') continue;
    const S = p.samples, step = Math.max(1, Math.round((fine ? 2 : 4) / p.spacing));
    const rows: TrackSample[] = S.filter((_, i) => i % step === 0 || i === S.length - 1);
    const edge = (m: TrackSample, sg: number) => m.halfWidth + (sg > 0 ? m.shoulderL : m.shoulderR);
    const walled = (m: TrackSample, sg: number) => (sg > 0 ? m.wallL : m.wallR);
    const at = (m: TrackSample, o: number, h = LIFT) => v(track.pointAt(p.index, m.s, o, h));
    const out = (m: TrackSample, sg: number): V => [m.left.x * sg, 0, m.left.z * sg];
    const low = (q: V): V => [q[0], water - 0.6, q[2]];
    // Where the mouth overlaps the main lane the river stays open; the deck begins at the lane's edge.
    const inner = -p.branch.side;
    const inLane = (m: TrackSample, o: number) => {
      const q = track.pointAt(p.index, m.s, o), c = track.sampleAt(0, m.mainS);
      return Math.abs((q.x - c.pos.x) * c.left.x + (q.z - c.pos.z) * c.left.z) < c.halfWidth;
    };
    const reach = rows.map((m) => {
      const e = edge(m, inner);
      if (walled(m, inner) || !inLane(m, inner * e)) return e;
      let a = -edge(m, -inner), b = e;
      if (inLane(m, inner * a)) return a;
      for (let i = 0; i < 10; i++) { const h = (a + b) / 2; if (inLane(m, inner * h)) b = h; else a = h; }
      return a;
    });
    const lim = (i: number, sg: number) => (sg === inner ? reach[i] : edge(rows[i], sg));
    // Distance from each row to the nearer end of its walled run.
    const runIn = (sg: number) => {
      const d = rows.map((m) => (walled(m, sg) ? Infinity : -1));
      for (let i = 0; i < rows.length; i++) if (d[i] >= 0) d[i] = i === 0 || d[i - 1] < 0 ? 0 : d[i - 1] + rows[i].s - rows[i - 1].s;
      let e = -1;
      for (let i = rows.length - 1; i >= 0; i--) { e = d[i] < 0 ? -1 : e < 0 ? 0 : e + rows[i + 1].s - rows[i].s; if (e >= 0) d[i] = Math.min(d[i], e); }
      return d;
    };
    const runs = { [1]: runIn(1), [-1]: runIn(-1) } as Record<number, number[]>;
    // The hull narrows where its inner side meets the main lane.
    const room = (m: TrackSample, sg: number) => {
      if (sg !== inner) return BARGE_SIDE;
      const q = track.pointAt(p.index, m.s, sg * edge(m, sg)), c = track.sampleAt(0, m.mainS);
      return Math.max(0.4, Math.min(BARGE_SIDE, Math.abs((q.x - c.pos.x) * c.left.x + (q.z - c.pos.z) * c.left.z) - c.halfWidth));
    };
    const height = (i: number, sg: number) => 0.8 + (HOLD - 0.8) * Math.min(1, Math.max(0, runs[sg][i]) / 8);

    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i], b = rows[i + 1];
      if (lim(i, 1) + lim(i, -1) < 0.05 && lim(i + 1, 1) + lim(i + 1, -1) < 0.05) continue;
      const sandy = barge && a.surface === 'sand';
      const C = 2;
      for (let c = 0; c < C; c++) {
        const o = (j: number, k: number) => -lim(j, -1) + ((lim(j, 1) + lim(j, -1)) * k) / C;
        const q = [at(a, o(i, c)), at(a, o(i, c + 1)), at(b, o(i + 1, c + 1)), at(b, o(i + 1, c))];
        const uv: [number, number][] = [[o(i, c), a.s], [o(i, c + 1), a.s], [o(i + 1, c + 1), b.s], [o(i + 1, c), b.s]];
        if (sandy) g.surf(M.sand, 0.95).paint(SAND);
        else if (barge) g.surf(M.hull, 0.75, 0.2).paint(0x4a4846);
        else g.surf(M.deck, 0.8).paint(0x9a9894);
        g.face(q, UP, 1, uv);
      }
      for (const sg of [-1, 1]) {
        if (!walled(a, sg) || !walled(b, sg)) continue;
        const ea = at(a, sg * edge(a, sg)), eb = at(b, sg * edge(b, sg)), n = out(a, sg);
        const nb = out(b, sg), ext = barge ? room(a, sg) : 0.5, extB = barge ? room(b, sg) : 0.5;
        const fa = add(ea, n, ext), fb = add(eb, nb, extB);
        const inn: V = [-n[0], 0, -n[2]];
        const prev = rows[i - 1], next = rows[i + 2];
        const starts = !prev || !walled(prev, sg), ends = !next || !walled(next, sg);
        const along = norm(sub(eb, ea)), back: V = [-along[0], 0, -along[2]];
        if (barge) {
          // The walls rise from a raked end over the first and last few metres of each run.
          const ha = height(i, sg), hb = height(i + 1, sg);
          // Offsets past the plating scale with the room available.
          const sc = (o: number, e: number) => (o <= 0.25 ? o : 0.25 + ((o - 0.25) * (e - 0.25)) / (ext - 0.25));
          const A = (o: number, h: number) => add(add(ea, n, o), UP, h), B = (o: number, h: number) => add(add(eb, nb, sc(o, extB)), UP, h);
          const uv = (h0: number, h1: number, t0: number, t1: number): [number, number][] => [[a.s, h0 - t0], [b.s, h0 - t1], [b.s, h1 - t1], [a.s, h1 - t0]];
          const G = 0.55; // gunwale above the deck
          // Inner plating.
          g.surf(M.hull, 0.7, 0.25).paint(STEEL).face([A(0.05, -0.1), B(0.05, -0.1), B(0.05, hb), A(0.05, ha)], inn, [0.65, 0.65, 1, 1], uv(-0.1, ha, ha, hb));
          // Outer plating above the gunwale, the side deck and the hull.
          g.face([A(0.25, G), B(0.25, G), B(0.25, hb), A(0.25, ha)], n, [0.7, 0.7, 1, 1], uv(G, ha, ha, hb));
          g.paint(0x4a4a4a).face([A(0.25, G), B(0.25, G), B(ext, G), A(ext, G)], UP, 1, [[a.s, 0], [b.s, 0], [b.s, 1], [a.s, 1]]);
          g.paint(STEEL).face([low(fa), low(fb), B(ext, G), A(ext, G)], n, [0.6, 0.6, 1, 1], uv(-0.6, G, G, G));
          // Capping rail and rubbing strake.
          g.surf(M.metal, 0.6, 0.3).paint(0x4a4c4e).beam(A(0.15, ha), B(0.15, hb), 0.3, 0.08);
          g.surf(M.rubber, 0.8).paint(0x1e1e1e).beam(A(ext + 0.04, G - 0.08), B(ext + 0.04, G - 0.08), 0.14, 0.18);
          // Closely spaced ribs: flat stiffeners inside, raking buttresses outside.
          const ribs = Math.max(1, Math.round((b.s - a.s) / (fine ? 1.0 : 1.4)));
          g.surf(M.metal, 0.65, 0.3).paint(RIB);
          for (let r = 0; r < ribs; r++) {
            const t = r / ribs, h = ha + (hb - ha) * t, e0 = mix(ea, eb, t), nn = norm(mix(n, nb, t));
            const Q = (o: number, y: number, w = 0) => add(add(add(e0, nn, o), along, w), UP, y);
            g.beam(Q(0.03, -0.05), Q(0.03, h - 0.05), 0.1, 0.1);
            if (h > G + 0.3 && ext > 0.9) {
              const w = 0.06, top = h - 0.08;
              for (const sd of [-1, 1]) g.face([Q(0.25, G, sd * w), Q(ext - 0.35, G, sd * w), Q(0.4, top, sd * w), Q(0.25, top, sd * w)], sd > 0 ? along : back, [0.7, 0.7, 1, 1]);
              g.face([Q(ext - 0.35, G, -w), Q(ext - 0.35, G, w), Q(0.4, top, w), Q(0.4, top, -w)], nn);
            }
          }
          if (fine && ha > 1.6 && hb > 1.6) g.beam(A(0.3, 1.2), B(0.3, 1.2), 0.1, 0.1);
          for (const [on, E, h, dir] of [[starts, A, ha, back], [ends, B, hb, along]] as const) if (on) {
            g.surf(M.hull, 0.7, 0.25).paint(STEEL).face([E(0.05, -0.6), E(ext, -0.6), E(ext, G), E(0.05, G)], dir, 0.85, [[0, -1.2], [ext, -1.2], [ext, 0], [0, 0]]);
            g.face([E(0.05, G), E(0.25, G), E(0.25, h), E(0.05, h)], dir, 0.9, [[0, -1], [0.2, -1], [0.2, 0], [0, 0]]);
          }
          // Large tyre fenders hung in pairs.
          if (i % (fine ? 4 : 2) === 1 && ext > 1.2 && extB > 1.2) {
            const c = add(mix(A(ext + 0.2, 0.3), B(ext + 0.2, 0.3), 0.5), UP, 0);
            for (const o of fine ? [-0.65, 0.65] : [0]) {
              const q = add(c, along, o);
              g.surf(M.rubber, 0.9).paint(0x222222).torus(q, n, 0.42, 0.19, fine ? 14 : 8, fine ? 6 : 4);
              if (fine) g.surf(M.cloth, 0.9).paint(0x6a604e).tube(add(q, UP, 0.45), add(add(q, n, -0.35), UP, 0.75), 0.025, 0.025, 4);
            }
          }
          if (fine && i % 10 === 7 && ext > 1.2) g.surf(M.metal, 0.6, 0.4).paint(0x2c2c2c).round(A(ext - 0.2, G), [[0.14, 0], [0.12, 0.4], [0.18, 0.45], [0.18, 0.5], [0, 0.52]], 8);
        } else {
          // Pale edge kerb over a dark float, with a rubber fender strip.
          g.surf(M.concrete, 0.85).paint(0xb4b2ac).face([ea, eb, fb, fa], UP);
          const mid = (q: V): V => [q[0], q[1] - 0.12, q[2]];
          g.face([mid(fa), mid(fb), fb, fa], n);
          g.surf(M.metal, 0.7, 0.2).paint(0x2e3236).face([low(fa), low(fb), mid(fb), mid(fa)], n, [0.6, 0.6, 1, 1]);
          g.surf(M.rubber, 0.85).paint(0x1c1c1c).beam(add(add(fa, n, 0.06), UP, -0.02), add(add(fb, nb, 0.06), UP, -0.02), 0.14, 0.2);
          if (i % (fine ? 8 : 4) === 3) {
            // Slim lamp column with a tall diffuser, as at the North Boat Quay pier.
            const o = add(mix(fa, fb, 0.5), n, -0.12), seg = fine ? 8 : 5;
            g.surf(M.metal, 0.6, 0.3).paint(0x4a4e52).tube(o, add(o, UP, 3.6), 0.07, 0.07, seg);
            g.surf(M.plain, 0.4, 0, 1.3).paint(0xffe6c4).tube(add(o, UP, 3.6), add(o, UP, 4.3), 0.07, 0.07, seg);
            g.surf(M.metal, 0.6, 0.3).paint(0x4a4e52).tube(add(o, UP, 4.3), add(o, UP, 4.34), 0.075, 0.075, seg, true);
          }
          if (i % (fine ? 4 : 2) === 1) {
            const c = add(add(mix(fa, fb, 0.5), n, 0.16), UP, 0.02);
            g.surf(M.rubber, 0.9).paint(0x202020).torus(c, n, 0.24, 0.1, fine ? 12 : 8, 4);
          }
          if (fine && i % 8 === 7) {
            // Life ring on the rail.
            const c = add(add(mix(ea, eb, 0.5), n, 0.22), UP, 0.75);
            g.surf(M.vivid, 0.5).paint(0xd85a28).torus(c, n, 0.26, 0.07, 12, 5);
            g.paint(0xe8e8e4); for (const y of [-0.26, 0.26]) g.tube(add(add(c, UP, y), along, -0.04), add(add(c, UP, y), along, 0.04), 0.076, 0.076, 6);
          }
        }
      }
    }
    if (barge) sandHeaps(g, track, p.index, S, fine);
  }
}

/** A continuous bank of sand against each wall of the hold, rising into conical heaps, outside the driving line. */
function sandHeaps(g: Soup, track: Track, pi: number, S: TrackSample[], fine: boolean) {
  const sandy = S.filter((m) => m.surface === 'sand');
  if (!sandy.length) return;
  const s0 = sandy[0].s, s1 = sandy[sandy.length - 1].s + 3;
  // Ragged spill where the sand meets the steel deck.
  const last = S.find((m) => m.s > s0 && m.surface !== 'sand')?.s ?? s1;
  for (const [s, dir] of [[s0, -1], [last, 1]]) {
    const m = track.sampleAt(pi, s + dir * 2), e = m.halfWidth, n = fine ? 24 : 12;
    if (!m.wallL || !m.wallR) continue;
    const Q = (i: number, out: boolean): [V, [number, number]] => {
      const o = -e + (2 * e * i) / n, ss = s + dir * (out ? 0.6 + 1.4 * Math.abs(Math.sin(i * 1.9 + dir) * Math.cos(i * 0.7)) : -0.3);
      return [v(track.pointAt(pi, ss, o, LIFT + 0.012)), [o, ss]];
    };
    g.surf(M.sand, 0.95).paint(SAND);
    for (let i = 0; i < n; i++) { const q = [Q(i, false), Q(i + 1, false), Q(i + 1, true), Q(i, true)]; g.face(q.map((c) => c[0]), UP, [1, 1, 0.8, 0.8], q.map((c) => c[1])); }
  }
  for (const sg of [-1, 1]) {
    const ok = S.filter((m) => m.s >= s0 && m.s <= s1 && (sg > 0 ? m.wallL : m.wallR));
    if (ok.length < 4) continue;
    const a = ok[0].s + 2, b = ok[ok.length - 1].s, L = b - a;
    if (L < 6) continue;
    const peaks = Math.max(1, Math.round(L / 9));
    const NU = Math.round(L / (fine ? 0.6 : 1.2)), NV = fine ? 6 : 3;
    const crest = (s: number) => {
      let h = 0.4;
      for (let k = 0; k < peaks; k++) {
        const c = a + ((k + 0.5 + (sg > 0 ? 0.15 : -0.1)) * L) / peaks, top = 0.95 + ((k * 7 + (sg > 0 ? 3 : 0)) % 4) * 0.1;
        const d = Math.abs(s - c) / 5;
        if (d < 1) h = Math.max(h, 0.4 + (top - 0.4) * Math.pow(1 - d, 1.2) * (1 + d * 0.8));
      }
      return h * Math.min(1, (s - a) / 3, (b - s) / 3);
    };
    const Q = (i: number, j: number): V => {
      const s = a + (L * i) / NU, w = j / NV, h = crest(s), e = track.sampleAt(pi, s).halfWidth + 0.08;
      const wid = Math.min(1.2, 0.2 + h * 0.8), lump = 0.03 * Math.sin(s * 1.7 + j) * (1 - w) * Math.min(1, h * 2);
      return v(track.pointAt(pi, s, sg * (e - w * wid), LIFT - 0.04 + h * Math.pow(1 - w, 1.15) + lump));
    };
    const N = (i: number, j: number): V => {
      const p = sub(Q(Math.min(NU, i + 1), j), Q(Math.max(0, i - 1), j)), q = sub(Q(i, Math.min(NV, j + 1)), Q(i, Math.max(0, j - 1)));
      const n = norm(cross(p, q)); return n[1] < 0 ? [-n[0], -n[1], -n[2]] : n;
    };
    g.surf(M.sand, 0.95).paint(SAND, 1.08);
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const K = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const q = K.map(([x, y]) => Q(x, y));
      g.face(q, UP, K.map(([, y]) => 1.05 - (0.15 * y) / NV), K.map(([x, y]) => [sg * 10 + y * 0.3, a + (L * x) / NU] as [number, number]), K.map(([x, y]) => N(x, y)));
    }
  }
}
