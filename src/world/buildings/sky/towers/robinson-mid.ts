// The two towers on the south-east side of Robinson Road between McCallum Street and the Ogilvy Centre:
// Robinson Point after its 2026 refit and the shaft of 61 Robinson over its modelled podium.
import type { FacadeSpec } from '../../core/facade';
import { Rng, orient, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Part, Vec2 } from '../../core/types';
import { glazing } from '../../kits/concrete/character';
import { calmContext } from '../../kits/concrete/night';
import { POST, Pen, S, TH, TV, ringIn } from '../../kits/concrete/sites/pen';
import { facet, facetV } from '../../kits/concrete/sites/relief';
import type { Tone } from '../../kits/concrete/sites/relief';
import { bed, tuft } from '../../kits/glass/planting';
import type { RoomId } from '../../rooms/catalog';
import { tower } from '../api';

const POINT = 'w47345018', POINT_BASE = 'w47345018.base', POINT_SHAFT = 'w172915351', R61 = 'w47345026';

const TUNE = {
  // Robinson Point
  pGlass: '#5c7c9a', pF0: 0.34, pDim: 0.25, pLit: 0.2, pFrame: '#7a8c9c', pSlab: '#8a9aa8', pCol: '#b8bcc0', pGlow: 0.1,
  pRib: '#a09480', pRibGlow: 0.06, pWash: 0.32, pPitch: 1.25, pContrast: 0.7, pWood: '#8a6a4c', pWoodGlow: 0.35,
  // 61 Robinson
  rStone: '#a89c8c', rTrim: '#b8ac9a', rGlow: 0.07, rGlass: '#4a5a68', rF0: 0.2, rLit: 0.22, rSpan: '#5a544c', rWash: 0.7, rCrown: 0.45,
};

const roof = S('concrete', '#74746f', 'concrete');
const leaf = S('foliage', '#46602e', 'foliage', { glow: 0.04 });

function strip(P: Pen, f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d: number, vBase: number, off = 0, lo = 1, hi = lo) {
  const w = s1 - s0; if (w < 0.05 || h1 - h0 < 0.05) return;
  const k = (Math.max(1, Math.round(w / bay)) * bay) / w;
  P.g.facade(slot); P.g.rect(f, s0, h0, s1, h1, d, [off * bay - s0 * k, -vBase, k], lo, hi);
}

/** Wall rectangle with its own night glow at the foot and head. */
function lit(P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, g0: number, g1: number, a0 = 1, a1 = a0) {
  const g = P.g, A = at(f, s0, 0, d), B = at(f, s1, 0, d);
  g.glow(g0);
  const i = g.vtx(A[0], f.y + h0, A[2], f.nx, 0, f.nz, s0, h0, a0);
  g.vtx(B[0], f.y + h0, B[2], f.nx, 0, f.nz, s1, h0, a0);
  g.glow(g1);
  g.vtx(B[0], f.y + h1, B[2], f.nx, 0, f.nz, s1, h1, a1);
  g.vtx(A[0], f.y + h1, A[2], f.nx, 0, f.nz, s0, h1, a1);
  g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
}

/** Planting along the edge of a terrace. */
function hedge(P: Pen, f: Frame, s0: number, s1: number, h: number, d: number, rng: Rng, size = 0.7) {
  if (P.near) { bed(P.g, f, s0, s1, h, d, rng, size, 5); return; }
  P.use(leaf);
  if (P.far) { P.rect(f, s0, h, s1, h + size * 1.3, d + 0.3); return; }
  P.trim(f, s0, h, d - size * 0.5, s1, h + size * 1.2, d + size * 0.5, TV | F_TOP);
}

// ---------------------------------------------------------------- Robinson Point

// s runs south-west along Robinson Road from the north corner of the plot; d points to the road
const pointFrame = (y: number) => frameBetween([-387.2, 351.3], [-409.4, 386.4], y);
const PL = 41.3, PD = 32.8, LOBBY = 5.2, PODIUM = 16.5;
const T0 = 6.5, T1 = 34.5, D0 = -3, D1 = -27, FL = 3.9;

