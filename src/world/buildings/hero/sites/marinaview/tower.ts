// Facade zones of the tower: hotel floors, the two netted amenity levels, the residential shaft and the raw top floors.
import { SIDES } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { C, F, F3, FALL, FB, FBT, HOTEL_F, HOTEL_N, L15, L16, L34, L35, M, PODIUM, bx, face, fan, flood, hash, lvl, pn, rc } from './kit';
import type { Kit } from './kit';
import { HOTEL, TOWER, ZONES, bays } from './layout';
import type { Bay, Edge } from './layout';

const isSolid = (b: Bay) => b.kind === 'P' || b.kind === 'p' || b.kind === 'W' || b.kind === 'C';
const isBal = (b: Bay) => b.kind === 'B' || b.kind === 'b';
const DEEP = 1.3;
const depthOf = (b: Bay) => (isBal(b) ? DEEP : b.kind === 'L' ? 0.8 : isSolid(b) ? 0 : 0.3);
const open = (bs: Bay[]) => bs.map((b) => (b.kind === 'p' ? { ...b, kind: 'g' as const } : b));

/** Fit-out lighting runs along whole stretches of a floor, which the open-plan pattern reproduces. */
const glass = (seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: C.glass, lit: 0.75, kelvin: 4000, reflect: 0.85, blind: 0.3, seed, ...o });
const bare = (seed: number, cw: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: '#8c8a84', lit: 0.9, kelvin: 4500, litShare: 0.45, reflect: 0.2, cell: [cw, F], frame: [0.1, 0.4], frameColor: '#b0aa9c', seed, ...o });
/** Share of lit rooms in a band of floors, shared across a face so that lit floors line up. */
const share = (ei: number, band: number) => [0.12, 0.3, 0.5, 0.22][Math.floor(hash(ei, band, 17) * 4)];

/** Netting hung in drops of uneven tone, with the scaffold lifts showing through. */
function netting(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, seed: number, pal: HeroSurface[] = M.nets) {
  const { m, lod } = k, n = lod === 2 ? 1 : Math.max(1, Math.round((s1 - s0) / (lod ? 6 : 3.6)));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, r = hash(seed, i, h0);
    m.use(pal[Math.floor(r * pal.length)]);
    rc(k, f, a, h0, b, h1 - (lod ? 0 : r * 0.4), d + (lod ? 0 : r * 0.1));
    if (lod === 0) { m.use(M.netDark); rc(k, f, a, h0, a + 0.18, h1 - 0.4, d + 0.12); }
  }
  if (lod < 2) {
    m.use(M.netDark);
    for (let h = h0 + 1.8; h < h1 - 0.8; h += lod ? 3.6 : 1.8) rc(k, f, s0, h, s1, h + (lod ? 0.35 : 0.2), d + 0.13);
  }
}

/** Runs of non-solid bays between piers. */
function runs(bs: Bay[]): [number, number][] {
  const out: [number, number][] = [];
  for (const b of bs) {
    if (isSolid(b)) continue;
    const l = out[out.length - 1];
    if (l && Math.abs(l[1] - b.s0) < 0.01) l[1] = b.s1; else out.push([b.s0, b.s1]);
  }
  return out;
}

function piers(k: Kit, f: HeroFrame, bs: Bay[], h0: number, h1: number, deep: number, surf: HeroSurface = M.pier) {
  for (const b of bs) {
    if (!isSolid(b)) continue;
    k.m.use(b.kind === 'C' ? M.core : surf);
    const sides = F3 & ~((b.i === 0 ? SIDES.left : 0) | (b.i === bs.length - 1 ? SIDES.right : 0));
    bx(k, f, b.s0, h0, -deep, b.s1, h1, 0, sides);
  }
}

// ---------- hotel ----------
function hotel(k: Kit, e: Edge, ei: number) {
  const f = face(e.a, e.b), bs = bays(e.code, f.len), { m, lod } = k, fins = e.code.includes('F');
  const w = glass(100 + ei, { tint: C.hotel, reflect: 0.75, lit: 0.6, litShare: 0.2, blind: 0.15, cell: [4.2, HOTEL_F], bars: [3, 1], frameColor: '#8a8c8a' });
  if (lod === 2) { pn(k, f, 0, PODIUM, f.len, L15, 0, { ...w, frame: [0.05, fins ? 0.5 : 0.3], frameColor: fins ? '#c8c6be' : '#a0a09a' }); return; }
  piers(k, f, bs, PODIUM, L15, 0.8);
  for (const [a, b] of runs(bs)) {
    pn(k, f, a, PODIUM, b, L15, -0.5, w);
    for (let i = 0; i < HOTEL_N; i++) {
      const h = PODIUM + i * HOTEL_F;
      if (fins) { m.use(M.fin); bx(k, f, a, h - 0.1, -0.5, b, h + 0.5, 1.8, lod ? FB : FALL); }
      else { m.use(M.band); bx(k, f, a, h, -0.5, b, h + 1.1, -0.1, FB); }
    }
  }
}

