// The bays of the rounded end that the race camera passes: individually modelled cladding panels in a deep reveal,
// smooth jointed fascia under a spandrel, narrow champagne fins in recessed channels, and composed reflections.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { LOCAL } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { bay } from './facade';
import { F, Q } from './kit';
import type { Kit } from './kit';
import * as L from './look';
import { ARC, BEAM, CLAD, FIN, HEAD, SILL, SOF, TOP, between, corner } from './plan';
import type { TileName } from './regions';

const HW = 0.64; // half width of a pier
const BACK = -1.0; // plane of the cladding
const LIP = 5.95; // top of the fascia

const flat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.5, detail: 0.05, bounce: 0.4, weather: 0.2, ...o });
const skin = (name: TileName, tint: Hex, o: Partial<HeroSurface> = {}) => L.ph(name, tint, { bounce: 0.45, wear: 0, age: 0, weather: 0.15, ...o });

const FASCIA = skin('fascia', '#c2c6ca', { bounce: 0.55 });
const HEADB = skin('band', '#a8a9ab');
const SPAN = skin('span', '#b0a898', { bounce: 0.55 });
const EDGE = flat('#a4a6a8');
const SIDE = flat('#8e8c8a');
const UNDER = flat('#6c6a68', { bounce: 0.5, ao: 0.8 });
const SOFFIT = flat('#8a8886', { bounce: 0.5, ao: 0.85 });
const JOINT = flat('#2a2c2e', { bounce: 0.3 });
const NOSE = flat('#8e9092', { bounce: 0.5 });
const GRANITE = L.pht('stone', '#8f857d', { mat: 'granite', bounce: 0.45, age: 0.15 });
const FOOT = L.pht('stone', '#948a82', { mat: 'granite', bounce: 0.5, age: 0.2 });
const CHAN = flat('#4a4542', { ao: 0.7, bounce: 0.35 });
const FINF = skin('fin', '#b8a67e', { bounce: 0.45, glow: 0.25, glowColor: '#ffc27a' });
const FINS = skin('fins', '#a39270', { bounce: 0.45, glow: 0.18, glowColor: '#ffc27a' });

type Sees = 'gdark' | 'gdark2' | 'gsky' | 'gmix' | 'gfilm';
const FILL: Record<Sees, [number, Hex, number]> = { gdark: [0.45, '#2c3236', 0.6], gdark2: [0.45, '#2e343a', 0.6], gsky: [1.05, '#a8bccf', 0.3], gmix: [0.9, '#a8bccf', 0.3], gfilm: [0.7, '#3c6480', 0.4] };

interface EndBay {
  /** Folds of the glazing as [share of width, projection]. */
  folds?: [number, number][];
  sees: Sees[];
  /** Share of the width where a column shows through the fascia. */
  notch?: number;
}
const BAYS: EndBay[] = [
  { folds: [[0.3, 0.8], [0.82, 0.7]], sees: ['gdark2', 'gdark', 'gdark'] },
  { folds: [[0.14, 0.8], [0.86, 0.85]], sees: ['gdark2', 'gdark', 'gdark2'], notch: 0.35 },
  { folds: [[0.16, 1.1], [0.72, 1.0]], sees: ['gdark', 'gdark2', 'gmix'] },
  { sees: ['gsky'] },
  { sees: ['gfilm'] },
];
export const END_BAYS = BAYS.length;
const ARCF = ARC.slice(1).map((p, i) => between(ARC[i], p));

/** A run of panels whose joints come from the tile, which holds four panels of `pw` metres. */
function panels(k: Kit, surf: HeroSurface, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, n: number, pw: number, off: number) {
  const u0 = (off % 4) * pw;
  k.use(surf).uvq(f, s0, h0, s1, h1, d, u0, 0, u0 + n * pw, 1);
}

