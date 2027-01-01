// OUE Downtown 2 (former DBS Building Tower Two, 1994): a pale clad slab of punched windows over a recessed
// glazed storey, crowned by three rows of open slots. The rear face groups its windows around the core.
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { shadeHex } from '../../../core/geom';
import { at, back, flat, Grid, hash, OWN, roomAt, S } from './kit';
import type { K, Tenancy } from './kit';
import { LOOK } from './look';

/** The same grid as the Downtown Gallery podium that wraps this tower below 19.5 m. */
export const OUE_GRID = new Grid(frameOn([-538, 738.3], [-400.5, 514.8]));
const PITCH = 2.85, EDGE = 0.75, NE = 9, NL = 23;
const WID = NE * PITCH + 2 * EDGE, LEN = NL * PITCH + 2 * EDGE;
const CS = 168.1, CD = -14.6;
export const OUE_PLAN = { s0: CS - LEN / 2, s1: CS + LEN / 2, d0: CD - WID / 2, d1: CD + WID / 2 };
const PODIUM = 19, BASE = 24.2, STOREY = 3.85, FLOORS = 30, CROWN = BASE + FLOORS * STOREY, ROWS = 3, ROWH = 3.3;
export const OUE_TOP = CROWN + ROWS * ROWH + 0.6;
const WW = 1.74, WH = 2.4, SILL = 0.85, REC = 0.14;

const L = LOOK.oue;
const lift = (k = 1): Partial<HeroSurface> => ({ glow: +(L.lift * k).toFixed(4), glowColor: '#e6ecff' });
const clad = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface =>
  S('granite', tint, { rough: 0.55, detail: 0.2, wear: 0.1, weather: 0.5, bounce: L.bounce, ...lift(), ...o });
const M = {
  clad: clad(L.clad, { joints: [PITCH / 2, STOREY / 3, 0.03, 0.6] }),
  clad2: clad(L.clad2, { joints: [PITCH / 2, STOREY / 3, 0.03, 0.6] }),
  plain: clad(L.clad),
  spandrel: clad(shadeHex(L.clad, 0.98), { joints: [0, STOREY / 3, 0.03, 0.55] }),
  reveal: clad(shadeHex(L.clad, 0.72)),
  revealLit: clad(shadeHex(L.clad, 0.72), { glow: 0.08, glowColor: '#f4ece2' }),
  soffit: S('paint', '#6c6e72', { rough: 0.6, detail: 0.2, bounce: 0.3, glow: 0.05, glowColor: '#f0e6da' }),
  frame: S('panel', '#7d8488', { rough: 0.5, metal: 0.1 }),
  base: S('panel', '#474a50', { rough: 0.45, metal: 0.15 }),
  dark: S('paint', '#2a2d30', { rough: 0.9, detail: 0.1, ao: 0.6 }),
  louvre: S('louvre', '#8e8c86', { rough: 0.6, bounce: L.bounce }),
  roof: S('roof', '#77777a', { wear: 0.4 }),
  plant: S('panel', '#9a9c9e', { rough: 0.55, wear: 0.3 }),
  red: S('emissive', '#c85a50', { glow: 1.2, glowColor: '#ff4030' }),
};
const TEN: Tenancy = { seed: 61, share: L.share, kelvins: [3800, 4200, 4200, 4600, 5000, 3600], level: L.level, blinds: L.blinds };

type Kind = 'glass' | 'vent';
interface Col { c: number; kind: Kind; crown: boolean }

function columns(i: number, len: number): Col[] {
  const even = (n: number): Col[] => Array.from({ length: n }, (_, k) => ({ c: EDGE + (k + 0.5) * PITCH, kind: 'glass', crown: true }));
  if (i === 0) return even(NL);
  if (i !== 2) return even(NE);
  // Rear: three close columns at each end, then six widely spaced ones; the outer pair of those are vents.
  const out: Col[] = [];
  for (let k = 0; k < 3; k++) out.push({ c: EDGE + (k + 0.5) * PITCH, kind: 'glass', crown: true });
  const a = EDGE + 5.6 * PITCH, b = len - a;
  for (let k = 0; k < 6; k++) out.push({ c: a + ((b - a) * k) / 5, kind: k === 0 || k === 5 ? 'vent' : 'glass', crown: false });
  for (let k = 2; k >= 0; k--) out.push({ c: len - EDGE - (k + 0.5) * PITCH, kind: 'glass', crown: true });
  return out;
}

