// Rebuilt SkyPark deck: three infinity pools with timber fingers, a pergola walk, the long solar-roofed pavilion
// over tower 2 between two groves, panelled lift cores and parasol terraces before the open bow.
import { rng, smoothstep, type MeshBuilder, type Surf } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { D as OLD } from './deckdress';
import { deckSkin } from './deckphoto';
import { DeckRecorder } from './deckswitch';
import { DOWN, east, north, patch, range, UP } from './geo';
import { CORES, DECK, edgeE, edgeW, LEN, P, POOL0, POOL1, rotAt, S_LAUNCH, S_LAUNCH0, stripD, type P3 } from './layout';
import { M as KIT } from './mats';
import { deckMats, type DeckMats } from './mbs-day-rebuild-look';
import { BASINS, BED, DECK_UP, eastOf, GROVES, HEDGES, HW, kept, L, PARASOLS, PERG_D, PERG_IN, PERGOLAS, PLANTERS, POOL_OUT, SOUTH_HALL, SW_HALL, WALK, west, type F, type Grove } from './mbs-day-rebuild-plan';

const Y = (h: number) => DECK + h;
const at = (s: number, d: number, h: number) => P(s, d, DECK + h);
const val = (q: number | F, s: number) => (typeof q === 'number' ? q : q(s));
const off = (f: number | F, o: number): F => (s) => val(f, s) + o;

class Deck {
  R = rng('mbs-day-rebuild-geo');
  constructor(readonly b: MeshBuilder, readonly m: DeckMats, readonly lod: number) {}
  get near() { return this.lod === 0; }
  n(len: number, step = 6) { return Math.max(1, Math.round(len / (step * [1, 2.5, 8][this.lod]))); }

