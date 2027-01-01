import { CHINATOWN } from '../plan';
import { SOUTH_HERO, southArcade } from './arcade';
import { outside, streetLife } from './life';
import { M, S, Xf, len, lerp, sub, up, type V } from './geo';
import { bin, bollard, bulb, cable, car, display, kiosk, parasol, roadLight, scooter, steelBollard, streetLamp } from './props';
import { shophouse, spill, tenant } from './shophouse';
import type { Site } from './site';
import { AXIS, bandaFront, complexFront, complexReturn, complexWing, glassRoof, stage, statue, visitorCentre } from './structures';
import { cornerBoard, crowd, crowdBarrier, festival, lanternWall } from './festival';

export const STRETCH = CHINATOWN;

export interface Probe {
  /** Distance outside the edge to the first standing building, capped. */
  free(s: number, side: number, max: number): number;
  blocked(x: number, z: number): boolean;
  ground(x: number, z: number): number;
  /** True where an authored building already stands for this row. */
  kept?(row: number): boolean;
  /** Ground height of an authored building, by hero id or by a map id it replaces; undefined when absent. */
  hero?(id: string): number | undefined;
  /** True where a trunk or kit prop occupies the ground. */
  taken?(x: number, z: number, r: number): boolean;
  /** Receives the Chinatown Complex frontage when another model replaces it. */
  complex?: Site;
}

const range = (a: number, b: number, p = '') => Array.from({ length: (b - a) / 2 + 1 }, (_, i) => p + (a + i * 2));
/** Runs of surveyed shophouses along the route: [s0, s1, side, apron, addresses]. */
export const ROWS: [number, number, number, number, string[]][] = [
  [705.5, 770.5, -1, 2.6, range(8, 30)],
  [704.5, 773, 1, 2.6, range(5, 29)],
  [773, 829, 1, 2.6, range(31, 39)],
];
/** Sago Street row on its real line, from the corner eastward. */
const SAGO = Xf.facing([-1024.6, 4, 109.2], -0.493, 0.87), SAGO_N = 5, SAGO_W = 5.5;
export const SAGO_IDS = ['w172769249', 'w172769231', 'w172769209', 'w172769187', 'w172769163'];
const BANDA_ID = 'w171985735';
/** Entrance wall of Chinatown Complex. */
const COMPLEX = Xf.facing([-1050.7, 4, 131.15], 0.87, 0.493);

/** Front line of 5 Banda Street, running southwest along -x. */
const BANDA = Xf.facing([-1040, 4, 170.9], 0.87, 0.49);

const ASPHALT = 0x585858, SLAB = 0x8e8d8a, BRICK = 0x8a6454;

/** Ground beside the road. */
export function apron(site: Site, pr: Probe, s0: number, s1: number, side: number, width: (s: number) => number, mat: number = S.asphalt, hex = ASPHALT, par = 0) {
  const R = site.route;
  for (let s = s0; s < s1; s += 2) {
    site.at(s); const g = site.g('ground'); g.m(mat, hex, 0, par);
    const e = Math.min(s1, s + 2), wa = width(s), wb = width(e);
    if (wa < 0.5 && wb < 0.5) continue;
    const P = (ss: number, o: number): V => { const p = R.out(ss, side, o); p[1] = Math.max(p[1], pr.ground(p[0], p[2])) + 0.06; return p; };
    const n = Math.max(1, Math.ceil(Math.max(wa, wb) / 2.5));
    for (let k = 0; k < n; k++) {
      const a0 = 0.4 + ((wa - 0.4) * k) / n, a1 = 0.4 + ((wa - 0.4) * (k + 1)) / n, b0 = 0.4 + ((wb - 0.4) * k) / n, b1 = 0.4 + ((wb - 0.4) * (k + 1)) / n;
      const A = P(s, a0), B = P(e, b0), C = P(e, b1), D = P(s, a1);
      if (side > 0) g.quadW(A, B, C, D, 1, 1, [s, a0, e, b0, e, b1, s, a1]); else g.quadW(B, A, D, C, 1, 1, [e, b0, s, a0, s, a1, e, b1]);
    }
  }
}

