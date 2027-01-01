// Upper storeys of the Royal at Chinatown block: shuttered windows, corner pavilions and gabled name panels.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { bigC, royal } from './script';
import { dir, OUT, turn, type Hole, type Kit } from './kit';
import { ATTIC, DUSTY, EAVE, JOINERY, L2, L3, lamp, LOUVRE, paint, PIPE, roofAt, shade, SHUTTER, SURROUND, SHUTTER_HEX, SHUTTER_TINTS, TIMBER_SOFFIT, TOP, TRIM, WALL, WALL_HEX, WALL_TINTS, worn } from './look';

type WinKind = 'tall' | 'mid' | 'short' | 'arch';
interface Spec { w: number; h: number; rise: number; rec: number }
const SPEC: Record<WinKind, Spec> = {
  tall: { w: 1.15, h: 2.7, rise: 0, rec: 0.22 },
  mid: { w: 1.2, h: 1.75, rise: 0, rec: 0.2 },
  short: { w: 1.15, h: 2.45, rise: 0, rec: 0.2 },
  arch: { w: 1.15, h: 2.15, rise: 0.575, rec: 0.24 },
};
const SILL2 = L2 + 0.3, SILL3 = L3 + 0.2;
const GLASS: HeroWindow = { room: 'restaurant', lit: 0, kelvin: 2900, reflect: 0.4, tint: '#707674', depth: 5 };
const SEG = 10;

const arc = (a: Spec, t: number, g = 0): [number, number] => {
  const an = Math.PI * (t - 0.5), r = a.w / 2 + g;
  return [Math.sin(an) * r, a.h + Math.cos(an) * r];
};

/** Reveal, surround, glazing and joinery. Origin at the bottom centre of the opening. */
function opening(k: Kit, f: HeroFrame, kind: WinKind) {
  const a = SPEC[kind], c = a.w / 2, crown = a.h + a.rise, out = dir(f, 0, 0, 1), d0 = -a.rec;
  const at = (v: [number, number], d: number) => k.p(f, v[0], v[1], d);
  k.use(WALL);
  k.side(f, -c, 0, a.h, d0, 0, 1); k.side(f, c, 0, a.h, d0, 0, -1);
  k.use(DUSTY); k.flat(f, -c, d0, c, 0, 0);
  k.pane(f, -c, 0, c, crown, d0, GLASS);
  // Glazed casements behind the shutters.
  k.use(JOINERY);
  k.box(f, -0.04, 0, d0, 0.04, a.h, d0 + 0.05, 13);
  for (const t of kind === 'mid' ? [0.5] : [0.4, 0.7]) k.box(f, -c, a.h * t - 0.03, d0, c, a.h * t + 0.03, d0 + 0.04, 49);
  for (const s of [-c, c - 0.07]) k.rect(f, s, 0, s + 0.07, a.h, d0 + 0.03);
  if (kind === 'arch') {
    for (let i = 0; i < SEG; i++) {
      const t0 = i / SEG, t1 = (i + 1) / SEG, p = arc(a, t0), q = arc(a, t1);
      const o = dir(f, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - a.h, 0), inn: [number, number, number] = [-o[0], -o[1], -o[2]];
      k.use(WALL);
      k.quadT(at(p, 0), at(q, 0), k.p(f, q[0], crown, 0), k.p(f, p[0], crown, 0), out);
      k.quadT(at(p, 0), at(q, 0), at(q, d0), at(p, d0), inn);
      // Light curved hood.
      k.use(SURROUND);
      const ring = (g0: number, e0: number, g1: number, e1: number, tw: [number, number, number]) => k.quadT(at(arc(a, t0, g0), e0), at(arc(a, t1, g0), e0), at(arc(a, t1, g1), e1), at(arc(a, t0, g1), e1), tw);
      ring(0, 0, 0, 0.04, inn); ring(0, 0.04, 0.08, 0.04, out); ring(0.08, 0.04, 0.1, 0.08, out); ring(0.1, 0.08, 0.14, 0.08, out); ring(0.14, 0.08, 0.14, 0, o);
      k.use(JOINERY); ring(-0.06, d0 + 0.04, 0, d0 + 0.04, out);
    }
    k.use(SURROUND);
    for (const s of [-c - 0.14, c]) k.ledge(f, s, a.h - 0.08, 0, s + 0.14, a.h + 0.01, 0.09, 0.02);
    // Fanlight spokes.
    k.use(SHUTTER);
    k.box(f, -c, a.h - 0.05, d0, c, a.h + 0.04, d0 + 0.1, 49);
    for (let i = 1; i < 7; i++) { const p = arc(a, i / 7, -0.36), q = arc(a, i / 7); k.bar(f, p[0], p[1], q[0], q[1], 0.055, d0 + 0.05, d0 + 0.05); }
    for (let i = 0; i < 6; i++) { const p = arc(a, i / 6, -0.36), q = arc(a, (i + 1) / 6, -0.36); k.bar(f, p[0], p[1], q[0], q[1], 0.06, d0 + 0.055, d0 + 0.055); }
  } else {
    k.use(WALL); k.flat(f, -c, d0, c, 0, a.h, true);
    k.use(SURROUND); k.ledge(f, -c - 0.12, a.h, 0, c + 0.12, a.h + 0.13, 0.05, 0.02);
  }
  k.use(SURROUND);
  for (const s of [-c - 0.12, c]) k.bevel(f, s, 0, 0, s + 0.12, kind === 'arch' ? a.h - 0.08 : a.h, 0.04, 0.015, 13);
  k.use(worn(SURROUND, 0.5)); k.ledge(f, -c - 0.14, -0.1, 0, c + 0.14, 0, 0.1, 0.025);
}

