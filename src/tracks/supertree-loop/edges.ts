// Planted edges of Canopy Afterglow: stone planter walls in place of the kit's hedges, and
// planting behind the kit's fences and balustrades, filled with plants from the vegetation library.
import type { TrackPath, TrackSample } from '../../sim/track/types';
import { buildClutter, groundLight } from './clutter';
import { add, len, lift, mix, mul, norm, sub, type Mesh3, type V } from './mesh';
import { edgeOf as anyEdge, held, lookOf, type EdgeKind } from './plan';
import { MAT } from './shading';
import { edgeDist, outDir, pt, walled, type Site } from './site';

// Outside the held stretches verges.ts draws the kerbs and verges.
const edgeOf = (q: TrackSample, side: number): EdgeKind => (q.style === 'lawncut' || q.style === 'shore' || held(q.mainS) ? anyEdge(q, side) : 'none');

interface St { o: V; out: V; v: number; q: TrackSample }
const STONE = 0x66635e, CAP = 0x6e6b66, IRON = 0x2c2e30;
const P = (s: St, o: number, y: number): V => [s.o[0] + s.out[0] * o, s.o[1] + y, s.o[2] + s.out[2] * o];

function resample(st: St[], step: number): St[] {
  const a = st[0].v, L = st[st.length - 1].v - a, n = Math.max(1, Math.round(L / step)), out: St[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const v = a + (L * i) / n;
    while (j < st.length - 2 && st[j + 1].v < v) j++;
    const A = st[j], B = st[j + 1], t = Math.min(1, Math.max(0, (v - A.v) / Math.max(1e-6, B.v - A.v)));
    out.push({ o: mix(A.o, B.o, t), out: norm(mix(A.out, B.out, t)), v, q: t < 0.5 ? A.q : B.q });
  }
  return out;
}

/** Chamfered block along the edge line between two stations, rising `h` from `y`. */
function span(g: Mesh3, A: St, B: St, o: number, y: number, w: number, h: number, gap = 0, ch = 0.03) {
  const a = P(A, o, y), b = P(B, o, y), f = norm(sub(b, a));
  g.block(add(a, f, gap), add(b, f, -gap), w, h, ch, A.v);
}
const bend = (q: TrackSample) => Math.abs(q.curvature) > 0.014;

function planter(S: Site, st: St[], path: number, side: number) {
  const ps = resample(st, 3), r = S.rnd, look = lookOf(st[0].q);
  const deep = (s: St) => { const p = P(s, 2.2, 0); return !S.crowded(path, s.q.s, side) && S.free(p[0], p[2], 1.2, p[1]); };
  for (let i = 0; i < ps.length - 1; i++) {
    const s = ps[i], n = ps[i + 1], g = S.g(s.o); g.base = s.o[1];
    const D = deep(s) && deep(n) ? 1.9 : 0.5;
    // Wall blocks and overhanging coping, each its own stone, with a pier every third bay.
    g.use(MAT.stone, STONE, 1, r()); span(g, s, n, 0.2 + r() * 0.012, -0.8, 0.4, 1.3, 0.01, 0);
    for (let k = 0; k < 2; k++) {
      const a = { ...s, o: mix(s.o, n.o, k / 2), v: s.v + k * 1.5 }, b = { ...s, o: mix(s.o, n.o, (k + 1) / 2) };
      // Coping stones sit a few millimetres out of true.
      g.use(MAT.stone, CAP, 0, r()); span(g, a, b, 0.195 + r() * 0.014, 0.495 + r() * 0.01, 0.5, 0.1, 0.008 + r() * 0.01, 0.025);
    }
    if (i % 3 === 0) {
      const f = norm(sub(n.o, s.o)), c = P(s, 0.2, -0.8);
      g.use(MAT.stone, STONE, 0, r()).block(c, add(c, f, 0.55), 0.5, 1.46, 0);
      g.use(MAT.stone, CAP, 0, r()).block(lift(add(c, f, -0.03), 1.46), lift(add(c, f, 0.58), 1.46), 0.56, 0.08, 0.025);
      const m = add(P(s, -0.055, 0.36), f, 0.12);
      g.use(MAT.glow, bend(s.q) ? 0xffb870 : 0xffe6c8, 1.4).beam(m, add(m, f, 0.35), 0.02, 0.07);
    }
    if (D < 1) continue;
    const foot = Math.min(S.ground(...xz(P(s, D, 0))), s.o[1]) - s.o[1] - 0.3;
    g.use(MAT.stone, STONE, 0, r()); span(g, s, n, D, foot, 0.25, 0.55 - foot, 0, 0);
    g.use(MAT.soil, 0x4a3828);
    g.sweep([s, n], [[0.4, 0.46], [D, 0.46]]);
    if (i === 0 || !deep(ps[i - 1])) { g.use(MAT.stone, STONE); g.block(P(s, 0.3, foot), P(s, D, foot), 0.25, 0.55 - foot); }
    if (i === ps.length - 2 || !deep(ps[i + 2])) { g.use(MAT.stone, STONE); g.block(P(n, 0.3, foot), P(n, D, foot), 0.25, 0.55 - foot); }
    // Drifts of one species, with a taller accent now and then.
    const drift = look.plants[Math.floor(s.v / 14 + side * 2 + 8) % look.plants.length];
    const count = [1, 2, 3, 4, 4][S.level];
    for (let k = 0; k < count; k++) {
      const c = mix(P(s, 0, 0.44), P(n, 0, 0.44), (k + 0.5) / count);
      S.plant(r() < 0.75 ? drift : look.plants[Math.floor(r() * look.plants.length)], add(c, s.out, 0.85 + r() * 0.6), 0.6 + r() * 0.3);
    }
    if (i % 6 === 3 && S.rich) S.plant(s.q.style === 'heritage' ? 'red-sealing-wax-palm' : 'golden-cane-palm', P(s, 1.3, 0.44), 0.55 + r() * 0.15);
  }
}
const xz = (p: V): [number, number] => [p[0], p[2]];