// ---------- amenity levels ----------
function amenity(k: Kit, e: Edge, ei: number, h0: number, h1: number) {
  const f = face(e.a, e.b), bs = open(bays(e.code, f.len)), { m, lod } = k;
  if (lod === 2) {
    if (hash(ei, h0) < 0.5) pn(k, f, 0, h0, f.len, h1, 0.1, bare(ei + h0, 6, { cell: [6, h1 - h0], litShare: 0.6, lit: 0.7, frame: [0.3, 0.35], frameColor: C.net }));
    else netting(k, f, 0, f.len, h0, h1, 0.1, ei);
    m.use(M.slab); rc(k, f, 0, h1 - 1.1, f.len, h1, 0.35); return;
  }
  piers(k, f, bs, h0, h1, 2.2);
  for (const [a, b] of runs(bs)) {
    const r = hash(ei, a, 7 + h0);
    m.use(r < 0.35 ? M.work : r < 0.7 ? M.work2 : M.void); rc(k, f, a, h0, b, h1, -2.2);
    m.use(r < 0.35 ? flood(M.soffit, 0.4) : M.soffit); bx(k, f, a, h1 - 1, -2.2, b, h1, 0, SIDES.bottom);
    if (r < 0.2 || r > 0.85) {
      m.use(M.raw);
      for (let s = a + 3; s < b - 1; s += 6) bx(k, f, s - 0.45, h0, -1.3, s + 0.45, h1 - 1, -0.4, F3);
      netting(k, f, a, b, h0, h0 + 2.6, -0.3, ei + a);
    } else netting(k, f, a, b, h0, h1 - 1, -0.4, ei * 13 + a);
    m.use(M.slab); bx(k, f, a, h1 - 1.1, -0.5, b, h1, 0.2, FB);
    if (h0 === L15) { m.use(M.netDark); bx(k, f, a, h0 - 0.6, -0.5, b, h0 + 0.4, 1.2, lod ? FB : FALL); }
  }
}

