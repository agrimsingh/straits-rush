// Upper facades broken into segments so long walls never read as one blank slab.
import { clamp, mixHex, shadeHex } from '../../core/geom';
import type { Rng } from '../../core/geom';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Part, Vec3 } from '../../core/types';
import { knob } from './styles';
import { GREENS, ceiling, deck, luma, mediaArt, mottle, nameSign, rngFor } from './util';
import type { K, Look } from './util';

type Seg = 'solid' | 'glass' | 'alt' | 'main' | 'green' | 'media' | 'boards' | 'sign' | 'fins';
const SIDES = F_LEFT | F_RIGHT | F_TOP | F_BOTTOM;

/** One wall run being dressed. h is measured from the foot of the upper facade. */
interface Run { f: Frame; e: Edge; H: number; lo: number; fl: number; L: Look; hero: boolean; part: Part }

function wall(k: K, R: Run, slot: number, bay: number, s0: number, s1: number, d = 0, h0 = R.lo, h1 = R.H, aoHi = 1) {
  if (h1 - h0 < 0.05 || s1 - s0 < 0.05) return;
  if (bay > 0 && s1 - s0 > bay * 0.6) k.g.facadeRect(R.f, slot, bay, s0, h0, s1, h1, d, 0, 1, aoHi);
  else { k.g.facade(slot); k.g.rect(R.f, s0, h0, s1, h1, d, [R.e.s0, 0], 1, aoHi); }
}
/** Projecting panel of the facade. */
function slabOut(k: K, R: Run, slot: number, bay: number, s0: number, s1: number, h0: number, h1: number, d: number, col = R.L.p.trim) {
  wall(k, R, slot, bay, s0, s1, d, h0, h1);
  k.g.baseSlot = R.L.solid; k.g.surf(R.L.mat, col); k.g.box(R.f, s0, h0, 0, s1, h1, d, h0 > R.lo + 0.1 || R.lo < 0.1 ? SIDES : SIDES & ~F_BOTTOM);
}

export function upperFacades(k: K, part: Part, L: Look, y0: number, y1: number) {
  const { g, ctx, near } = k, p = L.p, H = y1 - y0;
  if (H < 0.2) return;
  const fl = H / Math.max(1, Math.round(H / p.floor));
  const isMain = part.index === ctx.b.main;
  const glaze = knob(p, 'glaze'), signs = knob(p, 'signs'), green = knob(p, 'green');
  const label = p.label;
  // dress the most visible edges first so the budget goes where it matters
  const order = part.edges.map((e) => ({ e, w: (e.front ? 10 : 0) + e.rank * 2 + Math.min(e.len, 80) / 80 })).sort((a, b) => b.w - a.w).map((o) => o.e);
  const portal = String(p.x.portal ?? 'auto');
  const reserve = near ? 500 : 60;
  let heroDone = !isMain && !(part.onGround && (part.area > 2000 || (k.labels > 0 && frontRank(part) >= 0.6))), rank = 0, second = 0;
  const signRoom = k.labels;
  let signed = 0;
  for (const e of order) {
    const lo = clamp(ctx.b.groundY + e.ctx.abut - y0, 0, H);
    if (lo > H - 0.3) continue;
    const lo2 = lo > 0 ? Math.max(0, lo - 0.4) : 0;
    const f = frameOf(e, y0), vis = H - lo2;
    const hero = !heroDone && e.len >= 16 && vis > 4 && lo2 < 1;
    const R: Run = { f, e, H, lo: lo2, fl, L, hero, part };
    const tall = vis > 34;
    if (e.len < (L.feat === 'band' ? 30 : 12) || vis < 3.5 || (lo2 > 1 && vis < 6) || e.curved || H < 3) {
      const r = rngFor(k.seed, part.index, Math.floor(e.bearing / 60));
      const glazed = e.len < 12 && !(L.style === 'clad' && p.pattern === 'bands') && r.chance(glaze + (hero || (e.front && isMain) ? 0.6 : 0));
      if (lo2 > 2 && vis < 6) { g.surf(L.mat, p.wall); g.rect(f, 0, lo2, e.len, H, 0, [e.s0, y0 - ctx.b.groundY]); }
      else if (L.feat === 'band' && H > 6) { runBand(k, R); }
      else { const cs = L.feat === 'screen' ? L.glass : curveSlot(L); wall(k, R, glazed ? L.glass : cs, e.len < 12 ? 0 : glazed ? L.glassBay : cs === L.main ? L.mainBay : 0, 0, e.len); }
      continue;
    }
    rank++;
    if (L.feat === 'band') { composed(k, R, rank); heroDone = true; continue; }
    if (L.feat === 'screen') { screened(k, R, hero); if (hero) heroDone = true; continue; }
    const r = rngFor(k.seed, part.index, e.i, 5);
    const segW = L.style === 'atrium' ? r.range(26, 42) : L.style === 'strata' ? r.range(40, 60) : r.range(24, 38);
    const n = Math.max(1, Math.round(e.len / segW));
    // uneven split
    const cuts = [0]; for (let i = 1; i < n; i++) cuts.push(((i + r.range(-0.18, 0.18)) * e.len) / n); cuts.push(e.len);
    const front = e.rank > 0.5 || !part.onGround && e.len > 25;
    const rear = e.rank < 0.4 && part.onGround;
    let heroI = -1;
    if (hero) { heroI = Math.floor(n / 2); heroDone = true; if (n === 2) { cuts.splice(0, 3, 0, e.len * 0.27, e.len * 0.73, e.len); heroI = 1; } else if (n === 1 && e.len > 40) { cuts.splice(0, 2, 0, e.len / 2 - 14, e.len / 2 + 14, e.len); heroI = 1; } }
    if (!hero && heroDone && second < 2 && e.len > 35 && e.rank >= 0.5 && part.onGround && L.style !== 'strata' && portal !== 'none') { second++; cuts.splice(0, cuts.length, 0, e.len * 0.5 - 10, e.len * 0.5 + 10, e.len); heroI = 1; }
    const m = cuts.length - 1;
    const canSign = !!label && !rear && vis > 5 && k.labels > 0 && (hero || (!part.onGround ? rank <= 2 && e.len > 25 : signed < (signRoom > 2 ? 3 : signRoom > 1 ? 2 : 1) && e.len > 18));
    let signI = -1;
    if (canSign) signI = hero ? (m === 1 ? -1 : portal === 'none' || (portal === 'auto' && L.style === 'strata') ? (heroI > 0 ? heroI - 1 : 1) : -1) : (k.signN.some((q) => q[0] * e.n[0] + q[1] * e.n[1] > 0.5) ? -1 : Math.floor(r.next() * m));
    let prev: Seg = 'solid';
    const econ = !hero && (!k.bud.can(m * (near ? 60 : 8), reserve * (near ? 1.6 : 1.5)) || (!near && (rank > (k.bud.cap < 250 || k.heavy ? 2 : 4) || e.len < 20)));
    if (econ) {
      const gz = L.style === 'clad' ? p.pattern === 'blank' && glaze > 0.1 : L.style === 'granite' && glaze > 0.1 && e.rank > 0.4;
      if (gz && (near || L.style === 'clad')) {
        // glazed runs between clad piers, so walls left out of the budget still read as a podium
        wall(k, R, L.style === 'clad' ? L.solid : L.main, L.style === 'clad' ? 0 : L.mainBay, 0, e.len);
        const q = Math.max(1, Math.round(e.len / 40)), qs = e.len / q, gw = qs * clamp(glaze + 0.25, 0.3, 0.9);
        for (let i = 0; i < q; i++) wall(k, R, L.glass, L.glassBay, i * qs + (qs - gw) / 2, i * qs + (qs + gw) / 2, 0.12, lo2 + 0.8, H - 1);
      } else wall(k, R, L.mix, near ? L.mainBay : 0, 0, e.len);
      if (canSign && signI >= 0 && L.style !== 'atrium') { k.labels--; signed++; k.signN.push(e.n); const bh = clamp(vis * 0.2, 2, 4), x = e.len / 2; if (near) { g.surf(L.mat, p.wall); g.box(f, x - Math.min(12, e.len / 2 - 1), H - bh - 1.4, 0, x + Math.min(12, e.len / 2 - 1), H - 0.4, 0.5); } nameSign(g, f, x, H - bh / 2 - 0.9, Math.min(22, e.len - 4), bh * 0.8, 0.9, label, { fg: signInk(L), bg: near ? undefined : p.wall }); }
      continue;
    }
    for (let i = 0; i < m; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1], w = s1 - s0;
      const top = tall ? Math.min(H, Math.max(lo2, 0) + fl * 4) : H;
      const S: Run = tall ? { ...R, H: top } : R;
      if (tall) wall(k, R, L.glass, L.glassBay, s0, s1, 0, top, H);
      if (i === heroI) { entrance(k, S, s0, s1, hero ? portal : 'flat', m === 1, hero); prev = 'glass'; continue; }
      let t: Seg = choose(L, r, glaze, signs, green, front, rear, prev, i, m);
      if (i === signI && w > 8) t = 'sign';
      if (t === 'media') { if (k.media > 0 && w > 12 && top - lo2 > 7 && front) k.media--; else t = 'glass'; }
      if (((t === 'solid' || t === 'alt') && (prev === 'solid' || prev === 'alt') || (t === 'main' && L.style === 'granite' && m === 1)) && glaze > 0.05) t = 'glass';
      prev = t;
      if (t === 'sign') { k.labels--; signed++; k.signN.push(e.n); }
      segment(k, S, t, s0, s1, r);
      // movement joint between segments
      if (i > 0 && near && L.style !== 'tropical') { g.surf('rubber', '#2e2f30'); g.rect(f, s0 - 0.18, lo2, s0 + 0.18, top, 0.03); }
    }
    eaves(k, R);
  }
  // freestanding letters above the parapet on faces that got no wall sign
  if (label && (L.style === 'strata' || L.style === 'clad' || L.style === 'atrium') && H < 40 && part.area > 1500 && part.covered.length < 3 && L.feat === 'none') {
    for (const e of order) {
      if (k.labels <= 0) break;
      if (e.len < 16 || e.curved || (e.rank < 0.55 && part.onGround) || (!part.onGround && e.len < 40) || ctx.b.groundY + e.ctx.abut > y1 - 4 || k.signN.some((q) => q[0] * e.n[0] + q[1] * e.n[1] > 0.6)) continue;
      k.labels--; k.signN.push(e.n);
      const f = frameOf(e, y1), lh = clamp(e.len * 0.07, 2, 3.6), lw = Math.min(e.len - 4, lh * label.length * 0.6), x = e.len / 2;
      if (!near) continue;
      g.surf('metal', '#6a6e70'); g.box(f, x - lw / 2, 1.0, -0.9, x + lw / 2, 1.15, -0.75, F_FRONT | F_BOTTOM);
      for (let s = -lw / 2; s <= lw / 2 + 0.1; s += lw / Math.max(1, Math.round(lw / 5))) g.box(f, x + s - 0.06, 0, -0.9, x + s + 0.06, 1.4 + lh * 0.6, -0.8, F_FRONT | F_BACK);
      nameSign(g, f, x, 1.3 + lh / 2, e.len - 4, lh, -0.7, label, { fg: luma(p.accent) > 170 ? '#dcd8d0' : shadeHex(p.accent, 1.15), glow: 2.2 });
    }
  }
  for (const e of part.holeEdges) { const f = frameOf(e, y0); wall(k, { f, e, H, lo: 0, fl, L, hero: false, part }, L.main, 0, 0, e.len); }
}