/** Podium: a glazed lobby under a tall screen of close pale ribs, washed with warm light from below. */
function pointPodium(P: Pen) {
  const g = P.g, f = pointFrame(P.y), T = TUNE, rng = new Rng(39);
  const front = P.sub(f, [0, 0], [PL, 0]), rear = P.sub(f, [PL, -PD], [0, -PD]);
  const body = ringIn(f, 0, -PD, PL, 0);
  P.use(roof); g.cap(body, P.y + PODIUM - 0.6);
  P.use(S('concrete', '#8a8884', 'concrete'));
  for (const w of [P.sub(f, [0, -PD], [0, 0]), P.sub(f, [PL, 0], [PL, -PD])]) P.rect(w, 0, -3, w.len, PODIUM);
  const edge = S('paint', '#5e6266', 'panel', { glow: 0.05 }), rib = S('paint', T.pRib, 'panel', { glow: T.pRibGlow });
  const rooms: RoomId[] = ['lobby-cream', 'lobby-concierge', 'lobby-gates', 'lobby-concierge', 'lobby-cream'];

  for (const w of [front, rear]) {
    const L = w.len, main = w === front, H0 = LOBBY + 0.4, H1 = PODIUM - 0.4, E = 0.6;
    if (P.far) {
      P.use(S('paint', '#3a3e42', 'paint')); P.rect(w, 0, -3, L, LOBBY);
      P.use(rib); lit(P, w, 0, LOBBY, L, PODIUM, 0, T.pWash * 0.6, T.pRibGlow);
      continue;
    }
    // lobby
    const rec = main ? -2.4 : -1;
    P.use(S('paving', '#8a8680', 'paving')); P.floor(w, 0, rec, L, 0, 0.12);
    P.use(edge); P.rect(w, 0, -3, L, 0.12);
    P.use(S('paint', '#a8a090', 'paint', { glow: 0.25 })); P.ceil(w, 0, rec, L, 0, LOBBY);
    const n = 5, bw = L / n;
    for (let i = 0; i < n; i++) {
      const a = i * bw;
      P.room(w, rooms[i], a, 0.12, a + bw, LOBBY, rec, 40 + i * 7 + (main ? 0 : 3), { grade: { tint: '#ffd8a8', day: 1.4, night: main ? 0.16 : 0.08 }, warm: 0.7, reflect: 0.7 });
      P.frame(w, a, 0.12, a + bw, LOBBY, rec, '#3a3c3e', 2);
    }
    P.use(S('paint', '#8e9092', 'panel', { glow: 0.08 }));
    for (let i = 0; i <= n; i++) { const x = Math.min(L - 0.4, Math.max(0.4, i * bw)); P.box(w, x - 0.4, 0, -0.9, x + 0.4, LOBBY, -0.1, POST); }
    if (main) P.lamps(w, 1, L - 1, -1.4, LOBBY, 3, '#ffe0b8', 1.4);

    // frame of the screen
    P.use(edge);
    P.trim(w, 0, LOBBY, -0.6, L, H0, 0.12, TH);
    P.trim(w, 0, H1, -0.6, L, PODIUM + 0.3, 0.12, TH | F_TOP);
    P.trim(w, 0, H0, -0.6, E, H1, 0.12, TV); P.trim(w, L - E, H0, -0.6, L, H1, 0.12, TV);
    // fluted screen: shallow rounded flutes, each washed from its foot and head and shaded across its girth
    const wash = main ? T.pWash : T.pWash * 0.5, m = Math.round((L - 2 * E) / (P.near ? T.pPitch : T.pPitch * 1.6)), st = (L - 2 * E) / m;
    const seg = P.near ? 4 : 3, H = H1 - H0;
    const rows: [number, number][] = P.near ? [[0, 1], [0.1, 0.72], [0.32, 0.42], [0.7, 0.36], [0.92, 0.6], [1, 0.85]] : [[0, 0.95], [0.35, 0.42], [1, 0.7]];
    const node = (i: number, j: number): [Vec2, number] => {
      const u = j / seg, a = Math.PI * u, bulge = Math.sin(a);
      return [[E + (i + u) * st, -0.3 + 0.16 * bulge], T.pContrast + (1.04 - T.pContrast) * bulge ** 0.6 + 0.04 * Math.cos(a)];
    };
    P.use(S('paint', T.pRib, 'none'));
    for (let i = 0; i < m; i++) for (let j = 0; j < seg; j++) {
      const [a, ka] = node(i, j), [b, kb] = node(i, j + 1);
      const tone = (k: number, r: number): Tone => [k * (0.9 + 0.12 * r), T.pRibGlow + wash * r * k ** 2.5];
      for (let r = 0; r + 1 < rows.length; r++) {
        const [y0, l0] = rows[r], [y1, l1] = rows[r + 1];
        facet(P, w, a, b, H0 + y0 * H, H0 + y1 * H, T.pRib, [tone(ka, l0), tone(kb, l0), tone(kb, l1), tone(ka, l1)]);
      }
    }
    if (main) {
      // monogram and name fixed across the ribs
      const c = L / 2;
      P.letters(w, c, H0 + 4.2, 2.6, 2.2, 0.05, 'R', '#3a3a3a', 'serif', 0);
      P.letters(w, c, H0 + 2.4, 7, 0.75, 0.05, 'ROBINSON POINT', '#3a3a3a', 'sans', 0);
    }
    // planting on the deck
    hedge(P, w, 1.5, L - 1.5, PODIUM - 0.6, -1.6, rng, 0.9);
  }
}

