// Tower of City House: framed curtain wall on Cross Street, ribbon-glazed ends with angled blank cores, white-framed rear.
import { ahu, at, back, extrude, flat, hash, M, rail, S, side, tenant, tube, vent } from './kit';
import type { HeroFrame, HeroMesh, HeroWindow, Lod, Vec2 } from './kit';
import { BAND, BAY, CL, clad, COREV, COUT, CREC, CROWN, CTOP, fit, FV, G, GLASS, GRADE, K, mix, NBAY, NF, PARA, PIER, POD, PREC, quadUV, RGLASS, sideFrame, SPAND, ST, STONE, TCH, TOP, TRV, TU0, TU1 } from './look';
import { shield } from './props';

/**
 * Offices lit after dusk, as [first, last] share across the face seen from outside and a level.
 * The long run on the fifth ribbon of the east end follows the 2025 night photograph; the rest keeps the same
 * pattern of tenant runs at the density of the towers around it at dusk.
 */
const LIT: Record<number, [number, number, number]>[] = [
  { 0: [0.5, 0.75, 0.6], 1: [0.125, 0.375, 0.8], 2: [0.625, 0.875, 0.7], 3: [0.125, 0.5, 0.9], 4: [0.625, 0.875, 0.7], 5: [0.25, 0.5, 0.8], 6: [0.75, 1, 0.6], 7: [0, 0.25, 0.7], 8: [0.1, 0.5, 0.8], 9: [0.45, 1, 0.9], 11: [0, 0.35, 0.6], 13: [0.2, 0.7, 0.8], 15: [0.6, 1, 0.7], 16: [0.1, 0.4, 0.6] },
  { 1: [0.3, 1, 0.6], 4: [0.05, 0.9, 1], 6: [0, 0.5, 0.6], 8: [0.4, 1, 0.7], 10: [0.2, 0.7, 0.6], 12: [0.5, 1, 0.8], 14: [0, 0.5, 0.8], 16: [0.3, 0.9, 0.6] },
  { 2: [0.2, 0.8, 0.7], 6: [0.3, 1, 0.9], 9: [0, 0.5, 0.6], 11: [0.5, 1, 0.8], 14: [0.1, 0.6, 0.7], 17: [0.4, 0.9, 0.6] },
  { 3: [0.2, 0.6, 0.8], 7: [0.5, 0.9, 0.6], 10: [0.4, 0.9, 0.8], 13: [0, 0.4, 0.7], 15: [0.3, 0.7, 0.6] },
];
const litAt = (fl: number, sd: number, x: number) => { const l = LIT[sd][fl]; return l && x >= l[0] && x <= l[1] ? l[2] : 0; };
const LIGHT = 0.6;
/** Faint spill inside unlit offices, so the glazing keeps its structure after dusk. */
const IDLE = 0.015;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** The lower curtain wall mirrors the street canyon and reads darker than the sky-lit glass above. */
const curtainGrade = (fl: number) => ({ ...GRADE.curtain, gain: r2(GRADE.curtain.gain * (0.75 + 0.45 * Math.min(1, fl / 12))) });

/**
 * Ribbons climb from darker glass low down to sky-lit glass near the top, as measured in photographs of the east end.
 * Each floor sits a little off that curve, and floors whose tenants keep blinds drawn read paler.
 */
function ribbonLook(fl: number, sd: number) {
  const up = Math.min(1, Math.max(0, (fl - 3) / 11)), ease = up * up * (3 - 2 * up);
  const floor = 0.9 + 0.2 * hash(fl, sd, 32), run = 1;
  const drawn = hash(fl, sd, 33) < 0.22;
  return {
    grade: { gain: r2(Math.min(1.95, GRADE.ribbon.gain * (0.85 + 0.5 * ease) * floor * (drawn ? 1.4 : 1))), chroma: 0.1, steady: 0.8 },
    tint: drawn ? '#56666e' : RGLASS,
  };
}

