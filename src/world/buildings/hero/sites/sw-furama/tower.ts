// The stepped slab: fourteen barrel-vaulted bays with bronze glazing between piers that flare out at their foot.
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame } from '../../api';
import { sculptMesh } from '../../sculpt/api';
import { BAYS, C, DECK, FH, FAR, FIN, FLARE, GLASS, LEDGE, M, PIER, arch, art, cells, dir3, face, fl, lf, out, pier, room, shape, sweep } from './kit';
import type { Bay, K } from './kit';

const SPAN = 1.3, BACK = -2.2;
// skirt courses measured down from its top
const B1 = 1.55, W1 = 2.75, B2 = 4.65, SL = 5.3, B3 = 7.6;
/** The flare runs from just above the skirt top to just above its foot. */
const FT = 1.0, FF = B3 - 0.6;
const splits = (q: Bay) => (q.wide ? [0, 0.16, 0.5, 0.84, 1] : [0, 0.22, 0.78, 1]);

/** Outward reach of a fin at height h for a skirt top. */
function reach(skirt: number, h: number, amp: number) {
  const top = skirt + FT, foot = skirt - FF;
  if (h >= top) return 0; if (h <= foot) return amp;
  const t = (top - h) / (top - foot); return amp * t * t;
}
/** Heights at which a fin's profile is sampled. */
function levels(skirt: number, seg: number) {
  const top = skirt + FT, foot = skirt - FF, l = [DECK, foot];
  for (let i = 1; i <= seg; i++) l.push(foot + ((top - foot) * i) / seg);
  return l;
}
const amp = (east: boolean) => (east ? FLARE : 1.0);
/** Fins on a shared edge follow the higher of the two skirts. */
const finSkirt = (q: Bay, o?: Bay) => (o ? Math.max(q.skirt, o.skirt) : q.skirt);

export function tower(k: K) {
  for (const q of BAYS) {
    const N = BAYS[q.i - 1], So = BAYS[q.i + 1];
    const east = lf(q.u1, q.v1, q.u1, q.v0), west = lf(q.u0, q.v0, q.u0, q.v1);
    end(k, east, q, true, finSkirt(q, So), finSkirt(q, N));
    end(k, west, q, false, finSkirt(q, N), finSkirt(q, So));
    vault(k, east, q);
    flank(k, q, So, true); flank(k, q, N, false);
  }
}

