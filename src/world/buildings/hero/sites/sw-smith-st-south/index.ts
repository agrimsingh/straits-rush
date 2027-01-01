// 5–29 Smith Street, Chinatown: thirteen shophouses on the south side of the street.
import { at, defineHero } from '../../api';
import type { HeroFinish } from '../../reflections';
import type { HeroBuilding, HeroRoom } from '../../api';
import { bracket, cloud, cornice, downpipe, fret, grid, louvreTex, notchPanel, octPanel, pilaster, plaque, room, window_ } from './facade';
import type { Win } from './facade';
import { BEAM, CLAD, isNew, PINK, shopfront, WALK } from './ground';
import { ALL, arc, art, BRICK, CLAY_TILE, CLAY_TILE_DARK, CORRUGATED, DEPTH, glow, hash, joinery, lamp, lime, M, mixHex, mod, mute, NIGHT, paint, Pen, plaster, ROW, S, shadeHex, TERRACOTTA, TUNE, washed } from './kit';
import type { HeroSurface, Hex, Vec2 } from './kit';
import { acUnit, awning, blade, cctv, meter } from './props';
import { lookTile } from './rooms';
import { bladesOf, nightOf, opened, street } from './street';
import { bayX, floorAt, holes, top, UNITS } from './units';
import type { Hole, Storey, Unit } from './units';

const IDS = ['w172769408', 'w172769558', 'w172769636', 'w172768646', 'w172768689', 'w172768736', 'w172768769', 'w172768800', 'w172768868', 'w172768956', 'w172769026', 'w172769077', 'w172769129'];

const span = (u: Unit) => u.span ?? 11;
const ridge = (u: Unit) => top(u) + (span(u) / 2) * u.pitch;
const rearCol = (u: Unit) => mixHex(u.wall, '#b8b4aa', 0.65);
const sideCol = (u: Unit) => u.flank ?? mixHex(u.wall, '#c8c4ba', 0.5);
const wallOf = (u: Unit, s: Storey) => s.wall ?? u.wall;
const VER = 1.3;

/** Top floors are homes unless the unit is a hotel; the floor below may belong to the tenant. */
const roomOf = (u: Unit, f: number): HeroRoom => (f > 0 && u.room !== 'hotel' && u.room !== 'meeting' ? 'home' : u.room ?? 'home');
const swing = (w: Win): [number, number] => (Array.isArray(w.open) ? w.open : [w.open ?? 0, w.open ?? 0]);

function vary(w: Win, lit: number, seed: number): Win {
  if (w.kind !== 'shutter') return w;
  const [p, q] = swing(w);
  const j = (v: number, n: number) => (v > 2.5 ? v : v > 0 ? v + (hash(seed, n) - 0.5) * 0.45 : 0);
  // each pair of leaves has faded a little differently
  const f = [0.95, 1, 1.04][Math.floor(hash(seed, 6) * 3)];
  // lit rooms keep their shutters closed but swap to leaves with a glazed upper light, as photographed
  const glazed = !w.leak && lit > 0 && p === 0 && q === 0 && seed >= 23 * 31 && !w.head && (w.leaf === 'louvre' || w.leaf === 'door');
  return { ...w, leaf: glazed ? 'half' : w.leaf, open: [j(p, 1), j(q, 2)], col: w.col && shadeHex(w.col, f), infill: w.infill && shadeHex(w.infill, f) };
}

function deco(k: Pen, s: Storey, y: number, hs: Hole[], ceil: number, col: Hex) {
  const c = s.deco; if (!c) return;
  const W = k.w, head = Math.max(...hs.map((h) => h.o[3] + h.ry)), g0 = y + 0.3, g1 = ceil - 0.12;
  const xs = Array.from({ length: s.n + 1 }, (_, i) => bayX(W, s, i));
  if (c.grid && c.underKind === 'notch') {
    // a thin frame around each window, open below, over a full-width panel
    k.use(plaster(c.grid, 0.2));
    k.box(xs[0], head + 0.1, 0, xs[s.n], head + 0.15, 0.035, 49);
    hs.forEach((h, i) => {
      const [a, b, e] = h.o, l = Math.max(xs[i] + 0.06, 0.5), r = Math.min(xs[i + 1] - 0.06, W - 0.5), lo = h.door ? b : b - 0.1;
      for (const x of [l, r - 0.05]) k.box(x, lo, 0, x + 0.05, head + 0.1, 0.035, 13);
      if (!h.door) { k.box(l, lo, 0, r, lo + 0.05, 0.036, 49); if (c.under) notchPanel(k, l, y + 0.3, r, lo - 0.04, c.under, c.underEdge ?? c.under, c.grid!); k.use(plaster(c.grid!, 0.2)); }
      else { k.box(l, lo, 0, a, lo + 0.05, 0.036, 49); k.box(e, lo, 0, r, lo + 0.05, 0.036, 49); }
    });
  } else if (c.grid) {
    grid(k, xs, g0, g1, c.grid);
    k.use(plaster(c.grid, 0.25));
    hs.forEach((h, i) => {
      const [a, b, e, t] = h.o;
      if (!h.door && b > g0 + 0.2) k.box(xs[i], b - 0.04, 0, xs[i + 1], b + 0.04, 0.042, 49);
      else { k.box(xs[i], y + s.sill - 0.04, 0, a, y + s.sill + 0.04, 0.042, 49); k.box(e, y + s.sill - 0.04, 0, xs[i + 1], y + s.sill + 0.04, 0.042, 49); }
      if (!h.ry) k.box(xs[i], t + 0.02, 0, xs[i + 1], t + 0.1, 0.042, 49);
    });
  }
  if (c.frieze) {
    const trio = c.underKind === 'trio', f0 = head + (trio ? 0.08 : 0.15), f1 = Math.min(ceil, f0 + (trio ? 0.75 : 0.7));
    if (f1 - f0 > 0.25) { k.use(art('frieze', { tint: trio ? mixHex(col, '#f0d8b8', 0.6) : col, rough: 0.85, ao: 1.3 })); k.tiles(0.46, f0, W - 0.46, f1, 0.006, 1); }
  }
  for (const h of hs) {
    const [a, b, e] = h.o;
    if (c.over) {
      const o0 = head + (h.ry ? 0.16 : 0.2), o1 = Math.min(o0 + (c.overKind === 'fret' ? 0.42 : c.underKind === 'trio' ? 0.42 : 0.5), g1 - 0.1);
      if (o1 - o0 > 0.18) {
        if (c.overKind === 'fret') fret(k, a + 0.05, o0, e - 0.05, o1, c.over);
        else plaque(k, a, o0, e, o1, c.over);
      }
    }
    if (c.under && !h.door && c.underKind !== 'notch') {
      const u0 = y + 0.42, u1 = b - 0.14, edge = c.underEdge ?? c.under;
      if (u1 - u0 < 0.2) continue;
      if (c.underKind === 'cloud') cloud(k, (a + e) / 2, (u0 + u1) / 2, e - a - 0.1, u1 - u0 - 0.04, c.under, edge);
      else if (c.underKind === 'trio') {
        octPanel(k, a + 0.12, u0, e - 0.12, u1, 0.12, c.under, edge);
        k.use(plaster(edge, 0.3));
        for (const x of [a - 0.2, e - 0.02]) k.border(x + 0.05, u0 + 0.05, x + 0.19, u1 - 0.05, 0.05, 0, 0.04);
      }
      else { k.use(plaster(c.under, 0.4)); k.rect(a + 0.04, u0, e - 0.04, u1, 0.008); k.use(plaster(edge, 0.3)); k.border(a + 0.1, u0 + 0.06, e - 0.1, u1 - 0.06, 0.06, 0, 0.045); }
    }
  }
}

