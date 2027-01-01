/** Passenger cars modelled on the shapes most common on Singapore roads. */
import { chaikin, type View, type Chan } from './atlas';
import { Hull, type HullSpec } from './hull';
import { M, mix, smooth, type Mesh, type V2, type V3 } from './kit';
import type { ModelDef, Rect, Views } from './spec';
import { cutBox, emitRecesses, noteDark, noteLamp, record } from './recess';
import { addArchLips, addUnder, addWells, addWheel, flankDecal, G, handle, lightbar, plate, taxiSign, wheels4, wingMirror } from './parts';

interface Car {
  id: string; hull: HullSpec;
  /** Side glazing as [s0, s1, lift of the belt at s1, rake of the rear edge]. */
  win: Rect; pillars: [number, number][]; chrome?: boolean;
  /** [s at base, s at header, half width at base, half width at header] */
  screen: Rect; back: Rect;
  doors: [number, number, number]; handleY: number;
  plates: [number, number];
  seats: [number, number, number, number];
  grille?: Rect; grilleStyle?: number; vent?: Rect;
  matte?: number; tint?: number; rim?: number;
  clad?: number; rails?: boolean; hatch?: boolean;
  taxi?: number; police?: number;
  decal?: [number, number, number];
  roofGlass?: Rect;
  slide?: boolean; mirrorS?: number; crease?: Rect;
  /** [reflector cut-off height, brake cell centre u, half width] */
  zone: [number, number, number];
  lampY: [number, number];
  tailBoost?: [number, number];
  lamps(v: Views): void;
  alt?: { grille?: Rect; grilleStyle?: number; tailZone: [number, number, number]; lamps(v: Views): void };
}

/** Lamp assembly: dark bezel, lens, optional light guides and an indicator. */
export function lamp(v: View, shape: V2[], guides: V2[][] = [], blink?: V2[], o: { r?: number; gw?: number; proj?: [number, number, number][] } = {}) {
  const r = o.r ?? 0.025;
  if (noteLamp(v, shape, r, guides, o.proj ?? [], blink)) return;
  for (const [u, w, rad] of o.proj ?? []) v.on('metal').circle(u, w, rad);
  v.on('dark').poly(shape, r, 0.012);
  v.on('glow').poly(shape, r);
  for (const g of guides) v.on('metal').line(g, o.gw ?? 0.022);
  if (blink) { v.on('glow', 'sub').poly(blink, 0.005, 0.008); v.on('metal', 'sub').poly(blink, 0, 0.015); v.on('blink').poly(blink, 0.006); }
}
const P = (v: View, c: Chan, pts: V2[], r = 0.02) => { if (c === 'dark' && noteDark(v, pts, r)) return v; return v.on(c).poly(pts, r); };
const box4 = (u0: number, v0: number, u1: number, v1: number): V2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const oval = (u: number, v: number, a: number, b = a): V2[] => Array.from({ length: 16 }, (_, i): V2 => [u + a * Math.cos((i / 16) * 6.2832), v + b * Math.sin((i / 16) * 6.2832)]);
/** Round lamp with a ring guide. */
const round = (v: View, u: number, y: number, r: number) => lamp(v, oval(u, y, r), [[...oval(u, y, r * 0.68), [u + r * 0.68, y]]], undefined, { r: 0, gw: 0.018 });
const tailSeams = (R: View, y: number, w: number, top: number) => {
  R.on('seam').line([[-0.1, y], [w, y], [w + 0.07, y + 0.06], [w + 0.07, top]]);
  R.on('seam').line(chaikin([[-0.1, y - 0.03], [1.0, y - 0.04], [1.35, y - 0.07], [1.45, y - 0.18]]));
};

/** Side glazing outline traced from the cabin shell, leaving an even A pillar and roof rail. */
function sideGlass(c: Car, h: Hull): V2[] {
  const [s0, s1, kick, rake] = c.win, edge = (h.o.roofEdge ?? 0.1) * 0.6 + 0.005;
  const inside = (s: number, y: number) => {
    const z = h.z(s), x = h.sideX(z, y);
    return x > 0.3 && h.tub(x, y, z) > -0.001 && h.cab(x, y, z) < h.tub(x, y, z);
  };
  // top of the flat glazing at s
  const ceil = (s: number, y0: number) => {
    let y = y0;
    let last = y0;
    while (y < h.o.H + 0.05) {
      const z = h.z(s), q = h.hit([1.5, y, z], [-1, 0, 0], 1.5);
      if (!q || (q.n[0] < 0.8 && h.tub(q.p[0], y, z) > 0.02)) break;
      last = y; y += 0.01;
    }
    return last - edge * 0.2;
  };
  const belt = (s: number) => {
    let y = h.deck(s) - 0.25;
    while (y < h.o.H && !inside(s, y)) y += 0.005;
    return y + 0.035 + kick * smooth(mix(s0, s1, 0.45), s1, s);
  };
  const b0 = belt(s0 + 0.25) - 0.035;
  const top: V2[] = [];
  const end = s1 - rake;
  for (let i = 0; i <= 14; i++) { const s = mix(s0 + 0.12, end, i / 14); const b = belt(s); const y = ceil(s, b); if (y > b + 0.08 || i > 6) top.push([s, y]); }
  // pull the A pillar back
  for (const p of top) if (p[0] < c.screen[1] + 0.1) p[0] += 0.07 * (1 - smooth(c.screen[1] - 0.2, c.screen[1] + 0.1, p[0]));
  for (let i = top.length - 1; i > 0; i--) if (top[i][1] < top[i - 1][1] - 0.3) top[i][1] = top[i - 1][1] - 0.1;
  const out: V2[] = [[s0, b0], ...top, [s1, belt(s1)]];
  for (const k of [0.75, 0.5]) { const s = mix(s0, s1, k); if (rake > 0.2 && k > 0.7) continue; out.push([s, belt(s)]); }
  return out;
}

const shearOf = (c: Car) => (c.hatch ? 0.75 : 0);

