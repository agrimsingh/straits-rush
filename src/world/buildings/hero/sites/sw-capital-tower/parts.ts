// Facade elements shared by the podium and the tower.
import type { HeroSurface, HeroWindow } from '../../api';
import { DN, F, FR, LT, M, RT, UP, art, face } from './kit';
import { floorAt, moduleAt } from './lights';
import type { Mat, Wall } from './kit';

export const BAND = 1.9;
const plain = (t: string): HeroSurface => (t === 'bandP' || t === 'pink' ? M.pink : t === 'grey' ? M.grey : M.white);

/** Paired stone bands over ribbon glazing, the glass set back behind the bands. */
export function ribbons(w: Wall, u0: number, u1: number, y0: number, n: number, band: 'bandW' | 'bandP', o = 0, ends = 0, from = y0) {
  const lod = w.k.lod, y1 = y0 + n * F, col = band === 'bandP' ? '#c49c90' : '#c6c3bd';
  if (lod) {
    // the bands move into the shader; a clipped first floor keeps its own strip
    const skip = from > y0 + 0.1 ? Math.min(n, Math.ceil((from - y0 - 0.1) / F)) : 0, cut = y0 + skip * F;
    if (skip && cut - from > 0.3) {
      const g0 = Math.max(from, cut - F + BAND);
      w.q(plain(band), u0, u1, from, Math.min(g0, cut), o);
      if (g0 < cut) w.desks(u0, u1, g0, cut, o, 'ribbon', floorAt(cut - F));
    }
    if (skip < n) w.farDesks(u0, u1, cut, n - skip, o, 'ribbon', { frame: [0, 0.45], frameColor: col });
    return;
  }
  const rec = lod ? 0.12 : 0.28, side = plain(band);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * F, a = Math.max(y, from), b = y + BAND;
    if (b > a) {
      if (lod || a > y + 0.1) w.box(band, u0, u1, a, b, o - rec, o, FR | DN | ends, 2);
      else {
        w.box(band, u0, u1, y, y + 0.72, o - rec, o + 0.06, FR | UP | DN | ends, 2);
        w.q('bandG', u0, u1, y + 0.72, y + 1.18, o - 0.06, 2);
        w.box(band, u0, u1, y + 1.18, b, o - rec, o + 0.06, FR | UP | DN | ends, 2);
        if (ends & LT) w.e(M.gap, u0, y + 0.72, y + 1.18, o - rec, o - 0.06, -1);
        if (ends & RT) w.e(M.gap, u1, y + 0.72, y + 1.18, o - rec, o - 0.06, 1);
      }
    }
    const g0 = Math.max(b, from);
    if (g0 < y + F) w.desks(u0, u1, g0, y + F, o - rec, 'ribbon', floorAt(y));
  }
  if (!lod) w.h(side, u0, u1, y1, o - rec, o, true);
}

/** Curtain wall split by floor, with a spandrel strip and modelled mullions near the ground. */
export function curtain(w: Wall, u0: number, u1: number, y0: number, n: number, o: number, photo: string, opt: { spand?: number; pitch?: number; fh?: number; win?: (i: number, u: number) => Partial<HeroWindow>; run?: number; bars?: boolean } = {}) {
  const lod = w.k.lod, fh = opt.fh ?? F, sp = opt.spand ?? 1.1, y1 = y0 + n * fh;
  if (!opt.win) {
    if (lod) { w.farDesks(u0, u1, y0, n, o, photo, { fh, frame: [0, +(sp / fh).toFixed(2)], frameColor: '#2c3a48' }); return; }
    for (let i = 0; i < n; i++) {
      const y = y0 + i * fh;
      if (sp > 0) w.q(M.spandrel, u0, u1, y, y + sp, o);
      w.desks(u0, u1, y + sp, y + fh, o, photo, floorAt(y));
      if (opt.bars !== false) w.box(M.mull, u0, u1, y + sp - 0.05, y + sp + 0.05, o, o + 0.1, FR | UP | DN);
    }
    if (opt.bars !== false) mullions(w, u0, u1, y0, y1, o, opt.pitch ?? 1.5);
    return;
  }
  if (lod === 2) { w.cells(u0, u1, y0, y1, o, photo, [6, fh], { frame: [0, sp / fh], frameColor: '#2c3a48', ...(opt.win?.(0, u0) ?? {}) }); return; }
  for (let i = 0; i < n; i++) {
    const y = y0 + i * fh;
    if (sp > 0) w.q(M.spandrel, u0, u1, y, y + sp, o);
    const run = opt.run ?? 6, k = Math.max(1, Math.round((u1 - u0) / (lod ? run * 2 : run))), cw = (u1 - u0) / k;
    for (let j = 0; j < k; j++) { const a = u0 + j * cw; w.pane(a, a + cw, y + sp, y + fh, o, w.room(a + cw / 2, y, photo, opt.win?.(i, a) ?? {})); }
    if (!lod && opt.bars !== false) w.box(M.mull, u0, u1, y + sp - 0.05, y + sp + 0.05, o, o + 0.1, FR | UP | DN);
  }
  if (!lod && opt.bars !== false) mullions(w, u0, u1, y0, y1, o, opt.pitch ?? 1.5);
}
export function mullions(w: Wall, u0: number, u1: number, y0: number, y1: number, o: number, pitch = 1.5, s: HeroSurface = M.fine) {
  if (w.k.lod) return;
  const n = Math.max(1, Math.round((u1 - u0) / pitch));
  for (let i = 1; i < n; i++) { const u = u0 + ((u1 - u0) * i) / n; w.box(s, u - 0.05, u + 0.05, y0, y1, o, o + 0.14, FR | LT | RT); }
}