/** Darker paint needs more light to read at dusk. */
const lift = (c: Hex) => { const n = parseInt(c.slice(1), 16), l = (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; return Math.min(1.8, Math.max(0.9, (0.8 / l) ** 1.2)); };
/** Light on the wall of one storey. */
function wallLight(u: Unit, f: number, col: Hex) {
  const n = nightOf(u), k = (f ? (u.verandah ? 0.6 : 0.35) : 1) * TUNE.wall;
  return { tile: f ? (u.verandah ? 'w_drop' : 'w_soft') : n.wall, g: n.g * lift(col) * k, trim: n.g * k * 0.45, c: n.c };
}

function upper(k: Pen, u: Unit) {
  const W = k.w, fresh = isNew(u.shop.pier), wear = (fresh ? 0.08 : 0.25) + Math.round(hash(u.no, 1) * 3) * 0.05;
  let y = u.gf;
  u.storeys.forEach((s0, f) => {
    const s = opened(u, s0, f);
    const last = f === u.storeys.length - 1, ver = !!u.verandah && last;
    // each storey was repainted at a slightly different time
    const col = mixHex(f ? wallOf(u, s) : mute(wallOf(u, s), 0.08), f ? '#c8c0b0' : '#6a645c', 0.03 + hash(u.no, f, 3) * 0.05);
    const wall: HeroSurface = { ...(fresh ? plaster(col, wear + f * 0.05) : lime(col, wear + f * 0.05, 0.6 + hash(u.no, 2) * 0.25)), weather: fresh ? 0.45 : 1, ...(fresh ? { detail: 0.6 } : {}), rough: 0.82 + hash(u.no, f) * 0.12 };
    const hs = holes(W, s, y), cuts = hs.map((h) => [h.o[0], h.o[1], h.o[2], h.o[3] + h.ry]);
    // keep wall corners out from under pilasters and ledges, where the occlusion bake would smear dark halos
    const e = u.pil && !ver ? 0.46 : 0, lo = y + (f ? 0.12 : fresh ? 0.2 : 0), L = wallLight(u, f, col), map = [0, y, W, y + s.h];
    k.wash = { g: L.trim, c: L.c, at: ver ? [y + s.h, 3] : [y, 1.6] };
    k.use(washed(L.tile, col, L.g, L.c, { age: fresh ? 0.2 : 0.5 }));
    k.wall(e, lo, W - e, y + s.h - (last || u.verandah ? 0 : 0.15), cuts, 0, map);
    k.wall(e, y, W - e, lo, [], 0, map);
    if (!last && !u.verandah) k.wall(e, y + s.h - 0.15, W - e, y + s.h, [], 0, map);
    k.use(wall); k.rect(0, y, e, y + s.h); k.rect(W - e, y, W, y + s.h);
    hs.forEach((h, i) => {
      const seed = u.no * 31 + f * 7 + i;
      const r = room(u.no * 31 + f * 7, h.lit, roomOf(u, f), (u.kelvin ?? 2900) + f * 300 + Math.round(hash(seed, 8) * 300), 0.1 + hash(seed, 4) * (h.lit > 0 ? 0.35 : 0.65));
      window_(k, h.o[0], h.o[1], h.o[2], h.o[3], vary(h.win, h.lit, seed), wall, { ...r, seed: h.win.deep ? seed : r.seed, reflect: 0.4 + hash(seed, 9) * 0.25 });
    });
    const ceil = y + s.h - (last ? 0.3 : u.verandah ? 0 : u.band === 'step' ? 0.3 : 0.15);
    deco(k, s, y, hs, ceil, col);
    if (u.pil && !ver) for (const x of [0.25, W - 0.25]) pilaster(k, x, y, y + s.h - (last ? 0.45 : 0.25), 0.42, u.pil, u.pilCol ?? u.trim, u.capCol ?? u.trim);
    if (u.band && !last) cornice(k, 0.02, W - 0.02, y + s.h + 0.1, u.band, u.bandCol ?? u.trim);
    y += s.h;
  });
  const t = top(u);
  if (u.head) cornice(k, 0.02, W - 0.02, t - 0.2, u.head, u.bandCol ?? u.trim);
  if (u.bracket) for (const x of [0.25, W - 0.25]) bracket(k, x, t - 0.1, u.eave - 0.1, u.bracket, (u.eave - 0.1) * u.pitch);
  if (u.pipe) {
    const px = u.pipeAt ?? 0.3;
    // older pipes step across onto the pier below
    downpipe(k, px, t - u.eave * u.pitch - 0.15, u.eave, u.gf, u.pipe, 0.24, WALK, fresh ? -0.1 : px < W / 2 ? 0.21 - px : W - 0.21 - px);
  }
  // cable runs clipped along the foot of the older facades
  if (u.no === 9) {
    k.use(paint('#3a3a3c', { rough: 0.7 }));
    for (const [h, sag] of [[u.gf + 0.24, 0.05], [u.gf + 0.3, 0.09]]) for (let i = 0; i < 6; i++) {
      const P = (j: number): [number, number, number] => [(W * j) / 6, h - sag * Math.sin(((j % 3) / 3) * Math.PI), 0.3];
      k.tube(P(i), P(i + 1), 0.025, 4);
    }
  }
  k.wash = undefined;
}

/** The cantilevered verandah shared by nos. 11 and 13. */
function verandah(R: Pen) {
  const a = UNITS[3], b = UNITS[4], k = R.sub(a.s0, 0, b.s1, 0), W = k.w, mid = a.s1 - a.s0;
  const y = floorAt(a, 1), fl = y + 0.3, t = top(a), D = VER, beam = t - D * a.pitch - 0.2;
  const conc = plaster('#e4dccf', 0.2), iron = paint('#b8b8d4', { wear: 0.15, rough: 0.6 });
  k.wash = { g: 0.04, c: '#ffc48a' };
  k.use(conc);
  if (k.lod > 0) {
    k.box(0, fl - 0.25, 0, W, fl, D, 61);
    k.use(iron); k.box(0, fl + 0.85, D - 0.1, W, fl + 0.95, D, 49);
    for (let x = 0.1; x < W; x += 0.6) k.rect(x, fl, x + 0.25, fl + 0.85, D - 0.05);
    k.use(paint('#5e7a68')); k.rect(0, beam - 0.8, W, beam, D - 0.1);
    return;
  }
  k.mould(0, W, [[0, fl - 0.16], [D - 0.03, fl - 0.16], [D, fl - 0.13], [D, fl - 0.03], [D - 0.03, fl], [0, fl]]);
  k.use({ ...TERRACOTTA, wear: 0.45 }); k.flat(0.05, W - 0.05, 0, D - 0.12, fl + 0.005);
  k.use(conc);
  for (const [x0, x1] of [[0, mid], [mid, W]]) for (let i = 0; i < 3; i++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / 3 + (x0 ? 0.1 : 0.5) * (i === 0 ? 0.6 : 0);
    k.mould(x - 0.08, x + 0.08, [[0, fl - 0.6], [0.2, fl - 0.6], [D - 0.05, fl - 0.3], [D - 0.05, fl - 0.16], [0, fl - 0.16]]);
  }
  // cast-iron balustrade, one pierced panel: slim stiles around stacked open lozenges
  const bal = mod(k.m, 'ironbal', (q) => {
    q.use(iron);
    const bar = (a: number, b: number, c: number, e: number) => { q.rect(a, b, c, e, 0.01); q.back(a, b, c, e, -0.01); };
    bar(-0.1, 0, -0.085, 0.8); bar(0.085, 0, 0.1, 0.8);
    for (let i = 0; i < 5; i++) {
      const y0 = i * 0.16;
      bar(-0.075, y0, 0.075, y0 + 0.025);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const cx = sx * 0.085, cy = y0 + 0.0925 + sy * 0.0675, p: [number, number, number][] = [[cx, cy, 0], [cx - sx * 0.04, cy, 0], [cx, cy - sy * 0.04, 0]];
        q.poly(p, [0, 0, 1]);
      }
    }
  });
  const run = (F: Pen, x0: number, x1: number, d: number) => {
    F.use(paint('#2e2c2c', { rough: 0.6 })); F.box(x0, fl + 0.9, d - 0.035, x1, fl + 0.96, d + 0.035, ALL);
    F.use(iron); F.box(x0, fl + 0.06, d - 0.025, x1, fl + 0.11, d + 0.025, 51);
    const n = Math.round((x1 - x0) / 0.21);
    for (let i = 0; i < n; i++) F.place(bal, x0 + ((i + 0.5) * (x1 - x0)) / n, fl + 0.1, d);
  };
  run(k, 0.08, W - 0.08, D - 0.08);
  run(k.sub(0, 0, 0, D), 0.1, D - 0.1, -0.08); run(k.sub(W, D, W, 0), 0.1, D - 0.1, -0.08);

  // timber frame with the green pierced frieze
  const d = D - 0.14, wood = joinery('#4a3c34', { wear: 0.3 }), green = joinery('#62a888', { wear: 0.2 }), pale = joinery('#dcd4c8', { wear: 0.2 });
  const posts = [0.2, mid - 0.22, mid + 0.22, W - 0.2];
  k.use(wood);
  for (const x of posts) k.box(x - 0.07, fl, d - 0.08, x + 0.07, beam, d + 0.06, 15);
  k.box(0.1, beam - 0.14, d - 0.08, W - 0.1, beam + 0.05, d + 0.08, ALL);
  const ring = mod(k.m, 'ring', (q) => {
    q.use(green); q.box(-0.17, -0.15, -0.02, -0.12, 0.15, 0.02, 15); q.box(0.12, -0.15, -0.02, 0.17, 0.15, 0.02, 15);
    q.use(pale); q.box(-0.12, -0.03, -0.02, 0.12, 0.03, 0.02, 51);
  });
  const f0 = beam - 0.85, f1 = beam - 0.5;
  for (const [x0, x1] of [[posts[0] + 0.07, posts[1] - 0.07], [posts[2] + 0.07, posts[3] - 0.07]]) {
    // upper frieze: green band with red scrolls
    k.use(green); k.back(x0, f1, x1, beam - 0.14, d - 0.03);
    k.use(art('scrollband')); k.tiles(x0, f1, x1, beam - 0.14, d + 0.03, 0.36);
    k.use(pale); k.box(x0, f0 - 0.05, d - 0.04, x1, f0 + 0.02, d + 0.04, ALL); k.box(x0, f1 - 0.03, d - 0.04, x1, f1 + 0.03, d + 0.04, ALL);
    // pierced band: alternating panels and open ovals
    const n = 5, p = (x1 - x0) / n, c = (f0 + f1) / 2;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * p;
      k.use(green);
      for (const [l, r] of [[x, x + p * 0.3], [x + p * 0.7, x + p]]) k.box(l, f0, d - 0.02, r, f1, d + 0.02, 15);
      k.use(pale);
      for (const m of [x + p * 0.15, x + p * 0.85]) { k.rect(m - 0.09, c - 0.03, m + 0.09, c + 0.03, d + 0.025); k.rect(m - 0.03, c - 0.09, m + 0.03, c + 0.09, d + 0.026); }
      const o = arc(x + p / 2, c, p * 0.2, 0, 6.2832, 8, 0.15);
      for (let j = 0; j < 8; j++) k.q([o[j][0], o[j][1], d], [o[j + 1][0], o[j + 1][1], d], [x + p / 2 + (o[j + 1][0] - x - p / 2) * 0.8, c + (o[j + 1][1] - c) * 0.7, d], [x + p / 2 + (o[j][0] - x - p / 2) * 0.8, c + (o[j][1] - c) * 0.7, d], [0, 0, 1]);
    }
    for (const [x, dir] of [[x0, 1], [x1, -1]] as const) {
      for (let j = 0; j < 5; j++) k.place(ring, x + dir * 0.17, f0 - 0.2 - j * 0.3, d);
      const cx = x + dir * 0.34;
      const curve = Array.from({ length: 7 }, (_, j) => { const an = (j / 6) * 1.5708; return [cx + dir * (0.9 - Math.cos(an) * 0.9), f0 - 1.1 + Math.sin(an) * 1.1] as Vec2; });
      k.use(green); k.slab([...curve, [cx, f0]], d - 0.02, d + 0.02, true);
      k.use(pale); for (let j = 0; j < 6; j++) k.tube([curve[j][0], curve[j][1], d + 0.02], [curve[j + 1][0], curve[j + 1][1], d + 0.02], 0.03, 4);
    }
  }
  for (const x of [mid / 2, (mid + W) / 2]) {
    k.use(lamp('#ffd8a8', 1.2)); k.flat(x - 0.4, x + 0.4, 0.5, 0.6, t - 0.4, true);
    k.light(x, t - 0.8, 0.7, '#ffd0a0', 0.4, 5, { spill: false });
  }
}