/** Juliet balustrade inside a tall window. */
function rail(k: Kit, f: HeroFrame) {
  const c = SPEC.tall.w / 2;
  k.use(JOINERY);
  k.box(f, -c, 0.9, -0.07, c, 0.98, 0, 49);
  k.box(f, -c, 0.08, -0.06, c, 0.14, -0.01, 17);
  for (let i = 1; i < 6; i++) { const s = -c + (i * 2 * c) / 6; k.box(f, s - 0.03, 0.14, -0.055, s + 0.03, 0.9, -0.015, 13); }
}

/** One shutter leaf hinged at s=0, extending toward +s. */
function leaf(k: Kit, f: HeroFrame, w: number, h: number, open: boolean, full: boolean) {
  const t = 0.05, st = 0.08, back = open ? 2 : 0, low = full ? 0.12 : h * 0.4, mid = (low + h) / 2;
  k.use(SHUTTER);
  k.box(f, 0, 0, 0, st, h, t, (open ? 13 : 9) | back);
  k.box(f, w - st, 0, 0, w, h, t, (open ? 13 : 5) | back);
  const rails = [[0, 0.12], [mid - 0.05, mid + 0.05], [h - 0.1, h]];
  if (!full) rails.push([low - 0.06, low + 0.06]);
  for (const [a, b] of rails) k.box(f, st, a, 0, w - st, b, t, (open ? 49 : 33) | back);
  if (!full) {
    k.box(f, st, 0.12, 0.02, w - st, low - 0.06, 0.025, 1 | back);
    k.use({ ...SHUTTER, tint: LOUVRE.tint }); k.rect(f, st + 0.08, 0.22, w - st - 0.08, low - 0.16, 0.03); k.use(SHUTTER);
  }
  k.use(LOUVRE); k.box(f, st, full ? low : low + 0.06, 0.015, w - st, h - 0.1, 0.02, 1 | back);
}

