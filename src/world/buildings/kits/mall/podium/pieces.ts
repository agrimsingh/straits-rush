// Reusable podium pieces: cladding bands, columns, canopies, entrances and boards.
import { bevelBox, louvres, revealBox, trimBox } from '../../../core/detail';
import { clamp, mixHex, shadeHex } from '../../../core/geom';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at } from '../../../core/sink';
import type { FontFace, Frame } from '../../../core/sink';
import type { Material, Vec2, Vec3 } from '../../../core/types';
import { pickRoom } from '../../../rooms/catalog';
import { ceiling, deck, luma, mediaArt, rngFor } from '../util';
import { FACE3, LIP, SHELL5, col, glassSlot, glazing, ledge, paint, roomPanes, roomSlot, solidSlot, windowSlot } from './pen';
import type { Pen } from './pen';
import { cornice, dressOpening, joinery, lip, pier, plates, ribs, shaded } from './relief';
import type { Board, Canopy, Cladding, Col, Column, Entrance, Glazing, Layer } from './types';

const POST = F_FRONT | F_BACK | F_LEFT | F_RIGHT;
const never = (x: never): never => { throw new Error(`unknown podium piece ${String(x)}`); };

/** A stretch of wall being dressed. `lo` hides what a neighbour covers. */
export interface Wall { f: Frame; s0: number; s1: number; lo: number; hi: number; u: number; fine: boolean; recess: number }

const depthOf = (L: Layer) => L.kind === 'bays' ? L.depth ?? 0.6 : L.kind === 'gallery' ? L.depth ?? 1.6 : L.kind === 'fins' ? L.depth ?? 0.9 : L.kind === 'ribbon' ? L.depth ?? 0.55 : 0;

function solid(k: Pen, W: Wall, slot: number, s0: number, h0: number, s1: number, h1: number, d = 0, shade = false) {
  h0 = Math.max(h0, W.lo); h1 = Math.min(h1, W.hi);
  if (s1 - s0 < 0.02 || h1 - h0 < 0.02) return;
  k.g.facade(slot);
  if (shade && W.fine) shaded(k, W.f, s0, h0, s1, h1, d, [W.u, 0]);
  else k.g.rect(W.f, s0, h0, s1, h1, d, [W.u, 0]);
}
function glazed(k: Pen, W: Wall, z: Glazing | undefined, s0: number, h0: number, s1: number, h1: number, d: number, base: number, ao = 1) {
  const a = Math.max(h0, W.lo), b = Math.min(h1, W.hi);
  if (s1 - s0 < 0.05 || b - a < 0.05) return;
  k.g.facadeRect(W.f, glassSlot(k, z), glazing(k, z).bay ?? 3, s0, a, s1, b, d, base, ao, ao * 0.85);
}
/** Close the sides of a face that stands proud of the wall line. */
function cheeks(k: Pen, W: Wall, s0: number, h0: number, s1: number, h1: number, d: number, c?: Col, mat?: Material) {
  if (d < 0.05 || !k.near) return;
  paint(k, c, mat); k.g.box(W.f, s0, h0, 0, s1, h1, d, F_LEFT | F_RIGHT | F_TOP | F_BOTTOM, 0.6);
}

function mullions(k: Pen, W: Wall, s0: number, h0: number, s1: number, h1: number, d: number, step: number, z?: Glazing, p = 0.25) {
  const n = Math.round((s1 - s0) / step);
  if (n < 2 || !W.fine || !k.bud.can(n * 6, 600)) return;
  k.g.surf({ mat: 'metal', color: col(k, glazing(k, z).frame, 'frame'), rough: -0.2 });
  for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; trimBox(k.g, W.f, x - 0.08, h0, d, x + 0.08, h1, d + p, FACE3, 0.6); }
}

/** Projecting slab edges at each storey of continuous glazing. */
function storeyLedges(k: Pen, W: Wall, z: Glazing | undefined, s0: number, h0: number, s1: number, h1: number, d: number, base: number, out: number) {
  const fl = glazing(k, z).floor ?? 4.2;
  if (out <= 0 || !W.fine || !k.bud.can(((h1 - h0) / fl) * 6, 800)) return;
  ledge(k);
  for (let y = base + fl; y < h1 - 1; y += fl) if (y > h0 + 0.5) lip(k, W.f, s0, s1, y - 0.15, d, out, 0.3);
}