/** Pitched clay roof over the front block. Each slope starts on its eave so tile courses run level. */
function roof(k: Pen, u: Unit, i: number) {
  const W = k.w, t = top(u), sp = span(u), r = ridge(u), e = u.eave, te = t - e * u.pitch;
  const base = i % 3 === 1 ? CLAY_TILE_DARK : CLAY_TILE;
  const tile: HeroSurface = { ...base, tint: mixHex(base.tint!, '#7a6c62', Math.round(hash(i, 5) * 4) / 10), rough: 0.8 + (i % 3) * 0.06 };
  const shared = (j: number) => !!u.verandah && !!UNITS[j]?.verandah;
  const s0 = shared(i - 1) ? 0 : 0.12, s1 = shared(i + 1) ? W : W - 0.12;
  k.use(tile);
  k.m.quad(k.p(s0, te, e), k.p(s1, te, e), k.p(s1, r, -sp / 2), k.p(s0, r, -sp / 2), [u.s0, 0]);
  k.m.quad(k.p(s1, t, -sp), k.p(s0, t, -sp), k.p(s0, r, -sp / 2), k.p(s1, r, -sp / 2), [u.s0, 0]);
  if (k.lod > 0) return;
  k.use(lime('#a8a094', 0.5)); k.mould(s0, s1, [[-sp / 2 + 0.18, r - 0.1], [-sp / 2 + 0.12, r + 0.16], [-sp / 2 - 0.12, r + 0.16], [-sp / 2 - 0.18, r - 0.1]], false);
  k.use(M.soffitWood); k.q([0, te - 0.12, e], [W, te - 0.12, e], [W, t - 0.12, 0], [0, t - 0.12, 0], [0, -1, 0]);
  for (let x = 0.4; x < W; x += 0.9) k.mould(x - 0.045, x + 0.045, [[0, t - 0.24], [e - 0.05, te - 0.24], [e - 0.05, te - 0.12], [0, t - 0.12]]);
  // close the open ends of the overhang
  k.profile([[0, t - 0.14], [e, te - 0.14], [e, te], [0, t]], 0.1, -1); k.profile([[0, t - 0.14], [e, te - 0.14], [e, te], [0, t]], W - 0.1, 1);
  const tones = [0.8, 0.9, 1.0].map((f) => ({ ...tile, tint: shadeHex(tile.tint!, f) }));
  for (let x = s0, n = 0; x < s1 - 0.4; x += 0.45, n++) { k.use(tones[Math.floor(hash(i, n, 7) * 3)]); k.mould(x, x + 0.4, [[e - 0.1, te - 0.02], [e + 0.04, te - 0.04], [e + 0.04, te + 0.06], [e - 0.3, te + 0.3 * u.pitch]], false); }
  k.use(paint(mute(u.gutter ?? '#6a6460'), { wear: 0.35, rough: 0.65 }));
  k.mould(0.05, W - 0.05, [[e - 0.05, te - 0.2], [e + 0.1, te - 0.2], [e + 0.16, te - 0.12], [e + 0.16, te - 0.02], [e - 0.05, te - 0.02]]);
}