export function win(fl: number, sd: number, z: number, x: number, k: number, ribbon = false): HeroWindow {
  const w = tenant(21 + sd, fl, z, 4, 0, ribbon ? RGLASS : GLASS);
  const on = litAt(fl, sd, x) * (!ribbon && hash(fl, k >> 1, sd + 65) < 0.15 ? 0.25 : 1);
  const lit = on ? r2(on * LIGHT * (0.8 + 0.35 * hash(fl, k >> 1, sd + 60))) : IDLE;
  const base = { ...w, lit, kelvin: 4800 + Math.floor(hash(fl, sd, 3) * 3) * 500 };
  if (!ribbon) return { ...base, grade: curtainGrade(fl), reflect: 0.6, blind: 0 };
  const r = ribbonLook(fl, sd);
  return { ...base, ...r, reflect: 0.55, blind: 0 };
}

/** A pane that, when lit, shows a bright line of ceiling fittings over a dimmer room. */
function pane(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow, strip = 0.4) {
  if (w.lit <= IDLE) { m.pane(f, s0, h0, s1, h1, d, w); return; }
  const c = h1 - (h1 - h0) * strip;
  m.pane(f, s0, h0, s1, c, d, { ...w, lit: r2(w.lit * 0.45) });
  m.pane(f, s0, c, s1, h1, d, w);
}

export const FRONT = G.F(TU1, FV, TU0, FV);
const GREC = 0.8; // curtain wall recess

export function tower(m: HeroMesh, lod: Lod) {
  front(m, lod);
  end(m, lod, true);
  end(m, lod, false);
  rear(m, lod);
  roof(m, lod);
}

// ---------- Cross Street ----------
/** The curtain wall has 36 equal rows over the 19 storeys. */
const NCW = 18, CW = (ST * NF) / NCW, SPLIT = CW / 2;

