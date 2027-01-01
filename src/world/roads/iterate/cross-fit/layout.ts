// Layout of the streetscape beside Cross Street, s 22–440. Positions follow the LTA survey and street photographs,
// moved out only as far as the race corridor and its spectators require.
import { M, lerp, type G, type V } from '../../../lookdev/stretch/dress/geo';
import { at as sbAt } from '../../../lookdev/stretches/southbridge/frame';
import { COOL, WARM, bench, bikeRack, bollard, cabinet, infoCase, litter, post, pylon, rail, round, screen, seats, sign, steelPost, stoneBollard, stopPole, totem, wheelie } from './models';
import { EDGE, SETBACK, gablePoint } from './plan';
import { over, type Fit } from './site';
import { bed, beside, edgeWall, mass, pave, run, walkway, type Bed, type Strip, type Walk } from './structures';

const L = 1, R = -1;
const GREY = 0xb4b0a8, STONE = 0xa09c96;

/** Places a small object beside the route when the ground is free. */
function put(f: Fit, s: number, side: number, e: number, fn: (g: G) => void, yaw = 0, r = 0.3, force = false) {
  const fr = f.face(s, side, e, yaw);
  if (!force && !f.free(fr.o, r)) { f.tally('skipped'); return false; }
  fn(f.pen(s, fr));
  return true;
}

type SignKind = 'nowalk' | 'nowalk1' | 'noentry' | 'buslane' | 'taxi' | 'taxionly' | 'access' | 'oneway' | 'hours' | number;
/** Surveyed road sign on a post, turned toward approaching drivers. */
function roadSign(f: Fit, s: number, side: number, e: number, kind: SignKind, turn = 1.25) {
  let at = s;
  for (const d of [0, 1, -1, 2, -2, 3]) if (f.free(f.edge(s + d, side, e), 0.25)) { at = s + d; break; }
  put(f, at, side, e, (g) => {
    const em = 0.12, im = (k: string, i = 0) => f.img(k, i);
    g.m(M.concrete, GREY).box(0, -0.1, -0.06, 0.24, 0.2, 0.24);
    if (typeof kind === 'number') { post(g, 0, -0.06, 3.0); sign(g, im('street', kind), 0, 2.7, 0, 1.3, 0.32, em, true); return; }
    switch (kind) {
      case 'nowalk': case 'nowalk1': post(g, 0, -0.06, 3.1); round(g, im('nowalk'), 0, 2.8, 0, 0.34); sign(g, im(kind === 'nowalk' ? 'arrow' : 'arrow1'), 0, 2.1, 0, 0.9, 0.3, em); break;
      case 'noentry': post(g, 0, -0.06, 2.9); round(g, im('noentry'), 0, 2.6, 0, 0.36); break;
      case 'buslane': post(g, 0, -0.06, 3.3, 0.045); sign(g, im('buslane'), 0, 2.0, 0, 0.7, 1.4, em); break;
      case 'taxi': post(g, 0, -0.06, 3.0); sign(g, im('taxi'), 0, 2.2, 0, 0.6, 0.75, em); break;
      case 'taxionly': post(g, 0, -0.06, 3.0); sign(g, im('taxionly'), 0, 2.3, 0, 0.7, 0.7, em); break;
      case 'access': post(g, 0, -0.06, 2.8); sign(g, im('access'), 0, 2.2, 0, 0.55, 0.55, em); break;
      case 'oneway': post(g, 0, -0.06, 2.9); sign(g, im('oneway'), 0, 2.4, 0, 0.8, 0.6, em); break;
      case 'hours': post(g, 0, -0.06, 2.8); sign(g, im('hours'), 0, 2.2, 0, 0.7, 0.52, em); break;
    }
  }, f.toward(side, turn), 0.2, true);
  f.tally('signs');
}