/** Blue-grey glass slab with two double-height sky gardens wrapping its north corner and an open framed roof. */
function pointShaft(P: Pen) {
  const g = P.g, f = pointFrame(P.y), T = TUNE, rng = new Rng(390);
  const Y = (i: number) => PODIUM - 0.6 + i * FL, BASE = Y(0), TOP = Y(14), CROWN = Y(16), bay = 1.5;
  const spec: Partial<FacadeSpec> = { pattern: 'mullion', mat: 'metal', wall: '#34404c', trim: '#34404c', ...glazing(T.pGlass, T.pF0, true), frame: T.pFrame, frameW: 0.8, bay, floor: FL, win: [0.97, 0.86], sill: 0.07, recess: 0.05, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0.05, interior: 'office', lit: T.pLit, emit: 0.6, warm: 0.45, nightLayout: 'clustered', neighbours: 0.5, duskDim: T.pDim, gradient: 0.3, wobble: 0.2, grime: 0.3, wear: 0.08, panelVar: 0.25, seed: 39 };
  const glass = P.spec(spec), slotG = P.spec({ ...spec, ...glazing('#2c3844', 0.14, true), frame: '#2c343c', lit: 0.1, duskDim: 0.6, gradient: 0 });
  const inner = P.spec({ ...spec, ...glazing('#4a4a48', 0.12, true), frame: '#3a3632', lit: 0.4, emit: 0.7, warm: 0.8, duskDim: 0.6, gradient: 0 });
  const col = S('paint', T.pCol, 'panel', { glow: T.pGlow }), slab = S('paint', T.pSlab, 'paint', { glow: T.pGlow * 0.8 });
  const wood = S('timber', T.pWood, 'timber', { glow: T.pWoodGlow });

  // faces, each running left to right seen from outside; the north corner is at the start of `front` and the end of `ne`
  const front = P.sub(f, [T0, D0], [T1, D0]), sw = P.sub(f, [T1, D0], [T1, D1]), rear = P.sub(f, [T1, D1], [T0, D1]), ne = P.sub(f, [T0, D1], [T0, D0]);
  const GW = 15, GD = 9, DEEP = 4.5; // gardens reach GW along the front and GD along the north-east face
  const gardens = [4, 9];

  /** Curtain wall with a pale line at every slab. */
  const wall = (w: Frame, s0: number, s1: number, i0: number, i1: number, off: number, d = 0) => {
    strip(P, w, glass, bay, s0, Y(i0), s1, Y(i1), d, BASE, off);
    if (P.far) return;
    P.use(slab);
    for (let i = i0; i <= i1; i++) P.trim(w, s0, Y(i) - 0.1, d, s1, Y(i) + 0.14, d + 0.08, P.near ? TH : F_FRONT);
  };

  // plain faces: a recessed dark slot splits off a narrower strip that carries the monogram
  const plain = (w: Frame, off: number, cut: number, top: number) => {
    const L = w.len, a = cut, b = cut + 1.6;
    if (P.far) { wall(w, 0, L, 0, top, off); return; }
    wall(w, 0, a, 0, top, off); wall(w, b, L, 0, top, off + 9);
    slot(w, a, b, Y(top));
  };
  const slot = (w: Frame, a: number, b: number, top: number) => {
    strip(P, w, slotG, 1.6, a, BASE, b, top, -1.2, BASE, 3, 0.8, 0.8);
    P.use(S('paint', '#4a545e', 'panel', { glow: 0.05 }));
    P.quad(w, [a, BASE, 0], [a, BASE, -1.2], [a, top, -1.2], [a, top, 0], [0.9, 0.6, 0.6, 0.9]);
    P.quad(w, [b, BASE, -1.2], [b, BASE, 0], [b, top, 0], [b, top, -1.2], [0.6, 0.9, 0.9, 0.6]);
  };

  // front and north-east faces around the gardens
  const cut = front.len - 8;
  const spans: [number, number][] = [[0, gardens[0]], [gardens[0] + 2, gardens[1]], [gardens[1] + 2, 14]];
  for (const [i0, i1] of spans) { wall(front, 0, cut, i0, i1, 0); wall(ne, 0, ne.len, i0, i1, 5); }
  for (const i of gardens) { wall(front, GW, cut, i, i + 2, 10); wall(ne, 0, ne.len - GD, i, i + 2, 5); }
  if (P.far) wall(front, cut, front.len, 0, 16, 14);
  else { wall(front, cut + 1.6, front.len, 0, 16, 14); slot(front, cut, cut + 1.6, CROWN); }
  plain(sw, 7, sw.len - 8, 16); plain(rear, 3, 6.4, 16);

  // sky gardens
  for (const i of gardens) {
    const h0 = Y(i), h1 = Y(i + 2);
    // L-shaped recess: DEEP behind the front, and a shallower return along the north-east face
    const s1 = T0 + GW, d1 = D0 - DEEP, s2 = T0 + 3.5, d2 = D0 - GD;
    const backA = P.sub(f, [s2, d1], [s1, d1]), backB = P.sub(f, [s2, d2], [s2, d1]);
    strip(P, backA, inner, bay, 0, h0, backA.len, h1, 0, h0, i, 0.85, 0.6);
    strip(P, backB, inner, bay, 0, h0, backB.len, h1, 0, h0, i + 4, 0.85, 0.6);
    P.use(wood);
    P.quad(f, [s1, h0, d1], [s1, h0, D0], [s1, h1, D0], [s1, h1, d1], [0.7, 1, 1, 0.7]);
    P.quad(f, [T0, h0, d2], [s2, h0, d2], [s2, h1, d2], [T0, h1, d2], [1, 0.7, 0.7, 1]);
    P.ceil(f, T0, d1, s1, D0, h1 - 0.3, 0.8, 1); P.ceil(f, T0, d2, s2, d1, h1 - 0.3, 0.8, 1);
    P.use(roof); P.floor(f, T0, d1, s1, D0, h0 + 0.1); P.floor(f, T0, d2, s2, d1, h0 + 0.1);
    // slab edges and columns
    P.use(col);
    for (const y of [h0 - 0.2, h1 - 0.5]) {
      P.trim(front, -0.1, y, -0.5, GW, y + 0.6, 0.1, TH | F_LEFT);
      P.trim(ne, ne.len - GD, y, -0.5, ne.len + 0.1, y + 0.6, 0.1, TH | F_RIGHT);
    }
    for (const [s, d] of [[T0 + 0.5, D0 - 0.5], [T0 + 7.5, D0 - 0.5], [T0 + 0.5, D0 - 5]]) P.g.box(f, s - 0.4, h0, d - 0.4, s + 0.4, h1 - 0.3, d + 0.4, POST, 0.9);
    hedge(P, front, 1.2, GW - 0.5, h0 + 0.2, -1.2, rng, 0.8);
    hedge(P, ne, ne.len - GD + 0.5, ne.len - 1.2, h0 + 0.2, -1.2, rng, 0.8);
    if (!P.far) {
      P.lamps(front, 2, GW - 1, -2.5, h1 - 0.3, 3, '#ffd8a8', 1.6);
      P.use(S('glass', '#6a7c88')); P.rect(front, 0, h0 + 0.4, GW, h0 + 1.3, -0.1); P.rect(ne, ne.len - GD, h0 + 0.4, ne.len, h0 + 1.3, -0.1);
    }
  }

  // roof terrace set back under an open frame
  const R0 = T0 + 5, R1 = T0 + cut, RD = D0 - 6;
  P.use(roof); g.cap(ringIn(f, T0, D1, T1, D0), P.y + TOP);
  const ra = P.sub(f, [R0, RD], [R1, RD]), rb = P.sub(f, [R0, D1], [R0, RD]);
  strip(P, ra, inner, bay, 0, TOP, ra.len, CROWN - 0.6, 0, TOP, 2, 0.9, 0.7);
  strip(P, rb, inner, bay, 0, TOP, rb.len, CROWN - 0.6, 0, TOP, 6, 0.9, 0.7);
  P.use(wood);
  P.quad(f, [R1, TOP, RD], [R1, TOP, D0], [R1, CROWN, D0], [R1, CROWN, RD], [0.7, 1, 1, 0.7]);
  P.quad(f, [T0, TOP, D1], [R0, TOP, D1], [R0, CROWN, D1], [T0, CROWN, D1], [1, 0.7, 0.7, 1]);
  P.use(roof); g.cap(ringIn(f, R0, D1, T1, RD), P.y + CROWN); g.cap(ringIn(f, R1, RD, T1, D0), P.y + CROWN);
  P.use(S('paint', '#8a8478', 'paint', { glow: T.pWoodGlow * 0.6 }));
  P.ceil(f, T0, RD, R1, D0, CROWN - 0.6, 0.8, 1); P.ceil(f, T0, D1, R0, RD, CROWN - 0.6, 0.8, 1);
  P.use(roof); P.floor(f, T0, RD, R1, D0, CROWN); P.floor(f, T0, D1, R0, RD, CROWN);
  P.use(col);
  for (const y of [TOP - 0.2, CROWN - 0.8]) {
    P.trim(front, -0.1, y, -0.6, cut, y + 0.8, 0.1, TH | F_LEFT);
    P.trim(ne, 0, y, -0.6, ne.len + 0.1, y + 0.8, 0.1, TH | F_RIGHT);
  }
  for (const [s, d] of [[T0 + 0.5, D0 - 0.5], [T0 + 10, D0 - 0.5], [T0 + 0.5, D0 - 12]]) g.box(f, s - 0.4, TOP, d - 0.4, s + 0.4, CROWN - 0.6, d + 0.4, POST, 0.9);
  hedge(P, front, 1.2, cut - 0.5, TOP + 0.3, -1.2, rng, 1);
  hedge(P, ne, 1, ne.len - 1.2, TOP + 0.3, -1.2, rng, 1);
  if (P.near) for (const s of [T0 + 5, T0 + 14]) { const q = at(f, s, TOP, D0 - 3.5); g.surf('timber', '#4a3e34'); g.cyl(q[0], q[1], q[2], 0.15, 3, 5); tuft(g, q[0], q[1] + 2.6, q[2], 1.8, 1.6, rng, 6); }

  // monogram near the head of the narrow strip
  if (!P.far) {
    const c = (cut + 1.6 + front.len) / 2;
    g.sign(front, c - 1.6, CROWN - 6, c + 1.6, CROWN - 2.4, 0.25, { text: 'R', fg: '#dfe8f0', face: 'serif', cutout: true, glow: 1.4, far: true });
    const c2 = sw.len - 3.2;
    g.sign(sw, c2 - 1.6, CROWN - 6, c2 + 1.6, CROWN - 2.4, 0.25, { text: 'R', fg: '#dfe8f0', face: 'serif', cutout: true, glow: 1.4, far: true });
  }
}

