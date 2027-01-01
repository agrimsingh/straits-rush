// 8–30 Smith Street, Chinatown: twelve shophouses on the north side of the street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { HeroRoom } from '../../api';
import { balustrade, cornice, downpipe, louvreTex, pilaster, rise, room, valance, window_ } from './facade';
import type { Win } from './facade';
import { shopfront, WALK } from './ground';
import { glow } from './kit';
import { lookTile } from './rooms';
import { ALL, BRICK, CLAY_TILE, CLAY_TILE_DARK, CORRUGATED, DEPTH, hash, joinery, lamp, lime, M, mixHex, mute, NIGHT, paint, Pen, plaster, ROW, S, shadeHex, TERRACOTTA } from './kit';
import type { HeroSurface, Vec2 } from './kit';
import { acUnit, blade, plant } from './props';
import { redSpots, top, UNITS } from './units';
import type { Storey, Unit } from './units';

const IDS = ['w172769614', 'w172768626', 'w172768667', 'w172768713', 'w172768752', 'w172768778', 'w172768832', 'w172768899', 'w172768994', 'w172769051', 'w172769106', 'w172769164'];

const span = (u: Unit) => u.span ?? 11;
const ridge = (u: Unit) => top(u) + (span(u) / 2) * u.pitch;
const rearCol = (u: Unit) => mixHex(u.wall, '#b8b4aa', 0.6);
const sideCol = (u: Unit) => (u.no === 30 ? '#8e9092' : u.no === 8 ? u.wall : mixHex(u.wall, '#c8c4ba', 0.5));

/** Uppermost floors of three-storey units are homes; the floor below may belong to the tenant. */
const roomOf = (u: Unit, f: number): HeroRoom => (f > 0 && u.no !== 24 ? 'home' : u.room ?? 'home');

/** Window cuts of a storey, relative to its floor. */
export function holesOf(W: number, s: Storey) {
  const mg = s.margin ?? 0.7, pitch = (W - 2 * mg) / s.n;
  return Array.from({ length: s.n }, (_, i) => { const c = mg + (i + 0.5) * pitch; return [c - s.ww / 2, s.sill, c + s.ww / 2, s.sill + s.wh]; });
}
/** Inputs of the baked first-floor wall tile of each unit (see tex.py). */
export const wallLayout = () => UNITS.map((u) => {
  const W = u.s1 - u.s0, s = u.storeys[0], holes = holesOf(W, s).map((o) => [o[0], o[1], o[2], o[3] + rise(s.win, s.ww)]);
  if (s.balcony) return { name: `w${u.no}`, w: W - 0.9, h: s.h - 0.55, holes: holes.map((o) => [o[0] - 0.45, o[1] - 0.2, o[2] - 0.45, o[3] - 0.2]), amb: 0.25, wash: 0.5 };
  if (u.no <= 10) return { name: `w${u.no}`, w: W, h: s.h, holes, spots: redSpots(W).map((x) => [x, 0.4]), amb: 0.06, wash: 0.06, ppm: 48 };
  return { name: `w${u.no}`, w: W, h: s.h, holes, amb: 0.3, wash: 0.5, age: u.no === 26 ? 1.8 : u.no === 12 ? 1.5 : 1.0 };
});
const wallTile = (u: Unit, g = u.wash ?? 0.22): HeroSurface => ({ mat: 'plaster', tint: mute(u.wall), sculpt: `w${u.no}`, wear: 0.2, age: 0.5, glow: g, glowColor: u.no <= 10 ? '#ffb070' : '#ffd8b0' });

