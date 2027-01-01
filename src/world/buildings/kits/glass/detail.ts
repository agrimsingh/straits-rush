// Fixtures and the extra layers of the high and ultra tiers.
import { bevelBox, closeOnly, louvres, railing } from '../../core/detail';
import { Rng, mixHex, shadeHex } from '../../core/geom';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex } from '../../core/types';
import { ALL5, GREEN, SHELL, SLAB } from './common';
import type { T } from './common';
import { hash2 } from './finish';
import { tuft } from './planting';
import { cladCol } from './massing';
import { bevPr, boxPr, layoutOf, post, rail, revealOf } from './relief';
import type { RBand, RFace } from './relief';
import { signed } from './signs';

const clear = (fc: RFace, s0: number, s1: number, a: number, b: number) => !fc.ns.some((m) => m.s0 < s1 + 0.3 && m.s1 > s0 - 0.3 && m.h0 < b + 0.3 && m.h1 > a - 0.3);
const BOX = SHELL | F_BACK | F_TOP;

/** Leafy shrub. */
export function bush(t: T, x: number, y: number, z: number, r: number, rng: Rng, n = 5) {
  tuft(t.g, x, y, z, r, rng.range(0.8, 1.3), rng, n + 3);
}

/** Strands of trailing plants hanging from an edge. */
export function trail(t: T, f: Frame, s0: number, s1: number, h: number, d: number, len: number, rng: Rng) {
  const g = t.g;
  g.surf({ mat: 'foliage', color: GREEN[0], ao: 0.9 });
  for (let s = s0 + 0.2; s < s1 - 0.2; s += rng.range(0.25, 0.6)) {
    const l = len * rng.range(0.3, 1) * (0.6 + 0.4 * Math.sin(s * 0.8)), w = rng.range(0.12, 0.25);
    g.color(GREEN[rng.int(0, 3)]);
    g.quad(at(f, s - w * 0.2, h - l, d + 0.05), at(f, s + w * 0.2, h - l * 0.9, d + 0.05), at(f, s + w, h, d), at(f, s - w, h, d), [0.8, 0.8, 1, 1]);
  }
}

/** Window-cleaning cradle hung from the roof on two cables. */
function cradle(t: T, f: Frame, s: number, h: number, top: number, d: number) {
  const g = t.g, w = 2.6;
  g.surf('metal', '#a4a8a8');
  g.box(f, s - w, h, d, s + w, h + 0.35, d + 0.8, ALL5 | F_BACK, 1);
  railing(g, f, s - w, s + w, h + 0.35, d + 0.78, { height: 0.75, post: 1.3, rails: 1 });
  railing(g, f, s - w, s + w, h + 0.35, d + 0.02, { height: 0.75, post: 2.6, rails: 1 });
  g.surf('paint', '#55585a');
  for (const x of [s - w + 0.3, s + w - 0.3]) {
    g.box(f, x - 0.15, h + 0.5, d + 0.25, x + 0.15, h + 1.1, d + 0.55, ALL5 | F_BACK, 1);
    g.box(f, x - 0.025, h + 1, d + 0.38, x + 0.025, top, d + 0.43, SHELL | F_BACK, 1);
  }
}

/**
 * What real shafts carry beyond their grid: a maintenance cradle, jointed cover strips at floor lines,
 * and on solid walls jointed spandrel panels and the odd vent. The building's design is unchanged.
 */