/** Draw one cladding band across a wall. */
export function layer(k: Pen, W: Wall, L: Layer) {
  const { g } = k, f = W.f, h0 = Math.max(L.h0, W.lo), h1 = Math.min(L.h1 ?? W.hi, W.hi), d = L.out ?? 0;
  if (h1 - h0 < 0.05) return;
  const len = W.s1 - W.s0, m = Math.min(L.margin ?? 0, len * 0.2), a = W.s0 + m, c = W.s1 - m;
  const wall = () => solidSlot(k, L.col, L.mat);
  const margins = (o = d) => { if (m > 0) { solid(k, W, wall(), W.s0, h0, a, h1, o); solid(k, W, wall(), c, h0, W.s1, h1, o); } };
  const frameC = col(k, glazing(k, L.glaze).frame, 'frame');
  switch (L.kind) {
    case 'solid': {
      const pw = L.plates ?? (h1 - h0 >= 1.2 ? Math.max(2.4, (k.P.finish.panel?.[0] ?? 3) * 1.5) : 0);
      if (W.fine && pw > 0 && len > 3 && k.bud.can((len / pw) * Math.max(1, (h1 - h0) / 2.4) * 8, 2500)) {
        // a darker backing shows through the gaps between raised panels
        solid(k, W, solidSlot(k, shadeHex(col(k, L.col), 0.6), L.mat), W.s0, h0, W.s1, h1, d);
        plates(k, f, W.s0, h0, W.s1, h1, d, pw, L.col, L.mat);
      } else solid(k, W, wall(), W.s0, h0, W.s1, h1, d, true);
      cheeks(k, W, W.s0, h0, W.s1, h1, d, L.col, L.mat);
      if (W.fine && L.hood) { ledge(k); lip(k, f, W.s0, W.s1, h1 - 0.25, d, L.hood + 0.1, 0.25); }
      return;
    }
    case 'louvre': {
      margins();
      if (!W.fine || !k.bud.can((h1 - h0) * 8, 800)) { g.surf('louvre', col(k, L.col, 'frame')); g.rect(f, a, h0, c, h1, d, [W.u, 0]); return; }
      g.surf({ mat: 'metal', color: '#26282a', ao: 0.6 }); g.rect(f, a, h0, c, h1, d);
      g.surf({ mat: 'metal', color: col(k, L.col, 'frame') }); louvres(g, f, { s0: a, h0, s1: c, h1 }, d + 0.35, 0.45, 0.3, false, true);
      for (let x = a; x <= c + 0.01; x += (c - a) / Math.max(1, Math.round((c - a) / 4))) trimBox(g, f, x - 0.1, h0, d, x + 0.1, h1, d + 0.45, FACE3);
      return;
    }
    case 'curtain': {
      glazed(k, W, L.glaze, a, h0, c, h1, d, L.h0); margins();
      mullions(k, W, a, h0, c, h1, d, L.mullion ?? glazing(k, L.glaze).bay ?? 3, L.glaze, 0.3);
      storeyLedges(k, W, L.glaze, a, h0, c, h1, d, L.h0, L.hood ?? 0.4);
      return;
    }
    case 'ribbon': {
      const dep = W.fine ? depthOf(L) : 0, face = d + dep;
      margins(face);
      if (dep > 0) {
        if (m > 0) { paint(k, L.col, L.mat); g.box(f, W.s0, h0, 0, a, h1, face, F_RIGHT | F_LEFT, 0.6); g.box(f, c, h0, 0, W.s1, h1, face, F_LEFT | F_RIGHT, 0.6); }
        paint(k, shadeHex(col(k, L.col), 0.85), L.mat); revealBox(g, f, { s0: a, h0, s1: c, h1 }, dep, { d: face, left: false, right: false, ao: 0.5 });
        if (L.glaze?.floor) glazed(k, W, L.glaze, a, h0, c, h1, d, L.h0, 0.8);
        else g.pane(f, windowSlot(k, L.glaze), a, h0, c, h1, d);
        joinery(k, f, a, h0, c, h1, d, frameC, L.mullion ?? 2.4, h1 - h0 > 3.2 ? 2.4 : 0);
        ledge(k);
        lip(k, f, a, c, h0 - 0.22, face, 0.3, 0.24);
        const hood = L.hood ?? 0.55;
        if (hood > 0) lip(k, f, a - Math.min(m, 0.3), c + Math.min(m, 0.3), h1, face, hood, 0.24, true);
      } else glazed(k, W, { floor: Math.max(2.4, h1 - L.h0), ...L.glaze }, a, h0, c, h1, d, L.h0);
      return;
    }
    case 'fins': {
      glazed(k, W, L.glaze, a, h0, c, h1, d, L.h0, W.fine ? 0.85 : 1); margins();
      const pitch = L.pitch ?? 2, w = L.w ?? 0.7, dep = depthOf(L);
      let n = Math.max(1, Math.round((c - a) / pitch));
      const model = W.fine && k.bud.can(n * 8, 500);
      if (!k.near) n = Math.max(1, Math.round(n / 3));
      const st = (c - a) / n, ww = k.near ? w : w * 2.6;
      if (model) storeyLedges(k, W, L.glaze, a, h0, c, h1, d, L.h0, L.hood ?? dep * 0.45);
      const base = col(k, L.col), side = shadeHex(base, 0.82);
      paint(k, L.col, L.mat ?? 'metal');
      for (let i = 0; i < n; i++) {
        const x = a + (i + 0.5) * st;
        if (!model) { g.rect(f, x - ww / 2, h0, x + ww / 2, h1, d + 0.15); continue; }
        // every fourth fin runs deeper, giving the run a larger rhythm
        const o = d + (i % 4 === 0 ? dep * 1.3 : dep);
        g.color(side); trimBox(g, f, x - ww / 2, h0, d, x + ww / 2, h1, o, F_LEFT | F_RIGHT | F_BOTTOM, 0.5);
        g.color(base); g.rect(f, x - ww / 2, h0, x + ww / 2, h1, o);
      }
      return;
    }
    case 'checker': {
      solid(k, W, wall(), W.s0, h0, W.s1, h1, d, true);
      if (!k.near) return;
      cheeks(k, W, W.s0, h0, W.s1, h1, d, L.col, L.mat);
      const [cw, ch] = k.P.finish.panel ?? [1.5, 1.5], nx = Math.max(1, Math.round(len / cw)), ny = Math.max(1, Math.round((h1 - h0) / ch));
      if (!k.bud.can(nx * ny * 3, 800)) return;
      const r = rngFor(k.ctx.b.seed, Math.round(W.u + W.s0), Math.round(h0));
      paint(k, L.col2 ?? 'alt', L.mat);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if ((i + j) % 2 ? !r.chance(0.55) : !r.chance(0.12)) continue;
        trimBox(g, f, W.s0 + (i * len) / nx + 0.04, h0 + (j * (h1 - h0)) / ny + 0.04, d, W.s0 + ((i + 1) * len) / nx - 0.04, h0 + ((j + 1) * (h1 - h0)) / ny - 0.04, d + r.range(0.08, 0.2), FACE3 | F_BOTTOM, 0.6);
      }
      return;
    }
    case 'gallery':
    case 'bays': {
      const slot = wall(), pitch = L.pitch ?? 6, n = Math.max(1, Math.round((c - a) / pitch)), st = (c - a) / n;
      // short facets of a curve keep the same glazed share
      const w = Math.min(st < pitch * 0.8 ? (st * (L.w ?? st * 0.6)) / pitch : L.w ?? st * 0.6, st - 0.3);
      if (w < 0.6 || c - a < 1.5) { solid(k, W, slot, W.s0, h0, W.s1, h1, d); return; }
      const [w0, w1] = L.win ?? [0, (L.h1 ?? W.hi) - L.h0];
      if (!k.near && L.storey && (L.h1 ?? W.hi) - L.h0 > L.storey * 1.5) {
        // many rows collapse into one patterned facade
        const share = Math.round(clamp(w / st, 0.2, 0.95) * 10) / 10, z = glazing(k, L.glaze), fl = Math.round(L.storey * 10) / 10;
        const fs = k.ctx.spec(k.p, { pattern: 'grid', mat: L.mat ?? k.P.finish.mat, wall: col(k, L.col), trim: col(k, L.col), bay: Math.round(pitch), floor: fl, win: [share, Math.min(0.9, (w1 - w0) / L.storey)], sill: Math.min(0.5, w0 / L.storey), recess: 0.2, split: [2, 1], group: 1, glass: col(k, z.col, 'glass'), interior: z.interior ?? 'office', lit: z.lit ?? 0.5, glowMode: 'none' });
        margins(); g.facadeRect(f, fs, Math.round(pitch), a, h0, c, h1, d, L.h0); return;
      }
      const gal = L.kind === 'gallery', dep = W.fine ? depthOf(L) : 0;
      // modelled reveals push the solid face outward so the glazing never sinks behind the wall line
      const face = d + dep, back = d + (dep ? 0 : 0.06);
      const rows: [number, number][] = [];
      for (let y = L.h0; y < h1 - 0.5; y += L.storey ?? 1e4) {
        const y0 = Math.max(y + w0, h0), y1 = Math.min(y + w1, h1);
        if (y1 - y0 > 0.5) rows.push([y0, y1]);
      }
      const model = dep > 0 && k.bud.can(rows.length * n * 14, 500);
      const fd = model ? face : d, bd = model ? d : back;
      if (!model) solid(k, W, slot, W.s0, h0, W.s1, h1, d);
      else {
        solid(k, W, slot, W.s0, h0, a, h1, fd); solid(k, W, slot, c, h0, W.s1, h1, fd);
        cheeks(k, W, W.s0, h0, W.s1, h1, fd, L.col, L.mat);
      }
      const tall = !L.storey && w1 - w0 > 7;
      const ws = tall || gal ? 0 : windowSlot(k, L.glaze);
      const z = glazing(k, L.glaze), hood = L.hood ?? (gal ? 0.3 : 0.45);
      const sur = L.surround ?? (st - w > 2.4 && !gal ? [0.35, 0.22] as [number, number] : undefined);
      for (let i = 0; i < n; i++) {
        const x0 = a + i * st, o0 = x0 + (st - w) / 2, o1 = o0 + w;
        if (model) { solid(k, W, slot, x0, h0, o0, h1, fd); solid(k, W, slot, o1, h0, x0 + st, h1, fd); }
        let y = h0;
        for (let j = 0; j < rows.length; j++) {
          const [y0, y1] = rows[j];
          if (model) {
            solid(k, W, slot, o0, y, o1, y0, fd, true);
            paint(k, shadeHex(col(k, L.col), 0.85), L.mat); revealBox(g, f, { s0: o0, h0: y0, s1: o1, h1: y1 }, dep, { d: fd, ao: 0.5 });
          }
          y = y1;
          if (gal) {
            g.surf({ mat: 'concrete', color: '#2c2d2e', ao: 0.7 }); g.rect(f, o0, y0, o1, y1, bd);
            if (model) {
              g.light('#e8ecf0', 0.8); g.rect(f, o0 + w * 0.3, y1 - 0.5, o1 - w * 0.3, y1 - 0.38, bd + 0.05);
              g.surf('metal', '#6a6c6e'); trimBox(g, f, o0, y0 + 0.5, fd - 0.3, o1, y0 + 0.6, fd - 0.2, LIP);
            }
          } else if (tall) {
            glazed(k, W, { bay: w, split: [1, 2], ...L.glaze }, o0, y0, o1, y1, bd, L.h0 + w0, model ? 0.85 : 1);
            if (model) {
              joinery(k, f, o0, y0, o1, y1, bd, frameC, L.mullion ?? Math.max(1.6, w / (z.split?.[0] ?? 2)), z.floor ?? 4.2, 0.2);
              storeyLedges(k, W, L.glaze, o0, y0, o1, y1, bd, L.h0 + w0, dep * 0.7);
            }
          } else {
            const framed = model && joinery(k, f, o0, y0, o1, y1, bd, frameC, L.mullion ?? clamp(w / (z.split?.[0] ?? 2), 1.4, 3), y1 - y0 > 3.6 ? 2.6 : 0);
            g.pane(f, ws, o0, y0, o1, y1, bd, { seed: i * 53 + j * 17 + Math.round(W.u), bars: !framed });
          }
          if (model) dressOpening(k, f, o0, y0, o1, y1, fd, hood, true, sur);
        }
        if (model) solid(k, W, slot, o0, y, o1, h1, fd, true);
      }
      return;
    }
    default: return never(L.kind);
  }
}

