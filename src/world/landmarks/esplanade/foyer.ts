/** Street-level foyer under each shell: clear glazing on modelled mullions over a shallow built interior. */
import { I, X } from './fit';
import { potPlant } from './front';
import { type P2, type V3, add, at, cross, hash, mix, mul, norm, sub } from './layout';
import { Mesh, normals2, off } from './mesh';
import type { Shape } from './shape';
import { domeSkin } from './skin';

const UP: V3 = [0, 1, 0], DN: V3 = [0, -1, 0];
/** Height of the foyer floor and the sill between columns. */
export const SILL = 0.6;
export const RECESS_B = 4.0, RECESS_T = 3.0;
const DEPTH = 7.5, DECK = 5.2, PANE = 4.6;

export interface FoyerPlan {
  sh: Shape; n: number; rim: V3[]; plan: P2[]; N: P2[]; U: number[];
  /** Open stretches as index lists (may wrap). */
  runs: number[][];
}

export const columnsOf = (sh: Shape) => (sh.s.name === 'concert' ? 22 : 24);

export function foyerPlan(sh: Shape, hidden: (x: number, z: number) => boolean): FoyerPlan {
  const n = columnsOf(sh) * 8;
  const rim = sh.rim(n).map((p) => sh.world(p));
  const plan: P2[] = rim.map((p) => [p[0], p[2]]);
  const N = normals2(plan, true, [sh.s.cx, sh.s.cz]);
  const U = [0];
  for (let i = 0; i < n; i++) U.push(U[i] + Math.hypot(plan[(i + 1) % n][0] - plan[i][0], plan[(i + 1) % n][1] - plan[i][1]));
  const open = (i: number) => { const m = mix(rim[i], rim[(i + 1) % n], 0.5); return !hidden(m[0], m[2]); };
  let s = 0;
  while (s < n && open(s)) s++;
  const runs: number[][] = [];
  let cur: number[] | null = null;
  for (let k = 0; k < n; k++) {
    const i = (s + k) % n;
    if (open(i)) { if (!cur) runs.push((cur = [i])); cur.push(i + 1); } else cur = null;
  }
  return { sh, n, rim, plan, N, U, runs: runs.filter((r) => r.length > 6) };
}

/** Accessors over one stretch. `d` is depth inward from the rim. */
function stretch(F: FoyerPlan, run: number[]) {
  const w = (k: number) => run[k] % F.n;
  const top = (k: number) => F.rim[w(k)][1] - 0.9;
  const P = (k: number, d: number, y: number): V3 => at(off(F.plan[w(k)], F.N[w(k)], -d), y);
  const G = (k: number, y: number, d = 0): V3 => P(k, RECESS_B + ((RECESS_T - RECESS_B) * (y - SILL)) / (top(k) - SILL) + d, y);
  const out = (k: number): V3 => [F.N[w(k)][0], 0, F.N[w(k)][1]];
  const S = [0];
  for (let k = 1; k < run.length; k++) S.push(S[k - 1] + (F.U[w(k - 1) + 1] - F.U[w(k - 1)]));
  /** Point at fractional index. */
  const Q = (k: number, d: number, y: number): V3 => { const i = Math.min(run.length - 2, Math.max(0, Math.floor(k))); return mix(P(i, d, y), P(i + 1, d, y), k - i); };
  const step = S[S.length - 1] / (run.length - 1);
  const seed = F.sh.s.name === 'concert' ? 1 : 2;
  // The concourse is lit along its whole length, with gentle variation.
  const light = (k: number) => { const s = S[Math.round(k)]; return 0.95 + 0.3 * Math.sin(s / 11 + seed * 2 + run[0] + 0.8 * Math.sin(s / 23)); };
  /** Transom heights on a level grid. */
  const transoms = (k: number) => { const out: number[] = []; for (let y = SILL + PANE; y < Math.min(top(k), top(k + 1)) - 1.2; y += PANE) out.push(y); return out; };
  const deck = (k: number) => top(k) > DECK + 2.6;
  const deckD = (k: number) => RECESS_B + 3.2 + 0.9 * Math.sin(S[k] / 9 + seed);
  return { w, top, P, G, out, S, Q, step, seed, light, transoms, deck, deckD, last: run.length - 1 };
}
type St = ReturnType<typeof stretch>;