function run(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, back: number, sees: Sees, seed: number, e0: number, e1: number, notch?: number) {
  const w = s1 - s0, n = Math.max(1, Math.round(w / 2.2)), m = w / n;
  const a = s0 - e0, b = s1 + e1, fd = d;
  // fascia
  if (notch !== undefined && k.near) {
    const x = s0 + w * notch;
    panels(k, FASCIA, f, a, x - 0.3, SOF, LIP, fd, 1, 2.6, seed);
    panels(k, FASCIA, f, x + 0.3, b, SOF, LIP, fd, Math.max(1, n - 1), 2.6, seed + 1);
    k.use(L.pht('stone', '#6e665f', { mat: 'granite', bounce: 0.4, ao: 0.8 })).rect(f, x - 0.3, SOF, x + 0.3, LIP, fd - 0.3);
    k.use(UNDER); k.jamb(f, x - 0.3, SOF, LIP, fd - 0.3, fd, 1); k.jamb(f, x + 0.3, SOF, LIP, fd - 0.3, fd, -1);
  } else panels(k, FASCIA, f, a, b, SOF, LIP, fd, n, 2.6, seed);
  k.use(SOFFIT).flat(f, a, b, back, fd, SOF, true);
  k.use(SPAN).uvq(f, a, LIP, b, SILL, d, ((seed % 4) - e0 / m) * 2.4, 0, ((seed % 4) + n + e1 / m) * 2.4, 1);
  // glazing
  const [fill, tint, glow] = FILL[sees], whole = sees === 'gsky' || sees === 'gfilm';
  const span = whole ? b - a : Math.max(b - a, 8), off = whole ? 0 : ((seed * 0.37) % 1) * (span - (b - a));
  k.use(L.lit(sees, glow, { tint, bounce: 0.9, fill, glowColor: '#ffe6c8' })).mrect(f, a, SILL, b, HEAD, d, [a - off, SILL, a - off + span, HEAD]);
  if (k.near) {
    k.use(JOINT);
    for (let i = e0 === 0 ? 0 : 1; i < n; i++) k.box(f, s0 + i * m - 0.035, LIP, d - (i ? 0 : 0.06), s0 + i * m + 0.035, HEAD, d + 0.05, 13);
    k.box(f, a, SILL - 0.04, d, b, SILL + 0.04, d + 0.03, 1);
  }
  // head band
  const hd = d + 0.04;
  panels(k, HEADB, f, a, b, HEAD, CLAD, hd, n, 2.6, seed + 2);
  k.use(NOSE).flat(f, a, b, back, hd, HEAD, true);
  k.use(EDGE).flat(f, a, b, back, hd, CLAD);
}

// Courses of the cladding from the bottom: height share and parity of the salmon columns.
const COURSES: [number, number][] = [[1, 0], [2, 1], [2, -1], [2, 0], [2, 1], [2, -1], [2, 0]];

function cladding(k: Kit, f: HeroFrame, s0: number, s1: number, r: Rng) {
  const w = s1 - s0, h0 = CLAD, h1 = BEAM;
  if (!k.near) { k.use(L.tile(w < 5.5 ? 'clad5' : w > 8.6 ? 'clad9' : 'clad7', { tint: L.CLADC, bounce: 0.45 })).rect(f, s0, h0, s1, h1, BACK); return; }
  k.use(flat('#6e6862', { ao: 0.8 })).rect(f, s0, h0, s1, h1, BACK - 0.04);
  const n = Math.max(3, Math.round(w / 0.95)), pw = w / n, u = (h1 - h0) / 13, g = 0.007;
  let y = h0;
  COURSES.forEach(([cu, par], row) => {
    const y0 = y + g, y1 = y + cu * u - g; y += cu * u;
    for (let i = 0; i < n; i++) {
      const sal = par >= 0 && i % 2 === par, a = s0 + i * pw + g, b = s0 + (i + 1) * pw - g;
      const occ = (row === COURSES.length - 1 ? 0.8 : 1) * (i === 0 || i === n - 1 ? 0.9 : 1), dd = BACK + (sal ? 0.02 : 0);
      const name = `${sal ? 'sal' : 'tau'}${r.int(0, 2)}` as TileName;
      k.use(skin(name, sal ? '#ab8574' : '#8f8a84', { ao: Math.round(occ * 20) / 20, age: 0.1 })).rect(f, a, y0, b, y1, dd);
      k.use(sal ? SAL_E : TAU_E).box(f, a, y0, BACK - 0.04, b, y1, dd, 44);
    }
  });
}
const SAL_E = flat('#9a7c6e', { ao: 0.9 }), TAU_E = flat('#827e78', { ao: 0.9 });