/** How far the solid face of a cladding stands out, so attachments clear it. */
export function proud(C: Cladding): number {
  let o = 0;
  for (const L of C.layers) o = Math.max(o, (L.out ?? 0) + depthOf(L));
  return o;
}

export function cladding(k: Pen, W: Wall, C: Cladding) {
  const { g } = k, f = W.f, face = proud(C);
  for (const L of C.layers) layer(k, W, L);
  const P = C.piers;
  if (P) {
    const len = W.s1 - W.s0, n = Math.max(1, Math.round(len / P.pitch)), h0 = Math.max(P.h0, W.lo), h1 = Math.min(P.h1 ?? W.hi, W.hi);
    const model = k.near && k.bud.can(n * 50, 300), out = Math.max(P.out, face + 0.4);
    if (k.near && h1 > h0 && len > P.pitch * 0.5) for (let i = 0; i <= n; i++) {
      if (i === n && (W.s1 < f.len - 0.1 || f.len < P.pitch * 1.5)) continue;
      const x = clamp(W.s0 + (i * len) / n, P.w / 2, f.len - P.w / 2);
      if (model) pier(k, f, x, P.w, h0, h1, 0, out, P.col, P.mat, P.glow ?? 0);
      else { paint(k, P.col ?? 'trim', P.mat, P.glow ?? 0); g.rect(f, x - P.w / 2, h0, x + P.w / 2, h1, out); }
      if (P.stripe) {
        const z = out + 0.14, y0 = model && h1 - h0 >= 5 ? h0 + 0.6 : h0, y1 = model && h1 - h0 >= 5 ? h1 - 0.7 : h1;
        g.surf({ mat: 'metal', scan: 'bronze', color: col(k, P.stripe), glow: P.glow ? 0.7 : 0.1 });
        trimBox(g, f, x - P.w * 0.14, y0, out, x + P.w * 0.14, y1, z, FACE3);
        if (model && P.glow) { g.light('#ffc860', 1.6); g.rect(f, x - P.w * 0.3, y0 + 0.3, x - P.w * 0.24, y1 - 0.3, out + 0.02); g.rect(f, x + P.w * 0.24, y0 + 0.3, x + P.w * 0.3, y1 - 0.3, out + 0.02); }
      }
    }
  }
  if (!k.near) return;
  let crowned = false;
  for (const q of C.courses ?? []) {
    if (q.h < W.lo || q.h > W.hi) continue;
    if (q.h > W.hi - 3) crowned = true;
    paint(k, q.col ?? 'trim', q.mat);
    const th = Math.min(q.th, W.hi + 0.3 - q.h);
    if (W.fine) cornice(k, f, W.s0, W.s1, q.h, Math.max(th, 0.5), Math.max(q.out, face + 0.45), face);
    else g.box(f, W.s0, q.h, 0, W.s1, q.h + th, q.out, LIP | F_LEFT | F_RIGHT);
  }
  // carry the proud face up past the roof edge and cap it
  const cap = C.coping ?? 0.5;
  if (cap > 0 && W.hi >= k.top - 0.01 && W.s1 - W.s0 > 1.5) {
    const o = Math.max(face, 0.2) + cap;
    if (!crowned) { ledge(k); lip(k, f, W.s0, W.s1, W.hi - 0.45, 0, o, 0.45, true); }
    paint(k, 'trim'); g.box(f, W.s0, W.hi, -0.3, W.s1, W.hi + 1.15, Math.max(face, 0.2), FACE3 | F_TOP, 0.8);
    ledge(k); g.box(f, W.s0, W.hi + 1.15, -0.4, W.s1, W.hi + 1.35, Math.max(face, 0.2) + 0.15, SHELL5);
  }
}

