// Ground levels on the other three sides: the car-park ramp, the North Bridge Road shops and the service walls.
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { riverFront } from './front';
import { litArt } from './glaze';
import { ALL, at, bbox, blades, BOX, cassettes, extrude, F, face, flat, hash, post, rectRing, side, tube, turn, wallWith } from './kit';
import { H, M, PL, S, vary } from './look';
import type { C } from './look';
import { acMod, binMod, cabinet, cctvMod, doors, downlight, downpipe, meter, railing, screen, vent } from './props';

type Kind = 'lobby' | 'shop' | 'clinic';
const ROOM: Record<Kind, HeroWindow['room']> = { lobby: 'lobby', shop: 'shop', clinic: 'office' };
const paint = (t: string, o: Partial<HeroSurface> = {}) => S('paint', t, { rough: 0.55, wear: 0.25, ...o });

const far = (kind: Kind, w: number, h: number, lit = 0.35): HeroWindow => ({ room: ROOM[kind], lit, kelvin: 4200, bars: [Math.max(1, Math.round(w / 1.5)), h > 3.2 ? 2 : 1], frameColor: '#3b3e40', photo: 'shop' });

/** Shopfront with a door pair over an interior-mapped room. */
function front(c: C, f: HeroFrame, s0: number, s1: number, y: number, top: number, d: number, kind: Kind, seed: number, fr: HeroSurface = M.frame) {
  const m = c.m;
  if (c.lod) { m.pane(f, s0, y, s1, top, d, far(kind, s1 - s0, top - y)); return; }
  const w = s1 - s0, dw = w < 3.2 ? 1.4 : 2.0, off = w < 4.5 ? 0 : (hash(seed, 3) < 0.5 ? -1 : 1) * (w / 2 - 1.5), mid = (s0 + s1) / 2 + off, dh = Math.min(2.5, top - y - 0.3);
  m.pane(f, s0, y, s1, top, d - 0.02, {
    room: ROOM[kind], tint: '#5a5e5e', lit: +(0.3 + hash(seed, 4) * 0.25).toFixed(2), kelvin: 3800 + Math.round(hash(seed, 5) * 8) * 100,
    reflect: 0.2, depth: 6, seed: 400 + seed, photo: 'shop',
  });
  doors(m, f, mid, y, d, dw, dh, false, fr);
  screen(m, f, s0, mid - dw / 2 - 0.05, y, top, d, 1.5, dh, false, fr); screen(m, f, mid + dw / 2 + 0.05, s1, y, top, d, 1.5, dh, false, fr);
  if (top - y > 4) { m.use(fr); m.box(f, s0, y + 3.9, d - 0.04, s1, y + 3.98, d + 0.05, 49); }
}

/** Lettering fixed straight to a wall. */
function letters(c: C, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color = '#4a4c4e') {
  if (c.lod < 2) c.m.sign(f, s0, h0, s1, h1, d + 0.04, { text, color, glow: 0.25, weight: 700 });
}

function column(c: C, f: HeroFrame, s: number, d: number, y0: number, y1: number, surf: HeroSurface, w = 0.6, foot: HeroSurface = M.granite) {
  const m = c.m, r = w / 2;
  if (c.lod === 2) return;
  m.use(surf);
  if (c.lod) { m.box(f, s - r, y0, d - r, s + r, y1, d + r, 13); return; }
  post(m, f, s - r, d - r, s + r, d + r, y0 + 0.45, y1, 0.05);
  m.use(foot); post(m, f, s - r - 0.02, d - r - 0.02, s + r + 0.02, d + r + 0.02, y0, y0 + 0.45, 0.05, true);
}

function spill(m: HeroMesh, f: HeroFrame, s: number, y: number, d: number, color: string, live = false) {
  m.light({ pos: at(f, s, y, d), color, intensity: 1.2, range: 11, dir: [f.n[0] * 0.5, -0.87, f.n[1] * 0.5], cone: 1.2, live: live || undefined });
}

const CC = [0, 1, 2, 3, 4].map((i) => vary(M.clad, 60 + i, 0.016));