function glazing(c: Car, h: Hull, v: Views, dlo: V2[]) {
  const { side: S, top: T } = v;
  S.on('dark').poly(dlo, 0.07, 0.02);
  S.on('glass').poly(dlo, 0.06, -0.005);
  S.on('dark').poly([[c.win[0] - 0.03, dlo[0][1] - 0.01], [dlo[2][0] + 0.03, dlo[2][1] - 0.03], [dlo[2][0] + 0.1, dlo[0][1]]]);
  for (const [s, w] of c.pillars) S.on('glass', 'sub').line([[s - 0.02, 0.7], [s + 0.04, 2.2]], w);
  // stored wide enough that filtering keeps it unbroken
  if (c.chrome) S.on('metal').outline(dlo, 0.07, 0.025, 0.018);
  const win = ([s0, s1, w0, w1]: Rect, bow: number): V2[] => {
    const dir = Math.sign(s1 - s0);
    return [[s0 - dir * 0.12, -0.4], [s1 + dir * 0.02, -0.4], [s1, w1 * 0.6], [s1 - dir * 0.04, w1], [s0 + bow * dir, w0], [s0 + bow * dir - dir * 0.12, w0 + 0.02]];
  };
  const k = shearOf(c);
  // subdivide the long edge so the sheared outline follows the glass
  const a = win(c.screen, 0.08);
  let b = win(c.back, 0.05);
  if (k) {
    const [s0, s1, w0, w1] = c.back, at = (t: number, w: number): V2 => [mix(s1, s0, t), w];
    const raw: V2[] = [at(1.6, -0.4), at(-0.05, -0.4), at(0, w1 * 0.6), at(0.06, w1), at(0.5, mix(w1, w0, 0.5)), at(0.95, w0), at(1.6, w0 + 0.02)];
    b = raw.map(([s, x]) => [s + (h.o.H - Math.max(h.cabY, h.topY(Math.max(0, x * 0.85), h.z(s)) || h.roof(s))) * k, x] as V2);
    b[0][0] = b[6][0] = Math.max(b[0][0], b[6][0], b[5][0] + 0.1) + 0.2; b[1][0] -= 0.03;
  }
  for (const w of [a, b]) { T.on('dark').poly(w, 0.08, 0.025); T.on('glass').poly(w, 0.08); }
  T.on('glass', 'sub').line([[c.screen[0] + 0.13, 0.05], [c.screen[0] + 0.17, c.screen[2] * 0.8]], 0.025);
  if (c.roofGlass) { const [s0, s1, w] = c.roofGlass; T.on('dark').rect(s0 - 0.05, -0.2, s1 + 0.05, w + 0.05, 0.12); T.on('glass').rect(s0, -0.2, s1, w, 0.1); }
  // shut lines
  const L = h.o.L, hw = c.screen[2];
  T.on('seam').line(chaikin([[c.screen[0] + 0.02, hw], [c.screen[0] * 0.6, hw - 0.05], [0.35, hw - 0.17], [-0.1, hw - 0.3]]));
  T.on('dark').line([[c.screen[0] - 0.02, -0.1], [c.screen[0] + 0.06, hw]], 0.05);
  if (!c.hatch) T.on('seam').line([[c.back[0] + 0.04, -0.1], [c.back[0] + 0.08, c.back[2]], [L + 0.1, c.back[2] + 0.02]]);
  // doors
  const [d0, d1, d2] = c.doors, rw = h.axles[1], rs = h.s(rw.z), ar = h.archR[1] + (c.clad ? c.clad + 0.03 : 0.05);
  const fl = h.floor(d1) + 0.08, b0 = dlo[0][1] + 0.01, b2 = h.deck(d2) - 0.07;
  const fs = rs - Math.sqrt(Math.max(0.01, ar * ar - (fl - rw.y) ** 2));
  const arc: V2[] = [];
  const a0 = Math.asin(Math.max(-1, Math.min(1, (fl - rw.y) / ar)));
  for (let i = 0; i <= 5; i++) { const t = mix(a0, Math.max(a0 + 0.1, 1.0), i / 5); arc.push([rs - ar * Math.cos(t), rw.y + ar * Math.sin(t)]); }
  const last = arc[arc.length - 1];
  S.on('seam').line([[d0 + 0.02, b0 + 0.1], [d0, b0 - 0.25], [d0 + 0.02, fl + 0.08], [d0 + 0.1, fl], [fs - 0.01, fl], ...arc, [Math.max(d2, last[0]), Math.max(last[1] + 0.05, b2 - 0.12)], [d2, b2 + 0.08]]);
  S.line([[d1 + 0.01, b0 + 0.16], [d1 - 0.01, fl]]);
  if (c.slide) S.on('dark').line([[d2 + 0.05, b2 - 0.04], [L - 0.35, b2 - 0.02]], 0.022);
  else S.ring(rs + 0.02, b2 - 0.19, rs + 0.17, b2 - 0.08, 0.03, 0.004);
  S.on('seam', 'sub').poly(dlo, 0.07, 0.02);
  if (c.clad) h.axles.forEach((w, i) => {
    const s = h.s(w.z), r = h.archR[i], k = c.clad!;
    S.on('dark').sdf(s - r - k, 0, s + r + k, w.y + r + k, (u, y) => Math.abs(Math.hypot(u - s, Math.max(0, y - w.y)) - r - k / 2 + 0.01) - k / 2 - 0.01);
  });
}

function make(c: Car): ModelDef {
  const o = c.hull, h = new Hull(o), roof = o.roof!;
  const pk = roof.reduce((a, b) => (b[1] > a[1] ? b : a));
  const [dash, seat, rear, end] = c.seats;
  const dlo = sideGlass(c, h);
  const open = record(c.lamps, c.grille), open2 = c.alt ? record(c.alt.lamps, c.alt.grille ?? c.grille) : [];
  return {
    id: c.id, L: o.L, W: o.W, H: o.H, wheels: o.wheels, hull: h, ppm: 60, band: [0.17, pk[1] - 0.1], topRange: [c.police ? 0 : c.screen[0] - 0.2, c.police ? o.L : c.back[0] + 0.15 + shearOf(c) * 0.9], backShear: shearOf(c), wrapR: 0.5,
    cabin: { kind: 0, halfW: h.cabW - 0.07, dash: h.z(dash), seat: h.z(seat), rear: h.z(rear), end: h.z(end), belt: dlo[0][1] + 0.04, roof: pk[1] - 0.08, extra: c.tint ?? 0.4 },
    grille: c.grille, grilleStyle: c.grilleStyle, vent: c.vent, matte: c.matte ?? 0.45, pivot: 0.5, crease: c.crease, topCut: 0.82, cabCut: 0.38,
    cuts: [open.map(cutBox), open2.map(cutBox)], fineSeams: c.police ? 2 : 1,
    panels: [...c.doors, h.floor(c.doors[1])],
    screens: [c.screen, c.back].map(([s0, s1]): Rect => {
      const dir = Math.sign(s1 - s0), a = s0 + dir * 0.1;
      return [a, Math.max(h.topY(0, h.z(a)), h.cabY), s1, h.topY(0, h.z(s1))];
    }) as [Rect, Rect],
    screenW: c.screen[2],
    tailZone: c.zone, lampY: c.lampY, tailBoost: c.tailBoost, roofFit: c.taxi ? [h.z(pk[0] - 0.12), c.taxi] : undefined,
    paint(v) { glazing(c, h, v, dlo); c.lamps(v); },
    alt: c.alt && { ...c.alt, top: h.deck(o.L - 0.3) + 0.05, lamps(v) { glazing(c, h, v, dlo); c.alt!.lamps(v); } },
    build(m, lod) {
      assemble(c, h, m, lod, pk, dlo);
      if (lod === 0) {
        m.group = c.alt ? G.alt : 0;
        m.both(() => emitRecesses(m, h, 0.5, open, c.grilleStyle ?? 0));
        if (c.alt) { m.group = G.extra; m.both(() => emitRecesses(m, h, 0.5, open2, c.alt!.grilleStyle ?? c.grilleStyle ?? 0)); }
        m.group = 0;
      }
    },
  };
}