/** Short round-headed niche low between two upper windows. */
function niche(k: Kit, f: HeroFrame, h: number) {
  const c = 0.13, w = 0.05, n = 6, at = (i: number, r: number): [number, number] => [Math.cos((i / n) * Math.PI) * r, h + Math.sin((i / n) * Math.PI) * r];
  k.use(TRIM);
  k.box(f, -c - w, 0, 0, -c, h, 0.035, 13); k.box(f, c, 0, 0, c + w, h, 0.035, 13);
  k.box(f, -c - w, -0.05, 0, c + w, 0, 0.05, 49);
  for (let i = 0; i < n; i++) { const p = at(i, c + w / 2), q = at(i + 1, c + w / 2); k.bar(f, p[0], p[1], q[0], q[1], w, 0, 0.035); }
}

/** Slim pilaster on the side streets, carrying the downpipe. */
function slim(k: Kit, f: HeroFrame, s: number) {
  k.use(TRIM);
  k.bevel(f, s - 0.14, L2 + 0.08, 0, s + 0.14, L3 - 0.32, 0.06, 0.02, 13);
  k.bevel(f, s - 0.14, L3 + 0.1, 0, s + 0.14, TOP - 0.6, 0.06, 0.02, 13);
  k.box(f, s - 0.17, TOP - 0.6, 0, s + 0.17, TOP - 0.45, 0.1, 61);
  k.ledge(f, s - 0.2, TOP - 0.45, 0, s + 0.2, TOP - 0.32, 0.14, 0.02);
  k.box(f, s - 0.17, L3 - 0.62, 0, s + 0.17, L3 - 0.46, 0.1, 61);
  k.ledge(f, s - 0.2, L3 - 0.46, 0, s + 0.2, L3 - 0.34, 0.14, 0.02);
}

/** Pilaster on a party line, split at the string course so no vertex is buried. */
function pier(k: Kit, f: HeroFrame, s: number, w: number, h1: number, d = 0.1) {
  const a = s - w / 2, b = s + w / 2;
  const cap = k.mod('capital', (q, g) => {
    q.use(TRIM);
    q.box(g, -0.24, -0.4, 0, 0.24, -0.32, 0.14, 61);
    q.box(g, -0.23, -0.32, 0, 0.23, -0.16, 0.12, 13);
    q.box(g, -0.26, -0.16, 0, 0.26, -0.06, 0.18, 45);
    q.ledge(g, -0.3, -0.06, 0, 0.3, 0.08, 0.24, 0.025);
  });
  k.use(TRIM);
  k.bevel(f, a, L2 + 0.08, 0, b, L3 - 0.72, d, 0.03, 13);
  k.put(cap, f, s, L3 - 0.32, 0);
  k.use(TRIM);
  k.bevel(f, a, L3 + 0.1, 0, b, h1 - 0.55, d, 0.03, 13);
  k.put(cap, f, s, h1 - 0.15, 0);
  k.use(TRIM); k.box(f, a, h1 - 0.07, 0, b, h1, d, 13);
}

function downpipe(k: Kit, f: HeroFrame, s: number, top: number, eave: number, d = 0.2) {
  const m = k.mod(`pipe${top.toFixed(2)}${d}`, (q, g) => {
    q.use(PIPE);
    const P: [number, number][] = [[eave + 0.08, top], [eave + 0.08, top - 0.3], [d, top - 0.3 - (eave + 0.08 - d)], [d, L2 - 0.3]];
    for (let i = 0; i + 1 < P.length; i++) q.rod(q.p(g, 0, P[i][1], P[i][0]), q.p(g, 0, P[i + 1][1], P[i + 1][0]), 0.055, 6);
    for (const y of [L2 + 1.2, L3 + 1.2]) { q.post(g, 0, d, 0.068, y, y + 0.08, 6, 0.068, false); q.box(g, -0.03, y, 0, 0.03, y + 0.08, d, 12); }
  });
  k.put(m, f, s, 0, 0);
}