  /** Flat quad with explicit UVs, facing `f`. */
  q(S: Surf, p: [Vec3, Vec3, Vec3, Vec3], f: Vec3, t?: [Vec2, Vec2, Vec2, Vec2]) {
    const e1 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]], e2 = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1, sg = n[0] * f[0] + n[1] * f[1] + n[2] * f[2] >= 0 ? 1 : -1;
    n = n.map((v) => (v / l) * sg);
    const uv = t ?? (() => { const w = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]), h = Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]); return [[0, 0], [w, 0], [w, h], [0, h]] as [Vec2, Vec2, Vec2, Vec2]; })();
    this.b.begin(S);
    const i = p.map((v, k) => this.b.vert(v[0], v[1], v[2], n[0], n[1], n[2], uv[k][0], uv[k][1]));
    if (sg > 0) { this.b.tri(i[0], i[1], i[2]); this.b.tri(i[0], i[2], i[3]); } else { this.b.tri(i[0], i[2], i[1]); this.b.tri(i[0], i[3], i[2]); }
  }
  /** Horizontal sheet along the arc. */
  top(S: Surf, s0: number, s1: number, d0: number | F, d1: number | F, h: number, down = false, step = 6) {
    patch(this.b, S, range(s0, s1, this.n(s1 - s0, step)), [0, 1], (s, u) => at(s, val(u ? d1 : d0, s), h), (s, u) => [s, val(u ? d1 : d0, s)], down ? DOWN : UP);
  }
  /** Wall along the arc facing east (sg 1) or west (-1). */
  wall(S: Surf, s0: number, s1: number, d: number | F, h0: number, h1: number, sg: number, step = 6, v0 = 0) {
    patch(this.b, S, range(s0, s1, this.n(s1 - s0, step)), [h0, h1], (s, h) => at(s, val(d, s), h), (s, h) => [s, h - v0], east((s0 + s1) / 2, sg));
  }
  /** Wall across the arc facing north (sg 1) or south. */
  cross(S: Surf, s: number, d0: number, d1: number, h0: number, h1: number, sg: number, v0 = 0) {
    this.q(S, [at(s, d0, h0), at(s, d1, h0), at(s, d1, h1), at(s, d0, h1)], north(s, sg), [[d0, h0 - v0], [d1, h0 - v0], [d1, h1 - v0], [d0, h1 - v0]]);
  }
  /** Solid following the arc. */
  slab(S: Surf, s0: number, s1: number, d0: number | F, d1: number | F, h0: number, h1: number, o: { top?: Surf | false; under?: Surf; step?: number } = {}) {
    const st = o.step ?? 8;
    if (o.top !== false) this.top(o.top ?? S, s0, s1, d0, d1, h1, false, st);
    if (o.under) this.top(o.under, s0, s1, d0, d1, h0, true, st);
    this.wall(S, s0, s1, d0, h0, h1, -1, st); this.wall(S, s0, s1, d1, h0, h1, 1, st);
    this.cross(S, s0, val(d0, s0), val(d1, s0), h0, h1, -1); this.cross(S, s1, val(d0, s1), val(d1, s1), h0, h1, 1);
  }
  /** Box in the current frame. */
  box(S: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, under = false, topS: Surf = S) {
    this.q(topS, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], UP);
    if (under) this.q(S, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], DOWN);
    this.q(S, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
    this.q(S, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
    this.q(S, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
    this.q(S, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  }
  /** Run fn in a frame at (s, d, h): +x east, -z north. */
  frame(s: number, d: number, h: number, fn: () => void, turn = 0) { const p = P(s, d, 0); this.b.at(p[0], Y(h), p[2], rotAt(s) + turn, fn); }
  post(S: Surf, s: number, d: number, h0: number, h1: number, w: number, l = w) {
    this.frame(s, d, 0, () => this.box(S, -w / 2, h0, -l / 2, w / 2, h1, l / 2));
  }
  ao(a: number, fn: () => void) { this.b.shade({ ao: a }, fn); }
}

// ---------- ground ----------
const rimY = (s: number) => 0.6 * smoothstep(0, 6, s) * (1 - smoothstep(S_LAUNCH0 + 6, S_LAUNCH, s));
const clampD = (s: number, d: number) => Math.min(edgeE(s) - 0.05, Math.max(edgeW(s) + 0.05, d));

/** Footprint that hides the decking under it. */
interface Cover { s0: number; s1: number; d0: F; d1: F; sg: number }

function ground(D: Deck, st: number[], covers: Cover[]) {
  const { b, m } = D;
  const ks = st.filter((s) => s >= 4.5 && s <= 323);
  if (D.lod < 2) for (const sg of [-1, 1]) {
    const ef = sg < 0 ? edgeW : edgeE;
    patch(b, m.coping, ks, [0, 0.5], (s, u) => at(s, ef(s) - sg * u, rimY(s)), (s, u) => [s, u], UP);
    patch(b, m.coping, ks, [0, 1], (s, v) => at(s, ef(s) - sg * 0.5, v ? rimY(s) : -0.1), (s, v) => [s, v], east(150, -sg));
  }
  // Glass balustrade on the rim, open along the infinity edge.
  if (D.near) for (const [sg, a, c] of [[1, 8, 322], [-1, 8, POOL0 - 0.5], [-1, POOL1 + 0.5, 322]]) {
    const ef = sg < 0 ? edgeW : edgeE, rs = range(a, c, D.n(c - a, 4));
    patch(b, KIT.rail, rs, [0, 1], (s, v) => at(s, ef(s) - sg * 0.25, rimY(s) + v * 1.25), (s, v) => [s, v], east(150, -sg));
    b.tube(m.steel, rs.map((s) => at(s, ef(s) - sg * 0.25, rimY(s) + 1.25)), 0.04, { radial: 4, caps: false });
    for (let s = a; s <= c; s += 2.4) D.post(m.dark, s, ef(s) - sg * 0.3, rimY(s), rimY(s) + 1.25, 0.09);
  }
  // One continuous timber deck. The drive strip keeps its place and width.
  const ss = [0, 1.5, ...range(4, LEN - 40, [60, 24, 8][D.lod]), ...st.filter((s) => s > LEN - 39)];
  const uv = (s: number, u: number): Vec2 => [s, clampD(s, stripD(s) + u) - stripD(s)];
  patch(b, m.deck, ss, [-HW, HW], (s, u) => at(s, clampD(s, stripD(s) + u), 0), uv, UP);
  for (const sg of [-1, 1]) {
    const ef = sg < 0 ? edgeW : edgeE;
    const dd = (s: number, u: number) => (u ? ef(s) : clampD(s, stripD(s) + sg * HW));
    const runs: [number, number][] = sg < 0 && D.lod < 2 ? [[0, POOL0], [POOL1, LEN]] : [[0, LEN]];
    const lay = (a: number, c: number, d0: F, d1: F) => {
      const r = [a, ...ss.filter((s) => s > a + 0.5 && s < c - 0.5), c];
      patch(b, m.side, r, [0, 1], (s, u) => at(s, u ? d1(s) : d0(s), -0.01), (s, u) => [s, (u ? d1(s) : d0(s)) - stripD(s) + 40], UP);
    };
    const inner: F = (s) => dd(s, 0), outer: F = (s) => dd(s, 1);
    for (const [a, c] of runs) {
      // Decking under beds and pavilions is never seen.
      let from = a;
      for (const k of covers.filter((k) => k.sg === sg && k.s0 >= a && k.s1 <= c).sort((x, y) => x.s0 - y.s0)) {
        if (k.s0 > from) lay(from, k.s0, inner, outer);
        lay(k.s0, k.s1, inner, off(sg > 0 ? k.d0 : k.d1, sg * 0.2));
        lay(k.s0, k.s1, off(sg > 0 ? k.d1 : k.d0, -sg * 0.2), outer);
        from = k.s1;
      }
      lay(from, c, inner, outer);
    }
  }
  if (D.lod < 2) patch(b, m.side, range(POOL0, POOL1, 24), [0, 1], (s, u) => at(s, u ? west(0)(s) : WALK(s), -0.01), (s, u) => [s, -HW - (u ? 0 : 0.7) - 40], UP);
}

// ---------- pool ----------
function pool(D: Deck) {
  const { b, m } = D, W = L.water, T = DECK_UP;
  if (D.lod === 2) { D.top(m.water, POOL0, POOL1, POOL_OUT, L.poolIn, 0.1); return; }
  for (const B of BASINS) {
    // Catch gutter under the infinity edge.
    D.top(m.gutter, B.s0, B.s1, edgeW(B.s0) + 0.5, POOL_OUT, W - 0.35);
    for (const p of B.pieces) {
      const n = D.n(p.s1 - p.s0, 8);
      // Water, darker against the near wall.
      const cols = D.near ? [0, 0.6, 0.85, 1] : [0, 1];
      b.begin(m.water);
      const ids: number[] = [];
      const ss = range(p.s0, p.s1, n);
      for (const s of ss) for (const u of cols) {
        const d = POOL_OUT + (p.d - POOL_OUT) * u, q = at(s, d, W);
        b.shade({ ao: 1 - 0.8 * smoothstep(p.d - 3, p.d, d) }, () => ids.push(b.vert(q[0], q[1], q[2], 0, 1, 0, s, d)));
      }
      const c = cols.length;
      for (let i = 0; i < n; i++) for (let j = 0; j < c - 1; j++) {
        const A = ids[i * c + j], Bq = ids[(i + 1) * c + j];
        // s runs north and d east: (s, d) -> (s+1, d) -> (s+1, d+1) is clockwise seen from above.
        b.tri(A, A + 1, Bq + 1); b.tri(A, Bq + 1, Bq);
      }
      D.top(m.boards, p.s0, p.s1, p.d, WALK, T, false, 8);
      D.wall(m.table, p.s0, p.s1, p.d, W - 0.1, T, -1, 8);
      if (D.near) D.top(m.table, p.s0, p.s1, p.d, p.d + 0.18, T + 0.01, false, 8);
      const prev = B.pieces[B.pieces.indexOf(p) - 1];
      if (prev && prev.d !== p.d) D.cross(m.table, p.s0, Math.min(prev.d, p.d), Math.max(prev.d, p.d), W - 0.1, T, p.d < prev.d ? -1 : 1);
      if (D.near && p.kind === 'steps') {
        const sm = (p.s0 + p.s1) / 2;
        for (const o of [-0.45, 0.45]) b.tube(m.steel, [at(sm + o, p.d + 0.5, T), at(sm + o, p.d + 0.4, T + 0.95), at(sm + o, p.d - 0.1, T + 0.95), at(sm + o, p.d - 1.0, W)], 0.03, { radial: 5, caps: false });
      }
    }
    // White float line across the basin.
    if (D.near) for (const k of B === BASINS[2] ? [0.5, 0.82] : [0.5]) {
      const s = B.s0 + (B.s1 - B.s0) * k;
      const edge = B.pieces.find((p) => s >= p.s0 && s <= p.s1)!.d;
      for (let d = POOL_OUT + 1.0; d < edge - 1.2; d += 1.5) D.frame(s, d + 0.6, W, () => D.box(m.float, -0.5, -0.05, -0.08, 0.5, 0.05, 0.08));
    }
    // Loungers packed along the water.
    for (const p of B.pieces) {
      if (p.kind === 'steps') continue;
      const len = p.s1 - p.s0, sm = (p.s0 + p.s1) / 2;
      const room = WALK(sm) - p.d;
      // The long bay at the north end stays open to the water.
      if (room < 2.3 || (p.kind === 'bay' && len > 8)) continue;
      if (D.lod === 1) { D.slab(m.pad, p.s0 + 0.4, p.s1 - 0.4, p.d + 0.4, p.d + 2.1, T, T + 0.35, { top: m.towel2 }); continue; }
      const rows = room > 4.6 ? 2 : 1;
      for (let r = 0; r < rows; r++) {
        const d = p.d + 1.25 + r * 2.35, n = Math.floor((len - 0.3) / 0.95), gap = (len - 0.3) / n;
        for (let i = 0; i < n; i++) {
          const s = p.s0 + 0.15 + (i + 0.5) * gap;
          if (kept(s, 0.5)) continue;
          if (PLANTERS.some((q) => Math.abs(q.s - s) < 1.05 && Math.abs(q.d - d) < 1.7)) continue;
          if (i % 4 === 3) continue;
          lounger(D, s, d, T);
        }
      }
    }
  }
  // Dividers between basins and the step up from the drive strip.
  for (let i = 0; i < 2; i++) {
    const a = BASINS[i].s1, c = BASINS[i + 1].s0;
    D.slab(m.table, a, c, POOL_OUT, L.poolIn, W - 0.4, T, { top: m.boards });
    D.top(m.boards, a, c, L.poolIn, WALK, T);
  }
  D.wall(m.stone, POOL0, POOL1, WALK, -0.05, T, 1);
  D.cross(m.stone, POOL0, POOL_OUT, WALK(POOL0), -0.05, T, -1);
  D.cross(m.stone, POOL1, POOL_OUT, WALK(POOL1), -0.05, T, 1);
  for (const q of PLANTERS) D.frame(q.s, q.d, q.y, () => {
    D.box(m.stone, -q.r, 0, -q.r, q.r, 0.5, q.r, false, m.soil);
    if (D.near) D.box(m.coping, -q.r - 0.05, 0.42, -q.r - 0.05, q.r + 0.05, 0.48, q.r + 0.05, false, m.soil);
  });
  for (const [a, c] of PERGOLAS) pergola(D, a, c);
}

/** Lounger facing west. */
function lounger(D: Deck, s: number, d: number, h: number) {
  const { m, R } = D, v = R(), w = R(), u = R();
  const pad = u < L.pale ? m.padLight : m.pad, on = v < 0.8, t = v < 0.6 ? m.towel : m.towel2;
  const z = 0.34, top = 0.34, lift = 0.22 + w * 0.26;
  D.frame(s, d, h, () => {
    D.ao(0.7, () => D.box(m.frame, -0.95, 0.12, -z, 0.6, top - 0.1, z));
    for (const x of [-0.85, 0.45]) D.ao(0.6, () => D.box(m.frame, x, 0, -z + 0.04, x + 0.06, 0.12, z - 0.04));
    D.box(pad, -0.94, top - 0.1, -z + 0.01, 0.4, top, z - 0.01);
    const A: [number, number] = [0.4, top], B: [number, number] = [1.05 - lift * 0.4, top + lift];
    const P2 = (q: [number, number], o: number, dx = 0, dy = 0): P3 => [q[0] + dx, q[1] + dy, o];
    D.q(pad, [P2(A, -z), P2(A, z), P2(B, z), P2(B, -z)], [-0.6, 1, 0]);
    D.q(m.frame, [P2(A, -z, 0.05, -0.1), P2(A, z, 0.05, -0.1), P2(B, z, 0.05, -0.08), P2(B, -z, 0.05, -0.08)], [0.6, -1, 0]);
    D.q(on ? t : pad, [P2(B, -z), P2(B, z), P2(B, z, 0.05, -0.08), P2(B, -z, 0.05, -0.08)], [1, 0.3, 0]);
    for (const o of [-z, z]) D.q(pad, [P2(A, o), P2(B, o), P2(B, o, 0.05, -0.08), P2(A, o, 0.05, -0.1)], [0, 0, o]);
    D.ao(0.6, () => D.box(m.frame, 0.6, 0, -z + 0.04, 0.66, top, z - 0.04));
    if (on) {
      const x0 = -0.9 + v * 0.5, y = z - 0.03;
      D.q(t, [[x0, top + 0.015, -y], [0.4, top + 0.015, -y], [0.4, top + 0.015, y], [x0, top + 0.015, y]], UP);
      D.q(t, [P2(A, -y, -0.01, 0.02), P2(A, y, -0.01, 0.02), P2(B, y, -0.01, 0.02), P2(B, -y, -0.01, 0.02)], [-0.6, 1, 0]);
      // Folded over the top of the backrest.
      const C: [number, number] = [B[0] + (A[0] - B[0]) * 0.55, B[1] + (A[1] - B[1]) * 0.55];
      D.q(t, [P2(C, -y, 0.07, -0.11), P2(C, y, 0.07, -0.11), P2(B, y, 0.07, -0.09), P2(B, -y, 0.07, -0.09)], [0.6, -1, 0]);
      // Draped over the side.
      if (v < 0.6) D.q(t, [[x0, top - 0.18, z + 0.01], [x0 + 0.6, top - 0.18, z + 0.01], [x0 + 0.6, top + 0.015, z + 0.01], [x0, top + 0.015, z + 0.01]], [0, 0, 1]);
    }
  }, (w - 0.5) * 0.12);
}

/** White steel pergola: paired columns under deep beams. Where the water comes close the outer columns stand back on the walk. */
function pergola(D: Deck, s0: number, s1: number) {
  const { m } = D, T = DECK_UP, H = T + 3.6;
  const d1 = PERG_IN, d0 = off(PERG_IN, -PERG_D);
  const n = Math.max(1, Math.round((s1 - s0) / 5));
  for (const d of [d0, d1]) D.slab(m.white, s0 - 0.5, s1 + 0.5, off(d, -0.1), off(d, 0.1), H - 0.35, H, { under: m.soffit, step: 8 });
  const edge = (s: number) => Math.max(-99, ...BASINS.flatMap((B) => B.pieces).filter((p) => s >= p.s0 - 0.3 && s <= p.s1 + 0.3).map((p) => p.d));
  for (const s of range(s0, s1, n)) {
    D.post(m.white, s, d1(s), T, H - 0.35, 0.22, 0.26);
    const o = Math.max(d0(s), edge(s) + 0.3);
    if (d1(s) - o > 0.9) D.post(m.white, s, o, T, H - 0.28, 0.22, 0.26);
    else D.post(m.white, s, d1(s) - 0.5, T, H - 0.28, 0.18, 0.26);
    D.frame(s, (d0(s) + d1(s)) / 2, 0, () => D.box(m.white, -PERG_D / 2 - 0.6, H - 0.28, -0.1, PERG_D / 2 + 0.3, H, 0.1, true));
  }
  if (D.lod > 0) { for (let s = s0; s < s1 - 0.5; s += 1.6) D.top(m.white, s, s + 0.6, d0, d1, H + 0.05); return; }
  for (let s = s0 + 0.4; s < s1; s += 0.9) D.frame(s, (d0(s) + d1(s)) / 2, 0, () => D.box(m.white, -PERG_D / 2 - 0.4, H, -0.04, PERG_D / 2 + 0.2, H + 0.14, 0.04, true));
}

// ---------- pavilions ----------
function table(D: Deck, s: number, d: number, h: number, seat: Surf = D.m.cream, body: Surf = D.m.wicker) {
  const { m } = D;
  D.frame(s, d, h, () => {
    D.box(m.dark, -0.04, 0, -0.04, 0.04, 0.72, 0.04);
    D.box(m.table, -0.45, 0.72, -0.45, 0.45, 0.77, 0.45, true);
    for (const [x, z] of [[0, -0.8], [0, 0.8], [0.8, 0]]) {
      D.ao(0.75, () => D.box(body, x - 0.24, 0, z - 0.24, x + 0.24, 0.4, z + 0.24));
      D.box(seat, x - 0.23, 0.4, z - 0.23, x + 0.23, 0.48, z + 0.23);
      if (x) D.box(body, x + 0.2, 0.4, z - 0.25, x + 0.27, 0.9, z + 0.25);
      else { const k = Math.sign(z) * 0.23; D.box(body, x - 0.25, 0.4, z + k - 0.035, x + 0.25, 0.9, z + k + 0.035); }
    }
  }, (D.R() - 0.5) * 0.3);
}

/** Parasol with a softly curved canopy, a raised vent, a valance and a lit underside. */
function parasol(D: Deck, s: number, d: number, h: number, S: Surf = D.m.red, r = 1.7) {
  const { b, m } = D, p = P(s, d, 0), y = Y(h), e = y + 2.3 + (r - 1.6) * 0.3, rise = 0.6, top = e + rise;
  if (!D.near) {
    b.cylinder(S, p[0], e, p[2], r, rise, 6, { rTop: 0.1, bottom: D.lod < 2 });
    return;
  }
  // Canopy profile from rim to crown, with a shallow scallop between eight ribs.
  const N = 16, a0 = rotAt(s) + (s * 1.7) % 1;
  const prof: [number, number][] = [[1, 0], [0.72, 0.36], [0.42, 0.68], [0.06, 1]];
  const shell = (lift: number, sg: number) => {
    b.begin(S);
    const ids: number[] = [];
    for (let k = 0; k <= N; k++) for (let j = 0; j < prof.length; j++) {
      const [u, v] = prof[j], a = a0 + (k * 2 * Math.PI) / N, dip = k % 2 ? 0.06 * u : 0;
      const rr = r * u * (k % 2 ? 0.95 : 1), ca = Math.cos(a), sa = Math.sin(a), t = 0.3 + 0.25 * u, l = Math.hypot(t, 1);
      ids.push(b.vert(p[0] + ca * rr, e + v * rise - dip - lift, p[2] + sa * rr, (sg * ca * t) / l, sg / l, (sg * sa * t) / l, k * 0.6, u * r));
    }
    const c = prof.length;
    for (let k = 0; k < N; k++) for (let j = 0; j < c - 1; j++) {
      const A = ids[k * c + j], B = ids[(k + 1) * c + j];
      // Angle grows from +x toward +z, which is clockwise seen from above.
      if (sg > 0) { b.tri(A, A + 1, B + 1); b.tri(A, B + 1, B); } else { b.tri(A, B + 1, A + 1); b.tri(A, B, B + 1); }
    }
  };
  shell(0, 1);
  D.ao(0.8, () => shell(0.03, -1));
  b.cylinder(S, p[0], top - 0.1, p[2], 0.5, 0.22, 12, { rTop: 0.06 });
  const rim = (k: number, dy: number): Vec3 => { const a = a0 + (k * 2 * Math.PI) / N, rr = r * (k % 2 ? 0.95 : 1); return [p[0] + Math.cos(a) * rr, e - (k % 2 ? 0.06 : 0) - dy, p[2] + Math.sin(a) * rr]; };
  for (let k = 0; k < N; k++) {
    const A = rim(k, 0), B = rim(k + 1, 0), o: Vec3 = [(A[0] + B[0]) / 2 - p[0], 0, (A[2] + B[2]) / 2 - p[2]];
    D.q(S, [rim(k, 0.13), rim(k + 1, 0.13), B, A], o);
    D.ao(0.8, () => D.q(S, [rim(k, 0.13), rim(k + 1, 0.13), B, A], [-o[0], 0, -o[2]]));
  }
  b.strut(m.table, [p[0], y, p[2]], [p[0], top + 0.22, p[2]], 0.04, 4);
}

/** Low timber bench on the observation deck. */
function bench(D: Deck, s: number, d: number) {
  const { m } = D;
  D.frame(s, d, 0, () => {
    D.box(m.table, -0.3, 0.36, -1.3, 0.3, 0.46, 1.3, true);
    for (const z of [-0.9, 0.9]) D.ao(0.7, () => D.box(m.dark, -0.25, 0, z - 0.05, 0.25, 0.36, z + 0.05));
  });
}

/**
 * Restaurant pavilion along the arc. `front` is the column line and `back` the outer wall; `sg` points from the
 * front toward the back. A deep colonnade shelters a terrace in front of the glazed or open dining room.
 */
function hall(D: Deck, s0: number, s1: number, front: F, back: F, sg: number, H: number, o: { solar?: boolean; open?: boolean; porch?: number; crown?: [number, number] } = {}) {
  const { m, R } = D, porch = o.porch ?? 2.4, fl = 0.3;
  const glass = off(front, sg * porch), lo = (a: F, c: F): [F, F] => (sg > 0 ? [a, c] : [c, a]);
  const [a0, a1] = lo(front, back), [g0, g1] = lo(glass, back);
  const roofT = H + 0.6;
  if (D.lod === 2) {
    D.slab(m.glass, s0, s1, g0, g1, 0, H, { top: false });
    D.slab(m.clad, s0, s1, a0, a1, H, roofT, { top: o.solar ? m.solar : m.roof });
    return;
  }
  // Plinth and roof.
  D.slab(m.coping, s0 - 0.3, s1 + 0.3, ...lo(off(front, -sg * 0.5), back), -0.05, fl, { top: m.pave });
  const rich = !!o.solar;
  D.slab(m.clad, s0 - 0.8, s1 + 0.8, ...lo(off(front, -sg * 1.2), off(back, sg * 0.3)), H, roofT, { top: m.roof, under: rich ? m.ceil : m.soffit });
  if (rich && D.near) {
    // Timber band let into the fascia.
    D.wall(m.slat, s0 - 0.8, s1 + 0.8, off(front, -sg * 1.23), H + 0.14, H + 0.42, -sg);
  }
  if (D.near) D.wall(m.dark, s0 - 0.8, s1 + 0.8, off(front, -sg * 1.22), H, H + 0.08, -sg);
  if (o.solar) {
    const n = Math.max(1, Math.round((s1 - s0) / 26));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n + 2.5, c = s0 + ((s1 - s0) * (i + 1)) / n - 2.5;
      D.slab(m.solar, a, c, off(a0, 1.2), off(a1, -1.2), roofT, roofT + 0.25);
    }
  }
  if (o.crown) {
    const [c0, c1] = o.crown;
    // Raised plant enclosure set back on the roof.
    D.slab(m.clad, c0, c1, ...lo(off(front, sg * 3.5), off(back, -sg * 1)), roofT, roofT + 1.6, { top: m.roof });
    if (D.near) D.wall(m.slat, c0 + 2, c1 - 2, off(front, sg * 3.47), roofT + 0.4, roofT + 1.3, -sg);
  }
  const bays = Math.max(2, Math.round((s1 - s0) / 6)), bw = (s1 - s0) / bays;
  // Outer wall: glazing between white piers, as seen from the gardens.
  D.wall(m.glass, s0, s1, back, fl, H, sg, 6, fl);
  for (let i = 0; i <= bays; i++) {
    const s = s0 + i * bw;
    if (rich) { D.post(m.white, s - 0.25, front(s), fl, H, 0.5, 0.16); D.post(m.white, s + 0.25, front(s), fl, H, 0.5, 0.16); }
    else D.post(m.white, s, front(s), fl, H, 0.7, 0.3);
    if (D.near) D.post(m.white, s, back(s), fl, H, 0.3, 0.8);
  }
  for (const [s, k] of [[s0, -1], [s1, 1]]) D.cross(m.glass, s, g0(s), g1(s), fl, H, k, fl);
  const inner: F = (s) => glass(s) + sg * Math.min(3.6, Math.abs(back(s) - glass(s)) - 0.3);
  const seq = o.open ? ['open', 'open', 'open', 'open', 'slat'] : ['glass', 'open', 'open', 'open', 'slat', 'glass', 'glass'];
  const kind = (i: number) => (i < 0 || i >= bays ? '' : D.lod > 0 ? 'glass' : seq[i % seq.length]);
  for (let i = 0; i < bays; i++) {
    const a = s0 + i * bw, c = a + bw, mid = (a + c) / 2, k0 = kind(i);
    if (k0 === 'glass') {
      D.wall(m.glass, a, c, glass, fl, H, -sg, 6, fl);
      if (D.near) {
        D.post(m.white, a, glass(a), fl, H, 0.25, 0.5);
        for (const k of [1, 2]) { const s = a + (bw * k) / 3; D.post(m.dark, s, glass(s) - sg * 0.04, fl, H, 0.1, 0.07); }
        D.wall(m.dark, a, c, off(glass, -sg * 0.03), H - 0.3, H, -sg);
      }
    } else if (k0 === 'slat') {
      D.wall(m.slat, a, c, glass, fl, H, -sg, 6);
      // A louvred screen steps forward to the column line.
      if (rich) for (let s = a + 0.8; s < c - 0.6; s += 0.4) D.post(m.table, s, front(s) + sg * 0.5, fl, H, 0.25, 0.08);
    } else {
      // Open dining room with real depth, shared by neighbouring bays.
      const [r0, r1] = lo(glass, inner), u = i + Math.floor(s0);
      D.top(m.floor, a, c, r0, r1, fl + 0.01);
      if (!rich) D.top(m.ceil, a, c, r0, r1, H - 0.02, true);
      D.q(m.bar, [at(a, inner(a), fl), at(c, inner(c), fl), at(c, inner(c), H), at(a, inner(a), H)], east(mid, -sg), [[u, 0], [u + 0.999, 0], [u + 0.999, 0.999], [u, 0.999]]);
      D.wall(m.dark, a, c, glass, H - 0.3, H, -sg);
      if (kind(i - 1) !== 'open') D.post(m.white, a, glass(a), fl, H, 0.25, 0.5);
      for (const k of [-1.4, 1.4]) {
        const s = mid + k, d = glass(s) + sg * 1.4;
        table(D, s, d, fl, m.seat, m.seatDark);
        D.frame(s, d, 0, () => { D.box(m.dark, -0.01, H - 1.3, -0.01, 0.01, H, 0.01); D.box(m.lamp, -0.16, H - 1.55, -0.16, 0.16, H - 1.3, 0.16, true); });
      }
      for (const [s, k, nb] of [[a, 1, i - 1], [c, -1, i + 1]]) {
        if (kind(nb) === 'open') continue;
        const w = s + k * 0.02, e = u + 1;
        D.q(m.bar, [at(w, glass(s), fl), at(w, inner(s), fl), at(w, inner(s), H), at(w, glass(s), H)], north(s, k), [[e + 0.2, 0], [e + 0.8, 0], [e + 0.8, 0.999], [e + 0.2, 0.999]]);
      }
    }
    if (D.near && k0 !== 'slat' && porch > 1.8) {
      for (const k of [-1.5, 1.5]) if (R() < 0.8) table(D, mid + k, front(mid + k) + sg * (porch * 0.5), fl);
    }
  }
}

// ---------- lift cores ----------
function core(D: Deck, s: number, d: number) {
  const { b, m } = D, H = L.coreH, X = 4.5, Z = 10, G = 4.0;
  D.frame(s, d, 0, () => {
    if (D.lod === 2) { D.box(m.core, -X, 0, -Z, X, H, Z, false, m.roof); return; }
    // Panelled overrun.
    const wallq = (p: [number, number], q: [number, number], f: Vec3, h0: number, h1: number, S: Surf, v0 = 0) => {
      const w = Math.hypot(q[0] - p[0], q[1] - p[1]);
      D.q(S, [[p[0], h0, p[1]], [q[0], h0, q[1]], [q[0], h1, q[1]], [p[0], h1, p[1]]], f, [[0, h0 - v0], [w, h0 - v0], [w, h1 - v0], [0, h1 - v0]]);
    };
    const ring = (x: number, z: number, h0: number, h1: number, S: Surf, v0 = 0) => {
      wallq([x, -z], [x, z], [1, 0, 0], h0, h1, S, v0); wallq([-x, -z], [-x, z], [-1, 0, 0], h0, h1, S, v0);
      wallq([-x, -z], [x, -z], [0, 0, -1], h0, h1, S, v0); wallq([-x, z], [x, z], [0, 0, 1], h0, h1, S, v0);
    };
    ring(X, Z, G + 0.4, H, m.core, G + 0.4);
    D.q(m.roof, [[-X, H, -Z], [X, H, -Z], [X, H, Z], [-X, H, Z]], UP);
    // Canopy.
    const cx = X + 1.3, cz = Z + 1.6;
    ring(cx, cz, G, G + 0.4, m.clad);
    D.q(m.roof, [[-cx, G + 0.4, -cz], [cx, G + 0.4, -cz], [cx, G + 0.4, cz], [-cx, G + 0.4, cz]], UP);
    D.ao(0.8, () => D.q(m.soffit, [[-cx, G, -cz], [cx, G, -cz], [cx, G, cz], [-cx, G, cz]], DOWN));
    // Recessed glazed lobby. Up close the side facing the walk opens onto a room with real depth.
    const gx = X - 0.8, gz = Z - 1.0;
    if (!D.near) D.ao(0.8, () => ring(gx, gz, 0, G, m.lobby, 0.2));
    else {
      D.ao(0.8, () => {
        wallq([-gx, -gz], [-gx, gz], [-1, 0, 0], 0, G, m.lobby, 0.2);
        wallq([-gx, -gz], [gx, -gz], [0, 0, -1], 0, G, m.lobby, 0.2); wallq([-gx, gz], [gx, gz], [0, 0, 1], 0, G, m.lobby, 0.2);
      });
      const bx = gx - 3.2, H0 = 0.02;
      D.q(m.floor, [[bx, H0, -gz], [gx, H0, -gz], [gx, H0, gz], [bx, H0, gz]], UP);
      D.q(m.ceil, [[bx, G - 0.02, -gz], [gx, G - 0.02, -gz], [gx, G - 0.02, gz], [bx, G - 0.02, gz]], DOWN);
      for (let i = 0; i < 3; i++) {
        const z0 = gz - (i * 2 * gz) / 3, z1 = z0 - (2 * gz) / 3;
        wallq([bx, z0], [bx, z1], [1, 0, 0], 0, G, m.hall, 0);
      }
      for (const sz of [-1, 1]) D.q(m.hall, [[gx, 0, sz * (gz - 0.02)], [bx, 0, sz * (gz - 0.02)], [bx, G, sz * (gz - 0.02)], [gx, G, sz * (gz - 0.02)]], [0, 0, -sz], [[0.3, 0], [3.5, 0], [3.5, G], [0.3, G]]);
      // Reception desk and a pair of sofas.
      D.box(m.pave, bx + 1.0, 0, -1.6, bx + 1.7, 1.05, 1.6, false, m.table);
      for (const z of [-6.2, 6.0]) {
        D.box(m.seatDark, bx + 0.3, 0, z - 1.2, bx + 1.2, 0.42, z + 1.2);
        D.box(m.seatDark, bx + 0.2, 0, z - 1.2, bx + 0.5, 0.85, z + 1.2);
        D.box(m.table, bx + 1.6, 0, z - 0.5, bx + 2.2, 0.4, z + 0.5);
      }
      D.box(m.dark, gx - 0.06, 0, -gz, gx + 0.08, 0.12, gz); D.box(m.dark, gx - 0.06, G - 0.25, -gz, gx + 0.08, G, gz, true);
      D.box(m.dark, gx - 0.04, 3.0, -gz, gx + 0.06, 3.08, gz, true);
      // Timber-clad pier at the south end.
      D.box(m.slat, gx - 0.4, 0, gz - 2.25, gx + 0.12, G, gz);
    }
    for (const z of [-5, 4]) D.box(m.solar, -3, H, z - 3, 3, H + 0.3, z + 3);
    if (!D.near) return;
    // Parapet lip and a recessed shadow joint under it.
    D.box(m.white, -X - 0.08, H - 0.1, -Z - 0.08, X + 0.08, H + 0.25, Z + 0.08, true, m.roof);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) D.box(m.white, sx * X - 0.12, G + 0.4, sz * Z - 0.12, sx * X + 0.12, H, sz * Z + 0.12);
    for (let z = -gz; z <= gz + 0.01; z += gz / 4) D.box(m.dark, gx - 0.06, 0, z - 0.06, gx + 0.08, G, z + 0.06);
    for (const sz of [-1, 1]) for (let x = -gx; x <= gx + 0.01; x += gx / 2) D.box(m.dark, x - 0.06, 0, sz * gz - 0.08, x + 0.06, G, sz * gz + 0.08);
    // Slender columns at the canopy edge.
    for (let z = -cz + 0.4; z <= cz; z += (2 * cz - 0.8) / 5) D.box(m.white, cx - 0.5, 0, z - 0.1, cx - 0.3, G, z + 0.1);
    // Entrance portal.
    D.box(m.dark, gx, 0, -2.4, gx + 0.5, 3.0, -2.2); D.box(m.dark, gx, 0, 2.2, gx + 0.5, 3.0, 2.4); D.box(m.dark, gx, 2.9, -2.4, gx + 0.5, 3.2, 2.4, true);
    for (let z = -9; z <= 9; z += 3) D.box(m.lamp, X + 0.4, G - 0.03, z - 0.1, X + 0.6, G, z + 0.1, true);
    b.strut(m.steel, [1, H, 8], [1, H + 4, 8], 0.06, 4);
    D.box(m.roof, -1.5, H, -1, 1.5, H + 1.2, 1);
  });
  D.slab(m.stone, s - 10.5, s + 10.5, -18.3, -16.5, -0.05, BED, { top: m.soil });
}