function end(k: K, f: HeroFrame, q: Bay, east: boolean, sk0: number, sk1: number) {
  const { m, g, lod } = k, w = q.w, s0 = PIER, s1 = w - PIER, gw = s1 - s0, A = amp(east);
  const top = q.glassTop, sp = q.spring, sk = q.skirt, low = sk - B3, key = q.i * 100 + (east ? 0 : 5000);
  const P = (s: number, h: number, d: number) => at(f, s, g + h, d);
  const R = (a: number, h0: number, b: number, h1: number, d: number) => m.rect(f, a, g + h0, b, g + h1, d);
  const fine = east;

  if (lod > 0) {
    const d = lod === 2 ? -0.2 : GLASS, far = lod === 2 ? FAR : {}, x0 = lod === 2 ? 0 : s0, x1 = lod === 2 ? w : s1;
    // start the cells on a whole floor so they line up with LOD0
    const base = fl(Math.floor((sk - fl(0)) / FH + 1e-6));
    m.pane(f, x0, g + base, x1, g + top, d, cells(x1 - x0, key, far));
    m.pane(f, x0, g + DECK, x1, g + low + 0.5, d, cells(x1 - x0, key + 50, { ...far, cell: [x1 - x0, 1.9], frame: [0.02, 0.25] }));
    m.use(lod === 2 ? M.cladFar : M.skirt); R(x0, low, x1, sk, lod === 2 ? -0.1 : -0.15);
    if (lod === 1 && east) {
      face(m, [P(s0, low, -0.15), P(s1, low, -0.15), P(s1, low, GLASS), P(s0, low, GLASS)], [0, -1, 0]);
      m.use(M.slot); R(s0, sk - SL + 0.2, s1, sk - B2, -0.1); m.pane(f, s0, g + sk - W1, s1, g + sk - B1, -0.1, room(key + 60));
    }
    m.use(lod === 2 ? M.vaultFar : M.vaultIn);
    shape(m, f, [[x0, g + top], [x1, g + top], ...arch(x0, x1, g + sp, (x1 - x0) / 2, lod === 2 ? 3 : 4).reverse()], lod === 2 ? -0.3 : east ? BACK : GLASS);
    if (lod === 1) {
      if (east) {
        for (const [e, sg] of [[s0, 1], [s1, -1]]) face(m, [P(e, top, GLASS), P(e, top, BACK), P(e, sp, BACK), P(e, sp, GLASS)], dir3(f, sg, 0, 0));
        m.use(M.hole); R(w / 2 - 0.9, top - FH + SPAN, w / 2 + 0.9, top, GLASS + 0.05);
      }
      for (const [a, b, s] of [[0, s0, sk0], [s1, w, sk1]]) {
        const L = east ? levels(s, 1).concat(sp) : [DECK, sp];
        for (let i = 0; i + 1 < L.length; i++) {
          const d0 = reach(s, L[i], A), d1 = reach(s, L[i + 1], A);
          m.use(east && i < L.length - 2 ? M.pierLow : M.pier);
          face(m, [P(a, L[i], d0), P(b, L[i], d0), P(b, L[i + 1], d1), P(a, L[i + 1], d1)], out(f));
          const e = a === 0 ? b : a;
          if (east || i === L.length - 2) face(m, [P(e, L[i], d0), P(e, L[i], GLASS), P(e, L[i + 1], GLASS), P(e, L[i + 1], d1)], dir3(f, a === 0 ? 1 : -1, 0, 0));
        }
      }
    } else { m.use(M.pier); R(0, DECK, 0.45, sp, 0); }
    return;
  }

  // ---- shaft
  const sp3 = splits(q), X = (i: number) => s0 + sp3[i] * gw, n = sp3.length - 1;
  const spanS = q.wide ? M.span4 : M.span3;
  const first = Math.ceil((sk - fl(0)) / FH - 1e-6);
  if (fl(first) > sk + 0.01) {
    // half floor above the skirt
    m.pane(f, s0, g + sk, s1, g + fl(first), GLASS, room(key + 90));
    if (fine) m.use(M.frame).box(f, s0, g + fl(first) - 0.06, GLASS, s1, g + fl(first) + 0.06, GLASS + 0.1, LEDGE);
  }
  const plant = q.wide ? 2 : 1;
  const last = q.floors - plant;
  if (!east) m.pane(f, s0, g + fl(first), s1, g + fl(last), GLASS, cells(gw, key, { frameColor: C.span, bars: [1, 1] }));
  for (let i = east ? first : last; i < q.floors; i++) {
    const h = fl(i), crown = i >= last;
    m.use(spanS); R(s0, h, s1, h + SPAN, GLASS);
    if (crown) {
      const a = X(1), b = X(n - 1);
      m.use(M.span); R(s0, h + SPAN, a, h + FH, GLASS); R(b, h + SPAN, s1, h + FH, GLASS);
      m.use(M.vaultIn).reveal(f, a, g + h + SPAN, b, g + h + FH, GLASS - 0.8, GLASS);
      m.use(M.hole); R(a, h + SPAN, b, h + FH, GLASS - 0.8);
      if (q.wide && i === q.floors - 2) { m.use(M.span); R(X(2), h + SPAN, b, h + SPAN + 0.7, GLASS); }
    } else if (q.wide) {
      // two rooms share the wide bay
      const r0 = room(key + i);
      m.pane(f, s0, g + h + SPAN, w / 2, g + h + FH, GLASS, r0);
      m.pane(f, w / 2, g + h + SPAN, s1, g + h + FH, GLASS, i % 3 ? r0 : room(key + i + 40));
    } else m.pane(f, s0, g + h + SPAN, s1, g + h + FH, GLASS, room(key + i));
    if (fine) {
      m.use(M.frame).box(f, s0, g + h + SPAN - 0.05, GLASS, s1, g + h + SPAN + 0.04, GLASS + 0.08, LEDGE);
      m.box(f, s0, g + h + FH - 0.04, GLASS, s1, g + h + FH + 0.04, GLASS + 0.06, 33);
    }
  }
  if (!east) for (let i = first; i < last; i++) m.use(M.frame).box(f, s0, g + fl(i) + SPAN - 0.05, GLASS, s1, g + fl(i) + SPAN + 0.04, GLASS + 0.08, LEDGE);
  {
    m.use(M.frame);
    for (let i = 1; i < n; i++) m.box(f, X(i) - 0.05, g + sk, GLASS, X(i) + 0.05, g + top, GLASS + 0.1, FIN);
  }

  // ---- recess under the vault
  m.use(M.span); R(s0, top, s1, sp, GLASS);
  m.use(M.vaultIn);
  face(m, [P(s0, sp, GLASS), P(s1, sp, GLASS), P(s1, sp, BACK), P(s0, sp, BACK)], [0, 1, 0]);
  shape(m, f, arch(s0, s1, g + sp, gw / 2, east ? 10 : 6), BACK);
  { m.use(M.frame); for (let i = 1; i < n; i++) { const x = X(i), hh = Math.sqrt(Math.max(0, (gw / 2) ** 2 - (x - w / 2) ** 2)); m.box(f, x - 0.05, g + sp, BACK, x + 0.05, g + sp + hh, BACK + 0.1, FIN); } }

  // ---- skirt
  const band = (h0: number, h1: number, d: number) => {
    m.use(M.skirt);
    m.box(f, s0, g + h0, GLASS - 0.3, s1, g + h1, d, LEDGE);
  };
  band(sk - B1, sk, -0.2);
  m.pane(f, s0, g + sk - W1, s1, g + sk - B1, GLASS, room(key + 70, 0.8));
  band(sk - B2, sk - W1, 0.1);
  m.use(M.slot); R(s0, sk - SL, s1, sk - B2, GLASS - 0.3);
  band(low, sk - SL, 0.35);
  {
    m.use(M.frame); for (let i = 1; i < n; i++) m.box(f, X(i) - 0.05, g + sk - W1, GLASS, X(i) + 0.05, g + sk - B1, GLASS + 0.1, FIN);
    m.use(M.iron).box(f, s0 + gw * 0.3, g + low + 1.0, 0.35, s0 + gw * 0.3 + 0.14, g + low + 1.2, 0.5, 61);
  }
  // glazing under the skirt
  const under = -0.4, rows = Math.max(1, Math.round((low - DECK) / 1.9)), rh = (low - DECK) / rows;
  {
    for (let r = 0; r < rows; r++) {
      const h = DECK + r * rh;
      m.use(M.span); R(s0, h, s1, h + rh * 0.25, under);
      m.pane(f, s0, g + h + rh * 0.25, s1, g + h + rh, under, room(key + 80 + r, 1.6));
      m.use(M.frame).box(f, s0, g + h + rh * 0.25 - 0.05, under, s1, g + h + rh * 0.25 + 0.05, under + 0.1, LEDGE);
      m.box(f, s0, g + h + rh - 0.06, under, s1, g + h + rh + 0.06, under + 0.1, LEDGE);
    }
    for (let i = 1; i < n; i++) m.use(M.frame).box(f, X(i) - 0.05, g + DECK, under, X(i) + 0.05, g + low, under + 0.12, FIN);
  }

  // ---- piers and flared fins
  for (const [a, b, s] of [[0, s0, sk0], [s1, w, sk1]]) {
    const L = levels(s, east ? 12 : 6), ft = L[L.length - 1], inner = a === 0 ? b : a, sg = a === 0 ? 1 : -1;
    const split = Math.max(ft, sk + FH * 3);
    m.use(M.pierLow);
    for (let i = 0; i + 1 < L.length; i++) {
      const d0 = reach(s, L[i], A), d1 = reach(s, L[i + 1], A);
      face(m, [P(a, L[i], d0), P(b, L[i], d0), P(b, L[i + 1], d1), P(a, L[i + 1], d1)], out(f));
      m.use(M.flank); face(m, [P(inner, L[i], d0), P(inner, L[i], GLASS - 0.3), P(inner, L[i + 1], GLASS - 0.3), P(inner, L[i + 1], d1)], dir3(f, sg, 0, 0));
      m.use(M.pierLow);
    }
    const side = a === 0 ? 8 : 4;
    m.box(f, a, g + ft, GLASS, b, g + split, 0, 1 | side);
    pier(m.use(M.pier), f, a, g + split, GLASS, b, g + sp, 0, 0.04, side);
  }
}