/** Free-standing column from h0 to h1. */
export function column(k: Pen, f: Frame, s: number, d: number, h0: number, h1: number, C: Column) {
  const { g } = k, r = C.w / 2, q = at(f, s, 0, d), y = f.y + h0, h = h1 - h0;
  paint(k, C.col ?? 'pier', C.mat);
  if (!k.near) { g.box(f, s - r, h0, d - r, s + r, h1, d + r, FACE3); return; }
  switch (C.kind) {
    case 'square':
      bevelBox(g, f, s - r, h0, d - r, s + r, h1, d + r, { bevel: Math.min(0.1, r * 0.2), faces: POST, aoIn: 0.8 });
      // stone plinth and a capital under the beam
      g.surf({ mat: 'granite', scan: 'granite-polished', color: shadeHex(col(k, C.col, 'pier'), 0.55) });
      g.box(f, s - r - 0.08, h0, d - r - 0.08, s + r + 0.08, Math.max(h0, 0) + 0.7, d + r + 0.08, POST | F_TOP, 0.8);
      ledge(k); g.box(f, s - r - 0.12, h1 - 0.9, d - r - 0.12, s + r + 0.12, h1, d + r + 0.12, POST | F_BOTTOM, 0.7);
      return;
    case 'round':
      g.cyl(q[0], y, q[2], r, h, k.rich ? 14 : 10, r, false);
      g.surf({ mat: 'metal', scan: 'steel-dark', color: '#4a4c4e' });
      g.cyl(q[0], y, q[2], r * 1.15, Math.max(h0, 0) - h0 + 0.5, 10, r * 1.15, true);
      g.cyl(q[0], f.y + h1 - 0.8, q[2], r, 0.8, 10, r * 1.6, false);
      return;
    case 'fluted': {
      const cap = Math.min(1.1, h * 0.08), base = Math.min(0.8, h * 0.06), foot = 0.15;
      g.box(f, s - r * 1.25, h0, d - r * 1.25, s + r * 1.25, foot + base, d + r * 1.25, POST | F_TOP, 1);
      const y0 = f.y + foot + base, hh = h1 - foot - base - cap;
      g.cyl(q[0], y0, q[2], r * 1.12, 0.35, 12, r * 1.02, false);
      // flutes as alternating facets
      const n = k.rich ? 32 : 24, c0 = col(k, C.col, 'pier'), c1 = shadeHex(c0, 0.88);
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * 6.2832, a1 = ((i + 1) / n) * 6.2832, rr = i % 2 ? r * 0.94 : r;
        g.color(i % 2 ? c1 : c0);
        const P = (an: number, yy: number, sc: number): Vec3 => [q[0] + Math.cos(an) * rr * sc, yy, q[2] - Math.sin(an) * rr * sc];
        g.quad(P(a0, y0 + 0.35, 1), P(a1, y0 + 0.35, 1), P(a1, y0 + hh, 0.9), P(a0, y0 + hh, 0.9), [1, 1, 0.7, 0.7]);
      }
      g.color(c0);
      g.cyl(q[0], y0 + hh, q[2], r * 0.92, cap * 0.65, 12, r * 1.35, false);
      g.box(f, s - r * 1.4, h1 - cap * 0.35, d - r * 1.4, s + r * 1.4, h1, d + r * 1.4, POST | F_BOTTOM, 1);
      return;
    }
    default: return never(C.kind);
  }
}

function soffit(k: Pen, C: Canopy) {
  const base = k.g.baseSlot;
  k.g.baseSlot = k.ctx.spec(k.p, { pattern: 'blank', glowMode: 'soffit', glow: '#c8a888' });
  k.g.surf({ mat: C.soffitMat ?? 'metal', color: col(k, C.soffit ?? '#a4a4a0'), ao: 0.75 });
  return () => { k.g.baseSlot = base; };
}

/** Extrude a side profile [[out, up]...] along the wall. Points run counter-clockwise seen from the right end. */
function profile(k: Pen, f: Frame, s0: number, s1: number, pts: Vec2[], caps = true) {
  const { g } = k;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    g.quad(at(f, s0, a[1], a[0]), at(f, s1, a[1], a[0]), at(f, s1, b[1], b[0]), at(f, s0, b[1], b[0]));
  }
  if (!caps) return;
  // end caps in frames turned a quarter turn
  const R = (s: number, dir: number): Frame => { const o = at(f, s, 0, 0); return { x: o[0], y: f.y, z: o[2], tx: -f.nx * dir, tz: -f.nz * dir, nx: f.tx * dir, nz: f.tz * dir, len: 1 }; };
  g.shape(R(s1, 1), pts.map(([d, h]) => [-d, h] as Vec2)); g.shape(R(s0, -1), pts);
}

function downlights(k: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number) {
  if (!k.near) { k.g.light('#ffd8a8', 1.2); k.g.rect(f, s0, h - 0.15, s1, h, d1); return; }
  k.g.light('#ffe6c4', 2.2);
  const rows = clamp(Math.round((d1 - d0) / 3), 1, 3);
  for (let i = 0; i < rows; i++) { const z = d0 + ((i + 0.5) * (d1 - d0)) / rows; ceiling(k.g, f, s0 + 0.6, z - 0.1, s1 - 0.6, z + 0.1, h - 0.03); }
}