/** Stone wall with recessed punched windows, each over a dark strip. `wrap` opens a corner window at either end. */
export function punched(w: Wall, u0: number, u1: number, y0: number, n: number, cols: number, o = 0, wrap = 0) {
  const lod = w.k.lod, y1 = y0 + n * F, cw = 1.5;
  const a0 = u0 + (wrap & LT ? cw : 0), a1 = u1 - (wrap & RT ? cw : 0), pitch = (a1 - a0) / cols;
  if (lod) {
    const k = cols + (wrap ? 1 : 0);
    w.farDesks(u0, u1, y0, n, o, 'punch', { cw: (u1 - u0) / k, frame: [0.45, 0.48], frameColor: '#c4c1bb' });
    return;
  }
  const hw = Math.min(1.4, pitch * 0.28), sill = 1.15, head = 3.35, d = lod ? 0 : 0.4;
  const holes: [number, number, number][] = [];
  if (wrap & LT) holes.push([u0, a0, LT]);
  for (let c = 0; c < cols; c++) { const m = a0 + (c + 0.5) * pitch; holes.push([m - hw, m + hw, 0]); }
  if (wrap & RT) holes.push([a1, u1, RT]);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * F, near = !lod && y < 100;
    w.q('white', u0, u1, y, y + sill, o); w.q('white', u0, u1, y + head, y + F, o);
    let u = u0;
    for (const [a, e, open] of holes) {
      w.q('white', u, a, y + sill, y + head, o); u = e;
      const dd = near || lod ? d : 0.25;
      w.pane(a, e, y + sill, y + head, o - dd, w.desk(moduleAt(w.side, floorAt(y), (a + e) / 2), floorAt(y), 'punch'));
      if (!lod) {
        w.rev(M.white, a, e, y + sill, y + head, o - dd, o, (LT | RT | UP | DN) & ~open);
        w.q('bandG', a, e, y + sill - 0.45, y + sill - 0.1, o + 0.03, 2);
      }
    }
    w.q('white', u, u1, y + sill, y + head, o);
  }
}

/** Tall louvres between stone piers. */
export function plant(w: Wall, u0: number, u1: number, y0: number, y1: number, cols: number, o = 0, glow = 0, wall: Mat = 'white') {
  const lod = w.k.lod, pitch = (u1 - u0) / cols, a0 = y0 + 1, a1 = y1 - 1.2;
  if (lod === 2) { w.q('plant', u0, u1, y0, y1, o, 3); return; }
  w.q(wall, u0, u1, y0, a0, o); w.q(wall, u0, u1, a1, y1, o);
  let u = u0;
  for (let c = 0; c < cols; c++) {
    const a = u0 + c * pitch + 0.7, e = u0 + (c + 1) * pitch - 0.7, d = lod ? 0 : 0.5;
    w.q(wall, u, a, a0, a1, o); u = e;
    if (d) w.rev(M.white, a, e, a0, a1, o - d, o);
    w.q('plant', a, e, a0, a1, o - d, 3);
    if (glow) w.graze(a - 0.7, a0 - 0.6, o + 1.2, glow, 9);
  }
  w.q(wall, u, u1, a0, a1, o);
}