function bollards(f: Fit, list: [number, number][], side: number, kind: 'chevron' | 'stone' | 'steel') {
  for (const [s, e] of list) put(f, s, side, e, (g) => {
    if (kind === 'chevron') bollard(f, g, 0, 0); else if (kind === 'stone') stoneBollard(g, 0, 0); else steelPost(g, 0, 0);
    f.blob(g.f, 0, 0, 0.25, 0.25, 0.35); f.tally('bollards');
  }, 0, 0.2);
}
const every = (s0: number, s1: number, step: number, e: number): [number, number][] => Array.from({ length: Math.floor((s1 - s0) / step + 0.01) + 1 }, (_, i) => [s0 + i * step, e]);

function cab(f: Fit, s: number, side: number, e: number, n = 1, hex = 0x9a9c98) {
  put(f, s, side, e, (g) => {
    for (let i = 0; i < n; i++) cabinet(f, g, (i - (n - 1) / 2) * 1.15, 0, 1.0, i % 2 ? 1.25 : 1.4, hex);
    f.tally('cabinets', n);
  }, 0, 0.5, true);
}

/** Kerb that keeps the track edge readable where nothing taller stands. */
function plinth(f: Fit, s0: number, s1: number, side: number, h = 0.32) {
  if (over.on) return over.on.plinth(f, f.pen(s0), beside(f, s0, s1, side, 0.02, 0.32, 2));
  edgeWall(f.pen(s0), beside(f, s0, s1, side, 0.02, 0.32, 2), 0.3, f.bold ? h + 0.06 : h, f.bold ? M.granite : M.concrete, f.bold ? STONE : GREY, !f.bold);
}
/** Bed along the edge, broken into lengths with gaps. */
function edgeBed(f: Fit, s0: number, s1: number, side: number, depth: number, o: Bed, len = 14, gap = 0) {
  const n = Math.max(1, Math.round((s1 - s0) / len)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w - (i < n - 1 ? gap : 0);
    // Keep the foliage behind the front wall.
    const wide = o.line === 'hero-bed', scale = o.scale && Math.min(o.scale, wide ? (depth - 0.1) / 1.7 : (depth - 0.1) / 0.9);
    const base: Bed = { ...o, edge: true, h: Math.min(0.45, Math.max(o.h, 0.36)), wall: GREY, mat: M.concrete, scale, rows: (o.rows ?? [0.55]).map((r) => Math.max(r, 0.42)) };
    // The bolder variant raises every bed into a granite planter with fuller planting.
    const q: Bed = f.bold ? { ...base, h: Math.max(o.h, 0.5), mat: M.granite, wall: STONE, shrubs: o.shrubs ?? ['ixora', 'hero-shrub'], every: o.every ?? 3.5, tall: o.tall ?? [0.9, 1.15] } : base;
    bed(f, f.pen(a), beside(f, a, b, side, 0.02, depth, 2), q);
    if (gap && i < n - 1) plinth(f, b, a + w, side);
  }
}
/** Across the mouth of a side street: a low wall and a line of bollards. */
function mouth(f: Fit, s0: number, s1: number, side: number, kind: 'chevron' | 'stone' | 'steel' = 'chevron') {
  plinth(f, s0, s1, side);
  for (const [s] of every(s0 + 0.8, s1 - 0.5, 1.8, 0)) {
    const p = f.edge(s, side, 0.65, 0.1), fr = f.route.face(s, side, 0.65); fr.o = p;
    const g = f.pen(s, fr);
    if (kind === 'chevron') bollard(f, g, 0, 0); else if (kind === 'stone') stoneBollard(g, 0, 0); else steelPost(g, 0, 0);
    f.tally('bollards');
  }
}

const skipTaken = (f: Fit) => (p: V) => f.w.taken(p[0], p[2], 0.5) || f.w.solid(p[0], p[2]);

/** Walkway between two points beside the route. */
function walkBeside(f: Fit, s0: number, e0: number, s1: number, e1: number, side: number, o: Omit<Walk, 'L'>) {
  const a = f.at2(s0, side, e0), b = f.at2(s1, side, e1), y = Math.max(a[1], b[1]);
  a[1] = b[1] = y;
  const [fr, len] = run(a, b, f.route.p((s0 + s1) / 2, 0));
  walkway(f, f.pen(s0, fr), { skip: skipTaken(f), ...o, L: len });
  return { fr, len };
}