export function shaftDetail(t: T, faces: RFace[], bs: RBand[], y0: number, y1: number, ledge: number) {
  const { g, p } = t, L = layoutOf(g, t.main), fl = L.floor, H = y1 - y0;
  if (H < 12 || /blank|diagrid|louvre|balcony|corridor|arched|shutter/.test(L.pat) || t.form.lines || t.form.notch === 'leaf') return;
  const allow = t.tier > 2 ? 7000 : 4500, start = g.triCount, over = () => g.triCount - start > allow;
  const sill = L.sill * fl, bandH = (1 - L.wy) * fl;
  const plants = bs.filter((q) => q.plant), free = (fc: RFace, a: number, b: number, lo: number, hi: number) => clear(fc, a, b, lo, hi) && !plants.some((q) => q.y0 < hi && q.y1 > lo);
  const use = faces.filter((q) => q.e.len > 8 && q.slot === t.main && q.fits).sort((a, c) => c.e.rank * c.e.len - a.e.rank * a.e.len);
  const solid = (!L.curtain && L.pat !== 'fins' && L.pat !== 'mullion') || ((L.pat === 'ribbon' || L.pat === 'bands') && !L.glazed && L.wy < 0.85);
  const tone = L.pat === 'grid' ? mixHex(L.wall, L.trim, 0.35) : L.pat === 'bands' ? L.trim : L.wall;
  use.forEach((fc, n) => {
    if (over()) return;
    const f = fc.f, len = fc.e.len, nb = Math.max(1, Math.round(len / fc.bay)), cw = len / nb, rng = new Rng(t.seed + fc.e.i * 53 + 17);
    const i0 = Math.ceil((fc.lo - t.v0) / fl), i1 = Math.floor((y1 - t.v0) / fl), Y = (i: number) => t.v0 + i * fl - y0;
    if (n === 0 && t.hero && H > 70 && len > 16 && !signed(t) && (t.seed >>> 5) % 3 === 0 && !/oriel|stack|ledge|portal|piers|edges|core/.test(t.form.mass ?? '')) {
      const s = len * rng.range(0.25, 0.75), h = H * rng.range(0.4, 0.8);
      if (clear(fc, s - 3, s + 3, y0 + h, y1)) cradle(t, f, s, h, H, Math.max(1.1, Math.min(p.fins[1], 1.5) + 0.4));
    }
    if (solid && L.pat !== 'vertical' && bandH > 0.6) {
      const ribbon = L.wx > 0.95 && L.group < 1.5, d = revealOf(p.recess, ribbon, ledge), dd = (ribbon ? d : d * 0.75) + 0.012;
      const ax = (0.5 - L.wx / 2) * cw, older = t.ctx.b.h < 90 && (t.style === 'framed' || t.style === 'sunshade');
      for (let i = i0 + 1; i < i1 && !over(); i++) for (let c = 0; c < nb; c++) {
        const r = hash2(c, i, t.seed + fc.e.i), a = c * cw + ax, b = (c + 1) * cw - ax, y = t.v0 + i * fl + sill, h = Y(i) + sill;
        if (!free(fc, a, b, y - bandH, y + 1)) continue;
        // movement joint between spandrel panels
        if (c > 0 && i < i0 + 16) { const x = ribbon ? c * cw : (a + b) / 2; g.surf('paint', shadeHex(tone, 0.7)); g.rect(f, x - 0.015, h - bandH + 0.08, x + 0.015, h - 0.08, dd); }
        if (older && r < 0.06 && b - a > 1.2 && bandH > 1) {
          // vent grille in the spandrel
          g.surf({ mat: 'louvre', color: shadeHex(tone, 0.6), ao: 0.85 }); g.rect(f, a + 0.2, h - 0.75, a + 0.9, h - 0.3, dd);
          g.surf('paint', shadeHex(tone, 0.8)); g.box(f, a + 0.16, h - 0.3, dd - 0.02, a + 0.94, h - 0.26, dd + 0.04, SLAB);
        }
      }
    } else if (!solid && L.pat !== 'fins' && t.style !== 'flush') {
      // cover strip over the floor joint, in lengths with slight offsets
      g.surf({ mat: 'paint', color: shadeHex(L.frame, 0.85) });
      const seg = cw * Math.max(1, Math.round(9 / cw));
      for (let i = i0 + 1; i < i1 && !over(); i += bandH > 0.5 ? 1 : 2) {
        const y = t.v0 + i * fl, h = Y(i);
        for (let s = 0; s < len - 0.5; s += seg) {
          const e = Math.min(len, s + seg); if (!free(fc, s, e, y - 0.2, y + 0.2)) continue;
          const j = hash2(Math.round(s), i, t.seed);
          g.color(shadeHex(L.frame, 0.8 + j * 0.12));
          rail(g, f, s + 0.01, e - 0.01, bevPr(h - 0.06, h + 0.06, 0.12 + j * 0.03, 0.02));
        }
      }
    }
  });
}