// ---------- residential shaft ----------
function shaft(k: Kit, e: Edge, ei: number) {
  const f = face(e.a, e.b), bs = bays(e.code, f.len), { m, lod } = k;
  const n0 = 16, n1 = 34;
  if (lod === 2) {
    for (const b of bs) {
      if (isSolid(b)) { m.use(M.pier); rc(k, f, b.s0, L16, b.s1, L34, 0); continue; }
      const bal = isBal(b), w = b.s1 - b.s0;
      pn(k, f, b.s0, L16, b.s1, L34, 0, glass(ei * 31 + b.i, { cell: [w / Math.max(1, Math.round(w / 3.5)), F], litShare: 0.32, frame: bal ? [0.12, 0.5] : [0.08, 0.36], frameColor: bal ? C.rail : '#b4b2a8' }));
    }
    m.use(M.slab); rc(k, f, 0, L34 - 0.9, f.len, L34 + 0.3, 0.3);
    return;
  }
  piers(k, f, bs, L16, L34, DEEP + 0.1);
  bs.forEach((b, i) => {
    const w = b.s1 - b.s0, seed = ei * 31 + b.i;
    if (isSolid(b)) {
      if ((b.kind === 'C' || b.kind === 'W') && lod === 0) { m.use(M.rawDark); for (let n = n0; n < n1; n += 2) rc(k, f, b.s0, lvl(n), b.s1, lvl(n) + 0.2, 0.03); }
      return;
    }
    const d = -depthOf(b), bal = isBal(b);
    // party wall where two open bays meet
    const prev = bs[i - 1];
    if (prev && !isSolid(prev)) { m.use(M.pier2); bx(k, f, b.s0 - 0.4, L16, -DEEP - 0.1, b.s0 + 0.4, L34, bal || isBal(prev) ? 0 : -0.05, F3); }
    // capped stack under the sky terrace
    m.use(M.slab); bx(k, f, b.s0, L34 - 0.8, -DEEP, b.s1, L34 + 0.3, hash(seed, 44) < 0.7 ? 0.8 : 0.2, lod ? FB : FALL);
    if (b.kind === 'L') {
      m.use(M.louvre); rc(k, f, b.s0, L16, b.s1, L34, d);
      m.use(M.pier2); bx(k, f, b.s0 - 0.6, lvl(32), -0.9, b.s1 + 0.6, L34, 0.3, FALL);
      return;
    }
    // glazing climbs from below; the top floors of some stacks are still open
    const done = n1 - Math.floor(hash(seed, 3) * 5);
    const cw = w / Math.max(1, Math.round(w / 3.4));
    const q = hash(seed, 9), rail = q < 0.5 ? M.rail : q < 0.8 ? M.railDark : M.railWarm;
    const win = glass(seed, { cell: [cw, F], bars: [2, 1], frameColor: '#a8aaa4', reflect: bal ? 0.6 : 0.9, frame: lod ? [0.06, bal ? 0.45 : 0.34] : [0, bal ? 0 : 0.2] });
    if (lod) win.frameColor = bal ? rail.tint! : '#b8b6ac';
    for (let n = n0, band = 0; n < done; n += 6, band++) pn(k, f, b.s0, lvl(n), b.s1, lvl(Math.min(done, n + 6)), d, { ...win, litShare: share(ei, band), seed: seed + band * 7 });
    if (lod === 1) {
      if (done < n1) pn(k, f, b.s0, lvl(done), b.s1, L34, d, bare(seed, cw, { litShare: 0.4 }));
      if (bal) for (let n = n0; n < n1; n++) {
        m.use(M.slab); rc(k, f, b.s0, lvl(n) - 0.25, b.s1, lvl(n) + 0.5, 0);
        m.use(n >= done ? (hash(seed, n) < 0.4 ? M.rust : M.netPale) : rail); rc(k, f, b.s0, lvl(n) + 0.5, b.s1, lvl(n) + 1.4, -0.05);
        if (!e.inner) { m.use(M.soffit); bx(k, f, b.s0, lvl(n) - 0.25, d, b.s1, lvl(n), 0, SIDES.bottom); }
      }
    } else {
      for (let n = n0; n < n1; n++) {
        const h = lvl(n), r = hash(seed, n);
        if (n >= done) { m.use(r < 0.2 ? M.work : r < 0.4 ? M.work2 : r < 0.7 ? M.void : M.void2); rc(k, f, b.s0, h, b.s1, h + F, d); }
        m.use(M.slab);
        if (bal) {
          bx(k, f, b.s0, h - 0.2, d, b.s1, h + 0.4, 0, FBT);
          if (n >= done) { m.use(r < 0.5 ? M.rust : M.netPale); rc(k, f, b.s0, h + 0.4, b.s1, h + 1.4, -0.05); }
          else {
            m.use(rail); rc(k, f, b.s0, h + 0.4, b.s1, h + 1.3, -0.05);
            m.use(M.slab); rc(k, f, b.s0, h + 1.3, b.s1, h + 1.45, -0.03);
            if (r < 0.3) { m.use(M.cabin); bx(k, f, b.s0 + 0.8, h + 0.4, -1.1, b.s0 + 2, h + 2, -0.6); }
          }
        } else {
          bx(k, f, b.s0, h - 0.1, d, b.s1, h + 0.6, 0, FB);
          if (n >= done) { m.use(M.rust); rc(k, f, b.s0, h + 1.2, b.s1, h + 1.5, -0.1); }
        }
      }
    }
    if (b.kind === 'S') {
      const c = b.s0 + w * 0.55; m.use(M.slot);
      if (lod) rc(k, f, c - 0.45, L16, c + 0.45, L34, 0.02);
      else for (let n = n0; n < n1; n++) rc(k, f, c - 0.45, lvl(n) + 0.6, c + 0.45, lvl(n) + F - 0.1, d + 0.06);
    }
    if (bal && e.zone === 2) {
      // pale protective boards on scattered balconies
      m.use(M.slot);
      for (let n = n0 + 2; n < n1; n += 3) if (hash(seed, n, 5) < 0.6) rc(k, f, b.s0 + 1, lvl(n) + 0.5, b.s0 + 2.8, lvl(n) + 1.7, 0.06);
    }
    if (e.load === b.i) {
      const c = (b.s0 + b.s1) / 2;
      for (let n = 28; n < 34; n++) {
        const h = lvl(n), o = (n % 2) * 0.8 - 0.4;
        m.use(M.orange); bx(k, f, c - 1.5 + o, h, -0.5, c + 1.5 + o, h + 1.2, 2.6, lod ? FB | SIDES.left | SIDES.right : FALL);
      }
    } else if (hash(seed, 21) < 0.25) netting(k, f, b.s0, b.s1, lvl(31 + (seed % 2)), L34 - 0.8, 0.1, seed);
  });
}