const BACK = RECESS_B + DEPTH;

/** Where stairs climb to the balcony: [start index, end index]. */
function stairsOf(T: St): [number, number][] {
  const span = Math.round(9 / T.step), out: [number, number][] = [];
  for (let k = 10; k + span < T.last - 8; k += Math.round(46 / T.step)) if (T.deck(k) && T.deck(k + span)) out.push([k, k + span]);
  return out;
}

function stair(m: Mesh, T: St, a: number, b: number, steps: number) {
  const d0 = RECESS_B + 1.0, d1 = RECESS_B + 2.6, L = T.light(a);
  const along = norm(sub(T.Q(b, d0, 0), T.Q(a, d0, 0)));
  const y = (t: number) => SILL + (DECK - SILL) * t;
  m.use(I.wood, 1, L);
  for (let i = 0; i < steps; i++) {
    const k0 = a + ((b - a) * i) / steps, k1 = a + ((b - a) * (i + 1)) / steps, y0 = y(i / steps), y1 = y((i + 1) / steps);
    m.quad(T.Q(k0, d0, y0), T.Q(k0, d1, y0), T.Q(k0, d1, y1), T.Q(k0, d0, y1), mul(along, -1));
    m.quad(T.Q(k0, d0, y1), T.Q(k1, d0, y1), T.Q(k1, d1, y1), T.Q(k0, d1, y1), UP);
  }
  m.use(I.slab, 1, L);
  const o = T.out(a);
  m.quad(T.Q(a, d0, SILL), T.Q(b, d0, DECK - 0.5), T.Q(b, d0, DECK + 0.15), T.Q(a, d0, SILL + 0.35), o);
  m.quad(T.Q(a, d0, SILL), T.Q(b, d0, DECK - 0.5), T.Q(b, d1, DECK - 0.5), T.Q(a, d1, SILL), DN);
  // landing onto the balcony
  const e = Math.min(T.last, b + 2 / T.step);
  m.quad(T.Q(b, d0, DECK), T.Q(e, d0, DECK), T.Q(e, d1 + 2.5, DECK), T.Q(b, d1 + 2.5, DECK), UP);
  m.quad(T.Q(b, d0, DECK - 0.5), T.Q(e, d0, DECK - 0.5), T.Q(e, d1 + 2.5, DECK - 0.5), T.Q(b, d1 + 2.5, DECK - 0.5), DN);
  m.quad(T.Q(b, d0, DECK - 0.5), T.Q(e, d0, DECK - 0.5), T.Q(e, d0, DECK), T.Q(b, d0, DECK), o);
  m.use(I.steel, 1, L);
  for (const d of [d0 + 0.05, d1 - 0.05]) {
    m.beam(T.Q(a, d, SILL + 1.1), T.Q(b, d, DECK + 1.1), 0.07);
    for (let i = 0; i <= 6; i++) { const k = a + ((b - a) * i) / 6; m.beam(T.Q(k, d, y(i / 6)), T.Q(k, d, y(i / 6) + 1.1), 0.05); }
  }
  m.use(I.strip, 1, 0.5 * L);
  m.quad(T.Q(a, d0 - 0.02, SILL + 0.2), T.Q(b, d0 - 0.02, DECK), T.Q(b, d0 - 0.02, DECK + 0.06), T.Q(a, d0 - 0.02, SILL + 0.26), o);
}