function flood(k: Kit, f: HeroFrame, s: number, h: number) {
  const m = k.mod('flood', (q, g) => {
    q.use(paint('#8c8e8e', 0.55)); q.box(g, -0.025, -0.025, 0, 0.025, 0.025, 0.2, 60);
    q.ext(g, -0.12, 0.12, [[0.18, -0.06], [0.32, -0.06], [0.36, 0.1], [0.22, 0.12]]);
    q.use(lamp('#ffd8a8', 0.5, '#b8b4ac')); q.flat(g, -0.09, 0.24, 0.09, 0.34, 0.125);
  });
  k.put(m, f, s, h, 0);
}

export interface Bay {
  s0: number; s1: number; n: number; arch?: boolean; top?: number; pitch?: number;
  /** Explicit window centres. */
  at?: number[];
  /** Span of the bay whose wall rises to ATTIC. */
  up?: [number, number];
  /** Shorter flanking windows on the second floor. */
  flank?: boolean;
  /** Shutter state of each second-floor window: 0 shut, 1 half open, 2 open. */
  low?: number[];
}
export interface Elev { side?: boolean; f: HeroFrame; bays: Bay[]; seed: number; open?: number; lit?: number; wrap0?: boolean; wrap1?: boolean }

interface Win { s: number; y: number; kind: WinKind; win: Partial<HeroWindow>; state: number; swing: [number, number]; tone: number }

/** Shared by LOD0 and LOD1 so the same windows stay open and lit. */
function windows(o: Elev, b: Bay, i: number): Win[] {
  const out: Win[] = [], c = (b.s0 + b.s1) / 2, pitch = b.pitch ?? (b.n === 3 ? 1.8 : 2.35);
  for (const fl of [2, 3]) {
    const gr = new Rng(o.seed * 131 + i * 17 + fl * 7), kelvin = gr.pick([2600, 2800, 3000, 3200, 3500]), seed = gr.int(1, 9999);
    const groupLit = gr.chance((o.lit ?? 0.3) * (fl === 2 ? 1.2 : 0.7)), lvl = +gr.range(0.2, 0.45).toFixed(2);
    for (let j = 0; j < b.n; j++) {
      const r = gr.fork(j + 3), p = (o.open ?? 0.2) * (fl === 2 ? 1.4 : 0.4), x = r.next();
      const state = fl === 2 && b.low ? b.low[j] : x < p ? 2 : x < p * 1.5 ? 1 : 0;
      const kind: WinKind = fl === 3 ? (b.arch ? 'arch' : 'short') : b.flank && j !== 1 ? 'mid' : 'tall';
      const base = r.range(100, 170);
      out.push({
        s: b.at ? b.at[j] : c + (j - (b.n - 1) / 2) * pitch, y: fl === 3 ? SILL3 : kind === 'mid' ? SILL2 + 0.95 : SILL2, kind, state,
        win: { room: fl === 2 ? 'restaurant' : 'hotel', lit: groupLit ? lvl : 0, kelvin, blind: +r.range(0, fl === 2 ? 0.35 : 0.7).toFixed(2), seed },
        swing: [base + r.range(-12, 8), base + r.range(-12, 8)], tone: r.int(0, SHUTTER_TINTS.length - 1),
      });
    }
  }
  return out;
}

const toneOf = (t: Hex, wear: number) => (s: HeroSurface) => (s.tint === SHUTTER_HEX ? { tint: t, wear } : s.tint === LOUVRE.tint ? { tint: shade(t, 0.95), wear } : undefined);

