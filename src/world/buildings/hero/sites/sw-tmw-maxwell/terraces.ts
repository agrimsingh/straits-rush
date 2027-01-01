// The stack of sky terraces on the north end, still being fitted out in December 2026.
import type { Hole, Kit } from './kit';
import { C, flat, lamp, M } from './look';
import { across, drape, pallet, rail, scaffold, tree } from './parts';
import { CROWN, DECK, F, FH, L4, LV, PU, PV, ROOF, TREEDECK, UE, UM, UW, VE, VW } from './plan';

/** s = u, d = metres north of the western half's wall. */
const T = F(0, VW, 28, VW);
const D = (v: number) => VW - v;
const DE = D(VE), DP = D(PV);
const TH = 0.4;

type Pt = [number, number]; // u, level
interface Run { pts: Pt[]; v: number; back?: number; net?: [number, number] }

const RUNS: Run[] = [
  { pts: [[1.2, 6], [6.4, 6], [11.6, 7], [PU, 7]], v: 18.6 },
  { pts: [[-0.2, 10], [2.4, 10], [8.8, 9], [PU, 9]], v: 17.6 },
  { pts: [[12, 11], [PU, 11]], v: 19.6, back: 2.8 },
  { pts: [[-0.6, 12], [9.4, 12], [15.6, 13], [PU, 13]], v: 17.8 },
  { pts: [[-0.4, 16], [9.3, 16], [15.4, 15], [PU, 15]], v: 17.2 },
  { pts: [[11.4, 17], [PU, 17]], v: 19.8, back: 2.8 },
  { pts: [[-0.6, 18], [9.4, 18], [15.8, 19], [PU, 19]], v: 18.2, net: [10, 19.6] },
];

const levelAt = (r: Run, u: number) => {
  const p = r.pts;
  for (let i = 0; i + 1 < p.length; i++) if (u <= p[i + 1][0]) return LV(p[i][1] + ((p[i + 1][1] - p[i][1]) * (u - p[i][0])) / (p[i + 1][0] - p[i][0]));
  return LV(p[p.length - 1][1]);
};

/** One straight or sloping piece of slab. */
function piece(k: Kit, u0: number, h0: number, u1: number, h1: number, d0: number, d1: number, th = TH) {
  const q = (u: number, h: number, d: number) => k.p(T, u, h, d);
  k.use(M.slab);
  k.quad(q(u0, h0 - th, d1), q(u1, h1 - th, d1), q(u1, h1, d1), q(u0, h0, d1));
  k.use(M.soffit); k.quadT(q(u0, h0 - th, d0), q(u1, h1 - th, d0), q(u1, h1 - th, d1), q(u0, h0 - th, d1), [0, -1, 0]);
  if (k.far) return;
  k.use(M.deck); k.quadT(q(u0, h0, d1), q(u1, h1, d1), q(u1, h1, d0), q(u0, h0, d0), [0, 1, 0]);
}
function endCap(k: Kit, u: number, h: number, d0: number, d1: number, dir: number, th = TH) {
  k.use(M.slab); k.side(T, u, d0, d1, h - th, h, dir);
}

