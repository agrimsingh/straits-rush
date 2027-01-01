// Rusticated base, colonnades, loggia bays, wings and entablature.
import type { Surface, Vec2 } from '../../_kit/kit';
import { H, PODIUM } from '../plan';
import { BASE, BAY, ENT, FIT, PORTAL, Zone, hash, type Elev } from './layout';
import { Bk, F, Fu, Hz, Sd, b, bev, box, bracket, cbox, diag, disc, globe, hero, joinery, lod, mitre, mull, nextRoom, pane, pediment, poly, q4, balustrade, reveal, rod, run, sunk, wall, with_, xrow, type Hole } from './model';
import { CLEAR, K, slots } from './palette';
import { room, type RoomKind } from './rooms';
import { vestibule } from './entrance';

const hole = (x: number, y: number, w: number, h: number): Hole => [x - w / 2, x + w / 2, y, y + h];

// ---------- base ----------

interface Door { h: Hole; kind: RoomKind; group: number; real: boolean }
const KINDS: RoomKind[] = ['dine', 'lounge', 'dim', 'bar', 'dine', 'lounge'];

/** Ground-floor openings of an elevation. */
export function doors(e: Elev): Door[] {
  const out: Door[] = [], tag = e.f!.tag;
  const add = (x: number, y: number, w: number, top: number, kind: RoomKind, group: number, real = true) => out.push({ h: hole(x, y, w, top - y), kind, group, real });
  if (tag === 'east') e.mids.forEach((x, i) => {
    const s = x - e.L / 2, ter = s > -21.4 && s < 31.35, g = Math.floor(i / 3);
    add(x, ter ? 0.5 : 0.05, 2.7, BASE.head, i === 7 ? 'lobby' : KINDS[g % KINDS.length], i === 7 ? 99 : g);
  });
  else if (tag === 'sw') e.mids.forEach((x, i) => add(x, 0.05, 2.6, BASE.head, KINDS[(Math.floor(i / 2) + 1) % 6], Math.floor(i / 2), i < 3));
  else if (tag === 'south') e.mids.forEach((x) => add(x, 0.05, 3.2, BASE.head, 'lobby', 0));
  else if (tag === 'north') add(e.L / 2, 0.05, 4.2, BASE.head, 'lobby', 0);
  else if (tag === 'west') for (const k of [-1, 0, 1]) add(e.L / 2 + k * PORTAL.side, 0.05, 2 * (k ? PORTAL.sideHalf : PORTAL.half), k ? PORTAL.sideTop : PORTAL.top, 'entry', 0);
  else if (e.zone === Zone.Wing && e.i !== 28) add(e.L / 2, 1.2, 1.7, BASE.head - 0.3, 'lounge', 0, e.i === 14 || e.i === 18);
  else if (e.zone === Zone.Pier && e.L > 5) add(e.L / 2, 1.6, 1.1, 4.2, 'dim', 0, false);
  return out;
}

const PZ = 0.26;
const isDoor = (d: Door) => d.h[2] < 0.7;

/** Centres of the piers beside the doors of a main front, each with the floor level at its foot. */
export function basePiers(e: Elev): [number, number][] {
  if (e.zone < Zone.Colon || e.zone > Zone.Entry) return [];
  const ds = doors(e), out: [number, number][] = [];
  ds.forEach((d, i) => {
    const nx = ds[i + 1];
    if (i === 0) out.push([Math.max(d.h[0] - 1.5, d.h[0] / 2), d.h[2]]);
    if (nx) out.push([(d.h[1] + nx.h[0]) / 2, Math.max(d.h[2], nx.h[2])]);
    else out.push([Math.min(d.h[1] + 1.5, (d.h[1] + e.L) / 2), d.h[2]]);
  });
  return out;
}

/** Channelled courses between x0 and x1, clipped to [y0, y1]. */
function courses(x0: number, x1: number, y0: number, y1: number, m0 = 0, m1 = 0) {
  const zo = BASE.out, zi = zo - BASE.groove, g = BASE.chan;
  for (let i = 0; i < BASE.courses; i++) {
    const a = BASE.plinth + i * BASE.course, c = a + BASE.course;
    const lo = Math.max(a, y0), hi = Math.min(c, y1);
    if (hi - lo < 1e-3) continue;
    // Square-cut channel: back, a nearly flat soffit and sill, and the block face.
    const P: Vec2[] = [[zi, a], [zi, a + g], [zo, a + g + 0.015], [zo, c - g - 0.015], [zi, c - g], [zi, c]];
    for (let k = 0; k < 5; k++) {
      const [za, ya] = P[k], [zb, yb] = P[k + 1], p = Math.max(ya, lo), q = Math.min(yb, hi);
      if (q - p < 1e-3) continue;
      const z = (y: number) => za + ((zb - za) * (y - ya)) / (yb - ya);
      run(k === 0 || k === 4 ? K.chan : K.base, x0, x1, [[z(p), p], [z(q), q]], m0, m1);
    }
  }
}