const frontRank = (p: Part) => p.edges.find((q) => q.front)?.rank ?? 0;
const curveSlot = (L: Look) => ((L.style === 'clad' && L.p.pattern !== 'ribbon') || (L.style === 'granite' && L.p.pattern !== 'arched') ? L.solid : L.main);

function choose(L: Look, r: Rng, glaze: number, signs: number, green: number, front: boolean, rear: boolean, prev: Seg, i: number, n: number): Seg {
  const a = r.next(), b = r.next();
  switch (L.style) {
    case 'clad':
      if (L.p.pattern !== 'blank' && L.p.pattern !== 'bands' && b < glaze + 0.45) return 'main';
      if (front && a < 0.22 && prev !== 'media') return 'media';
      if (b < glaze * (rear ? 0.4 : 1.2) && prev !== 'glass' && prev !== 'fins') return n > 1 && i % 3 === 1 ? 'fins' : 'glass';
      if (front && a > 1 - signs * 0.5 && prev !== 'boards') return 'boards';
      if (a < 0.3 + green && green > 0.2) return 'green';
      return prev === 'alt' ? 'solid' : a < 0.6 ? 'alt' : 'solid';
    case 'atrium':
      if (b < glaze * (rear ? 0.45 : 1.1)) return prev === 'glass' && a < 0.3 ? 'fins' : 'glass';
      if (front && a < 0.4) return 'media';
      return rear ? 'solid' : a < 0.7 || prev === 'solid' ? 'fins' : 'solid';
    case 'tropical':
      if (i === 0 && n > 1) return 'main';
      if (a < green * (rear ? 0.3 : 0.75) && prev !== 'green') return 'green';
      if (b < glaze * 0.5 && prev !== 'glass') return 'glass';
      if (b < glaze * 0.5 + 0.15 + (glaze - 0.4) * 0.5) return 'fins';
      return b > 0.93 && front && signs > 0.3 ? 'boards' : 'main';
    case 'strata':
      if (front && a < signs * 0.35 && prev !== 'boards') return 'boards';
      return b < glaze + 0.3 || i % 2 === 0 ? 'main' : 'solid';
    default:
      if (b < glaze * (rear ? 0.4 : 1.1) && prev !== 'glass') return 'glass';
      if (rear && a < 0.4) return 'solid';
      if (a < green * 0.8) return 'green';
      if (front && a > 0.92 && signs > 0.2) return 'boards';
      return a < 0.65 ? 'main' : 'solid';
  }
}