// ---------------------------------------------------------------- 61 Robinson

/** Stone shaft of paired piers and tall two-light bays, tied by cornices and stepping in toward the crown. */
function r61Shaft(P: Pen, parts: Part[]) {
  const g = P.g, T = TUNE;
  const tiers = parts.slice().sort((a, b) => a.base - b.base);
  const stone = (k = 1) => P.use(S('granite', shadeHex(T.rStone, k), 'limestone', { glow: T.rGlow }));
  const trim = S('granite', T.rTrim, 'limestone', { glow: T.rGlow });
  const span = S('paint', T.rSpan, 'panel', { glow: T.rGlow * 0.7 });
  const spec = (floor: number, o: Partial<FacadeSpec> = {}) => P.spec({ pattern: 'grid', mat: 'metal', wall: T.rSpan, trim: T.rSpan, frame: '#8a8478', frameW: 1.2, ...glazing(T.rGlass, T.rF0, true), bay: 1.3, floor, win: [0.96, 0.8], sill: 0.2, recess: 0.08, split: [1, 2], glassSpandrel: false, interior: 'office', lit: T.rLit, emit: 0.65, warm: 0.55, blinds: 0.15, duskDim: 0.4, neighbours: 0.4, wobble: 0.2, panelVar: 0.3, seed: 61, ...o });

  tiers.forEach((part, t) => {
    const last = t === tiers.length - 1, h0 = part.base, h1 = last ? part.top - 3.5 : part.top;
    const n = Math.max(1, Math.round((h1 - h0 - 1) / 3.9)), F = (h1 - h0 - 1.2) / n, top = h0 + n * F;
    const slot = P.far
      ? spec(F, { pattern: 'vertical', mat: 'stone', wall: T.rStone, trim: T.rStone, bay: 4.2, win: [0.6, 0.82], sill: 0.18, split: [2, 1] })
      : spec(F);
    P.use(roof); g.cap(part.poly, P.y + h1);
    for (const e of part.edges) {
      const w = frameOf(e, P.y), L = w.len;
      if (P.far) { strip(P, w, slot, 4.2, 0, h0, L, h1, 0, h0, e.i * 3); continue; }
      // faces turned away from the road take a slightly deeper tone
      const k = 0.9 + 0.1 * Math.max(0, -(w.nx * 0.85 + w.nz * 0.53));
      const bays = Math.max(1, Math.round(L / 4.4)), bw = L / bays, pw = Math.min(1.5, bw * 0.34), rec = -0.7;
      // piers; every second one on the faces seen from the road is grazed with warm light from its foot
      const seen = w.nx * 0.85 + w.nz * 0.53 < 0.3;
      for (let i = 0; i <= bays; i++) {
        const a = Math.max(0, i * bw - pw / 2), b = Math.min(L, i * bw + pw / 2);
        stone(k); P.trim(w, a, h0, rec, b, top, 0, F_FRONT | (i > 0 ? F_LEFT : 0) | (i < bays ? F_RIGHT : 0), 0.65);
        if (!seen || i % 2 || i === 0 || i === bays) continue;
        const reach = Math.min(top - h0, 4 * F), c = shadeHex(T.rStone, k * 1.05);
        facetV(P, w, [a + 0.15, 0.03], [b - 0.15, 0.03], h0, h0 + reach, c, [1.1, T.rWash], [1, 0.2]);
        facetV(P, w, [a + 0.15, 0.03], [b - 0.15, 0.03], h0 + reach, top, c, [1, 0.2], [1, 0.24]);
      }
      for (let i = 0; i < bays; i++) {
        const a = i * bw + pw / 2, b = (i + 1) * bw - pw / 2, c = (a + b) / 2;
        strip(P, w, slot, (b - a) / 2, a, h0, b, top, rec, h0, e.i * 4 + i * 2, 0.9, 0.9);
        // slim mullion splitting each bay into two lights
        stone(k * 1.04); P.trim(w, c - 0.14, h0, rec, c + 0.14, top, rec + 0.3, P.near ? TV : F_FRONT);
        P.use(span);
        for (let j = 0; j < n; j++) { const y = h0 + j * F; P.trim(w, a, y, rec, b, y + F * 0.2, rec + 0.12, P.near ? TH : F_FRONT); }
        P.use(S('granite', shadeHex(T.rStone, k * 0.85), 'limestone', { glow: T.rGlow }));
        P.ceil(w, a, rec, b, 0, top);
      }
      // cornices every few floors
      P.use(trim);
      for (let j = 4; j < n - 2; j += 4) { const y = h0 + j * F; P.trim(w, -0.1, y - 0.1, -0.3, L + 0.1, y + 0.35, 0.25, TH); }
      stone(k); P.rect(w, 0, top, L, h1);
    }
    P.use(last ? S('granite', T.rTrim, 'limestone', { glow: T.rCrown }) : trim);
    if (P.far) g.walls(part.poly, P.y + h1, P.y + h1 + 0.8);
    else g.sweep(part.poly, P.y + h1 - 1.2, [[0, 0], [0.25, 0.15], [0.25, 0.5], [0.5, 0.7], [0.5, 1.1], [0.15, 1.2], [0.15, 2.0], [-0.3, 2.0], [-0.3, 1.2]]);
    if (last) {
      // low hipped cap behind the parapet
      const cx = part.poly.reduce((s, q) => s + q[0], 0) / part.poly.length, cz = part.poly.reduce((s, q) => s + q[1], 0) / part.poly.length;
      const shrink = (k: number) => orient(part.poly.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k] as Vec2));
      P.use(S('granite', T.rStone, 'limestone', { glow: T.rCrown })); g.walls(shrink(0.8), P.y + h1, P.y + h1 + 1.5);
      P.use(S('paint', '#8a8074', 'none', { glow: T.rCrown * 0.8 })); g.loft(shrink(0.8), P.y + h1 + 1.5, shrink(0.3), P.y + part.top + 1);
      g.cap(shrink(0.3), P.y + part.top + 1);
    }
  });
}

function keep(ctx: BuildCtx, base: () => void, parts: Part[]) {
  const all = ctx.parts, add = ctx.addRoof;
  ctx.parts = parts; ctx.addRoof = () => {};
  try { base(); } finally { ctx.parts = all; ctx.addRoof = add; }
}

export default tower({
  ids: [POINT, R61],
  build(ctx, base) {
    if (ctx.parts.some((q) => q !== ctx.b.parts[q.index]) || ctx.b.override?.mass) { base(); return; }
    if (ctx.b.id === POINT) {
      const pod = ctx.parts.find((q) => q.id === POINT_BASE), shaft = ctx.parts.find((q) => q.id === POINT_SHAFT);
      if (!pod && !shaft) { base(); return; }
      ctx.hostFrom = undefined;
      const c = calmContext(ctx);
      if (pod) pointPodium(new Pen(c, pod, 0.15));
      if (shaft) pointShaft(new Pen(c, shaft, 0.1));
      return;
    }
    const ground = ctx.parts.filter((q) => q.onGround), up = ctx.parts.filter((q) => !q.onGround);
    if (ground.length) keep(ctx, base, ground);
    if (up.length) r61Shaft(new Pen(calmContext(ctx), up[0], 0.2), up);
  },
});
