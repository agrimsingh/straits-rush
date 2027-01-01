// Front Hall: symmetrical ceremonial front, central tower with the truncated pyramid, porte-cochere.
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { ALL, Kit, U, W, dir, faces, rectR, ring } from './kit';
import type { Side } from './kit';
import { BAND, DECK, Face, FLOOD, GROOVE, PAVE, PLINTH, SHADE, STEEL, STONE, STONE_B, STONE_C, TRIM, WARM, WHITE, column, cornice, crest, curtain, downlights, hedge, hipRoof, interior, mass, resetSeed, screen } from './parts';

const C = 60, HALF = 60; // axis and half length of the front
const FU = 1, BU = 19.2, TOP = 16.0;
const T_HALF = 12.8, T_TOP = 22.6, T0 = -0.8, CU = 10;
const BEAM0 = 8.6, BEAM1 = 12.6, BEAM_HALF = 24, BEAM_U = -6.5, INNER = 14.5;
const PAV = 40, PAV_H = 9.5;

/** s on the west front of the main body for an offset from the axis. */
const ws = (o: number) => HALF - o;
/** Ordered plan range for a mirrored offset span. */
const span = (g: number, a: number, b: number): [number, number] => (g < 0 ? [C - b, C - a] : [C + a, C + b]);