/** Gable-end outline of one unit in (d, h). */
const outline = (u: Unit, lo = -0.5): Vec2[] => { const t = top(u), sp = span(u); return [[0, lo], [0, t], [-sp / 2, ridge(u)], [-sp, t], [-sp, u.rear], [-DEPTH, u.rear], [-DEPTH, lo]]; };

/** Frame on an exposed end wall: no. 5 runs from the rear to the street, no. 29 from the street back. */
const endFrame = (k: Pen, u: Unit) => (u.no === 5 ? k.sub(0, -DEPTH, 0, 0) : k.sub(k.w, 0, k.w, -DEPTH));
interface Opening { o: number[]; win?: Win; lit?: number }
const endOpenings = (u: Unit): Opening[] => u.no === 5 ? [
  { o: [4.0, 0.15, 5.2, 2.5] },
  { o: [3.6, 5.3, 4.8, 6.9], lit: 0.4, win: { kind: 'casement', frame: '#cfc8bc', bars: [2, 2], trim: '#cfc8bc', trimW: 0.08 } },
  { o: [10.5, 9.2, 11.6, 10.8], win: { kind: 'shutter', leaf: 'louvre', col: '#8a4c4a', infill: '#d4cec2', open: [0, 1.2], frame: '#8a4c4a', trim: '#8a4c4a', trimW: 0.07, bars: [2, 2] } },
] : [
  { o: [6.0, 0.15, 7.2, 2.5] }, { o: [13.5, 0.15, 14.7, 2.5] },
  ...[3.0, 7.5].flatMap((x) => [5.2, 9.2].map((y) => ({ o: [x, y, x + 1.05, y + 1.9], lit: x > 5 && y < 6 ? 0.45 : 0, win: { kind: 'shutter', leaf: 'panel', col: '#d8b09c', infill: '#cca492', open: 0, frame: '#c8a08c', trim: '#d8d2c6', trimW: 0.07, bars: [2, 2] } as Win }))),
  { o: [13.5, 5.3, 14.7, 6.8], win: { kind: 'casement', frame: '#cfc8bc', bars: [2, 2], trim: '#cfc8bc', trimW: 0.08 } },
];