function vault(k: K, f: HeroFrame, q: Bay) {
  const { m, g, lod } = k, L = q.u1 - q.u0, seg = [16, 4, 3][lod], w = q.w;
  const o = arch(0, w, g + q.spring, w / 2, seg), inn = arch(PIER, w - PIER, g + q.spring, w / 2 - PIER, seg);
  sweep(m.use(M.vault), f, o, -L, 0);
  if (lod === 2) return;
  const back = lf(q.u0, q.v0, q.u0, q.v1);
  for (const e of [f, back]) {
    for (let i = 0; i < seg; i++) {
      const P = (p: Vec2) => at(e, p[0], p[1], 0);
      face(m.use(M.pier), [P(inn[i]), P(inn[i + 1]), P(o[i + 1]), P(o[i])], out(e));
    }
    if (lod === 0 || e === f) sweep(m.use(M.vaultIn), e, inn, BACK, 0, true);
  }
}

/** Solid side of a bay wherever it stands clear of its neighbour. */
function flank(k: K, q: Bay, o: Bay | undefined, south: boolean) {
  const { m, g, lod } = k, v = south ? q.v1 : q.v0;
  const f = south ? lf(q.u0, v, q.u1, v) : lf(q.u1, v, q.u0, v), L = f.len;
  const S_ = (u: number) => (south ? u - q.u0 : q.u1 - u);
  const rich = lod === 0 && south;
  const sk = finSkirt(q, o);

  /** Wall piece; `finE`/`finW` extend it over the flared fin. */
  const piece = (a: number, b: number, h0: number, finL: number, finR: number, seed: number) => {
    if (b - a < 0.05 || q.spring - h0 < 0.05) return;
    m.use(M.flank);
    const lv = levels(sk, [rich ? 12 : 6, south ? 2 : 1, 1][lod]);
    const ext = (amp_: number, h: number) => (amp_ && h0 <= DECK ? reach(sk, h, amp_) : 0);
    if (lod === 1) { if (south) finL = 0; else finR = 0; }
    if ((finL || finR) && h0 <= DECK) {
      for (let i = 0; i + 1 < lv.length; i++) {
        const [y0, y1] = [lv[i], lv[i + 1]];
        face(m, [at(f, a - ext(finL, y0), g + y0), at(f, b + ext(finR, y0), g + y0), at(f, b + ext(finR, y1), g + y1), at(f, a - ext(finL, y1), g + y1)], out(f));
      }
      m.rect(f, a, g + lv[lv.length - 1], b, g + q.spring);
    } else m.rect(f, a, g + h0, b, g + q.spring);
    if (lod === 2 || b - a < 1.6) return;
    pattern(k, f, q, a, b, Math.max(h0, sk + FT), south, !o, seed, rich);
  };
  const E = amp(true), Wf = amp(false), fl_ = south ? Wf : E, fr = south ? E : Wf;
  if (!o) { piece(0, L, DECK, fl_, fr, 1); }
  else {
    const [a, b] = [S_(o.u0), S_(o.u1)].sort((x, y) => x - y);
    piece(0, Math.min(L, a), DECK, fl_, 0, 2); piece(Math.max(0, b), L, DECK, 0, fr, 3);
    if (o.spring < q.spring) piece(Math.max(0, a), Math.min(L, b), o.spring, 0, 0, 4);
  }
  if (!south && q.i === 1 && lod < 2) {
    // gold lettering high on the north wall
    const s = 4.6, y = g + q.spring - 5.0;
    if (lod === 0) sculptMesh(m, 'r1/logo.mesh', M.gold, { f, s, h: y, d: 0.12, scale: 1.15 });
    else m.use(art('logo', { glow: 0.6, glowColor: '#ffc860' })).rect(f, s, y, s + 11.5, y + 4.14, 0.1);
  }
}