export function buildFoyer(m: Mesh, F: FoyerPlan) {
  const sk = domeSkin(F.sh.s.name, 1.6);
  for (const run of F.runs) {
    const T = stretch(F, run), { P, G, out, S, top, light } = T;
    const stairs = stairsOf(T);
    for (let k = 0; k < T.last; k++) {
      const o = out(k), t0 = top(k), t1 = top(k + 1), L0 = light(k), L1 = light(k + 1), s0 = S[k], s1 = S[k + 1];
      const gn = norm([o[0], -0.1, o[2]]);
      m.use(X.glass);
      m.quadUV([G(k, SILL), G(k + 1, SILL), G(k + 1, t1), G(k, t0)], [[s0, SILL], [s1, SILL], [s1, t1], [s0, t0]], gn);
      // orthogonal grid of tall panes
      m.use(X.mullion, 0.9, 0.25 * L0);
      m.bar(G(k, SILL), G(k, t0), gn, 0.09, 0.12);
      m.bar(G(k, SILL + 0.05), G(k + 1, SILL + 0.05), gn, 0.1, 0.1);
      for (const y of T.transoms(k)) m.bar(G(k, y), G(k + 1, y), gn, 0.12, 0.12);
      if (T.w(k) % 4 === 0) { m.use(I.steel, 1, L0); m.beam(G(k, SILL, 0.35), G(k, t0, 0.35), 0.16, 0.4, { side: cross(UP, o) }); }

      // floor
      m.use(I.floor);
      m.quad(P(k, RECESS_B - 0.1, SILL), P(k + 1, RECESS_B - 0.1, SILL), P(k + 1, BACK, SILL), P(k, BACK, SILL), UP, 1, 0.7, L0, L0 * 0.8);
      // concourse wall and the open volume above
      const hasDeck = T.deck(k) && T.deck(k + 1);
      const wallTop = hasDeck ? DECK : Math.min(t0, t1) - 1;
      const bay = Math.floor(s0 / 12), kind = hash(bay, T.seed);
      m.use(kind < 0.25 ? I.foyerWood : I.foyerWall, 1, L0 * (kind > 0.85 ? 0.8 : 1.2));
      m.quadUV([P(k, BACK, SILL), P(k + 1, BACK, SILL), P(k + 1, BACK, wallTop), P(k, BACK, wallTop)], [[s0, 4.6 - (wallTop - SILL)], [s1, 4.6 - (wallTop - SILL)], [s1, 4.6 - 0.001], [s0, 4.6 - 0.001]], o, 0.65, 1);
      const u = s0 - bay * 12;
      if (u > 4 && u < 5.5) {
        // doorway
        m.use(I.dark, 1, L0);
        m.quad(P(k, BACK - 0.05, SILL), P(k + 1, BACK - 0.05, SILL), P(k + 1, BACK - 0.05, SILL + 2.7), P(k, BACK - 0.05, SILL + 2.7), o);
        m.use(I.lens, 1, 0.6 * L0);
        m.quad(P(k, BACK - 0.08, SILL + 2.9), P(k + 1, BACK - 0.08, SILL + 2.9), P(k + 1, BACK - 0.08, SILL + 3.05), P(k, BACK - 0.08, SILL + 3.05), o);
      } else if (u > 8 && u < 9.5 && kind < 0.7) {
        m.use(I.poster, 1, L0, 0.6 + 0.5 * hash(bay, 7));
        m.quad(P(k, BACK - 0.06, SILL + 0.8), P(k + 1, BACK - 0.06, SILL + 0.8), P(k + 1, BACK - 0.06, SILL + 2.8), P(k, BACK - 0.06, SILL + 2.8), o);
      }
      // auditorium wall above the balcony, opening to the deeper volume higher up
      const c0 = Math.min(t0 + 0.2, wallTop + 4.4), c1 = Math.min(t1 + 0.2, wallTop + 4.4);
      m.use(I.foyerWall, 1, L0);
      m.quadUV([P(k, BACK, wallTop), P(k + 1, BACK, wallTop), P(k + 1, BACK, c1), P(k, BACK, c0)], [[s0, 0.2], [s1, 0.2], [s1, 0.2 + c1 - wallTop], [s0, 0.2 + c0 - wallTop]], o, 0.9, 0.7);
      m.use(sk.back, 1, 0.8 + 0.8 * L0);
      if (t0 + 0.2 > c0 || t1 + 0.2 > c1) m.quad(P(k, BACK, c0), P(k + 1, BACK, c1), P(k + 1, BACK, t1 + 0.2), P(k, BACK, t0 + 0.2), o);
      m.quad(G(k, t0 + 0.1), G(k + 1, t1 + 0.1), P(k + 1, BACK, t1 + 0.2), P(k, BACK, t0 + 0.2), DN);

      if (hasDeck) {
        const d0 = T.deckD(k), d1 = T.deckD(k + 1), th = 0.55;
        m.use(I.foyerWood, 1, L0);
        m.quad(P(k, d0, DECK - th), P(k + 1, d1, DECK - th), P(k + 1, d1, DECK + 0.1), P(k, d0, DECK + 0.1), o, 0.8, 1);
        m.use(I.floor);
        m.quad(P(k, d0, DECK), P(k + 1, d1, DECK), P(k + 1, BACK, DECK), P(k, BACK, DECK), UP, 1, 0.7, L0, L0 * 0.7);
        m.use(I.foyerCeil);
        m.quad(P(k, d0, DECK - th), P(k + 1, d1, DECK - th), P(k + 1, BACK, DECK - th), P(k, BACK, DECK - th), DN, 1, 0.8, L0, L0);
        m.use(I.strip, 1, 0.5 * L0);
        m.quad(P(k, d0 - 0.02, DECK - 0.12), P(k + 1, d1 - 0.02, DECK - 0.12), P(k + 1, d1 - 0.02, DECK - 0.05), P(k, d0 - 0.02, DECK - 0.05), o);
        if (!stairs.some(([, b]) => k >= b && k < b + 2 / T.step)) {
          m.use(I.steel, 1, L0);
          m.beam(P(k, d0 + 0.1, DECK + 1.1), P(k + 1, d1 + 0.1, DECK + 1.1), 0.07);
          m.beam(P(k, d0 + 0.1, DECK + 0.1), P(k, d0 + 0.1, DECK + 1.1), 0.05);
        }
        // upper balcony where the eave is high
        const up = DECK + 5;
        if (t0 > up + 2.5 && t1 > up + 2.5) {
          const e0 = d0 + 1.2, e1 = d1 + 1.2;
          m.use(I.foyerWood, 1, L1);
          m.quad(P(k, e0, up - th), P(k + 1, e1, up - th), P(k + 1, e1, up + 0.5), P(k, e0, up + 0.5), o, 0.8, 1);
          m.use(I.foyerCeil);
          m.quad(P(k, e0, up - th), P(k + 1, e1, up - th), P(k + 1, BACK, up - th), P(k, BACK, up - th), DN, 1, 0.8, L0, L0);
          m.use(I.strip, 1, 0.4 * L1);
          m.quad(P(k, e0 - 0.02, up), P(k + 1, e1 - 0.02, up), P(k + 1, e1 - 0.02, up + 0.07), P(k, e0 - 0.02, up + 0.07), o);
        }
        if (T.w(k) % 6 === 3) {
          m.use(I.slab);
          const c = P(k, d0 + 0.6, SILL);
          m.column(c, [c[0], DECK - th, c[2]], 0.3, 0.3, 8, 1, () => 0.9, (t) => L0 * (0.6 + 0.6 * t));
        }
      } else {
        m.use(I.foyerCeil);
        m.quad(P(k, BACK - 3, wallTop), P(k + 1, BACK - 3, wallTop), P(k + 1, BACK, wallTop), P(k, BACK, wallTop), DN, 1, 0.8, L0, L0);
      }
      // close the balcony ends
      if (hasDeck !== (k + 2 <= T.last && T.deck(k + 1) && T.deck(k + 2)) && k + 1 < T.last) {
        m.use(I.slab, 1, L0);
        const dir = mul(norm(sub(P(k + 1, 5, 0), P(k, 5, 0))), hasDeck ? 1 : -1);
        m.quad(P(k + 1, T.deckD(k + 1), DECK - 0.55), P(k + 1, BACK, DECK - 0.55), P(k + 1, BACK, DECK + 0.1), P(k + 1, T.deckD(k + 1), DECK + 0.1), dir);
      }
    }
    for (const [a, b] of stairs) stair(m, T, a, b, 22);
    // end walls
    for (const [k, kk] of [[0, 1], [T.last, T.last - 1]]) {
      m.use(I.plaster, 0.8, light(k));
      m.quad(G(k, SILL), P(k, BACK, SILL), P(k, BACK, top(k) + 0.2), G(k, top(k) + 0.2), sub(P(kk, 5, 0), P(k, 5, 0)));
    }
    furnish(m, T, 0);
  }
}

