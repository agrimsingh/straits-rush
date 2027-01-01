// The two facade systems of the tower: flush curtain wall and the exposed white frame.
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroWindow } from '../../api';
import { BLANK, FIN, GLASS, LEDGE, LOCAL, P, PITCH, REFL, S, arc, beam, bx, face, louvre, paneOf, place, pn, rc, room, tenant, xz, y } from './kit';
import type { C } from './kit';
import { LOOK, frameSoffit, frameWhite, shareAt } from './look';

/** Storey zones: spandrel, vision glass, spandrel, beam. */
export const V_LO = 1.1, V_HI = 2.95, BEAM = 3.6;
const MOD = 1.35, RECESS = 0.55;

const modules = (w: number) => Math.max(1, Math.round(w / MOD));
/** Split a run of panes into rooms of three or four. */
function rooms(n: number): number[] {
  const k = Math.max(1, Math.round(n / 3.6)), out: number[] = [];
  for (let i = 0; i < k; i++) out.push(Math.round(((i + 1) * n) / k) - Math.round((i * n) / k));
  return out;
}

function glazing(q: HeroMesh, s0: number, w: number, d: number, n: number) {
  const mw = w / n; let j = 0;
  for (const g of rooms(n)) for (let i = 0; i < g; i++, j++) q.pane(LOCAL, s0 + j * mw, V_LO, s0 + (j + 1) * mw, V_HI, d, { ...BLANK, crop: [i / g, 0, (i + 1) / g, 1] });
}
function overrides(n: number, i: number, key: number) {
  const list: HeroWindow[] = [];
  rooms(n).forEach((g, r) => { const w = room(i, key * 4 + r); for (let j = 0; j < g; j++) list.push(paneOf(w, j, g)); });
  return (_: HeroWindow, j: number) => list[j] ?? undefined;
}

function spandrel(q: HeroMesh, s0: number, s1: number, h0: number, h1: number, d: number, alt = false) {
  q.use(alt ? S.span2 : S.span).rect(LOCAL, s0, h0, s1, h1, d);
}
function mullions(q: HeroMesh, s0: number, w: number, n: number, h0: number, h1: number, d: number, fine: boolean) {
  q.use(S.mull);
  for (let j = 0; j < n; j++) {
    const s = s0 + (w * j) / n;
    if (fine) q.box(LOCAL, s - 0.045, h0, d, s + 0.045, h1, d + 0.08, FIN);
    else q.rect(LOCAL, s - 0.04, h0, s + 0.04, h1, d + 0.04);
  }
}

/** Flush curtain wall for one bay and storey. `notch` pulls the glazing back from a corner column. */
function flushMod(m: HeroMesh, w: number, nl: number, nr: number) {
  return m.module(`flush-${w.toFixed(2)}-${nl}-${nr}`, (q) => {
    const s0 = nl, s1 = w - nr, n = modules(s1 - s0), d = 0;
    spandrel(q, s0, s1, 0, 0.55, d); q.use(S.stripe).rect(LOCAL, s0, 0.55, s1, 0.75, d); spandrel(q, s0, s1, 0.75, V_LO, d, true);
    glazing(q, s0, s1 - s0, d - 0.04, n);
    spandrel(q, s0, s1, V_HI, BEAM, d, true); spandrel(q, s0, s1, BEAM, PITCH, d);
    q.use(S.mull);
    for (const h of [V_LO, V_HI]) q.box(LOCAL, s0, h - 0.05, d - 0.04, s1, h + 0.05, d + 0.03, LEDGE);
    mullions(q, s0, s1 - s0, n, 0, PITCH, d - 0.04, true);
    for (const [a, b, edge] of [[0, nl, nl], [s1, w, s1]]) {
      if (b - a <= 0) continue;
      const back = -0.9;
      q.pane(LOCAL, a, 0, b, PITCH, back, { room: 'dark', tint: GLASS, lit: 0, reflect: 0.3, seed: 3 });
      q.use(S.span2);
      if (edge === a) q.box(LOCAL, a - 0.1, 0, back, a, PITCH, d, 8); else q.box(LOCAL, b, 0, back, b + 0.1, PITCH, d, 4);
      // Short ledge tying the curtain wall to the corner column.
      q.use(S.white); beam(q, LOCAL, a - 0.1, BEAM + 0.3, b + 0.1, PITCH - 0.1, back, 0.12, 0.05, true);
    }
  });
}