/** Staggered panels of lighter and darker cladding on the flanks. */
function pattern(k: K, f: HeroFrame, q: Bay, a: number, b: number, h0: number, south: boolean, outer: boolean, seed: number, rich: boolean) {
  const { m, g, lod } = k, r = new Rng(q.i * 31 + seed * 7 + (south ? 0 : 900));
  const len = b - a, cols = Math.max(3, Math.round(len / 0.62)), cw = len / cols;
  const i0 = Math.ceil((h0 - fl(0)) / FH), i1 = q.floors - (!south && q.i === 1 ? 2 : 0);
  if (i1 <= i0) return;
  const put = (c: number, i: number, n: number, light: boolean) => {
    const x = a + c * cw; m.use(light ? M.flankLight : M.flankDark);
    if (rich) m.box(f, x + 0.02, g + fl(i) + 0.02, 0, x + cw - 0.02, g + fl(i + n) - 0.02, 0.05, 45);
    else m.rect(f, x, g + fl(i), x + cw, g + fl(i + n), 0.04);
  };
  if (south && !outer) {
    // a narrow band of alternating pale and charcoal panels up the middle of each step
    const c0 = Math.max(0, Math.floor((cols - 4) / 2)), c1 = Math.min(cols, c0 + 4);
    for (let i = i0; i < i1 - 2; i++) for (let c = c0; c < c1; c++) {
      const t = (c - c0 + i + q.i) % 4;
      if (lod === 1) { if (t === 0 && i % 2 === 0 && c < c0 + 3) put(c, i, 1, true); continue; }
      if (t === 0) put(c, i, 1, true); else if (t === 1 || (t === 3 && c === c0 + 1)) put(c, i, 1, false);
    }
    return;
  }
  if (lod === 1) {
    if (!outer && q.i !== 1) return;
    for (let i = i0; i + 1 < i1; i += 3) for (let c = 1 + (i % 2) * 2; c < cols - 1; c += 8) put(c, i, 2, true);
    return;
  }
  if (!south && q.i === 1) {
    // charcoal strip at the east end, a slot vent, and paired pale panels
    for (let c = 1; c < 4; c++) m.use(M.flankDark).rect(f, a + c * cw, g + fl(i0 + 10 - c), a + (c + 1) * cw, g + q.spring - 0.3, 0.04);
    m.use(M.louvre).rect(f, a + 8.3, g + fl(i0 + 5), a + 8.75, g + fl(i1), 0.05);
    for (let c = 0; c < 11; c++) for (let i = i0 - 2; i < i0 + 10 - c; i++) if ((c + i) % 2 === 0 || (c < 5 && r.chance(0.5))) put(c, i, 1, false);
    for (let c = 6; c < cols - 3; c += 2) for (let i = i0 + 1 + ((c >> 1) % 3); i + 1 < i1; i += 4) {
      if (Math.abs(c * cw - 8.3) < 0.8 || (c < 11 && i < i0 + 10 - c)) continue;
      put(c, i, 2, true);
    }
    return;
  }
  for (let c = 1; c < cols - 1; c += 2) for (let i = i0 + r.int(0, 2); i < i1; i += r.int(3, 4)) {
    const n = Math.min(i1 - i, 2); put(c, i, n, south || q.i < 9);
  }
}