/** Bands of an end wall, bottom to top: [top height, colour]. */
const endBands = (u: Unit): [number, Hex][] => u.no === 5 ? [[u.gf, '#e6d8bc'], [top(u), u.flank!]] : [[u.gf, PINK], [top(u), u.flank!]];

function endWall(k: Pen, u: Unit) {
  const F = endFrame(k, u), w = u.shop.way, sp = span(u), t = top(u);
  const [l0, l1] = u.no === 5 ? [0, DEPTH - w] : [w, DEPTH], [f0, f1] = u.no === 5 ? [DEPTH - sp, DEPTH] : [0, sp];
  const cuts = k.lod ? [] : endOpenings(u).map((q) => q.o);
  let y = -0.5;
  for (const [h, c] of endBands(u)) {
    F.use(k.lod ? plaster(c) : lime(c, 0.45, 0.85));
    const [a, b] = y < 0 ? [l0, l1] : [0, DEPTH];
    F.wall(a, y, b, Math.min(h, u.rear), cuts);
    if (h > u.rear) F.wall(f0, Math.max(y, u.rear), f1, h, cuts);
    y = h;
  }
  F.shape([[f0, t], [f1, t], [(f0 + f1) / 2, ridge(u)]]);
}

function body(k: Pen, u: Unit, i: number) {
  const W = k.w, t = top(u), sp = span(u), rc = lime(rearCol(u), 0.55, 1), sc = lime(sideCol(u), 0.5, 0.9);
  for (const [s, dir] of [[0, -1], [W, 1]] as const) {
    const nb = UNITS[i + dir];
    if (!nb) { endWall(k, u); continue; }
    if (k.lod === 0 && u.gf !== nb.gf) { k.use(plaster(u.shop.pierCol)); k.side(s, Math.min(u.gf, nb.gf) - 0.6, Math.max(u.gf, nb.gf), -2.4, 0, dir > 0 ? -1 : 1); }
    if (u.verandah && nb.verandah) continue;
    if (k.lod === 2 && top(nb) >= t && nb.rear >= u.rear) continue;
    k.use(k.lod ? plaster(sideCol(u)) : sc);
    k.profile(outline(u, Math.min(top(nb), nb.rear) - 0.3), s, dir);
    // firebreak above the tiles
    if (k.lod === 0 && dir > 0 && top(nb) <= t + 0.01 && top(nb) > t - 1) {
      k.use(lime('#b4aea4', 0.5, 1));
      const a: Vec2 = [0, t + 0.3], b: Vec2 = [-sp / 2, ridge(u) + 0.3], c: Vec2 = [-sp, t + 0.3];
      for (const [p, q] of [[a, b], [b, c]]) {
        k.q([s - 0.15, p[1], p[0]], [s + 0.15, p[1], p[0]], [s + 0.15, q[1], q[0]], [s - 0.15, q[1], q[0]], [0, 1, 0]);
        k.q([s - 0.15, p[1] - 0.7, p[0]], [s - 0.15, q[1] - 0.7, q[0]], [s - 0.15, q[1], q[0]], [s - 0.15, p[1], p[0]], [-1, 0, 0]);
        k.q([s + 0.15, p[1] - 0.7, p[0]], [s + 0.15, q[1] - 0.7, q[0]], [s + 0.15, q[1], q[0]], [s + 0.15, p[1], p[0]], [1, 0, 0]);
      }
      k.rect(s - 0.15, t - 0.3, s + 0.15, t + 0.3, 0.01);
    }
  }
  k.use(rc); k.back(0, u.rear, W, t, -sp); k.back(0, -0.5, W, u.rear, -DEPTH);
  k.use(i % 4 === 2 ? CORRUGATED : M.deck); k.flat(0, W, -DEPTH, -sp, u.rear);
  if (k.lod > 0) return;
  const B = k.sub(W, -DEPTH, 0, -DEPTH), F = k.sub(W, -sp, 0, -sp);
  B.use(joinery(i % 2 ? '#4a5a50' : '#5a4a40', { wear: 0.45 })); B.rect(0.6, 0, 1.7, 2.2, 0.03); B.use(M.concrete); B.border(0.6, 0, 1.7, 2.2, 0.1, 0, 0.1, false);
  B.box(0.5, -0.3, 0, 1.8, 0.15, 0.35, 29);
  if (i % 3 === 1) { B.use(BRICK); B.rect(2.0, 0, B.w, 3.6, 0.015); }
  for (let y = 4.6; y + 1.8 < u.rear + 0.5; y += 3.4) for (let x = 0.8; x + 1.1 < B.w - 0.3; x += 2.2) {
    B.pane(x, y, x + 1.1, y + 1.4, 0.03, room(u.no * 13 + Math.round(x * 3 + y), hash(u.no, Math.round(x + y * 7)) < 0.2 ? 0.5 : 0));
    B.use(M.concrete); B.box(x - 0.15, y + 1.5, 0, x + 1.25, y + 1.58, 0.4); B.border(x, y, x + 1.1, y + 1.4, 0.08, 0, 0.1);
  }
  if (i % 4 === 1) acUnit(B, B.w - 0.8, 2.8);
  B.use(paint('#8a8880', { wear: 0.4 })); B.tube([B.w - 0.25, 0, 0.12], [B.w - 0.25, u.rear, 0.12], 0.07);
  if (i % 3 === 0) { B.use(M.steel); B.box(2.9, 3.6, 0.1, 3.4, u.rear + 1.2, 0.55, ALL); }
  for (let x = 1; x + 1.2 < W; x += 2.2) if (t - u.rear > 2.4) F.pane(x, u.rear + 0.8, x + 1.2, u.rear + 2.2, 0.03, room(u.no + Math.round(x), 0));
  k.use(M.ac); k.box(1.0, u.rear, -sp - 3.2, 2.0, u.rear + 0.8, -sp - 2.6, 31); k.box(2.3, u.rear, -sp - 3.2, 3.3, u.rear + 0.8, -sp - 2.6, 31);
  if (i % 3 === 2) { k.use(M.steel); k.cyl(W - 1.3, -15.5, 0.7, u.rear + 0.4, u.rear + 1.9, 10); k.use(M.concrete); k.box(W - 2.0, u.rear, -16.2, W - 0.6, u.rear + 0.4, -14.8, 31); }
  else if (i % 3 === 0) { k.use(rc); k.box(1.5, u.rear, -16.5, 3.8, u.rear + 2.3, -14, 31); }
  else {
    k.use(CORRUGATED); k.m.quad(k.p(W - 0.6, u.rear + 1.9, -sp - 4), k.p(0.6, u.rear + 1.9, -sp - 4), k.p(0.6, u.rear + 2.5, -sp - 1.8), k.p(W - 0.6, u.rear + 2.5, -sp - 1.8));
    k.use(M.iron); for (const x of [0.7, W - 0.7]) k.box(x - 0.04, u.rear, -sp - 3.95, x + 0.04, u.rear + 1.92, -sp - 3.87, 15);
  }
}