export function elevation(k: Kit, o: Elev) {
  const { f } = o;
  if (k.far) {
    const s0 = o.bays[0].s0, s1 = o.bays[o.bays.length - 1].s1, n = o.bays.reduce((a, b) => a + b.n, 0), cell = (s1 - s0) / n;
    k.pane(f, s0, L2, s1, L3, 0, { ...GLASS, lit: 0.35, cell: [cell, L3 - L2], litShare: 0.25, frame: [0.7, 0.45], frameColor: WALL_HEX, seed: o.seed });
    k.pane(f, s0, L3, s1, TOP, 0, { ...GLASS, room: 'hotel', lit: 0.35, cell: [cell, TOP - L3], litShare: 0.12, frame: [0.75, 0.5], frameColor: WALL_HEX, seed: o.seed + 1 });
    k.use(WALL); for (const b of o.bays) { if (b.top) k.rect(f, b.s0, TOP, b.s1, b.top); if (b.up) k.rect(f, b.up[0], TOP, b.up[1], ATTIC); }
    return;
  }
  o.bays.forEach((b, i) => {
    const ws = windows(o, b, i), top = b.top ?? TOP + 0.2, v = (i + o.seed) % 3;
    const wall: HeroSurface = { ...WALL, tint: WALL_TINTS[(i * 2 + o.seed) % WALL_TINTS.length], wear: 0.18 + 0.07 * v, rough: 0.84 + 0.05 * v };
    const holes = ws.map((w): Hole => { const a = SPEC[w.kind]; return [w.s - a.w / 2, w.y, w.s + a.w / 2, w.y + a.h + a.rise]; });
    k.use(wall);
    if (!k.near) {
      k.wall(f, b.s0, L2, b.s1, top, 0, holes);
      if (b.up) k.rect(f, b.up[0], top, b.up[1], ATTIC);
      ws.forEach((w, j) => {
        const [x0, y0, x1, y1] = holes[j], a = SPEC[w.kind];
        if (w.state === 2) { k.pane(f, x0, y0, x1, y1, 0, { ...GLASS, ...w.win, bars: [2, 3], frameColor: '#74383a' }); return; }
        k.use({ ...LOUVRE, tint: shade(SHUTTER_TINTS[w.tone], 0.88) }); k.rect(f, x0, y0, x1, y0 + a.h);
        if (a.rise) k.pane(f, x0, y0 + a.h, x1, y1, 0, { ...GLASS, ...w.win, bars: [3, 1], frameColor: SHUTTER_HEX });
      });
      return;
    }
    // Each storey weathers a little differently; the band under the eaves carries more streaking.
    k.use(wall); k.wall(f, b.s0, L2, b.s1, L3, 0, holes, [L2 + 0.08, L3 - 0.32]);
    const upper = worn(wall, wall.wear! + 0.1);
    k.use(upper); k.wall(f, b.s0, L3, b.s1, top, 0, holes, [L3 + 0.1]);
    if (b.up) k.rect(f, b.up[0], top, b.up[1], ATTIC);
    for (const w of ws) {
      const a = SPEC[w.kind], c = a.w / 2, ws2 = w.y > L3 ? upper : wall;
      const over = (s: HeroSurface) => (s.tint === WALL_HEX ? { tint: ws2.tint, wear: ws2.wear, rough: ws2.rough } : undefined);
      k.put(k.mod(`win-${w.kind}`, (q, g) => opening(q, g, w.kind)), f, w.s, w.y, 0, { win: w.win, surf: over });
      if (w.state && w.kind === 'tall') k.put(k.mod('rail', rail), f, w.s, w.y, -a.rec + 0.12);
      const tone = { surf: toneOf(SHUTTER_TINTS[w.tone], 0.2 + 0.07 * (w.tone % 3)) };
      [-1, 1].forEach((sd, j) => {
        const isOpen = w.state === 2 || (w.state === 1 && sd > 0);
        const m = k.mod(`leaf-${w.kind}-${isOpen}`, (q, g) => leaf(q, g, c, a.h - 0.02, isOpen, w.kind === 'mid'));
        if (!isOpen) { k.put(m, f, sd < 0 ? w.s - c : w.s, w.y, -0.08, tone); return; }
        const hinge = w.s + sd * (c + 0.02);
        k.put(m, turn(f, hinge, 0.07, sd < 0 ? -w.swing[j] : 180 + w.swing[j]), 0, w.y, -0.025, tone);
      });
      if (w.kind === 'mid') {
        // Recessed apron panel under the flanking windows.
        k.put(k.mod('apron', (q, g) => {
          q.use(worn(TRIM, 0.5));
          q.box(g, -0.6, 0, 0, 0.6, 0.06, 0.03, 49); q.box(g, -0.6, 0.6, 0, 0.6, 0.66, 0.03, 49);
          q.box(g, -0.6, 0.06, 0, -0.54, 0.6, 0.03, 13); q.box(g, 0.54, 0.06, 0, 0.6, 0.6, 0.03, 13);
        }), f, w.s, SILL2 + 0.02, 0);
      }
    }
    const low = ws.filter((w) => w.y < L3);
    if (b.n === 3) for (let j = 0; j + 1 < low.length; j++) k.put(k.mod('niche', (q, g) => niche(q, g, 0.62)), f, (low[j].s + low[j + 1].s) / 2, SILL3 + 0.12, 0);
    const gap = (low[0].s + low[1].s) / 2;
    flood(k, f, b.at ? b.s0 + (b.s0 < 1 ? 0.9 : b.s1 - b.s0 - 0.9) : gap, L2 + 0.25);
    if (i % 2 === 0 && !b.at) flood(k, f, (low[low.length - 1].s + low[low.length - 2].s) / 2, L3 + 0.2);
    k.light(k.p(f, (b.s0 + b.s1) / 2, L2 + 2.2, 3.0), '#fff0e2', 0.3, 11);
  });

  // String courses.
  const s0 = o.bays[0].s0, s1 = o.bays[o.bays.length - 1].s1, m0 = o.wrap0 ? 1 : 0, m1 = o.wrap1 ? 1 : 0;
  k.use(TRIM);
  if (!k.near) { k.box(f, s0, L3 - 0.25, 0, s1, L3 + 0.05, 0.12, 49); k.box(f, s0, L2 - 0.15, 0, s1, L2 + 0.05, 0.12, 49); return; }
  k.mould(f, s0, s1, [[0, L3 - 0.32], [0.05, L3 - 0.28], [0.05, L3 - 0.2], [0.1, L3 - 0.16], [0.1, L3 - 0.1], [0.16, L3 - 0.05], [0.16, L3 + 0.05]], m0, m1);
  k.mould(f, s0, s1, [[0, L2 - 0.22], [0.08, L2 - 0.16], [0.08, L2 - 0.08], [0.15, L2 - 0.03], [0.15, L2 + 0.04]], m0, m1);
  k.use(DUSTY);
  k.mould(f, s0, s1, [[0.16, L3 + 0.05], [0, L3 + 0.1]], m0, m1);
  k.mould(f, s0, s1, [[0.15, L2 + 0.04], [0, L2 + 0.08]], m0, m1);

  // Piers and downpipes on the bay lines.
  for (let i = 0; i <= o.bays.length; i++) {
    const A = o.bays[i - 1], B = o.bays[i], x = B ? B.s0 : A.s1, w = 0.42;
    const s = !A ? x + w / 2 : !B ? x - w / 2 : x, h1 = Math.max(A?.top ?? TOP, B?.top ?? TOP);
    if (o.side) {
      if (A && B) { slim(k, f, x); downpipe(k, f, x, roofAt(EAVE) - 0.12, EAVE, 0.22); }
      else if (A?.up || B?.up) pier(k, f, s, w, ATTIC);
      else downpipe(k, f, A ? x - 0.3 : x + 0.3, roofAt(EAVE) - 0.12, EAVE, 0.22);
      continue;
    }
    pier(k, f, s, w, h1);
    if (A && B) downpipe(k, f, s + (A.top ? 0.36 : -0.36), roofAt(EAVE) - 0.12, EAVE);
  }
  // Service cable along the lower string course.
  k.use(paint('#5a5a5a', 0.7));
  for (let i = 0; i < o.bays.length; i += 1) if ((i + o.seed) % 3 !== 2) k.cable(k.p(f, o.bays[i].s0, L3 - 0.36, 0.2), k.p(f, o.bays[i].s1, L3 - 0.36, 0.2), 0.06 + 0.03 * (i % 2), 0.022, 3);
}

