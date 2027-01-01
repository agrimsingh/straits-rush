// Articulated podiums and base zones: each tower picks one treatment and varies the infill bay by bay.
import { closeOnly, louvres, railing } from '../../core/detail';
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, mixHex, shadeHex } from '../../core/geom';
import { F_BOTTOM, F_FRONT, F_TOP, at } from '../../core/sink';
import type { FontFace, Frame } from '../../core/sink';
import type { Hex } from '../../core/types';
import { CHARACTER } from './character';
import type { Podium } from './character';
import { ALL5, GREEN, SHELL, SLAB } from './common';
import type { T } from './common';
import { cladCol, cladSurf, grid } from './massing';
import { bush, trail } from './detail';
import { panels } from './finish';
import { bed, greenWall } from './planting';
import { facesRoute, hedge as clipped } from './tenants';
import { bevPr, boxPr, post, rail, railEnds, strut } from './relief';
import type { RFace } from './relief';

export const podiumOf = (t: T): Podium => t.ch?.podium ?? (['bays', 'fins', 'blades', 'classic'] as const)[t.seed % 4];

/** Treatments copied from one building, which take no generic dressing. */
const own = (k: Podium) => k === 'lattice' || k === 'screen' || k === 'stripes';

/** Glazing behind the podium frame, distinct from the shaft above. */
export function podiumSpec(t: T): Partial<FacadeSpec> {
  const k = podiumOf(t), c = cladCol(t), hotel = t.p.interior === 'hotel';
  const common: Partial<FacadeSpec> = {
    pattern: 'mullion', mat: 'metal', bay: t.p.bay, split: [Math.max(1, Math.round(t.p.bay / 1.5)), 1], group: 1, win: [0.98, 0.8], sill: 0.1, recess: 0.05,
    wall: shadeHex(c, 0.6), trim: c, frame: '#3e4246', glass: mixHex(t.p.glass, '#4e5c64', 0.6), reflect: 1.1, glassSpandrel: false,
    frit: 0, strips: 0, structure: 0, capDepth: 0.08, gradient: 0, glowMode: 'none', warm: 0.1 + ((t.seed >>> 6) % 5) * 0.12, lit: 0.65, emit: 0.7, blinds: 0.15,
    rooms: hotel ? 'hotel' : k === 'terraces' || k === 'green' ? 'restaurant' : k === 'classic' ? 'office' : 'lobby', scan: undefined,
  };
  if (k === 'classic') return { ...common, pattern: 'punched', mat: 'stone', wall: c, win: [0.55, 0.68], sill: 0.16, split: [1, 2], recess: 0.4, reflect: 1.2 };
  if (k === 'facets') return { ...common, pattern: 'grid', wall: shadeHex(c, 0.8), win: [0.9, 0.75], sill: 0.12 };
  return common;
}

/** Lettering of upstairs tenants: text, board, ink and face. */
const UPSTAIRS: [string, Hex, Hex, FontFace][] = [
  ['HARBOUR GRILL', '#2a2624', '#ecd0a0', 'serif'], ['CORE STUDIO', '#1e2022', '#e8a040', 'condensed'], ['Skyline Dental', '#d8dad8', '#24586a', 'sans'],
  ['Teppanyaki Sora', '#5a2424', '#f4e4cc', 'serif'], ['THE UPPER DECK', '#1e3a50', '#f0f0ec', 'bold'], ['Meridian Clinic', '#e0e0dc', '#2a6a4a', 'sans'],
  ['Lumen Salon', '#3a3034', '#f0dcd8', 'script'], ['NOODLE HALL', '#a83a2a', '#fff0dc', 'bold'],
];

/** Loose planting along a ledge. */
function hedge(t: T, f: Frame, s0: number, s1: number, h: number, d: number, r: Rng, step = 1.8, size = 0.7) {
  bed(t.g, f, s0, s1, h, d, r, size * (step > 2.5 ? 1.15 : 1), t.high ? 8 : 5);
}