function upper(k: Pen, u: Unit) {
  const W = k.w, wall = lime(u.wall, 0.25 + hash(u.no, 1) * 0.15, 0.55);
  let y = u.gf;
  u.storeys.forEach((s, f) => {
    k.fill = u.no <= 10 ? 0.03 : f ? 0.025 : 0.04;
    const bal = s.balcony, d = bal ? -bal.depth : 0;
    const holes = holesOf(W, s).map((o) => [o[0], o[1] + y, o[2], o[3] + y]);
    const ry = rise(s.win, s.ww);
    const cuts = holes.map((o) => [o[0], o[1], o[2], o[3] + ry]);
    k.use(wall);
    if (bal) {
      const a = 0.45, b = W - 0.45, fl = y + 0.2, ce = y + s.h - 0.35;
      k.wall(0, y, W, y + s.h, [[a, fl, b, ce]]);
      k.reveal(a, fl, b, ce, d, 0);
      if (u.storeys[0].balcony) { k.use(wallTile(u, f ? 0.15 : 0.5)); k.wall(a, fl, b, ce, cuts, d, true); } else k.wall(a, fl, b, ce, cuts, d);
      k.use(TERRACOTTA); k.flat(a, b, d, 0, fl + 0.01);
      balustrade(k, a, b, fl, -0.15, bal.rail, bal.bal, bal.kind);
      k.use(plaster(bal.rail)); for (const x of [a + 0.1, W / 2, b - 0.1]) k.box(x - 0.12, fl, -0.27, x + 0.12, fl + 1.05, -0.03, 31);
      if (bal.fret) valance(k, a, b, ce, -0.1, bal.fret);
      if (f === 0) plant(k, a + 0.6, fl, d + 0.5, 1.0);
    } else if (f === 0) { k.use(wallTile(u)); k.wall(0, y, W, y + s.h, cuts, 0, true); }
    else k.wall(0, y, W, y + s.h, cuts);
    holes.forEach((o, i) => {
      const seed = u.no * 31 + f * 7 + i, lit = s.lit?.[i] ?? 0;
      let w = s.win;
      // vary the swing leaf by leaf; lit rooms keep their shutters open
      if (w.kind === 'shutter') {
        const [p, q] = Array.isArray(w.open) ? w.open : [w.open ?? 0, w.open ?? 0];
        const j = (v: number, n: number) => (v > 0 ? v + (hash(seed, n) - 0.5) * 0.5 : lit > 0 ? 1.2 + hash(seed, n) * 0.3 : 0);
        // the leaf nearer approaching drivers folds back so a lit room shows
        w = { ...w, open: [j(p, 1), lit > 0 && w.deep && !bal ? 2.0 + hash(seed, 2) * 0.4 : j(q, 2)] };
      }
      window_(k, o[0], o[1], o[2], o[3], w, wall, room(u.no * 31 + f * 7, lit, roomOf(u, f), (u.kelvin ?? 2900) + f * 400 + Math.round(hash(seed, 8) * 300)), d);
    });
    if (u.pil) { pilaster(k, 0.25, y, y + s.h - 0.3, 0.42, u.pil, u.pilCol ?? u.trim, u.capCol ?? u.trim); pilaster(k, W - 0.25, y, y + s.h - 0.3, 0.42, u.pil, u.pilCol ?? u.trim, u.capCol ?? u.trim); }
    if (u.band && f < u.storeys.length - 1) cornice(k, 0.02, W - 0.02, y + s.h + 0.1, u.band, u.bandCol ?? u.trim);
    y += s.h;
  });
  k.fill = u.no <= 10 ? 0.03 : 0.04; u.upper?.(k, u); k.fill = 0;
  // a soft wash on a few facades so the ornament reads at dusk
  if ([20, 18, 22, 24, 28].includes(u.no)) k.light(W / 2, u.gf + 0.8, 2.2, '#ffd0a0', 0.3, 9, { dir: [0, 1, -0.6], cone: 0.8, spill: false });
}

function crown(k: Pen, u: Unit) {
  const W = k.w, t = top(u);
  if (u.band === 'heavy' || u.band === 'layered' || u.band === 'step' || u.band === 'dentil') cornice(k, 0.02, W - 0.02, t - 0.1, 'step', u.trim);
  if (u.pipe) downpipe(k, u.pipeAt ?? 0.3, t - u.eave * u.pitch, u.eave, u.gf + 0.4, u.pipe, 0.2);
}