/** Box standing on the floor of a stretch. */
function piece(m: Mesh, T: St, k: number, d: number, y: number, w: number, h: number, dep: number, L: number, s = I.wood) {
  const i = Math.min(T.last - 1, Math.floor(k)), o = T.out(i), t = norm(cross(UP, o));
  const c = T.Q(k, d, y);
  m.use(s, 1, L);
  m.cuboid(add(add(c, t, -w / 2), o, dep / 2), mul(t, w), [0, h, 0], mul(o, -dep), 4, 0.7, 1);
}

/** Counters, seating and planters. Level 0 is the base set; 1 and 2 add to it on high and ultra. */
function furnish(m: Mesh, T: St, level: number) {
  const stairs = stairsOf(T);
  const every = [7, 5, 3.5][level] / T.step;
  for (let k = 3 + level * 1.7, i = 0; k < T.last - 3; k += every * (0.6 + 0.8 * hash(i, T.seed, level + 3)), i++) {
    if (stairs.some(([a, b]) => k > a - 2 && k < b + 3)) continue;
    const r = hash(i, T.seed, level + 11), L = T.light(k), d = RECESS_B + 1.6 + hash(i, 3, level) * 1.2;
    if (level === 0) {
      const w = 0.7 + 0.6 * hash(i, 21, T.seed), cloth = hash(i, 22) < 0.5 ? I.fabric : I.fabric2;
      if (r < 0.35) { piece(m, T, k, BACK - 1.6, SILL, 4 * w, 1.05, 0.8, L); piece(m, T, k, BACK - 1.6, SILL + 1.05, 4 * w + 0.2, 0.08, 1, L, I.slab); }
      else if (r < 0.6) { piece(m, T, k, d, SILL, 2.4 * w, 0.45, 0.8, L, cloth); piece(m, T, k, d + 0.35, SILL + 0.45, 2.4 * w, 0.4, 0.2, L, cloth); }
      else if (r < 0.75) { piece(m, T, k, d, SILL, 0.7, 0.1, 0.4, L, I.dark); piece(m, T, k, d, SILL + 0.1, 0.6, 1.7, 0.06, L, I.poster); }
      else potPlant(m, T.Q(k, d, SILL), 2.2, L);
    } else if (level === 1) {
      if (r < 0.5) {
        // café table with chairs
        const c = T.Q(k, d + 1.2, SILL);
        m.use(I.wood, 1, L); m.beam(add(c, UP, 0.72), add(c, UP, 0.77), 0.9, 0.9, { sides: 8, cap: true });
        m.use(I.dark, 1, L); m.beam(c, add(c, UP, 0.72), 0.08);
        for (const s of [-1, 1]) { piece(m, T, k + (s * 0.8) / T.step, d + 1.2, SILL, 0.45, 0.45, 0.45, L, I.fabric2); piece(m, T, k + (s * 1.0) / T.step, d + 1.2, SILL + 0.45, 0.06, 0.45, 0.45, L, I.fabric2); }
      } else if (T.deck(Math.round(k))) piece(m, T, k, BACK - 1.2, DECK, 2, 0.45, 0.7, L, I.fabric2);
    } else {
      // visitors in the concourse and on the balcony
      const y = r < 0.4 && T.deck(Math.round(k)) ? DECK : SILL, dd = y > SILL ? T.deckD(Math.round(k)) + 0.8 + r : d + r * 3;
      const c = T.Q(k, dd, y), h = 1.55 + 0.25 * hash(i, 9);
      m.use(r < 0.5 ? I.fabric2 : I.dark, 1, L);
      m.column(c, add(c, UP, h * 0.5), 0.13, 0.17, 6, 1, () => 1, () => L, 0.7);
      m.use([I.fabric, I.fabric2, I.slab, I.leaf][i % 4], 1, L);
      m.column(add(c, UP, h * 0.5), add(c, UP, h * 0.84), 0.17, 0.2, 6, 1, () => 1, () => L, 0.65);
      m.use(I.wood, 1, L);
      m.column(add(c, UP, h * 0.86), add(c, UP, h), 0.1, 0.09, 6, 1, () => 1, () => L);
    }
  }
}