// ------------------------------------------------------------------ s 22–134: Telok Ayer station

function station(f: Fit) {
  f.seed(65);
  const B = f.bold;
  // Thin flat pale-grey roof on two rows of slim square posts, about 4 m apart.
  const pale: Omit<Walk, 'L'> = { W: 3.6, H: 2.95, bay: 4.2, frame: 0xb4b6b4, roof: 0x9a9c9c, under: 0xd4d4d0, rows: [-1.3, 1.3], post: 0.13, rise: 0.1, fascia: 0.2, rafter: 2.1, light: COOL, lit: 6, floor: { mat: M.paving, hex: 0x6e7072, pitch: 3 } };
  f.claim(f.strip(24, 100, L, 2.8, 13), { roof: true, what: ['furniture', 'signs'] });

  // Front run of linkway cl-7b851eb56a. Its roof reaches out over the spectators; the columns stand behind them.
  const front = walkBeside(f, 49, 4.7, 76, 4.7, L, { ...pale, W: 3.8, rows: [-1.4, 1.0] });
  // Taxi stand E39 and bus stop 03041 under the deeper roof.
  const stop = walkBeside(f, 76, 5.1, 99, 5.1, L, { ...pale, W: 4.6, rows: [-1.8, 1.4], H: 3.1, bay: 4.6, fascia: 0.26, rafter: 1.5, lit: 8 });
  // Rear run and the link between the two.
  walkBeside(f, 31, 9.6, 50, 10.6, L, { ...pale, lit: 4 });
  walkBeside(f, 50, 10.6, 98.5, 10.6, L, { ...pale, lit: 4 });
  {
    const a = f.at2(77.5, L, 7.4), b = f.at2(77.5, L, 8.8), [fr, len] = run(a, b, f.route.p(60, 0));
    walkway(f, f.pen(77, fr), { ...pale, W: 3, L: len, rows: [], lit: 0 });
    // Spur toward the RHB podium.
    const c = f.at2(31, L, 11.4), d = f.at2(29, L, 24), [fs, ls] = run(c, d, f.route.p(10, 0));
    walkway(f, f.pen(30, fs), { ...pale, W: 3.2, L: ls, lit: 3 });
    f.claim(f.ring(fs, -ls / 2, -2, ls / 2, 2), { roof: true });
  }
  // Wider light-grey path between the kerb and the linkway.
  pave(f.pen(60), beside(f, 50, 94, L, 0.3, 2.9, 3, false), M.paving, 0xa8a8a4, 0.05);

  const g = f.pen(80, stop.fr.at(0, 0.06, 0));
  // Name board on the fascia.
  g.flat(0x2a2c2e).bx(2.4, 3.12, 2.36, 6.4, 3.56, 2.42, 32);
  g.board(f.img('fascia', 0), 0.35, 0xd8d8d8).panel(2.45, 3.14, 6.35, 3.54, 2.425);
  // A few bays carry a back screen and a steel bench.
  for (const x of [-6.9, 2.3, 6.9]) { screen(g, x, -1.8, 4.3); seats(g, x, -1.2, 5, 0xa8acb0); }
  infoCase(f, g, -2.3, -1.7, f.img('info', 0), 1.0, 1.25, 0.3);
  pylon(f, g, 10.6, -0.4, Math.PI / 2);
  f.who(g.f, -7.2, -1.2, 0, 'sitphone', 0.45); f.who(g.f, 2.6, -1.2, 0, 'sit', 0.45); f.who(g.f, 7.2, -1.2, 0, 'sitphone', 0.45);
  f.who(g.f, -4.8, 0.6, -0.9, 'wait'); f.who(g.f, 0.6, 0.8, -0.6, 'phone'); f.who(g.f, 6.5, 0.3, -1.2, 'wait');
  g.in(g.f.at(4.6, 0, 0.6, -Math.PI / 2), () => {
    g.flat(0x1a1a1a).bx(-0.55, 2.3, -0.06, 0.55, 2.72, 0.06);
    g.board(f.img('arrive', 0), 0.7).panel(-0.5, 2.34, 0.5, 2.68, 0.065); g.back(-0.5, 2.34, 0.5, 2.68, -0.065);
    g.flat(0x55585a); for (const x of [-0.4, 0.4]) g.box(x, 2.72, 0, 0.03, 0.45, 0.03, 12);
  });
  put(f, 90, L, 0.8, (q) => stopPole(f, q, 0, 2.1), f.toward(L, 1.3), 0.2, true);
  litter(f, g, -9.6, 1.0); litter(f, g, 0, -1.5);
  // Tactile strip along the boarding edge.
  g.m(M.concrete, 0xc8a030).top(-10, 1.7, 10, 2.05, 0.012);
  f.tally('shelters');

  // Bicycle parking behind the linkway.
  put(f, 66, L, 7.7, (q) => bikeRack(f, q, 0, 0, 12), 0, 0.5, true);
  put(f, 90, L, 8.1, (q) => bikeRack(f, q, 0, 0, 8), 0, 0.5, true);
  f.who(front.fr.at(0, 0.06, 0), -6, 0.2, Math.PI / 2, 'phone'); f.who(front.fr.at(0, 0.06, 0), 4, -0.3, -Math.PI / 2, 'wait');

  // Edge on the left: a low bed, chevron bollards along the taxi bay, then the clipped hedge at the station.
  mouth(f, EDGE[0], 30, L);
  edgeBed(f, 30, 50, L, B ? 1.4 : 1.2, { h: 0.36, line: 'hero-hedge', scale: 1.1 }, 10, 0);
  plinth(f, 50, 94, L);
  for (const [s] of every(51, 93, 3.2, 0)) {
    const fr = f.face(s, L, 0.7);
    bollard(f, f.pen(s, fr), 0, 0); f.tally('bollards');
  }
  edgeBed(f, 94, 123, L, 1.9, { h: 0.45, line: 'hero-hedge', scale: 1.2, rows: [0.42], shrubs: ['hero-shrub', 'ixora', 'hero-shrub'], every: 1.0, tall: [1.0, 1.25], back: true }, 15, 0);
  cab(f, 125, L, 2.4, 2, 0xa4a6a2);
  plinth(f, 123, 126, L);
  bollards(f, [[127, 0.8], [128.5, 0.8], [130, 1.0], [131.5, 1.5], [132.5, 2.4]], L, 'stone');
  plinth(f, 126, 134, L);
  roadSign(f, 25, L, 1.2, 'noentry');
  roadSign(f, 45, L, 1.6, 'access'); roadSign(f, 78, L, 0.8, 'taxi');
  roadSign(f, 93, L, 0.8, 'nowalk');

  // Right side: low shrubs with grass before the towers.
  const shrubs: Bed = { h: 0.36, line: 'hero-bed', scale: B ? 0.9 : 0.8 };
  mouth(f, EDGE[0], 28, R);
  edgeBed(f, 28, 65, R, 1.4, shrubs, 12, 1.5);
  mouth(f, 65, 76, R);
  edgeBed(f, 76, 122, R, B ? 1.7 : 1.4, shrubs, 12, 1.2);
  plinth(f, 122, 131, R);
  bollards(f, [[124, 1.6], [126, 1.6], [128, 1.7], [129.5, 2.2]], R, 'chevron');
  cab(f, 39, R, 6.4); cab(f, 116, R, 3.4, 2);
  roadSign(f, 99, R, 1.8, 'nowalk'); roadSign(f, 123, R, 1.2, 0); roadSign(f, 66, R, 1.2, 4);
}