/** Pitched clay roof over the front block. Each slope starts on its eave so tile courses run level. */
function roof(k: Pen, u: Unit, i: number) {
  const W = k.w, t = top(u), sp = span(u), r = ridge(u), e = u.eave, te = t - e * u.pitch;
  const base = i % 3 === 1 ? CLAY_TILE_DARK : CLAY_TILE, tile: HeroSurface = { ...base, tint: mixHex(base.tint!, '#7e6a5e', Math.round(hash(i, 5) * 3) / 10) };
  const s0 = 0.12, s1 = W - 0.12;
  k.use(tile);
  k.m.quad(k.p(s0, te, e), k.p(s1, te, e), k.p(s1, r, -sp / 2), k.p(s0, r, -sp / 2), [u.s0, 0]);
  k.m.quad(k.p(s1, t, -sp), k.p(s0, t, -sp), k.p(s0, r, -sp / 2), k.p(s1, r, -sp / 2), [u.s0, 0]);
  if (k.lod > 0) return;
  k.use(lime('#b0a89c', 0.4)); k.mould(s0, s1, [[-sp / 2 + 0.18, r - 0.1], [-sp / 2 + 0.12, r + 0.16], [-sp / 2 - 0.12, r + 0.16], [-sp / 2 - 0.18, r - 0.1]], false);
  if (e > 0) {
    k.use(M.soffitWood); k.q([0, te - 0.12, e], [W, te - 0.12, e], [W, t - 0.12, 0], [0, t - 0.12, 0], [0, -1, 0]);
    for (let x = 0.4; x < W; x += 0.6) k.mould(x - 0.04, x + 0.04, [[0, t - 0.24], [e - 0.05, te - 0.24], [e - 0.05, te - 0.12], [0, t - 0.12]]);
    // tile ends along the eave
    k.use({ ...tile, tint: shadeHex(tile.tint!, 0.85) });
    for (let x = s0; x < s1 - 0.2; x += 0.26) k.mould(x, x + 0.2, [[e - 0.1, te - 0.02], [e + 0.04, te - 0.04], [e + 0.04, te + 0.06], [e - 0.3, te + 0.3 * u.pitch]], false);
    k.use(paint(mute(u.gutter ?? '#6a6460'), { wear: 0.3 }));
    k.mould(0.05, W - 0.05, [[e - 0.05, te - 0.2], [e + 0.1, te - 0.2], [e + 0.16, te - 0.12], [e + 0.16, te - 0.02], [e - 0.05, te - 0.02]]);
  }
}

/** Gable-end outline of one unit in (d, h). */
const outline = (u: Unit, lift = 0): Vec2[] => { const t = top(u) + lift, sp = span(u); return [[0, -0.5], [0, t], [-sp / 2, ridge(u) + lift], [-sp, t], [-sp, u.rear + lift], [-DEPTH, u.rear + lift], [-DEPTH, -0.5]]; };