function body(k: Kit) {
  const fs = faces(FU, C - HALF, BU, C + HALF);
  const tall = { tr: 1.0, tr2: 2.6 };
  const w = new Face(k, fs.W, -0.6, TOP - 0.1);
  for (const g of [-1, 1]) {
    // slot heads peeping over the portico and pavilions
    const head = { tr: 0, dep: 0.35, cheap: true, share: 0.3 };
    w.slots(ws(g * 19.3), 5, 2.1, 12.75, 13.6, 1.0, head).slots(ws(g * 40), 9, 2.1, 12.75, 13.6, 1.0, head);
    w.slots(ws(g * 27.3), 3, 2.0, 6.4, 13.6, 1.0, tall);
    w.slots(ws(g * 52.6), 3, 2.0, 6.4, 13.6, 1.0, tall);
    w.slots(ws(g * 27.3), 3, 2.0, 1.3, 4.0, 1.0, { tr: 0 }).slots(ws(g * 52.6), 3, 2.0, 1.3, 4.0, 1.0, { tr: 0 });
    if (!k.far) w.slots(ws(g * 57.6), 2, 1.2, 9.6, 10.0, 0.7, { tr: 0, dep: 0.2, cheap: true });
  }
  if (!k.far) w.recess(HALF - INNER, -0.6, HALF + INNER, 8.6, 0.01, () => {});
  w.band(4.8).band(5.3, 0.14).band(8.86, 0.28).band(12.46, 0.28).plinth().done();
  cornice(k, fs.W, TOP);

  // river end
  const s = new Face(k, fs.S, -0.6, TOP - 0.1), m = s.mid;
  s.recess(m - 3.5, 0.45, m + 3.5, 9.0, 1.6, () => {
    screen(k, s.f, m - 1.4, 0.45, m + 1.4, 3.4, -1.6, 1, 1.4);
    interior(k, s.f, m - 4, m + 4, 0.45, 4.2, -1.65, 8, 'lounge');
    for (const g of [-1, 1]) curtain(k, s.f, g < 0 ? m - 3.5 : m + 1.4, 0.45, g < 0 ? m - 1.4 : m + 3.5, 3.4, -1.6, { px: 1.05, py: 3, rows: 1, share: 0.4 });
    curtain(k, s.f, m - 3.5, 3.4, m + 3.5, 9.0, -1.6, { px: 1.4, py: 1.87, rows: 1, cols: 1, share: 0.6 });
    if (k.near) {
      k.use(SHADE); k.box(s.f, m - 4, 0.45, -1.7, m - 1.4, 4.2, -1.65, 2); k.box(s.f, m + 1.4, 0.45, -1.7, m + 4, 4.2, -1.65, 2); k.box(s.f, m - 1.4, 3.4, -1.7, m + 1.4, 4.2, -1.65, 2);
      k.use(PLINTH); k.box(s.f, m - 3.5, -0.3, -1.6, m + 3.5, 0.46, 0.4, 17);
      for (let i = 0; i < 2; i++) k.box(s.f, m - 3.8, -0.3, 0.4, m + 3.8, 0.31 - i * 0.15, 0.8 + i * 0.4, 29);
      downlights(k, s.f, m - 3, m + 3, 9.0, -0.8, 2, 1.0);
      // surround, transom beam and handrails on the face seen from the approach
      k.use(TRIM);
      for (const g of [-1, 1]) k.box(s.f, m + g * 3.65 - 0.15, 0.6, 0, m + g * 3.65 + 0.15, 9.0, 0.12, 13);
      k.box(s.f, m - 3.5, 3.4, -1.6, m + 3.5, 3.75, -1.3, 49);
      k.use(STEEL);
      for (const g of [-1, 1]) {
        const x = m + g * 2.2;
        k.rod(k.p(s.f, x, 1.4, -0.6), k.p(s.f, x, 1.4, 0.4), 0.03); k.rod(k.p(s.f, x, 1.4, 0.4), k.p(s.f, x, 1.1, 1.2), 0.03);
        for (const [d, y] of [[-0.5, 1.4], [0.3, 1.4], [1.1, 1.14]]) k.rod(k.p(s.f, x, y - 1.0, d), k.p(s.f, x, y, d), 0.025);
      }
      k.light(k.p(s.f, m, 4, 1.5), WARM, 1.5, 12, dir(0, -0.4, -1), 1.2, true);
    }
  });
  if (k.near) for (const g of [-1, 1]) {
    const c = m + g * 6.4;
    k.use(PLINTH); k.box(s.f, c - 1.6, 0, 0.3, c + 1.6, 0.5, 1.5, 29);
    hedge(k, s.f, c - 1.5, c + 1.5, 0.5, 1.4, 0.7, 1.0);
  }
  for (const g of [-1, 1]) { s.slits(m + g * 6.4, 5.6, 9.0); s.slits(m + g * 6.4, 1.4, 4.2); s.slots(m + g * 2.15, 2, 1.8, 10.4, 13.3, 1.05, { tr: 0.8 }); }
  s.band(4.6, 0.3).band(5.35, 0.2).band(9.0, 0.25).band(10.15, 0.25).band(12.36, 0.28, 0.08).band(13.3, 0.25).plinth().done();
  cornice(k, fs.S, TOP);

  // Parliament Place end
  const n = new Face(k, fs.N, -0.6, TOP - 0.1);
  n.slots(n.mid, 4, 2.4, 6.4, 13.6, 1.0, tall).slots(n.mid, 4, 2.4, 1.3, 4.0, 1.0, { tr: 0 });
  n.band(4.8).band(8.86, 0.28).band(12.46, 0.28).plinth().done();
  cornice(k, fs.N, TOP);

  // courtyard side
  const e = new Face(k, fs.E, -0.6, TOP - 0.1);
  for (const v of [36.5, 42, 78, 84]) e.slots(v, 2, 2.2, 6.6, 13.0, 1.0, { cheap: true });
  e.slots(36.5, 2, 2.2, 1.3, 4.0, 1.0, { tr: 0, cheap: true });
  e.plinth().done();
  // low rear extension over the courtyard side of the footprint
  const rear = (q: Face) => { const n = Math.max(1, Math.floor((q.len - 1) / 2.6)); q.slots(q.mid, n, 2.6, 1.0, 3.8, 1.2, { tr: 0, cheap: true }); };
  mass(k, BU, 40, 23.5, 59, 5.6, { skip: ['W', 'N'], dress: { E: rear, S: rear }, sc: 0.6 });
  mass(k, BU, 59, 28, 89.4, 5.6, { skip: ['W'], dress: { E: rear, S: (q) => q.slots(q.len - 2.2, 1, 2, 1.0, 3.8, 1.2, { tr: 0, cheap: true }) }, sc: 0.6 });
  cornice(k, fs.E, TOP);

  k.use(DECK); k.cap(rectR(FU, C - HALF, BU, C + HALF), TOP - 0.45);
  for (const g of [-1, 1]) {
    const [a, b] = span(g, 9, HALF - 1.4);
    hipRoof(k, FU + 1.4, a, BU - 1.4, b, TOP + 0.1, 3.0, { wash: ['W', 'S'] });
  }
  k.use(PAVE); k.block(-1.5, C - HALF - 2.2, BU, C + HALF, -0.4, 0.06);
  for (const g of [-1, 1]) { const [a, b] = span(g, BEAM_HALF, PAV + PAV_H + 1.5); k.block(-5.5, a, -1.5, b, -0.4, 0.06); const [c, d] = span(g, 17.5, BEAM_HALF); k.block(-8, c, -1.5, d, -0.4, 0.06); }
}