/** Sloped fabric awning on iron arms. */
function canopy(x0: number, x1: number, y: number, s: Surface) {
  const z0 = BASE.out, z1 = z0 + 1.5, yl = y - 0.55;
  poly(s, [[x0, y, z0], [x1, y, z0], [x1, yl, z1], [x0, yl, z1]], [0, 1, 0]);
  poly(s, [[x0, y - 0.02, z0], [x1, y - 0.02, z0], [x1, yl - 0.02, z1], [x0, yl - 0.02, z1]], [0, -1, 0]);
  F(s, x0, x1, yl - 0.28, yl, z1); Bk(s, x0, x1, yl - 0.28, yl, z1 - 0.01);
  for (const [x, k] of [[x0, -1], [x1, 1]]) {
    for (const q of [k, -k]) poly(s, [[x, y, z0], [x, yl, z1], [x, yl - 0.28, z1], [x, yl - 0.28, z0]], [q, 0, 0]);
    b.strut(K.iron, [x - k * 0.1, yl - 0.9, z0], [x - k * 0.1, yl - 0.05, z1 - 0.05], 0.02, 3);
  }
  box(K.iron, x0, x1, y - 0.04, y + 0.06, z0, z0 + 0.1);
}

export function base(e: Elev) {
  const L = e.L, [m0, m1] = mitre(e), ds = doors(e), zo = BASE.out;
  const hidden = e.f!.tag === 'nw' || e.i === 28 || e.i === 29;
  if (lod > 0 || hidden) {
    const y0 = hidden ? PODIUM.top - 0.3 : H.ground;
    run(K.baseFar, 0, L, [[zo, y0], [zo, BASE.band]], m0, m1);
    if (lod === 2) run(K.baseTrim, 0, L, [[0.4, BASE.band], [0.4, H.base]], m0, m1);
    else run((i) => (i === 1 ? K.reed : K.baseTrim), 0, L, [[zo, BASE.band], [0.25, BASE.band + 0.1], [0.25, 7.7], [0.45, 7.8], [0.45, H.base]], m0, m1);
    for (const d of ds) pane(K.shop, d.h, zo + 0.06, 1, 500 + e.i * 20 + d.group);
    return;
  }
  // The plinth stops at every door.
  const plinth = (a: number, c: number) => run(K.plinth, a, c, [[PZ, H.ground], [PZ, BASE.plinth - 0.06], [zo - BASE.groove, BASE.plinth]], a === 0 ? m0 : 0, c === L ? m1 : 0);
  let px = 0;
  for (const d of ds) if (isDoor(d)) { plinth(px, d.h[0]); px = d.h[1]; }
  plinth(px, L);
  run((i) => (i === 3 ? K.reed : K.baseTrim), 0, L, [[zo - BASE.groove, BASE.band], [0.2, BASE.band + 0.04], [0.2, BASE.band + 0.14], [0.26, BASE.band + 0.18], [0.26, 7.62], [0.34, 7.68], [0.46, 7.74], [0.46, H.base - 0.04], [0.42, H.base]], m0, m1);

  let x = 0;
  ds.forEach((d, i) => {
    const [x0, x1, y0, y1] = d.h;
    courses(x, x0, BASE.plinth, BASE.band, i ? 0 : m0, 0);
    courses(x0, x1, BASE.plinth, y0); courses(x0, x1, y1, BASE.band);
    x = x1;
    const dep = BASE.reveal, zg = zo - dep, door = isDoor(d);
    reveal(K.baseTrim, d.h, zo, dep, !door);
    if (door) {
      // Ends of the plinth and a stone threshold running out from the door.
      Sd(K.plinth, x0, y0, BASE.plinth, zo, PZ, 1); Sd(K.plinth, x1, y0, BASE.plinth, zo, PZ, -1);
      const tz = PZ + 0.1;
      Hz(K.sill, x0, x1, zg - 0.02, tz, y0);
      F(K.sill, x0, x1, H.ground, y0, tz);
      Sd(K.sill, x0, H.ground, y0, PZ, tz, -1); Sd(K.sill, x1, H.ground, y0, PZ, tz, 1);
      if (d.kind === 'entry') return;
      box(K.steel, x0 + 0.08, x1 - 0.08, y0, y0 + 0.02, zg, zg + 0.14, 'ft');
    }
    const id = 500 + e.i * 20 + d.group;
    const fr = e.zone === Zone.Wing ? K.frame : K.bronze;
    if (d.real) F(CLEAR, x0, x1, y0, y1, zg); else pane(d.kind === 'dim' ? K.winDark : K.shop, d.h, zg, 0, id);
    const w = x1 - x0, n = w > 3.5 ? 4 : w > 2.2 ? 3 : w > 1.4 ? 2 : 1;
    joinery(fr, d.h, zg, n, 1, 0.1, 0.1);
    const yt = Math.min(y1 - 0.8, y0 + 3.2);
    mull(fr, x0 + 0.1, x1 - 0.1, yt, yt + 0.14, zg, 0.08);
    if (door && d.real) {
      mull(fr, x0 + 0.1, x1 - 0.1, y0 + 0.1, y0 + 0.4, zg, 0.07);
      const cx = (x0 + x1) / 2 + (n === 3 ? w / 6 : 0);
      for (const k of [-0.14, 0.14]) box(K.steel, cx + k - 0.02, cx + k + 0.02, y0 + 0.9, y0 + 1.9, zg + 0.06, zg + 0.12, 'flr');
      // Downlight in the reveal soffit.
      if (d.kind !== 'dim') with_({ glow: 0.8 }, () => Hz(K.bulb, (x0 + x1) / 2 - 0.12, (x0 + x1) / 2 + 0.12, zg + 0.3, zg + 0.5, y1 - 0.01, false));
    }
    if (door && e.hero && y0 > 0.3 && d.group !== 99) canopy(x0 - 0.25, x1 + 0.25, y1 + 0.25, d.group % 2 ? K.canvas : K.canvasG);
    if (e.zone === Zone.Wing) {
      bev(K.baseTrim, x0 - 0.2, x1 + 0.2, y0 - 0.2, y0, 0, zo + 0.18);
      box(K.baseTrim, (x0 + x1) / 2 - 0.22, (x0 + x1) / 2 + 0.22, y1, y1 + 0.6, 0, zo + 0.1);
    }
  });
  courses(x, L, BASE.plinth, BASE.band, ds.length ? 0 : m0, m1);
  // Ground fittings washing the piers.
  if (e.zone !== Zone.Entry) for (const [fx] of basePiers(e)) {
    // Small hooded uplight seated on the plinth, open toward the wall.
    const y = BASE.plinth - 0.06, z0 = zo - 0.04, z1 = PZ - 0.01, w = 0.08, lo = FIT.y - 0.01, hi = FIT.y + 0.05;
    F(K.iron, fx - w, fx + w, y, hi, z1);
    for (const k of [-1, 1]) poly(K.iron, [[fx + k * w, y, z0], [fx + k * w, y, z1], [fx + k * w, hi, z1], [fx + k * w, lo, z0]], [k, 0, 0]);
    poly(K.iron, [[fx - w, hi, z1], [fx + w, hi, z1], [fx + w, hi - 0.015, z1 - 0.05], [fx - w, hi - 0.015, z1 - 0.05]], [0, 1, 0]);
    with_({ glow: 0.5 }, () => poly(K.bulb, [[fx - w, hi - 0.015, z1 - 0.05], [fx + w, hi - 0.015, z1 - 0.05], [fx + w, lo, z0], [fx - w, lo, z0]], [0, 1, 0]));
  }
  if (e.zone === Zone.Entry) { vestibule(L / 2, zo - BASE.reveal); return; }

  // Rooms behind groups of openings.
  const groups = new Map<number, Door[]>();
  for (const d of ds) if (d.real) groups.set(d.group, [...(groups.get(d.group) ?? []), d]);
  for (const [g, list] of groups) {
    const xs = list.map((d) => (d.h[0] + d.h[1]) / 2), pad = e.zone === Zone.Wing ? 1.9 : 2.7;
    const y = Math.min(list[0].h[2], 0.5);
    room(list[0].kind, Math.max(0.3, xs[0] - pad), Math.min(L - 0.3, xs[xs.length - 1] + pad), y, zo - BASE.reveal - 0.02, xs, e.i * 31 + g, e.zone === Zone.Wing ? 4.5 : 7);
  }
}