/** Low kerb edging the open paths. Where onlookers stand, a slim steel rail holds them back. */
function kerb(S: Site, st: St[], path: number, side: number) {
  const ps = resample(st, S.rich ? 2 : 3), r = S.rnd;
  for (let i = 0; i < ps.length - 1; i++) {
    const s = ps[i], n = ps[i + 1], g = S.g(s.o); g.base = s.o[1];
    const b = P(s, 0.6, 0), foot = Math.max(-4, Math.min(-0.4, S.ground(b[0], b[2]) - s.o[1] - 0.3));
    g.use(MAT.stone, CAP, 0, r()); span(g, s, n, 0.12 + r() * 0.01, foot, 0.24, 0.14 - foot + r() * 0.008, 0.008, S.rich ? 0.025 : 0);
    if (S.crowded(path, s.q.s, side, 2)) {
      g.use(MAT.metal, IRON, 0.4);
      g.beam(P(s, 0.12, 0.1), P(s, 0.12, 1.0), 0.05);
      g.tube([P(s, 0.12, 1.0), P(n, 0.12, 1.0)], 0.03, 5);
      g.tube([P(s, 0.12, 0.55), P(n, 0.12, 0.55)], 0.015, 4);
    } else if (bend(s.q) && i % 3 === 0) {
      g.use(MAT.glow, 0xffb870, 1.4); span(g, { ...s }, { ...s, o: mix(s.o, n.o, 0.25) }, -0.005, 0.05, 0.02, 0.05, 0, 0);
    }
  }
}

function runsOf(p: TrackPath, side: number, kind: EdgeKind, fn: (st: St[]) => void, skip: (s: number) => boolean) {
  const S = p.samples, n = p.closed ? S.length : S.length - 1;
  let cur = false, run: St[] = [];
  const stOf = (i: number, v: number): St => { const q = S[i % S.length]; return { o: pt(q, side * edgeDist(q, side), 0.02), out: outDir(q, side), v, q }; };
  const flush = (i: number) => { if (cur && run.length) { run.push(stOf(i, i * p.spacing)); fn(run); } run = []; };
  for (let i = 0; i < n; i++) {
    const q = S[i], key = walled(q, side) && edgeOf(q, side) === kind && !skip(q.s);
    if (cur && (key !== cur || run.length * p.spacing > 120 || q.style !== run[0].q.style)) flush(i);
    cur = key;
    if (cur) run.push(stOf(i, i * p.spacing));
  }
  flush(n);
}

/** Caged lantern standing on `o`. */
export function lantern(g: Mesh3, o: V, r: number, h: number, color: number, glow = 3) {
  g.use(MAT.metal, IRON, 0.5);
  g.lathe(o, [[0.01, 0], [r * 0.7, 0.02], [r * 0.8, h * 0.12]], 8);
  g.lathe(o, [[r * 1.15, h * 0.85], [r * 0.5, h], [0.01, h * 1.12]], 8);
  for (let k = 0; k < 4; k++) { const a = k * 1.5708 + 0.78, c: V = [o[0] + Math.cos(a) * r, o[1], o[2] + Math.sin(a) * r]; g.beam(lift(c, h * 0.1), lift(c, h * 0.86), 0.025); }
  g.use(MAT.glow, color, glow);
  g.lathe(o, [[r * 0.75, h * 0.12], [r * 0.95, h * 0.5], [r * 0.85, h * 0.86]], 8);
}