function assemble(c: Car, h: Hull, m: Mesh, lod: number, pk: V2, dlo: V2[]) {
  const o = h.o;
  m.both(() => h.emit(m, lod));
  addWells(m, h, lod);
  if (lod === 0) { if (c.clad) addArchLips(m, h, c.clad + 0.01, 0.018, M.solid, 0x2c2c2c, 16); else addArchLips(m, h, 0.035, 0.01, M.paint, 0xffffff, 16); }
  if (lod < 2) addUnder(m, h);
  o.wheels.forEach((w, i) => addWheel(m, w, i + 1, lod, c.rim ?? 0.7, 0, 0.03));
  const [pf, pr] = c.plates;
  plate(m, 0, pf, Math.min(h.frontZ(0, pf - 0.05), h.frontZ(0, pf + 0.05)) - 0.015, -1, 0.56, 0.13, 0.05, lod);
  plate(m, 0, pr, Math.max(h.rearZ(0, pr - 0.05), h.rearZ(0, pr + 0.05)) + 0.015, 1, 0.56, 0.13, 0.06, lod);
  const ms = c.mirrorS ?? dlo[0][0] + 0.16, mz = h.z(ms), my = dlo[0][1];
  const mx = Math.min(h.cabW + 0.01, h.sideX(mz, my - 0.04));
  m.both(() => {
    wingMirror(m, [mx - 0.03, my + 0.01, mz], lod, M.paint);
    if (lod === 0) { handle(m, h, h.z(c.doors[1] - 0.17), c.handleY); handle(m, h, h.z(c.doors[2] - 0.2), c.handleY + 0.035); }
  });
  if (lod < 2) {
    const fz = h.z(c.back[1] - 0.3);
    m.use(M.paint); m.blob([0, h.topY(0, fz) + 0.005, fz], [0.028, 0.05, 0.08], 3, 6);
  }
  const hz = h.z(c.back[1]), hy = h.topY(0, hz - 0.05);
  if (c.hatch) {
    const w = c.back[3] + 0.02;
    // roof spoiler
    m.use(M.gloss, 0x121212);
    const Y = (t: number) => hy + 0.012 - t * t * 0.055;
    m.both(() => {
      const n = lod ? 2 : 5;
      m.grid(1, n, (u, t) => [t * w, Y(t) - u * 0.02, hz - 0.12 + u * 0.27 - t * t * 0.12 + 0.0], { nf: () => [0, 1, 0.1] });
      m.grid(1, n, (u, t) => [t * w, Y(t) - 0.02 - u * 0.04, hz + 0.15 - t * t * 0.12], { nf: () => [0, 0, 1] });
      m.grid(1, n, (u, t) => [t * w, Y(t) - 0.06 - u * 0.03, hz + 0.15 - u * 0.12 - t * t * 0.12], { nf: () => [0, -1, 0.3] });
    });
    m.use(M.tail); m.box(0, hy - 0.03, hz + 0.152, 0.26, 0.02, 0.02, 'f');
    if (lod < 2) {
      m.use(M.solid, 0x0e0e0e);
      const wy = h.deck(c.back[0]) + 0.1;
      m.tube([[-0.02, wy, h.rearZ(0.02, wy) + 0.012], [0.38, wy + 0.04, h.rearZ(0.38, wy + 0.04) + 0.012]], 0.011, 4);
    }
  } else if (lod < 2) {
    m.use(M.tail); m.box(0, hy - 0.012, hz + 0.06, 0.24, 0.025, 0.05);
  }
  if (c.rails && lod < 2) {
    m.group = G.rails; m.use(M.metal, 0xa0a2a6);
    const x = c.screen[3] - 0.06;
    m.both(() => m.tube(Array.from({ length: 7 }, (_, i): V3 => { const z = h.z(mix(c.screen[1] + 0.18, c.back[1] - 0.15, i / 6)); return [x, h.topY(x, z) + (i === 0 || i === 6 ? -0.005 : 0.04), z]; }), [0.016, 0.018], 5));
    m.group = 0;
  }
  const dec = c.decal ?? [0, 0, 0];
  if (c.taxi) {
    const z = h.z(pk[0] - 0.12);
    taxiSign(m, h.topY(0, z) - 0.012, z, c.taxi, lod);
    if (lod < 2) flankDecal(m, h, h.z(dec[0]), dec[1], dec[2], dec[2] * 0.3125, G.taxi, lod);
  }
  if (c.police) {
    const z = h.z(pk[0] + 0.05), y = h.topY(0, z);
    m.group = G.police;
    lightbar(m, y, z, 1.1, c.police - y - 0.02, lod);
    flankDecal(m, h, h.z(dec[0]), dec[1], dec[2] * 0.95, dec[2] * 0.3, G.police, lod);
  }
}

/** Character line bent into the shading: height at the nose, rise per metre, strength. */
const crease = (y0: number, slope: number, amp: number): Rect => [y0, slope, amp * 0.6, 0];

export const sedan = () => make({
  id: 'sedan',
  hull: {
    L: 4.63, W: 1.78, H: 1.44, wheels: wheels4(2.7, 0.94, 4.63, 0.765, 0.316, 0.215),
    deck: [[-0.5, 0.7], [0, 0.75], [0.5, 0.85], [1.2, 0.96], [2.4, 1.02], [3.6, 1.08], [4.3, 1.09], [5.2, 1.06]],
    floor: [[-0.5, 0.19], [1, 0.2], [4.0, 0.22], [4.7, 0.33], [5.2, 0.4]],
    roof: [[1.05, 0.86], [1.2, 0.975], [1.88, 1.355], [2.1, 1.425], [2.5, 1.44], [3.05, 1.405], [3.4, 1.335], [4.1, 1.07], [4.3, 0.95]],
    plan: [[-0.5, 0.85], [0.95, 0.88], [2.3, 0.868], [3.64, 0.88], [5.2, 0.85]],
    nose: [[0.1, 0.03], [0.3, 0], [0.5, 0.01], [0.65, 0.05], [0.8, 0.16]],
    tail: [[0.2, 0.14], [0.5, 0], [0.6, 0.008], [0.95, 0.065], [1.1, 0.1]],
    noseR: [0.42, 0.48], tailR: [0.36, 0.4], noseBow: 0.12, tailBow: 0.08,
    cabW: 0.785, cabY: 0.9, cabLean: 0.42, cabBow: 0.02, cabTaper: [[1, 0.04], [1.6, 0], [3.1, 0.01], [4.2, 0.07]],
    screenBow: 0.16, backBow: 0.14, tuck: 0.07, waist: 0.68, shoulder: 0.06, crown: 0.07, roofCrown: 0.06,
    edge: 0.085, noseEdge: 0.075, tailEdge: 0.065, roofEdge: 0.08, scallop: 0.018, core: [2.15, 3.05], archGap: 0.04,
  },
  crease: crease(0.76, 0.045, 0.24),
  win: [1.42, 3.72, 0.07, 0.3],
  pillars: [[2.45, 0.1], [3.25, 0.04]], chrome: true,
  screen: [1.2, 1.98, 0.71, 0.57], back: [4.08, 3.36, 0.6, 0.55],
  doors: [1.38, 2.46, 3.42], handleY: 0.86, plates: [0.44, 0.83], seats: [1.45, 2.5, 3.3, 3.95],
  grille: [-0.1, 0.27, 0.62, 0.6], grilleStyle: 0, vent: [-0.1, 0.2, 0.5, 0.4],
  taxi: 1.6, police: 1.555, decal: [2.0, 0.66, 0.78], tint: 0.35, rim: 0.7,
  zone: [0.7, 0.92, 0.15], lampY: [0.72, 0.93],
  alt: {
    grille: [-0.1, 0.5, 0.4, 0.72], grilleStyle: 2, tailZone: [0.7, 0.95, 0.16],
    lamps({ front: F, rear: R }) {
      lamp(F, [[0.45, 0.64], [1.0, 0.66], [1.35, 0.76], [1.1, 0.79], [0.5, 0.74]], [[[0.55, 0.665], [0.95, 0.68], [1.2, 0.74]]], box4(1.05, 0.72, 1.22, 0.745), { proj: [[0.65, 0.705, 0.022], [0.85, 0.72, 0.022]] });
      P(F, 'dark', [[0.03, 0.52], [0.36, 0.52], [0.4, 0.72], [0.03, 0.72]], 0.06);
      F.on('metal').outline([[0.03, 0.52], [0.36, 0.52], [0.4, 0.72], [0.03, 0.72]], 0.06, 0.02);
      P(F, 'dark', [[-0.2, 0.27], [0.5, 0.27], [0.45, 0.36], [-0.2, 0.36]], 0.03);
      P(F, 'dark', [[0.75, 0.3], [1.1, 0.32], [1.05, 0.5], [0.8, 0.45]], 0.03);
      F.on('dark').rect(-0.2, 0, 1.3, 0.24);
      lamp(R, [[0.45, 0.9], [1.15, 0.88], [1.38, 0.96], [1.1, 0.99], [0.5, 0.98]], [[[0.52, 0.92], [0.55, 0.96], [1.25, 0.965]], [[0.8, 0.91], [1.15, 0.905]]], box4(0.6, 0.915, 0.76, 0.94));
      R.on('metal').circle(0, 0.97, 0.04, 0.04);
      tailSeams(R, 0.73, 0.55, 0.88);
      P(R, 'dark', [[-0.2, 0.1], [0.9, 0.1], [0.75, 0.38], [-0.2, 0.41]], 0.05);
      R.on('glow').rect(0.62, 0.47, 0.85, 0.5, 0.01);
    },
  },
  lamps({ front: F, rear: R, side: S }) {
    lamp(F, [[0.38, 0.66], [0.75, 0.645], [1.2, 0.715], [1.45, 0.81], [1.15, 0.805], [0.6, 0.745]],
      [[[0.45, 0.722], [0.8, 0.752], [1.22, 0.785]], [[0.82, 0.752], [0.9, 0.69]]], [[1.06, 0.712], [1.22, 0.74], [1.33, 0.778], [1.1, 0.748]], { proj: [[0.6, 0.69, 0.022], [0.72, 0.695, 0.024]] });
    P(F, 'dark', [[-0.2, 0.655], [0.42, 0.665], [0.5, 0.715], [-0.2, 0.72]], 0.01);
    F.on('metal').circle(0, 0.69, 0.06, 0.04);
    P(F, 'dark', [[-0.2, 0.285], [0.62, 0.285], [0.5, 0.5], [0.38, 0.585], [-0.2, 0.59]], 0.07);
    F.on('metal').line(chaikin([[-0.1, 0.605], [0.4, 0.6], [0.52, 0.51], [0.6, 0.36]]), 0.016);
    P(F, 'dark', [[0.72, 0.3], [1.12, 0.32], [1.02, 0.55], [0.9, 0.47], [0.74, 0.4]], 0.03);
    F.on('dark').rect(-0.2, 0, 1.3, 0.24);
    S.on('dark').poly([[1.3, 0.1], [3.3, 0.1], [3.3, 0.27], [1.4, 0.26]]);

    lamp(R, [[0.42, 0.93], [0.65, 0.875], [1.1, 0.87], [1.38, 0.95], [1.1, 0.985], [0.55, 0.965]],
      [[[0.5, 0.94], [0.8, 0.955], [1.12, 0.955], [1.26, 0.955]]], [[0.58, 0.9], [0.74, 0.89], [0.74, 0.918], [0.6, 0.92]], { gw: 0.022 });
    R.on('metal').rect(-0.2, 0.935, 0.4, 0.955).circle(0, 0.99, 0.05, 0.035);
    R.on('seam').line([[-0.1, 0.73], [0.55, 0.73], [0.62, 0.78], [0.62, 0.87]]).line([[0.62, 0.98], [0.62, 1.3]]);
    R.on('seam').line(chaikin([[-0.1, 0.7], [1.0, 0.69], [1.35, 0.66], [1.45, 0.55]]));
    P(R, 'dark', [[-0.2, 0.1], [0.9, 0.1], [0.75, 0.38], [-0.2, 0.41]], 0.05);
    R.on('glow').rect(0.62, 0.47, 0.85, 0.5, 0.01);
  },
});