function segment(k: K, R: Run, t: Seg, s0: number, s1: number, r: Rng) {
  const { g, near } = k, { f, L } = R, p = L.p, h0 = R.lo, h1 = R.H, w = s1 - s0, vh = h1 - h0;
  const back: [number, number] = L.style === 'tropical' || L.style === 'strata' ? [L.main, L.mainBay] : [L.solid, 0];
  const r1 = r.next(), r2 = r.next();
  const fine = near && w > 5;
  // a fitted arched rhythm runs across the whole stone front
  if (L.style === 'granite' && p.pattern === 'arched' && (t === 'solid' || t === 'alt' || t === 'main')) { wall(k, R, L.main, L.mainBay, s0, s1); return; }
  switch (t) {
    case 'solid':
      if (fine && L.style !== 'strata' && r1 < 0.55) {
        wall(k, R, L.solid, 0, s0, s1, 0, h0, h1, 0.9);
        if (L.style === 'granite') { graniteBays(k, R, s0, s1, false); return; }
        const ins = 1 + r2 * 2, a = h0 + (r1 < 0.25 ? R.fl : 0.6);
        if (h1 - a > 2) slabOut(k, R, L.solid, 0, s0 + ins, s1 - 0.6, a, h1 - 0.5, 0.5 + r2 * 0.6, shadeHex(p.wall, 0.92));
        if (h1 - a > 2 && R.e.rank < 0.5) vents(k, R, s0 + ins + 1, a + 1, 0.5 + r2 * 0.6 + 0.04, Math.min(8, w - ins - 3));
        else if (h1 - a > 4 && L.style === 'clad') { g.surf('rubber', '#34363a'); g.rect(f, s0 + ins, a + (h1 - a) * 0.55, s1 - 0.6, a + (h1 - a) * 0.55 + 0.35, 0.53 + r2 * 0.6); }
      if (fine && L.style === 'clad' && h1 - a > 4) accentLine(k, R, s0 + ins, s1 - 0.6, a, 0.5 + r2 * 0.6);
      } else {
        wall(k, R, L.solid, 0, s0, s1);
        if (fine && L.style !== 'granite' && L.style !== 'strata' && k.bud.can(80, 1200)) blades(k, R, s0, s1);
        if (L.style === 'granite' && fine) graniteBays(k, R, s0, s1, false);
        else if (fine && L.style === 'strata') { g.surf('louvre', '#6c6a66'); g.rect(f, s0 + w * 0.4, h0 + 1, s0 + w * 0.4 + 3, h1 - 1.5, 0.04); g.surf('concrete', p.trim); g.box(f, s0, h0, 0, s0 + 0.8, h1, 0.6, F_FRONT | F_RIGHT); }
        else if (fine && R.e.rank < 0.5) vents(k, R, s0 + w * (0.2 + r2 * 0.4), h1 - Math.min(4, vh * 0.6), 0.04, 6);
      }
      return;
    case 'alt':
      if (fine) { wall(k, R, L.solid, 0, s0, s1); slabOut(k, R, L.alt, L.altBay, s0 + 0.5, s1 - 0.5, h0 + (r1 < 0.5 ? 0.4 : R.fl * 0.6), h1 - (r2 < 0.5 ? 0.4 : 1.5), 0.35 + r2 * 0.5, shadeHex(L.altCol, 0.85)); }
      else wall(k, R, L.alt, L.altBay, s0, s1);
      return;
    case 'main':
      wall(k, R, L.main, L.mainBay, s0, s1);
      if (!fine) return;
      if (L.style === 'tropical') terraces(k, R, s0, s1, r);
      else if (L.style === 'strata') fins(k, R, s0, s1);
      else if (L.style === 'granite') graniteBays(k, R, s0, s1, true);
      else if (p.ledge > 0 || p.fins[1] > 0) { fins(k, R, s0, s1); }
      return;
    case 'glass': case 'fins': {
      const ins = L.style === 'atrium' ? 0.6 : L.style === 'tropical' ? 0.3 : L.style === 'granite' ? clamp(w * 0.12, 1.5, 6) : clamp(w * 0.1, 1, 3.5);
      const slot = t === 'fins' ? L.fins : L.glass, bay = t === 'fins' ? 1.8 : L.glassBay;
      const a = t === 'glass' && L.style === 'clad' && r1 < 0.4 ? s0 + w * 0.3 : s0 + ins, c = s1 - ins;
      if (!near) { if (L.style === 'atrium') wall(k, R, slot, bay, s0, s1); else { wall(k, R, back[0], back[1], s0, s1); wall(k, R, slot, bay, a, c, 0.15, h0 + 0.5, h1 - 0.5); } return; }
      wall(k, R, L.style === 'atrium' ? L.glass : L.solid, L.style === 'atrium' ? L.glassBay : 0, s0, s1);
      const open0 = L.style === 'atrium' || L.style === 'tropical';
      const y0 = h0 + (open0 ? 0 : 1), y1 = h1 - (open0 ? 0.8 : r2 < 0.4 && vh > 12 ? R.fl * 0.8 : 1.2);
      wall(k, R, slot, bay, a, c, 0.04, y0, y1);
      // deep surround
      g.surf(L.mat, L.style === 'atrium' ? p.trim : p.wall);
      const dp = L.style === 'atrium' ? 0.8 : L.style === 'granite' ? 1 : 0.7;
      if (open0) { g.box(f, s0, h0, 0, s0 + ins * 2, h1, dp, F_FRONT | F_LEFT | F_RIGHT); if (k.bud.can(80, 900) && (L.style === 'atrium' || t === 'glass')) for (let y = h0 + R.fl; y < h1 - 1; y += R.fl) g.box(f, s0, y - 0.15, 0, s1, y + 0.15, 0.5, F_FRONT | F_TOP | F_BOTTOM); }
      else { g.box(f, a - 0.5, y0 - 0.5, 0, a, y1 + 0.5, dp); g.box(f, c, y0 - 0.5, 0, c + 0.5, y1 + 0.5, dp); g.box(f, a, y0 - 0.5, 0, c, y0, dp, F_FRONT | F_TOP | F_BOTTOM); g.box(f, a, y1, 0, c, y1 + 0.5, dp, F_FRONT | F_TOP | F_BOTTOM); }
      if (p.fins[1] > 0 && k.bud.can(200, 800)) fins(k, R, a, c);
      return;
    }
    case 'green': {
      wall(k, R, L.solid, 0, s0, s1);
      const a = s0 + 0.8, c = s1 - (r1 < 0.5 ? 0.8 : w * 0.25), y0 = h0 + 0.6, y1 = h1 - 0.6;
      const cols = fine ? clamp(Math.round((c - a) / 3), 2, 10) : 1, rows = fine ? clamp(Math.round((y1 - y0) / 3), 1, 6) : 1;
      const gr = rngFor(k.seed, R.e.i, Math.round(s0));
      if (fine) { g.surf('foliage', '#34462a'); g.box(f, a, y0, 0, c, y1, 0.4, SIDES); mottle(g, f, a, y0, c, y1, 0.4, cols, rows, gr, ['#425a30', '#4a6034', '#3c522c', '#56683a', '#48603a', '#5c5a34'], 'foliage'); }
      else { g.surf('foliage', GREENS[0]); g.rect(f, a, y0, c, y1, 0.2); }
      if (fine) { g.surf('concrete', '#6a6864'); g.box(f, a - 0.3, h0, 0, c + 0.3, y0, 0.9, F_FRONT | F_TOP | F_BOTTOM | F_LEFT | F_RIGHT); }
      return;
    }
    case 'media': {
      wall(k, R, L.solid, 0, s0, s1);
      const mw = Math.min(w - 3, 22), mh = Math.min(vh - 2, mw * 0.62, 14), x0 = s0 + (w - mw) * (0.3 + r1 * 0.4), y0 = h0 + Math.max(1, (vh - mh) * 0.6);
      g.surf('metal', '#2c2e30'); if (near) g.box(f, x0 - 0.35, y0 - 0.35, 0, x0 + mw + 0.35, y0 + mh + 0.35, 0.6);
      mediaArt(g, f, x0, y0, x0 + mw, y0 + mh, near ? 0.63 : 0.3, rngFor(k.seed, R.e.i, Math.round(s0)), 0.9, near);
      return;
    }
    case 'boards': {
      wall(k, R, back[0], back[1], s0, s1);
      if (L.style === 'strata' && fine) fins(k, R, s0, s1);
      boards(k, R, s0 + 1, s1 - 1);
      return;
    }
    case 'sign': {
      const solidSign = L.style !== 'strata' || vh < 8;
      const bh = clamp(vh * 0.32, 2.2, 5);
      const yc = h1 - bh / 2 - 0.8;
      const face = L.style === 'granite' ? 'serif' : L.style === 'tropical' ? 'bold' : L.style === 'atrium' ? 'sans' : 'bold';
      const sub = L.style === 'strata' ? k.ctx.b.src.names?.zh : undefined;
      if (solidSign) {
        wall(k, R, L.style === 'tropical' ? L.main : L.solid, L.style === 'tropical' ? L.mainBay : 0, s0, s1);
        const dd = L.style === 'tropical' || L.style === 'atrium' ? 0.5 : 0;
        if (dd) { g.surf(L.style === 'atrium' ? 'metal' : L.mat, p.wall); if (near) g.box(f, s0 + 0.6, yc - bh / 2 - 0.6, 0, s1 - 0.6, h1 - 0.2, dd); else g.rect(f, s0 + 0.6, yc - bh / 2 - 0.6, s1 - 0.6, h1 - 0.2, 0.6); }
        nameSign(g, f, (s0 + s1) / 2, yc, w - 3, sub ? bh * 1.3 : bh * 0.8, near ? Math.max(dd, 0) + 0.08 : 0.8, p.label, { fg: signInk(L), face, sub });
        if (fine && yc - bh / 2 - 1.5 - h0 > 4 && L.style === 'clad') {
          if (knob(p, 'signs') > 0.5) boards(k, { ...R, H: yc - bh / 2 - 1 }, s0 + 2, s1 - 2);
          else if (knob(p, 'glaze') > 0.05) wall(k, R, L.glass, L.glassBay, s0 + 2, s1 - 2, 0.05, h0 + 0.8, yc - bh / 2 - 1.2);
          else { g.surf('louvre', shadeHex(p.wall, 0.8)); g.rect(f, s0 + 2, h0 + 1, s1 - 2, yc - bh / 2 - 2, 0.04); }
        }
      } else {
        wall(k, R, L.main, L.mainBay, s0, s1);
        const sw = clamp(vh * 0.7, 10, 22), sw2 = Math.min(w - 1, sw), x = s0 + w / 2;
        const fg = '#dcd8cc';
        g.surf('metal', '#55585a'); if (near) g.box(f, x - sw2 / 2, yc - bh / 2, 0, x + sw2 / 2, yc + bh / 2, 0.7);
        nameSign(g, f, x, yc, sw2, bh, near ? 0.73 : 0.8, p.label, { fg, bg: p.accent, sub });
      }
      return;
    }
  }
}
export const signInk = (L: Look) => {
  const p = L.p;
  if (L.style === 'tropical') return '#dcd8d0';
  if (Math.abs(luma(p.accent) - luma(p.wall)) > 60) return p.accent;
  return luma(p.wall) > 110 ? '#33373c' : '#d8d4c8';
};