// ---------- columns ----------

/** Fluted Doric column with entasis on a low torus. */
export function column(x: number, z: number, r: number) {
  const y0 = H.base, y1 = H.colTop, h = y1 - y0;
  if (lod === 2) { const s = r * 0.85; box(K.colFar, x - s, x + s, y0, y1, z - s, z + s, 'flr'); return; }
  const cap = 1.05, ys = 0.42, len = h - cap - ys;
  const rad = (t: number) => r * (1 + 0.012 * Math.sin(t * 3) - 0.2 * Math.max(0, t - 0.28) ** 1.4);
  if (lod === 1) {
    b.lathe(K.colFar, [[r * 1.12, 0], [r * 1.12, 0.3], [r, ys], [rad(0.35), ys + len * 0.35], [rad(1), h - cap], [rad(1), h - 0.7], [r * 1.12, h - 0.32]], x, y0, z, 10);
    box(K.trim, x - r * 1.18, x + r * 1.18, y1 - 0.32, y1, z - r * 1.18, z + r * 1.18, 'flrbk');
    return;
  }
  const seg = hero ? 16 : 10, NF = 20;
  b.lathe(K.trim, hero ? [[r * 1.13, 0], [r * 1.17, 0.12], [r * 1.1, 0.29], [r * 1.05, 0.32], [r, ys]] : [[r * 1.15, 0], [r * 1.16, 0.2], [r * 1.05, 0.32], [r, ys]], x, y0, z, seg);
  // One shared strip around the shaft so it unwraps as a single lightmap chart.
  b.begin(K.col);
  const sub = hero ? [[0, 1, 0.55], [0.25, 0.95, 0.28], [0.75, 0.95, -0.28]] : [[0, 1, 0.5], [0.5, 0.95, 0]];
  const rows = [0, 0.32, 1];
  const da = (Math.PI * 2) / NF, circ = NF * 0.24;
  let prev: number[] = [];
  for (const t of rows) {
    const rr = rad(t), y = y0 + ys + len * t, cur: number[] = [];
    for (let i = 0; i <= NF * sub.length; i++) {
      const [f, d, tilt] = sub[i % sub.length], a = (Math.floor(i / sub.length) + f) * da;
      // Split arrises: each arris vertex leans toward the following flute; a twin handles the previous one.
      const put = (tl: number) => b.vert(x + Math.cos(a) * rr * d, y, z - Math.sin(a) * rr * d, Math.cos(a + tl), 0, -Math.sin(a + tl), (a / (Math.PI * 2)) * circ, y);
      if (f === 0) {
        const p = put(-tilt);
        cur.push(p);
        const n = cur.length - 1;
        if (prev.length && n) q4(prev[n - 1], prev[n], cur[n], cur[n - 1]);
        // A zero-area triangle keeps the strip one connected piece.
        const q = put(tilt);
        b.tri(p, q, p);
        cur.push(q);
        continue;
      }
      cur.push(put(tilt));
      const n = cur.length - 1;
      if (prev.length) q4(prev[n - 1], prev[n], cur[n], cur[n - 1]);
    }
    prev = cur;
  }
  const t = rad(1), c0 = h - cap;
  b.lathe(K.trim, hero
    ? [[t, c0], [t * 1.09, c0 + 0.06], [t, c0 + 0.14], [t, c0 + 0.4], [t * 1.06, c0 + 0.45], [r * 0.98, c0 + 0.55], [r * 1.1, c0 + 0.66], [r * 1.13, h - 0.3]]
    : [[t, c0], [t * 1.09, c0 + 0.08], [t, c0 + 0.16], [t, c0 + 0.42], [r * 1.02, c0 + 0.58], [r * 1.13, h - 0.3]], x, y0, z, seg);
  const a = r * 1.18;
  box(K.trim, x - a, x + a, y1 - 0.3, y1, z - a, z + a, 'flrbk');
  if (hero) for (const k of [-1, 1]) cbox(K.iron, x + k * (r + 0.28), y0, z + 0.42, 0.16, 0.12, 0.16);
}