/** Arrow-nosed hybrid liftback, the staple of the taxi fleet. */
export const liftback = () => make({
  id: 'liftback',
  hull: {
    L: 4.55, W: 1.77, H: 1.47, wheels: wheels4(2.7, 0.93, 4.55, 0.76, 0.318, 0.215),
    deck: [[-0.5, 0.62], [0, 0.68], [0.5, 0.82], [1.2, 0.97], [2.4, 1.05], [3.5, 1.12], [4.3, 1.12], [5.1, 1.08]],
    floor: [[-0.5, 0.18], [1, 0.2], [3.9, 0.22], [4.6, 0.32], [5.1, 0.38]],
    roof: [[0.88, 0.84], [1.02, 0.93], [1.95, 1.385], [2.2, 1.455], [2.55, 1.47], [3.1, 1.42], [3.6, 1.32], [4.3, 1.13], [4.45, 1.0]],
    plan: [[-0.5, 0.83], [0.95, 0.875], [2.3, 0.865], [3.63, 0.875], [5.1, 0.84]],
    nose: [[0.1, 0.04], [0.3, 0], [0.5, 0.02], [0.62, 0.08], [0.8, 0.3]],
    tail: [[0.2, 0.16], [0.5, 0], [0.66, 0.01], [0.82, 0.05], [1.02, 0.05], [1.15, 0.08]],
    noseR: [0.45, 0.5], tailR: [0.34, 0.38], noseBow: 0.14, tailBow: 0.07,
    cabW: 0.79, cabY: 0.92, cabLean: 0.43, cabBow: 0.02, cabTaper: [[1, 0.04], [1.6, 0], [3.2, 0.02], [4.4, 0.1]],
    screenBow: 0.16, backBow: 0.12, tuck: 0.07, waist: 0.68, shoulder: 0.06, crown: 0.07, roofCrown: 0.06,
    edge: 0.085, noseEdge: 0.075, tailEdge: 0.065, roofEdge: 0.08, scallop: 0.02, core: [2.2, 3.0], archGap: 0.04,
  },
  crease: crease(0.74, 0.06, 0.24),
  win: [1.24, 3.92, 0.1, 0.45],
  pillars: [[1.62, 0.05], [2.5, 0.1], [3.35, 0.05]], mirrorS: 1.6,
  screen: [1.05, 2.06, 0.71, 0.56], back: [4.18, 3.45, 0.6, 0.54],
  doors: [1.36, 2.5, 3.45], handleY: 0.9, plates: [0.42, 0.83], seats: [1.42, 2.52, 3.3, 3.9],
  grille: [-0.1, 0.24, 0.62, 0.4], grilleStyle: 1, vent: [-0.1, 0.2, 0.5, 0.4],
  taxi: 1.62, decal: [2.05, 0.7, 0.78], tint: 0.35, rim: 0.68,
  zone: [0.7, 1.05, 0.14], lampY: [0.7, 1.0],
  alt: {
    grille: [-0.1, 0.24, 0.62, 0.4], grilleStyle: 5, tailZone: [0.7, 0.95, 0.15],
    lamps({ front: F, rear: R }) {
      lamp(F, [[0.5, 0.6], [0.8, 0.6], [1.25, 0.72], [1.3, 0.8], [0.9, 0.76], [0.55, 0.7]], [[[0.58, 0.68], [0.9, 0.735], [1.22, 0.775]], [[0.58, 0.68], [0.56, 0.62]]], [[1.05, 0.69], [1.2, 0.73], [1.22, 0.755], [1.05, 0.72]], { proj: [[0.75, 0.65, 0.025], [0.92, 0.685, 0.025]] });
      P(F, 'dark', [[-0.2, 0.25], [0.62, 0.25], [0.5, 0.38], [-0.2, 0.39]], 0.04);
      F.on('dark').rect(-0.2, 0, 1.3, 0.23);
      lamp(R, [[-0.2, 1.005], [0.6, 1.0], [0.7, 0.95], [1.15, 0.95], [1.42, 1.05], [0.9, 1.06], [-0.2, 1.035]], [[[0, 1.02], [1.0, 1.03], [1.32, 1.045]]], box4(0.72, 0.965, 0.9, 0.99), { r: 0.01, gw: 0.018 });
      R.on('metal').circle(0, 0.94, 0.05, 0.032);
      R.on('seam').line(chaikin([[-0.1, 0.7], [0.95, 0.64], [1.3, 0.62], [1.4, 0.5]]));
      P(R, 'dark', [[-0.2, 0.1], [1.1, 0.1], [0.95, 0.4], [-0.2, 0.44]], 0.05);
      R.on('glow').rect(0.7, 0.48, 0.92, 0.515, 0.01);
    },
  },
  lamps({ front: F, rear: R, side: S, top: T }) {
    lamp(F, [[0.34, 0.6], [0.7, 0.62], [1.2, 0.72], [1.45, 0.82], [1.15, 0.79], [0.65, 0.7]],
      [[[0.42, 0.635], [0.78, 0.7], [1.3, 0.79]], [[0.78, 0.7], [0.74, 0.64]]], [[1.05, 0.705], [1.22, 0.74], [1.3, 0.772], [1.05, 0.735]], { proj: [[0.62, 0.645, 0.02], [0.92, 0.695, 0.022]] });
    T.on('seam').line([[-0.1, 0.42], [0.6, 0.3], [1.0, 0.42]], 0.006);
    P(F, 'dark', [[-0.2, 0.25], [0.62, 0.25], [0.5, 0.38], [-0.2, 0.39]], 0.04);
    P(F, 'dark', [[0.78, 0.27], [1.05, 0.3], [1.22, 0.66], [1.08, 0.62], [0.9, 0.42]], 0.03);
    F.on('glow').line([[0.98, 0.36], [1.12, 0.6]], 0.035);
    F.on('dark').rect(-0.2, 0, 1.3, 0.23);
    S.on('dark').poly([[1.3, 0.1], [3.3, 0.1], [3.3, 0.27], [1.4, 0.26]]);
    lamp(R, [[0.55, 1.0], [0.9, 0.95], [1.0, 0.8], [1.12, 0.8], [1.18, 0.96], [1.42, 1.05], [0.9, 1.06], [0.6, 1.04]],
      [[[0.62, 1.02], [1.05, 1.03], [1.32, 1.045]], [[1.06, 1.02], [1.06, 0.84]]], [[0.7, 0.985], [0.9, 0.965], [0.93, 0.995], [0.7, 1.003]], { r: 0.015 });
    R.on('metal').circle(0, 0.94, 0.05, 0.032);
    R.on('seam').line(chaikin([[-0.1, 0.7], [0.95, 0.64], [1.3, 0.62], [1.4, 0.5]]));
    P(R, 'dark', [[-0.2, 0.1], [1.1, 0.1], [0.95, 0.4], [-0.2, 0.44]], 0.05);
    R.on('glow').rect(0.7, 0.48, 0.92, 0.515, 0.01);
  },
});