/** A little more relief at mid distance on high and ultra, following what the near mesh shows. */
export function midDetail(t: T, faces: RFace[], bs: RBand[], y0: number, y1: number) {
  const { g } = t, L = layoutOf(g, t.main);
  if (y1 - y0 < 15 || /blank|diagrid|louvre|balcony|corridor|arched|shutter/.test(L.pat) || t.form.lines || t.form.notch === 'leaf' || (t.glow && t.p.glowMode === 'bands')) return;
  const use = faces.filter((q) => q.e.len > 8 && !q.ns.length && q.slot === t.main).sort((a, c) => c.e.rank * c.e.len - a.e.rank * a.e.len).slice(0, 4);
  if (!use.length) return;
  const allow = t.tier > 2 ? 1000 : 600, per = use.reduce((s, q) => s + q.e.len, 0), floors = (y1 - y0) / L.floor;
  const solid = !L.curtain && L.pat !== 'fins' && L.pat !== 'mullion';
  if (solid && L.pat !== 'vertical') {
    const every = Math.max(1, Math.ceil((floors * use.length * 4) / allow));
    g.surf('paint', L.pat === 'bands' ? L.trim : L.wall);
    for (const fc of use) for (let i = Math.ceil((fc.lo - t.v0) / L.floor) + 1; t.v0 + i * L.floor < y1 - 1; i += every) {
      const y = t.v0 + i * L.floor; if (bs.some((q) => q.plant && q.y0 < y + 1 && q.y1 > y - 1)) continue;
      const h = y - y0 + (L.sill + L.wy) * L.floor;
      g.box(fc.f, 0, h, 0, fc.e.len, h + Math.min(1, (1 - L.wy) * L.floor), 0.45, F_FRONT | F_BOTTOM, 0.8);
    }
    return;
  }
  // vertical members only at structural spacing
  const gap = Math.max(L.struct > 1 ? L.struct * L.bay : 9, (per * 6) / allow);
  g.surf('paint', mixHex(L.frame, cladCol(t), 0.3));
  for (const fc of use) {
    const n = Math.max(1, Math.round(fc.e.len / gap));
    for (let i = 1; i < n; i++) { const s = (i * fc.e.len) / n; g.box(fc.f, s - 0.18, fc.lo - y0, 0, s + 0.18, y1 - y0, 0.5, F_FRONT | F_LEFT | F_RIGHT, 0.8); }
  }
}

/** Ceiling baffles, balustrade and fuller planting inside a recess. */
export function recessDetail(t: T, f: Frame, s0: number, s1: number, H: number, d: number, lining: Hex, green: boolean, rng: Rng) {
  const g = t.g;
  g.surf({ mat: 'timber', color: shadeHex(lining, 0.85), glow: 0.3 });
  for (let k = -2; k > d + 0.3; k -= 0.7) g.box(f, s0 + 0.1, H - 0.35, k, s1 - 0.1, H, k + 0.12, SLAB | F_BACK, 0.8);
  g.surf('metal', '#8c9094'); railing(g, f, s0 + 0.1, s1 - 0.1, 0.9, -0.15, { height: 0.5, post: 2, rails: 1 });
  if (!green) return;
  trail(t, f, s0 + 0.3, s1 - 0.3, 1.0, 0.08, 2.2, rng);
  for (let s = s0 + 1; s < s1 - 0.8; s += 2.2) { const q = at(f, s, 1.0, -1.6); bush(t, q[0], q[1], q[2], rng.range(0.7, 1.1), rng, 4); }
}