function pavilion(k: Kit, g: number) {
  const c = C + g * PAV, h = PAV_H, top = 12.4;
  mass(k, -3.5, c - h, FU + 0.2, c + h, top, {
    skip: ['E'], surf: STONE_B, bands: [4.1, 4.55, 8.5, 8.95, 9.4],
    dress: {
      W: (q) => {
        for (let i = 0; i < 4; i++) {
          const s = q.mid + (i - 1.5) * 3.6;
          q.recess(s - 1.0, 0.15, s + 1.0, 8.4, 0.9, () => {
            curtain(k, q.f, s - 1.0, 0.15, s + 1.0, 8.4, -0.9, { px: 1, py: 2, rows: 2, share: 0.25, room: 'meeting' });
            if (!k.far) { k.use(TRIM); k.box(q.f, s - 1.0, 4.0, -0.9, s + 1.0, 5.4, -0.2, 49); }
            if (k.near) {
              k.use(TRIM); k.box(q.f, s - 1.0, 3.1, -0.9, s + 1.0, 3.3, -0.6, 49);
              downlights(k, q.f, s - 0.5, s + 0.5, 8.4, -0.45, 1, 0.7);
              k.light(k.p(q.f, s, 0.6, -0.4), WARM, 0.6, 4.5);
            }
          });
        }
      },
      S: (q) => q.flutes(2.3, 5, 6.0, 8.4, 0.55, 0.25).flutes(2.3, 5, 1.6, 4.0, 0.55, 0.25),
      N: (q) => q.flutes(q.len - 2.3, 5, 6.0, 8.4, 0.55, 0.25).flutes(q.len - 2.3, 5, 1.6, 4.0, 0.55, 0.25),
    },
  });
}