/** Cantilevered canopy slab with a deep fascia and ribbed soffit. */
function canopy(c: C, f: HeroFrame, s0: number, s1: number, out: number, back: number, ribs = true) {
  const m = c.m, y0 = c.g + H.can0, y1 = c.g + H.can1;
  m.use(M.clad);
  if (c.lod) {
    const lift = ribs && c.lod === 1 ? 0.35 : 0;
    m.box(f, s0, y0, back, s1, y1, out, 13 | 16); m.use(M.soffit); flat(m, f, s0, s1, back, out, y0 + lift, true);
    if (ribs && c.lod === 1) { m.use(M.beamC); for (let s = s0 + 0.6; s < s1 - 0.3; s += 4.8) m.box(f, s - 0.14, y0 + 0.02, back, s + 0.14, y0 + 0.35, out - 0.4, 44); }
    return;
  }
  cassettes(m, f, s0, y0 + 0.25, s1, y1 - 0.3, out, 2.6, 2, CC, M.joint, Math.round(s0) + 7);
  m.use(M.sill); extrude(m, f, s0, s1, [[out - 0.4, y0], [out - 0.08, y0], [out + 0.04, y0 + 0.1], [out + 0.04, y0 + 0.25], [out, y0 + 0.27]]);
  m.use(M.trim); extrude(m, f, s0, s1, [[out, y1 - 0.32], [out + 0.08, y1 - 0.28], [out + 0.08, y1 - 0.04], [out, y1]]);
  m.use(M.clad); side(m, f, s0, y0, y1, back, out, -1); side(m, f, s1, y0, y1, back, out, 1);
  m.use(M.roof); flat(m, f, s0, s1, back, out, y1);
  m.use(M.soffit); flat(m, f, s0, s1, back, out - 0.4, y0 + (ribs ? 0.35 : 0), true);
  if (ribs) {
    m.use(M.soffit); m.quad(at(f, s1, y0, out - 0.4), at(f, s0, y0, out - 0.4), at(f, s0, y0 + 0.35, out - 0.4), at(f, s1, y0 + 0.35, out - 0.4));
    m.use(M.beamC); for (let s = s0 + 0.6; s < s1 - 0.3; s += 1.6) m.box(f, s - 0.14, y0 + 0.02, back, s + 0.14, y0 + 0.35, out - 0.4, 12 | 32);
  }
}

/** Floor slab and walkway. */
function walk(c: C, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, y: number) {
  const m = c.m; m.use(M.paving); flat(m, f, s0, s1, d0, d1, y);
  if (c.lod < 2) { m.use(M.granite); m.box(f, s0, c.g - 0.6, d0, s1, y, d1, 13); }
}

/** Recessed band between canopy and upper podium. */
function slot(c: C, f: HeroFrame, s0: number, s1: number, d: number) {
  c.m.pane(f, s0, c.g + H.can1, s1, c.g + H.soffit, d, { room: 'office', tint: '#3a4044', lit: 0.45, litShare: 0.6, kelvin: 5500, cell: [4.5, 1], reflect: 0.4, bars: [3, 1], frameColor: '#3b3e40', photo: 'dim' });
}

/** Flight of steps down from a landing edge at d. */
function steps(c: C, f: HeroFrame, s0: number, s1: number, top: number, bot: number, d: number) {
  const m = c.m, n = Math.max(1, Math.round((top - bot) / 0.16)), r = (top - bot) / n;
  m.use(M.granite);
  if (c.lod) { m.box(f, s0, bot - 0.3, d, s1, (top + bot) / 2, d + n * 0.15, 29); return; }
  for (let i = 1; i < n; i++) { const y = top - i * r; extrude(m, f, s0, s1, [[d, bot - 0.3], [d + i * 0.32, bot - 0.3], [d + i * 0.32, y - 0.02], [d + i * 0.32 - 0.02, y], [d + (i - 1) * 0.32, y]], true); }
}