function body(k: Pen, u: Unit, i: number) {
  const W = k.w, t = top(u), sp = span(u), rc = lime(rearCol(u), 0.5, 1), sc = lime(sideCol(u), 0.4, u.no === 8 ? 0.7 : 1);
  // side walls: full gable ends on both sides close every step between neighbours
  for (const [s, dir] of [[0, -1], [W, 1]] as const) {
    const nb = UNITS[i + dir], o = outline(u);
    if (nb && k.lod === 0) {
      // close the step between neighbouring walkways
      k.use(plaster(u.shop.pierCol));
      k.side(s, u.gf - 0.6, Math.max(u.gf, nb.gf), -2.4, -0.4, dir > 0 ? -1 : 1);
      if (u.shop.way > nb.shop.way) k.side(s, 0, u.gf, -u.shop.way, -nb.shop.way, dir > 0 ? -1 : 1);
    }
    k.use(sc);
    if (!nb) {
      const lo = u.no === 30 ? 4.1 : u.gf, cut = -17.3, inset = u.no === 30 ? 3.0 : 2.2;
      const low = u.no === 30 ? lime('#5e6264', 0.4, 1) : sc;
      if (k.lod === 0) endWall(k, u, low, sc);
      else { k.use(low); k.side(s, -0.5, lo, cut, -u.shop.way, dir); k.use(sc); k.side(s, lo, u.rear, cut, 0, dir); }
      k.use(sc);
      k.profile([[0, u.rear], [0, t], [-sp / 2, ridge(u)], [-sp, t], [-sp, u.rear]], s, dir);
      const c = s - dir * inset;
      k.q([s, -0.5, cut], [c, -0.5, -DEPTH], [c, u.rear, -DEPTH], [s, u.rear, cut], [dir, 0, -1]);
      k.use(M.deck); k.flat(0, W, cut, -sp, u.rear); k.poly(dir < 0 ? [[0, u.rear, cut], [W, u.rear, cut], [W, u.rear, -DEPTH], [c, u.rear, -DEPTH]] : [[0, u.rear, cut], [W, u.rear, cut], [c, u.rear, -DEPTH], [0, u.rear, -DEPTH]], [0, 1, 0]);
      continue;
    }
    if (k.lod === 2 && top(nb) >= t && nb.rear >= u.rear) continue;
    const lo = Math.min(top(nb), nb.rear) - 0.3;
    k.profile(o.map(([d, h]) => [d, Math.max(h, lo)] as Vec2), s, dir);
    // firebreak above the tiles
    if (k.lod === 0 && dir > 0 && u.no !== 10 && top(nb) <= t + 0.01) {
      k.use(lime('#bdb7ad', 0.45, 1));
      const a: Vec2 = [0, t + 0.35], b: Vec2 = [-sp / 2, ridge(u) + 0.35], c: Vec2 = [-sp, t + 0.35];
      for (const [p, q] of [[a, b], [b, c]]) {
        k.q([s - 0.15, p[1], p[0]], [s + 0.15, p[1], p[0]], [s + 0.15, q[1], q[0]], [s - 0.15, q[1], q[0]], [0, 1, 0]);
        k.q([s - 0.15, p[1] - 0.6, p[0]], [s - 0.15, q[1] - 0.6, q[0]], [s - 0.15, q[1], q[0]], [s - 0.15, p[1], p[0]], [-1, 0, 0]);
        k.q([s + 0.15, p[1] - 0.6, p[0]], [s + 0.15, q[1] - 0.6, q[0]], [s + 0.15, q[1], q[0]], [s + 0.15, p[1], p[0]], [1, 0, 0]);
      }
      k.rect(s - 0.15, t - 0.3, s + 0.15, t + 0.35, 0.01);
    }
  }
  // rear of the front block and the back block
  k.use(rc); k.back(0, u.rear, W, t, -sp);
  const r0 = i === 0 ? 3.0 : 0, r1 = i === UNITS.length - 1 ? W - 2.2 : W;
  k.back(r0, -0.5, r1, u.rear, -DEPTH);
  if (i > 0 && i < UNITS.length - 1) { k.use(i % 4 === 2 ? CORRUGATED : M.deck); k.flat(0, W, -DEPTH, -sp, u.rear); }
  if (k.lod > 0) return;
  const B = k.sub(r1, -DEPTH, r0, -DEPTH), F = k.sub(W, -sp, 0, -sp);
  // back lane
  B.use(joinery(i % 2 ? '#4a5a50' : '#5a4a40', { wear: 0.45 })); B.rect(0.6, 0, 1.7, 2.2, 0.03); B.use(M.concrete); B.border(0.6, 0, 1.7, 2.2, 0.1, 0, 0.1, false);
  B.use(M.concrete); B.box(0.5, -0.3, 0, 1.8, 0.15, 0.35, 29);
  if (i % 3 === 1) { B.use(BRICK); B.rect(0, 0, B.w, 3.6, 0.015); }
  for (let y = 4.6; y + 1.8 < u.rear + 0.5; y += 3.4) for (let x = 0.8; x + 1.1 < B.w - 0.3; x += 2.2) {
    B.pane(x, y, x + 1.1, y + 1.4, 0.03, room(u.no * 13 + Math.round(x * 3 + y), hash(u.no, Math.round(x + y * 7)) < 0.2 ? 0.5 : 0));
    B.use(M.concrete); B.box(x - 0.15, y + 1.5, 0, x + 1.25, y + 1.58, 0.4); B.border(x, y, x + 1.1, y + 1.4, 0.08, 0, 0.1);
  }
  acUnit(B, B.w - 0.8, 2.8); if (u.rear > 7) acUnit(B, 1.4, 3.6);
  B.use(paint('#8a8880', { wear: 0.4 })); B.tube([B.w - 0.25, 0, 0.12], [B.w - 0.25, u.rear, 0.12], 0.07);
  if (i % 3 === 0) { B.use(M.steel); B.box(2.2, 3.0, 0.1, 2.7, u.rear + 1.2, 0.55, ALL); }
  // roof plant and air-well windows
  for (let x = 1; x + 1.2 < W; x += 2.2) if (t - u.rear > 2.4) F.pane(x, u.rear + 0.8, x + 1.2, u.rear + 2.2, 0.03, room(u.no + Math.round(x), 0));
  k.use(M.ac); k.box(1.0, u.rear, -sp - 3.2, 2.0, u.rear + 0.8, -sp - 2.6, 31); k.box(2.3, u.rear, -sp - 3.2, 3.3, u.rear + 0.8, -sp - 2.6, 31);
  if (i % 3 === 2) { k.use(M.steel); k.cyl(W - 1.3, -15.5, 0.7, u.rear + 0.4, u.rear + 1.9, 10); k.use(M.concrete); k.box(W - 2.0, u.rear, -16.2, W - 0.6, u.rear + 0.4, -14.8, 31); }
  else if (i % 3 === 0) { k.use(rc); k.box(1.5, u.rear, -16.5, 3.8, u.rear + 2.3, -14, 31); }
  else if (i > 0 && i < UNITS.length - 1) {
    // lean-to sheet roof over the condensers
    k.use(CORRUGATED); k.m.quad(k.p(W - 0.6, u.rear + 1.9, -sp - 4), k.p(0.6, u.rear + 1.9, -sp - 4), k.p(0.6, u.rear + 2.5, -sp - 1.8), k.p(W - 0.6, u.rear + 2.5, -sp - 1.8));
    k.use(M.iron); for (const x of [0.7, W - 0.7]) k.box(x - 0.04, u.rear, -sp - 3.95, x + 0.04, u.rear + 1.92, -sp - 3.87, 15);
  }
}