export function endBay(k: Kit, i: number) {
  const o = BAYS[i], f = ARCF[i];
  if (k.far) { bay(k, f, 0, f.len, { lit: 0.5 }, 10 + i); return; }
  const r = new Rng(300 + i * 17), s0 = HW, s1 = f.len - HW, w = s1 - s0;
  if (o.folds) {
    const pts: Vec2[] = [[s0 - 0.05, -0.25] as [number, number], ...o.folds.map(([u, d]) => [s0 + w * u, d] as [number, number]), [s1 + 0.05, -0.25]].map(([s, d]) => Q(f, s, d));
    for (let j = 0; j < 3; j++) {
      const g = F(pts[j], pts[j + 1]);
      run(k, g, 0, g.len, 0, -0.5, o.sees[j], 20 + i * 3 + j, j ? 0 : 0.05, j < 2 ? 0 : 0.05, j === 1 ? o.notch : undefined);
      // cover the gap that opens where the head band stands proud of a fold
      if (j && k.near) k.use(EDGE).box(g, -0.05, HEAD, -0.1, 0.05, CLAD - 0.005, 0.035, 13);
    }
    k.use(EDGE).cap(pts, CLAD - 0.01);
    k.use(SOFFIT).cap(pts, SOF, true);
    k.use(SIDE).rect(f, 0, SOF, f.len, CLAD, -0.3);
    k.use(EDGE).flat(f, 0, f.len, BACK, -0.3, CLAD);
  } else {
    run(k, f, s0, s1, -0.2, BACK, o.sees[0], 20 + i * 3, 0.1, 0.1);
    k.use(SIDE); k.jamb(f, s0, SOF, HEAD, -0.4, 0.2, 1); k.jamb(f, s1, SOF, HEAD, -0.4, 0.2, -1);
  }
  // cladding in a stepped reveal
  const inset = k.near ? 0.18 : 0;
  cladding(k, f, s0 + inset, s1 - inset, r);
  k.use(SIDE); k.jamb(f, s0, CLAD, BEAM, BACK, 0.25, 1); k.jamb(f, s1, CLAD, BEAM, BACK, 0.25, -1);
  if (k.near) {
    k.use(flat('#847e78', { ao: 0.8 }));
    k.box(f, s0, CLAD, BACK - 0.05, s0 + inset, BEAM, BACK + 0.4, 9); k.box(f, s1 - inset, CLAD, BACK - 0.05, s1, BEAM, BACK + 0.4, 5);
    k.box(f, s0 + inset, BEAM - 0.3, BACK - 0.05, s1 - inset, BEAM, BACK + 0.4, 33);
    k.use(NOSE).box(f, s0, CLAD, BACK - 0.05, s1, CLAD + 0.1, BACK + 0.12, 17);
    const lamps = Math.max(2, Math.round(w / 2.2));
    for (let j = 0; j < lamps; j++) {
      const x = s0 + (w * (j + 0.5)) / lamps;
      k.use(JOINT).box(f, x - 0.14, BEAM - 0.14, BACK + 0.6, x + 0.14, BEAM, BACK + 0.82, 47);
      k.use(L.LAMP).flat(f, x - 0.1, x + 0.1, BACK + 0.64, BACK + 0.78, BEAM - 0.15, true);
    }
  }
  // parapet beam
  k.use(L.PARAPET).rect(f, 0, BEAM, f.len, TOP, 0.25);
  k.use(UNDER).flat(f, 0, f.len, BACK, 0.25, BEAM, true);
  k.use(EDGE).flat(f, 0, f.len, BACK - 0.4, 0.25, TOP);
  if (k.near) k.use(SIDE).quad(k.p(f, f.len, TOP - 0.8, BACK - 0.4), k.p(f, 0, TOP - 0.8, BACK - 0.4), k.p(f, 0, TOP, BACK - 0.4), k.p(f, f.len, TOP, BACK - 0.4));
}