const glass = (o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: L.glass, lit: 0, reflect: L.reflect, depth: 7, crop: OWN, ...o });

function bay(m: HeroMesh, kind: Kind | 'slot', h: number, sill: number, rec: number) {
  return m.module(`${kind}-${h.toFixed(2)}`, (q) => {
    const top = sill + h;
    if (kind === 'slot') {
      q.use(M.spandrel); q.rect(LOCAL, -WW / 2, 0, WW / 2, sill, 0);
      q.use(M.reveal); q.reveal(LOCAL, -WW / 2, sill, WW / 2, top, -rec, 0);
      q.use(M.dark); q.rect(LOCAL, -WW / 2, sill, WW / 2, top, -rec);
      return;
    }
    q.use(M.spandrel); q.rect(LOCAL, -WW / 2, 0, WW / 2, sill, 0); q.rect(LOCAL, -WW / 2, top, WW / 2, STOREY, 0);
    q.use(M.reveal); q.reveal(LOCAL, -WW / 2, sill, WW / 2, top, -rec, 0);
    if (kind === 'vent') { q.use(M.louvre); q.rect(LOCAL, -WW / 2, sill, WW / 2, top, -rec); return; }
    q.pane(LOCAL, -WW / 2, sill, WW / 2, top, -rec, glass());
    // Pale low transom.
    q.use(M.frame);
    const t = sill + h * 0.26;
    q.box(LOCAL, -WW / 2, t - 0.05, -rec, WW / 2, t + 0.05, -rec + 0.05, 1 | 16 | 32);
  });
}

/** Stretches of wall between openings. */
function piers(cols: Col[], len: number): [number, number][] {
  const out: [number, number][] = []; let s = 0;
  for (const c of cols) { out.push([s, c.c - WW / 2]); s = c.c + WW / 2; }
  out.push([s, len]);
  return out;
}

function nearFace(k: K, f: HeroFrame, i: number, u0: number, per: number) {
  const { m, g } = k, cols = columns(i, f.len), y0 = g + BASE, y1 = g + CROWN, y2 = g + OUE_TOP;
  piers(cols, f.len).forEach(([a, b], j) => {
    m.use(hash(i, j, 3) < 0.3 ? M.clad2 : M.clad);
    m.rect(f, a, y0, b, y1, 0);
  });
  const G = bay(m, 'glass', WH, SILL, REC), V = bay(m, 'vent', WH, SILL, REC);
  for (let fl = 0; fl < FLOORS; fl++) for (const c of cols) {
    const h = y0 + fl * STOREY;
    if (c.kind === 'vent') { m.place(V, f, c.c, h); continue; }
    const r = roomAt(TEN, fl, u0 + c.c, per);
    m.place(G, f, c.c, h, 0, {
      win: {
        lit: r.lit, kelvin: r.kelvin, blind: r.blind, seed: r.seed, room: r.tenant % 4 === 1 ? 'office' : 'office-open',
        // The end facing down Shenton Way mirrors the dark street; the long faces catch more sky.
        ...(i === 3 ? {} : { tint: L.glass2, reflect: L.reflect2 }),
      },
      surf: r.lit ? (s) => (s === M.reveal ? M.revealLit : undefined) : undefined,
    });
  }
  // Crown: three rows of deep open slots in front of the plant.
  const cc = cols.filter((c) => c.crown), sh = 2.1, ss = 0.9, slot = bay(m, 'slot', sh, ss, 1.6);
  m.use(M.clad);
  for (const [a, b] of piers(cc, f.len)) m.rect(f, a, y1, b, y2, 0);
  for (const c of cc) {
    for (let r = 0; r < ROWS; r++) {
      const h = y1 + r * ROWH;
      m.place(slot, f, c.c, h);
      m.use(M.spandrel); m.rect(f, c.c - WW / 2, h + ss + sh, c.c + WW / 2, h + ROWH, 0);
    }
    m.use(M.spandrel); m.rect(f, c.c - WW / 2, y1 + ROWS * ROWH, c.c + WW / 2, y2, 0);
  }
}