/** Eaves soffit, rafters, fascia and gutter between s0 and s1. */
export function eaves(k: Kit, f: HeroFrame, s0: number, s1: number, base = roofAt(0), e = EAVE) {
  const y = (d: number) => base - d * 0.42, under = (d: number) => y(d) - 0.1;
  k.use(TIMBER_SOFFIT);
  k.quadT(k.p(f, s0, under(e), e), k.p(f, s1, under(e), e), k.p(f, s1, under(0), 0), k.p(f, s0, under(0), 0), [0, -1, 0]);
  k.use(PIPE); k.rect(f, s0, under(e) - 0.06, s1, y(e) + 0.02, e + 0.02);
  if (k.far) return;
  k.box(f, s0, under(e) - 0.06, e + 0.02, s1, under(e) + 0.08, e + 0.16, 33);
  if (!k.near) return;
  for (const [s, sg] of [[s0, -1], [s1, 1]]) k.polyT([k.p(f, s, y(e), e), k.p(f, s, y(0), 0), k.p(f, s, under(0), 0), k.p(f, s, under(e), e)], dir(f, sg, 0, 0));
  const rafter = k.mod(`rafter${e}`, (q, g) => { q.use(TIMBER_SOFFIT); q.ext(g, -0.04, 0.04, [[0, -0.1], [e - 0.05, -(e - 0.05) * 0.42 - 0.1], [e - 0.05, -(e - 0.05) * 0.42 - 0.2], [0, -0.2]], false); });
  for (let s = s0 + 0.3; s < s1 - 0.1; s += 0.75) k.put(rafter, f, s, base, 0);
  k.use(TRIM); k.box(f, s0, under(0) - 0.32, 0, s1, under(0) - 0.2, 0.08, 33);
}