function tower(k: Kit) {
  const slot = { tr: 1.15, tr2: 1.2, dep: 0.55 };
  const low = TOP - 0.5;
  // recessed core
  mass(k, T0 + 2.6, C - 11.2, CU + 9.6, C + 11.2, T_TOP - 0.6, { h0: low, floor: { W: BEAM1 - 0.5 }, sc: 0.6 });
  k.use(STONE); k.block(BU - 0.2, C - 11.2, CU + 9.6, C + 11.2, -0.6, low, false);
  for (const g of [-1, 1]) {
    const outer: Side = g < 0 ? 'S' : 'N', inner: Side = g < 0 ? 'N' : 'S';
    // front pylons carry the four slots beside the crest
    const [a, b] = span(g, 4.4, T_HALF);
    mass(k, T0, a, T0 + 9, b, T_TOP, {
      h0: low, floor: { W: BEAM1 - 0.5, [inner]: BEAM1 - 0.5 }, sc: 1.05,
      dress: { W: (q) => { q.slots(q.mid, 4, 1.65, 13.4, 20.6, 0.9, slot); q.band(14.46, 0.28, 0.06).band(19.31, 0.28, 0.06); } },
    });
    // rear pylons carry four slots facing sideways
    const [c, d] = span(g, 5.5, T_HALF);
    mass(k, CU + 3.2, c, CU + 11.6, d, T_TOP, {
      h0: low, sc: 1.05,
      dress: { [outer]: (q: Face) => { q.slots(q.mid, 4, 1.65, 16.6, 20.6, 0.9, { tr: 1.0, dep: 0.5 }); q.band(19.46, 0.28, 0.06); } },
    });
    // lower step between the pylons
    const [e, f] = span(g, 10, T_HALF - 0.6);
    mass(k, T0 + 9, e, CU + 3.2, f, 19.4, { h0: low, skip: ['W', 'E', inner], sc: 0.6 });
    if (k.near) for (const o of [6.4, 10.6]) k.light(k.wp(T0 - 1.6, C + g * o, BEAM1 + 0.3), WARM, 0.8, 11, dir(0.2, 0, 1), 0.5);
  }

  // drum, pyramid, crown and flag
  const R = 8.8, base = T_TOP + 1.5, rise = 7.2, run = 6.1, crown = base + rise, r = R - run;
  const drum: HeroSurface = { ...TRIM, glow: 0.2, glowColor: '#ffc890' };
  const D = R - 0.5;
  k.use(drum); k.block(CU - D, C - D, CU + D, C + D, T_TOP - 1.2, base, false);
  if (k.near) {
    const df = faces(CU - D, C - D, CU + D, C + D);
    k.use({ ...GROOVE, glow: 0.13, glowColor: '#ffc890' });
    for (const s of ['S', 'E', 'N', 'W'] as Side[]) for (let i = 1; i < 8; i++) { const x = (i * df[s].len) / 8; k.rect(df[s], x - 0.08, T_TOP - 1, x + 0.08, base, 0.02); }
  }
  hipRoof(k, CU - R, C - R, CU + R, C + R, base, rise, { run, hip: run, flat: true, glow: 0.06, bare: true, wash: ['S', 'E', 'N', 'W'] });
  k.use(drum); k.prism(rectR(CU - r, C - r, CU + r, C + r, 0.15), crown - 0.1, crown + 0.45, true, true);
  const deck = crown + 0.45;
  if (!k.far) {
    const rf = faces(CU - r + 0.1, C - r + 0.1, CU + r - 0.1, C + r - 0.1);
    k.use(WHITE);
    for (const s of ['S', 'E', 'N', 'W'] as Side[]) {
      const f = rf[s];
      k.box(f, 0, deck + 1.0, -0.08, f.len, deck + 1.08, 0, ALL); k.box(f, 0, deck + 0.15, -0.07, f.len, deck + 0.22, -0.01, 51);
      const n = k.near ? 20 : 6;
      for (let i = 0; i <= n; i++) { const x = (i * f.len) / n; k.box(f, x - 0.03, deck, -0.07, x + 0.03, deck + 1.2, -0.01, k.near ? 15 : 3); }
    }
  }
  if (k.near) {
    // plant on the crown deck
    k.use(STEEL); k.block(CU - 1.6, C - 1.4, CU - 0.6, C - 0.4, deck, deck + 0.7); k.block(CU + 0.6, C + 0.5, CU + 1.6, C + 1.5, deck, deck + 0.6);
  }
  flag(k, CU, C, deck);
  pier(k);
}