/** Compact crossover with upright tail and black cladding. */
export const crossover = () => make({
  id: 'crossover',
  hull: {
    L: 4.46, W: 1.83, H: 1.6, wheels: wheels4(2.65, 0.92, 4.46, 0.79, 0.35, 0.225),
    deck: [[-0.5, 0.88], [0, 0.93], [0.5, 1.02], [1.2, 1.1], [2.4, 1.14], [3.6, 1.2], [4.3, 1.2], [5.0, 1.17]],
    floor: [[-0.5, 0.27], [1, 0.27], [3.8, 0.29], [4.5, 0.4], [5.0, 0.46]],
    roof: [[1.05, 1.0], [1.18, 1.11], [1.9, 1.52], [2.15, 1.59], [2.6, 1.6], [3.3, 1.58], [3.85, 1.53], [4.0, 1.47], [4.28, 1.18], [4.35, 1.05]],
    plan: [[-0.5, 0.87], [0.92, 0.895], [2.3, 0.885], [3.57, 0.895], [5.0, 0.87]],
    nose: [[0.2, 0.06], [0.45, 0], [0.7, 0.01], [0.85, 0.05], [1.0, 0.16]],
    tail: [[0.3, 0.12], [0.6, 0], [0.8, 0.01], [0.9, 0.05], [1.1, 0.06], [1.25, 0.1]],
    noseR: [0.42, 0.45], tailR: [0.36, 0.38], noseBow: 0.12, tailBow: 0.08,
    cabW: 0.81, cabY: 1.05, cabLean: 0.4, cabBow: 0.02, cabTaper: [[1, 0.04], [1.6, 0], [3.3, 0.01], [4.3, 0.07]],
    screenBow: 0.16, backBow: 0.1, tuck: 0.07, waist: 0.65, shoulder: 0.06, crown: 0.07, roofCrown: 0.06,
    edge: 0.085, noseEdge: 0.08, tailEdge: 0.07, roofEdge: 0.09, scallop: 0.025, core: [2.2, 3.45], archGap: 0.05, flare: 0.018,
  },
  crease: crease(0.9, 0.04, 0.24),
  win: [1.4, 3.98, 0.1, 0.12],
  pillars: [[2.48, 0.11], [3.35, 0.06]], chrome: false,
  screen: [1.18, 2.03, 0.73, 0.59], back: [4.27, 3.98, 0.64, 0.57], hatch: true, rails: true, clad: 0.06,
  roofGlass: [2.3, 3.4, 0.45, 0],
  doors: [1.38, 2.48, 3.42], handleY: 1.0, plates: [0.56, 0.895], seats: [1.45, 2.52, 3.35, 3.95],
  grille: [-0.1, 0.38, 0.62, 0.74], grilleStyle: 0, vent: [-0.1, 0.3, 0.5, 0.45], matte: 0.9, tint: 0.6, rim: 0.7,
  zone: [0.75, 0.98, 0.15], lampY: [0.9, 1.02],
  alt: {
    grille: [-0.1, 0.4, 0.55, 0.8], grilleStyle: 4, tailZone: [0.75, 1.08, 0.14],
    lamps({ front: F, rear: R }) {
      // split lamps: slim running lights over stacked projectors
      lamp(F, [[0.4, 0.9], [1.1, 0.9], [1.35, 0.95], [1.1, 0.955], [0.42, 0.94]], [[[0.45, 0.92], [1.25, 0.935]]], box4(0.95, 0.905, 1.15, 0.925), { r: 0.01 });
      P(F, 'dark', [[0.78, 0.52], [1.12, 0.52], [1.15, 0.82], [0.82, 0.82]], 0.04);
      lamp(F, oval(0.97, 0.74, 0.07, 0.05), [], undefined, { r: 0, proj: [[0.97, 0.74, 0.025]] });
      lamp(F, oval(0.96, 0.61, 0.07, 0.05), [], undefined, { r: 0, proj: [[0.96, 0.61, 0.025]] });
      P(F, 'dark', [[-0.2, 0.42], [0.5, 0.42], [0.55, 0.7], [0.45, 0.8], [-0.2, 0.8]], 0.05);
      F.on('dark').rect(-0.2, 0, 1.5, 0.38);
      lamp(R, [[0.95, 0.78], [1.22, 0.8], [1.25, 1.08], [0.7, 1.08], [0.7, 1.02], [0.95, 1.0]], [[[0.75, 1.05], [1.15, 1.05], [1.15, 0.84]]], box4(0.98, 0.86, 1.1, 0.9), { r: 0.02 });
      R.on('metal').circle(0, 1.03, 0.05, 0.035);
      tailSeams(R, 0.8, 0.58, 1.0);
      P(R, 'dark', [[-0.2, 0.1], [1.45, 0.1], [1.45, 0.45], [0.9, 0.58], [-0.2, 0.62]], 0.05);
      R.on('glow').rect(0.72, 0.5, 0.98, 0.54, 0.01);
    },
  },
  lamps({ front: F, rear: R, side: S }) {
    lamp(F, [[0.36, 0.835], [0.75, 0.81], [1.22, 0.88], [1.42, 0.97], [1.1, 0.965], [0.55, 0.91]],
      [[[0.42, 0.89], [0.85, 0.92], [1.28, 0.95]], [[0.46, 0.89], [0.42, 0.845]]], [[1.08, 0.87], [1.24, 0.9], [1.32, 0.93], [1.08, 0.91]], { proj: [[0.62, 0.855, 0.022], [0.8, 0.865, 0.024]] });
    P(F, 'dark', [[-0.2, 0.82], [0.45, 0.835], [0.5, 0.9], [-0.2, 0.9]], 0.01);
    F.on('metal').circle(0, 0.86, 0.055, 0.037);
    P(F, 'dark', [[-0.2, 0.39], [0.6, 0.39], [0.52, 0.66], [0.4, 0.74], [-0.2, 0.75]], 0.07);
    F.on('metal').line(chaikin([[-0.1, 0.765], [0.42, 0.76], [0.56, 0.66]]), 0.02);
    P(F, 'dark', [[0.75, 0.4], [1.15, 0.42], [1.08, 0.74], [0.98, 0.72], [0.95, 0.52], [0.72, 0.47]], 0.03);
    F.on('glow').circle(1.0, 0.47, 0.03);
    F.on('dark').rect(-0.2, 0, 1.5, 0.38);
    F.on('metal').rect(-0.2, 0.3, 0.5, 0.335, 0.01);
    S.on('dark').poly([[1.3, 0.1], [3.3, 0.1], [3.3, 0.4], [1.4, 0.38]]);
    lamp(R, [[0.5, 1.03], [0.6, 0.96], [1.15, 0.95], [1.4, 1.04], [1.1, 1.08], [0.55, 1.075]],
      [[[0.58, 1.055], [1.1, 1.055], [1.3, 1.045]], [[0.66, 0.985], [1.1, 0.98]]], box4(1.0, 1.008, 1.18, 1.03), { r: 0.015 });
    R.on('dark').rect(-0.2, 1.03, 0.55, 1.06);
    R.on('metal').circle(0, 1.045, 0.045, 0.03);
    R.on('seam').line([[-0.1, 0.8], [0.58, 0.8], [0.66, 0.86], [0.66, 0.95]]);
    R.on('seam').line(chaikin([[-0.1, 0.77], [1.0, 0.76], [1.35, 0.72], [1.45, 0.6]]));
    P(R, 'dark', [[-0.2, 0.1], [1.45, 0.1], [1.45, 0.45], [0.9, 0.58], [-0.2, 0.62]], 0.05);
    R.on('metal').poly([[-0.2, 0.4], [0.55, 0.4], [0.45, 0.5], [-0.2, 0.52]], 0.02);
    R.on('glow').rect(0.72, 0.5, 0.98, 0.54, 0.01);
  },
});