// ---------- loggia ----------

/** Two-storey opening in the back wall of a loggia. Returns the holes to cut. */
export function bay(x: number, z: number, w: number, lower = true): Hole[] {
  const id = nextRoom(), id2 = nextRoom();
  const lo = hole(x, BAY.sill, w, BAY.head - BAY.sill), up = hole(x, BAY.upper, w, BAY.top - BAY.upper);
  const [x0, x1] = lo;
  if (lod === 2) { if (lower) pane(K.bayLow, lo, z, 1, id); pane(K.bayUp, up, z, 1, id2); return []; }
  if (lod === 1) {
    if (lower) pane(K.bayLow, lo, z + 0.05, 1, id);
    pane(K.bayUp, up, z + 0.05, 1, id2);
    box(K.inner, x0 - 0.1, x1 + 0.1, BAY.upper - 0.2, BAY.upper, z, z + 0.18, 'ftb');
    return [];
  }
  const d = BAY.reveal, zg = z - d;
  const side = w * 0.24;
  if (lower) {
    reveal(K.inner, lo, z, d);
    pane(K.bayLow, lo, zg, 0, id);
    // Three glazed doors under a transom with crossed lights.
    const T = BAY.transom;
    joinery(K.frame, [x0, x1, BAY.sill, T], zg, 3, 1, 0.12, 0.1);
    mull(K.frame, x0, x1, T, T + 0.14, zg, 0.1);
    for (let i = 0; i < 3; i++) {
      const a = x0 + (w * i) / 3 + 0.08, c = x0 + (w * (i + 1)) / 3 - 0.08;
      mull(K.frame, a, c, BAY.sill + 0.1, BAY.sill + 0.55, zg, 0.05);
      if (hero) mull(K.frame, a, c, BAY.sill + 2.5, BAY.sill + 2.56, zg, 0.05);
    }
    const t0 = T + 0.14, t1 = BAY.head;
    joinery(K.frame, [x0, x1, t0, t1], zg, 1, 1, 0.08, 0.08);
    for (const m of [x0 + side, x1 - side]) mull(K.frame, m - 0.05, m + 0.05, t0, t1, zg, 0.07);
    diag(K.frame, [x0 + side, t0 + 0.08], [x1 - side, t1 - 0.08], 0.05, zg, 0.04); diag(K.frame, [x0 + side, t1 - 0.08], [x1 - side, t0 + 0.08], 0.05, zg, 0.045);
    if (hero) for (const a of [x0 + 0.08, x1 - side + 0.05]) { const c = a + side - 0.13; diag(K.frame, [a, t0 + 0.08], [c, t1 - 0.08], 0.04, zg, 0.04); diag(K.frame, [a, t1 - 0.08], [c, t0 + 0.08], 0.04, zg, 0.045); }
    // Spandrel.
    xrow(x0 + 0.05, x1 - 0.05, BAY.head + 0.22, BAY.upper - 0.32, z + 0.005, 4);
    bev(K.inner, x0 - 0.05, x1 + 0.05, BAY.head, BAY.head + 0.16, z, z + 0.1);
  }
  bev(K.inner, x0 - 0.12, x1 + 0.12, BAY.upper - 0.22, BAY.upper, z, z + 0.2);
  reveal(K.inner, up, z, d);
  pane(K.bayUp, up, zg, 0, id2);
  // Casements between louvred shutters, fanlights above.
  const T = BAY.top - 0.85, open = hash(id2) > 0.7;
  joinery(K.frame, up, zg, 1, 1, 0.08, 0.1);
  mull(K.frame, x0 + 0.1, x1 - 0.1, T, T + 0.12, zg, 0.08);
  for (const m of [x0 + side, x1 - side, x]) mull(K.frame, m - 0.05, m + 0.05, BAY.upper + 0.1, BAY.top - 0.1, zg, 0.07);
  mull(K.frame, x0 + side, x1 - side, BAY.upper + 1.25, BAY.upper + 1.31, zg, 0.05);
  mull(K.frame, x0 + side, x1 - side, BAY.upper + 0.1, BAY.upper + 0.4, zg, 0.05);
  for (const a of [x0 + 0.1, x1 - side + 0.05]) {
    const c = a + side - 0.15;
    if (!open || a > x) F(K.louvre, a, c, BAY.upper + 0.1, T, zg + 0.04);
    if (hero) mull(K.frame, (a + c) / 2 - 0.025, (a + c) / 2 + 0.025, T + 0.12, BAY.top - 0.1, zg, 0.05);
  }
  // Surround and the three small panels under the soffit.
  for (const a of [x0 - 0.2, x1]) box(K.inner, a, a + 0.2, lower ? H.base : BAY.upper, BAY.top, z, z + 0.08, 'flr');
  bev(K.inner, x0 - 0.26, x1 + 0.26, BAY.top, BAY.top + 0.22, z, z + 0.16);
  const pw = (w + 0.4) / 3;
  for (let i = 0; i < 3; i++) {
    const a = x0 - 0.2 + i * pw + 0.12;
    xrow(a, a + pw - 0.24, BAY.frieze + 0.12, H.colTop - 0.12, z + 0.005, 1, K.bit, K.void);
  }
  return lower ? [lo, up] : [up];
}