/** Canopy over [s0, s1]. `back` is the depth of the glazing line behind it. */
export function canopy(k: Pen, f: Frame, s0: number, s1: number, C: Canopy, back = 0) {
  const { g, near } = k, d0 = -(C.back ?? back), d1 = C.depth, h = C.h, th = C.th ?? 0.5, w = s1 - s0;
  if (w < 1 || d1 - d0 < 0.5) return;
  const edge = () => paint(k, C.col ?? '#a8abac', C.mat ?? 'metal');
  switch (C.kind) {
    case 'slab': {
      if (!near) { edge(); g.box(f, s0, h, d0, s1, h + th, d1, FACE3 | F_TOP); const done = soffit(k, C); ceiling(g, f, s0, d0, s1, d1, h, 0.75, 0.95); done(); downlights(k, f, s0, s1, d0, d1, h); break; }
      // a fascia hung around a raised, ribbed soffit, with a drip edge on top
      const T = Math.max(th, 0.5), rim = Math.min(0.4, (d1 - d0) * 0.2), up = h + Math.min(0.4, T * 0.6), e = col(k, C.col ?? '#a8abac');
      edge(); bevelBox(g, f, s0, h, d0, s1, h + T, d1, { bevel: 0.06, faces: FACE3 | F_TOP });
      g.box(f, s0, h, d1 - rim, s1, up, d1, F_BACK | F_BOTTOM, 0.6);
      g.box(f, s0, h, d0, s0 + rim, up, d1 - rim, F_RIGHT | F_BOTTOM, 0.6); g.box(f, s1 - rim, h, d0, s1, up, d1 - rim, F_LEFT | F_BOTTOM, 0.6);
      g.surf({ mat: 'metal', scan: 'steel-dark', color: shadeHex(e, 0.5) });
      g.box(f, s0 - 0.08, h + T - 0.12, d0, s1 + 0.08, h + T + 0.06, d1 + 0.12, SHELL5);
      const done = soffit(k, C); ceiling(g, f, s0 + rim, d0, s1 - rim, d1 - rim, up, 0.5, 0.85);
      g.color(shadeHex(col(k, C.soffit ?? '#a4a4a0'), 0.8)); ribs(k, f, s0 + rim, s1 - rim, d0, d1 - rim, up, C.ribs ?? 2.4, up - h - 0.05, 0.22); done();
      downlights(k, f, s0, s1, d0, d1 - rim, up);
      break;
    }
    case 'glass': {
      const t = clamp(th, 0.3, 0.45);
      edge(); g.box(f, s0, h, d1 - 0.25, s1, h + t, d1, SHELL5 | F_BACK);
      if (near) { g.box(f, s0, h, d0, s1, h + t, d0 + 0.25, F_FRONT | F_BOTTOM); for (const x of [s0, s1 - 0.2]) g.box(f, x, h, d0, x + 0.2, h + t, d1 - 0.25, F_LEFT | F_RIGHT | F_BOTTOM | F_TOP); }
      g.surf({ mat: 'glass', color: mixHex(k.pal.glass, '#9fb4b8', 0.5), rough: 0.2 });
      deck(g, f, s0, d0, s1, d1 - 0.2, h + t * 0.6); ceiling(g, f, s0, d0, s1, d1 - 0.2, h + t * 0.4, 0.8, 0.95);
      if (near) {
        edge(); const n = Math.max(1, Math.round(w / (C.ribs ?? 1.8)));
        for (let i = 1; i < n; i++) { const x = s0 + (i * w) / n; g.box(f, x - 0.08, h - 0.15, d0, x + 0.08, h + t, d1 - 0.25, F_LEFT | F_RIGHT | F_BOTTOM | F_TOP); }
        g.box(f, s0, h, (d0 + d1) / 2 - 0.06, s1, h + t * 0.5, (d0 + d1) / 2 + 0.06, F_FRONT | F_BACK | F_BOTTOM);
        const m = Math.max(1, Math.round(w / 5));
        for (let i = 0; i <= m; i++) { const x = s0 + 0.3 + ((w - 0.6) * i) / m; g.beam(at(f, x, h + t, d1 - 0.3), at(f, x, h + t + Math.min(2.6, d1 * 0.8), 0), 0.06, 4); g.box(f, x - 0.2, h + t + Math.min(2.6, d1 * 0.8) - 0.25, 0, x + 0.2, h + t + Math.min(2.6, d1 * 0.8) + 0.25, 0.2, SHELL5); }
        g.light('#ffe6c4', 1.8); ceiling(g, f, s0 + 0.4, d1 - 0.5, s1 - 0.4, d1 - 0.35, h + 0.02);
      }
      break;
    }
    case 'barrel': {
      // a rolled metal nose over a flat soffit
      const H = C.th ?? 3, n = near ? 8 : 3, r = Math.min(H / 2, (d1 - d0) * 0.6), pts: Vec2[] = [[d0, h]];
      for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; pts.push([d1 - r + Math.cos(a) * r, h + H / 2 + Math.sin(a) * (H / 2)]); }
      pts.push([d0, h + H]);
      g.surf({ mat: 'metal', color: col(k, C.col ?? '#b4b6b8'), scan: 'steel-brushed', rough: -0.6 });
      profile(k, f, s0, s1, pts);
      if (near) {
        // raised seams divide the rolled skin into panels
        g.surf({ mat: 'metal', color: shadeHex(col(k, C.col ?? '#b4b6b8'), 0.7) });
        const seam = pts.slice(1, -1).map(([o, y]) => [o + 0.08, y + (y - h - H / 2) * 0.04] as Vec2);
        const ns = Math.max(1, Math.round(w / (C.ribs ?? 4)));
        for (let i = 1; i < ns; i++) { const x = s0 + (w * i) / ns; profile(k, f, x - 0.1, x + 0.1, seam, false); }
      }
      const done = soffit(k, C); ceiling(g, f, s0, d0, s1, d1 - r, h - 0.02, 0.5, 0.85);
      if (near) ribs(k, f, s0, s1, d0, d1 - r, h - 0.02, 3, 0.25); done();
      downlights(k, f, s0, s1, d0, d1 - r, h - 0.02);
      break;
    }
    case 'fan': {
      // radiating ribs carrying a glazed half dome
      const cx = (s0 + s1) / 2, R = Math.max(d1, w / 2), sw = ((C.sweep ?? 150) * Math.PI) / 180, n = near ? 14 : 6, rise = Math.min(3, R * 0.22);
      const P = (i: number, t: number, dy = 0): Vec3 => { const a = -sw / 2 + (sw * i) / n; return at(f, cx + Math.sin(a) * R * t, h + rise * (1 - t * t) + dy, d0 * 0.3 + Math.cos(a) * R * t); };
      const rings = near ? [0.12, 0.45, 0.75, 1] : [0.12, 1];
      g.surf({ mat: 'glass', color: mixHex(k.pal.glass, '#a8b8bc', 0.55), glow: 0.25 });
      for (let i = 0; i < n; i++) for (let j = 0; j < rings.length - 1; j++) {
        const a = P(i, rings[j]), b = P(i + 1, rings[j]), c = P(i + 1, rings[j + 1]), e = P(i, rings[j + 1]);
        g.quad(e, c, b, a); g.quad(a, b, c, e, [0.8, 0.8, 0.95, 0.95]);
      }
      edge();
      for (let i = 0; i < n; i++) { g.quad(P(i, 1, -0.35), P(i + 1, 1, -0.35), P(i + 1, 1, 0.1), P(i, 1, 0.1)); if (near) g.quad(P(i + 1, 1, -0.35), P(i, 1, -0.35), P(i, 1, 0.1), P(i + 1, 1, 0.1)); }
      if (near) {
        for (let i = 0; i <= n; i++) for (let j = 0; j < rings.length - 1; j++) g.beam(P(i, rings[j], -0.12), P(i, rings[j + 1], -0.12), 0.18, 4);
        for (let i = 0; i < n; i++) g.beam(P(i, 0.6, -0.12), P(i + 1, 0.6, -0.12), 0.14, 3);
        g.light('#ffd890', 1.8);
        for (let i = 0; i < n; i++) g.quad(P(i, 1.003, -0.3), P(i + 1, 1.003, -0.3), P(i + 1, 1.003, -0.18), P(i, 1.003, -0.18));
      }
      break;
    }
    case 'coffer': coffer(k, f, s0, s1, d0, d1, h, th, 5, C.col ?? '#8c8e8c'); break;
    case 'pergola': {
      edge(); g.box(f, s0, h, d1 - 0.3, s1, h + th, d1, SHELL5 | F_BACK);
      const n = Math.max(2, Math.round(w / (near ? 1.2 : 4)));
      for (let i = 0; i <= n; i++) { const x = s0 + (i * w) / n; g.box(f, x - 0.1, h - 0.1, d0, x + 0.1, h + th, d1 - 0.3, near ? F_LEFT | F_RIGHT | F_BOTTOM | F_TOP : F_BOTTOM); }
      break;
    }
    default: never(C.kind);
  }
  if (C.posts) {
    const n = Math.max(1, Math.round((w - 2) / (C.posts.pitch ?? 30)));
    for (let i = 0; i <= n; i++) column(k, f, s0 + 1 + ((w - 2) * i) / n, d1 - (C.posts.inset ?? 0.8), -1, h, C.posts);
  }
}