function vents(k: K, R: Run, s: number, h: number, d: number, w: number) {
  if (w < 2) return;
  k.g.surf('louvre', '#707476'); k.g.rect(R.f, s, h, s + w, Math.min(R.H - 0.8, h + 2.6), d);
}

/** Heavy paired stone piers with spandrel bands; `aligned` keeps them on the bay lines. */
function graniteBays(k: K, R: Run, s0: number, s1: number, aligned: boolean) {
  const g = k.g, { f, L } = R, p = L.p, W = s1 - s0;
  const nb = Math.max(1, Math.round(W / L.mainBay)), n = aligned ? Math.max(1, Math.round(nb / 2)) : Math.max(1, Math.round(W / 10));
  const bw = W / n, floors = Math.round((R.H - R.lo) / R.fl);
  if (!k.bud.can(n * 6 + floors * 6, 700)) return;
  g.surf(L.mat, p.trim);
  const pw = Math.min(1.6, bw * 0.2);
  if (aligned && (nb % 2)) { for (let i = 0; i < nb; i += 2) { const x = s0 + (i * W) / nb; g.box(f, Math.max(s0, x - pw / 2), R.lo, 0, Math.max(s0, x - pw / 2) + pw, R.H, 0.6, F_FRONT | F_LEFT | F_RIGHT | F_TOP); } }
  else for (let i = 0; i <= n; i++) { const x = clamp(s0 + i * bw, s0 + pw / 2, s1 - pw / 2); g.box(f, x - pw / 2, R.lo, 0, x + pw / 2, R.H, 0.6, F_FRONT | F_LEFT | F_RIGHT | F_TOP); }
  g.surf(L.mat, shadeHex(p.wall, 0.8));
  for (let j = 1; j < Math.min(floors, 6); j++) { const y = R.lo + j * R.fl; g.box(f, s0, y - 0.35, 0, s1, y + 0.35, 0.3, F_FRONT | F_TOP | F_BOTTOM); }
  if (!aligned && R.H - R.lo > 6 && bw > 5) for (let i = 0; i < n; i++) { const x = s0 + (i + 0.5) * bw; g.facade(L.glass); g.rect(f, x - 0.9, R.lo + 1.5, x + 0.9, R.H - 2.2, 0.03, [0, 0]); }
}