// ---------- gardens ----------
function bed(D: Deck, G: Grove) {
  const { b, m } = D;
  if (D.lod === 2) { D.top(m.soil, G.s0, G.s1, G.d0, G.d1, G.y); return; }
  D.slab(m.stone, G.s0, G.s1, G.d0, G.d1, -0.05, G.y, { top: m.soil });
  const f = G.side > 0 ? G.d0 : G.d1;
  D.slab(m.coping, G.s0, G.s1, off(f, G.side > 0 ? -0.05 : -0.35), off(f, G.side > 0 ? 0.35 : 0.05), G.y - 0.08, G.y + 0.04);
  if (!D.near) {
    const ss = range(G.s0 + 0.5, G.s1 - 0.5, D.n(G.s1 - G.s0, 4));
    D.ao(0.8, () => patch(b, OLD.leaf, ss, [0, 0.25, 0.5, 0.75, 1], (s, u) => at(s, G.d0(s) + 0.3 + (G.d1(s) - G.d0(s) - 0.6) * u, G.y - 0.1 + Math.sin(Math.PI * u) * (G.open ? 1.3 : 2.2 + 0.6 * Math.sin(s * 0.7)) * Math.min(1, (s - G.s0) / 5, (G.s1 - s) / 5)), (s, u) => [s, u * 8], UP));
  }
}