/** Crest pier: chamfered corners and shoulders that splay out toward the beam. */
function pier(k: Kit) {
  const pu = -3.0, ph = 5.5, ch = 0.8, ptop = 20.8, back = T0 + 2.8, y0 = BEAM0;
  const outline = (hw: number, c: number, front = pu): [number, number][] => [[front, C - hw + c], [front, C + hw - c], [front + c, C + hw], [back, C + hw], [back, C - hw], [front + c, C - hw]];
  const levels: [number, [number, number][]][] = [[y0, outline(ph + 0.8, ch + 0.8)], [14.4, outline(ph + 0.8, ch + 0.8)], [16.2, outline(ph, ch)], [ptop - 0.5, outline(ph, ch)], [ptop, outline(ph - 0.5, ch - 0.2, pu + 0.15)]];
  k.use(STONE);
  const mid = k.wp(back - 1, C, 0);
  for (let l = 0; l + 1 < levels.length; l++) {
    const [ha, A] = levels[l], [hb, B] = levels[l + 1];
    for (let i = 0; i < A.length; i++) {
      const j = (i + 1) % A.length;
      if (i === 3) continue;
      const p = [k.wp(A[i][0], A[i][1], ha), k.wp(A[j][0], A[j][1], ha), k.wp(B[j][0], B[j][1], hb), k.wp(B[i][0], B[i][1], hb)];
      const tw: Vec3 = [(p[0][0] + p[1][0]) / 2 - mid[0], 0.2, (p[0][2] + p[1][2]) / 2 - mid[2]];
      const la = Math.hypot(A[j][0] - A[i][0], A[j][1] - A[i][1]), lb = Math.hypot(B[j][0] - B[i][0], B[j][1] - B[i][1]);
      if (k.near && i !== 2 && i !== 4) k.grid(p[0], p[1], p[2], p[3], tw, i === 0 ? 6 : 2, Math.max(2, Math.round((hb - ha) / 1.5)), (s, t) => [(s - 0.5) * (la + (lb - la) * t) + i * 3, ha + (hb - ha) * t]);
      else k.quadT(p[0], p[1], p[2], p[3], tw);
    }
  }
  k.use(TRIM); k.cap(ring(levels[4][1]), ptop);
  // raised block behind the pier, between the pylons
  mass(k, T0 + 0.6, C - 2.4, T0 + 3, C + 2.4, T_TOP + 0.3, { h0: ptop - 0.5, skip: ['E'], sc: 0.4 });
  const f = faces(pu, C - ph, back, C + ph).W;
  crest(k, f, ph, 17.4, 3.0, 0);
  if (k.near) k.light(k.wp(pu - 3.0, C, BEAM1 + 0.4), '#fff0dc', 1.6, 12, dir(0.45, 0, 1), 0.75);
}

function flag(k: Kit, u: number, v: number, h: number) {
  const [x, z] = W(u, v), top = h + 6;
  k.use(STEEL); k.cyl(x, z, 0.09, h, top, k.near ? 8 : 4, 0.06);
  const f: HeroFrame = { o: [x, z], t: U, n: [-U[1], U[0]], len: 3 };
  const L = 3.0, H = 2.0, y0 = top - H - 0.1, n = k.near ? 10 : 1;
  const wave = (s: number) => (k.near ? Math.sin((s / L) * 8) * 0.16 * Math.min(1, Math.max(0, (s - 1.1) / 1.5)) : 0);
  const P = (s: number, y: number, off = 0) => k.p(f, 0.08 + s, y, wave(s) + off);
  const red: HeroSurface = { mat: 'fabric', tint: '#b82a34', glow: 0.15, glowColor: '#ffffff' }, wht: HeroSurface = { mat: 'fabric', tint: '#e6e6e2', glow: 0.08, glowColor: '#ffffff' };
  for (let i = 0; i < n; i++) for (const [a, b, s] of [[y0, y0 + H / 2, wht], [y0 + H / 2, y0 + H, red]] as const) {
    const s0 = (i / n) * L, s1 = ((i + 1) / n) * L;
    k.use(s); k.quad(P(s0, a), P(s1, a), P(s1, b), P(s0, b)); k.quad(P(s1, a), P(s0, a), P(s0, b), P(s1, b));
  }
  if (!k.near) return;
  const disc = (cx: number, cy: number, r: number, m = 14): [number, number][] => Array.from({ length: m }, (_, i) => [cx + Math.cos((i / m) * 6.2832) * r, cy + Math.sin((i / m) * 6.2832) * r]);
  const cy = y0 + H * 0.75;
  for (const g of [1, -1]) {
    const tw: Vec3 = [f.n[0] * g, 0, f.n[1] * g];
    const put = (pts: [number, number][], o: number) => k.polyT(pts.map(([a, b]) => P(a, b, g * o)), tw);
    k.use(wht); put(disc(0.5, cy, 0.32), 0.02);
    k.use(red); put(disc(0.62, cy, 0.29), 0.035);
    k.use(wht);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.2832 + 1.57; put(disc(0.66 + Math.cos(a) * 0.14, cy + Math.sin(a) * 0.14, 0.045, 5), 0.05); }
  }
}