/** Narrow side lights, a moulded surround and a carved spandrel around the bay behind the entrance. */
function entryBay(x: number, z: number, w: number, holes: Hole[]) {
  const hw = w / 2;
  for (const k of [-1, 1]) for (const [y, h] of [[BAY.sill + 0.3, BAY.head - BAY.sill - 0.3], [BAY.upper, BAY.top - BAY.upper]]) {
    const o = hole(x + k * (hw + 1.25), y, 0.7, h);
    window_(o, z, K.bayUp, 1, 4, { sill: false, t: K.inner });
    if (lod === 0) holes.push(o);
  }
  if (lod) return;
  // Carved lozenges in the spandrel panels and pilasters either side.
  const y0 = BAY.head + 0.2, y1 = BAY.upper - 0.3;
  for (let i = 0; i < 4; i++) {
    const cx = x - hw + 0.05 + ((w - 0.1) * (i + 0.5)) / 4, cy = (y0 + y1) / 2;
    poly(K.bit, [[cx - 0.12, cy, z + 0.05], [cx, cy - 0.14, z + 0.05], [cx + 0.12, cy, z + 0.05], [cx, cy + 0.14, z + 0.05]], [0, 0, 1]);
  }
  for (const k of [-1, 1]) {
    const p = x + k * (hw + 0.55);
    box(K.inner, p - 0.22, p + 0.22, H.base, H.colTop, z, z + 0.14, 'flr');
    box(K.inner, p - 0.28, p + 0.28, H.colTop - 0.35, H.colTop, z, z + 0.24, 'flrb');
  }
}

function pendant(x: number, z: number) {
  if (lod === 2) return;
  const y = BAY.pendant;
  if (lod === 0) {
    rod(K.iron, x, y + 0.3, H.colTop + 0.3, z, 0.05);
    box(K.iron, x - 0.5, x + 0.5, y + 0.28, y + 0.33, z - 0.025, z + 0.025, 'flrtbk');
    for (const k of [-0.45, 0.45]) { rod(K.iron, x + k, y + 0.15, y + 0.3, z); diag(K.iron, [x, y + 0.75], [x + k * 0.8, y + 0.32], 0.03, z, 0); }
  }
  for (const k of [-0.45, 0.45]) globe(K.pendant, x + k, y, z, lod ? 0.32 : 0.27, lod ? 4 : 8);
}
function sconce(x: number, y: number, z: number) {
  if (lod > 0) return;
  box(K.iron, x - 0.08, x + 0.08, y + 0.1, y + 0.5, z, z + 0.05, 'flr');
  box(K.iron, x - 0.025, x + 0.025, y + 0.3, y + 0.35, z, z + 0.5, 'lrtb');
  rod(K.iron, x, y + 0.15, y + 0.32, z + 0.48);
  globe(K.bulb, x, y, z + 0.48, 0.18, 6);
}