/** Framed storey: panelled beam over recessed glazing. */
function frameMod(m: HeroMesh, w: number, kind: 'glass' | 'louvre' | 'vent', fine: boolean) {
  return m.module(`frame-${kind}-${w.toFixed(2)}-${fine}`, (q) => {
    const d = -RECESS, n = modules(w);
    q.use(S.white);
    if (fine) {
      const k = Math.max(2, Math.round(w / 1.45)), pw = w / k;
      q.use(S.joint).rect(LOCAL, 0, BEAM, w, PITCH, 0.06);
      for (let j = 0; j < k; j++) { q.use(j % 3 === 1 ? S.white2 : S.white); beam(q, LOCAL, j * pw + 0.012, BEAM, (j + 1) * pw - 0.012, PITCH, 0, 0.14, 0.05); }
      q.use(S.soffit).box(LOCAL, 0, BEAM, d, w, PITCH, 0, 48);
    } else beam(q, LOCAL, 0, BEAM, w, PITCH, d, 0.14, 0.05);
    if (kind === 'louvre') { louvre(q, LOCAL, 0, 0, w, BEAM, d + 0.1, true, 0.26); return; }
    spandrel(q, 0, w, 0, V_LO, d); spandrel(q, 0, w, V_HI, BEAM, d, true);
    glazing(q, 0, w, d - 0.03, n);
    if (kind === 'vent') { q.use(S.white).box(LOCAL, 1.4, V_LO, d, w - 1.4, V_HI, d + 0.05, 12); louvre(q, LOCAL, 1.4, V_LO, w - 1.4, V_HI, d + 0.2, true, 0.25); }
    q.use(S.mull);
    for (const h of [V_LO, V_HI]) q.box(LOCAL, 0, h - 0.05, d - 0.03, w, h + 0.05, d + 0.04, LEDGE);
    mullions(q, 0, w, n, 0, BEAM, d - 0.03, fine);
  });
}

/** One storey of a rounded column with its blue collar. Centred on the module origin. */
export function colMod(m: HeroMesh, h = PITCH, full = false, fine = true) {
  return m.module(`col-${h}-${full}-${fine}`, (q) => {
    const r = 0.5, seg = fine ? (full ? 14 : 9) : (full ? 8 : 5), a0 = full ? 0 : -Math.PI * 1.15, a1 = full ? Math.PI * 2 : Math.PI * 0.15;
    // In LOCAL, +z is outward, so the visible half spans negative arc angles.
    const top = Math.min(BEAM, h - 1);
    q.use(S.white); arc(q, 0, -0.2, r, 0, top, seg, a0, a1);
    q.use(S.blue); arc(q, 0, -0.2, r + 0.03, top, h, seg, a0, a1);
    if (fine) { q.use(S.joint); arc(q, 0, -0.2, r + 0.008, 1.6, 1.66, seg, a0, a1); }
  });
}
export function squareCol(m: HeroMesh) {
  return m.module('sqcol', (q) => {
    const r = 0.45, c = 0.08, d0 = -RECESS - 0.1, d1 = 0.22;
    q.use(S.white);
    q.rect(LOCAL, -r + c, 0, r - c, PITCH, d1);
    q.box(LOCAL, -r, 0, d0, r, PITCH, d1 - c, 12);
    q.quad(at(LOCAL, -r, 0, d1 - c), at(LOCAL, -r + c, 0, d1), at(LOCAL, -r + c, PITCH, d1), at(LOCAL, -r, PITCH, d1 - c));
    q.quad(at(LOCAL, r - c, 0, d1), at(LOCAL, r, 0, d1 - c), at(LOCAL, r, PITCH, d1 - c), at(LOCAL, r - c, PITCH, d1));
  });
}

export type Kind = 'flush' | 'glass' | 'louvre' | 'vent';
export interface BayOpts { nl?: number; nr?: number; fine?: boolean }

