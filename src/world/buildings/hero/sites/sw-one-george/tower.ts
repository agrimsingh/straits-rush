// The raised slab: podium, east void, two corner sky gardens and the set-back crown, all behind a stand-off screen.
import type { HeroFrame } from '../../api';
import type { Vec2, Vec3 } from '../../../core/types';
import { Batch, edges, facing, hash, rectPts } from './kit';
import type { Edge, K } from './kit';
import { BAY, CR, CRE, CRU, E0, E1, EP, GLASS, K_NE0, K_NE1, K_POD, K_ROOF, K_SW0, K_SW1, K_TOP, K_VOID, M, NEE, NEU, ST, SWG, U0, U1, V, VOID, fl, office } from './look';
import { MIRROR } from './mirror';
import { tree } from './plants';

/** Depth of the glass behind the face of the screen. */
const GAP = 0.45;

interface Tier { k0: number; k1: number; plan: Vec2[] }
const TIERS: Tier[] = [
  { k0: 0, k1: K_POD, plan: rectPts(U0, E0, U1, EP) },
  { k0: K_POD, k1: K_VOID, plan: rectPts(U0, E0, U1, E1 - VOID) },
  { k0: K_VOID, k1: K_SW0, plan: rectPts(U0, E0, U1, E1) },
  { k0: K_SW0, k1: K_SW1, plan: [[U0, E0], [U1 - SWG, E0], [U1 - SWG, E0 + SWG], [U1, E0 + SWG], [U1, E1], [U0, E1]] },
  { k0: K_SW1, k1: K_NE1, plan: [[U0, E0], [U1, E0], [U1, E1], [U0 + NEU, E1], [U0 + NEU, E1 - NEE], [U0, E1 - NEE]] },
  { k0: K_NE1, k1: K_ROOF, plan: rectPts(U0, E0, U1, E1) },
];

