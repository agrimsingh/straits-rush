// The office tower: recessed window strips, a glazed centre and a bracketed crown.
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { LOCAL } from '../../api';
import type { Hole, Kit } from './kit';
import { M, office, sunk, vary, washed } from './look';
import { logo, LOGO_ASPECT, rnd, surround, tileCut } from './parts';
import { C0, C1, F, F0, FL, FLOORS, ring, ROOF, TN, TOWER, TU0, TU1, TV0, TV1, TW } from './plan';

const PITCH = 3.3, SW = 2.4, DEP = 0.28, TOPW = F0 + FL * FLOORS;
const WIN: Hole = [-0.6, 1.0, 0.6, 3.25];

/** Night wash strength at height h. */
const washAt = (h: number, k: number) => k * (0.1 + 0.9 * Math.exp(-Math.max(0, h - 24) / 16));

function room(r = rnd()): HeroWindow {
  const on = r.chance(0.12);
  return office(r.int(1, 9000), on ? r.range(0.3, 0.6) : 0, { room: r.pick(['office', 'office', 'office-open', 'meeting'] as const), kelvin: r.pick([3500, 4200, 5000]), blind: r.chance(0.25) ? r.range(0.2, 0.7) : 0 });
}

function winModule(k: Kit, rich: boolean) {
  return k.mod(rich ? 'twin' : 'twin2', (q) => {
    const [a, b, c, e] = WIN, g = -0.18;
    q.use(sunk(M.trim, 0.85)); q.reveal(LOCAL, a, b, c, e, g, 0);
    q.pane(LOCAL, a, b, c, e, g, office(1));
    q.use(M.trim); surround(q, LOCAL, WIN, 0, 0.15, 0.08, !rich);
    q.use(M.frame); q.box(LOCAL, a, e - 0.62, g, c, e - 0.55, g + 0.06, rich ? 49 : 1);
  });
}

/** Wall quad split per half storey when washed, so the light fades upward. */
function skin(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface, w: number, holes: Hole[] = []) {
  if (!w) { k.use(m); k.wall(f, s0, h0, s1, h1, d, holes); return; }
  const n = Math.max(1, Math.round((h1 - h0) / (k.near ? 2.1 : 6)));
  for (let i = 0; i < n; i++) {
    const a = h0 + ((h1 - h0) * i) / n, b = h0 + ((h1 - h0) * (i + 1)) / n;
    k.use(washed(m, Math.round(washAt((a + b) / 2, w) * 20) / 20)); k.wall(f, s0, a, s1, b, d, holes);
  }
}