function front(m: HeroMesh, lod: Lod) {
  const f = FRONT, L = f.len, a = PIER, b = L - PIER;
  // piers above the podium. Their outer corner is cut away so the chamfered ribbons meet the pier face.
  for (const east of [true, false]) {
    const X = (s: number) => (east ? s : L - s), span = (p: number, q: number): [number, number] => (east ? [p, q] : [L - q, L - p]);
    const [s0, s1] = span(0, a);
    clad(m, lod, f, s0, POD, s1, CROWN - 0.12, 0, CL.tower, { ...fit(s0, s1, POD, POD + ST, { joints: true }), worn: (_s, h) => (h > CROWN - 4 ? 0.25 : h < POD + 2 ? 0.3 : 0.02) });
    const outer = sideFrame(f, X(0), -PREC, 0, east ? -1 : 1);
    clad(m, lod, outer, 0, POD, outer.len, CROWN - 0.12, 0, CL.tower, fit(0, outer.len, POD, POD + ST));
    const inner = sideFrame(f, X(a), -3.2, 0, east ? 1 : -1);
    clad(m, lod, inner, 0, POD, inner.len, CROWN - 0.12, 0, CL.tower, fit(0, inner.len, POD, POD + ST));
    const [c0, c1] = span(0, TCH), [d0, d1] = span(TCH, a);
    m.use(K.coping); m.box(f, c0, CROWN - 0.12, -PREC, c1, CROWN, 0, 31); m.box(f, d0, CROWN - 0.12, -3.2, d1, CROWN, 0, 31);
    m.use(K.edge); back(m, f, c0, PARA - 0.2, c1, CROWN - 0.12, -PREC);
    // the head of the pier closes over the chamfer
    const head = sideFrame(f, X(0), -PREC - TCH, -PREC, east ? -1 : 1);
    clad(m, lod, head, 0, PARA - 0.2, head.len, CROWN - 0.12, 0, CL.tower, fit(0, head.len, POD, POD + ST));
    m.use(CL.tower.base); back(m, f, c0, PARA - 0.2, c1, CROWN - 0.12, -PREC - TCH);
    m.use(K.coping); m.box(f, c0, CROWN - 0.12, -PREC - TCH, c1, CROWN, -PREC, 31);
    const notch = sideFrame(f, X(TCH), -3.2, -PREC, east ? -1 : 1);
    m.rect(notch, 0, PARA - 0.2, notch.len, CROWN - 0.12);
    m.use(CL.tower.base); back(m, f, d0, TOP - 1.5, d1, CROWN - 0.12, -3.2);
  }
  // curtain wall: one quad per pane, with the mullions filtered in the shader
  const zones = NBAY / 4;
  for (let fl = 0; fl < NCW; fl++) {
    const h = POD + fl * CW;
    if (lod === 0) {
      for (let i = 0; i < NBAY; i++) {
        const w = win(fl, 0, Math.floor(i / 4), (i + 0.5) / NBAY, i), s = a + i * BAY;
        // each bay keeps its own room, so lit floors read as a grid of panes
        pane(m, f, s, h + SPLIT, s + BAY, h + CW, -GREC, w.lit > IDLE ? { ...w, lit: r2(w.lit * (0.7 + 0.6 * hash(fl, i, 91))), seed: w.seed! * 40 + i, depth: 5 } : w, 0.45);
        m.pane(f, s, h, s + BAY, h + SPLIT, -GREC, { room: 'dark', tint: GLASS, lit: 0, grade: w.grade, reflect: 0.6, seed: 5 + (i % 3), crop: [0.1, 0.3, 0.6, 0.7] });
      }
    } else if (lod === 1) {
      for (let z = 0; z < zones; z++) {
        const w = win(fl, 0, z, (z + 0.5) / zones, z * 4 + 1);
        m.pane(f, a + z * 4 * BAY, h, a + (z + 1) * 4 * BAY, h + CW, -GREC, { ...w, lit: w.lit * 0.6, room: 'office-open', bars: [4, 2], blind: 0 });
      }
    } else {
      for (let z = 0; z < 2; z++) {
        const w = win(fl, 0, z, z ? 0.7 : 0.2, z * 9);
        m.pane(f, a + (z * (b - a)) / 2, h, a + ((z + 1) * (b - a)) / 2, h + CW, -GREC, { ...w, lit: w.lit * 0.5, room: 'office-open', bars: [NBAY / 2, 2], frameColor: '#5a6066', blind: 0 });
      }
    }
  }
  // band over the glass and the deep crown recess
  const BD = -0.25;
  clad(m, lod, f, a, TOP, b, BAND, BD, CL.tower, fit(a, b, TOP, BAND));
  m.use(K.reveal); flat(m, f, a, b, -GREC, BD, TOP, true); m.rect(f, a, TOP - 0.55, b, TOP, -GREC + 0.06);
  m.use(K.sill); flat(m, f, a, b, -2.6, BD, BAND);
  // the back of the recess leans out toward the lip, so it reads as a shaded soffit from the street
  const crownMat = S('granite', mix(STONE, 0.9), { rough: 0.65, wear: 0.4, detail: 0.4, bounce: 0.2 });
  const n = lod === 0 ? NBAY : 1;
  for (let i = 0; i < n; i++) {
    const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n;
    m.use(lod === 0 ? { ...crownMat, tint: mix(STONE, 0.84 + Math.floor(hash(i, 3) * 4) * 0.015) } : crownMat);
    const u0 = (s0 - a) * 0.75, u1 = (s1 - a) * 0.75;
    quadUV(m, at(f, s0, BAND, -2.6), at(f, s1, BAND, -2.6), at(f, s1, CROWN - 0.3, -0.5), at(f, s0, CROWN - 0.3, -0.5), [[u0, 0], [u1, 0], [u1, 1.8], [u0, 1.8]]);
  }
  m.use(K.edge); extrude(m, f, a, b, [[-0.5, CROWN - 0.3], [-0.1, CROWN - 0.3], [-0.1, CROWN], [-3.0, CROWN]]);
  m.use(CL.tower.base); back(m, f, a, TOP - 1.5, b, CROWN, -3.0);
}

// ---------- ends ----------
const RREC = 0.08, CHEAD = 12;
/** The lowest ribbon sits just above the podium parapet. */
const R0 = POD - 1.4;
const RIB = '#4e565e';