/** Mid distance: each floor keeps its tenant's lit runs, drawn as shader cells between modelled piers. */
function midFace(k: K, f: HeroFrame, i: number, u0: number, per: number) {
  const { m, g } = k, cols = columns(i, f.len), y0 = g + BASE, y1 = g + CROWN, y2 = g + OUE_TOP;
  // Group evenly spaced columns into runs.
  const runs: Col[][] = [];
  for (const c of cols) {
    const last = runs[runs.length - 1];
    if (last && c.kind === 'glass' && last[0].kind === 'glass' && Math.abs(c.c - last[last.length - 1].c - PITCH) < 0.01) last.push(c);
    else runs.push([c]);
  }
  let s = 0;
  for (const run of runs) {
    const a = run[0].c - PITCH / 2, b = run[run.length - 1].c + PITCH / 2;
    m.use(M.clad); if (a > s + 0.01) m.rect(f, s, y0, a, y2, 0);
    s = b;
    for (let fl = 0; fl < FLOORS; fl++) {
      const h = y0 + fl * STOREY;
      if (run[0].kind === 'vent') {
        m.use(M.clad); m.rect(f, a, h, b, h + SILL); m.rect(f, a, h + SILL + WH, b, h + STOREY);
        m.rect(f, a, h + SILL, run[0].c - WW / 2, h + SILL + WH); m.rect(f, run[0].c + WW / 2, h + SILL, b, h + SILL + WH);
        m.use(M.louvre); m.rect(f, run[0].c - WW / 2, h + SILL, run[0].c + WW / 2, h + SILL + WH, -0.05);
        continue;
      }
      // Split the floor wherever the lighting changes.
      let st = 0;
      const key = (j: number) => roomAt(TEN, fl, u0 + run[j].c, per);
      for (let j = 1; j <= run.length; j++) {
        const r0 = key(st), r1 = j < run.length ? key(j) : null;
        if (r1 && r1.lit === r0.lit && r1.blind === r0.blind) continue;
        const x0 = a + st * PITCH, x1 = a + j * PITCH;
        m.pane(f, x0, h, x1, h + SILL + WH, 0, glass({
          tint: L.far, reflect: L.reflect2, lit: r0.lit, kelvin: r0.kelvin, blind: r0.blind, seed: r0.seed, cell: [PITCH, SILL + WH], litShare: 1,
          frame: [1 - WW / PITCH, SILL / (SILL + WH)], frameColor: L.clad,
        }));
        st = j;
      }
      m.use(M.clad); m.rect(f, a, h + SILL + WH, b, h + STOREY);
    }
    if (run[0].crown) {
      m.pane(f, a, y1, b, y1 + ROWS * ROWH, 0, { room: 'dark', lit: 0, reflect: 0.05, cell: [PITCH, ROWH], litShare: 0, frame: [1 - WW / PITCH, 0.36], frameColor: L.clad });
      m.use(M.clad); m.rect(f, a, y1 + ROWS * ROWH, b, y2);
    } else { m.use(M.clad); m.rect(f, a, y1, b, y2); }
  }
  m.use(M.clad); if (f.len > s + 0.01) m.rect(f, s, y0, f.len, y2, 0);
}

function farFace(k: K, f: HeroFrame, i: number) {
  const { m, g } = k, cols = columns(i, f.len), y0 = g + BASE, y1 = g + CROWN, y2 = g + OUE_TOP;
  const fr: [number, number] = [1 - WW / PITCH, 1 - WH / STOREY];
  const runs: Col[][] = [];
  for (const c of cols) {
    const last = runs[runs.length - 1];
    if (last && Math.abs(c.c - last[last.length - 1].c - PITCH) < 0.01) last.push(c); else runs.push([c]);
  }
  let s = 0;
  runs.forEach((run, j) => {
    const a = run[0].c - PITCH / 2, b = run[run.length - 1].c + PITCH / 2;
    m.use(M.plain); if (a > s + 0.01) m.rect(f, s, y0, a, y2);
    s = b;
    m.pane(f, a, y0, b, y1, 0, glass({ tint: L.far, reflect: L.reflect2, lit: L.level, kelvin: 4300, cell: [PITCH, STOREY], litShare: L.share, frame: fr, frameColor: L.clad, seed: 10 + i * 20 + j }));
    if (run[0].crown) {
      m.pane(f, a, y1, b, y2, 0, { room: 'dark', lit: 0, reflect: 0.05, cell: [PITCH, (y2 - y1) / ROWS], litShare: 0, frame: fr, frameColor: L.clad });
    } else { m.use(M.plain); m.rect(f, a, y1, b, y2); }
  });
  m.use(M.plain); if (f.len > s + 0.01) m.rect(f, s, y0, f.len, y2);
}