/** Finished end walls: no. 5 onto the side lane and no. 29 where nos. 31–39 drop out in races. */
function ends(R: Pen) {
  for (const u of [UNITS[0], UNITS[UNITS.length - 1]]) {
    const east = u.no === 5, F = endFrame(R.sub(u.s0, 0, u.s1, 0), u), t = top(u), r = ridge(u), sp = span(u);
    const [l0, l1] = east ? [0, DEPTH - u.shop.way] : [u.shop.way, DEPTH], [f0, f1] = east ? [DEPTH - sp, DEPTH] : [0, sp], fm = (f0 + f1) / 2;
    const bands = endBands(u), colAt = (y: number) => bands.find(([h]) => y < h)![1];
    endOpenings(u).forEach(({ o: [a, y0, b, y1], win, lit }, i) => {
      const wall = lime(colAt(y0), 0.45, 0.85);
      if (win) { window_(F, a, y0, b, y1, win, wall, room(u.no * 7 + i, lit ?? 0, u.room === 'hotel' ? 'hotel' : 'home')); return; }
      F.use(wall); F.reveal(a, y0, b, y1, -0.15, 0);
      F.use(joinery(east ? '#4a3a34' : '#3a2c26', { wear: 0.35 })); F.rect(a, y0, b, y1, -0.15);
      F.panel(a + 0.15, y0 + 0.2, b - 0.15, y0 + 1.0, -0.15, -0.12); F.panel(a + 0.15, y0 + 1.2, b - 0.15, y1 - 0.15, -0.15, -0.12);
      F.use(plaster('#cfc8bc', 0.35)); F.border(a, y0, b, y1, 0.1, 0, 0.06, false);
      F.use(M.concrete); F.box(a - 0.1, -0.3, -0.15, b + 0.1, y0, 0.3, 29);
    });
    // coping along the gable and the rear parapet
    F.use(plaster(east ? '#c8c2b6' : '#cfc6b8', 0.45));
    F.slab([[f0, t - 0.1], [fm, r - 0.1], [fm, r + 0.15], [f0, t + 0.15]], -0.3, 0.08, true);
    F.slab([[fm, r - 0.1], [f1, t - 0.1], [f1, t + 0.15], [fm, r + 0.15]], -0.3, 0.08, true);
    const [p0, p1] = east ? [0, f0] : [f1, DEPTH];
    F.box(p0, u.rear - 0.1, -0.3, p1, u.rear + 0.12, 0.08, ALL);
    cornice(F, 0, DEPTH, u.gf + 0.05, 'band', '#c8c2b6');
    cornice(F, f0, f1, floorAt(u, 1) + 0.1, 'thin', '#c8c2b6');
    // weathered plinth between the doors
    F.use(S('concrete', '#8a857c', { wear: 0.7 }));
    let x = l0;
    for (const q of [...endOpenings(u).filter((q) => !q.win).map((q) => q.o), [l1 + 0.1, 0, l1, 0]]) { F.box(x, -0.4, 0, q[0] - 0.1, 0.4, 0.04, 29); x = q[2] + 0.1; }
    F.use(paint('#8a8c8e', { wear: 0.35 }));
    for (const px of east ? [f0 + 0.3, f1 - 1.0] : [f1 - 0.3, 2.6]) F.tube([px, 0, 0.14], [px, t, 0.14], 0.07);
    const acs: [number, number][] = east ? [[2.0, 3.0], [6.4, 5.0], [13.5, 5.2]] : [[11.8, 3.0], [16.5, 5.2], [5.8, 9.0]];
    for (const [ax, ay] of acs) acUnit(F, ax, ay);
    meter(F, east ? 8.5 : 9.5, 1.3, 3.6);
    F.use(paint('#b8b4aa', { wear: 0.4 })); F.tube([l0, 3.6, 0.04], [l1, 3.6, 0.04], 0.03, 4);
    const lx = east ? 14.5 : 4.2;
    F.use(M.iron); F.box(lx - 0.1, u.gf - 0.5, 0, lx + 0.1, u.gf - 0.35, 0.3, ALL); F.use(lamp('#ffc890', 1.2)); F.flat(lx - 0.08, lx + 0.08, 0.12, 0.28, u.gf - 0.51, true);
    F.light(lx, u.gf - 0.8, 0.6, '#ffc890', 0.5, 5, { dir: [0, -1, 0], cone: 1.1, spill: false });
    cctv(F, east ? l1 - 0.6 : l0 + 0.6, 3.3);
    if (east) { awning(F, 10.5, DEPTH, u.gf - 0.05, 0.9, '#2c2c32', 0.5); F.use(lime(u.wall, 0.4)); F.rect(DEPTH - 0.5, u.gf + 0.05, DEPTH, floorAt(u, 1), 0.01); }
    if (!east) for (const px of [0.25, 5.75, sp - 0.25]) for (const f of [0, 1]) pilaster(F, px, floorAt(u, f) + 0.1, floorAt(u, f + 1) - 0.3, 0.4, 'panelled', '#cfc6b8', '#d8d2c6');
  }
  // the tall gable of no. 11 above no. 9, seen from the approach
  const a = UNITS[3], G = R.sub(a.s0, -span(a), a.s0, 0), sp = span(a);
  G.use(plaster('#cfc4b0', 0.5));
  G.slab([[0, top(a) - 0.1], [sp / 2, ridge(a) - 0.1], [sp / 2, ridge(a) + 0.15], [0, top(a) + 0.15]], -0.3, 0.08, true);
  G.slab([[sp / 2, ridge(a) - 0.1], [sp, top(a) - 0.1], [sp, top(a) + 0.15], [sp / 2, ridge(a) + 0.15]], -0.3, 0.08, true);
  G.use(louvreTex('#6a5a48')); G.rect(sp / 2 - 0.4, top(a) + 0.3, sp / 2 + 0.4, top(a) + 0.9, 0.02);
  G.use(plaster('#cfc4b0', 0.4)); G.border(sp / 2 - 0.4, top(a) + 0.3, sp / 2 + 0.4, top(a) + 0.9, 0.08, 0, 0.06);
}