/** Equal units along the frontage line. */
function row(site: Site, pr: Probe, kept: boolean, s0: number, s1: number, side: number, ap: number, list: string[]) {
  const own = kept && side > 0 && s0 < 770 && pr.hero?.(SOUTH_HERO) !== undefined;
  const R = site.route, acc = [0], ss = [s0];
  for (let s = s0 + 0.25; s <= s1 + 0.01; s += 0.25) { acc.push(acc[acc.length - 1] + len(sub(R.out(s, side, ap), R.out(s - 0.25, side, ap)))); ss.push(s); }
  const total = acc[acc.length - 1], at = (d: number) => ss[Math.max(0, acc.findIndex((v) => v >= d - 1e-6))];
  list.forEach((addr, i) => {
    const a = at((total * i) / list.length), b = at((total * (i + 1)) / list.length), sm = (a + b) / 2;
    const p = R.out(a, side, ap), q = R.out(b, side, ap), m = lerp(p, q, 0.5), c = R.p(sm, 0), d = sub(q, p);
    let nx = -d[2], nz = d[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
    const bend = s0 > 770;
    site.at(sm);
    if (own) return;
    if (kept) {
      const room = pr.free(sm, side, 8);
      spill(site, Xf.facing(m, nx, nz), tenant(addr));
      outside(site, seat(R.face(sm, side, room - 0.4), pr), len(d), room - 0.95, tenant(addr), side > 0 ? -1 : 1);
      return;
    }
    const first = i === 0 && !bend, last = i === list.length - 1 && (side < 0 || bend);
    // On the left side local +x runs with s.
    shophouse(site, { f: Xf.facing(m, nx, nz), w: len(d) + (bend ? 0.2 : 0.02), depth: bend ? 9 : 16, apron: ap - 0.55, i: tenant(addr), endL: side > 0 ? first : last, endR: side > 0 ? last : first, near: side > 0 ? -1 : 1,
      flank: bend && last ? { wall: 0xd8b0a8, trim: 0xe8e0d0, shut: 0x7a60b0, awn: 0xd8ccb4, seed: 3900, pilaster: 0xc89a96 } : undefined });
  });
}

export function seat(f: Xf, pr: Probe) { f.o = [f.o[0], Math.max(f.o[1], pr.ground(f.o[0], f.o[2]) + 0.06), f.o[2]]; return f; }

export function buildChinatown(site: Site, pr: Probe): V[] {
  const R = site.route, { s0, s1 } = STRETCH;
  const beside = (s: number, side: number, e: number, layer: 'props' | 'detail' = 'props') => { site.at(s); const g = site.g(layer); g.f = seat(R.face(s, side, e), pr); return g; };
  const tree = (species: string, p: V, height: number, crown?: number) => { if (!pr.blocked(p[0], p[2])) site.plants.push({ species, position: [p[0], pr.ground(p[0], p[2]), p[2]], height, crown }); };

  {
    ROWS.forEach((w, i) => row(site, pr, !!pr.kept?.(i), ...w));
    const south = pr.kept?.(1) ? pr.hero?.(SOUTH_HERO) : undefined;
    if (south !== undefined) southArcade(site, south);
    site.at(848);
    for (let i = 0; i < SAGO_N; i++) shophouse(site, { f: SAGO.at((i + 0.5) * SAGO_W, 0, 0), w: SAGO_W, depth: 15, apron: 2.2, i: tenant('s' + (40 - i * 2)), endL: i === 0, near: -1, flank: { wall: 0xe0d6c0, trim: 0xeee8da, shut: 0x5c8a48, awn: 0xcfcac0, seed: 4242 } });
    const cx = pr.complex ?? site;
    complexFront(cx, COMPLEX, 40.5);
    // Wing facing the junction.
    complexWing(cx, Xf.facing([-1032.6, 4, 81], 0.87, 0.493), 35.8);
    // Returns either side of the notch in the podium.
    complexReturn(cx, Xf.facing([-1053.8, 4, 89.7], 0.487, 0.873), 28.4, 12.2, 1);
    complexReturn(cx, Xf.facing([-1061.2, 4, 102.05], 0.488, -0.873), 46.9, 12.2, -1);
    if (cx !== site) { site.lamps.push(...cx.lamps); site.people.push(...cx.people); }
    stage(site, COMPLEX.at(-17, 0, 13));
    // An authored 5 Banda Street brings its own ground floor.
    if (pr.hero?.(BANDA_ID) === undefined) bandaFront(site, BANDA.at(-1, 0, 0), 76);
    visitorCentre(site, Xf.facing([-1019.0, 4, 137.4], -0.492, 0.87), 13, 8.5);
  }

  site.seed(11);
  {
    crowdBarrier(site, s0, 922, 1); crowdBarrier(site, s0, s1, -1);
    for (const s of [790, 804, 818, 834, 850, 864, 968]) cornerBoard(site, s, -1, true);
    for (const s of [908, 918]) cornerBoard(site, s, 1, false);
  }
  {
    const open = (side: number, max = 16) => (s: number) => Math.min(max, pr.free(s, side, max + 2) + 0.5);
    ROWS.forEach((w, i) => apron(site, pr, w[0], w[1], w[2], pr.kept?.(i) ? open(w[2], 8) : () => w[3] + 0.4, M.paving, BRICK));
    apron(site, pr, s0, 704.5, 1, open(1, 10), M.paving, BRICK); apron(site, pr, s0, 705.5, -1, open(-1, 10), M.paving, BRICK);
    apron(site, pr, 770.5, 856, -1, open(-1, 20), M.paving, BRICK); apron(site, pr, 829, 856, 1, open(1, 30), M.paving, BRICK);
    apron(site, pr, 856, 906, -1, open(-1, 24), S.slabs, SLAB, 3.6); apron(site, pr, 856, 906, 1, open(1, 24), S.slabs, SLAB, 3.6);
    apron(site, pr, 906, s1, -1, open(-1, 30)); apron(site, pr, 906, 921, 1, open(1, 24));
    site.at(930); const lot = site.g('ground'); lot.f = Xf.facing([-1012, 4, 200], 0.87, 0.49); lot.m(S.asphalt, ASPHALT).grid(10, 6, (u, v) => { const z = 15 - v * 25, x0 = Math.max(-22, -8 - (z + 10) * 1.2); return [x0 + u * (20 - x0), 0.07, z]; }, 42, 25);
  }
  site.seed(22);
  {
    glassRoof(site);
    lanternWall(site, COMPLEX.at(-3, 0, 0));
    // Light strings with the round Chinatown medallion across Sago Street.
    site.at(850); const g = site.g('overhead');
    for (let i = 0; i < 3; i++) {
      const x = 5 + i * 10, a = SAGO.p(x, 6.2, 0.1), b = SAGO.p(x, 6.2, 10);
      const at = cable(g, a, b, 0.5, 8, 0.015);
      g.f = Xf.facing(up(at(0.5), -0.6), -SAGO.x[0], -SAGO.x[2]);
      g.img(site.img('medal', 0), 1.6, S.screen); g.disc(0, 0, 0.04, 0.55, 20); g.disc(0, 0, -0.04, 0.55, 20, -1);
      for (const sd of [-1, 1]) { g.img(site.img('tag', (i + (sd > 0 ? 1 : 0)) % 3), 1.2, S.screen); g.panel(sd * 2.6 - 0.5, -0.1, sd * 2.6 + 0.5, 0.3, 0.02); }
      const n = site.hi ? 30 : 12;
      for (let k = 1; k < n; k++) { const p = at(k / n), c = [0xff5040, 0x50ff70, 0xffc040, 0x60a0ff][Math.floor(k / 5) % 4]; for (let j = 0; j < (site.hi ? 3 : 1); j++) bulb(g, up(p, -0.15 - j * 0.3), c, 5, 0.04); }
      g.f = new Xf(); g.metal(0x7a6448, 0.5).cyl(b[0], 4, b[2], 0.07, 6.3, 8);
      site.lamp(up(at(0.5), -1.5), 0xffe0c0, 14, 12);
    }
  }
  site.seed(33); const r = site.rng;
  {
    statue(site, AXIS.p(1.6, 0, -103.5));
    // Fruit stall at the opera house corner.
    for (const [x, z, c] of [[-1001.0, 63.4, 0xc82a20], [-1003.6, 62.0, 0x2a6a4a]] as const) {
      site.at(800); const g = site.g('props'); g.f = Xf.facing([x, 4.06, z], -0.48, 0.88);
      display(site, g, 0, 0, 2.0, 0); parasol(g, 0, -0.2, c, 1.5, 2.6);
      site.person(g.f, 0.3, -0.8, 0, 'work', { style: 'hawker' }); site.lamp(g.f.p(0, 2.2, 0.5), 0xfff0e0, 6, 7);
    }
    // Lamp columns along Smith Street.
    for (let s = 729; s < 770; s += 28) streetLamp(site, beside(s, -1, 1.0), 4.6, true);
    // Sago Street: lamps on the shop side, souvenir kiosks opposite.
    site.at(850);
    for (let i = 0; i < 3; i++) { const g = site.g('props'); g.f = SAGO.at(8 + i * 9, 0.06, 2.5); streetLamp(site, g); }
    for (let i = 0; i < 4; i++) { const g = site.g('props'); g.f = SAGO.at(12 + i * 3.2, 0.06, 8.6, Math.PI); kiosk(site, g, i); }
    for (let i = 0; i < 8; i++) site.person(SAGO, r.r(2, 26), r.r(3.5, 7), r.r(-3, 3), r.pick(['look', 'photo', 'talk', 'phone']));
    // Kiosks by the junction, in front of the complex wing.
    for (let i = 0; i < 3; i++) { const s = 826 + i * 3.4; if (pr.free(s, -1, 8) > 5) kiosk(site, beside(s, -1, 3.2), i); }
    // Mature trees between the street and the complex, and along Sago Street.
    tree('angsana', R.out(843, -1, 9), 14); tree('angsana', R.out(838, -1, 18), 15); tree('angsana', COMPLEX.p(11.5, 0, 2.2), 13); tree('angsana', COMPLEX.p(-19, 0, 4), 13);
    tree('angsana', SAGO.p(6, 0, 11), 13); tree('angsana', SAGO.p(27, 0, 11), 13); tree('tembusu', AXIS.p(-3.2, 0, -103), 5, 3);
    tree('angsana', R.out(893, 1, 7), 11);
    // Bollards where the square meets Banda Street.
    for (let e = 1.5; e < 12; e += 1.6) { const g = beside(906, 1, e); steelBollard(g, 0, 0); }
    { const g = beside(909, 1, 2); bin(g, 0, 0); bin(g, 0.8, 0.2, 0x2a5a9a); }
    for (let i = 0; i < 10; i++) { const s = r.r(860, 900); if (pr.free(s, 1, 6) > 4) site.person(seat(R.face(s, 1, r.r(1.5, 3.5)), pr), 0, 0, r.r(-3, 3), r.pick(['look', 'photo', 'talk', 'wait'])); }
    { const g = beside(702.5, -1, 3); for (let k = 0; k < 4; k++) bollard(g, 0, -k * 2); scooter(site, g, 1.2, -3, 0.2); }
    const front = (s: number, side: number) => { const i = ROWS.findIndex((w) => w[2] === side && s >= w[0] && s <= w[1]); return i >= 0 && !pr.kept?.(i) ? ROWS[i][3] : pr.free(s, side, 16); };
    streetLife(site, pr, front);
    parking(site, pr);
    festival(site, front);
    return crowd(site, pr, front, s0 + 3, s1 - 4, !!pr.kept?.(0), !!pr.kept?.(1) && pr.hero?.(SOUTH_HERO) !== undefined);
  }
}

const PAINTS = [0xd8d8d8, 0x9a9ea2, 0x1e2024, 0xd0d0cc, 0x7a1c1c, 0x2a3a5a, 0x5a5e62];

/** Road lights and parked cars on Banda Street. */
function parking(site: Site, pr: Probe) {
  const R = site.route; site.seed(44); const r = site.rng;
  for (const [s, side] of [[912, 1], [936, -1], [962, -1]] as const) { site.at(s); const g = site.g('props'); g.f = seat(R.face(s, side, 1.2), pr); roadLight(site, g); }
  // Parallel bays tight against 5 Banda Street, noses toward the square as the traffic runs.
  site.at(940);
  for (let x = -8; x > -74; x -= 5.6) {
    const f = seat(BANDA.at(x, 0, 3.9), pr);
    const g0 = site.g('ground'); g0.f = f; g0.flat(0xc8c8c4, 0.8).top(-2.8, 1.1, 2.8, 1.2, 0.12); g0.top(-2.8, -1.2, -2.7, 1.2, 0.12);
    if (r.p(0.85)) { const g = site.g('props'); g.f = f.at(0, 0, 0, Math.PI / 2); car(site, g, r.pick(PAINTS), r.p(0.3)); }
  }
  { const g0 = site.g('ground'); g0.f = BANDA; g0.m(S.asphalt, ASPHALT).grid(38, 4, (u, v) => { const x = -80 + u * 76; return [x, 0.1, 2.4 + (1 - v) * Math.min(9, 2.5 - (x + 4) * 0.25)]; }, 76, 9); }
  // Surface car park east of the junction, rows across Banda Street.
  const lot = Xf.facing([-1012, 4, 200], 0.87, 0.49); site.at(930);
  for (const [z, from] of [[-6, -6], [0, -14], [11, -19]]) for (let x = from; x < 16; x += 2.6) {
    const f = lot.at(x, 0.06, z, z === 0 ? Math.PI : 0);
    if (pr.blocked(f.o[0], f.o[2])) continue;
    const g0 = site.g('ground'); g0.f = f; g0.flat(0xc8c8c4, 0.8).top(-1.3, -2.4, -1.2, 2.4, 0.04);
    if (r.p(site.hi ? 0.75 : 0.4)) { const g = site.g('props'); g.f = f; car(site, g, r.pick(PAINTS), r.p(0.3)); }
  }
  const g = site.g('props'); g.f = lot.at(4, 0, 5.5); roadLight(site, g);
}