/** One bay of one storey at any LOD. */
export function bay(c: C, f: HeroFrame, s: number, w: number, h: number, i: number, key: number, kind: Kind, o: BayOpts = {}) {
  const m = c.m, nl = o.nl ?? 0, nr = o.nr ?? 0;
  if (c.lod === 0) {
    if (kind === 'flush') { place(m, flushMod(m, w, nl, nr), f, s, h, 0, { win: overrides(modules(w - nl - nr), i, key) }); return; }
    place(m, frameMod(m, w, kind, o.fine ?? true), f, s, h, 0, kind === 'louvre' ? undefined : { win: overrides(modules(w), i, key) });
    return;
  }
  // Distant LODs sit just behind the LOD0 glazing so the shadow proxy stays inside.
  const flush = kind === 'flush', d = flush ? -0.12 : -RECESS - 0.1, a = s + (flush ? nl : 0), b = s + w - (flush ? nr : 0);
  const n = modules(b - a);
  if (flush && (nl || nr) && c.lod === 2) {
    m.use(frameWhite); rc(m, f, nl ? s : b, h, nl ? a : s + w, h + PITCH, -0.3);
  } else if (flush && (nl || nr)) {
    m.use(S.blueDark);
    if (nl) rc(m, f, s, h, a, h + PITCH, -1);
    if (nr) rc(m, f, b, h, s + w, h + PITCH, -1);
    m.use(frameWhite);
    if (nl) rc(m, f, s, h + BEAM + 0.2, a, h + PITCH - 0.1, -0.3);
    if (nr) rc(m, f, b, h + BEAM + 0.2, s + w, h + PITCH - 0.1, -0.3);
  }
  if (c.lod === 2) {
    const t = tenant(i), l = shareAt(i, key);
    if (kind === 'louvre') { m.use(S.louvre); rc(m, f, a, h, b, h + BEAM, d); }
    else pn(m, f, a, h, b, h + (flush ? PITCH : BEAM), d, { room: t.room, tint: GLASS, lit: l.lit, kelvin: l.k, reflect: REFL, cell: [(b - a) / 2, flush ? PITCH : BEAM], litShare: l.share, seed: i * 17 + key, frame: [0.02, flush ? 0.6 : 0.48], frameColor: LOOK.span });
    if (!flush) { m.use(frameWhite); rc(m, f, s, h + BEAM, s + w, h + PITCH, -0.05); }
    return;
  }
  if (!flush && o.fine === false) {
    // Faces turned away from the routes merge into one framed cell per bay.
    const w0 = room(i, key * 4), w1 = room(i, key * 4 + 1);
    pn(m, f, a, h, b, h + BEAM, d, { ...(w1.lit && !w0.lit ? w1 : w0), bars: [n, 1], frame: [0.02, 0.4], frameColor: LOOK.span });
    m.use(frameWhite); bx(m, f, s, h + BEAM, d, s + w, h + PITCH, -0.05, 33);
    return;
  }
  if (!flush) { m.use(frameWhite); bx(m, f, s, h + BEAM, d, s + w, h + PITCH, 0.05, 17); m.use(frameSoffit); bx(m, f, s, h + BEAM, d, s + w, h + PITCH, 0.05, 32); }
  if (kind === 'louvre') { m.use(S.louvre); rc(m, f, a, h, b, h + BEAM, d); return; }
  m.use(S.span); rc(m, f, a, h, b, h + V_LO, d); rc(m, f, a, h + V_HI, b, h + (flush ? PITCH : BEAM), d);
  if (kind === 'vent') { m.use(S.louvre); rc(m, f, a, h + V_LO, b, h + V_HI, d); return; }
  let j = 0; const mw = (b - a) / n;
  rooms(n).forEach((g, r) => { pn(m, f, a + j * mw, h + V_LO, a + (j + g) * mw, h + V_HI, d, { ...room(i, key * 4 + r), bars: [g, 1], frameColor: '#5a6f85' }); j += g; });
}