/** A run of `n` recessed strips centred on c. */
function strips(k: Kit, f: HeroFrame, s0: number, s1: number, c: number, n: number, w: number, rich: boolean) {
  const a = c - (n * PITCH) / 2 + (PITCH - SW) / 2, b = a + (n - 1) * PITCH + SW;
  if (k.far) {
    skin(k, f, s0, F0, a - 0.45, TOPW, 0, M.tower, w); skin(k, f, b + 0.45, F0, s1, TOPW, 0, M.tower, w);
    k.pane(f, a - 0.45, F0, b + 0.45, TOPW, 0, office(7, 0.5, { cell: [PITCH, FL], litShare: 0.12, frame: [0.62, 0.45], frameColor: '#c4b7ab' }));
    return;
  }
  skin(k, f, s0, F0, a, TOPW, 0, M.tower, w); skin(k, f, b, F0, s1, TOPW, 0, M.tower, w);
  for (let i = 0; i < n; i++) {
    const x0 = a + i * PITCH, x1 = x0 + SW, cx = x0 + SW / 2;
    if (i) skin(k, f, x0 - (PITCH - SW), F0, x0, TOPW, 0, M.tower, w);
    const side = { ...sunk(M.trim, 0.9), bounce: 0.5 };
    for (const [x, dir] of [[x0, 1], [x1, -1]] as const) {
      if (w) for (let j = 0; j < FLOORS; j += k.near ? 1 : 3) {
        const y0 = F0 + j * FL, y1 = Math.min(TOPW, y0 + (k.near ? 1 : 3) * FL);
        k.use(washed(side, Math.round(washAt(y0 + 2, w) * 0.8 * 20) / 20)); k.side(f, x, -DEP, 0, y0, y1, dir);
      } else { k.use(side); k.side(f, x, -DEP, 0, F0, TOPW, dir); }
    }
    k.use(sunk(M.trim, 0.65)); k.floor(f, x0, -DEP, x1, 0, TOPW, true);
    if (!k.near) {
      k.use(washed(vary(M.tower, 0.93), w * 0.5)); k.rect(f, x0, F0, x1, TOPW, -DEP);
      k.pane(f, cx - 0.6, F0, cx + 0.6, TOPW, -DEP + 0.05, office(11 + i, 0.5, { cell: [1.2, FL], litShare: 0.12, frame: [0.05, 0.42], frameColor: '#c9bdb2' }));
      continue;
    }
    const mod = winModule(k, rich);
    for (let j = 0; j < FLOORS; j++) {
      const y = F0 + j * FL, o: Hole = [cx + WIN[0], y + WIN[1], cx + WIN[2], y + WIN[3]];
      k.use(washed(M.strip, Math.round(washAt(y + 2, w) * 0.9 * 20) / 20));
      // Four pieces of the storey tile around the opening.
      tileCut(k, f, [x0, y, x1, y + FL], o, -DEP);
      const s = washed(M.trim, Math.round(washAt(y + 2, w) * 0.9 * 20) / 20);
      k.put(mod, f, cx, y, -DEP, s.glow ? { win: room(), surf: { glow: s.glow, glowColor: s.glowColor } } : { win: room() });
    }
  }
}

/** Glazed centre: tall strips of curtain wall between stone mullions. */
function curtain(k: Kit, f: HeroFrame, s0: number, s1: number, w: number, rich: boolean) {
  const n = Math.round((s1 - s0) / 6.4), g = (s1 - s0) / n, dep = 0.6;
  const glass = (seed: number, lit: number, o: Partial<HeroWindow> = {}) => office(seed, lit, { room: 'office-open', tint: '#58708a', depth: 8, reflect: 0.7, grade: { gain: 1.4, chroma: 0.35, steady: 0.7 }, ...o });
  if (!k.near) {
    k.pane(f, s0, F0, s1, TOPW, k.far ? 0 : -dep, glass(5, 0.5, { cell: [g / 3, FL], litShare: 0.12, frame: [0.3, 0.12], frameColor: '#c8bbae' }));
    if (!k.far) { k.use(sunk(M.trim)); k.reveal(f, s0, F0, s1, TOPW, -dep, 0); for (let i = 1; i < n; i++) { k.use(washed(M.trim, w * 0.5)); k.box(f, s0 + i * g - 0.6, F0, -dep, s0 + i * g + 0.6, TOPW, 0, 13); } }
    return;
  }
  k.use(sunk(M.trim, 0.7)); k.reveal(f, s0, F0, s1, TOPW, -dep, 0);
  for (let i = 0; i < n; i++) {
    const x0 = s0 + i * g + 0.5, x1 = s0 + (i + 1) * g - 0.5, bw = (x1 - x0) / 3;
    for (let j = 0; j <= 3; j++) {
      const x = x0 + j * bw, hw = j === 0 || j === 3 ? 0.5 : 0.1;
      if (j === 3 && i < n - 1) continue;
      for (let q = 0; q < FLOORS; q += w ? 1 : FLOORS) {
        const y0 = F0 + q * FL, y1 = w ? y0 + FL : TOPW;
        k.use(washed(M.trim, Math.round(washAt(y0 + 2, w) * 20) / 20));
        k.box(f, x - hw, y0, -dep, x + hw, y1, hw > 0.4 ? 0 : -0.35, 13);
      }
    }
    for (let b = 0; b < 3; b++) for (let q = 0; q < FLOORS; q++) {
      const r = rnd(), y = F0 + q * FL, l = x0 + b * bw + (b ? 0.1 : 0.5), rr = x0 + (b + 1) * bw - (b < 2 ? 0.1 : 0.5);
      k.pane(f, l, y + 0.9, rr, y + FL, -dep, glass(r.int(1, 9000), r.chance(0.12) ? r.range(0.3, 0.55) : 0, { bars: [2, 1], frameColor: '#6a6e72', grade: { gain: 1.4, chroma: 0.35, steady: 0.7, bar: 0.06, recess: [0.3, 0.15] } }));
      k.use({ mat: 'spandrel', tint: '#56646f', rough: 0.3 }); k.rect(f, l, y, rr, y + 0.9, -dep);
      k.use(M.frame); k.box(f, l, y + 0.85, -dep, rr, y + 0.95, -dep + 0.08, rich ? 49 : 1);
      if (rich) k.box(f, l, y - 0.05, -dep, rr, y + 0.05, -dep + 0.08, 33);
    }
  }
}