function portico(k: Kit) {
  for (const g of [-1, 1]) {
    const [a, b] = span(g, INNER, BEAM_HALF);
    const outer: Side = g < 0 ? 'S' : 'N';
    const fl = (q: Face) => q.flutes(q.mid, 5, 1.2, 3.9).flutes(q.mid, 5, 5.8, 8.4);
    mass(k, BEAM_U, a, FU + 0.2, b, BEAM1, { skip: ['E'], bands: [4.1, 4.55, 5.4, 8.5, 8.95, 9.4], dress: { [outer]: fl } });
  }
  const bf = faces(BEAM_U, C - INNER, FU + 0.2, C + INNER);
  const beam = new Face(k, bf.W, BEAM0, BEAM1 - 0.1);
  for (const h of [8.95, 9.4]) beam.band(h, 0.22, 0.07, 0, 0);
  beam.done();
  cornice(k, bf.W, BEAM1, 0, 0);
  k.use(SHADE); k.cap(rectR(BEAM_U, C - INNER, FU, C + INNER), BEAM0, true);
  k.use(DECK); k.cap(rectR(BEAM_U, C - INNER, FU, C + INNER), BEAM1 - 0.45);
  // glazed entrance wall behind
  const ef = faces(T0, C - INNER, FU, C + INNER).W, L = ef.len;
  const q = new Face(k, ef, -0.6, BEAM0);
  q.recess(4.5, 0.3, L - 4.5, 4.3, 0.5, () => {
    screen(k, ef, 4.5, 0.3, L - 4.5, 4.3, -0.5, 3, 2.0);
    interior(k, ef, 2.5, L - 2.5, 0.3, 6.5, -0.55, 12, 'foyer');
    if (k.near) { k.use(SHADE); k.box(ef, 2.5, 4.3, -0.6, L - 2.5, 6.5, -0.55, 2); k.box(ef, 2.5, 0.3, -0.6, 4.5, 4.3, -0.55, 2); k.box(ef, L - 4.5, 0.3, -0.6, L - 2.5, 4.3, -0.55, 2); }
  });
  for (const c of [2.3, L - 2.3]) q.slot(c, 0.6, 4.0, 2.2, { tr: 0.9, room: 'meeting', lit: 0.35 });
  q.recess(0.8, 5.4, L - 0.8, 8.3, 0.5, () => curtain(k, ef, 0.8, 5.4, L - 0.8, 8.3, -0.5, { rows: 1, py: 1.45, share: 0.3, room: 'meeting' }));
  q.done();
  for (const o of [-4.6, 4.6]) column(k, BEAM_U + 1.3, C + o, 0, BEAM0, 0.65);
  downlights(k, bf.W, 0, bf.W.len, BEAM0, -3.5, 4, 0);
  if (k.near) {
    for (const o of [-9.5, 0, 9.5]) k.light(k.wp(-3.0, C + o, BEAM0 - 0.8), WARM, 1.0, 10);
    k.use(PLINTH); k.box(ef, 3.8, -0.3, -0.5, L - 3.8, 0.3, 1.6, 29); k.box(ef, 3.5, -0.3, 1.6, L - 3.5, 0.16, 2.1, 29);
  }

  // porte-cochere
  const p0 = -16, p1 = -4.5, ph = 15.5, y0 = 4.4, y1 = 6.8;
  mass(k, p0, C - ph, p1, C + ph, y1, { h0: y0, bottom: true, sc: 0.8, surf: STONE_C, bands: [4.6] });
  const pf = faces(p0, C - ph, p1, C + ph);
  // raised side walls of the canopy roof, running back to the portico
  if (!k.far) for (const g of [-1, 1]) { const [a, b] = span(g, ph - 0.6, ph - 0.1); k.use(STONE); k.block(-11.5, a, BEAM_U, b, y1 - 0.5, 8.0); }
  for (const o of [-14.5, -8.7, -2.9, 2.9, 8.7, 14.5]) {
    const v = C + o, s = ph - o;
    k.use(STONE);
    if (k.near) {
      k.bevel(pf.W, s - 0.8, -0.3, -1.9, s + 0.8, y0, -0.3, 0.1, 31);
      k.use(BAND); k.box(pf.W, s - 0.85, 3.6, -1.95, s + 0.85, 3.8, -0.25, 63);
      k.use(PLINTH); k.box(pf.W, s - 0.88, -0.3, -1.98, s + 0.88, 0.6, -0.22, 31);
    } else k.block(p0 + 0.4, v - 0.72, p0 + 1.85, v + 0.72, -0.3, y0, false);
  }
  for (const d of [-3.5, -7.5]) downlights(k, pf.W, 1, pf.W.len - 1, y0, d, 3.5, 0);
  if (k.near) {
    for (const o of [-11, -5.5, 0, 5.5, 11]) k.light(k.wp(-10.5, C + o, y0 - 0.5), WARM, 1.1, 9);
    k.light(k.wp(-12, C, y0 - 0.6), WARM, 1.8, 14, dir(-0.5, 0, -1), 1.3, true);
    k.use(SHADE); for (let o = -14.5; o <= 14.6; o += 5.8) k.box(pf.W, ph - o - 0.3, y0 - 0.3, -11.5, ph - o + 0.3, y0, -1.9, 44);
    k.box(pf.W, 0.5, y0 - 0.25, -5.75, pf.W.len - 0.5, y0, -5.25, 35); k.box(pf.W, 0.5, y0 - 0.25, -9.75, pf.W.len - 0.5, y0, -9.25, 35);
  }
  k.use(PAVE); k.block(p0 - 1.5, C - ph - 2, -1.5, C + ph + 2, -0.4, 0.06);
  for (const g of [-1, 1]) {
    const c = ph + g * 10.5;
    if (!k.far) { k.use(PLINTH); k.box(pf.W, c - 4.5, -0.3, -0.2, c + 4.5, 0.5, 1.2); }
    hedge(k, pf.W, c - 4.4, c + 4.4, 0.5, 1.1, 1.0, 1.2);
  }
  // uplights along the front and the river end
  if (k.near) {
    for (const g of [-1, 1]) {
      for (const o of [19.5, 27.3, 33, 47, 53]) k.light(k.wp(o < 25 ? BEAM_U - 2 : o > 30 && o < 50 ? -5.5 : -2, C + g * o, 0.8), WARM, 0.8, 14, dir(0.3, 0, 1), 0.7);
    }
    for (const g of [-1, 1]) { k.spill(k.wp(-5.5, C + g * PAV, 3.2), WARM); k.spill(k.wp(-13, C + g * 17, 3.4), WARM, 1.2, 12); }
    for (const u of [4, 16]) k.light(k.wp(u, -2.5, 0.8), FLOOD, 0.7, 14, dir(0, 0.3, 1), 0.7);
  }
}