const LOW = slots(0.9);

/** Deck, table and chairs in a loggia bay. */
function furnish(x: number, z: number, seed: number) {
  const y = H.base, r = hash(seed);
  Hz(K.timber, x - 1.9, x + 1.9, z, z + 2.0, y + 0.03);
  if (r < 0.3) return;
  const cx = x + (r - 0.65) * 0.8, cz = z + 1.0;
  b.cylinder(K.wood, cx, y + 0.68, cz, 0.45, 0.05, 8, { bottom: true });
  rod(K.iron, cx, y, y + 0.68, cz, 0.06);
  for (const k of [-1, 1]) {
    const a = cx + k * 0.95;
    cbox(K.wood, a, y + 0.03, cz, 0.6, 0.3, 0.6);
    cbox(K.cushion, a, y + 0.33, cz, 0.55, 0.12, 0.55);
    cbox(K.cushion, a + k * 0.27, y + 0.4, cz, 0.12, 0.5, 0.6);
  }
  if (r > 0.8) {
    rod(K.wood, cx, y + 0.7, y + 2.6, cz, 0.05);
    b.lathe(K.parasol, [[1.25, 2.2], [0, 2.7]], cx, y, cz, 8);
    b.lathe(K.parasol, [[0, 2.68], [1.25, 2.18]], cx, y, cz, 8);
  }
}

/** Ceiling of the loggia between x0 and x1 with beams on the column lines. */
function ceiling(x0: number, x1: number, d: number, beams: readonly number[]) {
  if (lod > 0) { Hz(K.coffer, x0, x1, -d, 0, H.colTop, false); return; }
  const yc = H.colTop + 0.4;
  Hz(K.soffit, x0, x1, -1.9, 0, H.colTop, false);
  Bk(K.inner, x0, x1, H.colTop, yc, -1.9);
  F(K.inner, x0, x1, H.colTop, yc, -d);
  Hz(K.coffer, x0, x1, -d, -1.9, yc, false);
  for (const x of beams) box(K.inner, x - 0.4, x + 0.4, H.colTop, yc, -d, -1.9, 'lrb');
}

export function loggia(e: Elev) {
  const { L, depth: d, cols: c, mids, r } = e, z = -d;
  const portico = e.zone === Zone.Portico, entry = e.zone === Zone.Entry;
  const m = portico ? 0 : entry ? 3.1 : 0.5;
  for (const x of c) column(x, e.cz, r);
  const holes: Hole[] = [];
  mids.forEach((x, i) => {
    holes.push(...bay(x, z, e.w));
    if (entry && lod < 2) entryBay(x, z, e.w, holes);
    pendant(x, z + 1.45);
    if (!portico && !entry) {
      if (lod < 2) balustrade(c[i] + r * 0.8, c[i + 1] - r * 0.8, H.base, 0.9, -0.75, K.white, K.whiteBit, LOW);
      if (hero) furnish(x, z + 0.1, i + 3);
    }
  });
  if (e.f!.tag === 'north') for (const x of [L / 2 - 4.6, L / 2 + 4.6]) {
    const h = hole(x, 9.2, 1.2, 3.0), g = hole(x, 14.4, 1.2, 2.4);
    for (const o of [h, g]) { window_(o, z, K.win, 1, 3); holes.push(o); }
  }
  wall(lod === 1 ? K.bayFar : K.recess, m, L - m, H.base, H.colTop, z, holes);
  if (!portico) {
    Sd(K.recess, m, H.base, H.colTop + (lod ? 0 : 0.4), z, 0, 1); Sd(K.recess, L - m, H.base, H.colTop + (lod ? 0 : 0.4), z, 0, -1);
    F(K.stone, 0, m, H.base, H.colTop, 0); F(K.stone, L - m, L, H.base, H.colTop, 0);
    if (lod === 0) for (const [a, q] of [[0, m], [L - m, L]]) { box(K.trim, a, q, H.colTop - 0.35, H.colTop, 0, 0.18, 'flrb'); box(K.trim, a, q, H.base, H.base + 0.4, 0, 0.15, 'flrt'); }
  }
  ceiling(m, L - m, d, c.filter((x) => x - 0.4 > m && x + 0.4 < L - m));
  // Responds and wall lamps on the column lines.
  const fits = Array.from({ length: e.n }, (_, i) => e.s0 + i * e.step);
  fits.forEach((x, i) => {
    if (lod === 0 && !entry && x - 0.55 > m && x + 0.55 < L - m) {
      bev(K.inner, x - 0.5, x + 0.5, H.base, H.colTop, z, z + 0.12, 0.03, '');
      box(K.inner, x - 0.6, x + 0.6, H.colTop - 0.3, H.colTop, z, z + 0.25, 'flrb');
      box(K.inner, x - 0.58, x + 0.58, H.base, H.base + 0.4, z, z + 0.2, 'flrt');
    }
    if (entry) sconce(L / 2 + (i ? 1 : -1) * (e.w / 2 + 0.55), BAY.lamp, z + 0.12);
    else if (x > m + 0.3 && x < L - m - 0.3 && (i > 0 || portico)) sconce(x, BAY.lamp, z + 0.1);
  });
}