/** Open drive under the south-east corner. */
function ramp(c: C) {
  const m = c.m, g = c.g, sof = g + H.soffit, f = F(PL.u1, 0, PL.u1, -49), s1 = 10, back = -13.5;
  const T = (k: number): [number, number, number] => [f.t[0] * k, 0, f.t[1] * k];
  m.use(M.asphalt); flat(m, f, 0, s1, back, 0.4, g + 0.08);
  m.use({ ...M.wall, tint: '#8e8d88' }); m.rect(f, 0, g - 0.5, s1, sof, back);
  m.use(M.void); m.rect(f, 1.2, g + 2.6, 6, g + 5.2, back + 0.05);
  m.use(M.reveal); m.reveal(f, 1.2, g + 2.6, 6, g + 5.2, back, back + 0.8); m.box(f, 0.8, g + 5.2, back, 6.4, g + 5.7, back + 0.8, 61);
  m.use(M.wall); side(m, f, s1, g - 0.5, sof, back, -1, -1);
  // rising deck with parapets
  m.use(M.asphalt); face(m, at(f, 1.2, g + 0.1, -3), at(f, 6, g + 0.1, -3), at(f, 6, g + 2.6, back), at(f, 1.2, g + 2.6, back), [0, 1, 0]);
  m.use(M.sill);
  for (const s of [1.1, 6.1]) {
    for (const k of [-1, 1]) face(m, at(f, s + k * 0.12, g, -3), at(f, s + k * 0.12, g + 2.3, back), at(f, s + k * 0.12, g + 3.6, back), at(f, s + k * 0.12, g + 1.0, -3), T(k));
    face(m, at(f, s - 0.12, g + 1.0, -3), at(f, s + 0.12, g + 1.0, -3), at(f, s + 0.12, g + 3.6, back), at(f, s - 0.12, g + 3.6, back), [0, 1, 0]);
    m.rect(f, s - 0.12, g, s + 0.12, g + 1.0, -3);
  }
  face(m, at(f, 1.2, g + 0.1, back + 0.01), at(f, 6, g + 0.1, back + 0.01), at(f, 6, g + 2.6, back + 0.01), at(f, 1.2, g + 2.6, back + 0.01), [f.n[0], 0, f.n[1]]);
  for (const d of [-2.5, -9]) { column(c, f, 0.6, d, g, sof, M.wall, 0.8, M.foot); column(c, f, 6.7, d, g, sof, M.wall, 0.8, M.foot); }
  if (c.lod) return;
  // coffered soffit
  m.use(M.beamC);
  for (let d = -1.5; d > back; d -= 3) m.box(f, 0, sof - 0.6, d - 0.25, s1, sof, d + 0.25, 35);
  for (const s of [0.6, 3.6, 6.7]) m.box(f, s - 0.25, sof - 0.62, back, s + 0.25, sof, 0, 12 | 32);
  // lane arrows
  m.use(paint('#c8c6bc', { wear: 0.7 }));
  for (const s of [2.4, 4.8]) flat(m, f, s - 0.1, s + 0.1, -2.6, -0.6, g + 0.1);
  // barrier and headroom gantry
  m.use(M.plant); bbox(m, f, 7.3, g, -1.8, 7.7, g + 1.1, -1.4, 0.03, ALL);
  for (let i = 0; i < 4; i++) { m.use(i % 2 ? M.red : M.white); m.box(f, 7.7 + i * 0.5, g + 0.95, -1.65, 8.2 + i * 0.5, g + 1.05, -1.58, ALL); }
  for (let i = 0; i < 6; i++) { m.use(i % 2 ? M.red : M.white); m.box(f, 7.2 + i * 0.45, g + 2.4, -1.0, 7.65 + i * 0.45, g + 2.55, -0.9, ALL); }
  for (let i = 0; i < 6; i++) { m.use(i % 2 ? M.red : M.white); m.box(f, 9.8, g + i * 0.4, -1.0, 9.92, g + (i + 1) * 0.4, -0.9, 15); }
  // parking totem and painted kerb
  m.use(M.white); m.box(f, 8.4, g, -0.6, 9.2, g + 2.4, -0.3, 62);
  m.use(litArt('parking', 0.35, '#f0f4ff')); m.rect(f, 8.4, g + 0.8, 9.2, g + 2.4, -0.29);
  m.use(M.white); m.rect(f, 8.4, g, 9.2, g + 0.8, -0.3);
  for (let i = 0; i < 12; i++) { m.use(i % 2 ? M.red : M.white); m.box(f, 9.5, g, -3 - i * 0.8, 9.8, g + 0.25, -2.2 - i * 0.8, 29); }
  // services on the inner wall
  // wf: s runs from the back of the drive toward the street
  const wf = turn(f, s1, back, Math.PI / 2);
  m.place(acMod(m), wf, 6, g + 3.2, 0); m.place(acMod(m), wf, 8, g + 3.2, 0); meter(m, wf, 4, g + 1.1, 0, sof); downpipe(m, wf, 11, g, sof, 0);
  m.use(M.lampCool); for (const d of [-3, -6, -10.5]) flat(m, f, 4.5, 5.9, d, d + 0.15, sof - 0.03, true);
  m.light({ pos: at(f, 4, g + 5.5, -6), color: '#e8ecf0', intensity: 0.9, range: 12, spill: false });
}