/** Louvred attic band on the Trengganu face of a pavilion. */
export function attic(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const a = s0 + 0.5, b = s1 - 0.5, y0 = TOP + 0.1, y1 = ATTIC - 0.1;
  k.use({ ...LOUVRE, tint: '#a8a49c', scale: 1.2 }); k.rect(f, a, y0, b, y1, 0.02);
  if (!k.near) return;
  k.use({ ...SHUTTER, tint: '#dcd8d0' });
  const n = 8;
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; k.box(f, x - 0.04, y0, 0, x + 0.04, y1, 0.08, 13); }
  for (const y of [y0, y1]) k.box(f, a - 0.04, y - 0.05, 0, b + 0.04, y + 0.05, 0.09, 49);
  k.use(DUSTY); k.ledge(f, a - 0.1, y0 - 0.15, 0, b + 0.1, y0 - 0.05, 0.13);
}

export const GABLE = 1.9; // rise of the pavilion gable

/** Left half of a curved-crown gable outline, from the shoulder to the peak. */
export function crown(c: number, half: number, y: number, rise: number, n = 5): [number, number][] {
  const r = half * 0.42, cy = y + rise - r, pts: [number, number][] = [[c - half, y + rise * 0.12]];
  for (let i = 0; i <= n; i++) { const a = ((62 * (1 - i / n)) * Math.PI) / 180; pts.push([c - Math.sin(a) * r, cy + Math.cos(a) * r]); }
  return pts;
}