const shopRoom = (u: Unit): HeroRoom => u.shop.mapped ?? (u.shop.fit === 'dining' ? 'restaurant' : 'cafe');

function distant(k: Pen, u: Unit, i: number) {
  const W = k.w, t = top(u), sh = u.shop;
  const win = { room: shopRoom(u), lit: 0.8 * NIGHT * sh.power, kelvin: 3000 + (u.no % 4) * 250, depth: 8, seed: u.no };
  if (k.lod === 1) {
    const way = -sh.way;
    k.use(sh.floor); k.flat(0, W, way, 0, WALK);
    const fresh = isNew(sh.pier);
    k.use(plaster(fresh ? BEAM : sh.pierCol)); k.box(0, u.gf - 0.6, -0.4, W, u.gf, 0, 33); k.flat(0, W, way, -0.4, u.gf - 0.3, true);
    if (fresh) k.use(paint(mixHex(CLAD, PINK, 0.4)));
    k.box(0, 0, -0.6, 0.6, u.gf - 0.6, 0, 13); k.box(W - 0.6, 0, -0.6, W, u.gf - 0.6, 0, 13);
    if (i === 0) k.side(0, 0, u.gf, way, 0, 1);
    if (i === UNITS.length - 1) k.side(W, 0, u.gf, way, 0, -1);
    if (sh.front === 'closed') k.rect(0, 0, W, u.gf - 0.3, way);
    else if (sh.fit || sh.front === 'arch') { k.use(glow(sh.fit ? lookTile(sh.fit) : 'r_opera', TUNE.room * sh.power, sh.light, { tint: '#6a5040' })); k.rect(0, 0, W, u.gf - 0.3, way); }
    else k.pane(0, 0, W, u.gf - 0.3, way, { ...win, bars: [4, 1] });
    let y = u.gf;
    u.storeys.forEach((s0, f) => {
      const s = opened(u, s0, f), L = wallLight(u, f, wallOf(u, s));
      k.wash = { g: L.trim, c: L.c, at: [y, 1.6] };
      const hs = holes(W, s, y), cuts = hs.map((h) => [h.o[0], h.o[1], h.o[2], h.o[3] + h.ry * 0.7]);
      k.use(washed(L.tile, wallOf(u, s), L.g, L.c)); k.wall(0, y, W, y + s.h, cuts, 0, [0, y, W, y + s.h]);
      hs.forEach((h, j) => {
        const [a, b, c, e] = cuts[j], w = vary(h.win, h.lit, u.no * 31 + f * 7 + j), [p, q] = swing(w);
        k.pane(a, b, c, e, 0, { ...room(u.no * 31 + f * 7, h.lit, roomOf(u, f), (u.kelvin ?? 2900) + f * 300), bars: w.bars ?? [2, 3], frame: [0.08, 0.04], frameColor: mute(w.frame) });
        if (s.deco?.over) { k.use(plaster(s.deco.over)); k.rect(a, e + 0.25, c, Math.min(e + 0.65, y + s.h - 0.35), 0.03); }
        if (s.deco?.under && !h.door) { k.use(plaster(s.deco.underKind === 'notch' ? mixHex(s.deco.under, s.deco.underEdge!, 0.35) : s.deco.under)); k.rect(a + 0.1, y + 0.45, c - 0.1, b - 0.15, 0.03); }
        if (!w.col) return;
        k.use(joinery(mixHex(w.col, w.infill ?? w.col, 0.55)));
        const m = (a + c) / 2;
        if (p > 0) k.box(a - 0.03, b, 0, a + 0.03, h.o[3], 0.45, 12); else k.rect(a, b, m, h.o[3], 0.03);
        if (q > 0) k.box(c - 0.03, b, 0, c + 0.03, h.o[3], 0.45, 12); else k.rect(m, b, c, h.o[3], 0.03);
      });
      if (u.pil && !(u.verandah && f === 1)) { k.use(plaster(u.pilCol ?? u.trim)); k.box(0.04, y, 0, 0.46, y + s.h - 0.3, 0.12, 13); k.box(W - 0.46, y, 0, W - 0.04, y + s.h - 0.3, 0.12, 13); }
      if (u.band) { k.use(plaster(u.bandCol ?? u.trim)); k.box(0, y + s.h - 0.15, 0, W, y + s.h + 0.05, 0.15, 49); }
      y += s.h;
    });
    k.wash = undefined;
    k.use(M.soffitWood); k.q([0, t - u.eave * u.pitch, u.eave], [W, t - u.eave * u.pitch, u.eave], [W, t, 0], [0, t, 0], [0, -1, 0]);
  } else {
    k.pane(0, 0, W, u.gf, 0, { ...win, frame: [0.15, 0.05], frameColor: sh.pierCol });
    let y = u.gf;
    u.storeys.forEach((s0, f) => {
      const s = opened(u, s0, f), all = s.lit ?? [], wall = mute(wallOf(u, s));
      k.pane(0, y, W, y + s.h, 0, { room: roomOf(u, f), lit: 0.6, litShare: all.filter((v) => v > 0).length / Math.max(1, all.length), kelvin: u.kelvin ?? 2900, cell: [W / s.n, s.h], frame: [0.45, 0.3], frameColor: s.win.col ? mixHex(wall, s.win.infill ?? s.win.col, 0.25) : wall, seed: u.no + f });
      y += s.h;
    });
  }
}

