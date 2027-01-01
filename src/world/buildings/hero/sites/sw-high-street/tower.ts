// Office tower: blue curtain wall between white clad corner piers, with a sloped crown and a mast on the east face.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroWindow } from '../../api';
import type { Vec2, Vec3 } from '../../../core/types';
import { at, bbox, beam, BOX, cassettes, cylAt, F, face, facePoly, flat, hash, louvres, panels, rectRing, tube, wallWith } from './kit';
import { fl, GLASS_T, H, M, office, PL, REFL_T, S, SHARE_T, vary } from './look';
import type { C } from './look';

const CL = [0, 1, 2, 3, 4].map((i) => vary(M.cladT, 10 + i, 0.016));
const BAR = '#1e2832';
const SPAND: HeroWindow = { room: 'dark', tint: GLASS_T, lit: 0, reflect: REFL_T, depth: 0.3, seed: 7, frameColor: BAR, photo: 'tower' };
const APRON: HeroWindow = { ...SPAND, photo: 'apron' };
const BLACK: HeroWindow = { room: 'dark', tint: '#1c2228', lit: 0, reflect: 0.3, depth: 0.3, seed: 8, frameColor: '#1c2228', photo: 'black' };
const FAR: HeroWindow = { room: 'office', tint: GLASS_T, lit: 0.5, litShare: SHARE_T, kelvin: 4500, reflect: REFL_T, blind: 0, frameColor: BAR, photo: 'tower' };
const SLOT = S('paint', '#5a5d60', { rough: 0.8 });
// Modelled mullion caps give way to the filtered grid beyond the street.
const CAP = { ...M.mull, photo: 'fine' };

/** Open top-hung sash; from below the dark opening shows under the tilted pane. */
const sash = (m: HeroMesh, w: number, h: number, v: number, low = false) => m.module(`sash${w.toFixed(2)}${v}${low ? 'l' : ''}`, (q) => {
  const o = 0.3 + v * 0.1, a: Vec3 = [0.05, 0.12, o], b: Vec3 = [w - 0.05, 0.12, o], c: Vec3 = [w - 0.05, h - 0.02, 0.03], d: Vec3 = [0.05, h - 0.02, 0.03];
  q.use(M.vent); q.rect(LOCAL, 0.03, 0.02, w - 0.03, h, 0.02);
  q.window(a, b, c, d, { ...(low ? APRON : BLACK), reflect: 0.6, seed: 9 + v });
  q.use(M.vent); face(q, a, b, c, d, [0, -1, -1]);
  face(q, a, b, [w - 0.05, 0.02, 0.02], [0.05, 0.02, 0.02], [0, -1, 0]);
  facePoly(q, [[0.06, 0.02, 0.02], [0.06, 0.12, o], [0.06, h - 0.02, 0.03]], [-1, 0, 0]);
  facePoly(q, [[w - 0.06, 0.02, 0.02], [w - 0.06, 0.12, o], [w - 0.06, h - 0.02, 0.03]], [1, 0, 0]);
  if (low) { q.use(M.mull); beam(q, a, b, 0.05); beam(q, a, d, 0.05); beam(q, b, c, 0.05); }
});

/** Vent grille set in the curtain wall. */
const ventMod = (m: HeroMesh, w: number, cheap: boolean) => m.module(`vent${w.toFixed(2)}${cheap ? 'c' : ''}`, (q) => {
  q.use(M.vent); q.box(LOCAL, 0.08, 0, 0, w - 0.08, 0.36, 0.05, cheap ? 1 : 33);
  if (!cheap) { q.use(CAP); for (const y of [0.11, 0.23]) q.box(LOCAL, 0.1, y, 0.05, w - 0.1, y + 0.03, 0.09, 33); }
});