/** Flat roof pierced by a grid of skylights. */
export function coffer(k: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, th: number, cell: number, c: Col, sky = 1) {
  const { g } = k, C: Canopy = { kind: 'coffer', h, depth: d1, soffit: shadeHex(col(k, c), 0.5) };
  paint(k, c, 'metal'); g.box(f, s0, h, d0, s1, h + th, d1, POST);
  g.surf('membrane', shadeHex(col(k, c), 0.85)); deck(g, f, s0, d0, s1, d1, h + th);
  const nx = Math.max(1, Math.round((s1 - s0) / cell)), nz = Math.max(1, Math.round((d1 - d0) / cell)), cw = (s1 - s0) / nx, cd = (d1 - d0) / nz;
  const done = soffit(k, C);
  if (!k.near || !k.bud.can(nx * nz * 18, 400)) { ceiling(g, f, s0, d0, s1, d1, h, 0.8, 0.9); done(); return; }
  const bx = cw * 0.2, bz = cd * 0.2, up = h + Math.min(th, 0.9) * 0.7;
  for (let i = 0; i <= nx; i++) { const x = s0 + i * cw; ceiling(g, f, Math.max(s0, x - bx), d0, Math.min(s1, x + bx), d1, h, 0.85, 0.85); }
  for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) { const z = d0 + j * cd; ceiling(g, f, s0 + i * cw + bx, Math.max(d0, z - bz), s0 + (i + 1) * cw - bx, Math.min(d1, z + bz), h, 0.85, 0.85); }
  const r = rngFor(k.ctx.b.seed, 808), lit = Array.from({ length: nx * nz }, () => r.chance(sky));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = s0 + i * cw + bx, b = s0 + (i + 1) * cw - bx, e = d0 + j * cd + bz, q = d0 + (j + 1) * cd - bz;
    if (!lit[i * nz + j]) ceiling(g, f, a, e, b, q, h, 0.85, 0.85);
  }
  done();
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (!lit[i * nz + j]) continue;
    const a = s0 + i * cw + bx, b = s0 + (i + 1) * cw - bx, e = d0 + j * cd + bz, q = d0 + (j + 1) * cd - bz;
    // daylight through the wells, kept on so they read by day
    g.light('#b8bcc0', 0.25, true);
    g.box(f, a, h, e - 0.01, b, up, e, F_FRONT); g.box(f, a, h, q, b, up, q + 0.01, F_BACK);
    g.box(f, a - 0.01, h, e, a, up, q, F_RIGHT); g.box(f, b, h, e, b + 0.01, up, q, F_LEFT);
    g.light('#d8dce0', 0.7, true); ceiling(g, f, a, e, b, q, up, 1, 1);
    g.surf('glass', '#7d8c92'); deck(g, f, a, e, b, q, h + th + 0.04);
  }
}

/** Lettering fitted inside a box. */
export function letters(k: Pen, f: Frame, cx: number, cy: number, maxW: number, maxH: number, d: number, text: string, fg: string, o: { bg?: string; face?: FontFace; glow?: number; sub?: string; boardGlow?: number } = {}) {
  if (!text || maxW < 0.8 || maxH < 0.2) return;
  const face = o.face ?? 'bold', han = /[\u3400-\u9fff]/.test(text);
  const ratio = (o.sub ? Math.max(text.length, o.sub.length * 0.8) * 0.36 : text.length * (han ? 1.05 : face === 'condensed' ? 0.48 : 0.6)) + 0.5;
  const h = Math.min(maxH, maxW / ratio), w = h * ratio;
  k.texts--;
  k.g.sign(f, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, d, { text, sub: o.sub, fg, bg: o.bg, face, cutout: !o.bg, glow: o.glow ?? 2, pad: 0.12, boardGlow: o.boardGlow ?? 0.4, far: !k.near });
}

export function board(k: Pen, f: Frame, B: Board, clear: number) {
  const { g } = k, s0 = B.at - B.w / 2, s1 = B.at + B.w / 2, h0 = B.h, h1 = B.h + B.ht, d = B.out ?? clear + 0.15;
  switch (B.kind) {
    case 'billboard': case 'screen': {
      if (k.near) {
        // framed board on stand-off brackets, with a walkway under it
        g.surf({ mat: 'metal', scan: 'steel-dark', color: '#3a3c3e' }); g.box(f, s0 - 0.3, h0 - 0.3, Math.max(0, d - 0.5), s1 + 0.3, h1 + 0.3, d, SHELL5);
        g.box(f, s0 - 0.3, h1, d, s1 + 0.3, h1 + 0.3, d + 0.25, SHELL5); g.box(f, s0 - 0.3, h0 - 0.3, d, s0, h1, d + 0.25, FACE3); g.box(f, s1, h0 - 0.3, d, s1 + 0.3, h1, d + 0.25, FACE3);
        g.box(f, s0 - 0.3, h0 - 0.45, 0, s1 + 0.3, h0, d + (B.kind === 'billboard' ? 0.8 : 0.25), SHELL5 | F_BACK);
        if (d > 0.6) for (let x = s0 + 0.8; x < s1 - 0.5; x += Math.max(2.5, B.w / 4)) g.box(f, x - 0.12, h0 + 0.5, 0, x + 0.12, h1 - 0.5, d - 0.5, F_LEFT | F_RIGHT | F_BOTTOM);
      }
      mediaArt(g, f, s0, h0, s1, h1, d + 0.03, rngFor(k.ctx.b.seed, B.seed ?? Math.round(B.at * 7 + B.h)), B.kind === 'screen' ? 1.1 : 0.45, k.near);
      return;
    }
    case 'name': case 'tenant': {
      const text = B.text ?? k.p.label; if (!text) return;
      const bg = B.bg ? col(k, B.bg) : undefined, ink = B.ink ? col(k, B.ink) : luma(bg ?? k.pal.wall) > 130 ? '#3a3c40' : '#e4e2dc';
      if (bg) { g.surf({ mat: 'paint', color: bg, glow: B.kind === 'tenant' ? 0.35 : 0.05 }); if (k.near) g.box(f, s0, h0, 0, s1, h1, d, SHELL5); else g.rect(f, s0, h0, s1, h1, d); }
      let x0 = s0;
      if (B.mark) {
        const r = Math.min(B.ht * 0.45, B.w * 0.14), cx = s0 + r * 1.2, cy = h0 + B.ht / 2, pts: Vec2[] = [];
        // a swept emblem in place of a traced logo
        for (const [u, v] of [[-1.3, -0.5], [-0.2, -0.7], [0.9, -0.6], [0.6, -0.1], [1.1, 0.2], [1.2, 0.7], [0.7, 1], [0.2, 0.8], [-0.1, 0.3], [-0.9, 0.2]]) pts.push([cx + u * r, cy + v * r]);
        g.surf({ mat: 'paint', color: col(k, B.mark), glow: 0.9 }); if (k.near) g.extrude(f, pts, d - 0.15, d + 0.3); else g.shape(f, pts, d + 0.04);
        x0 = cx + r * 1.3;
      }
      const words = text.split('\n');
      letters(k, f, (x0 + s1) / 2, h0 + B.ht / 2, s1 - x0 - 0.3, B.ht * 0.9, d + (B.mark ? 0.25 : 0.05), words[0], ink, { sub: words[1], face: B.face });
      return;
    }
    default: never(B.kind);
  }
}