// ---------------- North Bridge Road ----------------
function eastFront(c: C) {
  const m = c.m, g = c.g, f = F(PL.u1, 0, PL.u1, -49), sof = g + H.soffit, c0 = g + H.can0, r = g + 0.9, A = 10, B = 35, sd = -3.4;
  walk(c, f, A, 49, -6, 0.3, g + H.walk);
  canopy(c, f, A, B, 0.6, -6, false);
  slot(c, f, A, B, -5);
  m.use(M.marble); m.box(f, A, g, -6, B, r, sd + 0.3, 29);
  // Bose, then one long crawfort frontage
  const units: [string, number, number, HeroSurface, string][] = [['BOSE', A, A + 7, M.white, '#262626'], ['crawfort', A + 7, B, M.navy, '#eeeeea']];
  const top = r + 3.3;
  units.forEach(([t, s0, s1, b, col], i) => {
    m.use(vary(M.marble, 90 + i)); m.box(f, s0, r, sd - 0.5, s0 + 0.7, c0, sd + 0.2, 13);
    m.box(f, s1 - 0.5, r, sd - 0.5, s1, c0, sd + 0.2, 13);
    const a = s0 + 0.7, e = s1 - 0.5;
    m.use(b); m.box(f, a, top, sd - 0.2, e, c0, sd + 0.05, 33);
    if (c.lod < 2) {
      const [ta, tb] = i ? [e - 7, e - 1.5] : [a + 1.2, e - 1.2];
      m.sign(f, ta, top + 0.5, tb, c0 - 0.4, sd + 0.08, { text: t, color: col, glow: i ? 0.5 : 0.2, weight: 700 });
    }
    if (!c.lod) for (let s = s0 + 1.5; s < s1 - 1; s += 2.5) downlight(m, at(f, s, c0, -1.4), 0.14, M.lampSoft);
    if (i === 0) {
      m.use(M.reveal); m.reveal(f, a, r, e, top, sd - 0.4, sd); front(c, f, a, e, r, top, sd - 0.4, 'shop', 30, M.frameLite);
      return;
    }
    if (c.lod) { m.use(M.reveal); m.reveal(f, a, r, e, top, sd - 0.4, sd); m.pane(f, a, r, e, top, sd - 0.4, far('clinic', e - a, top - r)); return; }
    m.use(S('emissive', '#dcdcd8', { glow: 0.45, glowColor: '#f0ece4' })); m.rect(f, a + 0.2, top + 0.18, e - 0.2, top + 0.28, sd + 0.07);
    const p = a + 8;
    m.use(paint('#d6d6d2', { glow: 0.2 })); m.rect(f, a, r, p, top, sd);
    m.use(M.navy); m.rect(f, a, r, p, r + 0.5, sd + 0.02);
    m.sign(f, a + 0.6, r + 1.9, p - 0.6, r + 2.6, sd + 0.03, { text: 'LOCK-IN YOUR RATES', color: '#2c3450', glow: 0.1, font: 'condensed', weight: 700 });
    m.sign(f, a + 1.5, r + 1.1, p - 1.5, r + 1.6, sd + 0.03, { text: 'FINANCIAL PLANNING', color: '#6a6e78', glow: 0.1, weight: 500 });
    m.use(M.reveal); m.reveal(f, p, r, e, top, sd - 0.4, sd); front(c, f, p, e, r, top, sd - 0.4, 'lobby', 31);
  });
  if (!c.lod) {
    railing(m, f, A + 0.3, B - 0.2, r, sd + 0.2, 1.0, 0.4, M.railG); spill(m, f, 22, c0 - 0.3, -0.6, '#ffe0b8');
    cabinet(m, f, A + 9, g + H.walk, -2.4, 1.4, 1.6);
    m.place(cctvMod(m), f, A + 7.35, c0 - 0.5, sd + 0.2);
  }

  // Main entrance up a flight of steps.
  const e0 = B, e1 = 48.4, er = g + 1.2, ed = -8, et = er + 4.4;
  m.use(M.wall); side(m, f, e0, g, sof, ed, -1, 1); side(m, f, e1, g, sof, ed, -1.5, -1);
  m.use(M.granite); m.box(f, e0, g - 0.5, ed, e1, er, -4.6, 29);
  steps(c, f, e0 + 1.5, e1 - 4, er, g + H.walk, -4.6);
  m.use(M.marble); wallWith(m, f, e0, er, e1, sof, ed, [[e0 + 1.5, er, e1 - 2.5, et]]);
  m.reveal(f, e0 + 1.5, er, e1 - 2.5, et, ed - 0.8, ed);
  front(c, f, e0 + 1.5, e1 - 2.5, er, et, ed - 0.8, 'lobby', 5, M.steel);
  letters(c, f, e0 + 2.5, et + 0.6, e1 - 3.5, et + 1.2, ed, 'HIGH STREET CENTRE');
  column(c, f, e1 - 1.5, -2, g, sof, M.marble, 0.9);
  if (!c.lod) {
    for (let s = e0 + 2; s < e1 - 1; s += 2.6) for (const d of [-2.5, -6]) downlight(m, at(f, s, sof, d), 0.18);
    m.use(M.steel);
    for (const s of [e0 + 4.5, e1 - 6.5]) { tube(m, at(f, s, g + 1.2, -2.6), at(f, s, er + 0.95, -4.7), 0.03, 6); tube(m, at(f, s, g + 0.2, -2.7), at(f, s, g + 1.2, -2.7), 0.025, 5); tube(m, at(f, s, er, -4.65), at(f, s, er + 0.95, -4.65), 0.025, 5); }
    m.place(binMod(m), f, e0 + 0.8, er, ed + 0.6);
    spill(m, f, (e0 + e1) / 2, g + 5.5, -1.5, '#ffd8a8', true);
    // address on the pier and a blade sign on the column
    m.sign(f, B - 0.45, r + 2.4, B - 0.05, r + 3.0, sd + 0.23, { text: '1', color: '#2e2e2e', glow: 0.1, weight: 700 });
    const q = turn(f, e1 - 1.05, -2, -Math.PI / 2);
    m.use(M.white); m.box(q, -0.25, g + 1.8, 0, 0.25, g + 4.0, 0.08, BOX);
    m.sign(q, -0.18, g + 1.9, 0.18, g + 3.9, 0.1, { text: 'LOBBY', color: '#2e2e2e', vertical: true, glow: 0.25, weight: 700 });
  }
}