function fins(k: K, R: Run, s0: number, s1: number) {
  const p = R.L.p, { g, near } = k; if (!near) return;
  if (p.fins[1] > 0) {
    const w = s1 - s0, nb = Math.max(1, Math.round(w / R.L.mainBay));
    let n = p.fins[0] > 0 ? Math.max(1, Math.round(w / p.fins[0])) : nb;
    if (!k.bud.can(n * 6, 900)) n = Math.ceil(n / 3);
    if (k.bud.can(n * 6, 600)) {
      const th = R.L.style === 'strata' ? 0.3 : 0.12;
      if (R.L.style === 'strata' && p.pattern !== 'vertical') {
        // deep egg-crate: floor bands between the fins
        g.surf(R.L.mat, R.L.p.trim);
        for (let y = R.lo + R.fl; y < R.H - 1.5; y += R.fl) g.box(R.f, s0, y - 0.3, 0, s1, y + 0.3, p.fins[1] * 0.7, F_FRONT | F_TOP | F_BOTTOM);
      }
      g.surf(R.L.style === 'strata' ? 'concrete' : 'metal', R.L.style === 'strata' ? p.trim : p.frame);
      for (let i = 0; i < n; i++) { const x = s0 + ((i + 0.04) * w) / n; g.box(R.f, x, R.lo, 0, x + th * 2, R.H - 0.4, p.fins[1], F_FRONT | F_LEFT | F_RIGHT); }
    }
  }
  if (p.ledge > 0) { g.surf(R.L.mat, p.trim); for (let y = R.lo + R.fl; y < R.H - 1; y += R.fl) g.box(R.f, s0, y - 0.15, 0, s1, y + 0.15, p.ledge, F_FRONT | F_TOP | F_BOTTOM); }
}

/** Stacked projecting bands of faceted cladding with planters and louvre screens. */
function terraces(k: K, R: Run, s0: number, s1: number, r: Rng) {
  const { g } = k, { f, L } = R, p = L.p, w = s1 - s0, d = clamp(p.ledge || 1, 0.4, 2.5);
  const nF = Math.max(1, Math.round((R.H - R.lo) / R.fl)), green = knob(p, 'green');
  const rich = k.bud.can(nF * 70, 700) && w > 8, diamond = L.mat === 'concrete';
  wall(k, R, L.glass, L.glassBay, s0, s1, 0.02);
  for (let i = 0; i <= nF; i++) {
    const bh = Math.min(3.2, R.fl * (i === nF ? 0.35 : 0.55)), yb = i === nF ? R.H - bh : R.lo + i * R.fl - (i ? bh * 0.3 : 0), y1 = yb + bh;
    const a = s0 + (i % 3 === 2 ? w * r.range(0.1, 0.3) : 0), c = s1 - (i % 3 === 1 ? w * r.range(0.1, 0.3) : 0);
    const dd = d * (0.9 + 0.35 * ((i * 7 + R.e.i) % 3));
    g.surf(L.mat, shadeHex(p.wall, 0.95));
    g.box(f, a, yb, 0, c, y1, dd, (rich && diamond ? 0 : F_FRONT) | SIDES);
    if (rich && diamond) {
      const n = Math.max(1, Math.round((c - a) / 3.2)), cw = (c - a) / n, mid = (yb + y1) / 2;
      for (let j = 0; j < n; j++) {
        const x0 = a + j * cw, x1 = x0 + cw, O = at(f, x0 + cw / 2, mid, dd + 0.28);
        const A = at(f, x0, yb, dd), B = at(f, x1, yb, dd), C = at(f, x1, y1, dd), D = at(f, x0, y1, dd);
        g.color(shadeHex(p.wall, (j + i) % 2 ? 1.06 : 0.92));
        g.face3(A, B, O); g.face3(B, C, O); g.face3(C, D, O); g.face3(D, A, O);
      }
    }
    if (i < nF && c - a > 8 && r.chance(green + 0.15)) {
      const pa = a + (c - a) * r.range(0.03, 0.45), pc = Math.min(c - 0.3, pa + r.range(6, 14));
      if (pc - pa > 2) {
        g.surf('foliage', r.pick(GREENS)); g.box(f, pa, y1, Math.max(0.1, dd - 0.8), pc, y1 + r.range(0.7, 1.2), dd - 0.05, F_FRONT | F_TOP | F_LEFT | F_RIGHT | F_BACK, 0.8);
        g.surf('foliage', '#3d542c');
        for (let q = 0; q < 3; q++) { const x = pa + (pc - pa) * (q / 3), xw = (pc - pa) / 3, dr = bh * r.range(0.2, 0.7); g.quad(at(f, x + xw * 0.2, y1 - dr, dd + 0.43), at(f, x + xw * 0.7, y1 - dr * 0.6, dd + 0.43), at(f, x + xw, y1 + 0.3, dd + 0.1), at(f, x, y1 + 0.3, dd + 0.1)); }
      }
    }
    // vertical sun screen over part of the glazing
    if (rich && i < nF && w > 14 && r.chance(0.35) && y1 < R.H - 3) {
      const sa = s0 + w * r.range(0.05, 0.5), sw = Math.min(w * 0.3, 9);
      g.surf('metal', shadeHex(p.wall, 0.85));
      for (let x = sa; x < sa + sw; x += 0.9) g.box(f, x, y1, 0.1, x + 0.15, Math.min(R.H, y1 + R.fl - bh), 0.7, F_FRONT | F_LEFT | F_RIGHT);
    }
    if (p.glowMode === 'bands') { g.light(p.glow, 1.8); g.rect(f, a, yb - 0.12, c, yb, dd); }
  }
}

const BOARD = ['#8c2f2a', '#2c4a78', '#c9a23a', '#2f6a4c', '#cfcbc0', '#b8642c', '#3a3a3c', '#6a3a6a'];
/** Tenant boards. Names come from the places inside; otherwise abstract panels. */
function boards(k: K, R: Run, s0: number, s1: number) {
  const { g, near } = k, { f, L } = R, r = rngFor(k.seed, R.part.index, R.e.i, Math.round(s0), 3);
  const w = s1 - s0, vh = R.H - R.lo; if (w < 4 || vh < 2.5) return;
  const places = k.tenants;
  const d = near ? 0.62 : 0.3;
  if (L.style === 'strata' || (vh > 9 && r.chance(0.5))) {
    const cols = clamp(Math.floor(w / 8), 1, 4), rows = clamp(Math.floor(vh / (R.fl)), 1, near ? 3 : 1), bw = Math.min(w / cols - 0.8, 7), bh = clamp(R.fl * 0.3, 1.1, 1.8);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (r.chance(0.3)) continue;
      const pick = Math.floor(r.next() * places.length), c = r.pick(BOARD);
      if (!near || k.text <= 0 || !places.length) continue;
      const x = s0 + (i * w) / cols + 0.4, y = R.lo + R.fl * j + R.fl * 0.04, pl = places.splice(pick, 1)[0];
      k.text--;
      g.surf('metal', '#3a3c3e'); g.box(f, x, y, 0, x + bw, y + bh, d, SIDES);
      g.sign(f, x, y, x + bw, y + bh, d, { text: pl, bg: c, fg: luma(c) > 140 ? '#2a2a2a' : '#dcd8cc', glow: 2, boardGlow: 0.7, face: 'condensed' });
    }
    return;
  }
  const n = clamp(Math.floor(w / 9), 1, near ? 3 : 2), bh = Math.min(vh - 1.6, 9), bw = Math.min((w - n) / n, bh * 1.6, 12), y = R.lo + (vh - bh) / 2;
  const x0 = s0 + (w - n * (bw + 0.8)) / 2;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * (bw + 0.8);
    if (near) { g.surf('metal', '#4a4c4e'); g.box(f, x - 0.15, y - 0.15, 0, x + bw + 0.15, y + bh + 0.15, d, SIDES); }
    mediaArt(g, f, x, y, x + bw, y + bh, d, r, 0.4, near && i === 0);
    const t = near && k.text > 1 ? places.splice(0, 1)[0] : undefined;
    if (t) { k.text--; nameSign(g, f, x + bw / 2, y + bh * 0.18, bw * 0.8, Math.min(1.2, bh * 0.2), d + 0.08, t, { fg: '#dcdad4', glow: 2 }); }
  }
}