const inside = (p: Vec2) => p[0] > U0 + 0.1 && p[0] < U1 - 0.1 && p[1] > E0 + 0.1 && p[1] < E1 - 0.1;
const mid = (e: Edge): Vec2 => [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
const SIDE = { w: 1, n: 2, s: 3, e: 4 };

/** Horizontal member along a frame: front, underside and top. */
function slat(k: K, front: Batch, under: Batch, f: HeroFrame, s0: number, s1: number, h: number, t: number, d0: number, d1: number, top: boolean) {
  const n: Vec3 = [f.n[0], 0, f.n[1]];
  front.q(k.A(f, s0, h, d1), k.A(f, s1, h, d1), k.A(f, s1, h + t, d1), k.A(f, s0, h + t, d1), n);
  under.q(k.A(f, s0, h, d0), k.A(f, s1, h, d0), k.A(f, s1, h, d1), k.A(f, s0, h, d1), [0, -1, 0]);
  if (top) front.q(k.A(f, s0, h + t, d1), k.A(f, s1, h + t, d1), k.A(f, s1, h + t, d0), k.A(f, s0, h + t, d0), [0, 1, 0]);
}

/** Vertical fin with a bright nose and greyer cheeks. */
function fin(k: K, nose: Batch, cheek: Batch, f: HeroFrame, s: number, h0: number, h1: number, w: number, d0: number, d1: number, seg = 18) {
  const n: Vec3 = [f.n[0], 0, f.n[1]], t: Vec3 = [f.t[0], 0, f.t[1]], a = s - w / 2, b = s + w / 2;
  const parts = Math.max(1, Math.ceil((h1 - h0) / seg));
  for (let i = 0; i < parts; i++) {
    const y0 = h0 + ((h1 - h0) * i) / parts, y1 = h0 + ((h1 - h0) * (i + 1)) / parts;
    nose.q(k.A(f, a, y0, d1), k.A(f, b, y0, d1), k.A(f, b, y1, d1), k.A(f, a, y1, d1), n);
    cheek.q(k.A(f, a, y0, d0), k.A(f, a, y0, d1), k.A(f, a, y1, d1), k.A(f, a, y1, d0), [-t[0], 0, -t[2]]);
    cheek.q(k.A(f, b, y0, d1), k.A(f, b, y0, d0), k.A(f, b, y1, d0), k.A(f, b, y1, d1), t);
  }
}

/** Long members are cut so the baker does not split them. */
function run(s0: number, s1: number, max: number, fn: (a: number, b: number) => void) {
  const n = Math.max(1, Math.ceil((s1 - s0) / max));
  for (let i = 0; i < n; i++) fn(s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n);
}

function screened(k: K, e: Edge, k0: number, k1: number, openL: boolean, openR: boolean) {
  const { f } = e, id = SIDE[e.side], h0 = fl(k0), h1 = fl(k1), hero = e.side === 'w' || e.side === 'n';
  const nb = Math.round(f.len / BAY), bw = f.len / nb;
  const g0 = openL ? GAP : -GAP, g1 = f.len - (openR ? GAP : -GAP);
  const end = e.side === 'n' || e.side === 's';

  if (e.side === 'e') {
    // faces the street never sees carry the screen as a baked tile
    k.use(M.far).tile(f, 0, h0, f.len, h1, -0.2, [0, h0 - fl(0), f.len, h1 - fl(0)]);
    return;
  }

  // glazing and spandrels
  for (let s = k0; s < k1 - 0.01; s += 1) {
    const y0 = fl(s), y1 = fl(Math.min(k1, s + 1));
    const kk = Math.floor(s);
    const dense = end && kk < K_POD;
    if (dense) k.use(M.veil).tile(f, g0, y0, g1, y1, -GAP, [g0, y0, g1, y1]);
    else if (e.side === 'w' && kk < K_POD) {
      // bright sky and dark crowns mirrored in the podium glazing
      if (kk === 0) k.use(M.podium).tile(f, g0, y0, g1, fl(3), -GAP, [g0, 0, g1, 1]);
      if (kk === 3) k.use(M.podium).tile(f, g0, y0, g1, fl(K_POD), -GAP, [g0 + 18, 0, g1 + 18, 2 / 3]);
    } else if (e.side === 'w' && kk < MIRROR.length) {
      // bright sky and dark crowns mirrored in the podium glazing
      const bars: [number, number] = [2, 10];
      for (let s0 = g0, i = 0; s0 < g1 - 0.01; i++) {
        const s1 = Math.min(g1, (Math.floor(s0 / 3 + 0.01) + 1) * 3);
        k.pane(f, s0, y0, s1, y1, -GAP, office(id, kk, Math.floor(i / 2), { bars, blind: 0, frameColor: '#b4bcc2', tint: '#62788a', grade: { gain: V.gain * 1.1 * (MIRROR[kk][i % 26] / 1.1) ** 1.5, steady: 0.2, bar: 0.09 } }));
        s0 = s1;
      }
    } else {
      // the shader draws the blades that the modelled ones hand over to at distance
      const bars: [number, number] = [3, Math.max(1, Math.round((y1 - y0) / 0.45))];
      for (let s0 = g0, i = 0; s0 < g1 - 0.01; i++) {
        const s1 = Math.min(g1, (Math.floor(s0 / 4.5 + 0.01) + 1) * 4.5);
        const cool = kk === K_POD && e.side === 'n';
        k.pane(f, s0, y0, s1, y1, -GAP, office(id, kk, i, { bars, blind: 0, frameColor: '#8a9096', ...(cool ? { lit: 0.8, kelvin: 6000 } : {}) }));
        s0 = s1;
      }
    }
  }

  const nose = new Batch(), cheek = new Batch(), front = new Batch(), under = new Batch(), rail = new Batch();
  const fd = V.finDepth;
  for (let i = 0; i <= nb; i++) {
    if ((i === 0 && !openL) || (i === nb && !openR)) continue;
    const s = Math.min(f.len - 0.07, Math.max(0.07, i * bw));
    fin(k, nose, cheek, f, s, h0, h1 + (k1 === K_ROOF ? 0.6 : 0), V.finWidth, -fd, 0);
  }
  const rows = 10, pitch = ST / rows, modelled = hero ? Math.min(h1, fl(8)) : h0;
  for (let h = h0; h < h1 - 0.05; h += pitch) {
    const r = Math.round((h - h0) / pitch) % rows;
    if (r === 0) {
      run(0.05, f.len - 0.05, 20, (a, b) => slat(k, rail, under, f, a, b, h, 0.08, -fd, -0.04, false));
    } else if (h < modelled - 0.05 || (end && h < fl(K_POD))) {
      run(0.05, f.len - 0.05, 20, (a, b) => slat(k, front, under, f, a, b, h, e.side === 'w' ? V.blade : 0.08, e.side === 'w' ? -0.15 : -0.16, e.side === 'w' ? -0.06 : -0.03, false));
    }
  }
  // fascia closing the foot of the screen along the street
  if (e.side === 'w' && k0 === 0) run(0, f.len, 20, (a, b) => slat(k, rail, under, f, a, b, h0 - 0.06, 0.14, -0.2, 0.0, false));
  run(0.05, f.len - 0.05, 20, (a, b) => slat(k, rail, under, f, a, b, h1 + (k1 === K_ROOF ? 0.4 : -0.14), 0.1, -fd, -0.04, true));
  k.use(M.fin); nose.out(k.m);
  k.use(M.finSide); cheek.out(k.m);
  k.use(M.blade); front.out(k.m);
  k.use(M.bladeU); under.out(k.m);
  k.use(M.rail); rail.out(k.m);
}

/** Plain curtain wall inside the sky gardens and the void. */
function recessed(k: K, e: Edge, k0: number, k1: number) {
  const { f } = e, id = 10 + SIDE[e.side];
  if (!k.near) { k.pane(f, 0, fl(k0), f.len, fl(k1), 0, { room: 'office', tint: GLASS, lit: 0.6, kelvin: 4300, reflect: 0.5, cell: [3, ST], litShare: 0.2, bars: [2, 1], frame: [0.05, 0.25], frameColor: '#6a6e72' }); return; }
  const rooms = Math.max(1, Math.round(f.len / 4.5)), rw = f.len / rooms;
  for (let s = k0; s < k1 - 0.01; s += 1) {
    const y0 = fl(s), y1 = fl(Math.min(k1, s + 1));
    k.use(M.spandrel).tile(f, 0, y0, f.len, y0 + 0.9, 0, [0, 0, f.len, 1]);
    for (let i = 0; i < rooms; i++) k.pane(f, i * rw, y0 + 0.9, (i + 1) * rw, y1, 0, office(id, Math.floor(s), i, { bars: [3, 1], frameColor: '#8a8e92', grade: { gain: 0.9, steady: 0.3, bar: 0.08 } }));
  }
}

function coarse(k: K, e: Edge, k0: number, k1: number) {
  const { f } = e, h0 = fl(k0), h1 = fl(k1);
  if (k.far) {
    k.pane(f, 0, h0, f.len, h1, 0, { room: 'office', tint: '#5e6872', lit: 0.7, kelvin: 4300, reflect: 0.6, cell: [4.5, ST], litShare: 0.22, bars: [3, 1], frame: [0.1, 0.32], frameColor: '#8c9094' });
    return;
  }
  for (let s = k0; s < k1 - 0.01; s += 4) {
    const t = Math.min(k1, s + 4);
    k.use(hash(s, SIDE[e.side]) < 0.25 ? M.farLit : M.far).tile(f, 0, fl(s), f.len, fl(t), 0, [0, fl(s) - fl(0), f.len, fl(t) - fl(0)]);
  }
}

function tiers(k: K) {
  for (const t of TIERS) {
    const es = edges(t.plan);
    es.forEach((e, i) => {
      const inner = inside(mid(e)) && t.k0 >= K_POD;
      if (inner) { recessed(k, e, t.k0, t.k1); return; }
      if (!k.near) { coarse(k, e, t.k0, t.k1); return; }
      const prev = es[(i + es.length - 1) % es.length], next = es[(i + 1) % es.length];
      const isIn = (q: Edge) => inside(mid(q)) && t.k0 >= K_POD;
      screened(k, e, t.k0, t.k1, !isIn(prev), !isIn(next));
    });
  }
}

function column(k: K, u: number, e: number, h0: number, h1: number, r = CR) {
  if (k.far) { k.use(M.columnFar).gbox(u - r, e - r, h0, u + r, e + r, h1, 15); return; }
  k.use(M.columnFar).cyl(u, e, r, h0, h1, k.near ? 18 : 8);
}

function gardens(k: K) {
  const inset = k.near ? 0.2 : 0;
  // soffits and decks
  k.use(k.near ? M.soffit : M.soffitFar);
  k.flat(U0 + inset, E0 + inset, U1 - inset, EP - inset, fl(0), true);
  k.flat(U0 + inset, E1 - VOID, U1 - inset, E1 - inset, fl(K_VOID), true);
  k.flat(U1 - SWG, E0 + inset, U1 - inset, E0 + SWG, fl(K_SW1), true);
  k.flat(U0 + inset, E1 - NEE, U0 + NEU, E1 - inset, fl(K_NE1), true);
  k.use(M.deck);
  k.flat(U0 + inset, E1 - VOID, U1 - inset, EP - inset, fl(K_POD));
  k.flat(U1 - SWG, E0 + inset, U1 - inset, E0 + SWG, fl(K_SW0));
  k.flat(U0 + inset, E1 - NEE, U0 + NEU, E1 - inset, fl(K_NE0));
  k.use(M.roof); k.flat(U0 + inset, E0 + inset, U1 - inset, E1 - inset, fl(K_ROOF));

  // columns in the openings
  column(k, U1 - 1.6, E0 + 1.6, fl(K_SW0), fl(K_SW1));
  column(k, U1 - 10.5, E0 + 1.6, fl(K_SW0), fl(K_SW1));
  column(k, U1 - 1.6, E0 + 10.5, fl(K_SW0), fl(K_SW1));
  column(k, U0 + 1.6, E1 - 1.6, fl(K_NE0), fl(K_NE1));
  for (let i = 0; i <= 8; i++) column(k, U0 + 1.5 + i * 9, E1 - 1.6, fl(K_POD), fl(K_VOID));

  // core rising through the void
  const cu0 = U0 + 24, cu1 = U0 + 54, ce1 = E1 - 6;
  for (const e of edges(rectPts(cu0, E1 - VOID, cu1, ce1))) {
    if (e.side === 'w') continue;
    k.use(e.side === 'n' ? M.coreLit : M.core).rect(e.f, 0, fl(K_POD), e.f.len, fl(K_VOID));
  }

  if (k.far) return;
  // planting
  for (let i = 0; i < 6; i++) tree(k, U1 - 4 - (i % 3) * 4.2, E0 + 5 + Math.floor(i / 3) * 6 + (i % 2), fl(K_SW0), 1.0 + hash(i) * 0.4, i);
  for (let i = 0; i < 3; i++) tree(k, U0 + 3.4, E1 - 5 - i * 5, fl(K_NE0), 1.3, i + 7);
  for (let i = 0; i < 9; i += 2) tree(k, U0 + 5 + i * 8, EP - 4 - (i % 2) * 3, fl(K_POD), 1.2 + hash(i, 3) * 0.4, i + 11);
  for (let i = 0; i < 5; i += 2) tree(k, U0 + 8 + i * 14 + hash(i, 5) * 4, E0 + 4 + hash(i, 6) * 5, fl(K_ROOF), 0.9, i + 20);
  if (k.near) {
    k.use(M.rail2);
    for (const e of edges(rectPts(U0 + 0.8, E0 + 0.8, U1 - 0.8, E1 - 0.8))) k.rect(e.f, 0, fl(K_ROOF), e.f.len, fl(K_ROOF) + 1.2);
  }
}

function crown(k: K) {
  const u0 = U0 + CRU, u1 = U1 - CRU, e0 = E0 + CRE, e1 = E1, h0 = fl(K_ROOF), h1 = fl(K_TOP);
  for (const e of edges(rectPts(u0, e0, u1, e1))) {
    const { f } = e, end = e.side === 'n' || e.side === 's', id = 20 + SIDE[e.side];
    if (!k.near) {
      k.pane(f, 0, h0, f.len, h1, 0, { room: 'office', tint: end ? '#4e545c' : '#6a7884', lit: 0.5, kelvin: 4300, reflect: 0.7, cell: [3, 2.25], litShare: 0.15, bars: [end ? 3 : 2, 1], frame: [end ? 0.2 : 0.04, 0.06], frameColor: end ? '#8a8e92' : '#4a5056' });
      continue;
    }
    const truss = e.side === 'n', t0 = h0 + 6.75, t1 = h0 + 11.25, ts0 = 1.5, ts1 = 16.5;
    const rows = 15, rh = (h1 - h0) / rows, rooms = Math.round(f.len / (e.side === 'e' ? 9 : 4.5)), rw = f.len / rooms;
    for (let r = 0; r < rows; r++) for (let i = 0; i < rooms; i++) {
      const y0 = h0 + r * rh, s0 = i * rw;
      if (truss && y0 >= t0 - 0.01 && y0 < t1 - 0.01 && s0 < ts1 - 1) continue;
      const w = office(id, Math.floor(r / 2), i, { tint: end ? '#4a5058' : '#66727e', reflect: end ? 0.5 : 0.75, bars: [3, 1], frameColor: '#50565c', blind: 0, grade: { gain: 1.05, steady: 0.4, bar: 0.07 } });
      if (r > 11 || hash(r >> 1, id) < 0.4) w.lit = 0;
      k.pane(f, s0, y0, s0 + rw, y0 + rh, end ? -0.4 : 0, w);
    }
    if (end) {
      const nose = new Batch(), cheek = new Batch();
      const n = Math.round(f.len / 1.5);
      for (let i = 0; i <= n; i++) fin(k, nose, cheek, f, Math.min(f.len - 0.06, Math.max(0.06, (i * f.len) / n)), h0, h1, 0.12, -0.4, 0);
      k.use(M.fin); nose.out(k.m); k.use(M.finSide); cheek.out(k.m);
    }
    if (truss) {
      // open braced band low on the north end
      const s1 = Math.ceil((ts1 - 1) / rw) * rw;
      k.use(M.dark).rect(f, 0, t0, s1, t1, -4);
      k.use(M.soffitFar).m.reveal(f, 0, k.g + t0, s1, k.g + t1, -4, -0.4);
      const b = new Batch();
      for (let s = ts0 - 1.5; s < s1 - 0.1; s += 4.5) {
        const q = Math.min(s1, s + 4.5);
        k.beam(b, k.A(f, s, t0, -1), k.A(f, q, t1, -1), 0.16); k.beam(b, k.A(f, s, t1, -1), k.A(f, q, t0, -1), 0.16);
      }
      k.beam(b, k.A(f, 0, t0 + 0.2, -1), k.A(f, s1, t0 + 0.2, -1), 0.2); k.beam(b, k.A(f, 0, t1 - 0.2, -1), k.A(f, s1, t1 - 0.2, -1), 0.2);
      k.use(M.steel); b.out(k.m);
    }
  }
  k.use(M.roof); k.flat(u0, e0, u1, e1, h1);
  if (k.far) return;
  // tenant sign on both ends
  const sign = (f: HeroFrame) => k.m.sign(f, -6, k.g + h1 - 8, 6, k.g + h1 - 3, 0.15, { text: 'FWD', color: '#e4ecf8', glow: 1.6, weight: 700 });
  sign(facing(u0, (e0 + e1) / 2, -1, 0)); sign(facing(u1, (e0 + e1) / 2, 1, 0));
  k.use(M.rail);
  k.gbox(u0 + 20, e0 + 10, h1, u0 + 32, e0 + 20, h1 + 0.4);
}

export function tower(k: K) { tiers(k); gardens(k); crown(k); }