function run(k: Kit, r: Run) {
  const d1 = D(r.v), p = r.pts;
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, la] = p[i], [b, lb] = p[i + 1], ha = LV(la), hb = LV(lb);
    const cuts = [a, ...[UM, PU].filter((c) => c > a + 0.05 && c < b - 0.05), b];
    for (let j = 0; j + 1 < cuts.length; j++) {
      const c0 = cuts[j], c1 = cuts[j + 1], wall = c1 <= UM + 0.05 ? DE : 0;
      // Sloping links are walkways about 2.6 m deep; flat decks reach back to the wall.
      const d0 = la !== lb ? d1 - 2.6 : r.back ? Math.max(wall, d1 - r.back - (c0 >= UM ? 3 : 0)) : wall;
      piece(k, c0, levelAt(r, c0), c1, levelAt(r, c1), d0, d1);
      if (la !== lb && k.near) {
        // Steps on the link.
        const n = 16;
        k.use(M.deck);
        for (let s = 0; s < n; s++) {
          const x0 = c0 + ((c1 - c0) * s) / n, x1 = c0 + ((c1 - c0) * (s + 1)) / n, y = Math.max(levelAt(r, x0), levelAt(r, x1));
          k.floor(T, x0, d0 + 0.2, x1, d1 - 0.25, y);
          const xr = hb > ha ? x0 : x1; k.side(T, xr, d0 + 0.2, d1 - 0.25, y - Math.abs(hb - ha) / n - 0.02, y, hb > ha ? -1 : 1);
        }
      }
    }
    if (r.net && a >= r.net[0] - 1 && b <= r.net[1] + 1) {
      drape(k, T, a, b, d1 - 0.05, (t) => ha + (hb - ha) * t - 0.1, (t) => ha + (hb - ha) * t + 1.5 + 0.15 * Math.sin(t * 9), M.netLite, 0.12, 3);
    } else rail(k, T, a, b, ha, hb, d1 - 0.12);
    if (k.near && la === lb) { k.use(M.reveal); k.rect(T, a, ha - TH, b, ha - TH + 0.08, d1 + 0.01); }
  }
  const [a, la] = p[0], back = r.back ? d1 - r.back : DE;
  endCap(k, a, LV(la), back, d1, -1);
  rail(k, across(T, a + 0.12, back, d1 - back - 0.12, -1), 0, d1 - back - 0.12, LV(la));
  if (k.near) {
    // Where a flat deck meets a narrower link, close the exposed edge.
    for (let i = 1; i + 1 < p.length; i++) {
      const [u, l] = p[i], wall = u < UM ? DE : 0, rising = p[i + 1][1] !== l;
      if (rising !== (p[i - 1][1] !== l)) { endCap(k, u, LV(l), wall, d1 - 2.6, rising ? 1 : -1); rail(k, across(T, u, wall, d1 - 2.6 - wall, rising ? 1 : -1), 0, d1 - 2.6 - wall, LV(l)); }
    }
  }
}

function columns(k: Kit) {
  const seg = k.near ? 14 : k.far ? 4 : 8;
  for (const [u, v, top] of [[3.1, 20.2, LV(20)], [11.6, 21.2, LV(19.5)], [18.6, 22.4, TREEDECK]] as const) {
    k.use(M.col); k.post(T, u, D(v), 0.42, L4, top, seg, 0.42, false);
  }
  if (k.near) {
    // Protective wrapping on the lower columns.
    k.use(M.wrap);
    for (const [u, v, l] of [[11.6, 21.2, 9], [18.6, 22.4, 9], [3.1, 20.2, 12], [18.6, 22.4, 7]] as const) k.post(T, u, D(v), 0.46, LV(l), LV(l) + 2.4, 14, 0.46, false);
  }
}

/** Walls behind the terraces. */
function backdrop(k: Kit) {
  // Eastern half: timber-look battens with glazed openings onto the decks.
  const open: Hole[] = [[3.8, LV(12), 8.2, LV(12) + 5], [4.5, LV(6), 6.2, LV(6) + 2.6], [9.5, LV(9), 12.6, LV(9) + 2.6], [10, LV(13), 12.6, LV(13) + 2.6]];
  k.use(M.tan); k.wall(T, UE, L4, UM, ROOF, DE, k.far ? [] : open);
  if (!k.far) for (const [a, b, c, e] of open) {
    k.use(M.reveal); k.reveal(T, a, b, c, e, DE - 0.4, DE);
    k.pane(T, a, b, c, e, DE - 0.4, { room: 'dark', tint: C.glass, lit: 0, reflect: 0.45, depth: 6, ...(k.near ? {} : { bars: [3, 1] as [number, number] }) });
    if (k.near) {
      k.use(M.mull);
      const n = Math.round((c - a) / 1.3);
      for (let i = 1; i < n; i++) k.bar(T, a + ((c - a) * i) / n, b, a + ((c - a) * i) / n, e, 0.08, DE - 0.4, DE - 0.3);
      if (e - b > 3) k.bar(T, a, b + FH - 0.3, c, b + FH - 0.3, 0.1, DE - 0.4, DE - 0.3);
    }
  }
  // Recessed western half: dark wall with a door at every floor.
  const doors: Hole[] = [];
  for (let l = 4; l < 20; l++) doors.push([15.2, LV(l), 18.4, LV(l) + 2.6]);
  k.use(M.back); k.wall(T, UM, L4, PU, DECK, 0, k.near ? doors : []);
  if (k.near) for (const [a, b, c, e] of doors) {
    k.use(M.inner); k.reveal(T, a, b, c, e, -0.35, 0);
    k.pane(T, a, b, c, e, -0.35, flat());
    k.use(M.mull); k.bar(T, (a + c) / 2, b, (a + c) / 2, e, 0.08, -0.35, -0.27);
  } else if (!k.far) k.pane(T, 15.2, L4, 18.4, DECK, 0.03, { room: 'dark', tint: C.glass, lit: 0, litShare: 0, cell: [3.2, FH], frame: [0, 0.18], frameColor: '#55554f' });
  // Return of the eastern half.
  k.use(M.back); k.side(T, UM, 0, DE, L4, ROOF, 1);
  // Landings in front of the doors on floors without a deck.
  if (k.near) for (const l of [5, 8, 10, 12, 14, 16, 18]) {
    k.use(M.inner); k.box(T, 14.6, LV(l) - 0.3, 0, 19, LV(l), 1.6, 61);
    rail(k, T, 14.6, 19, LV(l), LV(l), 1.5);
  }
}