// ------------------------------------------------------------------ s 134–208: Telok Ayer to Amoy Street

function telokAyer(f: Fit) {
  f.seed(160);
  const B = f.bold, D = 1.05 + SETBACK;
  mouth(f, 134, 144, L, 'stone');
  mouth(f, 131, 144, R, 'stone');

  // Linkway cl-4eaf02febd: white soffit, round columns, grey paving, bicycles against the gable.
  const P = (s: number, d: number): V => { const [x, z] = gablePoint(s, d); return [x, f.w.ground(x, z, 4), z]; };
  const mid = 5.2, W = 3.6;
  const a = P(4.5, mid), b = P(21.5, mid); a[1] = b[1] = Math.max(a[1], b[1]);
  const [fr, len] = run(a, b, P(12, 20));
  const white: Omit<Walk, 'L'> = { W, H: 2.95, bay: 4.3, frame: 0xc4c6c4, roof: 0x9a9c9c, under: 0xe4e4de, rows: [-1.45, 1.45], round: 0.09, rise: 0.08, fascia: 0.22, rafter: 1.4, brace: true, light: COOL, lit: 7, floor: { mat: M.paving, hex: 0x6a6c70, pitch: 4, ext: 3.4 } };
  walkway(f, f.pen(160, fr), { ...white, L: len, skip: skipTaken(f) });
  // The surveyed return toward the corner of the shophouses.
  const c = P(2.6, 0.6), d = P(2.6, mid + W / 2); c[1] = d[1] = a[1];
  const [fr2, l2] = run(c, d, P(-10, 3));
  walkway(f, f.pen(155, fr2), { ...white, W: 3.8, L: l2, rows: [-1.6, 1.6], floor: { mat: M.paving, hex: 0x6a6c70, pitch: 4 }, brace: false });
  f.claim([gablePoint(-0.5, 0.3), gablePoint(22.5, 0.3), gablePoint(22.5, 8), gablePoint(-0.5, 8)], { roof: true, trees: true });

  const g = f.pen(160, fr.at(0, 0.06, 0));
  bikeRack(f, g, -1.5, -3.4, 10);
  g.m(M.concrete, 0xc8a030).top(-6, -2.6, 3, -2.5, 0.01);
  f.who(g.f, 3, 0.3, -Math.PI / 2, 'phone'); f.who(g.f, -4, -0.4, Math.PI / 2, 'wait'); f.who(g.f, 5.5, -0.2, -Math.PI / 2 + 0.4, 'talk'); f.who(g.f, 4.7, 0.1, Math.PI / 2 + 0.4, 'talk');
  put(f, 149.5, L, 8.5, (q) => { wheelie(f, q, 0, 0, 0.2); wheelie(f, q, 0.8, 0.1, -0.1); }, f.toward(L, 0.8));

  // Clipped hedge along the kerb.
  plinth(f, 144, 148, L);
  bollards(f, [[145, 0.8], [146.5, 0.7], [148, 0.7]], L, 'stone');
  pave(f.pen(160), beside(f, 146, 174, L, D - 0.1, 3.2, 3, false), M['terracotta-floor'], 0xa0604c, 0.05, 0.5);
  const hedge: Bed = { h: 0.38, line: 'hero-hedge', scale: 1.25, rows: B ? [0.42, 0.7] : [0.55] };
  edgeBed(f, 148, 174.5, L, D, hedge, 13, 0);
  // The plant block stands on the edge here; only a narrow clipped strip fits.
  edgeBed(f, 174.5, 196, L, 0.8, { h: 0.3, line: 'hedge-low', scale: 0.85 }, 11, 0);
  bollards(f, [[196.8, 0.6], [198.2, 0.6]], L, 'stone');
  plinth(f, 196, 199, L);
  mouth(f, 199, 208, L, 'stone');
  roadSign(f, 149, L, 1.9, 'oneway'); roadSign(f, 171, L, 1.9, 'buslane'); roadSign(f, 191, L, 0.9, 'nowalk1');
  roadSign(f, 199, L, 1.3, 'noentry');

  // Right: shrubs before the temple, then the clipped hedge in the island at the hotel drop-off.
  plinth(f, 144, 147, R);
  bollards(f, [[144.8, 1.6], [146.3, 1.6]], R, 'stone');
  edgeBed(f, 147, 166, R, D, { h: B ? 0.5 : 0.32, line: 'hero-bed', scale: B ? 1.0 : 0.85 }, 10, 0);
  cab(f, 161, R, 6.6);
  roadSign(f, 149, R, 2.0, 'noentry');
  const red: Bed = { h: 0.36, line: 'hero-hedge', scale: 1.15 };
  edgeBed(f, 166, 178, R, D, red, 12, 0);
  // The island widens behind the spectators toward the hotel.
  const isl: Strip = [];
  for (let i = 0; i <= 6; i++) { const s = 168 + i * 1.8, k = Math.sin((i / 6) * Math.PI); isl.push([f.at2(s, R, 3.3 + SETBACK), f.at2(s, R, 4.3 + SETBACK + 3.2 * k)]); }
  bed(f, f.pen(172), isl, { h: 0.3, shrubs: ['hero-shrub', 'hero-shrub', 'ti-plant'], every: 0.7, tall: [0.8, 1.1] });
  put(f, 176.5, R, 4.6 + SETBACK, (q) => totem(f, q, 0, 0), f.toward(R, 1.1), 0.3, true);
  f.claim(f.strip(167, 180, R, 3, 9), { keep: true });
  // Open drop-off with steel bollards; the hotel's own canopy and bollards stand behind.
  plinth(f, 178, 204, R);
  bollards(f, every(179, 203, 2, 0.6), R, 'steel');
  roadSign(f, 189, R, 1.2, 'nowalk1');
  plinth(f, 204, 208, R);
}