// ---------- street-level fixtures ----------
function bin(g: Sink, f: Frame, s: number, d: number) {
  const q = at(f, s, 0, d);
  g.surf('metal', '#6c706e'); g.cyl(q[0], f.y + 0.05, q[2], 0.26, 0.8, 10, 0.26, false);
  g.surf('paint', '#2e3230'); g.cyl(q[0], f.y + 0.85, q[2], 0.27, 0.14, 10, 0.2);
}
function planter(t: T, f: Frame, s: number, d: number, w: number, r: Rng) {
  const g = t.g;
  g.surf({ scan: 'concrete', color: '#77746e' }); bevelBox(g, f, s - w, 0, d - 0.4, s + w, 0.55, d + 0.4, { bevel: 0.04, faces: BOX, aoIn: 0.9 });
  for (let o = -w + 0.45; o < w - 0.3; o += 0.8) { const q = at(f, s + o, 0.45, d); bush(t, q[0], q[1], q[2], r.range(0.42, 0.58), r, t.high ? 3 : 1); }
}
function bench(g: Sink, f: Frame, s: number, d: number) {
  g.surf({ scan: 'timber', color: '#7a5a40' });
  for (let j = 0; j < 4; j++) g.box(f, s - 1.1, 0.42, d - 0.28 + j * 0.14, s + 1.1, 0.48, d - 0.16 + j * 0.14, SHELL | SLAB | F_BACK, 1);
  g.surf('metal', '#3a3c3e'); for (const o of [-0.85, 0.85]) g.box(f, s + o - 0.04, 0, d - 0.24, s + o + 0.04, 0.42, d + 0.24, SHELL | F_BACK, 1);
}
/** A-frame notice board. */
function board(g: Sink, f: Frame, s: number, d: number) {
  g.surf('paint', '#34383a');
  g.quad(at(f, s - 0.3, 0.05, d + 0.2), at(f, s + 0.3, 0.05, d + 0.2), at(f, s + 0.3, 1.0, d), at(f, s - 0.3, 1.0, d));
  g.quad(at(f, s + 0.3, 0.05, d - 0.2), at(f, s - 0.3, 0.05, d - 0.2), at(f, s - 0.3, 1.0, d), at(f, s + 0.3, 1.0, d));
  g.surf('paint', '#b8b4a8'); g.quad(at(f, s - 0.22, 0.3, d + 0.16), at(f, s + 0.22, 0.3, d + 0.16), at(f, s + 0.22, 0.9, d + 0.035), at(f, s - 0.22, 0.9, d + 0.035));
}
/** Dome camera under a soffit. */
function camera(g: Sink, f: Frame, s: number, h: number, d: number) {
  const q = at(f, s, h, d);
  g.surf('paint', '#c4c4c0'); g.cyl(q[0], q[1] - 0.1, q[2], 0.11, 0.1, 8, 0.11, false);
  g.surf('paint', '#222426'); g.blob(q[0], q[1] - 0.1, q[2], 0.08, 0.08, 0.08, 6);
}
/** Hose-reel cabinet on a wall or column. */
function hoseReel(g: Sink, f: Frame, s: number, d: number) {
  g.surf('paint', '#8e3a30'); g.box(f, s - 0.35, 0.7, d, s + 0.35, 1.6, d + 0.22, ALL5, 0.8);
  g.surf('paint', '#c8c4bc'); g.rect(f, s - 0.2, 1.38, s + 0.2, 1.48, d + 0.225);
  g.surf('paint', '#2a2c2e'); g.rect(f, s - 0.22, 0.85, s + 0.22, 1.3, d + 0.225);
}

/**
 * Furniture and fittings along an arcade: planters, benches, bins, a notice board and cameras.
 * Medium keeps a sparse set; high and ultra fill it in.
 */