/** Long-cabin seven-seater. */
export const mpv = () => make({
  id: 'mpv',
  hull: {
    L: 4.62, W: 1.75, H: 1.62, wheels: wheels4(2.75, 0.92, 4.62, 0.75, 0.322, 0.21),
    deck: [[-0.5, 0.68], [0, 0.74], [0.5, 0.88], [1.1, 1.04], [2.4, 1.12], [3.6, 1.17], [4.5, 1.18], [5.2, 1.16]],
    floor: [[-0.5, 0.21], [1, 0.22], [4.0, 0.24], [4.7, 0.34], [5.2, 0.4]],
    roof: [[0.82, 0.9], [0.97, 1.0], [1.82, 1.52], [2.1, 1.605], [2.6, 1.62], [3.8, 1.61], [4.2, 1.585], [4.3, 1.53], [4.52, 1.17], [4.56, 1.05]],
    plan: [[-0.5, 0.83], [0.92, 0.865], [2.3, 0.86], [3.67, 0.865], [5.2, 0.84]],
    nose: [[0.1, 0.04], [0.32, 0], [0.55, 0.015], [0.68, 0.06], [0.85, 0.22]],
    tail: [[0.2, 0.1], [0.5, 0], [0.75, 0.005], [0.85, 0.03], [1.1, 0.04], [1.22, 0.07]],
    noseR: [0.42, 0.48], tailR: [0.32, 0.34], noseBow: 0.12, tailBow: 0.06,
    cabW: 0.79, cabY: 1.02, cabLean: 0.36, cabBow: 0.02, cabTaper: [[0.9, 0.04], [1.6, 0], [3.6, 0.005], [4.5, 0.05]],
    screenBow: 0.16, backBow: 0.08, tuck: 0.06, waist: 0.65, shoulder: 0.055, crown: 0.06, roofCrown: 0.055,
    edge: 0.085, noseEdge: 0.08, tailEdge: 0.07, roofEdge: 0.09, scallop: 0.015, core: [2.1, 3.85], archGap: 0.045,
  },
  crease: crease(0.84, 0.04, 0.24),
  win: [1.2, 4.26, 0.07, -0.05],
  pillars: [[1.6, 0.05], [2.5, 0.1], [3.45, 0.1]], chrome: true, mirrorS: 1.58,
  screen: [0.98, 1.98, 0.72, 0.59], back: [4.51, 4.27, 0.66, 0.6], hatch: true, slide: true,
  doors: [1.36, 2.5, 3.48], handleY: 0.97, plates: [0.47, 0.9], seats: [1.38, 2.5, 3.4, 4.25],
  grille: [-0.1, 0.28, 0.55, 0.68], grilleStyle: 1, vent: [-0.1, 0.2, 0.5, 0.4], matte: 0.45, tint: 0.7, rim: 0.68,
  zone: [0.75, 0.95, 0.3], lampY: [0.76, 1.05], tailBoost: [0.6, 1.6],
  alt: {
    grille: [-0.1, 0.3, 0.6, 0.72], grilleStyle: 4, tailZone: [0.75, 1.08, 0.25],
    lamps({ front: F, rear: R }) {
      lamp(F, [[0.55, 0.66], [1.2, 0.72], [1.45, 0.86], [1.1, 0.84], [0.58, 0.76]], [[[0.62, 0.74], [1.1, 0.81], [1.35, 0.84]]], box4(1.1, 0.745, 1.25, 0.775), { proj: [[0.75, 0.71, 0.025], [0.92, 0.73, 0.025]] });
      P(F, 'dark', [[-0.2, 0.3], [0.6, 0.3], [0.52, 0.72], [-0.2, 0.72]], 0.06);
      F.on('metal').circle(0, 0.64, 0.07, 0.05);
      lamp(R, [[0.88, 0.8], [1.25, 0.82], [1.3, 1.1], [0.86, 1.12]], [[[0.95, 0.84], [0.95, 1.08]], [[1.12, 0.86], [1.13, 1.07]]], box4(1.0, 0.95, 1.2, 0.975), { r: 0.03, gw: 0.04 });
      R.on('metal').rect(-0.2, 1.02, 0.6, 1.06, 0.01);
      tailSeams(R, 0.77, 0.6, 1.0);
      P(R, 'dark', [[-0.2, 0.1], [1.0, 0.1], [0.85, 0.4], [-0.2, 0.43]], 0.05);
      R.on('glow').rect(0.8, 0.5, 1.0, 0.535, 0.01);
    },
  },
  lamps({ front: F, rear: R, side: S }) {
    lamp(F, [[0.4, 0.68], [0.8, 0.68], [1.25, 0.77], [1.48, 0.88], [1.15, 0.85], [0.6, 0.76]],
      [[[0.48, 0.735], [0.9, 0.79], [1.3, 0.845]]], [[1.08, 0.75], [1.27, 0.795], [1.36, 0.83], [1.1, 0.785]], { proj: [[0.7, 0.72, 0.024], [0.88, 0.74, 0.024]] });
    P(F, 'dark', [[-0.2, 0.6], [0.36, 0.6], [0.5, 0.7], [0.46, 0.735], [-0.2, 0.72]], 0.02);
    F.on('metal').line([[-0.1, 0.69], [0.45, 0.715]], 0.03).circle(0, 0.67, 0.06, 0.042);
    P(F, 'dark', [[-0.2, 0.3], [0.5, 0.3], [0.45, 0.4], [-0.2, 0.4]], 0.03);
    F.on('dark').circle(0.95, 0.42, 0.11, 0.07);
    F.on('glow').circle(0.95, 0.42, 0.04);
    S.on('metal').line([[1.4, 0.36], [3.2, 0.39]], 0.025);
    S.on('dark').poly([[1.3, 0.1], [3.35, 0.1], [3.35, 0.3], [1.4, 0.29]]);
    lamp(R, [[0.45, 1.03], [0.7, 0.985], [1.15, 0.965], [1.45, 1.09], [1.1, 1.12], [0.5, 1.1]],
      [[[0.52, 1.075], [1.1, 1.09], [1.36, 1.09]], [[0.8, 1.015], [1.15, 1.005]]], box4(0.62, 1.035, 0.8, 1.055), { gw: 0.03 });
    R.on('metal').poly([[-0.2, 1.03], [0.45, 1.04], [0.5, 1.085], [-0.2, 1.08]], 0.01);
    R.on('seam').line([[-0.1, 0.77], [0.6, 0.77], [0.68, 0.84], [0.68, 0.99]]).line([[0.68, 1.11], [0.68, 1.4]]);
    R.on('seam').line(chaikin([[-0.1, 0.74], [1.0, 0.73], [1.35, 0.7], [1.5, 0.55]]));
    P(R, 'dark', [[-0.2, 0.1], [1.0, 0.1], [0.85, 0.4], [-0.2, 0.43]], 0.05);
    R.on('glow').rect(0.8, 0.5, 1.0, 0.535, 0.01);
  },
});