// ------------------------------------------------------------------ s 208–306: Telok Ayer Green

function green(f: Fit) {
  f.seed(240);
  const B = f.bold, D = 1.05 + SETBACK;
  plinth(f, 208, 211, L);
  bollards(f, [[209, 0.8], [210.4, 0.8]], L, 'stone');
  roadSign(f, 211, L, 2.0, 'noentry'); roadSign(f, 213, L, 2.0, 1);
  edgeBed(f, 211, 282, L, D, { h: B ? 0.45 : 0.28, line: 'hero-bed', scale: B ? 1.0 : 0.85, soil: 0x5a3a28 }, 18, 2);
  // Deeper planting between the trees of the green.
  for (const [a, b] of [[236, 256], [270, 281]]) bed(f, f.pen(a), beside(f, a, b, L, 5.2, 7.0, 3, false), { h: 0.2, shrubs: ['broadleaf-cluster', 'hero-shrub', 'ixora'], every: 1.4, tall: [0.7, 1.1] });
  put(f, 246, L, 4.4, (g) => bench(g, 0, 0, 1.8, 0x7a5a3a, M.timber));
  roadSign(f, 276, L, 2.0, 'hours');
  edgeBed(f, 282, 293, L, D * 0.8, { h: 0.25, line: 'hedge-low', scale: 0.9 }, 11, 0);
  roadSign(f, 291, L, 1.8, 2);
  mouth(f, 293, 306, L, 'stone');

  edgeBed(f, 208, 278, R, B ? 1.7 : 1.4, { h: B ? 0.45 : 0.3, line: 'hero-bed', scale: B ? 0.9 : 0.75 }, 14, 1.5);
  mouth(f, 278, 304, R, 'steel');
}