export function front(k: Kit) {
  resetSeed(1);
  body(k); tower(k); portico(k); pavilion(k, -1); pavilion(k, 1);
}

/** Solid masses for collision: [u0, v0, u1, v1, bottom, top]. */
export function frontSolids(): [number, number, number, number, number, number][] {
  const o: [number, number, number, number, number, number][] = [
    [FU, C - HALF, BU, C + HALF, -3, TOP], [T0, C - INNER, FU, C + INNER, -3, BEAM1],
    [BEAM_U, C - INNER, T0, C + INNER, BEAM0, BEAM1], [-16, C - 15.5, -4.5, C + 15.5, 4.4, 6.8],
    [T0, C - T_HALF, CU + 11.6, C + T_HALF, TOP - 1, T_TOP], [BU, 40, 23.5, 59, -3, 5.6], [BU, 59, 28, 89.4, -3, 5.6],
  ];
  for (const g of [-1, 1]) {
    const [a, b] = span(g, INNER, BEAM_HALF), [c, d] = span(g, PAV - PAV_H, PAV + PAV_H);
    o.push([BEAM_U, a, FU, b, -3, BEAM1], [-3.5, c, FU, d, -3, 12.4], [BEAM_U + 0.7, C + g * 4.6 - 0.6, BEAM_U + 1.9, C + g * 4.6 + 0.6, -3, BEAM0]);
  }
  for (const v of [-14.5, -8.7, -2.9, 2.9, 8.7, 14.5]) o.push([-15.7, C + v - 0.8, -14.1, C + v + 0.8, -3, 4.4]);
  return o;
}