const common = { cabBow: 0.02, tuck: 0.07, waist: 0.66, shoulder: 0.06, crown: 0.07, roofCrown: 0.06, edge: 0.08, noseEdge: 0.07, tailEdge: 0.06, roofEdge: 0.09, archGap: 0.04 };

/** Long-bonnet executive saloon with a three-box profile. */
export const exec = () => make({
  id: 'exec',
  hull: {
    ...common, L: 4.7, W: 1.82, H: 1.44, wheels: wheels4(2.8, 0.9, 4.7, 0.785, 0.33, 0.225),
    deck: [[-0.5, 0.76], [0, 0.8], [0.6, 0.88], [1.4, 0.96], [2.5, 1.0], [3.6, 1.05], [4.5, 1.06], [5.2, 1.04]],
    floor: [[-0.5, 0.18], [1, 0.19], [4.0, 0.21], [4.7, 0.32], [5.2, 0.38]],
    roof: [[1.3, 0.88], [1.45, 0.975], [2.1, 1.36], [2.35, 1.43], [2.75, 1.44], [3.2, 1.41], [3.5, 1.34], [4.05, 1.06], [4.2, 0.95]],
    plan: [[-0.5, 0.87], [0.9, 0.9], [2.3, 0.885], [3.7, 0.905], [5.2, 0.87]],
    nose: [[0.1, 0.03], [0.3, 0], [0.6, 0.01], [0.75, 0.04], [0.9, 0.14]],
    tail: [[0.2, 0.12], [0.5, 0], [0.68, 0.01], [0.78, 0.05], [1.0, 0.05], [1.1, 0.09]],
    noseR: [0.38, 0.42], tailR: [0.34, 0.38], noseBow: 0.1, tailBow: 0.07,
    cabW: 0.8, cabY: 0.9, cabLean: 0.42, cabTaper: [[1.2, 0.04], [1.8, 0], [3.2, 0.01], [4.1, 0.08]],
    screenBow: 0.15, backBow: 0.13, scallop: 0.015, core: [2.35, 3.15],
  },
  crease: crease(0.8, 0.03, 0.22),
  win: [1.65, 3.8, 0.05, 0.22], pillars: [[2.65, 0.1], [3.4, 0.04]], chrome: true,
  screen: [1.45, 2.2, 0.72, 0.58], back: [4.03, 3.46, 0.6, 0.56],
  doors: [1.55, 2.66, 3.55], handleY: 0.87, plates: [0.42, 0.84], seats: [1.7, 2.7, 3.45, 3.95],
  grille: [-0.1, 0.52, 0.45, 0.76], grilleStyle: 4, vent: [-0.1, 0.2, 0.5, 0.4],
  taxi: 1.6, decal: [2.2, 0.66, 0.78], tint: 0.45, rim: 0.72,
  zone: [0.7, 0.95, 0.16], lampY: [0.72, 0.93],
  lamps({ front: F, rear: R, side: S }) {
    P(F, 'dark', [[-0.2, 0.53], [0.36, 0.53], [0.44, 0.76], [-0.2, 0.77]], 0.06);
    F.on('metal').line(chaikin([[-0.1, 0.52], [0.37, 0.52], [0.45, 0.77], [-0.1, 0.78]]), 0.02).circle(0, 0.65, 0.06);
    lamp(F, [[0.5, 0.68], [0.9, 0.66], [1.3, 0.74], [1.42, 0.82], [1.0, 0.8], [0.52, 0.76]], [[[0.55, 0.745], [1.0, 0.78], [1.3, 0.8]]], box4(1.1, 0.72, 1.28, 0.75), { proj: [[0.7, 0.71, 0.022], [0.88, 0.715, 0.022]] });
    P(F, 'dark', [[-0.2, 0.26], [0.55, 0.26], [0.5, 0.34], [-0.2, 0.34]], 0.03);
    P(F, 'dark', [[0.7, 0.28], [1.15, 0.3], [1.1, 0.52], [0.75, 0.42]], 0.04);
    F.on('metal').line([[0.75, 0.36], [1.1, 0.38]], 0.015);
    F.on('dark').rect(-0.2, 0, 1.3, 0.23);
    S.on('dark').rect(1.3, 0.1, 3.3, 0.25);
    S.on('metal').line([[1.35, 0.29], [3.25, 0.31]], 0.02);
    lamp(R, [[0.4, 0.92], [0.7, 0.88], [1.15, 0.88], [1.4, 0.96], [1.1, 0.99], [0.42, 0.97]], [[[0.48, 0.95], [1.1, 0.965]], [[0.75, 0.905], [1.15, 0.905]]], box4(0.55, 0.915, 0.72, 0.935));
    R.on('metal').circle(0, 0.98, 0.04);
    tailSeams(R, 0.74, 0.55, 0.89);
    P(R, 'dark', [[-0.2, 0.1], [1.0, 0.1], [0.85, 0.4], [-0.2, 0.42]], 0.05);
    R.on('metal').rect(0.5, 0.33, 0.75, 0.38, 0.02);
    R.on('glow').rect(0.7, 0.48, 0.92, 0.51, 0.01);
  },
});