/** Continuous capping band, cornice and glow lines. */
function eaves(k: K, R: Run) {
  const { g, near } = k, { f, L, e } = R, p = L.p, H = R.H;
  if (p.glowMode === 'edges' || p.glowMode === 'crown') { g.light(p.glow, 2.5); g.rect(f, 0, H - 0.5, e.len, H - 0.2, near ? 1.05 : 0.4); }
  if (!near || !k.bud.can(12, 300)) return;
  if (L.style === 'atrium') { g.surf('metal', p.trim); g.box(f, -0.3, H - 1.1, 0, e.len + 0.3, H + 0.3, 2.2, F_FRONT | F_TOP | F_BOTTOM);  }
  else if (L.style === 'granite') { g.surf(L.mat, p.trim); g.box(f, -0.2, H - 1.2, 0, e.len + 0.2, H, 0.7, F_FRONT | F_TOP | F_BOTTOM); if (R.lo === 0) g.box(f, -0.2, 0, 0, e.len + 0.2, 0.8, 0.6, F_FRONT | F_TOP | F_BOTTOM); }
  else if (L.style === 'strata') { g.surf('concrete', p.trim); g.box(f, 0, H - 1, 0, e.len, H, 0.6, F_FRONT | F_TOP | F_BOTTOM); if (R.lo === 0 && R.part.onGround) { g.surf(L.mat, shadeHex(p.wall, 0.92)); g.box(f, 0, 0, 0, e.len, 0.6, 0.6, F_FRONT | F_TOP | F_BOTTOM); } }
  else if (L.style === 'clad') { g.surf('metal', shadeHex(p.trim, 0.95)); g.box(f, 0, H - 0.5, 0, e.len, H + 0.1, 0.3, F_FRONT | F_TOP | F_BOTTOM); if (R.lo === 0 && R.part.onGround) g.box(f, 0, 0, 0, e.len, 0.6, 0.6, F_FRONT | F_TOP | F_BOTTOM); }
}

/** Clear space in front of an edge before it meets its own footprint or a road. */
function clearance(part: Part, e: Edge, s: number, want: number) {
  let d = want;
  if (e.ctx.roadClass >= 3 && e.ctx.roadClass <= 4) d = Math.min(d, Math.max(1.2, e.ctx.road - 1));
  const ox = e.a[0] + e.t[0] * s, oz = e.a[1] + e.t[1] * s;
  for (const o of part.edges) {
    if (o === e) continue;
    const den = e.n[0] * o.t[1] - e.n[1] * o.t[0]; if (Math.abs(den) < 1e-6) continue;
    const qx = o.a[0] - ox, qz = o.a[1] - oz, t = (qx * o.t[1] - qz * o.t[0]) / den, u = (qx * e.n[1] - qz * e.n[0]) / den;
    if (t > 0.5 && u >= 0 && u <= o.len) d = Math.min(d, t * 0.4);
  }
  return d;
}