/** The tall stepped party wall between nos. 12 and 14. */
function gable(R: Pen) {
  const u = UNITS[9], s = u.s1, t = top(u) + 1.4, r = ridge(u) + 2.6, sp = span(u);
  const o: Vec2[] = [[0.05, 7.5], [0.05, t + 0.6], [-3.2, t + 0.6 + 3.2 * u.pitch], [-3.2, r - 0.3], [-sp / 2, r + 0.6], [-sp + 3.2, r - 0.3], [-sp + 3.2, t + 0.6 + 3.2 * u.pitch], [-sp, t + 0.6], [-sp, 7.5]];
  R.use(lime('#cfcbc0', 0.7, 1)); R.profile(o, s - 0.15, -1);
  if (R.lod < 2) { R.use({ mat: 'plaster', tint: '#d4d0c6', sculpt: 'gable', age: 0.6 }); R.picSide(o, s + 0.2, 1); } else R.profile(o, s + 0.2, 1);
  R.use(lime('#a8a49a', 0.5, 1));
  for (let i = 1; i < o.length - 2; i++) { const [a, b] = [o[i], o[i + 1]]; R.q([s - 0.15, a[1], a[0]], [s + 0.2, a[1], a[0]], [s + 0.2, b[1], b[0]], [s - 0.15, b[1], b[0]], [0, 1, a[1] < b[1] ? 1 : -1]); }
  R.rect(s - 0.15, 7.5, s + 0.2, t + 0.6, 0.05);
}