/** Dark perforated screen on the street face of Mercure ICON; its other faces are plain off-white. */
function screenPodium(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, H = y1 - y0, dd = 0.5, tone = '#6c665e';
  const host = fr.filter((q) => q.e.len > 20).sort((a, b) => Math.abs(((a.e.bearing - 30 + 540) % 360) - 180) - Math.abs(((b.e.bearing - 30 + 540) % 360) - 180))[0];
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 1 || H - lo < 1.5) continue;
    if (fc !== host) {
      g.surf({ mat: 'paint', scan: 'plaster', color: lod || L < 6 || H - lo < 4 ? '#e6e4de' : '#8e8c88' }); g.box(f, 0, lo - 0.2, 0, L, H, 0.25, lod ? F_FRONT : ALL5, 1);
      if (lod || L < 6 || H - lo < 4) continue;
      // the plain walls keep a cornice, a stone plinth course and jointed bays
      g.surf({ mat: 'paint', color: '#d4d2cc', rough: 0.3 }); g.box(f, 0, H - 0.6, 0, L, H, 0.6, SLAB, 0.7);
      g.surf({ mat: 'granite', scan: 'granite', color: '#8a8680' }); g.box(f, 0, lo - 0.2, 0, L, lo + 0.7, 0.4, SLAB, 0.8);
      const k = Math.max(1, Math.round(L / 6)), w = L / k;
      for (let i = 0; i < k; i++) {
        g.surf({ mat: 'paint', scan: 'plaster', color: shadeHex('#e6e4de', 0.97 + 0.03 * ((i * 7) % 3) / 2), rough: 0.2 + 0.1 * (i % 2) });
        g.box(f, i * w + 0.04, lo + 0.7, 0.25, (i + 1) * w - 0.04, H - 0.6, 0.33, SHELL, 0.9);
      }
      continue;
    }
    const rr = new Rng(t.seed + fc.e.i * 131 + 5), k = Math.max(1, Math.round(L / 5.5)), w = L / k, a = lo, top = H - 0.5;
    g.surf('paint', '#2e2e30'); g.box(f, 0, top, 0, L, H, dd + 0.1, lod ? F_FRONT : SLAB, 0.9); g.box(f, 0, a - 0.3, 0, L, a, dd + 0.1, lod ? F_FRONT : SLAB, 0.9);
    if (!lod) g.rect(f, 0, a, L, top, dd - 0.1);
    for (let i = 0; i < k; i++) {
      const s0 = i * w + 0.06, s1 = (i + 1) * w - 0.06;
      g.surf({ mat: 'paint', scan: 'perforated', color: shadeHex(tone, i % 2 ? 0.95 : 1.04) }); g.box(f, s0, a, 0, s1, top, dd, lod ? F_FRONT : SHELL, 0.85);
      if (lod) continue;
      const cols = 6, cw = (s1 - s0) / cols, rws = Math.max(1, Math.round((top - a) / 1.8)), rh = (top - a) / rws;
      g.surf('paint', '#3a3632');
      for (let c = 1; c < cols; c++) g.rect(f, s0 + c * cw - 0.015, a, s0 + c * cw + 0.015, top, dd + 0.01);
      for (let q = 1; q < rws; q++) g.rect(f, s0, a + q * rh - 0.015, s1, a + q * rh + 0.015, dd + 0.01);
      g.surf({ mat: 'paint', color: '#2a2622', glow: 0.25 });
      const step = Math.max(t.high ? 0.2 : 0.26, Math.sqrt((L * (top - a)) / (t.high ? 16000 : 9000)));
      for (let x = s0 + 0.06; x < s1 - step * 0.6; x += step) for (let h = a + 0.06; h < top - step * 0.6; h += step) {
        const u = x + rr.range(0, step * 0.4), v = h + rr.range(0, step * 0.4), z = step * rr.range(0.4, 0.6), o = dd + 0.02;
        if (rr.chance(0.5)) g.face3(at(f, u, v, o), at(f, u + z, v, o), at(f, u, v + z, o)); else g.face3(at(f, u + z, v, o), at(f, u + z, v + z, o), at(f, u, v + z, o));
      }
    }
  }
}