/** `x0` and `x1` place this run across the whole end, for the lit floors. */
function ribbon(m: HeroMesh, lod: Lod, f: HeroFrame, n: number, sd: number, x0: number, x1: number, top: number, punchedTop: boolean) {
  const L = f.len, w = L / n, o = { pw: w / 2, ph: SPAND / 2, o: [0, R0] as Vec2, joints: true };
  const X = (t: number) => x0 + (x1 - x0) * t;
  const last = punchedTop ? NF - 1 : NF;
  for (let fl = 0; fl < last; fl++) {
    const h = R0 + fl * ST;
    if (lod === 2) {
      const t = win(fl, sd, 0, X(0.5), 0, true);
      m.pane(f, 0, h, L, h + ST, 0, { ...t, lit: t.lit * 0.5, room: 'office-open', frame: [0, SPAND / ST], frameColor: STONE, bars: [n, 1] });
      continue;
    }
    clad(m, lod, f, 0, h, L, h + SPAND, 0, CL.tower, { ...o, worn: (_s, y) => (y - h > SPAND / 2 ? 0.12 : 0.03) });
    m.use(K.edge); flat(m, f, 0, L, -RREC, 0, h, true);
    m.use(K.sill); flat(m, f, 0, L, -RREC, 0, h + SPAND);
    // one run per ribbon; the shader filters the mullions
    const l = LIT[sd][fl], share = l ? Math.max(0, Math.min(x1, l[1]) - Math.max(x0, l[0])) / (x1 - x0) : 0;
    const t = win(fl, sd, 0, share > 0.4 ? (l[0] + l[1]) / 2 : -1, 0, true);
    pane(m, f, 0, h + SPAND, L, h + ST, -RREC, { ...t, room: 'office-open', mullion: false, bars: [n, 1], frameColor: RIB, grade: { ...t.grade, bar: 0.07, recess: [0, 0.15] } });
  }
  let y = R0 + last * ST;
  if (punchedTop) {
    const h = y, holes = Array.from({ length: n }, (_, i) => [i * w + 0.22, h + SPAND, (i + 1) * w - 0.22, h + ST - 0.2]);
    const po = { pw: w / 2, ph: ST / 3, o: [0, h] as Vec2 };
    clad(m, lod, f, 0, h, L, h + SPAND, 0, CL.tower, po);
    let x = 0;
    for (const [s0, h0, s1, h1] of holes) {
      clad(m, lod, f, x, h0, s0, h1, 0, CL.tower, po); x = s1;
      const t: HeroWindow = { room: 'plant', tint: RGLASS, lit: 0, reflect: 0.3, grade: GRADE.ribbon, mullion: false };
      if (lod < 2) { m.use(K.edge); m.reveal(f, s0, h0, s1, h1, -0.2, 0); }
      m.pane(f, s0, h0, s1, h1, lod < 2 ? -0.2 : 0.05, t);
    }
    clad(m, lod, f, x, h + SPAND, L, h + ST - 0.2, 0, CL.tower, po);
    y = h + ST - 0.2;
  } else if (lod < 2) { m.use(K.edge); flat(m, f, 0, L, -RREC, 0, y, true); }
  parapet(m, lod, f, y, top, w / 2);
}

function parapet(m: HeroMesh, lod: Lod, f: HeroFrame, y: number, top: number, pw: number) {
  clad(m, lod, f, 0, y, f.len, top - 0.12, 0, CL.tower, { pw, ph: ST / 3, o: [0, y], worn: (_s, h) => (h > top - 1.3 ? 0.2 : 0) });
  m.use(K.coping);
  if (lod === 0) extrude(m, f, 0, f.len, [[0, top - 0.12], [0.04, top - 0.12], [0.04, top - 0.03], [0.01, top], [-0.35, top]]);
  else extrude(m, f, 0, f.len, [[0, top - 0.12], [0, top], [-0.35, top]]);
  m.use(CL.tower.base); back(m, f, 0, TOP - 1.5, f.len, top, -0.35);
}