const FINISH: HeroFinish = {
  preset: 'new',
  probes: [{ pos: at(ROW, 34, 4 + 1.8, 1.0), facing: ROW.n, self: true, reach: 12, near: 0.3, box: { axis: ROW.n, front: 10, back: 4, side: 40, down: 1.8, up: 30 } }],
  glass: { grime: 0.3, distort: 0.6, gain: 1.3, falloff: 0.6 },
  clear: 1.1,
  weather: 0.5,
  combine: true,
};

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-smith-st-south',
  replaces: IDS,
  // Street faces at LOD1 are small per-storey quads; relief would only cover hidden party walls.
  relief: false,
  finish: FINISH,
  sculpt: 'd-r2/sculpt.json',
  atlas: { fallback: '#b8a890', maxSize: 3072 },
  build({ lod, m, b }) {
    const R = new Pen(m, ROW, b[0]?.groundY ?? 4, lod);
    UNITS.forEach((u, i) => {
      const k = R.sub(u.s0, 0, u.s1, 0);
      body(k, u, i); roof(k, u, i);
      if (lod === 0) {
        shopfront(k, u.shop, u.gf, u.no, [i === 0, i === UNITS.length - 1]);
        upper(k, u); u.dress(k, u); street(k, u);
      } else distant(k, u, i);
      if (lod < 2) { u.fascia(k, u); for (const bl of bladesOf(u)) blade(k, bl); }
    });
    if (lod < 2) verandah(R);
    // black awning along the fronts of nos. 5 and 7
    if (lod === 0) awning(R, 0, UNITS[1].s1, UNITS[0].gf + 0.1, 1.15, '#2c2c32', 0.5);
    if (lod === 0) ends(R);
  },
})];