/** Crown cornice with brackets. */
function cornice(k: Kit, f: HeroFrame, h: number, w: number, rich: boolean, e: number) {
  k.use(washed(M.trim, w));
  if (k.far) { k.box(f, 0, h, 0, f.len, h + 0.5, 0.35, 33); return; }
  if (!k.near) { k.box(f, -e * 0.3, h, 0, f.len + e * 0.3, h + 0.5, 0.35, 61); return; }
  k.mould(f, 0, f.len, [[0, h], [0.22, h], [0.22, h + 0.18], [0.4, h + 0.24], [0.4, h + 0.5], [0, h + 0.56]], e, e);
  const n = Math.round(f.len / 1.65), p = f.len / n;
  const m = k.mod(rich ? 'brk' : 'brk2', (q) => {
    q.use(M.trim);
    q.box(LOCAL, -0.14, -0.75, 0, 0.14, 0.3, 0.3, rich ? 61 : 45);
    if (rich) q.box(LOCAL, -0.1, -0.95, 0, 0.1, -0.75, 0.18, 45);
  });
  const s = washed(M.trim, w);
  for (let i = 0; i < n; i++) k.put(m, f, (i + 0.5) * p, h, 0, s.glow ? { surf: { glow: s.glow, glowColor: s.glowColor } } : {});
}

function crown(k: Kit, f: HeroFrame, w: number, rich: boolean, e: number, sign: boolean) {
  const cw = w * 0.3, L = f.len;
  skin(k, f, 0, TOPW, L, C0 + 0.5, 0, M.tower, w);
  cornice(k, f, C0, w * 0.35, rich, e); cornice(k, f, C1, cw, rich, e);
  const m = washed(M.tower, cw), n = Math.floor((L - 2.4) / 1.65), p = 1.65, a = (L - n * p) / 2, y0 = C0 + 1.0, y1 = C1 - 1.0;
  if (!k.near) {
    k.use(m); k.rect(f, 0, C0 + 0.5, a, C1 + 0.5); k.rect(f, L - a, C0 + 0.5, L, C1 + 0.5);
    k.rect(f, a, C0 + 0.5, L - a, y0); k.rect(f, a, y1, L - a, C1 + 0.5);
    k.pane(f, a, y0, L - a, y1, 0, office(3, 0, { cell: [p, y1 - y0], frame: [0.55, 0], frameColor: '#c8bbae' }));
  } else {
    const holes: Hole[] = Array.from({ length: n }, (_, i) => [a + i * p + 0.45, y0, a + i * p + 1.2, y1]);
    k.use(m); k.wall(f, 0, C0 + 0.5, L, C1 + 0.5, 0, holes);
    for (const o of holes) {
      k.use(sunk(M.trim, 0.7)); k.reveal(f, ...o, -0.25, 0);
      k.pane(f, ...o, -0.25, office(21, 0, { room: 'plant', bars: [1, 4], frameColor: '#8a8c8e', grade: { gain: 1.7, chroma: 0.4, steady: 0.7, bar: 0.07, recess: [0.2, 0.2] } }));
    }
  }
  k.use(m); k.rect(f, 0, C1 + 0.5, L, ROOF);
  k.use(washed(M.trim, cw));
  if (!k.far) k.mould(f, 0, L, [[0, ROOF - 0.45], [0.2, ROOF - 0.4], [0.2, ROOF], [-0.5, ROOF], [-0.5, ROOF - 1.2]], e, e);
  if (sign) { const H = 3.8, c = L > 40 ? L / 2 : L * 0.6; logo(k, f, c - (H * LOGO_ASPECT) / 2, C1 - 0.3, H, 0.42, undefined, !rich); }
}