interface Curtain {
  id: number; bays: number; k0: number; k1: number;
  /** vent runs [first bay, count] */
  vents: [number, number][];
  open?: number; cheap?: boolean;
  /** modelled mullion caps */
  caps?: boolean;
  /** per-bay override for the apron */
  black?: (i: number, k: number) => boolean;
  /** bays at each end hidden behind the podium band up to height `hideY` */
  hide?: number; hideY?: number;
  /** open sashes on the apron [bay, floor, row] */
  sashes?: [number, number, number][];
  /** fins [bay line, from floor, to floor] */
  fins?: [number, number, number][];
  finD?: number;
  photo?: string;
}

function curtain(c: C, f: HeroFrame, o: Curtain) {
  const m = c.m, g = c.g, n = o.bays, w = f.len / n, st = H.storey, y0 = g + fl(o.k0), y1 = g + fl(o.k1);
  const row = st / 4, grp = 4, ng = Math.ceil(n / grp);
  const fins = o.fins ?? [], fd = o.finD ?? 0.4, fw = o.black ? 0.08 : 0.07;
  const vh = 0.36;
  if (c.lod > 0) {
    if (o.black) {
      const e = (o.hide ?? 0) * w, hy = g + (o.hideY ?? 0), rows = (o.k1 - o.k0) * 4, up = Math.round((y1 - hy) / row);
      m.pane(f, e, y0, f.len - e, y1, 0, { ...APRON, bars: [n - 2 * (o.hide ?? 0), rows] });
      for (const s of [0, f.len - e]) m.pane(f, s, hy, s + e, y1, 0, { ...APRON, bars: [o.hide ?? 1, up] });
    }
    else m.pane(f, 0, y0, f.len, y1, 0, { ...FAR, photo: o.photo ?? 'tower', cell: [w * grp, st], bars: [grp, 4], seed: o.id });
    if (o.black) {
      m.use(M.darkGlass);
      for (let k = o.k0; k < o.k1; k++) for (let i = 0; i < n; i++) {
        if (!o.black(i, k)) continue; let e = i; while (e < n && o.black(e, k)) e++;
        m.rect(f, i * w, g + fl(k) + row * 2, e * w, g + fl(k + 1), 0.06); i = e;
      }
    }
    if (c.lod === 1 && !o.cheap) {
      m.use(M.vent);
      for (let k = o.k0; k < o.k1; k++) for (const [i, cnt] of o.vents) m.rect(f, i * w + 0.1, g + fl(k) + row * 2, (i + cnt) * w - 0.1, g + fl(k) + row * 2 + vh, 0.06);
    }
    m.use(M.fin);
    for (const [i, a, b] of fins) { if (c.lod === 2) m.rect(f, i * w - fw, g + fl(a), i * w + fw, g + fl(b), 0.2); else m.box(f, i * w - fw, g + fl(a), 0, i * w + fw, g + fl(b), fd, 13); }
    return;
  }
  for (let k = o.k0; k < o.k1; k++) {
    const y = g + fl(k);
    if (o.black) {
      const hid = (i: number) => i < (o.hide ?? 0) || i >= n - (o.hide ?? 0);
      for (let i = 0; i < n;) {
        const bl = o.black(i, k), lo = hid(i) ? g + (o.hideY ?? 0) : y; let e = i + 1; while (e < n && e - i < grp && o.black(e, k) === bl && hid(e) === hid(i)) e++;
        if (y + row * 2 > lo + 0.01) m.pane(f, i * w, Math.max(y, lo), e * w, y + row * 2, 0, { ...APRON, seed: 300 + k * 30 + i });
        if (y + st > lo + 0.01) m.pane(f, i * w, Math.max(y + row * 2, lo), e * w, y + st, 0, { ...(bl ? BLACK : APRON), seed: 700 + k * 30 + i }); i = e;
      }
      continue;
    }
    for (let q = 0; q < ng; q++) {
      const cnt = Math.min(grp, n - q * grp);
      m.pane(f, q * grp * w, y, (q * grp + cnt) * w, y + st, 0, { ...office(o.id, k, q), photo: o.photo ?? 'tower', bars: [cnt, 4], frameColor: BAR });
    }
    for (const [i, cnt] of o.vents) m.place(ventMod(m, cnt * w, !!o.cheap), f, i * w, y + row * 2 + 0.04, 0);
    const free = (i: number) => i < n && !o.vents.some(([a, cnt]) => i >= a && i < a + cnt);
    // more sashes stand open on the upper floors
    const share = (o.open ?? 0.02) * (0.4 + (1.4 * k) / H.floors);
    for (let i = 0; i < n; i++) {
      if (hash(o.id, k, i + 400) > share || !free(i)) continue;
      const r = hash(k, i, o.id) < 0.5 ? 1 : 2, mod = sash(m, w, row, Math.floor(hash(k, i, 31) * 3));
      m.place(mod, f, i * w, y + r * row, 0);
    }
  }
  for (const [i, k, r] of o.sashes ?? []) m.place(sash(m, w, row, (i + k) % 3, true), f, i * w, g + fl(k) + r * row, 0);
  if (o.caps) {
    m.use(o.black ? M.mull : CAP);
    const e = (o.hide ?? 0) * w, hy = g + (o.hideY ?? 0);
    for (let i = 1; i < n; i++) m.box(f, i * w - 0.025, i * w < e - 0.01 || i * w > f.len - e + 0.01 ? hy : y0, 0, i * w + 0.025, y1, 0.06, 13);
    for (let y = y0 + row; y < y1 - 0.1; y += row) m.box(f, y < hy ? e : 0, y - 0.02, 0, y < hy ? f.len - e : f.len, y + 0.02, 0.04, 49);
  }
  m.use(M.fin);
  for (const [i, a, b] of fins) {
    const s = i * w, h0 = g + fl(a), h1 = g + fl(b);
    bbox(m, f, s - fw, h0, 0.05, s + fw, h1, fd, 0.03);
    if (o.black) { m.use(M.mull); for (let y = h0 + 1; y < h1; y += st) m.box(f, s - 0.04, y, 0, s + 0.04, y + 0.12, 0.06, 13); m.use(M.fin); }
  }
}