export function column(c: C, f: HeroFrame, s: number, h: number, o: { full?: boolean; fine?: boolean; square?: boolean } = {}) {
  const m = c.m;
  if (c.lod === 0) { place(m, o.square ? squareCol(m) : colMod(m, PITCH, o.full, o.fine ?? true), f, s, h, 0); return; }
  if (c.lod === 2) { m.use(frameWhite); rc(m, f, s - 0.55, h, s + 0.55, h + PITCH, 0); return; }
  if (o.square) { m.use(frameWhite); rc(m, f, s - 0.5, h, s + 0.5, h + PITCH, 0); return; }
  m.use(frameWhite); bx(m, f, s - 0.55, h, -0.7, s + 0.55, h + BEAM + 0.3, 0.1, FIN);
  m.use(S.blue); bx(m, f, s - 0.55, h + BEAM + 0.3, -0.7, s + 0.55, h + PITCH, 0.1, FIN);
}

/** Free-standing beam, used under the lowest storey and across openings. */
export function girder(c: C, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0 = -0.7, d1 = 0.14, band = false) {
  const m = c.m.use(c.lod ? frameWhite : S.white);
  if (c.lod) { bx(m, f, s0, h0, d0, s1, h1, d1 - 0.15, c.lod === 2 ? 1 : 49); return; }
  const k = Math.max(1, Math.round((s1 - s0) / 1.45)), pw = (s1 - s0) / k, top = band ? h1 - 0.25 : h1;
  for (let j = 0; j < k; j++) { m.use(j % 3 === 1 ? S.white2 : S.white); beam(m, f, s0 + j * pw + 0.012, y(h0), s0 + (j + 1) * pw - 0.012, y(top), d1 - 0.2, d1, 0.05); }
  m.use(S.joint); rc(m, f, s0, h0, s1, top, d1 - 0.08);
  m.use(S.soffit); bx(m, f, s0, h0, d0, s1, top, d1 - 0.2, 50);
  if (band) { m.use(S.blue); beam(m, f, s0, y(top), s1, y(h1), d0, d1 + 0.04, 0.04); }
}

/** Depth of the skewed transition bays at their outer corner. */
export const SKEW = 2.8;

/**
 * Transition bays whose frame and glazing swing back in plan toward one corner,
 * leaving a wedge of deck below and a wedge of soffit above.
 */
export function skew(c: C, f: HeroFrame, s: number, w: number, h: number, i: number, n: number, key: number, left: boolean, kinds: Kind[] = []) {
  const m = c.m, top = h + n * PITCH, edge = 0.05;
  const dl = left ? -SKEW : -0.1, dr = left ? -0.1 : -SKEW;
  const g = frameOn(xz(f, s, dl), xz(f, s + w, dr));
  for (let k = 0; k < n; k++) bay(c, g, 0, g.len, h + k * PITCH, i + k, key, kinds[k] ?? 'glass');
  const wedge = (hh: number) => [P(f, s, hh, edge), P(f, s + w, hh, edge), P(f, s + w, hh, dr - 0.7), P(f, s, hh, dl - 0.7)];
  m.use(S.soffit); face(m, wedge(top), [0, -1, 0]);
  m.use(S.roof); face(m, wedge(h), [0, 1, 0]);
  // Fascia under the curtain wall above.
  m.use(S.white2); bx(m, f, s, top - 0.25, -0.4, s + w, top, c.lod ? -0.12 : 0.02, c.lod === 2 ? 1 : 33);
  // Return wall at the deep end.
  const e = left ? s : s + w;
  const r = left ? frameOn(xz(f, e, 0), xz(f, e, -SKEW - 0.7)) : frameOn(xz(f, e, -SKEW - 0.7), xz(f, e, 0));
  m.use(S.white2); rc(m, r, 0, h, r.len, top);
  if (c.lod) return;
  m.use(S.blue);
  for (let k = 0; k < n; k++) bx(m, r, 0, h + k * PITCH + BEAM, 0, r.len, h + (k + 1) * PITCH, 0.06, LEDGE);
  // Panel joints across the soffit.
  m.use(S.joint);
  for (let j = 1; j < 7; j++) {
    const t = j / 7, x = s + w * t, d = dl + (dr - dl) * t;
    if (d < -0.8) bx(m, f, x - 0.04, top - 0.02, d, x + 0.04, top, -0.4, 32);
  }
}