const END = 17.3;
interface Opening { o: number[]; win?: Win; lit?: number }
const endOpenings = (u: Unit): Opening[] => u.no === 30 ? [
  ...[3, 7.5, 12].map((x) => ({ o: [x, 0.3, x + 1.3, 2.8] })),
  ...[9, 12.5].flatMap((x) => [5.2, 9.0].map((y) => ({ o: [x, y, x + 1.1, y + 1.8], lit: x > 10 && y < 6 ? 0.5 : 0, win: { kind: 'shutter', leaf: 'louvre', col: '#9a3434', open: 2.9, frame: '#d8d8d4', trim: '#d8d8d4', bars: [2, 2] } as Win }))),
] : [
  { o: [9, 0.15, 10.2, 2.5] },
  { o: [13, 5.2, 14.2, 6.8], lit: 0, win: { kind: 'casement', frame: '#7a3430', bars: [2, 2] } },
];
/** Frame on an exposed end wall. */
const endFrame = (k: Pen, u: Unit) => (u.no === 30 ? k.sub(0, -END, 0, 0) : k.sub(k.w, 0, k.w, -END));

function endWall(k: Pen, u: Unit, low: HeroSurface, high: HeroSurface) {
  const F = endFrame(k, u), lo = u.gf, holes = endOpenings(u).map((q) => q.o), w = u.shop.way;
  F.use(low); if (u.no === 30) F.wall(0, -0.5, END - w, lo, holes); else F.wall(w, -0.5, END, lo, holes);
  F.use(high); F.wall(0, lo, END, u.rear, holes);
}

/** Exposed end walls onto the side lanes. */
function ends(R: Pen) {
  for (const u of [UNITS[0], UNITS[11]]) {
    const F = endFrame(R.sub(u.s0, 0, u.s1, 0), u), grey = u.no === 30;
    endOpenings(u).forEach(({ o: [a, y0, b, y1], win, lit }, i) => {
      if (win) { window_(F, a, y0, b, y1, win, lime(sideCol(u), 0.4, 1), room(u.no * 7 + i, lit ?? 0)); return; }
      F.use(lime(grey ? '#7a7c7e' : u.wall, 0.4)); F.reveal(a, y0, b, y1, -0.15, 0);
      F.use(grey ? louvreTex('#b8b8b4') : joinery('#3a2220', { wear: 0.3 })); F.rect(a, y0, b, y1, -0.15);
      F.use(grey ? plaster('#7a7c7e', 0.3) : M.iron); F.border(a, y0, b, y1, 0.08, 0, 0.05, false);
      F.use(M.concrete); F.box(a - 0.1, -0.3, 0, b + 0.1, y0, 0.35, 29);
    });
  }
  const a = UNITS[0], L = endFrame(R.sub(a.s0, 0, a.s1, 0), a);
  const b = UNITS[11], E = endFrame(R.sub(b.s0, 0, b.s1, 0), b);
  // no. 30
  for (const x of [5.2, 10.4, 15.0]) { L.use(paint('#c0c0bc', { wear: 0.35 })); L.tube([x, 0, 0.12], [x, x > 10 && x < 11 ? 4.6 : 8, 0.12], 0.06); }
  acUnit(L, 1.5, 3.0); acUnit(L, 6.4, 4.6);
  L.use(plaster('#c0c0bc', 0.3)); L.box(0, a.gf - 0.1, 0, END, a.gf + 0.1, 0.1);
  L.use(S('concrete', '#6a6a68', { wear: 0.6 })); L.box(0, -0.3, 0, END - a.shop.way, 0.2, 0.04, 17);
  // no. 8: a plain red wall that rises past the eave, with a cream band. This face leads the route view.
  const t = top(b), r = ridge(b), sp = span(b);
  const cap: Vec2[] = [[0.1, b.rear], [END, b.rear], [END, b.rear + 0.6], [sp, b.rear + 0.6], [sp, t + 0.5], [sp / 2, r + 0.4], [0.1, t + 0.5]];
  E.use(lime(b.wall, 0.4, 0.7)); E.slab(cap, -0.3, 0.02, true);
  E.use(plaster(shadeHex(b.wall, 1.1), 0.4));
  E.slab([[0.05, t + 0.4], [sp / 2, r + 0.3], [sp / 2, r + 0.5], [0.05, t + 0.6]], -0.35, 0.1, true);
  E.slab([[sp / 2, r + 0.3], [sp + 0.05, t + 0.4], [sp + 0.05, t + 0.6], [sp / 2, r + 0.5]], -0.35, 0.1, true);
  E.use(plaster('#c8b088', 0.35)); E.box(0.3, b.gf - 0.2, 0, END, b.gf + 0.1, 0.1);
  E.use(plaster(shadeHex(b.wall, 0.75), 0.6)); E.box(b.shop.way, -0.3, 0, 8.9, 0.45, 0.04, 17); E.box(10.3, -0.3, 0, END, 0.45, 0.04, 17);
  E.use(M.iron); E.box(0.4, t + 0.6, -0.2, 0.6, t + 0.85, 0.05, ALL);
  E.box(4.9, b.gf - 0.5, 0, 5.1, b.gf - 0.35, 0.3, ALL); E.use(lamp('#ffb070', 1.2)); E.flat(4.92, 5.08, 0.12, 0.28, b.gf - 0.51, true);
  E.light(5, b.gf - 0.7, 0.5, '#ffb070', 0.5, 4, { dir: [0, -1, 0], cone: 1.1, spill: false });
  acUnit(E, 12.5, 3.0); acUnit(E, 14, 3.0);
  E.use(paint('#7a3430', { wear: 0.3 })); E.tube([11.5, 0, 0.14], [11.5, 8, 0.14], 0.07);
  E.use(M.ac); E.box(7.6, 1.2, 0, 8.3, 2.0, 0.2);
}