export function oue(k: K) {
  const { m, lod, g } = k, P = OUE_PLAN, G = OUE_GRID;
  const faces = G.faces(P.s0, P.s1, P.d0, P.d1), per = 2 * (LEN + WID);
  // Hidden core inside the podium.
  m.use(M.base); m.prism(G.ring(P.s0 + 1, P.s1 - 1, P.d0 + 1, P.d1 - 1), g - 0.5, g + PODIUM, false);
  // Recessed glazed storey between the podium roof and the slab.
  const IN = 1.3, inner = G.faces(P.s0 + IN, P.s1 - IN, P.d0 + IN, P.d1 - IN);
  inner.forEach((f, i) => {
    const n = Math.round(f.len / 8.5), w = f.len / n;
    if (lod === 2) { m.pane(f, 0, g + PODIUM, f.len, g + BASE, 0, glass({ lit: 0.4, kelvin: 3800, cell: [w, 6], litShare: 0.5, bars: [6, 1], frameColor: '#4a4e54' })); return; }
    for (let j = 0; j < n; j++) {
      const on = hash(i, j, 40) < 0.5;
      m.pane(f, j * w, g + PODIUM, (j + 1) * w, g + BASE, 0, glass({ tint: '#4c5664', lit: on ? 0.4 : 0, kelvin: 4000, reflect: 0.35, bars: [6, 2], frameColor: '#444a52', seed: 70 + i * 10 + j, blind: hash(i, j, 41) < 0.3 ? 0.6 : 0 }));
      if (lod === 0) { m.use(M.base); m.box(f, j * w - 0.5, g + PODIUM, -0.1, j * w + 0.5, g + BASE, 0.5, 13); }
    }
    if (lod === 0) for (let s = 6; s < f.len; s += 12) m.light({ pos: at(f, s, g + BASE - 1.2, 0.8), color: '#ffe0b8', intensity: 0.5, range: 8, spill: false });
  });
  m.use(M.soffit); m.cap(G.ring(P.s0, P.s1, P.d0, P.d1), g + BASE, true);
  let u = 0;
  faces.forEach((f, i) => {
    if (lod === 0) nearFace(k, f, i, u, per); else if (lod === 1) midFace(k, f, i, u, per); else farFace(k, f, i);
    u += f.len;
    if (lod < 2) {
      // Coping and inner parapet.
      m.use(M.plain); flat(m, f, 0, f.len, -0.4, 0, g + OUE_TOP);
      back(m, f, 0.4, g + OUE_TOP - 3, f.len - 0.4, g + OUE_TOP, -0.4);
      m.use(M.base); m.box(f, 0, g + BASE - 0.35, -0.3, f.len, g + BASE, 0.06, 1 | 32);
    }
  });
  m.use(M.roof);
  if (lod === 2) { m.cap(G.ring(P.s0, P.s1, P.d0, P.d1), g + OUE_TOP); return; }
  const ry = g + OUE_TOP - 3;
  m.cap(G.ring(P.s0 + 0.4, P.s1 - 0.4, P.d0 + 0.4, P.d1 - 0.4), ry);
  m.use(M.plant); m.box(G.f, CS - 14, ry, CD - 6, CS + 10, ry + 4.2, CD + 5, 31);
  m.use(M.louvre); m.box(G.f, CS + 14, ry, CD - 5, CS + 24, ry + 3.4, CD + 5, 31);
  m.use(M.red);
  for (const s of [P.s0 + 0.3, P.s1 - 0.3]) for (const d of [P.d0 + 0.3, P.d1 - 0.3]) m.box(G.f, s - 0.25, g + OUE_TOP, d - 0.25, s + 0.25, g + OUE_TOP + 0.5, d + 0.25, 31);
}