/** Planting behind the kit's barriers: on the ground where it lies near road level, in separate stone troughs where it drops away. */
function verges(S: Site, p: TrackPath, side: number) {
  const r = S.rnd, step = [4.5, 2.4, 1.5, 1.2, 1.0][S.level];
  const IN = 0.7, OUT = 2.3, BAY = S.rich ? 12 : 16, LEN = 7.5;
  const dropAt = (s: number, out = 1.6) => { const e = S.beside(p.index, s, side, out); return e[1] - S.ground(e[0], e[2]); };
  const open = (s: number) => {
    if (S.skipped(p.index, s)) return false;
    const q = S.t.sampleAt(p.index, s);
    const e = edgeOf(q, side);
    if ((e !== 'bed' && e !== 'kerb') || !walled(q, side) || S.crowded(p.index, s, side, 2)) return false;
    const far = S.beside(p.index, s, side, OUT + 0.3), drop = far[1] - S.ground(far[0], far[2]);
    return drop > -0.6 && drop < 4 && S.free(far[0], far[2], 1.5, far[1]);
  };
  const pick = (s: number) => { const look = lookOf(S.t.sampleAt(p.index, s)); return look.plants[Math.floor(s / 12 + (r() < 0.25 ? 1 : 0) + side + 5) % look.plants.length]; };
  const size = (sp: string) => (sp === 'fern-clump' || sp === 'ornamental-grass' || sp === 'ixora' ? 1.5 : 1.15) + r() * 0.35;
  const raised = new Set<number>();
  for (let k = 0, s0 = 2; s0 + LEN < p.length; k++, s0 += BAY) {
    if (![0, LEN / 2, LEN].every((d) => open(s0 + d))) continue;
    const drop = dropAt(s0 + LEN / 2), lit = k % (S.rich ? 2 : 3) === 0;
    if (drop < 1.1) {
      // A ground fitting now and then so the planting reads after dark.
      if (lit) { const c = S.beside(p.index, s0 + LEN / 2, side, 1.0); groundLight(S, [c[0], S.ground(c[0], c[2]), c[2]], true); }
      continue;
    }
    const mid = S.beside(p.index, s0 + LEN / 2, side, 1.6);
    if (S.isTaken(mid[0], mid[2], 3.5)) continue;
    raised.add(k);
    const N = S.rich ? 3 : 2, ch = S.rich ? 0.03 : 0;
    const st: St[] = Array.from({ length: N + 1 }, (_, i) => { const s = s0 + (LEN * i) / N; return { o: S.beside(p.index, s, side, 0), out: mul(S.left(p.index, s), side), v: s, q: S.t.sampleAt(p.index, s) }; });
    const g = S.g(mid); g.base = mid[1] - drop;
    const foot = -Math.max(dropAt(s0, OUT), dropAt(s0 + LEN, OUT), drop) - 0.4;
    for (let i = 0; i < N; i++) {
      const A = st[i], B = st[i + 1];
      g.use(MAT.stone, STONE, 1, r()); span(g, A, B, IN, foot, 0.3, 0.1 - foot, 0.01, 0);
      g.use(MAT.stone, STONE, 1, r()); span(g, A, B, OUT, foot, 0.3, 0.1 - foot, 0.01, 0);
      g.use(MAT.stone, CAP, 0, r()); span(g, A, B, IN, 0.1, 0.4, 0.09, 0.012, ch);
      g.use(MAT.stone, CAP, 0, r()); span(g, A, B, OUT, 0.1, 0.4, 0.09, 0.012, ch);
    }
    for (const e of [st[0], st[N]]) {
      g.use(MAT.stone, STONE, 0, r()).block(P(e, IN, foot), P(e, OUT, foot), 0.36, 0.1 - foot, 0);
      g.use(MAT.stone, CAP, 0, r()).block(P(e, IN - 0.2, 0.1), P(e, OUT + 0.2, 0.1), 0.46, 0.11, ch);
    }
    g.use(MAT.soil, 0x463a30).sweep(st, [[IN, 0.08], [OUT, 0.08]]);
    if (lit) groundLight(S, S.beside(p.index, s0 + 1, side, IN + 0.35, 0.08), true);
    for (let d = 0.7; d < LEN - 0.5; d += step * 0.7) {
      const sp = pick(s0 + d);
      S.plant(sp, S.beside(p.index, s0 + d, side, 1.3 + r() * 0.4, 0.05), size(sp) * 0.9);
    }
  }
  for (let s = r() * step; s < p.length; s += step * (0.75 + r() * 0.5)) {
    if (raised.has(Math.floor((s - 2) / BAY)) || !open(s - 1.5) || !open(s + 1.5)) continue;
    const e = S.beside(p.index, s, side, 1.2 + r() * 0.9), drop = e[1] - S.ground(e[0], e[2]);
    if (drop > 1.5 || S.isTaken(e[0], e[2], 0.2)) continue;
    let sp = pick(s);
    // Taller species where the ground sits lower, so the tops still clear the fence.
    if (drop > 0.8 && (sp === 'fern-clump' || sp === 'ornamental-grass')) sp = 'broadleaf-cluster';
    S.plant(sp, [e[0], e[1] - drop - 0.05, e[2]], Math.min(2.3, size(sp) * (1 + Math.max(0, drop) * 0.45)));
  }
  // A fuller second row, as the beds along the real paths are planted deep.
  if (S.level > 0) for (let s = r() * 3; s < p.length; s += step * 1.8) {
    if (edgeOf(S.t.sampleAt(p.index, s), side) !== 'kerb' || !open(s)) continue;
    const e = S.beside(p.index, s, side, 3.4 + r() * 1.2);
    if (!S.free(e[0], e[2], 2.5, e[1]) || S.isTaken(e[0], e[2], 0.5)) continue;
    const sp = ['broadleaf-cluster', 'heliconia', 'broadleaf-cluster', 'ti-plant'][Math.floor(r() * 4)];
    S.plant(sp, [e[0], S.ground(e[0], e[2]) - 0.05, e[2]], 1.5 + r() * 0.6);
  }
  // Taller accents further out, behind where onlookers stand.
  if (p.index === 0 && S.rich) for (let s = 20 + r() * 10; s < p.length; s += S.level > 2 ? 13 : 18) {
    const q = S.t.sampleAt(0, s);
    if (!lookOf(q).plants.length || S.skipped(0, s) || S.crowded(0, s, side, 10)) continue;
    const e = S.beside(0, s, side, 9 + r() * 5);
    if (!held(s)) continue;
    if (!S.free(e[0], e[2], 7, e[1]) || S.isTaken(e[0], e[2], 3)) continue;
    const y = S.ground(e[0], e[2]);
    const tall = q.style === 'grove' || q.style === 'shore' ? 'travellers-palm' : q.style === 'silverpath' ? 'foxtail-palm' : r() < 0.5 ? 'frangipani' : 'red-sealing-wax-palm';
    S.plant(tall, [e[0], y, e[2]], 0.8 + r() * 0.3);
    for (let k = 0; k < 5; k++) {
      const a = r() * 6.28, x = e[0] + Math.cos(a) * 1.8, z = e[2] + Math.sin(a) * 1.8;
      S.plant(k % 2 ? 'broadleaf-cluster' : 'fern-clump', [x, S.ground(x, z), z], 0.9 + r() * 0.4);
    }
  }
}

export function buildEdges(S: Site) {
  // Leave the kit's chevron boards clear.
  for (const c of S.t.data.corners) {
    if (c.turnDeg <= 40 || c.radius >= 110) continue;
    const n = Math.min(7, Math.max(2, Math.round(c.length / 18)));
    for (let j = 0; j < n; j++) { const b = S.beside(c.path, c.s0 + c.length * (0.25 + (0.6 * j) / (n - 1)), -c.dir, 1.7); S.take(b[0], b[2], 1.2); }
  }
  for (const p of S.t.data.paths) {
    for (const side of [1, -1]) {
      runsOf(p, side, 'planter', (st) => { if (len(sub(st[0].o, st[st.length - 1].o)) >= 1) planter(S, st, p.index, side); }, (s) => S.skipped(p.index, s));
      runsOf(p, side, 'kerb', (st) => { if (len(sub(st[0].o, st[st.length - 1].o)) >= 1) kerb(S, st, p.index, side); }, (s) => S.skipped(p.index, s));
    }
  }
  buildClutter(S);
  for (const p of S.t.data.paths) for (const side of [1, -1]) verges(S, p, side);
}