/** Whether an entrance replaces the cladding behind it. */
export const cutsCladding = (E: Entrance) => E.kind !== 'flush';

/** The part of an entrance above and around its doors. Doors and lobby glazing come from the tenant units. */
export function entrance(k: Pen, W: Wall, E: Entrance, C: Cladding, G: { h: number; open: number }) {
  const { g, near } = k, f = W.f, a = Math.max(W.s0, E.at - E.w / 2), c = Math.min(W.s1, E.at + E.w / 2), w = c - a, cx = (a + c) / 2;
  const top = Math.min(E.top ?? G.h + 6, W.hi), back = -W.recess, seed = Math.round(E.at * 13 + W.u);
  const pin = E.room ?? k.P.ground.lobby ?? pickRoom('lobby', k.ctx.b.id);
  const text = E.sign === true ? k.p.label : E.sign || '';
  const ink = col(k, E.ink ?? '#e6e4de');
  const above = () => { if (top < W.hi - 0.05) cladding(k, { ...W, s0: a, s1: c, lo: top }, { layers: C.layers, courses: C.courses }); };
  const lobbyGlass: Glazing = { interior: 'lobby', rooms: 'lobby', lit: 1, warm: 0.7, emit: 0.7, floor: 5, bay: 3, split: [2, 2], open: 0.94, spandrel: 'frame' };
  let signAt: [number, number, number] = [G.h + 1.2, 1.4, proud(C) + 0.3];
  switch (E.kind) {
    case 'flush': {
      if (!near || f.len < 14 || W.hi - G.h < 4 || E.canopy?.kind === 'fan') break;
      // a framed bay over the doors
      const o = proud(C) + 0.7, t = Math.min(top, G.h + 3.2);
      ledge(k, E.col);
      for (const x of [a, c - 0.7]) bevelBox(g, f, x, G.h, 0, x + 0.7, t, o, { bevel: 0.08, faces: FACE3 | F_BOTTOM });
      bevelBox(g, f, a - 0.2, t - 0.6, 0, c + 0.2, t, o + 0.3, { bevel: 0.08 });
      signAt = [G.h + (t - 0.6 - G.h) / 2, 1.4, proud(C) + 0.75];
      break;
    }
    case 'glazed': {
      above();
      glazed(k, { ...W, lo: G.h }, lobbyGlass, a, G.h, c, top, 0, G.h, 0.85);
      mullions(k, { ...W, fine: near }, a, G.h, c, top, 0, 1.5, { frame: '#3a3c3e' }, 0.5);
      storeyLedges(k, { ...W, fine: near }, lobbyGlass, a, G.h, c, top, 0, G.h, 0.8);
      if (near) {
        const o = Math.max(1.4, proud(C) + 0.8);
        paint(k, E.col ?? 'trim', E.mat);
        for (const x of [a, c]) bevelBox(g, f, x - 0.6, G.h, 0, x + 0.6, top, o, { bevel: 0.1, aoIn: 0.55 });
        bevelBox(g, f, a - 0.8, top - 0.8, 0, c + 0.8, top + 0.2, o + 0.4, { bevel: 0.1, aoIn: 0.55 });
        signAt = [top - 2.2, 1.8, 1.0];
      }
      break;
    }
    case 'portal': {
      above();
      const dep = Math.max(E.depth ?? 1.8, near ? proud(C) + 0.9 : 0), t = clamp(w * 0.08, 0.7, 1.3);
      glazed(k, { ...W, lo: G.h }, lobbyGlass, a, G.h, c, top, 0, G.h, 0.75);
      paint(k, E.col ?? 'trim', E.mat);
      const lo = near ? -1 : G.h;
      const jb = near ? Math.max(back, -0.6) : back;
      bevelBox(g, f, a, lo, jb, a + t, top, dep, { bevel: 0.12, faces: FACE3 | F_BACK, aoIn: 0.6 }); bevelBox(g, f, c - t, lo, jb, c, top, dep, { bevel: 0.12, faces: FACE3 | F_BACK, aoIn: 0.6 });
      bevelBox(g, f, a + t, top - t * 1.3, 0, c - t, top, dep, { bevel: 0.1, faces: LIP, aoIn: 0.5 });
      if (near) {
        // a second, inner frame steps down to the glass
        ledge(k);
        const s = 0.5, o = dep * 0.55, y = top - t * 1.3;
        g.box(f, a + t, G.h, 0, a + t + s, y, o, F_FRONT | F_RIGHT, 0.5); g.box(f, c - t - s, G.h, 0, c - t, y, o, F_FRONT | F_LEFT, 0.5);
        g.box(f, a + t + s, y - s, 0, c - t - s, y, o, F_FRONT | F_BOTTOM, 0.5);
        mullions(k, { ...W, fine: true }, a + t + s, G.h, c - t - s, y - s, 0, 1.8, { frame: '#3a3c3e' }, 0.3);
      }
      signAt = [top - t * 0.65, t, dep + 0.04];
      break;
    }
    case 'recessed': {
      // a tall void cut back into the mass, down to the arcade line
      above();
      const dep = E.depth ?? Math.max(W.recess, 3.5), z = -dep;
      const inner = solidSlot(k, shadeHex(col(k, E.col), 0.75), E.mat);
      g.facade(inner); g.rect(f, a, G.h, c, top, z, [W.u, 0], 0.55, 0.45);
      const gt = Math.min(top - 0.6, G.h + 5);
      if (top - G.h > 2) {
        glazed(k, { ...W, lo: G.h }, lobbyGlass, a + 0.8, G.h, c - 0.8, gt, z + 0.05, G.h, 0.8);
        if (near) joinery(k, f, a + 0.8, G.h, c - 0.8, gt, z + 0.05, '#3a3c3e', 1.8, 0, 0.25);
      }
      paint(k, shadeHex(col(k, E.col), 0.85), E.mat);
      revealBox(g, f, { s0: a, h0: G.h, s1: c, h1: top }, dep, { sill: false, ao: 0.45 });
      if (near) {
        ribs(k, f, a, c, z, 0, top, 2.5, 0.5, 0.35);
        ledge(k);
        const o = proud(C) + 0.5;
        g.box(f, a - 0.6, G.h, 0, a, top, o, SHELL5); g.box(f, c, G.h, 0, c + 0.6, top, o, SHELL5); g.box(f, a - 0.6, top, 0, c + 0.6, top + 0.6, o + 0.2, SHELL5);
      }
      if (z < back - 0.05) { g.surf('membrane', k.p.roof); deck(g, f, a, z, c, back, G.h); }
      signAt = [top - 1.6, 1.6, z + 0.4];
      break;
    }
    case 'portico': {
      const dep = E.depth ?? 6, z = -dep, ent = clamp((top - G.h) * 0.24, 1.6, 3.6), beam = top - ent;
      const C0: Column = E.columns ?? { kind: 'fluted', w: 1.8, col: 'trim', pitch: 7.5 };
      const inner = solidSlot(k, shadeHex(col(k, E.col), 0.55), E.mat);
      g.facade(inner); g.rect(f, a, -1, c, beam, z, [W.u, 0], 0.5, 0.4);
      paint(k, shadeHex(col(k, E.col), 0.6), E.mat);
      revealBox(g, f, { s0: a, h0: -1, s1: c, h1: beam }, dep, { sill: false, ao: 0.6 });
      g.surf('paving', '#8a847a'); deck(g, f, a, z, c, 0, 0.15);
      if (near) {
        // pilasters on the back wall and coffers overhead
        paint(k, shadeHex(col(k, E.col), 0.7), E.mat);
        for (let x = a + 3.8; x < c - 2; x += 7.6) g.box(f, x - 0.6, 0, z, x + 0.6, beam, z + 0.5, FACE3, 0.5);
        ribs(k, f, a, c, z, 0, beam, 3.8, 0.7, 0.5);
        g.box(f, a, beam - 0.7, z * 0.5 - 0.25, c, beam, z * 0.5 + 0.25, F_FRONT | F_BACK | F_BOTTOM, 0.5);
      }
      // doors in the back wall
      const dw = Math.min(w * 0.45, 18), dh = Math.min(beam - 1, Math.max(G.open, 7));
      roomPanes(k, f, roomSlot(k, pin), pin, cx - dw / 2, 0.15, cx + dw / 2, dh, z + 0.06, seed);
      if (near) {
        g.surf('metal', '#5a4c38'); g.box(f, cx - dw / 2 - 0.3, dh, z, cx + dw / 2 + 0.3, dh + 0.5, z + 0.8, LIP);
        mullions(k, { ...W, fine: true }, cx - dw / 2, 0.15, cx + dw / 2, dh, z + 0.06, 2.4, { frame: '#5a4c38' });
        for (const sd of [-1, 1]) { const x = cx + sd * (dw / 2 + (w - dw) / 4); if ((w - dw) / 2 > 6) roomPanes(k, f, roomSlot(k, pin), pin, x - 2.5, 0.15, x + 2.5, G.open, z + 0.06, seed + sd + 5); }
        g.light('#ffdcae', 1.6); for (let x = a + 4; x < c - 3; x += 7.5) ceiling(g, f, x - 0.5, z * 0.3, x + 0.5, z * 0.2, beam - 0.04);
        g.spill.push({ pos: at(f, cx, 3, z * 0.4), dir: [f.nx * 0.4, -1, f.nz * 0.4], color: '#ffd8a8', intensity: 30, range: 18 });
      }
      const n = Math.max(2, Math.round(w / (C0.pitch ?? 7.5)));
      for (let i = 0; i <= n; i++) column(k, f, a + C0.w + ((w - 2 * C0.w) * i) / n, -C0.w * 0.8, -1, beam, C0);
      // entablature
      paint(k, E.col ?? 'trim', E.mat);
      g.box(f, a, beam, -C0.w * 1.8, c, top, 0.3, F_FRONT | F_BOTTOM | F_BACK);
      if (near) { g.box(f, a - 0.4, top - 0.5, -1, c + 0.4, top, 1.3, SHELL5); g.box(f, a - 0.2, top - 0.9, 0, c + 0.2, top - 0.5, 0.8, SHELL5); g.box(f, a, beam, -0.5, c, beam + 0.4, 0.6, LIP); g.box(f, a, beam + 0.4, 0, c, beam + 0.7, 0.45, LIP); }
      signAt = [(beam + 0.7 + top - 0.9) / 2, Math.max(0.5, (ent - 1.6) * 0.85), 0.36];
      if (E.pediment && W.hi - top > 2) {
        const rise = Math.min(W.hi - top - 0.3, w * 0.14);
        g.facade(solidSlot(k, shadeHex(col(k, E.col), 0.6), E.mat)); g.rect(f, a, top, c, W.hi, -dep, [W.u, 0], 0.6, 0.7);
        paint(k, shadeHex(col(k, E.col), 0.8), E.mat); revealBox(g, f, { s0: a, h0: beam, s1: c, h1: W.hi }, dep, { sill: false, head: false, ao: 0.6 });
        paint(k, E.col ?? 'trim', E.mat);
        const tri: Vec2[] = [[a - 0.3, top], [c + 0.3, top], [cx, top + rise]];
        g.extrude(f, tri, -C0.w * 1.8, 0.9);
        if (near) for (const x of [a - 0.3, c + 0.3]) g.beam(at(f, x, top, 1.1), at(f, cx, top + rise, 1.1), 0.35, 4);
        if (near) { paint(k, shadeHex(col(k, E.col ?? 'trim'), 0.86), E.mat); g.shape(f, [[a + w * 0.14, top + 0.5], [c - w * 0.14, top + 0.5], [cx, top + rise - 0.8]], 0.93); }
      } else above();
      break;
    }
    default: never(E.kind);
  }
  if (E.canopy) {
    const o = E.canopy.over ?? 0;
    canopy(k, f, Math.max(0, a - o), Math.min(f.len, c + o), E.canopy, W.recess);
    if (E.kind === 'flush' && E.canopy.kind === 'slab' && (E.canopy.th ?? 0.5) >= 0.7) signAt = [E.canopy.h + E.canopy.th! / 2, E.canopy.th! * 0.75, E.canopy.depth + 0.04];
    else if (E.kind === 'flush') signAt = [E.canopy.h + (E.canopy.th ?? 0.5) + 1.6, 1.6, signAt[2]];
  }
  if (text) letters(k, f, cx, signAt[0], w * 0.8, signAt[1], signAt[2], text, ink, { face: E.kind === 'portico' ? 'serif' : 'bold' });
}