// ---------- wings and piers ----------

/** Recessed window with architrave and sill. The caller cuts the hole at LOD0. */
export function window_(h: Hole, z: number, s: Surface, nx = 2, ny = 3, o: { id?: number; sill?: boolean; sur?: boolean; t?: Surface; d?: number } = {}) {
  const [x0, x1, y0, y1] = h, t = o.t ?? K.trim, id = o.id ?? nextRoom();
  const style = nx === 1 ? 4 : nx >= 3 ? (ny === 1 ? 3 : 1) : 2;
  if (lod > 0) {
    pane(s, h, z + 0.05, style, id);
    if (lod === 1 && o.sill !== false) box(t, x0 - 0.15, x1 + 0.15, y0 - 0.18, y0, z, z + 0.2, 'ftb');
    return;
  }
  const d = o.d ?? 0.36;
  reveal(t, h, z, d);
  pane(s, h, z - d, 0, id);
  joinery(K.frame, h, z - d, nx, ny, 0.06, 0.08);
  if (o.sur !== false) {
    box(t, x0 - 0.16, x0, y0, y1, z, z + 0.07, 'flr'); box(t, x1, x1 + 0.16, y0, y1, z, z + 0.07, 'flr');
    box(t, x0 - 0.16, x1 + 0.16, y1, y1 + 0.18, z, z + 0.09);
  }
  if (o.sill !== false) bev(t, x0 - 0.24, x1 + 0.24, y0 - 0.16, y0, z, z + 0.2);
}

export function solid(e: Elev) {
  const L = e.L, x = L / 2, holes: Hole[] = [];
  const W = (h: Hole, s: Surface, nx: number, ny: number, o = {}) => { window_(h, 0, s, nx, ny, o); if (lod === 0) holes.push(h); };
  if (e.zone === Zone.Pier) {
    const w = L > 5 ? 0.95 : 0.8;
    W(hole(x, 9.4, w, 2.9), K.win, 1, 4, { sur: false }); W(hole(x, 14.7, w, 2.3), K.winDark, 1, 3, { sur: false });
  } else if (e.zone === Zone.Wing) {
    const id = nextRoom(), id2 = nextRoom();
    W(hole(x, 9.0, 1.5, 3.3), K.win, 2, 4, { id });
    W(hole(x, 14.9, 1.7, 1.9), K.win, 2, 2, { id: id2 });
    if (lod < 2) for (const k of [-1, 1]) {
      W(hole(x + k * 1.55, 9.6, 0.5, 2.5), K.win, 1, 4, { id, sur: false });
      W(hole(x + k * 1.6, 14.9, 0.5, 1.9), K.win, 1, 3, { id: id2, sur: false });
    }
    if (lod < 2) {
      pediment(K.trim, x, 12.85, 1.3, 0, 0.4);
      if (lod === 0) {
        box(K.trim, x - 0.95, x + 0.95, 12.48, 12.85, 0, 0.12, 'flr');
        for (const k of [-1, 1]) bracket(K.bit, x + k * 1.08 - 0.1, x + k * 1.08 + 0.1, [[0.05, 12.2], [0.18, 12.3], [0.22, 12.6], [0.38, 12.75], [0.38, 12.85]], 12.85);
        // Apron under the upper window.
        box(K.trim, x - 0.85, x + 0.85, 14.3, 14.74, 0, 0.06, 'flrb');
      }
    }
  }
  wall(K.stone, 0, L, H.base, H.colTop, 0, holes);
  if (e.zone === Zone.Wing && lod < 2) for (const p of [e.s0, e.s0 + e.step]) {
    box(K.stone, p - 0.55, p + 0.55, H.base, H.colTop - 0.4, 0, 0.22, 'flr');
    if (lod === 0) { bev(K.trim, p - 0.7, p + 0.7, H.colTop - 0.4, H.colTop, 0, 0.38, 0.03, 'b'); bev(K.trim, p - 0.65, p + 0.65, H.base, H.base + 0.45, 0, 0.32, 0.03, 't'); }
  }
}

// ---------- entablature ----------

const CORNICE: Vec2[] = [[0, H.colTop], [0, 18.65], [0.05, 18.68], [0.05, ENT.arch], [0.14, ENT.arch + 0.06], [0.16, ENT.frieze - 0.04], [0.04, ENT.frieze],
  [0.04, ENT.dentil], [0.14, ENT.dentil + 0.05], [0.14, ENT.soffit], [ENT.out - 0.08, ENT.soffit], [ENT.out - 0.08, 20.98], [ENT.out, 21.04], [ENT.out + 0.04, 21.22], [ENT.out + 0.12, 21.3], [ENT.out + 0.12, ENT.top]];