function end(m: HeroMesh, lod: Lod, east: boolean) {
  const u = east ? TU1 : TU0, k = east ? -1 : 1, sd = east ? 1 : 2;
  // frames run left to right seen from outside
  const F = (p: Vec2, q: Vec2) => (east ? G.F(q[0], q[1], p[0], p[1]) : G.F(p[0], p[1], q[0], q[1]));
  const c0: Vec2 = [u + k * TCH, FV + PREC], c1: Vec2 = [u, FV + PREC + TCH], c2: Vec2 = [u, COREV];
  ribbon(m, lod, F(c0, c1), 2, sd, east ? 0.8 : 0, east ? 1 : 0.2, PARA, false);
  ribbon(m, lod, F(c1, c2), 8, sd, east ? 0 : 0.2, east ? 0.8 : 1, PARA, !east);

  // return of the ribbon block, then the core wall angled out toward the rear
  const k0: Vec2 = [u + k * CREC, COREV], k1: Vec2 = [u - k * COUT, TRV];
  const ret = F(k0, c2), top = CTOP;
  clad(m, lod, ret, 0, R0, ret.len, PARA, 0, CL.tower, fit(0, ret.len, POD, POD + ST));
  m.use(K.coping); flat(m, ret, 0, ret.len, -0.35, 0, PARA);
  m.use(K.deck); back(m, ret, 0, TOP - 1.5, ret.len, PARA, -0.35);

  const core = F(k0, k1), L = core.len;
  // distance from the inner corner, whichever way the frame runs
  const S2 = (p: number, q: number): [number, number] => (east ? [L - q, L - p] : [p, q]);
  const g0 = L - 1.0, g1 = L - 0.6;
  const [a0, a1] = S2(0, g0), [b0, b1] = S2(g0, g1), [e0, e1] = S2(g1, L);
  clad(m, lod, core, a0, R0, a1, top, 0, CL.tower, { ...fit(a0, a1, POD, POD + ST, { pw: 1.2, ph: 0.85, joints: true }), worn: (_s, h) => (h > top - 3 ? 0.2 : h < POD + 1.5 ? 0.3 : 0.02) });
  clad(m, lod, core, e0, R0, e1, top, 0, CL.tower, fit(e0, e1, POD, POD + ST));
  m.use(K.edge); side(m, core, b0, R0, top - 0.12, -0.3, 0, 1); side(m, core, b1, R0, top - 0.12, -0.3, 0, -1);
  m.use(S('granite', mix(STONE, 0.55), { rough: 0.7, ao: 0.6 })); m.rect(core, b0, R0, b1, top - 0.12, -0.3);
  m.use(K.edge); m.rect(core, b0, top - 0.12, b1, top);
  // the head of the core, closed in behind the wall
  const k2: Vec2 = [u + k * CHEAD, TRV], k3: Vec2 = [u + k * CHEAD, COREV];
  m.use(CL.tower.base);
  for (const g of [F(k1, k2), F(k2, k3), F(k3, k0)]) m.rect(g, 0, TOP - 1.5, g.len, top);
  m.use(M.roof); m.cap(G.ring([k0, k1, k2, k3]), top);
  // close the underside where the core oversails the rear of the podium
  const foot = F([u, TRV], k1);
  m.use(K.white); m.rect(foot, 0, 0, foot.len, R0);

  // the emblem sits just under the coping, centred on the part of the wall seen past the ribbons
  const kk = 2.5, c = (a0 + a1) / 2 + (east ? -1.2 : 1.2), h = top - 1.0 - kk;
  shield(m, lod, core, c, h, kk, true);
  if (lod === 0) {
    m.light({ pos: at(core, c, h - 2.9, 1.8), color: '#ffc878', intensity: 0.5, range: 8, dir: [0, 1, 0], cone: 1.2 });
  }
}