/** White cladding strip. */
function clad(c: C, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, seed: number, cheap = false) {
  if (c.lod || cheap) { c.m.use(M.cladT); c.m.rect(f, s0, h0, s1, h1, d); return; }
  panels(c.m, f, s0, h0, s1, h1, d, 1.6, H.storey / 2, CL, M.joint, seed);
}

/** Recessed stack of horizontal slots. */
function slots(c: C, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, n: number) {
  const m = c.m, p = (h1 - h0) / n;
  if (c.lod) {
    m.use(c.lod === 2 ? SLOT : M.vent);
    if (c.lod === 2) m.rect(f, s0, h0, s1, h1, d + 0.06);
    else for (let i = 0; i < n; i++) m.rect(f, s0, h0 + i * p + p * 0.4, s1, h0 + (i + 1) * p, d + 0.06);
    return;
  }
  m.use(M.reveal); m.reveal(f, s0, h0, s1, h1, d - 0.6, d);
  m.use(M.void); m.rect(f, s0, h0, s1, h1, d - 0.6);
  m.use(M.cladT);
  for (let i = 0; i < n; i++) m.box(f, s0, h0 + i * p, d - 0.6, s1, h0 + i * p + p * 0.4, d, 49);
}

const TOP = fl(H.floors); // 105.9

/** Convex wall polygon in a frame, (s, h) points. */
function fpoly(m: HeroMesh, f: HeroFrame, pts: Vec2[], d: number, back = false) {
  facePoly(m, pts.map(([s, h]) => at(f, s, h, d)), [f.n[0] * (back ? -1 : 1), 0, f.n[1] * (back ? -1 : 1)]);
}