export function entablature(e: Elev) {
  const L = e.L, [m0, m1] = mitre(e), tag = e.f!.tag;
  if (lod === 2) {
    run(K.entFar, 0, L, [[0, H.colTop], [0, ENT.soffit]], m0, m1);
    run(K.trim, 0, L, [[0, ENT.soffit], [1.1, ENT.soffit + 0.1], [1.1, ENT.top]], m0, m1);
    run(K.baseTrim, 0, L, [[0.15, ENT.top], [0.15, H.deck]], m0, m1);
    return;
  }
  if (lod === 1) {
    run(K.entFar, 0, L, [[0, H.colTop], [0, ENT.soffit]], m0, m1);
    run(K.trim, 0, L, [[0, ENT.soffit], [1.08, ENT.soffit], [1.1, 21.0], [1.25, ENT.top]], m0, m1);
    run(K.trim, 0, L, [[1.25, ENT.top], [0.15, ENT.top + 0.05], [0.15, H.deck - 0.25], [0.28, H.deck - 0.2], [0.28, H.deck]], m0, m1);
    return;
  }
  if (e.zone === Zone.Wing || e.zone === Zone.Pier) {
    // Pair of shallow recesses in the frieze.
    const hs = [-0.415, 0.415].map((o) => hole(L / 2 + o, 19.68, 0.67, 0.34));
    run(K.trim, 0, L, CORNICE.slice(0, 7), m0, m1);
    wall(K.trim, -0.04 * m0, L + 0.04 * m1, ENT.frieze, ENT.dentil, 0.04, hs);
    for (const h of hs) sunk(h, 0.04, 0.1);
    run(K.trim, 0, L, CORNICE.slice(7), m0, m1);
  } else run(K.trim, 0, L, CORNICE, m0, m1);
  const vents: Hole[] = e.zone === Zone.Colon ? e.mids.flatMap((x) => [-1, 0, 1].map((o) => hole(x + o, 22.05, 0.5, 0.3))) : [];
  run(K.trim, 0, L, [[ENT.out + 0.12, ENT.top], [0.15, ENT.top + 0.08], [0.15, 21.75], [0.08, 21.8]], m0, m1);
  if (vents.length) {
    wall(K.trim, -0.08 * m0, L + 0.08 * m1, 21.8, 22.6, 0.08, vents);
    for (const h of vents) sunk(h, 0.08, 0.1);
  } else run(K.trim, 0, L, [[0.08, 21.8], [0.08, 22.6]], m0, m1);
  run(K.trim, 0, L, [[0.08, 22.6], [0.2, 22.68], [0.3, 22.76], [0.3, H.deck]], m0, m1);

  const fits = e.zone === Zone.Plain ? [] : e.zone === Zone.Entry ? [1.5, L - 1.5] : e.cols.length ? e.cols : [e.s0, e.s0 + e.step];
  const detailed = e.hero || e.zone !== Zone.Plain;
  // Fine dentils.
  if (detailed) {
    const n = Math.floor(L / 0.24), c = L / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * c;
      if (fits.some((f) => Math.abs(f - x) < 0.75)) continue;
      box(K.bit, x - 0.065, x + 0.065, ENT.dentil + 0.06, ENT.soffit, 0.14, 0.32, 'fb');
    }
  }
  for (const x of fits) {
    if (x < 0.7 || x > L - 0.7) continue;
    for (const k of [-0.42, 0.42]) bracket(K.bit, x + k - 0.2, x + k + 0.2, [[0.14, 20.3], [0.4, 20.32], [0.5, 20.42], [0.85, 20.46], [0.95, 20.52], [0.95, ENT.soffit]], ENT.soffit);
    if (hero) b.ellipsoid(K.bit, [x, 20.82, ENT.out - 0.06], [0.13, 0.15, 0.1], 6, 4);
    // Block in the attic course.
    box(K.trim, x - 0.6, x + 0.6, 21.8, 22.62, 0.08, 0.2, 'flr');
    if (tag === 'west') continue;
    const sign = tag === 'south' && Math.abs(x - L / 2) < 4;
    if (e.cols.length) {
      // Architrave breaks forward over each column.
      run(K.trim, x - 0.85, x + 0.85, [[0.12, H.colTop], [0.12, 18.65], [0.17, 18.68], [0.17, ENT.arch], [0.26, ENT.arch + 0.06], [0.28, ENT.frieze - 0.04], [0.16, ENT.frieze], [0.16, ENT.dentil], [0.0, ENT.dentil + 0.02]], 0, 0, K.trim);
      Hz(K.trim, x - 0.85, x + 0.85, 0, 0.12, H.colTop, false);
      if (!sign) { disc(K.bit, x, 19.85, 0.16, 0.34, 0.06, 10); disc(K.shade, x, 19.85, 0.16, 0.4, 0, 10); }
    }
  }
  if (e.zone === Zone.Wing || e.zone === Zone.Pier) {
    const x = L / 2;
    box(K.bit, x - 0.85, x + 0.85, 19.6, 19.68, 0.04, 0.12); box(K.bit, x - 0.85, x + 0.85, 20.02, 20.1, 0.04, 0.12);
  }
}