function terrace(D: Deck) {
  const { m } = D;
  for (const H of HEDGES) D.slab(m.stone, H.s0, H.s1, H.d0, H.d1, H.y0, H.y, { top: m.soil });
  for (const u of PARASOLS) {
    if (D.near) table(D, u.s, u.d, 0);
    parasol(D, u.s, u.d, 0, u.cream ? m.cream : m.red, u.r);
  }
  if (D.near) for (const s of [290, 298, 306]) bench(D, s, edgeE(s) - 3.2);
}

function build(b: MeshBuilder, m: DeckMats, lod: number, st: number[]) {
  const D = new Deck(b, m, lod);
  pool(D);
  for (const c of CORES) core(D, c.s, c.d);
  for (const G of GROVES) bed(D, G);
  const out = (s: number) => edgeE(s) - 1.4;
  const mid = (L.hall[0] + L.hall[1]) / 2;
  hall(D, L.hall[0], L.hall[1], eastOf(L.hallBack), out, 1, L.hallH, { solar: true, open: true, porch: 2.8, crown: [mid - 4, mid + 14] });
  hall(D, SOUTH_HALL[0], SOUTH_HALL[1], eastOf(2.6), out, 1, 4.0, { porch: 2.2 });
  hall(D, SW_HALL[0], SW_HALL[1], west(2.4), (s) => edgeW(s) + 1.6, -1, 4.0, { porch: 2.4, open: true });
  terrace(D);
  // The decking goes last, so what stands on it hides its shading.
  const covers: Cover[] = lod > 0 ? [] : [
    ...GROVES.map((G) => ({ s0: G.s0, s1: G.s1, d0: G.d0, d1: G.d1, sg: G.side })),
    { s0: L.hall[0], s1: L.hall[1], d0: eastOf(L.hallBack), d1: out, sg: 1 },
    { s0: SOUTH_HALL[0], s1: SOUTH_HALL[1], d0: eastOf(2.6), d1: out, sg: 1 },
    { s0: SW_HALL[0], s1: SW_HALL[1], d0: (s) => edgeW(s) + 1.6, d1: west(2.4), sg: -1 },
  ];
  ground(D, st, covers);
}

// ---------- wiring ----------
let recorder: DeckRecorder | undefined;

/** Builds the rebuilt deck beside `old`, which stays in the same meshes for the switch in deckswitch.ts. */
export function rebuildDeck(b: MeshBuilder, st: number[], old: () => void) {
  const R = (recorder = new DeckRecorder(b));
  R.record('old', old);
  if (b.lod > 0) { R.record('next', () => build(b, deckMats(), b.lod, st)); return; }
  // The planting follows this plan at every tier, so the low tier takes the simpler deck in a layer of its own.
  if (!b.atLeast('medium')) { R.record('next', () => b.detail('low' as 'medium', (d) => build(d, deckMats(), 1, st), { light: 'none' })); return; }
  const m = deckMats(deckSkin()?.uber);
  R.record('next', () => b.detail('medium', (d) => build(d, m, 0, st), { light: 'none' }));
}

/** Tag the deck ranges once the meshes exist. */
export function tagDecks() { recorder?.install(); recorder = undefined; }