export function tower(c: C) {
  const m = c.m, g = c.g, { cu0, cu1, cv0, cv1, gu0, gu1, gv } = PL;
  const yb = g + H.roof, yt = g + TOP, yc = g + H.crown;

  // ---- front glass slab ----
  const fr = F(gu0, gv, gu1, gv);
  const lowFins: [number, number, number][] = [7, 9, 11, 13].map((i) => [i, 0, 5.6]);
  const highFins: [number, number, number][] = [3, 5, 7, 9, 11, 13, 15, 17].map((i) => [i, 28.4, 30]);
  curtain(c, fr, {
    id: 1, bays: 20, k0: 0, k1: 5, vents: [], fins: lowFins, finD: 0.45, caps: true, hide: 4, hideY: H.lv0 - 0.05,
    black: (i, k) => k >= 1 && k < 4 && (k === 1 ? i >= 7 && i < 13 : i >= 4 && i < 16),
    sashes: [[1, 2, 2], [2, 2, 2], [1, 3, 2], [2, 3, 2], [17, 2, 2], [18, 2, 2], [17, 3, 2], [18, 3, 2]],
  });
  curtain(c, fr, { id: 1, bays: 20, k0: 5, k1: H.floors, vents: [[3, 1], [7, 2], [11, 2], [16, 1]], fins: highFins, finD: 0.35, open: 0.018, caps: true });
  const ya = g + fl(0);
  m.use(M.cladT);
  const lip = 0.3;
  m.box(fr, -0.4, ya, cv1 - gv, 0, yt + 0.4, lip, c.lod ? 1 | 4 | 8 | 16 | 32 : 1 | 8 | 16 | 32);
  m.box(fr, fr.len, ya, cv1 - gv, fr.len + 0.4, yt + 0.4, lip, c.lod ? 1 | 4 | 8 | 16 | 32 : 1 | 4 | 16 | 32);
  if (!c.lod) {
    // panelled returns of the slab
    const sw = F(gu0 - 0.4, cv1, gu0 - 0.4, gv + lip), se = F(gu1 + 0.4, gv + lip, gu1 + 0.4, cv1);
    for (const [q, sd] of [[sw, 23], [se, 24]] as const) {
      cassettes(m, q, 0, ya, q.len, g + fl(6), 0.06, 1.4, H.storey / 2, CL, M.joint, sd);
      panels(m, q, 0, g + fl(6), q.len, yt + 0.4, 0.03, 1.4, H.storey / 2, CL, { ...M.cladT, tint: '#b4b6b6' }, sd);
    }
  }
  m.use(M.fin); m.box(fr, 5, ya - 0.12, -0.5, fr.len - 5, ya + 0.1, 0.14, 61);
  m.use(M.fin); m.box(fr, 0, yt - 0.05, -0.4, fr.len, yt + 0.2, 0.15, 49);
  m.use(M.soffit); flat(m, fr, 0, fr.len, cv1 - gv, 0, ya, true);
  m.use(M.roof); flat(m, fr, 0, fr.len, cv1 - gv, -0.4, yt - 0.3);
  m.use(M.cladT); fpoly(m, fr, [[0, yt - 0.3], [fr.len, yt - 0.3], [fr.len, yt], [0, yt]], -0.4, true);

  // ---- side and rear faces ----
  const k0 = 4; // starts below the podium roof
  const face3 = (f: HeroFrame, e0: number, e1: number, o: Curtain) => {
    clad(c, f, 0, yb, e0, yt, -0.15, o.id, o.cheap); clad(c, f, f.len - e1, yb, f.len, yt, -0.15, o.id + 50, o.cheap);
    const q: HeroFrame = { o: [f.o[0] + f.t[0] * e0, f.o[1] + f.t[1] * e0], t: f.t, n: f.n, len: f.len - e0 - e1 };
    curtain(c, q, o);
    m.use(M.cladT);
    m.box(q, -0.35, yb, -0.3, 0, yt + 0.4, 0.3, 29); m.box(q, q.len, yb, -0.3, q.len + 0.35, yt + 0.4, 0.3, 29);
    m.use(M.fin); m.box(q, 0, yt - 0.05, -0.3, q.len, yt + 0.2, 0.15, 49);
    return q;
  };
  const west = F(cu0, cv0, cu0, cv1), east = F(cu1, cv1, cu1, cv0), rear = F(cu1, cv0, cu0, cv0), core = F(cu0, cv1, cu1, cv1);
  face3(west, 1.0, 1.5, { id: 2, bays: 20, k0, k1: H.floors, vents: [[5, 1], [9, 2], [14, 1]], open: 0.026, caps: true, photo: 'west' });
  const eq = face3(east, 1.8, 1.5, { id: 3, bays: 18, k0, k1: H.floors, vents: [[8, 2]], open: 0.008 });
  face3(rear, 2.4, 3.0, { id: 4, bays: 20, k0, k1: H.floors, vents: [[3, 1], [7, 2], [11, 2], [16, 1]], open: 0.01, cheap: true });
  // core front strips either side of the slab
  clad(c, core, 0, yb, gu0 - cu0, yt, -0.15, 21); clad(c, core, gu1 - cu0, yb, core.len, yt, -0.15, 22);
  m.use(M.cladT);
  // close the corners between inset strips
  for (const [u, v] of [[cu0, cv1], [cu1, cv1], [cu1, cv0], [cu0, cv0]]) {
    const su = u === cu0 ? 1 : -1, sv = v === cv1 ? -1 : 1;
    m.prism(rectRing(Math.min(u, u + su * 0.5), Math.min(v, v + sv * 0.5), Math.max(u, u + su * 0.5), Math.max(v, v + sv * 0.5)), yb, yt, true);
  }
  m.use(M.roof); m.cap(rectRing(cu0 + 0.15, cv0 + 0.15, cu1 - 0.15, cv1 - 0.15), yt - 0.3);
  if (c.lod < 2) {
    m.use(M.cladT);
    for (const f of [west, east, rear]) fpoly(m, f, [[0, yt - 0.3], [f.len, yt - 0.3], [f.len, yt], [0, yt]], -0.3, true);
  }

  // ---- crown ----
  // Sloped screen walls on the front and rear, rising toward the east.
  const sA = 3.2, sB = 19.0, sC = core.len - 0.15, cd = -0.15, th = 0.8;
  const screenWall = (f: HeroFrame, flip: boolean) => {
    const X = (s: number) => (flip ? f.len - s : s);
    const lo = yt - 0.3, mid = yc - 0.4;
    const hs0 = 22.6, hs1 = 26.6, hh0 = yt + 0.3, hh1 = yt + 6.3;
    m.use(M.cladT);
    const quadS = (a: number, b: number, h0: number, h1: number) => fpoly(m, f, [[X(a), h0], [X(b), h0], [X(b), h1], [X(a), h1]], cd);
    fpoly(m, f, [[X(sA), lo], [X(sB), lo], [X(sB), mid]], cd);
    if (c.lod || flip) quadS(sB, sC, lo, mid);
    else { quadS(sB, hs0, lo, mid); quadS(hs1, sC, lo, mid); quadS(hs0, hs1, lo, hh0); quadS(hs0, hs1, hh1, mid); }
    slots(c, f, Math.min(X(hs0), X(hs1)), hh0, Math.max(X(hs0), X(hs1)), hh1, cd, 5);
    m.use(M.cladT);
    fpoly(m, f, [[X(sA), lo], [X(sC), lo], [X(sC), mid], [X(sB), mid]], cd - th, true);
    const up: Vec3 = [-f.t[0] * (flip ? -0.5 : 0.5), 1, -f.t[1] * (flip ? -0.5 : 0.5)];
    face(m, at(f, X(sA), lo, cd), at(f, X(sB), mid, cd), at(f, X(sB), mid, cd - th), at(f, X(sA), lo, cd - th), up);
    face(m, at(f, X(sB), mid, cd), at(f, X(sC), mid, cd), at(f, X(sC), mid, cd - th), at(f, X(sB), mid, cd - th), [0, 1, 0]);
    face(m, at(f, X(sC), lo, cd), at(f, X(sC), lo, cd - th), at(f, X(sC), mid, cd - th), at(f, X(sC), mid, cd), [f.t[0] * (flip ? -1 : 1), 0, f.t[1] * (flip ? -1 : 1)]);
    if (!c.lod && !flip) {
      // panel courses on the flat head of the screen
      panels(m, f, sB, hh1, sC, mid, cd + 0.04, 1.6, 1.8, CL, M.joint, 77);
      panels(m, f, sB, lo, hs0, hh1, cd + 0.04, 1.8, 1.65, CL, M.joint, 78);
      panels(m, f, hs1, lo, sC, hh1, cd + 0.04, 1.6, 1.65, CL, M.joint, 79);
      const slope = (s: number) => lo + ((mid - lo) * (s - sA)) / (sB - sA);
      for (let s = sA + 1.4, i = 0; s < sB - 0.1; s += 1.6, i++) {
        const e = Math.min(sB, s + 1.6) - 0.03;
        for (let h = lo, j = 0; h < slope(s) - 0.2; h += 1.65, j++) {
          m.use(CL[Math.floor(hash(i, j, 80) * CL.length)]);
          fpoly(m, f, [[s, h], [e, h], [e, Math.min(h + 1.62, slope(e))], [s, Math.min(h + 1.62, slope(s))]], cd + 0.03);
        }
      }
    }
  };
  screenWall(core, false); screenWall(rear, true);

  // East crown: two pylons with stacked slots around a glazed centre.
  const L = eq.len, a0 = 1.2, a1 = 6.0, b0 = L - 6.0, b1 = L - 1.2, dep = 9;
  m.use(M.cladT);
  for (const [a, b, outer] of [[a0, a1, -1], [b0, b1, 1]] as const) {
    const s0 = a + 1.0, s1 = b - 1.0, h0 = yt + 0.6, h1 = yc - 2.2, d = -0.1;
    m.use(M.cladT);
    if (c.lod) m.rect(eq, a, yt, b, yc, d); else wallWith(m, eq, a, yt, b, yc, d, [[s0, h0, s1, h1]]);
    slots(c, eq, s0, h0, s1, h1, d, 8);
    m.use(M.cladT); m.box(eq, a, yt - 0.3, -dep, b, yc, d, 2 | 4 | 8 | 16);
    // shoulder toward the screen walls
    const [o0, o1] = outer < 0 ? [-1.8 + 0.15, a] : [b, L + 1.5 - 0.15];
    m.box(eq, o0, yt - 0.3, -dep, o1, yc - 0.4, -0.6, 1 | 2 | 16);
    m.use(M.cladT);
  }
  const cf: HeroFrame = { o: [eq.o[0] + eq.t[0] * a1 - eq.n[0] * 0.5, eq.o[1] + eq.t[1] * a1 - eq.n[1] * 0.5], t: eq.t, n: eq.n, len: b0 - a1 };
  const ct = yc - 0.8;
  m.pane(cf, 0, yt - 0.3, cf.len, ct, 0, { ...SPAND, bars: [9, 12] });
  m.use(M.roof); flat(m, cf, 0, cf.len, -dep + 0.5, 0, ct);
  m.use(M.cladT); m.box(cf, 0, yt - 0.3, -dep + 0.5, cf.len, ct, 0, 2);
  // ladder frame under the mast, drawn on the glass
  m.use(M.mull);
  const mc = L / 2;
  for (const s of [mc - 1.3, mc + 1.3]) m.box(eq, s - 0.09, yt - 9, -0.5, s + 0.09, yt + 3, 0.15, c.lod ? 1 : 13);
  m.box(eq, mc - 1.4, yt + 3, -0.5, mc + 1.4, yt + 3.2, 0.2, c.lod ? 1 : BOX);
  if (!c.lod) for (let y = yt - 9; y < yt + 3; y += 3.25) m.box(eq, mc - 1.3, y, 0, mc + 1.3, y + 0.15, 0.12, 49);
  m.use(M.fin); cylAt(m, eq, mc, -0.2, 0.24, yt + 3.2, g + H.mast, c.lod ? 4 : 8, 0.12);
  m.use(M.beacon); m.box(eq, mc - 0.15, g + H.mast, -0.35, mc + 0.15, g + H.mast + 0.3, -0.05, 63);

  // Plant enclosure behind the west face, with an open steel gantry over it.
  const pu0 = cu0 + 6, pu1 = cu1 - dep, pv0 = cv0 + 4.5, pv1 = cv1 - 4.5, pt = g + 110.6, gt = g + 113.4;
  m.use(M.plant); m.prism(rectRing(pu0, pv0, pu1, pv1), yt - 0.3, pt, false);
  m.use(M.roof); m.cap(rectRing(pu0, pv0, pu1, pv1), pt);
  const pw = F(pu0, pv0, pu0, pv1);
  if (c.lod === 0) {
    m.use(M.void); m.rect(pw, 1, yt + 0.8, pw.len - 1, pt - 0.5, 0.03);
    m.use(M.bladeLite); louvres(m, pw, 1, yt + 0.8, pw.len - 1, pt - 0.5, 0.3, 0.45, 0.25);
    m.use(M.trim); for (let s = 1; s <= pw.len - 0.9; s += (pw.len - 2) / 6) m.box(pw, s - 0.1, yt - 0.3, 0, s + 0.1, pt, 0.4, 13);
  } else if (c.lod === 1) { m.use(M.louvreLite); m.rect(pw, 1, yt + 0.8, pw.len - 1, pt - 0.5, 0.06); }
  // open grey gantry standing over the plant
  const gf = F(pu0 + 1, pv0 + 1, pu0 + 1, pv1 - 1), gd = -(pu1 - pu0 - 2);
  m.use(S('paint', '#8c9092', { rough: 0.5, metal: 0.4, wear: 0.4 }));
  const nb = c.lod ? 4 : 7, bw = c.lod ? 0.2 : 0.14, sd = c.lod ? 13 : 15;
  for (const d of c.lod === 2 ? [0] : [0, gd]) {
    for (let i = 0; i <= nb; i++) { const s = (gf.len * i) / nb; m.box(gf, s - bw, pt, d - bw, s + bw, gt, d + bw, sd); }
    m.box(gf, -bw, gt - 0.35, d - bw, gf.len + bw, gt, d + bw, c.lod ? 17 : 63);
    if (c.lod < 2) m.box(gf, 0, pt + 1.3, d - 0.1, gf.len, pt + 1.55, d + 0.1, c.lod ? 1 : 51);
    if (!c.lod) for (let i = 0; i < nb; i++) { const s = (gf.len * i) / nb; beam(m, at(gf, s, pt + 1.5, d), at(gf, s + gf.len / nb, gt - 0.35, d), 0.12); }
  }
  if (c.lod < 2) for (let i = 0; i <= nb; i += c.lod ? 2 : 1) { const s = (gf.len * i) / nb; m.box(gf, s - 0.12, gt - 0.3, gd, s + 0.12, gt - 0.05, 0, c.lod ? 28 : 60); }
  if (!c.lod) {
    for (const s of [0, gf.len]) m.box(gf, s - bw, pt, gd / 2 - bw, s + bw, gt, gd / 2 + bw, 15);
    m.use(M.steel); tube(m, at(pw, 3, yt + 0.4, 2), at(pw, pw.len - 3, yt + 0.4, 2), 0.25, 6, 0.25, true);
  }
  m.use(M.plantDark); m.box(gf, gf.len * 0.3, pt, gd + 2, gf.len * 0.6, pt + 1.6, -4, 29);
  // low parapet on the west roof
  m.use(M.cladT); m.box(west, 5, yt - 0.3, -3.5, west.len - 5, yt + 1.6, -3.1, 31);
}