interface Face { f: HeroFrame; kind: 'end' | 'wing' | 'side' | 'mid' | 'rear'; w: number; rich: boolean; e: number }

export function tower(k: Kit) {
  const faces: Face[] = [
    { f: F(TU0, TV0, TU0, TV1), kind: 'end', w: 1.1, rich: true, e: 1 },
    { f: F(TU1, TV1, TU1, TV0), kind: 'end', w: 1, rich: false, e: 1 },
    { f: F(TU0 + TW, TV0, TU0, TV0), kind: 'wing', w: 0, rich: true, e: 1 },
    { f: F(TU1, TV0, TU1 - TW, TV0), kind: 'wing', w: 0, rich: true, e: 1 },
    { f: F(TU0 + TW, TN, TU0 + TW, TV0), kind: 'side', w: 0.8, rich: true, e: 0 },
    { f: F(TU1 - TW, TV0, TU1 - TW, TN), kind: 'side', w: 0.8, rich: true, e: 0 },
    { f: F(TU1 - TW, TN, TU0 + TW, TN), kind: 'mid', w: 1, rich: true, e: 0 },
    { f: F(TU0, TV1, TU1, TV1), kind: 'rear', w: 0, rich: false, e: 1 },
  ];
  for (const { f, kind, w, rich, e } of faces) {
    const L = f.len;
    k.use(M.tower); k.rect(f, 0, 12, L, F0);
    if (kind === 'end') strips(k, f, 0, L, L / 2, 5, w, rich);
    else if (kind === 'wing') strips(k, f, 0, L, L / 2, 3, w, rich);
    else if (kind === 'side') {
      // Blank return of the wing, articulated with shallow pilasters.
      skin(k, f, 0, F0, L, TOPW, 0, M.tower, w);
      if (k.near) for (const x of [L * 0.3, L * 0.7]) for (let j = 0; j < FLOORS; j++) {
        const y = F0 + j * FL; k.use(washed(M.trim, Math.round(washAt(y + 2, w) * 20) / 20)); k.box(f, x - 0.35, y, 0, x + 0.35, y + FL, 0.25, 13);
      }
    }
    else if (kind === 'mid') { skin(k, f, 0, F0, 1.5, TOPW, 0, M.tower, w); skin(k, f, L - 1.5, F0, L, TOPW, 0, M.tower, w); curtain(k, f, 1.5, L - 1.5, w, rich); }
    else { strips(k, f, 0, TW, TW / 2, 3, 0, false); curtain(k, f, TW, L - TW, 0, false); strips(k, f, L - TW, L, L - TW / 2, 3, 0, false); }
    crown(k, f, w, rich, e, kind === 'end' || kind === 'rear');
  }
  k.use(M.deck); k.cap(ring(TOWER), k.far ? ROOF : ROOF - 1.2);
  if (!k.far) {
    k.use({ mat: 'louvre', tint: '#9a948c', rough: 0.6 }); k.prism(ring([[58, 16], [82, 16], [82, 24], [58, 24]]), ROOF - 1.2, ROOF + 1.5);
  }
}