function pier(k: Kit) {
  const top = DECK + 1.2;
  k.use(M.pier);
  if (k.near) k.bevel(T, PU, L4, 0, UW, top, DP, 0.12, 29);
  else k.box(T, PU, L4, 0, UW, top, DP, 29);
  if (k.near) {
    // Recessed bands every three floors, as on the design.
    k.use(M.reveal);
    for (const l of [7, 11, 12, 15]) { k.rect(T, PU + 0.12, LV(l) - 0.05, UW - 0.12, LV(l) + 0.05, DP + 0.01); k.side(T, UW + 0.01, 0, DP - 0.12, LV(l) - 0.05, LV(l) + 0.05, 1); }
  }
}

/** Sky lounge at level 20: an open steel frame in front of a grey box, with one solid side. */
function crown(k: Kit) {
  const a = 1.1, b = 8.9, d1 = D(19.2), h0 = LV(20), h1 = CROWN, back = DE - 3;
  piece(k, a, h0, b, h0, back, d1, 0.7); endCap(k, a, h0, DE, d1, -1, 0.7); endCap(k, b, h0, DE, d1, 1, 0.7);
  k.use(M.pier); k.box(T, b - 0.4, h0, back, b, h1, d1, 31);
  k.use(M.core); k.box(T, a + 0.8, h0, back, b - 0.4, h1 - 1.2, DE + 0.6, 21);
  k.use(M.steel);
  const w = k.near ? 0.22 : 0.3;
  const post = (s: number, d: number) => k.box(T, s - w / 2, h0, d - w / 2, s + w / 2, h1, d + w / 2, 15);
  for (let i = 0; i < 4; i++) post(a + 0.15 + ((b - a - 0.6) * i) / 3, d1 - 0.15);
  for (let i = 1; i < 4; i++) post(a + 0.15, d1 - 0.15 - ((d1 - back) * i) / 3.2);
  k.box(T, a, h1 - w, d1 - w - 0.04, b - 0.4, h1, d1 - 0.04, 63); k.box(T, 0.04 + a, h1 - w, back, a + w + 0.04, h1, d1, 63);
  if (!k.far) {
    for (let i = 1; i < 4; i++) { const s = a + 0.15 + ((b - a - 0.6) * i) / 3; k.box(T, s - 0.1, h1 - 0.2, back, s + 0.1, h1, d1, 60); }
    for (let i = 1; i < 4; i++) { const d = d1 - 0.15 - ((d1 - back) * i) / 3.2; k.box(T, a, h1 - 0.2, d - 0.1, b - 0.4, h1, d + 0.1, 51); }
  }
  drape(k, T, a, b - 0.4, d1 + 0.05, () => h0 - 0.1, (t) => h0 + 1.7 + 0.1 * Math.sin(t * 7), M.netLite, 0.1, 5);
  drape(k, across(T, a - 0.05, DE, d1 - DE, -1), 0, d1 - DE, 0, () => h0 - 0.1, () => h0 + 1.6, M.netLite, 0.1, 6);
  // Upper deck beside the lounge, with the young trees seen in the photos.
  const dh = TREEDECK, dd = D(21.5);
  piece(k, 12.6, dh, PU, dh, -3, dd); endCap(k, 12.6, dh, DE, dd, -1); endCap(k, PU, dh, -3, dd, 1);
  rail(k, T, 12.6, PU, dh, dh, dd - 0.1);
  k.use(M.col); k.box(T, 13, dh, dd - 1.6, 19.8, dh + 0.6, dd - 0.4, 31);
  k.use(M.core); k.box(T, 14, DECK, -3, 19.6, dh - TH, -0.5, 13);
  for (let i = 0; i < 4; i++) tree(k, T, 13.8 + i * 1.75, dh + 0.5, dd - 1, 0.95 + (i % 2) * 0.1, i);
}