/** Main entrance: glazed atrium, optional projecting volume, canopy and name. */
function entrance(k: K, R: Run, s0: number, s1: number, portal: string, alone: boolean, primary = true) {
  const { g, near, ctx } = k, { f, L, e } = R, p = L.p;
  const w = s1 - s0, pw = Math.min(w - (alone ? 0 : 1), 32), a = s0 + (w - pw) / 2, c = a + pw, cx = (a + c) / 2;
  const r = rngFor(k.seed, 12);
  const mode = portal !== 'auto' ? portal : L.style === 'clad' ? (r.chance(0.6) ? 'box' : 'flat') : L.style === 'strata' ? 'none' : 'flat';
  const H = R.H;
  const recess = ctx.plan.recess;
  const depth = clamp(clearance(R.part, e, cx, primary ? knob(p, 'canopy') : Math.min(3.5, knob(p, 'canopy'))), 0, 12);
  const label = p.label && k.labels > 0 && (primary || !k.signN.some((q) => q[0] * e.n[0] + q[1] * e.n[1] > 0.5)) ? p.label : '';
  const rise = mode === 'box' ? Math.min(4, H * 0.25) : 0;
  if (mode === 'none') {
    segment(k, R, label && alone ? 'sign' : 'main', s0, s1, r); if (label && alone) { k.labels--; k.signN.push(e.n); }
  } else if (mode === 'box') {
    // leaning glass volume, wider at the top
    wall(k, R, L.solid, 0, s0, s1);
    const d0 = Math.min(depth, 3.5) * 0.7, d1 = d0 + Math.min(2.5, H * 0.15), top = H + rise, ins = Math.min(2, pw * 0.08);
    const A = at(f, a + ins, 0, d0), B = at(f, c - ins, 0, d0), C = at(f, c, top, d1), D = at(f, a, top, d1);
    const n = Math.max(1, Math.round(pw / 2.5)), U = n * 2.25;
    g.facade(L.lobby);
    g.quad(A, B, C, D, undefined, [0, 0, U, 0, U, top, 0, top]);
    g.quad(at(f, a, 0, 0), A, D, at(f, a, top, -3), undefined, [0, 0, 4.5, 0, 6.75, top, 0, top]);
    g.quad(B, at(f, c, 0, 0), at(f, c, top, -3), C, undefined, [0, 0, 4.5, 0, 6.75, top, 0, top]);
    g.surf('metal', p.trim);
    g.quad(D, C, at(f, c, top, -3), at(f, a, top, -3));
    g.quad(at(f, c, top, -3), at(f, c, H - 1, -3), at(f, a, H - 1, -3), at(f, a, top, -3));
    g.quad(at(f, a, H - 1, 0), at(f, a, top, 0), at(f, a, top, -3), at(f, a, H - 1, -3));
    g.quad(at(f, c, H - 1, -3), at(f, c, top, -3), at(f, c, top, 0), at(f, c, H - 1, 0));
    ceiling(g, f, a + ins, Math.min(0, -recess), c - ins, d0, 0);
    g.quad(at(f, a, -0.02, 0), at(f, c, -0.02, 0), [B[0], B[1] - 0.02, B[2]], [A[0], A[1] - 0.02, A[2]]);
    g.quad(at(f, a, -0.02, -3), at(f, c, -0.02, -3), at(f, c, -0.02, 0), at(f, a, -0.02, 0));
    if (near) {
      g.surf('metal', p.frame);
      const m = Math.min(n, 14);
      for (let i = 1; i < m; i++) { const t = i / m, L0 = lerp3(A, B, t), L1 = lerp3(D, C, t); g.beam(L0, L1, 0.08, 3); }
      g.box(f, a + ins, -0.6, -0.5, c - ins, 0, d0 + 0.1, F_FRONT | F_BOTTOM | F_LEFT | F_RIGHT | F_TOP);
      g.surf('metal', '#9ea2a4');
      if (d0 > 1.2 && recess < 1) for (const x of [a + ins + 1.2, c - ins - 1.2]) { const q = at(f, x, 0, d0 - 0.6); g.cyl(q[0], ctx.b.groundY - 1, q[2], 0.5, f.y - ctx.b.groundY + 1, 10, 0.5, false); }
    }
    if (label) {
      k.labels--; k.signN.push(e.n);
      const sy = top - 1.6 - Math.min(1.5, H * 0.1), sd = d0 + ((d1 - d0) * (sy + 1.5)) / top + 0.25;
      nameSign(g, f, cx, sy, pw - 3, clamp(H * 0.2, 1.6, 3.4), sd, label, { fg: '#dcdad2', face: 'bold' });
    }
    if (depth - d0 < 1.5) return;
  } else {
    wall(k, R, L.style === 'atrium' ? L.glass : L.solid, 0, s0, a); wall(k, R, L.style === 'atrium' ? L.glass : L.solid, 0, c, s1);
    const top = H - (L.style === 'atrium' ? 1.1 : 1);
    wall(k, R, L.lobby, 2.25, a, c, 0, 0, top);
    g.surf(L.mat, p.wall); g.rect(f, a, top, c, H);
    if (near) {
      g.surf(L.mat, p.trim);
      const pd = L.style === 'granite' ? 1.6 : 1.1;
      g.box(f, a - 1.2, 0, 0, a + 0.2, H + 0.6, pd); g.box(f, c - 0.2, 0, 0, c + 1.2, H + 0.6, pd);
            g.box(f, a + 0.2, top - 0.2, 0, c - 0.2, H + 0.6, pd, F_FRONT | F_TOP | F_BOTTOM);
      g.surf('metal', p.frame);
      const m = Math.min(16, Math.round(pw / 2.25));
      if (k.bud.can(m * 6, 300)) for (let i = 1; i < m; i++) { const x = a + (pw * i) / m; g.box(f, x - 0.07, 0, 0, x + 0.07, top, 0.3, F_FRONT | F_LEFT | F_RIGHT); }
      g.surf('metal', shadeHex(p.frame, 0.9));
      for (let y = R.fl; y < top - 1.5; y += R.fl) g.box(f, a, y - 0.2, 0, c, y + 0.2, 0.25, F_FRONT | F_BOTTOM);
    }
    if (label) { k.labels--; k.signN.push(e.n); nameSign(g, f, cx, top - clamp(H * 0.12, 1.3, 3) - 0.4, pw - 2.5, clamp(H * 0.2, 1.5, 3.4), 0.45, label, { fg: '#dcdad2', face: L.style === 'granite' ? 'serif' : 'bold' }); }
  }
  if (depth > 0.8) canopy(k, R, a - 0.5, c + 0.5, depth);
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function canopy(k: K, R: Run, a: number, c: number, d: number) {
  const { g, near, ctx } = k, { f, L } = R, p = L.p, gy = ctx.b.groundY, up = f.y - gy;
  const drop = d >= 7, w = c - a;
  if (drop) { const mid = (a + c) / 2, hw = Math.min(w / 2 + 2, 14); a = mid - hw; c = mid + hw; }
  // storefront signs fill the band under the ground-storey ceiling, so canopies spring from that line
  const y = up > 8 ? 6.8 - up : 0;
  const th = drop ? 1.1 : 0.6, d0 = y < 0 ? -Math.min(ctx.plan.recess, 4) : 0;
  const glassy = (L.style === 'atrium' || L.style === 'clad') && !drop;
  const edge = L.style === 'tropical' || L.style === 'granite' ? p.trim : L.style === 'strata' ? shadeHex(p.wall, 0.95) : '#a9acad';
  g.surf(L.style === 'strata' ? 'concrete' : L.mat === 'granite' || L.style === 'tropical' ? L.mat : 'metal', edge);
  g.box(f, a, y, d0, c, y + th, d, F_FRONT | F_LEFT | F_RIGHT | F_BACK);
  g.surf(glassy ? 'glass' : 'membrane', glassy ? '#6c8188' : '#77787a'); deck(g, f, a, 0, c, d, y + th);
  g.baseSlot = L.lit; g.surf({ mat: L.soffitMat, color: L.soffit, ao: 0.8 }); ceiling(g, f, a, d0, c, d, y, 0.7, 0.9); g.baseSlot = L.main;
  if (near) {
    g.light('#ffe8cc', 2.4);
    const rows = Math.max(1, Math.floor(d / 2.5));
    for (let i = 0; i < rows; i++) { const z = ((i + 0.5) * d) / rows; ceiling(g, f, a + 1, z - 0.12, c - 1, z + 0.12, y - 0.03); }
    if (!drop && y === 0 && L.style !== 'strata') { g.surf('metal', '#6e7274'); const m = Math.max(2, Math.round((c - a) / 6)); for (let i = 0; i <= m; i++) { const x = a + 0.5 + ((c - a - 1) * i) / m; g.beam(at(f, x, y + th, d - 0.3), at(f, x, Math.min(R.H, y + d * 0.6 + 0.8), 0.05), 0.05, 3); } }
  }
  if (drop) {
    g.surf(L.style === 'granite' ? 'granite' : 'metal', L.style === 'granite' ? p.wall : '#9a9d9e');
    for (const x of [a + 1.5, c - 1.5]) {
      if (L.style === 'granite' || !near) g.box(f, x - 0.7, -up - 1, d - 2.4, x + 0.7, y, d - 1, 1 | 2 | 4 | 8);
      else { const q = at(f, x, 0, d - 1.7); g.cyl(q[0], gy - 1, q[2], 0.5, y + up + 1, 10, 0.5, false); }
    }
  }
  if (p.label && drop && L.style !== 'strata') nameSign(g, f, (a + c) / 2, y + th / 2, (c - a) * 0.6, th * 0.75, d + 0.04, p.label, { fg: signInk(L) });
  if (!near) { g.light('#ffd8a8', 1.5); g.rect(f, a, y - 0.2, c, y, d); }
}

function accentLine(k: K, R: Run, a: number, c: number, h: number, d: number) {
  if (R.L.p.glowMode === 'none' || R.e.rank < 0.5) return;
  k.g.light(R.L.p.glow, 1.4); ceiling(k.g, R.f, a + 0.3, d * 0.4, c - 0.3, d * 0.7, h - 0.03);
}

/** Rhythm of shallow blades that keeps clad walls from looking bare. */
function blades(k: K, R: Run, s0: number, s1: number) {
  const { g } = k, p = R.L.p, n = clamp(Math.round((s1 - s0) / 3), 2, 12), w = (s1 - s0) / n;
  g.baseSlot = R.L.solid; g.surf(R.L.mat, shadeHex(p.wall, 0.94));
  for (let i = 0; i < n; i++) { const x = s0 + (i + 0.5) * w; g.box(R.f, x - 0.25, R.lo + 0.8, 0, x + 0.25, R.H - 0.8, 0.35, F_FRONT | F_LEFT | F_RIGHT); }
}

const bandZone = (R: Run): [number, number] => [Math.max(R.lo, R.H * 0.12), Math.max(R.lo, R.H * 0.42)];

/** Continuous skin with one broad glazing band low down, as on 1980s aluminium complexes. */
function runBand(k: K, R: Run) {
  const { g } = k, { f, L, e } = R, [a, c] = bandZone(R);
  wall(k, R, L.solid, 0, 0, e.len, 0, R.lo, a); wall(k, R, L.solid, 0, 0, e.len, 0, c, R.H);
  if (c > a) { g.facade(L.glass); g.rect(f, 0, a, e.len, c, 0, [e.s0, -a]); }
  if (k.near) { g.surf(L.mat, L.p.trim); g.box(f, 0, c, 0, e.len, c + 0.5, 0.4, F_FRONT | F_BOTTOM); }
}

function composed(k: K, R: Run, rank: number) {
  const { g, near } = k, { f, L, e, H } = R, p = L.p, [a, c] = bandZone(R), len = e.len;
  runBand(k, R);
  if (near && k.bud.can(100, 600)) {
    g.surf(L.mat, p.trim); g.box(f, 0, a - 0.4, 0, len, a, 0.5, F_FRONT | F_TOP | F_BOTTOM);
    g.surf('metal', p.frame); for (let x = 3; x < len - 1; x += 4.5) g.box(f, x - 0.08, a, 0, x + 0.08, c, 0.2, F_FRONT | F_LEFT | F_RIGHT);
    g.surf(L.mat, p.wall); for (let x = 18; x < len - 8; x += 27) g.box(f, x - 1.5, a, 0, x + 1.5, c, 0.6, F_FRONT | F_LEFT | F_RIGHT);
  }
  // occasional tall openings in the upper skin
  if (c < H - 8 && knob(p, 'glaze') > 0.2) { const n = Math.floor(len / 50); for (let i = 0; i < n; i++) { const x = ((i + 0.5) * len) / n + (i === Math.floor(n / 2) ? 22 : 0); if (x < len - 8) wall(k, R, L.glass, L.glassBay, x - 6, x + 6, 0.1, H - 7, H - 2); } }
  if (p.label && k.labels > 0 && !k.signN.some((q) => q[0] * e.n[0] + q[1] * e.n[1] > 0.5)) {
    k.labels--; k.signN.push(e.n);
    nameSign(g, f, len / 2, Math.max(c + 3, H - 4.5), Math.min(34, len * 0.6), clamp(H * 0.2, 2.5, 5), 0.15, p.label, { fg: signInk(L), glow: 2.4 });
  }
  if (rank <= 3 && R.part.onGround && R.lo === 0) { const d = clearance(R.part, e, len / 2, Math.max(3, knob(p, 'canopy'))); if (d > 0.8) canopy(k, R, len / 2 - 10, len / 2 + 10, d); }
  eaves(k, R);
}

/** Convention halls: tall piers, alternating clear and screened glazing, overhanging roof frames. */
function screened(k: K, R: Run, hero: boolean) {
  const { g, near } = k, { f, L, e, H, lo } = R, p = L.p, n = Math.max(1, Math.round(e.len / 18)), w = e.len / n;
  const deco = near && k.bud.can(n * 40, 400);
  for (let i = 0; i < n; i++) {
    const s0 = i * w, s1 = s0 + w, scr = (i + e.i) % 5 === 1 || (i + e.i) % 5 === 2;
    if (hero && i === Math.floor(n / 2)) wall(k, R, L.lobby, 2.25, s0, s1, 0, lo, H);
    else wall(k, R, L.glass, L.glassBay, s0, s1, 0, lo, H);
    if (scr) {
      wall(k, R, L.fins, 4.5, s0 + 1.2, s1 - 1.2, deco ? 0.6 : 0.15, Math.max(lo, H * 0.35), H - 1);
      // pale green screen cassettes
      const y0 = Math.max(lo, H * 0.35), rows = near ? 5 : 1, cols = near ? 3 : 1, ch = (H - 1 - y0) / rows, cw = (w - 2.4) / cols;
      for (let j = 0; j < rows * cols; j++) { const cx = s0 + 1.2 + (j % cols) * cw, cy = y0 + Math.floor(j / cols) * ch; if (near && (j * 7 + i) % 5 === 0) continue; g.surf({ mat: 'paint', color: shadeHex(p.accent, 0.92 + ((j * 3) % 4) * 0.06), glow: 0.18 }); g.rect(f, cx + 0.1, cy + 0.1, cx + cw - 0.1, cy + ch - 0.1, deco ? 0.68 : 0.25); }
    }
    g.surf({ mat: 'concrete', color: p.trim, glow: 0.1 });
    const x = clamp(s0, 0.8, e.len - 0.8);
    if (deco) g.box(f, x - 0.8, lo, 0, x + 0.8, H, 1.6, F_FRONT | F_LEFT | F_RIGHT);
    else g.rect(f, x - 0.8, lo, x + 0.8, H, 0.4);
    if (deco) {
      g.surf('metal', p.frame); g.box(f, s0, H * 0.35 - 0.4, 0, s1, H * 0.35, 0.8, F_FRONT | F_TOP | F_BOTTOM);
      // roof frame brackets reaching out over the street
      const o = i % 2 ? 4.5 : 3;
      g.surf({ mat: 'metal', color: p.trim, glow: 0.08 }); g.box(f, s0, H - 0.6, 0, s1, H + 0.4, o, F_FRONT | F_TOP | F_BOTTOM | F_LEFT | F_RIGHT);
      g.beam(at(f, x, H - 4, 1.5), at(f, x, H - 0.6, o - 0.2), 0.18, 3);
      g.light(p.glow, 1.4); ceiling(g, f, s0 + 0.5, o - 0.6, s1 - 0.5, o - 0.3, H - 0.63);
    }
  }
  if (p.label && k.labels > 0 && e.len > 30 && (hero || e.rank > 0.5) && !k.signN.some((q) => q[0] * e.n[0] + q[1] * e.n[1] > 0.5)) {
    k.labels--; k.signN.push(e.n);
    nameSign(g, f, e.len / 2, H - 3.5, Math.min(30, e.len * 0.7), 3.4, 2, p.label, { fg: '#dcdad4', glow: 2.4, bg: near ? undefined : '#3a4a50' });
  }
  if (hero && knob(p, 'canopy') > 0.8) canopy(k, R, e.len / 2 - 12, e.len / 2 + 12, clearance(R.part, e, e.len / 2, knob(p, 'canopy')));
}