/** Projecting slab with a sloped soffit. */
export function ledge(w: Wall, u0: number, u1: number, y: number, d: number, o = 0, s: HeroSurface = M.ledge) {
  const k = w.k, t = 0.32, drop = Math.min(0.8, d * 0.24), t3 = w.f.t;
  if (k.lod === 2) { w.q(s, u0, u1, y - t - drop * 0.5, y, o + d); w.h(M.soffit, u0, u1, y - t - drop * 0.5, o, o + d, true); return; }
  w.q(s, u0, u1, y - t, y, o + d);
  w.h(s, u0, u1, y, o, o + d);
  face(k, M.soffit, [w.p(u0, y - t - drop, o), w.p(u1, y - t - drop, o), w.p(u1, y - t, o + d), w.p(u0, y - t, o + d)], [0, -1, 0]);
  for (const [u, sg] of [[u0, -1], [u1, 1]]) face(k, s, [w.p(u, y - t - drop, o), w.p(u, y - t, o + d), w.p(u, y, o + d), w.p(u, y, o)], [t3[0] * sg, 0, t3[1] * sg]);
}

export const COURSE = 2.7;
/** Height where the coursing starts; below it the granite is plain pink. */
export const PLINTH = 3 * F - (F - COURSE);
/** Alternating pink and dark granite courses over a box. */
export function coursed(w: Wall, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, sides = FR | LT | RT | UP) {
  if (w.k.lod === 2) {
    w.box(M.pink, u0, u1, y0, Math.max(y0, PLINTH), d0, d1, sides & ~UP);
    w.box('farCourse', u0, u1, Math.max(y0, PLINTH), y1, d0, d1, sides & ~UP); if (sides & UP) w.h(M.roof, u0, u1, y1, d0, d1); return;
  }
  const seg = (t: string, a: number, b: number) => {
    if (b - a <= 0.01) return;
    if (t === 'dark' && !w.k.lod) {
      // dark courses sit slightly back from the pink
      const r = 0.07;
      w.box(t, u0 + (sides & LT ? r : 0), u1 - (sides & RT ? r : 0), a, b, d0, d1 - r, sides & ~UP, 2);
      if (a > y0) w.h(M.pink, u0, u1, a, d1 - r, d1);
      if (b < y1) w.h(M.pink, u0, u1, b, d1 - r, d1, true);
    } else w.box(t, u0, u1, a, b, d0, d1, sides & ~UP, t === 'dark' ? 2 : 0);
  };
  seg('pink', y0, Math.min(y1, PLINTH));
  seg('dark', Math.max(y0, PLINTH), Math.min(y1, 3 * F));
  for (let i = Math.max(3, Math.floor(y0 / F)); i * F < y1; i++) {
    const a = Math.max(y0, i * F), m = Math.min(y1, i * F + COURSE), e = Math.min(y1, (i + 1) * F);
    seg('pink', a, m); seg('dark', Math.max(a, m), e);
  }
  if (sides & UP) w.h(M.roof, u0, u1, y1, d0, d1);
}

/** Square pink inset in a thin frame, standing between recessed louvres. */
export function insetBay(w: Wall, u0: number, u1: number, y0: number, y1: number, o = 0) {
  const lod = w.k.lod, m = (u0 + u1) / 2, h = Math.min((y1 - y0) * 0.53, (u1 - u0) * 0.32), d = lod ? 0 : 0.3;
  if (d) w.rev(M.grey, u0, u1, y0, y1, o - d, o);
  for (const [a, e] of [[u0, m - h], [m + h, u1]]) w.q('louvre', a, e, y0, y1, o - d, lod ? 3 : 0);
  if (lod) { w.q(art('inset'), m - h, m + h, y0, y1, o + 0.04); return; }
  w.box(M.sill, m - h, m + h, y0, y1, o - d, o + 0.04, LT | RT);
  w.q(art('inset'), m - h, m + h, y0, y1, o + 0.04);
  // frame lip, sill and the small tab under the panel
  const t = 0.07;
  w.box(M.sill, m - h, m + h, y1 - t, y1, o + 0.04, o + 0.09, FR | DN); w.box(M.sill, m - h, m + h, y0, y0 + t, o + 0.04, o + 0.09, FR | UP);
  w.box(M.sill, m - h, m - h + t, y0, y1, o + 0.04, o + 0.09, FR | RT); w.box(M.sill, m + h - t, m + h, y0, y1, o + 0.04, o + 0.09, FR | LT);
  w.box(M.grey, u0 - 0.05, u1 + 0.05, y0 - 0.12, y0, o, o + 0.1, FR | UP | DN);
  w.box(M.red, m - 0.14, m + 0.14, y0 - 0.32, y0, o, o + 0.14, FR | LT | RT | DN);
}