function fittings(k: Kit) {
  // Large wrap of netting over the pool decks between levels 15 and 18.
  const lo = (t: number) => (t < 0.5 ? LV(16) + (LV(15) - LV(16)) * (t / 0.5) : LV(15)) + 1.0 + (t > 0.9 ? (t - 0.9) * 14 : 0) + 0.15 * Math.sin(t * 11);
  const hi = (t: number) => LV(17) + 2.2 - (t > 0.85 ? (t - 0.85) * 9 : 0) - (t < 0.15 ? (0.15 - t) * 9 : 0) + 0.15 * Math.sin(t * 8);
  drape(k, T, 10.2, 21.2, D(16.9), lo, hi, M.net, 0.35, 2);
  drape(k, across(T, 10.2, D(21), 4.1, -1), 0, 4.1, 0, () => LV(16) + 1, () => LV(17) + 0.8, M.net, 0.2, 4);
  drape(k, across(T, 21.2, D(21.5), 4.6, 1), 0, 4.6, 0, () => LV(15) + 2.4, () => LV(17) + 0.8, M.net, 0.2, 7);
  // Netting hung in the recess.
  for (const [a, b, l0, l1, v, s] of [[11.2, 14, 13.2, 15.2, 22.4, 8], [10.4, 13.6, 16, 17.8, 22.2, 9], [17.6, 20.2, 19, 20, 22.2, 10], [14, 18, 10.3, 11.4, 24, 11], [13.6, 19.8, 13.6, 14.8, 24.5, 12], [1, 5.5, 6, 7.6, 22.6, 13], [14, 20, 4.2, 6.6, 23, 14]] as const)
    drape(k, T, a, b, D(v), (t) => LV(l0) + 0.5 * Math.sin(t * 5 + s) + t * 0.8, (t) => LV(l1) + 0.4 * Math.sin(t * 4 + s) - t * 0.6, M.net, 0.3, s);
  drape(k, T, -0.5, 4.2, D(18.1), () => LV(18), (t) => LV(18) + 1.6 - t * 0.4, M.netLite, 0.1, 15);
  if (k.far) return;
  scaffold(k, T, 11, 20.6, LV(15.4), LV(17) + 1.5, D(18.6));
  scaffold(k, T, 14, 19.6, LV(13), LV(14.6), 1.8);
  if (!k.near) return;
  // Bare frames of the garden pavilions.
  const frame = (a: number, b: number, l: number, v: number, H = 3.2) => {
    const h = LV(l), d = D(v);
    k.use(M.steel);
    for (const s of [a, b]) for (const e of [d, d - 3]) k.box(T, s - 0.07, h, e - 0.07, s + 0.07, h + H, e + 0.07, 15);
    k.box(T, a - 0.1, h + H, d - 0.1, b + 0.1, h + H + 0.2, d + 0.1, 63); k.box(T, a - 0.1, h + H, d - 3.1, b + 0.1, h + H + 0.2, d - 2.9, 63);
    for (const s of [a, b]) k.box(T, s - 0.1, h + H, d - 3, s + 0.1, h + H + 0.2, d, 60);
  };
  frame(0.4, 3.4, 12, 20, 3.0); frame(14.5, 17.8, 9, 19.2, 2.8); frame(14.5, 17.5, 13, 19.4, 2.6);
  let i = 0;
  for (const [u, l, v] of [[6, 12, 21.5], [7.5, 12, 22], [4, 16, 20.5], [7, 18, 21.8], [13, 9, 23], [16.5, 11, 23.5], [14, 7, 23], [5, 6, 21.5], [17, 19, 23]] as const) pallet(k, T, u, LV(l), D(v), i++);
  // Two small work lights left on in the recess.
  for (const [u, l] of [[14.4, 13], [14.4, 8]] as const) {
    k.use(lamp(C.warm, 1.2)); k.box(T, u - 0.12, LV(l) + 2.3, 0, u + 0.12, LV(l) + 2.5, 0.15, 61);
    k.light(k.p(T, u, LV(l) + 2.3, 0.8), C.warm, 0.5, 6);
  }
}

export function terraces(k: Kit) {
  backdrop(k); pier(k); columns(k);
  for (const r of RUNS) run(k, r);
  crown(k); fittings(k);
}