export function podiumNear(t: T, fr: RFace[], y0: number, y1: number, allow: number, whole: boolean) {
  if (podiumOf(t) === 'screen') return screenPodium(t, fr, y0, y1);
  const { g, p, lod } = t, fl = t.floor, r = new Rng(t.seed + 77), kind = podiumOf(t), col = cladCol(t), H = y1 - y0, start = g.triCount;
  const d = kind === 'terraces' ? 1.6 : kind === 'facets' ? 0.6 : r.range(0.9, 1.3), pitch = r.pick(CHARACTER[t.ctx.b.id] ? [6, 7.5, 9] : [7.5, 8, 9, 6, 10.5]);
  // faces seen from a race route are dressed first
  const seen = new Set(!lod && !own(kind) ? fr.filter((q) => q.e.len > 5 && facesRoute(q.e, 200)).map((q) => q.e.i) : []);
  const use = fr.filter((q) => q.e.len > 1 && y1 - q.lo > 2.5).sort((a, c) => Number(seen.has(c.e.i)) - Number(seen.has(a.e.i)) || Number(c.e.front) - Number(a.e.front) || c.e.rank * c.e.len - a.e.rank * a.e.len);
  let signs = t.high ? 6 : 3; const up0 = t.seed % UPSTAIRS.length + t.part.index * 3;
  const i0 = Math.ceil((y0 - t.v0) / fl - 0.2), i1 = Math.floor((y1 - t.v0) / fl + 0.2), Yf = (i: number) => clamp(t.v0 + i * fl - y0, 0, H);
  const green = kind === 'terraces' || kind === 'green' || ((t.seed % 3 !== 0 || p.top === 'garden') && !own(kind));
  const dark: Hex = mixHex(col, '#2a2c2e', 0.7), clad = (k = 1) => g.surf(cladSurf(t, k));
  const metal = (c: Hex = dark) => g.surf({ scan: 'steel-dark', color: c });
  const top = H - (kind === 'lattice' ? clamp(H * 0.3, 1.5, 3.2) : 1.0), over = () => g.triCount - start > allow * 1.1;

  for (const fc of use) {
    const f = fc.f, L = fc.e.len, lo = fc.lo - y0, rich = !lod && g.triCount - start < allow, rr = new Rng(t.seed + fc.e.i * 131 + 5);
    const { n, w: bw } = grid(t, fc.e), every = Math.max(1, Math.round(pitch / bw)), cnt = Math.max(1, Math.round(n / every));
    const marks = Array.from({ length: cnt + 1 }, (_, i) => Math.round((i * n) / cnt) * bw);
    // storey levels inside this face
    const lv = [Math.max(lo, 0.5)];
    for (let i = i0; i <= i1; i++) { const h = Yf(i); if (h > lv[lv.length - 1] + 2 && h < top - 2) lv.push(h); }
    lv.push(top);
    const a = lv[0], rows = lv.length - 1, fascia = kind === 'lattice' ? '#a4a8ac' : kind === 'screen' ? '#3a3a3c' : col;
    if (kind === 'lattice' || kind === 'screen') g.surf('paint', fascia); else if (kind === 'stripes') g.surf({ mat: 'paint', scan: 'plaster', color: '#bca484', rough: -1 }); else clad();
    if (lod) { g.rect(f, 0, top, L, H, d * 0.8); if (lo < 0.1) g.rect(f, 0, 0, L, 0.6, d * 0.8); }
    else {
      if (kind === 'classic') rail(g, f, 0, L, [[top, 0], [top, d * 0.8], [top + 0.3, d * 0.8], [top + 0.5, d + 0.3], [H - 0.1, d + 0.3], [H, d + 0.2], [H, 0]]);
      else if (kind === 'lattice') {
        // tall metal fascia with a rounded lower lip, running on around the corners
        const ext = (q: number) => { const nb = t.part.edges[(fc.e.i + q + t.part.edges.length) % t.part.edges.length]; return nb && nb.n[0] * fc.e.n[0] + nb.n[1] * fc.e.n[1] > 0.6 ? d * 0.4 : 0; };
        const e0 = -ext(-1), e1 = L + ext(1);
        rail(g, f, e0, e1, [[top, 0], [top, d * 0.8], [top + 0.2, d + 0.1], [top + 0.5, d + 0.3], [H - 0.3, d + 0.3], [H, d + 0.1], [H, 0]]);
        railEnds(g, f, e0, e1, top, H, d * 0.8);
        g.surf('paint', '#80848a'); for (let h = top + 1.1; h < H - 0.5; h += 0.7) g.rect(f, 0, h, L, h + 0.03, d + 0.31);
        for (let x = 2; x < L - 0.5; x += 2.4) g.rect(f, x, top + 0.5, x + 0.03, H - 0.3, d + 0.31);
        g.surf('paint', '#8a8c8e');
      }
      else rail(g, f, 0, L, [[top, 0], [top, d], [top + 0.15, d + 0.15], [H - 0.1, d + 0.15], [H, d], [H, 0]]);
      if (kind !== 'lattice') railEnds(g, f, 0, L, top, H, kind === 'classic' ? d * 0.8 : d);
      if (kind !== 'classic' && kind !== 'lattice' && kind !== 'stripes' && L > 5 && t.ch) { panels(g, f, 0, top + 0.15, L, H - 0.1, d + 0.15, fascia, 3, 1, t.seed + fc.e.i, 0.05); if (kind === 'screen') g.surf('paint', fascia); else clad(); }
      if (lo < 0.1) { const x = kind === 'lattice' ? d * 0.3 : 0; rail(g, f, -x, L + x, [[-0.5, 0], [-0.5, d * 0.9], [-0.4, d], [0.4, d], [0.5, d * 0.9], [0.5, 0]]); railEnds(g, f, -x, L + x, -0.5, 0.5, d * 0.95); }
    }
    if (top - a < 1.5) continue;
    const pw = kind === 'classic' ? 1.4 : kind === 'bays' ? 1.1 : 0.5;
    const pier = (s: number, w: number, dd: number) => {
      const x = clamp(s - w / 2, 0, L - w);
      if (lod) { g.rect(f, x, a, x + w, top, dd * 0.8); return; }
      post(g, f, a, top, bevPr(x, x + w, dd, 0.1));
      if (w >= 0.8 && t.ch && g.triCount - start < allow) { panels(g, f, x + 0.1, a, x + w - 0.1, top, dd, col, 2, 1.4, t.seed + fc.e.i, 0.05); clad(); }
    };
    const slab = (h: number, th: number, dd: number) => { if (lod) g.rect(f, 0, h - th, L, h + th, dd * 0.8); else rail(g, f, 0, L, bevPr(h - th, h + th, dd, 0.08)); };
    const cells = (fn: (s0: number, s1: number, h0: number, h1: number, i: number, j: number) => void, inset = pw / 2) => {
      for (let i = 0; i < cnt; i++) for (let j = 0; j < rows; j++) { const s0 = marks[i] + inset, s1 = marks[i + 1] - inset; if (s1 - s0 > 1.5) fn(s0, s1, lv[j], lv[j + 1], i, j); }
    };
    const wide = L > 5;

    switch (kind) {
      case 'bays': case 'classic': {
        if (wide) for (const s of marks) pier(s, pw, d);
        for (let j = 1; j < rows; j++) if (!lod || kind === 'bays') slab(lv[j], kind === 'classic' ? 0.35 : 0.3, d * 0.75);
        if (!rich || !wide) break;
        cells((s0, s1, h0, h1, i, j) => {
          if (over()) return;
          const v = (i * 7 + j * 3 + (t.seed % 5)) % 6;
          if (kind === 'classic') {
            clad(1.08); rail(g, f, s0, s1, bevPr(h0 + 0.5, h0 + 0.7, d * 0.85, 0.05));
            if (j === rows - 1) { clad(0.92); g.box(f, (s0 + s1) / 2 - 0.3, h1 - 0.7, 0, (s0 + s1) / 2 + 0.3, h1, d * 0.9, SHELL | F_BOTTOM); }
          } else if (v === 0) { // louvred bay
            g.surf('louvre', shadeHex(col, 0.7), 0.8); g.rect(f, s0, h0 + 0.3, s1, h1 - 0.3, d * 0.4);
            clad(0.9); for (let h = h0 + 0.8; h < h1 - 0.5; h += 0.7) rail(g, f, s0, s1, [[h, d * 0.4], [h + 0.05, d * 0.6], [h + 0.35, d * 0.4]]);
          } else if (v === 1) { // solid panel beside the glass
            clad(0.85); g.box(f, s0, h0 + 0.3, 0, s0 + (s1 - s0) * 0.35, h1 - 0.3, d * 0.45, SHELL, 0.7);
          } else if (v === 2 && green) hedge(t, f, s0 + 0.1, s1 - 0.1, h0 + 0.3, d * 0.4, rr, 2.2, 0.5);
          else { metal(); const k = Math.max(1, Math.round((s1 - s0) / 1.6)); for (let q = 1; q < k; q++) { const s = s0 + ((s1 - s0) * q) / k; post(g, f, h0, h1, boxPr(s - 0.05, s + 0.05, 0.18)); } }
        });
        break;
      }
      case 'fins': {
        if (wide) for (let i = 0; i <= cnt; i++) if (i % 3 === 0 || i === cnt) pier(marks[i], 0.7, d);
        clad(1.05);
        const st = lod ? 4 : rich ? 1.1 : 2.2;
        for (let s = 0.6, i = 0; s < L - 0.4; s += st, i++) {
          if (lod) { g.rect(f, s, a, s + 0.8, top, d * 0.7); continue; }
          const dd = d * (0.6 + 0.4 * Math.abs(Math.sin(i * 0.45 + t.seed)));
          post(g, f, a, top, boxPr(s - 0.07, s + 0.07, dd));
        }
        if (!lod) { metal(); for (let j = 1; j < rows; j++) rail(g, f, 0, L, boxPr(lv[j] - 0.2, lv[j] + 0.2, 0.3)); }
        break;
      }
      case 'blades': {
        if (wide) for (let i = 0; i <= cnt; i++) if (i % 2 === 0 || i === cnt) pier(marks[i], 0.6, d);
        for (let j = 1; j < rows; j++) slab(lv[j], 0.25, d);
        if (!rich) break;
        clad(0.92);
        for (let j = 0; j < rows; j++) for (let q = 0; q < 4; q++) { const h = lv[j + 1] - 0.6 - q * 0.45; if (h > lv[j] + 1.2) rail(g, f, 0.2, L - 0.2, [[h, 0.25], [h + 0.04, d * 0.9], [h + 0.22, 0.25]]); }
        break;
      }
      case 'terraces': {
        for (let j = 1; j < rows; j++) { clad(); slab(lv[j] + 0.1, 0.4, d); }
        if (lod) { g.surf('foliage', GREEN[1], 0.9); for (let j = 1; j < rows; j++) g.rect(f, 0.3, lv[j] + 0.5, L - 0.3, lv[j] + 1.4, d * 0.7); break; }
        g.surf({ scan: 'paint', color: '#d0d0cc' });
        if (wide) for (let i = 1; i < cnt; i++) post(g, f, a, top, boxPr(marks[i] - 0.3, marks[i] + 0.3, d * 0.5));
        if (rich && wide) cells((s0, s1, h0, _h1, i, j) => { if (j > 0 && (i + j) % 4 !== 3 && !over()) hedge(t, f, s0, s1, h0 + 0.5, d * 0.6, rr, 2.4, 0.75); }, 0.35);
        break;
      }
      case 'facets': {
        // folded triangular panels with glazed gaps
        if (!wide) break;
        const k = Math.max(1, Math.round(L / (lod ? 8 : 3))), w = L / k, m = lod ? 1 : Math.max(1, Math.round((top - a) / 3)), hh = (top - a) / m;
        for (let i = 0; i < k; i++) for (let j = 0; j < m; j++) {
          if (!lod && m > 1 && (i + j * 2) % 7 < 2) continue;
          const s0 = i * w, s1 = s0 + w, h0 = a + j * hh, h1 = h0 + hh;
          if (!rich || over()) { clad(0.9 + ((i + j) % 3) * 0.1); g.rect(f, s0, h0, s1, h1, 0.4); continue; }
          const c = at(f, s0 + w * ((i + j) % 2 ? 0.35 : 0.65), h0 + hh * 0.5, 1.0), A = at(f, s0, h0, 0.3), B = at(f, s1, h0, 0.3), C = at(f, s1, h1, 0.3), D = at(f, s0, h1, 0.3);
          clad(1); g.face3(A, B, c); g.color(shadeHex(col, 0.86)); g.face3(B, C, c); g.color(shadeHex(col, 1.1)); g.face3(C, D, c); g.color(shadeHex(col, 0.95)); g.face3(D, A, c);
        }
        break;
      }
      case 'lattice': {
        // dense screen of thin kinked branches over faceted grey panels, after Twenty Anson
        const st = lod ? 1.8 : 0.6, dd = d * 0.8, w = lod ? 0.22 : 0.07, tiers = Math.max(1, Math.round((top - a) / 2.3)), th = (top - a) / tiers;
        g.surf({ mat: 'paint', color: '#6e7074' }); g.rect(f, 0, a, L, top, 0.25);
        if (!lod) {
          const k = Math.max(1, Math.round(L / 2.2)), cw = L / k, m = Math.max(1, Math.round((top - a) / 2.2)), ch = (top - a) / m;
          for (let i = 0; i < k; i++) for (let j = 0; j < m; j++) {
            const A = at(f, i * cw, a + j * ch, 0.27), B = at(f, (i + 1) * cw, a + j * ch, 0.27), C = at(f, (i + 1) * cw, a + (j + 1) * ch, 0.27), D = at(f, i * cw, a + (j + 1) * ch, 0.27);
            const M = at(f, (i + rr.range(0.3, 0.7)) * cw, a + (j + rr.range(0.3, 0.7)) * ch, 0.55);
            [A, B, C, D].forEach((q, n) => { g.color(shadeHex('#6e7074', rr.range(0.85, 1.18))); g.face3(q, [B, C, D, A][n], M); });
          }
        }
        g.surf('paint', '#b0a48c');
        const depth = rich ? 0.16 : 0, cntL = Math.max(1, Math.round(L / st)), sp = L / cntL;
        for (let i = 0; i < cntL; i++) {
          const s = (i + 0.5) * sp;
          if (lod) { g.rect(f, s - w, a, s + w, top, dd); continue; }
          const ww = i % 5 === 0 ? w * 1.5 : w, o = dd + (i % 2) * 0.04;
          if (i % 5 === 0) { strut(g, f, s, a, s, top, ww, o, depth); continue; }
          let x = s, h = a;
          for (let j = 0; j < tiers; j++) {
            if (rr.chance(0.3)) continue;
            const mid = Math.max(h + 0.1, a + (j + rr.range(0.1, 0.5)) * th), x1 = clamp(x === s ? s + sp * (rr.chance(0.5) ? 1 : -1) * rr.range(0.7, 1.3) : s, 0.2, L - 0.2), up = Math.min(top - 0.1, mid + Math.abs(x1 - x) * rr.range(0.8, 1.3));
            if (up <= mid) continue;
            strut(g, f, x, h, x, mid, ww, o, depth); strut(g, f, x, mid - 0.04, x1, up + 0.04, ww, o, depth);
            // short spurs tying neighbouring branches together
            if (rr.chance(0.35)) { const e = clamp(x1 + (x1 > x ? 1 : -1) * sp * rr.range(1, 2), 0.1, L - 0.1); strut(g, f, x1, up, e, rr.chance(0.5) ? up : Math.min(top, up + Math.abs(e - x1)), w * 0.8, o - 0.02, depth); }
            x = x1; h = up;
          }
          strut(g, f, x, h, x, top, ww, o, depth);
        }
        break;
      }
      case 'stripes': {
        // polished stone cut by continuous black strips, with a projecting central bay
        const k = Math.max(1, Math.round(L / 6)), w = L / k, beige = '#bca484', black = '#1e1f22';
        const stone = (c: Hex) => g.surf({ mat: 'paint', scan: 'plaster', color: c, rough: -1 });
        stone(beige); g.rect(f, 0, a, L, top, 0.3);
        if (!lod) { g.surf('paint', shadeHex(beige, 0.8)); for (let h = a + 3; h < top - 1; h += 3.5) g.rect(f, 0, h, L, h + 0.02, 0.31); }
        stone(black);
        for (let i = 0; i < k; i++) g.rect(f, (i + 0.55) * w, a, (i + 0.9) * w, top, 0.34);
        // thin paired lines across the beige bays only
        if (!lod) for (let j = 1; j < rows; j++) for (let i = 0; i < k; i++) for (const o of [-0.2, 0.15]) g.rect(f, i * w, lv[j] + o, (i + 0.55) * w, lv[j] + o + 0.1, 0.33);
        if (L > 24) {
          const c = L / 2, hw = 5;
          stone(shadeHex(beige, 1.04)); g.box(f, c - hw, a + 3, 0, c + hw, top, d, lod ? F_FRONT : SHELL | F_BOTTOM, 0.8);
          stone(black); for (const o of [-1, 1]) g.rect(f, c + o * (hw - 0.8) - 0.8, a + 3, c + o * (hw - 0.8) + 0.8, top, d + 0.02);
          g.rect(f, c - 2, top - 6, c + 2, top - 2, d + 0.02);
          stone(shadeHex(beige, 1.08)); g.box(f, c - 2.2, a, 0, c + 2.2, a + 9, d * 0.8, lod ? F_FRONT : SHELL, 0.8);
          stone(black); g.rect(f, c - 1.3, a, c + 1.3, a + 8, d * 0.8 + 0.02);
        }
        break;
      }
      case 'green': {
        // planting spreads over the whole screen, thinning toward its foot
        if (wide) for (let i = 0; i <= cnt; i += 2) pier(marks[i], 0.6, d);
        metal(); g.rect(f, 0, a, L, top, d * 0.4);
        if (!wide) break;
        // the allowance is shared across every face, so the planting stays even all round
        const total = use.reduce((m, q) => m + q.e.len * (y1 - q.lo), 0), cap = t.high ? 20000 : 11000;
        const step = Math.max(t.high ? 0.9 : 1.1, Math.sqrt((total * 0.6 * 7.5) / cap));
        const foot = (x: number) => a + (top - a) * (0.04 + 0.3 * (0.5 + 0.5 * Math.sin(x * 0.3 + fc.e.i * 2) * Math.cos(x * 0.11 + t.seed)));
        for (let i = 0; i < cnt; i += 2) {
          const s0 = marks[i] + 0.3, s1 = marks[Math.min(cnt, i + 2)] - 0.3; if (s1 - s0 < 1.5) continue;
          if (lod) { g.surf({ mat: 'foliage', color: GREEN[(i + fc.e.i) % 4], ao: 0.9 }); g.rect(f, s0, foot(s0), s1, top, d * 0.6); continue; }
          greenWall(g, f, s0, s1, a, top, d * 0.5, rr, step, foot);
          for (let x = s0; x < s1 - 1; x += 2.5) { const h = foot(x + 1.2); trail(t, f, x, Math.min(s1, x + 2.5), h + 0.3, d * 0.55, Math.min(2.2, h - a + 0.6), rr); }
        }
        break;
      }
      case 'screen': break;
      default: { const never: never = kind; void never; }
    }
    if (rich && wide && seen.has(fc.e.i) && t.part.area > 400 && !own(kind) && kind !== 'facets' && kind !== 'green' && lo < 0.1 && top - a > 3) {
      // the first storey over the street: tenant lettering on the slab edge and a planted ledge
      const sr = new Rng(t.seed + fc.e.i * 29 + 11);
      for (let i = sr.int(0, 2); i < cnt && signs > 0; i += sr.int(3, 6)) {
        const s0 = marks[i] + pw / 2, s1 = marks[i + 1] - pw / 2, w = Math.min(5.5, s1 - s0 - 1); if (w < 3) continue;
        const [text, bg, fg, face] = UPSTAIRS[(up0 + signs) % UPSTAIRS.length], c = (s0 + s1) / 2, y = a + 0.15;
        g.surf({ mat: 'paint', color: bg }); g.box(f, c - w / 2, y, d * 0.6, c + w / 2, y + 1.1, d + 0.1, ALL5, 0.8);
        const sh = Math.min(0.9, (w - 0.4) / (text.length * 0.75));
        g.sign(f, c - w / 2 + 0.1, y + 0.55 - sh / 2, c + w / 2 - 0.1, y + 0.55 + sh / 2, d + 0.11, { text, fg, face, glow: 2, pad: 0.12 });
        signs--;
      }
      if (green && kind !== 'terraces' && rows > 1) clipped(g, f, 0.4, L - 0.4, lv[1] + 0.3, d * 0.6, 0.7, 0.6, sr);
    }
    if (!rich && !(kind === 'green' && !lod)) continue;
    // small accent lights in loose groups along the slab edges
    const lr = new Rng(t.seed + fc.e.i * 17 + 3), ink = t.ch?.fx.warm !== undefined && t.ch.fx.warm < 0.2 ? '#e4ecff' : '#ffe6c8';
    for (let j = 0; j < rows; j++) {
      if (j && (!green || kind === 'green')) break; const h = j ? lv[j] - 0.3 : -0.5; if (!j && lo > 0.1) continue;
      for (let x = lr.range(1, 5); x < L - 1; x += lr.range(5, 11)) for (let q = lr.int(1, 3), y = x; q > 0 && y < L - 0.8; q--, y += lr.range(1.2, 3)) { g.light(ink, lr.range(0.8, 1.8)); g.box(f, y - 0.1, h - 0.03, d * 0.7, y + 0.1, h, d * 0.85, F_BOTTOM | F_FRONT, 1); }
    }
    // entrance emphasis: a taller portal over the door
    const front = fc.e.front ? t.ctx.frontages.find((q) => q.part === t.part.index && q.edge === fc.e.i && q.kind === 'lobby') : undefined;
    if (front && L > 20 && top - a > 5 && kind !== 'facets' && kind !== 'green' && !own(kind)) {
      const w = Math.min(7, L * 0.2), c = clamp(front.s + front.doors[0].along, w + 0.5, L - w - 0.5), dd = d + 0.5;
      clad(1.08);
      for (const s of [c - w, c + w - 0.8]) { post(g, f, -0.5, H + 0.6, bevPr(s, s + 0.8, dd, 0.12)); g.box(f, s, H + 0.6, 0, s + 0.8, H + 0.61, dd, F_TOP); }
      rail(g, f, c - w + 0.8, c + w - 0.8, bevPr(H - 0.4, H + 0.6, dd - 0.03, 0.1));
      g.light('#ffd8a0', 1.6); g.box(f, c - w + 0.9, H - 0.43, dd - 0.4, c + w - 0.9, H - 0.4, dd - 0.2, F_BOTTOM, 1);
    }
    // close tier: joints, rails and finer louvres
    if (wide && g.closeTris - t.closeStart < t.closeBudget * 0.5) for (let s = 0; s < L - 1; s += 30) {
      const e = Math.min(L, s + 30);
      closeOnly(t.ctx, () => {
        if (kind === 'terraces') { metal(); for (let j = 1; j < rows; j++) railing(g, f, s + 0.2, e - 0.2, lv[j] + 0.5, d - 0.1, { height: 0.7, post: 2, rails: 2 }); }
        else if (kind === 'blades') { clad(0.85); for (let j = 0; j < rows; j++) louvres(g, f, { s0: s + 0.2, s1: e - 0.2, h0: lv[j] + 0.3, h1: lv[j] + 1.1 }, d * 0.7, 0.2, 0.2); }
        else if (kind === 'bays' || kind === 'classic') {
          clad(0.6);
          for (const m of marks) if (m >= s && m < e) { const x = clamp(m - pw / 2, 0, L - pw); for (let h = a + 1.2; h < top - 0.3; h += kind === 'classic' ? 0.9 : 1.8) g.rect(f, x + 0.1, h, x + pw - 0.1, h + 0.04, d + 0.01); }
          metal(); for (let j = 0; j < rows; j++) if (kind === 'bays') rail(g, f, s, e, boxPr(lv[j + 1] - 1.2, lv[j + 1] - 1.12, 0.15));
        } else if (kind !== 'stripes') { clad(0.6); for (let x = s + 1.5; x < e; x += 3) g.rect(f, x, top + 0.15, x + 0.04, H - 0.1, d + 0.16); }
        if (!t.high) return;
        if (green && whole && L >= 8) trail(t, f, s + 0.8, e - 0.8, H + 1.5, 0.55, 1.4, new Rng(t.seed + s + 3));
        const cr = new Rng(t.seed + fc.e.i * 7 + s);
        // a few downlights under the cornice
        for (let x = s + cr.range(1, 4); x < e - 0.5; x += cr.range(3, 9)) { g.light(ink, cr.range(0.8, 1.5)); g.box(f, x - 0.1, top - 0.02, d * 0.55, x + 0.1, top, d * 0.55 + 0.2, F_BOTTOM, 1); }
        if (kind === 'facets' || own(kind)) return;
        if (kind !== 'green') { metal(); for (let j = 0; j < rows; j++) { const h = lv[j] + (lv[j + 1] - lv[j]) * 0.7; rail(g, f, s, e, boxPr(h - 0.04, h + 0.04, 0.2)); } }
        if (kind === 'fins') { metal(); for (let j = 1; j < rows; j++) rail(g, f, s, e, [[lv[j] - 0.06, d * 0.3], [lv[j] - 0.06, d * 0.55], [lv[j] + 0.06, d * 0.55], [lv[j] + 0.06, d * 0.3]]); }
        if (kind === 'bays' || kind === 'classic') {
          // sills and soffit slats in every bay
          clad(1.05); for (let j = 0; j < rows; j++) rail(g, f, s, e, bevPr(lv[j] + 0.3, lv[j] + 0.42, d * 0.6, 0.03));
          g.surf({ scan: 'timber', color: '#7a5e46' });
          for (let j = 0; j < rows; j++) for (let x = s + 0.3; x < e - 0.2; x += 0.6) g.box(f, x, lv[j + 1] - 0.42, 0, x + 0.12, lv[j + 1] - 0.3, d * 0.7, SHELL | F_BOTTOM, 0.8);
        }
        if (kind === 'terraces' || (kind === 'bays' && green)) {
          // fuller planting
          g.surf({ mat: 'foliage', color: GREEN[0], ao: 0.9 });
          cells((s0, s1, h0, h1, i, j) => {
            if (s1 < s || s0 > e) return;
            if (kind === 'bays') { if ((i * 7 + j * 3 + (t.seed % 5)) % 6 !== 2 || s0 < s || s0 >= e) return; trail(t, f, s0 + 0.2, s1 - 0.2, h0 + 0.4, d * 0.75 + 0.03, 1.2, cr); return; }
            if (j === 0 || (i + j) % 4 === 3) return;
            if (kind === 'terraces') trail(t, f, Math.max(s0, s), Math.min(s1, e), h0 + 0.6, d + 0.03, 1.3, cr);
            for (let x = Math.max(s0, s) + 0.4; x < Math.min(s1, e) - 0.3; x += 0.9) {
              g.color(GREEN[cr.int(0, 3)]);
              if (cr.chance(0.4)) { const q = at(f, x, h0 + 0.55, d * 0.8); bush(t, q[0], q[1], q[2], cr.range(0.35, 0.55), cr, 3); }
            }
          }, 0.35);
        }
      });
    }
  }
  if (green && whole) for (const fc of use) {
    if (fc.e.len < 8) continue;
    if (lod) { g.surf('foliage', GREEN[1], 0.9); g.rect(fc.f, 0.5, H - 0.2, fc.e.len - 0.5, H + 1.6, 0.3); continue; }
    clad(0.9); g.box(fc.f, 0.5, H, -0.8, fc.e.len - 0.5, H + 1.4, 0.5, SHELL | F_TOP, 0.85);
    if (g.triCount - start < allow * 1.2) hedge(t, fc.f, 0.7, fc.e.len - 0.7, H + 1.4, -0.1, r, 2.6, 0.8);
    else { g.surf('foliage', GREEN[1], 0.9); g.box(fc.f, 0.7, H + 1.4, -0.6, fc.e.len - 0.7, H + 2.1, 0.3, SHELL | F_TOP, 0.85); }
  }
}