/** Gabled parapet with the building's name on the side-street face of a pavilion. */
export function gable(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const c = (s0 + s1) / 2, half = (s1 - s0) / 2, y = ATTIC, peak = y + GABLE, sh = y + GABLE * 0.12;
  const L = crown(c, half, y, GABLE, k.near ? 5 : 2);
  const edge: [number, number][] = [...L, ...L.slice(0, -1).reverse().map(([s, h]): [number, number] => [2 * c - s, h])];
  const outline: [number, number][] = [[s0, y], [s1, y], ...edge.slice().reverse()];
  k.use(WALL);
  k.shape(f, outline, 0);
  k.polyT(outline.map(([s, h]) => k.p(f, s, h, -0.25)), dir(f, 0, 0, -1));
  k.use(TRIM);
  for (let i = 0; i + 1 < edge.length; i++) {
    const [p, q] = [edge[i], edge[i + 1]];
    k.quadT(k.p(f, p[0], p[1], 0.12), k.p(f, q[0], q[1], 0.12), k.p(f, q[0], q[1], -0.3), k.p(f, p[0], p[1], -0.3), dir(f, (p[0] + q[0]) / 2 - c, 1, 0));
    if (!k.far) k.bar(f, p[0], p[1] - 0.1, q[0], q[1] - 0.1, 0.2, 0, 0.12);
  }
  for (const [s, sg] of [[s0, -1], [s1, 1]]) k.side(f, s, y, sh, -0.25, 0, sg);
  if (k.far) return;
  const a = s0 + 0.72, b = s1 - 0.72, p0 = L3 + 2.85, p1 = y + 0.15, ink = '#4e4c4a';
  k.use({ mat: 'plaster', tint: '#e0e0e0', wear: 0.25, detail: 0.5, rough: 0.85, ao: 1.15 }); k.rect(f, a, p0, b, p1, 0.012);
  const name = k.mod('royal', (q, g) => { q.use(paint('#5e5a56', 0.7)); royal(q, g, 0, 1.62, 0.88); q.use(paint(ink, 0.7)); bigC(q, g, -0.92, 0.6, 0.38); });
  k.put(name, f, c, p0 - 0.1, 0.03);
  // "HINATOWN" tucks into the open side of the C, with "AT" above it.
  const t0 = c - 0.86, th = 0.28;
  k.sign(f, t0, p0 + 0.22, t0 + th * 7.4, p0 + 0.22 + th, 0.04, 'HINATOWN', ink, 0.08, 'serif', 500);
  k.sign(f, t0 + 0.3, p0 + 0.58, t0 + 0.3 + 0.2 * 1.8, p0 + 0.78, 0.04, 'AT', ink, 0.08, 'serif', 500);
  if (!k.near) return;
  k.use(TRIM);
  for (const s of [s0 + 0.21, s1 - 0.21]) k.box(f, s - 0.21, y, 0, s + 0.21, sh, 0.16, OUT);
  // Inner moulding that follows the rake and rises into a pointed niche under the crown.
  const [e0, e1] = [L[0], L[1]], rake = (x: number) => e0[1] + ((x - e0[0]) / (e1[0] - e0[0])) * (e1[1] - e0[1]) - 0.5;
  const left: [number, number][] = [[s0 + 0.6, p0 + 0.3], [s0 + 0.6, rake(s0 + 0.6)], [c - 0.8, rake(c - 0.8) - 0.12]];
  const nb = rake(c - 0.8) - 0.12, nt = peak - 0.45;
  for (let i = 1; i <= 8; i++) { const t = i / 8, x = t < 0.4 ? 0.8 - 0.4 * (t / 0.4) : 0.4 * Math.cos(((t - 0.4) / 0.6) * 1.5708); left.push([c - x, nb + (nt - nb) * (t < 0.4 ? t * 0.5 : 0.2 + ((t - 0.4) / 0.6) * 0.8)]); }
  const line = [...left, ...left.slice(0, -1).reverse().map(([s, h]): [number, number] => [2 * c - s, h])];
  for (let i = 0; i + 1 < line.length; i++) k.bar(f, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1], 0.09, 0, 0.07);
  k.light(k.p(f, c, p0 - 0.2, 1.8), '#ffe8d0', 0.3, 6);
}