// ------------------------------------------------------------------ s 306–440: toward South Bridge Road

function icon(f: Fit) {
  f.seed(380);
  const B = f.bold, D = 1.05 + SETBACK;
  cab(f, 318, L, 3.6 + SETBACK, 1);
  roadSign(f, 308, L, 1.6, 3);
  plinth(f, 306, 310, L);
  edgeBed(f, 310, 340, L, D, { h: B ? 0.45 : 0.3, line: 'hero-bed', scale: B ? 1.0 : 0.85 }, 15, 1.5);

  // Dark walkway along the hotel frontage, running on to the one before No. 199.
  const dark: Omit<Walk, 'L'> = { W: 3.4, H: 3.6, bay: 5, frame: 0x4c5054, roof: 0x6a6e72, under: 0x4a4038, slats: 0x8a5a3c, rows: [1.4], post: 0.3, rise: 0.08, fascia: 0.45, light: WARM, lit: 12, floor: { mat: M.paving, hex: 0xb0aea8, pitch: 2.4 } };
  // Along the hotel frontage, then back to meet the walkway before No. 199.
  const start = f.at2(336, L, 5.6), knee = f.at2(386, L, 6.0);
  const end = f.w.gable ? lerp(f.w.gable.a, f.w.gable.b, 0.5) : sbAt(-2.4, -14, 4);
  end[1] = f.w.ground(end[0], end[2], 4);
  const road = sbAt(-20, -50, 4);
  const segs: [V, V][] = [[start, knee], [knee, end]];
  segs.forEach(([p, q], i) => {
    const y = Math.max(p[1], q[1]), [fr, len] = run([p[0], y, p[2]], [q[0], y, q[2]], i ? road : f.route.p(350, 0));
    walkway(f, f.pen(370, fr), { ...dark, L: len + 0.3, skip: skipTaken(f) });
    f.claim(f.ring(fr, -len / 2, -2.2, len / 2, 2.2), { roof: true, trees: true });
    const g = f.pen(370, fr.at(0, 0.06, 0));
    for (let x = -len / 2 + 6; x < len / 2 - 3; x += 11) f.who(g.f, x + f.rng.r(-2, 2), f.rng.r(-0.6, 0.6), f.rng.pick([Math.PI / 2, -Math.PI / 2]), f.rng.pick(['phone', 'wait', 'look']));
    if (i === 0) {
      wheelie(f, g, -len / 2 + 4, -2.3, 0.1); wheelie(f, g, -len / 2 + 4.8, -2.3, -0.15);
    }
  });
  f.claim(f.strip(330, 392, L, 0.5, 6), { keep: true });

  // Layered shrubs and young trees on the verge.
  pave(f.pen(360), beside(f, 340, 388, L, D - 0.1, 4.4, 3, false), M['terracotta-floor'], 0xa0604c, 0.05, 0.45);
  const verge: Bed = { h: 0.36, line: 'hero-bed', scale: B ? 1.05 : 0.95 };
  edgeBed(f, 340, 372, L, D, verge, 16, 0);
  edgeBed(f, 372, EDGE[1], L, D + 0.6, { ...verge, scale: 1.15 }, 10, 0);
  // Clear of the direction board at s 370.
  for (const s of [344, 354, 378, 389]) {
    const p = f.edge(s, L, D - 0.45, 0.3);
    if (!f.w.taken(p[0], p[2], 1.0) && !f.w.board(p[0], p[2], 4)) { f.grow('young-street-tree', p, 5.5 + f.rng.r(0, 1.2), 3.0); f.tally('trees'); }
  }
  // Beyond s 390 the verge runs on between the crowd and the walkway.
  const far: Strip = [];
  for (let d = -48; d <= -16; d += 4) { const p = sbAt(-7.8, d, 4.15), q = sbAt(-6.5, d, 4.15); if (f.w.clear(p[0], p[2]) > 3.0) far.push([p, q]); }
  if (far.length > 2) {
    mass(f, f.pen(410), far, 0, 1, 0, 0.8, 1);
    rail(f.pen(410), far.map((s) => s[0]), 0x2c4a36, 1.0, { bars: 0.3, mid: 0.2, step: 2.5 });
  }
  roadSign(f, 389, L, D + 1.0, 'nowalk1');

  // Right: low shrubs under the remaining trees before 18 Cross.
  plinth(f, 304, 308, R);
  edgeBed(f, 308, 350, R, D, { h: B ? 0.45 : 0.3, line: 'hero-bed', scale: B ? 0.95 : 0.8 }, 14, 1.5);
  edgeBed(f, 350, EDGE[1], R, Math.min(D, 1.4), { h: B ? 0.45 : 0.3, line: 'hero-hedge', scale: 1.1 }, 14, 1.5);
  cab(f, 318, R, 6.2);
  roadSign(f, 345, R, 1.9, 'taxionly'); roadSign(f, 386, R, 1.8, 'taxi');
}

export function layout(f: Fit) {
  station(f); telokAyer(f); green(f); icon(f);
}