export function arcadeDetail(t: T, f: Frame, len: number, recess: number, H: number, doors: number[], rng: Rng, avoid?: { s0: number; s1: number }) {
  const g = t.g, k = Math.max(1, Math.round(len / 9)), w = len / k;
  if (recess < 2.2 || len < 12) return;
  for (let i = 0; i < k && g.closeTris - t.closeStart < t.closeBudget * 0.6; i++) {
    const c = (i + 0.5) * w, pick = rng.int(0, 5), sd = rng.int(1, 9999);
    if (pick === 5 || (!t.high && i % 2) || doors.some((m) => Math.abs(m - c) < 6) || (avoid && c > avoid.s0 - 4 && c < avoid.s1 + 4)) continue;
    closeOnly(t.ctx, () => {
      const r = new Rng(sd), d = -recess + 0.75;
      if (pick < 2) planter(t, f, c, d, 1.3, r);
      else if (pick === 2) { bench(g, f, c, d); bin(g, f, c + 1.8, d); }
      else if (pick === 3) { bin(g, f, c - 0.6, d); board(g, f, c + 0.5, d + 0.3); }
      else { planter(t, f, c - 1.5, d, 0.6, r); planter(t, f, c + 1.5, d, 0.6, r); }
      if (t.high) {
        camera(g, f, c + 2.5, H - 0.12, -recess + 0.5);
        // drainage grating along the arcade edge
        g.surf('louvre', '#3c3e3e'); g.box(f, c - w / 2 + 0.8, 0, -0.75, c + w / 2 - 0.8, 0.095, -0.55, F_TOP, 1);
      }
    });
  }
}

/** Services on a plain ground-floor wall: downpipe, conduit, meter box or hose reel, and a vent. */
export function wallServices(t: T, f: Frame, s: number, H: number, d: number, col: Hex, i: number) {
  const g = t.g;
  g.surf('paint', shadeHex(col, 0.75)); post(g, f, 0.1, H, boxPr(s, s + 0.14, 0.16).map(([a, b]) => [a, b + d] as [number, number]));
  for (let h = 1; h < H; h += 2) g.box(f, s - 0.03, h, d, s + 0.17, h + 0.06, d + 0.18, SHELL);
  if (i % 2 === 0) hoseReel(g, f, s + 0.75, d);
  else {
    g.surf('metal', '#8a8e8c'); g.box(f, s + 0.4, 1.1, d, s + 1.0, 1.9, d + 0.2, ALL5, 0.8);
    g.surf('paint', '#6a6c6c'); g.box(f, s + 0.68, 1.9, d, s + 0.72, H, d + 0.05, SHELL);
  }
  if (t.high && H > 4.5) closeOnly(t.ctx, () => { g.surf('metal', '#5a5e60'); louvres(g, f, { s0: s + 0.4, s1: s + 1.1, h0: 2.6, h1: 3.2 }, d + 0.1, 0.1, 0.08); });
}

/** Fittings on a pilaster of an exposed lobby wall: a wall light, a small plate or a hose reel. */
export function pierFittings(g: Sink, f: Frame, s: number, d: number, i: number) {
  const k = i % 4;
  if (k === 0) hoseReel(g, f, s, d);
  else if (k === 1) { g.surf('metal', '#9a9c9a'); g.box(f, s - 0.25, 1.5, d, s + 0.25, 1.9, d + 0.03, ALL5); g.surf('paint', '#3a3e40'); for (let h = 1.58; h < 1.85; h += 0.09) g.rect(f, s - 0.18, h, s + 0.12, h + 0.03, d + 0.035); }
  else if (k === 2) { g.surf('paint', '#3a3c3e'); g.box(f, s - 0.1, 2.6, d, s + 0.1, 3.0, d + 0.14, ALL5); g.light('#ffdcb0', 1.6); g.box(f, s - 0.07, 2.59, d + 0.02, s + 0.07, 2.6, d + 0.12, F_BOTTOM, 1); }
}