// ---------- rear ----------
function rear(m: HeroMesh, lod: Lod) {
  const f = G.F(TU0 - COUT, TRV, TU1 + COUT, TRV), L = f.len, nb = 8, w = L / nb, pw = 0.9, sp = 1.5, rec = 0.3;
  if (lod === 2) {
    m.pane(f, 0, POD, L, TOP, 0, { room: 'office-open', tint: RGLASS, lit: 0.5, litShare: 0.2, kelvin: 6200, cell: [w, ST], frame: [pw / w, sp / ST], frameColor: '#cfd0cf', bars: [4, 1], reflect: 0.4, seed: 4 });
    m.use(K.white); m.rect(f, 0, TOP, L, PARA);
    return;
  }
  for (let fl = 0; fl < NF; fl++) {
    const h = POD + fl * ST;
    m.use(K.white); m.rect(f, 0, h, L, h + sp);
    for (let i = 0; i < nb; i++) {
      const s0 = i * w + pw / 2, s1 = (i + 1) * w - pw / 2, t: HeroWindow = { ...win(fl, 3, i >> 1, (i + 0.5) / nb, i, true), mullion: false };
      m.use(K.white); m.rect(f, i * w, h + sp, s0, h + ST); m.rect(f, s1, h + sp, (i + 1) * w, h + ST);
      if (lod === 0) m.reveal(f, s0, h + sp, s1, h + ST, -rec, 0);
      if (lod === 0) {
        const W = (s1 - s0) / 4;
        for (let j = 0; j < 4; j++) pane(m, f, s0 + j * W, h + sp, s0 + (j + 1) * W, h + ST, -rec, t);
        m.use(K.mull); for (let j = 1; j < 4; j++) m.rect(f, s0 + j * W - 0.03, h + sp, s0 + j * W + 0.03, h + ST, -rec + 0.02);
      } else m.pane(f, s0, h + sp, s1, h + ST, 0, { ...t, lit: t.lit * 0.6, bars: [4, 1], frameColor: RIB, grade: { ...t.grade, bar: 0.08, recess: [0.3, 0.3] } });
    }
  }
  m.use(K.white); extrude(m, f, 0, L, [[0, TOP], [0, PARA], [-0.35, PARA]]);
  m.use(K.deck); back(m, f, 0, TOP - 1.5, L, PARA, -0.35);
}

// ---------- roof ----------
function roof(m: HeroMesh, lod: Lod) {
  const y = TOP - 1.2;
  m.use(M.roof); m.cap(G.ring([[TU0 + 0.2, FV + 2.8], [TU0 + 0.2, COREV - 0.2], [TU0 + CREC + 0.2, COREV - 0.2], [TU0 - COUT + 0.4, TRV - 0.2], [TU1 + COUT - 0.4, TRV - 0.2], [TU1 - CREC - 0.2, COREV - 0.2], [TU1 - 0.2, COREV - 0.2], [TU1 - 0.2, FV + 2.8]]), y);
  // vents on the heads of the cores
  if (lod < 2) for (const u of [TU0 + 7.5, TU1 - 7.5]) vent(m, lod, G.F(u + 4, COREV, u - 4, COREV), 1.5, PARA + 0.6, 6.5, PARA + 2.4, 0.18);
  // plant screen
  const f = G.F(12, -4, -12, -4);
  m.use(M.plantDark); m.box(f, 0, y, -6, 24, TOP + 0.2, 0, 31);
  if (lod === 2) return;
  if (lod === 0) { m.use(M.louvre); m.rect(f, 0.5, TOP - 0.8, 23.5, TOP, 0.03); }
  for (let i = 0; i < 4; i++) ahu(m, lod, f, 3 + i * 6, -3, TOP + 0.2, 4, 3, 1.4);
  if (lod) return;
  m.use(M.alu); tube(m, G.W(-12, y + 0.6, 0), G.W(TU0 + CHEAD, y + 0.6, 4.5), 0.35, 4);
  tube(m, G.W(12, y + 0.6, 0), G.W(TU1 - CHEAD, y + 0.6, 4.5), 0.35, 4);
  rail(m, G.W(TU0 + CHEAD + 1, y, TRV - 1), G.W(TU1 - CHEAD - 1, y, TRV - 1), 1.1, M.plantDark);
}