/** Granite pier carrying a narrow champagne fin, cut square, in a recessed channel. */
function pierBody(k: Kit, f: HeroFrame) {
  const y0 = LIP - 0.45, back = BACK - 0.4, fw = 0.3, fd = 0.9, cw = 0.46;
  if (!k.near) {
    k.use(GRANITE).box(f, -HW, -0.3, back, HW, TOP, 0.3, 13);
    k.use(FINF).uvq(f, -fw, y0, fw, FIN, fd, 0, 0, 1, FIN - y0);
    k.use(FINS); k.riseSide(f, -fw, y0, FIN, 0.3, fd, -1); k.riseSide(f, fw, y0, FIN, 0.3, fd, 1);
    return;
  }
  k.use(FOOT).bevel(f, -0.4, -0.3, -0.7, 0.4, y0 + 0.3, 0.15, 0.03, 15);
  k.use(L.pht('stone', '#4a4846', { mat: 'granite', bounce: 0.45 })).bevel(f, -0.42, -0.3, -0.7, 0.42, 0.5, 0.17, 0.03, 31);
  k.use(GRANITE).box(f, -HW, y0 + 0.2, back, HW, TOP, 0.15, 45);
  for (const s of [-1, 1]) k.use(GRANITE).bevel(f, s < 0 ? -HW : cw, y0 + 0.2, 0.1, s < 0 ? -cw : HW, TOP, 0.5, 0.02, 61);
  k.use(CHAN).rect(f, -cw, y0 + 0.2, cw, TOP, 0.17);
  // the fin
  k.use(FINF).uvq(f, -fw + 0.03, y0, fw - 0.03, FIN, fd, 0, 0, 1, FIN - y0);
  k.use(flat('#b0a07c', { bounce: 0.45, glow: 0.2, glowColor: '#ffc27a' }));
  k.quad(k.p(f, -fw, y0, fd - 0.03), k.p(f, -fw + 0.03, y0, fd), k.p(f, -fw + 0.03, FIN, fd), k.p(f, -fw, FIN, fd - 0.03));
  k.quad(k.p(f, fw - 0.03, y0, fd), k.p(f, fw, y0, fd - 0.03), k.p(f, fw, FIN, fd - 0.03), k.p(f, fw - 0.03, FIN, fd));
  k.use(FINS); k.riseSide(f, -fw, y0, FIN, 0.17, fd - 0.03, -1); k.riseSide(f, fw, y0, FIN, 0.17, fd - 0.03, 1);
  k.use(flat('#9a8a6a', { bounce: 0.5 })); k.flat(f, -fw, fw, 0.17, fd, y0, true); k.flat(f, -fw, fw, 0.17, fd, FIN);
  k.quad(k.p(f, fw, TOP, 0.17), k.p(f, -fw, TOP, 0.17), k.p(f, -fw, FIN, 0.17), k.p(f, fw, FIN, 0.17));
  // floodlight under the fin
  k.use(JOINT).box(f, -0.15, y0 - 0.5, 0.15, 0.15, y0 - 0.38, 0.32, 61);
  k.use({ mat: 'emissive', tint: '#b8ac98', glow: 1.0, glowColor: '#ffc27a' }).flat(f, -0.12, 0.12, 0.18, 0.3, y0 - 0.375);
  k.contact(f, 0, -0.2, 0.2, 1.0, 1.0, 0.45);
}

export function endPier(k: Kit, i: number) {
  const f = i ? corner(ARCF[i - 1], ARCF[i]) : ARCF[0];
  if (k.far) { k.use(L.FIN_FAR).rect(f, -0.3, LIP, 0.3, FIN, 0.5); return; }
  k.inst('endpier', f, 0, 0, 0, (q) => pierBody(q, LOCAL));
}