function distant(k: Pen, u: Unit) {
  const W = k.w, t = top(u), sh = u.shop;
  const rm: HeroRoom = sh.fit === 'gift' ? 'shop' : sh.fit === 'noodle' || sh.fit === 'cafe' ? 'kopitiam' : 'restaurant';
  const win = { room: rm, lit: 0.8 * NIGHT * sh.power, kelvin: sh.fit === 'gift' ? 4000 : 2800, depth: 8, seed: u.no };
  const wall = mute(u.wall);
  if (k.lod === 1) {
    const way = -sh.way;
    k.use(sh.floor); k.flat(0, W, way, 0, WALK);
    k.use(plaster(sh.pierCol)); k.box(0, u.gf - 0.55, -0.4, W, u.gf, 0, 33); k.flat(0, W, way, -0.4, u.gf - 0.3, true);
    k.box(0, 0, -0.45, 0.42, u.gf - 0.55, 0, 13); k.box(W - 0.42, 0, -0.45, W, u.gf - 0.55, 0, 13);
    if (u.no === 30) k.side(0, 0, u.gf, way, 0, 1);
    if (u.no === 8) k.side(W, 0, u.gf, way, 0, -1);
    k.use(glow(lookTile(sh.look ?? 'chengdu'), 0.9 * sh.power, sh.light, { tint: '#6a5040' })); k.rect(0, 0, W, u.gf - 0.3, way);
    let y = u.gf;
    for (const [f, s] of u.storeys.entries()) {
      const [nx, ny] = s.win.bars ?? [2, 3], bal = s.balcony, d = bal ? -bal.depth : 0;
      const holes = holesOf(W, s).map((o) => [o[0], o[1] + y, o[2], o[3] + y + rise(s.win, s.ww) * 0.7]);
      if (bal) {
        const a = 0.45, b = W - 0.45, fl = y + 0.2, ce = y + s.h - 0.35;
        k.use(plaster(u.wall)); k.wall(0, y, W, y + s.h, [[a, fl, b, ce]]); k.reveal(a, fl, b, ce, d, 0);
        if (u.storeys[0].balcony) { k.use(wallTile(u, f ? 0.15 : 0.5)); k.wall(a, fl, b, ce, holes, d, true); } else k.wall(a, fl, b, ce, holes, d);
        k.use(plaster(bal.bal)); k.rect(a, fl, b, fl + 0.85, -0.15); k.use(plaster(bal.rail)); k.box(a, fl + 0.85, -0.25, b, fl + 0.97, -0.05, 17);
      } else if (f === 0) { k.use(wallTile(u)); k.wall(0, y, W, y + s.h, holes, 0, true); }
      else { k.use(plaster(u.wall)); k.wall(0, y, W, y + s.h, holes); }
      holes.forEach(([a, b, c, e], i) => {
        const lit = s.lit?.[i] ?? 0, o = Array.isArray(s.win.open) ? s.win.open[1] : s.win.open ?? 0;
        k.pane(a, b, c, e, d, { ...room(u.no * 31 + f * 7, lit, roomOf(u, f), (u.kelvin ?? 2900) + f * 400), bars: [nx, ny], frame: [0.08, 0.04], frameColor: mute(s.win.frame) });
        if (s.win.kind === 'grid') { k.use(joinery(s.win.frame)); k.rect((a + c) / 2 - 0.05, b, (a + c) / 2 + 0.05, e, 0.03); k.rect(a, (b + e) / 2, c, (b + e) / 2 + 0.08, 0.03); }
        if (!s.win.col || bal) return;
        k.use(joinery(s.win.col));
        if (o > 0 || lit > 0) { k.box(a - 0.03, b, 0, a + 0.03, y + s.sill + s.wh, 0.45, 12); k.box(c - 0.03, b, 0, c + 0.03, y + s.sill + s.wh, 0.45, 12); }
        else k.rect(a, b, c, e, 0.03);
      });
      k.use(plaster(u.trim)); k.box(0, y + s.h - 0.15, 0, W, y + s.h + 0.05, 0.15, 49);
      y += s.h;
    }
    if (u.eave) { k.use(M.soffitWood); k.q([0, t - u.eave * u.pitch, u.eave], [W, t - u.eave * u.pitch, u.eave], [W, t, 0], [0, t, 0], [0, -1, 0]); }
  } else {
    k.pane(0, 0, W, u.gf, 0, { ...win, frame: [0.15, 0.05], frameColor: sh.pierCol });
    const s = u.storeys[0], all = u.storeys.flatMap((q) => q.lit ?? []);
    k.pane(0, u.gf, W, t, 0, { room: roomOf(u, 0), lit: 0.6, litShare: all.filter((v) => v > 0).length / Math.max(1, all.length), kelvin: u.kelvin ?? 2900, cell: [W / s.n, s.h], frame: [0.45, 0.3], frameColor: s.win.col ? mixHex(wall, s.win.col, 0.25) : wall, seed: u.no });
  }
  if (u.no === 8) { const r = ridge(u), sp = span(u); k.use(plaster(u.wall)); k.profile([[0, u.rear], [0, t + 0.5], [-sp / 2, r + 0.4], [-sp, t + 0.5], [-sp, u.rear]], W + 0.02, 1); }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-smith-st-north',
  replaces: IDS,
  // Street faces at LOD1 are small per-storey quads; relief would only cover hidden party walls.
  relief: false,
  sculpt: 'b-r2/sculpt.json',
  atlas: { fallback: '#8a7060', maxSize: 3072 },
  build({ lod, m, b }) {
    const R = new Pen(m, ROW, b[0]?.groundY ?? 4, lod);
    UNITS.forEach((u, i) => {
      const k = R.sub(u.s0, 0, u.s1, 0);
      body(k, u, i); roof(k, u, i);
      if (lod === 0) {
        shopfront(k, u.shop, u.gf, u.no, [i === 0, i === UNITS.length - 1]);
        upper(k, u); crown(k, u); u.dress(k, u);
      } else distant(k, u);
      if (lod < 2) { u.fascia(k, u); for (const bl of u.blades) blade(k, bl); }
    });
    gable(R);
    if (lod === 0) ends(R);
  },
})];