// ---------- raw floors above the sky terrace ----------
function top(k: Kit, e: Edge, ei: number) {
  const f = face(e.a, e.b), bs = bays(e.code, f.len), { m, lod } = k, Z = ZONES[e.zone];
  const deck = lvl(Z.deck);
  if (lod === 2) {
    netting(k, f, 0, f.len, L35, lvl(35 + Z.net), 0.1, ei + 50, [flood(M.nets[0], 0.1)]);
    pn(k, f, 0, lvl(35 + Z.net), f.len, deck, 0, bare(ei, 5, { lit: 1, litShare: 0.6, frame: [0.2, 0.35], frameColor: '#b0aca2' }));
    return;
  }
  piers(k, f, bs, L35, deck, 2, flood(M.raw, 0.09));
  const lit = M.nets.map((s) => flood(s, 0.1));
  for (const [a, b] of runs(bs)) {
    const r = hash(ei, a, 77);
    m.use(r < 0.45 ? M.work : r < 0.8 ? M.work2 : M.void); rc(k, f, a, L35, b, deck, -2);
    const nn = Math.max(1, Math.min(Z.deck - 36, Z.net + (r > 0.7 ? 1 : 0) - (r < 0.2 ? 1 : 0)));
    netting(k, f, a, b, L35, lvl(35 + nn), 0.05, ei * 7 + a, lit);
    if (!e.inner) { m.use(M.netDark); fan(k, f, a, b, lvl(35 + nn) - 1, 1.6, 2); }
    for (let n = 35 + nn; n < Z.deck; n++) {
      const h = lvl(n);
      m.use(flood(M.raw, 0.15)); bx(k, f, a, h - 0.2, -2, b, h + 0.4, 0, lod ? FB : FBT);
      m.use(hash(ei, n, a) < 0.4 ? M.rust : M.netPale);
      if (lod === 0) {
        rc(k, f, a, h + 1.1, b, h + 1.4, -0.05);
        m.use(M.raw);
        for (let s = a + 4; s < b - 2; s += 5) bx(k, f, s - 0.35, h + 0.4, -0.9, s + 0.35, h + F - 0.2, -0.2, F3);
        if (n === Z.deck - 1) { m.use(M.form); for (let s = a + 1; s < b - 0.5; s += 2.2) rc(k, f, s, h + 0.4, s + 0.25, h + F - 0.2, -1.2); }
      } else {
        rc(k, f, a, h + 0.4, b, h + 1.1, -0.05);
        m.use(M.raw); for (let s = a + 4; s < b - 2; s += 6) rc(k, f, s - 0.4, h + 0.4, s + 0.4, h + F, -0.2);
      }
    }
    m.use(M.raw); bx(k, f, a, deck - 0.4, -2, b, deck, 0, FB);
  }
}

/** Self-climbing perimeter screen in staggered sections. */
function screen(k: Kit, e: Edge, ei: number) {
  const Z = ZONES[e.zone], { m, lod } = k;
  if (e.inner && e.code.includes('C')) return;
  const f = face(e.a, e.b), deck = lvl(Z.deck);
  const n = Math.max(1, Math.round(f.len / 11));
  for (let i = 0; i < n; i++) {
    const a = (f.len * i) / n + 0.15, b = (f.len * (i + 1)) / n - 0.15, r = hash(ei, i, 91);
    const h0 = deck - 5 + Z.lift + Math.floor(r * 3) * 1.8, h1 = h0 + 10.5, d = 1.2 + r * 0.5;
    m.use(flood(M.screens[Math.floor(hash(ei, i, 92) * 3)], 0.06 + 0.05 * r));
    bx(k, f, a, h0, 0.2, b, h1, d, lod === 2 ? FB : FALL);
    if (lod === 2) continue;
    m.use(flood(M.screenIn, 0.2)); m.box(f, a, k.g + deck, 0.2, b, k.g + h1, d, SIDES.back);
    m.use(M.netDark); rc(k, f, a, h0, b, h0 + 1.1, d + 0.06);
    m.use(M.screenIn);
    for (let s = a + 3.6; s < b - 1.5; s += 3.6) rc(k, f, s, h0 + 1.1, s + (lod ? 0.45 : 0.3), h1, d + 0.05);
    if (lod === 0) for (const h of [4, 7.2]) rc(k, f, a, h0 + h, b, h0 + h + 0.2, d + 0.05);
    if (i === 0 && (ei === 0 || ei === 7 || ei === 21)) { const c = (a + b) / 2; m.sign(f, c - 2.6, k.g + h0 + 3.4, c + 2.6, k.g + h0 + 8.4, d + 0.15, { text: 'W', color: '#4a4a48', glow: 0, weight: 700 }); }
  }
}

export function facades(k: Kit) {
  HOTEL.forEach((e, i) => hotel(k, e, i));
  TOWER.forEach((e, i) => {
    amenity(k, e, i, L15, L16);
    shaft(k, e, i);
    amenity(k, e, i + 40, L34, L35);
    top(k, e, i);
    screen(k, e, i);
  });
}