// ---------------- west and rear ----------------
const GC = [0, 1, 2, 3].map((i) => vary(M.pier, 110 + i, 0.025));

/** West side: grey cladding behind a white louvred fence. */
function westSide(c: C, f: HeroFrame, s0: number, s1: number) {
  const m = c.m, g = c.g, c0 = g + H.can0, d = -4.6, y = g + H.walk;
  canopy(c, f, s0, s1, 0.4, -6, true); slot(c, f, s0, s1, -5.5);
  const n = Math.round((s1 - s0) / 7.5), w = (s1 - s0) / n;
  walk(c, f, s0, s1, d - 0.5, -0.8, y);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w, h = i % 3 === 1 ? [a + 3, y, a + 4.8, y + 2.4] : [a + 1.6, y + 2.6, b - 1.6, y + 4.6];
    if (c.lod === 2) { m.use(M.pier); m.rect(f, a, y, b, c0, d); continue; }
    const e = d - 0.5;
    if (c.lod) { m.use(M.pier); wallWith(m, f, a, y, b, c0 + 0.35, d, [h]); }
    else {
      cassettes(m, f, a, y, h[0], c0 + 0.35, d, 1.6, 1.5, GC, M.joint, 400 + i); cassettes(m, f, h[2], y, b, c0 + 0.35, d, 1.6, 1.5, GC, M.joint, 410 + i);
      cassettes(m, f, h[0], y, h[2], h[1], d, 2, 1.4, GC, M.joint, 420 + i); cassettes(m, f, h[0], h[3], h[2], c0 + 0.35, d, 2, 1.4, GC, M.joint, 430 + i);
      m.use(M.pierFoot); for (const [p, q] of h[1] > y ? [[a, b]] : [[a, h[0]], [h[2], b]]) m.box(f, p, y, d, q, y + 0.4, d + 0.05, 17);
    }
    m.use(M.reveal); m.reveal(f, h[0], h[1], h[2], h[3], e, d);
    if (i % 3 === 1) {
      m.use(paint('#6e7274', { wear: 0.5 })); m.rect(f, h[0], h[1], h[2], h[3], e);
      if (!c.lod) { m.use(M.plantDark); m.box(f, a + 3.88, y, e, a + 3.92, y + 2.4, e + 0.04, 13); m.place(acMod(m), f, h[2] + 1.3, g + 3.0, d); meter(m, f, h[0] - 1.2, g + 1.0, d, c0); }
    } else {
      m.use(c.lod ? M.louvre : M.void); m.rect(f, h[0], h[1], h[2], h[3], e);
      if (!c.lod) { m.use(M.blade); blades(m, f, h[0], h[1], h[2], h[3], d - 0.12, 0.25, 0.2); }
    }
  }
  for (let i = 0; i <= n; i++) column(c, f, s0 + 0.4 + ((s1 - s0 - 0.8) * i) / n, -2.6, y, c0 + 0.35, GC[i % 4], 0.7, M.pierFoot);
  // louvred fence
  const fd = -1.0, fh = g + 2.6, k = Math.round((s1 - s0) / 2.6), kw = (s1 - s0) / k;
  m.use(M.dust); m.box(f, s0, g - 0.4, fd - 0.15, s1, g + 0.4, fd + 0.15, 19);
  if (c.lod === 2) { m.use(M.louvreLite); m.rect(f, s0, g + 0.4, s1, fh, fd); return; }
  m.use(M.white);
  for (let i = 0; i <= k; i++) m.box(f, s0 + i * kw - 0.07, g + 0.4, fd - 0.07, s0 + i * kw + 0.07, fh + 0.05, fd + 0.07, 31);
  m.box(f, s0, fh - 0.08, fd - 0.06, s1, fh, fd + 0.06, 51);
  m.use(S('aluminium', '#c4c6c4', { rough: 0.45, metal: 0.4, wear: 0.4 }));
  if (c.lod) { for (let h = g + 0.6; h < fh - 0.2; h += 0.6) m.box(f, s0, h, fd - 0.05, s1, h + 0.35, fd + 0.05, 51); return; }
  blades(m, f, s0, g + 0.5, s1, fh - 0.1, fd + 0.08, 0.2, 0.16);
  for (let i = 0; i < n; i += 2) { downlight(m, at(f, s0 + (i + 0.5) * w, c0 + 0.35, -2.4), 0.14, M.lampCool); }
  m.light({ pos: at(f, s1 - 8, c0 - 0.5, -3), color: '#e4ecf4', intensity: 0.7, range: 10, spill: false });
  vent(m, f, s0 + 6.5, g + 1.2, d, 0.8, 0.5);
  cabinet(m, f, s1 - 10, y, -3.6);
}