/** Extra foyer structure for high (1) and ultra (2). */
export function foyerDetail(m: Mesh, F: FoyerPlan, level: number) {
  for (const run of F.runs) {
    const T = stretch(F, run), { P, G, out, top, light } = T;
    for (let k = 0; k < T.last; k++) {
      const o = out(k), L = light(k), gn = norm([o[0], -0.1, o[2]]);
      const ys = T.transoms(k);
      if (level === 1) {
        // inner fins behind each mullion and a glazing bead along each transom
        m.use(I.steel, 1, 0.7 + 0.5 * L);
        m.bar(G(k, SILL, 0.3), G(k, top(k), 0.3), gn, 0.06, 0.28);
        m.use(X.mullion, 0.9, 0.3 * L);
        for (const y of ys) m.bar(G(k, y + 0.12), G(k + 1, y + 0.12), gn, 0.04, 0.06);
        if (T.deck(k) && T.deck(k + 1)) {
          const d0 = T.deckD(k) + 0.1, d1 = T.deckD(k + 1) + 0.1;
          m.beam(P(k, d0, DECK + 0.6), P(k + 1, d1, DECK + 0.6), 0.04);
          const mid = mix(P(k, d0, DECK + 0.1), P(k + 1, d1, DECK + 0.1), 0.5);
          m.beam(mid, add(mid, UP, 1), 0.04);
        }
      } else {
        // clamps where mullions cross transoms
        m.use(X.steel, 1, 0.2 * L);
        for (const y of ys) { const c = G(k, y); m.beam(c, add(c, gn, 0.16), 0.16, 0.16, { sides: 6, cap: true }); }
        // timber slats on the balcony fascia
        if (T.deck(k) && T.deck(k + 1)) {
          m.use(I.wood, 1, L);
          for (let j = 0; j < 6; j++) {
            const c = mix(P(k, T.deckD(k), DECK - 0.55), P(k + 1, T.deckD(k + 1), DECK - 0.55), j / 6);
            m.rib(c, add(c, UP, 0.65), o, 0.12, 0.04);
          }
        }
        if (T.deck(k) && k % 2 === 0) {
          m.use(I.lens, 1, L);
          const c = P(k, T.deckD(k) + 0.5, DECK - 0.57);
          m.beam(c, add(c, DN, 0.03), 0.25, 0.25, { sides: 6, cap: true });
        }
      }
    }
    furnish(m, T, level);
  }
}