/** Upright compact hatchback. */
export const hatch = () => make({
  id: 'hatch',
  hull: {
    ...common, L: 4.2, W: 1.78, H: 1.5, wheels: wheels4(2.62, 0.88, 4.2, 0.765, 0.32, 0.215),
    deck: [[-0.5, 0.74], [0, 0.79], [0.5, 0.89], [1.1, 0.99], [2.3, 1.04], [3.4, 1.1], [4.1, 1.11], [4.8, 1.08]],
    floor: [[-0.5, 0.2], [1, 0.21], [3.6, 0.23], [4.2, 0.34], [4.8, 0.4]],
    roof: [[0.95, 0.9], [1.08, 1.0], [1.8, 1.42], [2.05, 1.49], [2.5, 1.5], [3.2, 1.48], [3.6, 1.44], [3.75, 1.38], [4.03, 1.1], [4.1, 0.98]],
    plan: [[-0.5, 0.85], [0.88, 0.875], [2.2, 0.865], [3.5, 0.88], [4.8, 0.85]],
    nose: [[0.1, 0.04], [0.32, 0], [0.55, 0.01], [0.7, 0.05], [0.85, 0.16]],
    tail: [[0.2, 0.12], [0.5, 0], [0.7, 0.01], [0.8, 0.05], [1.0, 0.06], [1.15, 0.1]],
    noseR: [0.4, 0.44], tailR: [0.34, 0.36], noseBow: 0.11, tailBow: 0.07,
    cabW: 0.79, cabY: 0.95, cabLean: 0.4, cabTaper: [[1, 0.04], [1.6, 0], [3.2, 0.01], [4.0, 0.07]],
    screenBow: 0.15, backBow: 0.1, scallop: 0.018, core: [2.1, 3.25],
  },
  crease: crease(0.8, 0.045, 0.22),
  win: [1.3, 3.72, 0.08, 0.12], pillars: [[2.4, 0.11], [3.25, 0.06]],
  screen: [1.08, 1.93, 0.71, 0.57], back: [4.02, 3.73, 0.62, 0.56], hatch: true,
  doors: [1.3, 2.4, 3.32], handleY: 0.9, plates: [0.46, 0.8], seats: [1.35, 2.44, 3.22, 3.7],
  grille: [-0.1, 0.27, 0.6, 0.4], grilleStyle: 0, vent: [-0.1, 0.2, 0.5, 0.4], tint: 0.5, rim: 0.7,
  zone: [0.7, 0.95, 0.16], lampY: [0.74, 0.95],
  lamps({ front: F, rear: R, side: S }) {
    lamp(F, [[0.42, 0.69], [1.0, 0.69], [1.35, 0.77], [1.15, 0.82], [0.45, 0.78]], [[[0.48, 0.765], [1.15, 0.8]], [[0.48, 0.765], [0.48, 0.71]]], box4(1.05, 0.725, 1.22, 0.755), { proj: [[0.65, 0.725, 0.022], [0.85, 0.73, 0.022]] });
    P(F, 'dark', [[-0.2, 0.7], [0.45, 0.7], [0.45, 0.77], [-0.2, 0.77]], 0.01);
    F.on('metal').circle(0, 0.735, 0.045);
    P(F, 'dark', [[-0.2, 0.28], [0.6, 0.28], [0.55, 0.39], [-0.2, 0.39]], 0.03);
    F.on('dark').circle(0.98, 0.42, 0.09, 0.08); F.on('glow').circle(0.98, 0.42, 0.035);
    F.on('dark').rect(-0.2, 0, 1.3, 0.25);
    S.on('dark').rect(1.25, 0.1, 3.15, 0.28);
    lamp(R, [[0.5, 0.9], [1.15, 0.88], [1.38, 0.97], [1.1, 1.02], [0.55, 1.0]], [[[1.25, 0.97], [0.6, 0.98], [0.58, 0.92], [1.1, 0.91]]], box4(0.64, 0.935, 0.8, 0.96), { r: 0.03 });
    R.on('metal').circle(0, 0.96, 0.045);
    tailSeams(R, 0.7, 0.56, 0.88);
    P(R, 'dark', [[-0.2, 0.1], [1.1, 0.1], [0.95, 0.42], [-0.2, 0.45]], 0.05);
    R.on('glow').rect(0.7, 0.5, 0.92, 0.535, 0.01);
  },
  alt: {
    grille: [-0.1, 0.27, 0.5, 0.38], grilleStyle: 1, tailZone: [0.7, 0.9, 0.25],
    lamps({ front: F, rear: R }) {
      round(F, 0.82, 0.7, 0.1);
      F.on('blink').rect(1.05, 0.66, 1.22, 0.7, 0.01);
      P(F, 'dark', [[-0.2, 0.28], [0.5, 0.28], [0.45, 0.37], [-0.2, 0.37]], 0.04);
      F.on('metal').line([[-0.1, 0.7], [0.6, 0.7]], 0.02);
      F.on('dark').rect(-0.2, 0, 1.3, 0.25);
      round(R, 0.78, 0.95, 0.075); round(R, 1.05, 0.95, 0.075);
      R.on('blink').rect(0.8, 0.83, 1.0, 0.855, 0.01);
      R.on('metal').circle(0, 0.96, 0.045);
      tailSeams(R, 0.7, 0.56, 0.88);
      P(R, 'dark', [[-0.2, 0.1], [1.1, 0.1], [0.95, 0.42], [-0.2, 0.45]], 0.05);
      R.on('glow').rect(0.7, 0.5, 0.92, 0.535, 0.01);
    },
  },
});

/** Square-shouldered family SUV with upright lamps. */
export const suvbox = () => make({
  id: 'suvbox',
  hull: {
    ...common, L: 4.55, W: 1.84, H: 1.68, wheels: wheels4(2.7, 0.9, 4.55, 0.795, 0.36, 0.235),
    deck: [[-0.5, 0.98], [0, 1.02], [0.5, 1.08], [1.2, 1.14], [2.4, 1.17], [3.6, 1.2], [4.4, 1.21], [5.1, 1.2]],
    floor: [[-0.5, 0.3], [1, 0.29], [3.9, 0.31], [4.6, 0.42], [5.1, 0.48]],
    roof: [[1.05, 1.05], [1.18, 1.15], [1.8, 1.6], [2.0, 1.67], [2.5, 1.68], [3.8, 1.67], [4.1, 1.65], [4.2, 1.6], [4.42, 1.2], [4.47, 1.08]],
    plan: [[-0.5, 0.89], [0.9, 0.905], [2.3, 0.9], [3.6, 0.905], [5.1, 0.89]],
    nose: [[0.2, 0.05], [0.45, 0], [0.85, 0.01], [0.98, 0.04], [1.1, 0.12]],
    tail: [[0.3, 0.1], [0.6, 0], [0.85, 0.005], [0.95, 0.03], [1.15, 0.04], [1.25, 0.07]],
    noseR: [0.34, 0.38], tailR: [0.3, 0.32], noseBow: 0.08, tailBow: 0.05,
    cabW: 0.82, cabY: 1.1, cabLean: 0.32, cabTaper: [[1, 0.03], [1.6, 0], [3.6, 0.005], [4.4, 0.05]],
    screenBow: 0.13, backBow: 0.08, tuck: 0.05, shoulder: 0.05, scallop: 0.012, core: [2.05, 3.85], archGap: 0.05, flare: 0.02,
  },
  crease: crease(1.0, 0.02, 0.2),
  win: [1.38, 4.2, 0.03, 0.02], pillars: [[2.5, 0.11], [3.45, 0.09]], chrome: true,
  screen: [1.18, 1.92, 0.74, 0.62], back: [4.41, 4.18, 0.68, 0.62], hatch: true, rails: true, clad: 0.05,
  doors: [1.38, 2.5, 3.47], handleY: 1.04, plates: [0.6, 0.9], seats: [1.45, 2.54, 3.4, 4.15],
  grille: [-0.1, 0.68, 0.55, 0.96], grilleStyle: 2, vent: [-0.1, 0.3, 0.5, 0.45], matte: 0.7, tint: 0.7, rim: 0.68,
  zone: [0.75, 1.12, 0.15], lampY: [0.9, 1.0],
  lamps({ front: F, rear: R, side: S }) {
    P(F, 'dark', [[-0.2, 0.7], [0.5, 0.7], [0.54, 0.95], [-0.2, 0.96]], 0.05);
    F.on('metal').line(chaikin([[-0.1, 0.69], [0.51, 0.69], [0.55, 0.965], [-0.1, 0.975]]), 0.025);
    lamp(F, [[0.62, 0.84], [1.15, 0.85], [1.3, 0.92], [1.2, 0.98], [0.62, 0.97]], [[[0.66, 0.95], [1.2, 0.955]]], box4(1.08, 0.87, 1.22, 0.91), { proj: [[0.76, 0.895, 0.028], [0.94, 0.9, 0.028]], r: 0.03 });
    F.on('dark').rect(-0.2, 0, 1.6, 0.48);
    F.on('dark').rect(0.85, 0.55, 1.15, 0.68, 0.03); F.on('glow').rect(0.9, 0.6, 1.1, 0.635, 0.01);
    S.on('dark').rect(1.3, 0.1, 3.2, 0.42);
    lamp(R, [[1.0, 0.82], [1.28, 0.82], [1.3, 1.15], [0.98, 1.15]], [[[1.06, 0.86], [1.06, 1.11]], [[1.2, 0.86], [1.21, 1.11]]], box4(1.02, 0.96, 1.28, 1.0), { r: 0.03 });
    R.on('metal').rect(-0.2, 1.04, 0.7, 1.08, 0.01);
    tailSeams(R, 0.8, 0.6, 1.1);
    P(R, 'dark', [[-0.2, 0.1], [1.6, 0.1], [1.6, 0.5], [0.9, 0.6], [-0.2, 0.62]], 0.05);
    R.on('metal').rect(-0.2, 0.42, 0.5, 0.5, 0.02);
    R.on('glow').rect(0.75, 0.52, 0.98, 0.56, 0.01);
  },
});

export const carModels = [sedan, liftback, crossover, mpv, exec, hatch, suvbox];