function rearSide(c: C, f: HeroFrame, s0: number, s1: number) {
  const m = c.m, g = c.g, c0 = g + H.can0, d = -4;
  canopy(c, f, s0, s1, -0.4, -6, false); slot(c, f, s0, s1, -5.5);
  const n = Math.round((s1 - s0) / 8), w = (s1 - s0) / n;
  m.use(M.wall); m.rect(f, s0, g - 0.5, s1, c0, d);
  m.use(M.louvreLite); for (let i = 0; i < n; i += 2) m.rect(f, s0 + i * w + 1.5, g + 0.5, s0 + i * w + w - 1.5, g + 3.5, d + 0.05);
  if (!c.lod) for (let i = 1; i < n; i += 2) { const s = s0 + i * w; m.place(acMod(m), f, s + 2, g + 2.6, d); downpipe(m, f, s + w - 1, g, c0, d); }
}

export function ground(c: C) {
  riverFront(c); ramp(c); eastFront(c);
  westSide(c, F(PL.u0, -49, PL.u0, 0), 1, 40.4);
  rearSide(c, F(PL.u1, -49, PL.u0, -49), 9, 97.5);
  // close the inner core so no gap shows through
  c.m.use(M.wall); c.m.prism(rectRing(8, -40, 84, -18), c.g - 0.5, c.g + H.soffit, false);
}
