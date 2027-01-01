// The podium: three louvred tiers over a deep colonnade, a solid granite end over the drive-through and a slatted roof canopy.
import { Rng, triangulate } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroRoom } from '../../api';
import { F, N3, Q, T3 } from './kit';
import type { Kit } from './kit';
import { BACK, BAY, BAYS, BEDS, BED_IN, BED_OUT, CANOPY, CORNER, DEPTH, DRIVE0, DRIVE1, F0, F1, NWD, P, PIERD, PIERW, PLEN, S0, S1, SIGN, SOF, SPLIT, TIER0, TIER1, TIERS, TOP, bedAt, boxR, floorAt, groundAt } from './layout';
import { GREY, LAMPW, art, face, glaze, glazeLit, indoor, inside, lamp, lobby, paint, teal, washed } from './look';
import { LETTERS, LETTERS_W } from './letters';
import type { Mats } from './look';
import { blades, pair } from './parts';
import { NIGHT } from './tune';

const GD = -0.3, DEEP = 0.8; // glazing depth and blade depth
const WALLH = 4.2, RD = 4.0, APRON = 1.6;

/** Runs along each tier as [bays, level]; 0 is off. After hours the galleries are dark but for a few rooms. */
const RUNS: Record<number, [number, number][][]> = {
  5: [
    [[3, 0], [3, 1], [14, 0], [2, 0.9], [8, 0]],
    [[11, 0], [3, 0.9], [16, 0]],
    NIGHT.open ? [[24, 0], [2, 0.8], [4, 0]] : [[30, 0]],
  ],
  7: [[[4, 0], [2, 1], [2, 0]], [[2, 0], [2, 0.9], [4, 0]], [[8, 0]]],
};

/** Three tiers of blades over teal glazing, with deep bands between them. `lit` scales the light behind. */
function tiers(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, seed: number, e0 = 0, e1 = 0, lit = 1) {
  const w = s1 - s0, bays = Math.max(1, Math.round(w / 2.15)), p = w / bays;
  if (k.far) { k.use(M.bladesFar).rect(f, s0, TIER0, s1, TIER1, 0.3); return; }
  TIERS.forEach(([a, b, n], i) => {
    const d = k.near ? GD : 0.2;
    if (!k.near) {
      k.pane(f, s0, a, s1, b, d, teal(seed, 0.6 * lit, { cell: [w / Math.max(1, Math.round(w / 6)), b - a], litShare: NIGHT.screenShare }));
      k.use(M.blade);
      for (let q = 0; q < n; q++) { const y = a + ((q + 0.5) * (b - a)) / n; k.rect(f, s0, y - 0.08, s1, y + 0.08, 0.4); }
      for (let q = 0; q <= bays; q++) { const x = Math.min(s1 - 0.15, Math.max(s0 + 0.15, s0 + q * p)); k.rect(f, x - 0.15, a, x + 0.15, b, 0.38); }
    } else {
      let j = 0;
      for (const [cnt, lv] of RUNS[seed]?.[i] ?? [[bays, 0]]) {
        const m = Math.min(bays - j, cnt); if (m <= 0) break;
        const x0 = s0 + j * p, x1 = x0 + m * p;
        // upper tiers catch more sky
        const u0 = (j * 2 + i * 8 + seed * 4) * 1.075, u1 = u0 + m * 2.15, nn = N3(f);
        k.use(lv > 0 ? glazeLit(lv * lit) : glaze([0.9, 1, 1.1][i]));
        k.m.raw([k.p(f, x0, a, d), k.p(f, x1, a, d), k.p(f, x1, b, d), k.p(f, x0, b, d)], [nn, nn, nn, nn], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [1, 2, 3, 0, 1, 3]);
        j += m;
      }
      blades(k, M, f, s0, s1, a, b, n, GD, bays, e0, e1, DEEP);
    }
    if (i < 2) {
      const x0 = s0 - (e0 || 0.5), x1 = s1 + (e1 || (w > 5 ? 1.0 : 0.5)), top = TIERS[i + 1][0];
      if (k.near) {
        const o = GD + DEEP + 0.22;
        k.use(M.band).ledge(f, x0, b + 0.02, GD, x1, top, o, 0.06);
        k.use(M.bandU).flat(f, x0, x1, GD, o - 0.06, b + 0.015, true);
      } else k.use(M.band).box(f, x0, b, 0, x1, top, 0.6, 49);
    }
  });
  if (!k.near) return;
  // sill under the lowest tier and a shadow line under the parapet
  k.use(M.band).ledge(f, s0 - (e0 || 0.3), TIER0 - 0.18, GD, s1 + (e1 || 0.3), TIER0, GD + DEEP * 0.75, 0.05);
  k.use(M.bandU).rect(f, s0, TIER1, s1, TIER1 + 0.14, 0.01);
  k.use(M.reveal);
  if (!e0) k.jamb(f, s0, TIER0, TIER1, GD, 0, 1);
  if (!e1) k.jamb(f, s1, TIER0, TIER1, GD, 0, -1);
  k.flat(f, s0, s1, GD, 0, TIER0); k.flat(f, s0, s1, GD, 0, TIER1, true);
}

/** Granite fascias below and above the tiers, with a coping. */
function fascias(k: Kit, M: Mats, f: HeroFrame, gap?: [number, number, number]) {
  k.use(M.fascia);
  if (gap) { k.strip1(f, 0, SOF, gap[0], TIER0, 0); k.strip1(f, gap[1], SOF, f.len, TIER0, 0, gap[1]); k.use(M.stone).rect(f, gap[0], gap[2], gap[1], TIER0); }
  else k.strip1(f, 0, SOF, f.len, TIER0, 0);
  k.use(M.fascia).strip1(f, 0, TIER1, f.len, TOP, 0, 3.7);
  if (k.near) {
    k.use(M.trim).ledge(f, 0, TOP - 0.2, 0, f.len, TOP + 0.08, 0.1);
    k.use(M.reveal).rect(f, 0, TOP - 0.5, f.len, TOP - 0.42, 0.01);
  }
}

/** Red swallowtail banner hanging on a pier. */
function banner(k: Kit, f: HeroFrame, c: number) {
  const a = c - 0.55, b = c + 0.55, t = SOF - 0.02, y = t - 3.4, m = y + 0.42, map: [number, number, number, number] = [a, y, b, t];
  k.use(art('banner', 0.16, { tint: '#a03a40', glowColor: '#fff0e0' }));
  k.mapped(f, [[a, m], [b, m], [b, t], [a, t]], 0.03, map);
  k.mapped(f, [[a, y], [c, m + 0.01], [a, m + 0.01]], 0.03, map);
  k.mapped(f, [[b, y], [b, m + 0.01], [c, m + 0.01]], 0.03, map);
}

function pier(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, d0 = -PIERW, flag = false) {
  k.use(M.pier).rect(f, s0, -1, s1, SOF); k.use(M.pierIn).box(f, s0, -1, d0, s1, SOF, 0, 14);
  k.contact(f, (s0 + s1) / 2, d0 / 2, floorAt(s1) + 0.01, (s1 - s0) * 0.8, -d0 * 0.8, 0.45);
  if (flag) banner(k, f, (s0 + s1) / 2);
}

/** Soffit of one half bay with its two pairs of downlights. */
function soffit(k: Kit, f: HeroFrame, a: number, b: number, d0: number, d1: number, g = 1) {
  k.use(washed('soffit', '#c0bcb6', NIGHT.wash * 0.85 * g, { bounce: 0.5 })).flat(f, a, b, d0, d1, SOF, true);
  const c = (a + b) / 2;
  for (const q of [0.286, 0.714]) pair(k, f, c, d0 + (d1 - d0) * q, SOF, 1.5);
  k.light(k.p(f, c, SOF - 0.6, (d0 + d1) / 2), LAMPW, 0.5 * g, 7, [0, -1, 0], 1.2);
}

function bench(k: Kit, M: Mats, f: HeroFrame, s: number, d: number, y: number, len = 2.4) {
  k.use({ ...M.timber, tint: '#7a6048', glow: 0.04 }).box(f, s - len / 2, y + 0.41, d - 0.24, s + len / 2, y + 0.48, d + 0.24, 63);
  k.use(M.iron);
  for (const o of [-0.4, 0.4]) k.box(f, s + o * len - 0.04, y - 0.05, d - 0.2, s + o * len + 0.04, y + 0.41, d + 0.2, 15);
  k.contact(f, s, d, y + 0.06, len * 0.6, 0.5, 0.4);
}

/** Dark frame and mullions of a glazed front. */
function framing(k: Kit, M: Mats, f: HeroFrame, a: number, b: number, d: number, y: number, top: number, head: number) {
  k.use(M.darkF).box(f, a, top, d, b, head, d + 0.1, 33);
  const w = b - a, m = Math.max(2, Math.round(w / 1.5));
  for (let j = 0; j <= m; j++) { const x = Math.min(b - 0.04, Math.max(a + 0.04, a + (w * j) / m)); k.box(f, x - 0.04, y, d, x + 0.04, top, d + 0.08, 13); }
  k.box(f, a, y + 2.9, d, b, y + 2.97, d + 0.08, 49);
  k.box(f, a, y - 0.1, d, b, y + 0.1, d + 0.08, 17);
}

/** Glazed front at depth `d` with interior-mapped rooms behind. */
function glazed(k: Kit, M: Mats, f: HeroFrame, a: number, b: number, d: number, y: number, seed: number, lit: number, room: HeroRoom = 'lobby', top = SOF - 0.35) {
  const w = b - a, n = Math.max(1, Math.round(w / 6));
  for (let i = 0; i < n; i++) k.pane(f, a + (w * i) / n, y, a + (w * (i + 1)) / n, top, d, lobby(seed + i, lit * (i % 2 ? 0.92 : 1), { room }));
  k.use(M.wall).rect(f, a, -1, b, y, d);
  framing(k, M, f, a, b, d, y, top, top > SOF ? top + 0.8 : SOF);
}

interface Room { back: string; side?: string; left?: string; k?: number; depth?: number; top?: number; head?: number; open?: [boolean, boolean]; fit?: 'cafe' | 'model' | 'none' }

/** A room behind clear glass at depth `d`: photographed back and side walls, a lit ceiling and a few modelled fittings. */
function room(k: Kit, M: Mats, f: HeroFrame, a: number, b: number, d: number, y: number, o: Room) {
  const top = o.top ?? SOF - 0.35, head = o.head ?? SOF, back = d - (o.depth ?? RD), g = o.k ?? 1, w = b - a;
  const ceil = top + 0.25;
  k.use(indoor('#8c847c', 0.45 * g, { rough: 0.35 })).flat(f, a, b, back, d, y);
  k.use(indoor('#b0aaa2', 0.5 * g)).flat(f, a, b, back, d, ceil, true);
  const n = Math.max(1, Math.round(w / 10));
  k.use(inside(o.back, g));
  for (let i = 0; i < n; i++) k.rect(f, a + (w * i) / n, y, a + (w * (i + 1)) / n, ceil, back);
  const [o0, o1] = o.open ?? [false, false];
  if (!o0) {
    if (o.left) k.use(inside(o.left, g * 0.9)).mrect(F(Q(f, a, d), Q(f, a, back)), 0, y, d - back, ceil, 0, [-(d - back) * 0.5, y, (d - back) * 1.6, ceil]);
    else k.use(indoor('#a8a096', 0.5 * g)).jamb(f, a, y, ceil, back, d, 1);
  }
  if (!o1) {
    if (o.side) k.use(inside(o.side, g * 0.9)).mrect(F(Q(f, b, back), Q(f, b, d)), 0, y, d - back, ceil, 0, [-(d - back) * 0.6, y, (d - back) * 1.5, ceil]);
    else k.use(indoor('#a8a096', 0.5 * g)).jamb(f, b, y, ceil, back, d, -1);
  }
  k.use(lamp(0.9, LAMPW));
  for (let x = a + 1.2; x < b - 0.8; x += 2.4) for (const q of [0.3, 0.7]) { const z = back + (d - back) * q; k.flat(f, x - 0.5, x + 0.5, z - 0.08, z + 0.08, ceil - 0.02, true); }
  const mid = (a + b) / 2;
  if (o.fit === 'cafe') {
    for (const t of [0.28, 0.68]) {
      const [px, pz] = Q(f, a + w * t, d - 1.3);
      k.use(indoor('#a88458', 0.5 * g)).cyl(px, pz, 0.45, y + 0.72, y + 0.77, 12);
      k.use(M.iron).cyl(px, pz, 0.04, y, y + 0.72, 6, 0.04, false);
      for (const s of [-0.8, 0.8]) k.use(indoor('#7a5c40', 0.4 * g)).box(f, a + w * t + s - 0.22, y, d - 1.52, a + w * t + s + 0.22, y + 0.46, d - 1.08, 29);
    }
  } else if (o.fit === 'model') {
    const hw = Math.min(1.8, w * 0.25);
    k.use(indoor('#d8d6d0', 0.6 * g)).box(f, mid - hw, y, d - 2.6, mid + hw, y + 0.85, d - 1.2, 29);
    const r = new Rng(Math.round(a * 10));
    k.use(indoor('#c8c2b6', 0.5 * g));
    for (let i = 0; i < 16; i++) { const x = mid - hw + 0.15 + r.range(0, 2 * hw - 0.5), z = d - 2.5 + r.range(0, 1.0); k.box(f, x, y + 0.85, z, x + 0.2, y + 0.95 + r.range(0, 0.5), z + 0.2, 29); }
  }
  k.use(M.clear).rect(f, a, y, b, top, d);
  k.use(M.wall).rect(f, a, -1, b, y, d);
  framing(k, M, f, a, b, d, y, top, head);
}

function wallArt(k: Kit, M: Mats, f: HeroFrame, tile: string, a: number, b: number, d: number, g = 1) {
  k.use(art(tile, NIGHT.wash * g)).rect(f, a, SOF - WALLH, b, SOF, d);
  k.use(M.wall).rect(f, a, -1, b, SOF - WALLH, d);
}

/** Sloping floor strip along a frame. */
function floor(k: Kit, f: HeroFrame, a: number, b: number, d0: number, d1: number, ya: number, yb: number) {
  k.quad(k.p(f, a, ya, d1), k.p(f, b, yb, d1), k.p(f, b, yb, d0), k.p(f, a, ya, d0));
}

function rail(k: Kit, M: Mats, f: HeroFrame, a: number, b: number, d: number, ya = floorAt(a), yb = floorAt(b)) {
  const Y = (s: number) => ya + ((yb - ya) * (s - a)) / (b - a);
  k.use(M.steel);
  for (const [h, r] of [[1.0, 0.04], [0.7, 0.03]]) k.rod(k.p(f, a, ya + h, d), k.p(f, b, yb + h, d), r, 5);
  const n = Math.max(1, Math.round((b - a) / 1.8));
  for (let i = 0; i <= n; i++) { const s = a + ((b - a) * i) / n; k.box(f, s - 0.035, Y(s), d - 0.035, s + 0.035, Y(s) + 1, d + 0.035, 15); }
}

const SPLITR = NWD + RD; // where the corner room ends along the front

/** A recessed exhibition bay between two return cheeks. The cheek facing the approaching traffic carries a mural. */
function alcove(k: Kit, M: Mats, f: HeroFrame, i: number, a: number, b: number, back: number, g: number) {
  const c = -PIERD, y = floorAt((a + b) / 2);
  wallArt(k, M, f, `w${i}`, a, b, back, g);
  const R = F(Q(f, b, back), Q(f, b, c)), L = F(Q(f, a, c), Q(f, a, back));
  wallArt(k, M, R, `c${i}`, 0, R.len, 0, g * 1.1);
  k.use(M.wall).rect(L, 0, -1, L.len, SOF);
  bench(k, M, f, a + (b - a) * 0.55, back + 0.6, y - 0.03, i % 2 ? 3.2 : 2.4);
}

function colonnade(k: Kit, M: Mats, f: HeroFrame) {
  const back = -DEPTH;
  for (let i = 0; i < BAYS; i++) {
    const x = i * BAY, y1 = floorAt(x + BAY), x0 = i ? x : -1.2;
    k.use(M.floor); floor(k, f, x0, x + BAY, back, APRON, floorAt(x0), y1);
    k.use(M.skirt).quad(k.p(f, x0, -1, APRON), k.p(f, x + BAY, -1, APRON), k.p(f, x + BAY, y1, APRON), k.p(f, x0, floorAt(x0), APRON));
    pier(k, M, f, i ? x - PIERW / 2 : 0, i ? x + PIERW / 2 : CORNER, i === 0 ? -CORNER : i === 1 ? -1.4 : -PIERD, true);
    k.use(M.darkF).rect(f, i ? x + PIERW / 2 : CORNER, SOF, x + BAY - PIERW / 2, SOF + 0.14, 0.01);
    for (const h of [0, 1]) soffit(k, f, x + h * BAY / 2, x + (h + 1) * BAY / 2, back, 0);
    if (i >= 2) alcove(k, M, f, i - 2, x + PIERW / 2, x + BAY - PIERW / 2, back, [1, 1.05, 1, 1.1, 1.2][i - 2]);
  }
  room(k, M, f, SPLITR, 2 * BAY - PIERW / 2, back, floorAt(0) - 0.02, { back: 'model', side: 'hall', fit: 'model', depth: 4.5 });
  // the cheek closing the gallery bay
  wallArt(k, M, F(Q(f, 2 * BAY - PIERW / 2, back), Q(f, 2 * BAY - PIERW / 2, -PIERD)), 'c5', 0, DEPTH - PIERD, 0);
  // steps and a railed ramp at the raised northwest corner
  k.use(M.pave);
  for (let i = 1; i <= 3; i++) k.box(f, 2, -1, APRON, 8, floorAt(5) - i * 0.16, APRON + i * 0.34);
  const r0 = 8, r1 = 18.5, ya = floorAt(r0), yb = groundAt(r1, 3) + 0.05;
  k.use(M.pave); floor(k, f, r0, r1, APRON, APRON + 1.7, ya, yb);
  k.use(M.kerb).quad(k.p(f, r0, -1, APRON + 1.7), k.p(f, r1, -1, APRON + 1.7), k.p(f, r1, yb, APRON + 1.7), k.p(f, r0, ya, APRON + 1.7));
  k.jamb(f, r0, -1, ya, APRON, APRON + 1.7, -1);
  rail(k, M, f, r0 + 0.1, r1 - 0.1, APRON + 1.6, ya, yb);
  rail(k, M, f, r0 + 1.5, r1 - 0.1, APRON + 0.1, ya + ((yb - ya) * 1.5) / (r1 - r0), yb);
  // planting beds
  for (const [a, b] of BEDS) {
    const ha = bedAt(a), hb = bedAt(b);
    k.use(M.kerb).quad(k.p(f, a, -1, BED_OUT), k.p(f, b, -1, BED_OUT), k.p(f, b, hb, BED_OUT), k.p(f, a, ha, BED_OUT));
    k.jamb(f, a, -1, ha, BED_IN, BED_OUT, -1); k.jamb(f, b, -1, hb, BED_IN, BED_OUT, 1);
    k.use(M.soil); floor(k, f, a, b, BED_IN, BED_OUT, ha, hb);
  }
  // end wall of the colonnade
  const e = SPLIT - PIERW / 2, ye = floorAt(SPLIT);
  k.use(M.pier).rect(f, e, -1, DRIVE0, SOF);
  k.use(M.pierIn).jamb(f, e, -1, SOF, -PIERD, 0, -1);
  k.use(M.pave); floor(k, f, SPLIT, DRIVE0, 0, APRON, ye, floorAt(DRIVE0));
  k.use(M.skirt).rect(f, SPLIT, -1, DRIVE0, ye, APRON);
  k.use(art('plaque', 0.25, { tint: '#46484c' })).rect(f, SPLIT + 0.9, ye + 2.1, SPLIT + 2.7, ye + 2.78, 0.03);
}

const DH = 6.4; // head of the drive-through

function drive(k: Kit, M: Mats, f: HeroFrame, wid: number) {
  const a = DRIVE0, b = DRIVE1, y = floorAt((a + b) / 2), yb = y + 0.6, end = -wid + 2;
  const Y = (d: number) => y + ((yb - y) * Math.max(0, -d)) / wid;
  k.use(M.drive).quad(k.p(f, a, y, APRON), k.p(f, b, y, APRON), k.p(f, b, Y(end), end), k.p(f, a, Y(end), end));
  k.use(M.skirt).rect(f, a, -1, b, y, APRON);
  k.use(M.ceil).flat(f, a, b, end, 0, DH, true);
  const L = F(Q(f, a, 0), Q(f, a, end)), R = F(Q(f, b, end), Q(f, b, 0)), len = -end;
  k.use(M.pier).box(f, b, -1, -wid, PLEN, SOF, 0, 9);
  k.use(M.pierIn).rect(L, 0, y - 0.5, 2.4, DH); k.rect(R, len - 1.6, y - 0.5, len, DH);
  k.use(washed('wash', '#b8b6b2', NIGHT.wash * 0.8)).rect(L, 2.4, y - 0.1, 7, DH);
  glazed(k, M, L, 7, len, 0, Y(-12), 48, 0.5, 'lobby', DH - 0.8);
  // the gallery entrance on the far cheek, which the chase camera sees
  const c1 = len - 1.6, c0 = c1 - 7.4;
  k.use(art('w6', NIGHT.wash * 1.2)).rect(R, c0, y + 0.4, c1, y + 5.0);
  k.use(M.wall).rect(R, c0, y - 0.5, c1, y + 0.4); k.rect(R, c0, y + 5.0, c1, DH);
  room(k, M, R, 0, c0, 0, y + 0.45, { back: 'lobby', side: 'lobby2', depth: 3.0, top: DH - 0.8, head: DH, k: 1.2 });
  room(k, M, f, a, b, end, Y(end), { back: 'lobby2', depth: 1.8, top: DH - 0.8, head: DH, k: 1.1 });
  k.use(lamp(0.9));
  for (let x = a + 1.6; x < b - 1; x += 2.6) for (let d = -1.5; d > end + 0.5; d -= 2.4) k.flat(f, x - 0.3, x + 0.3, d - 0.3, d + 0.3, DH - 0.02, true);
  for (const x of [a + 4, b - 4]) for (const d of [-3, -10, -16]) k.light(k.p(f, x, DH - 0.8, d), LAMPW, 0.9, 11);
  // kerbed drop-off walk with round columns
  k.use(M.pave).box(f, b - 3, y - 0.5, end, b, y + 0.55, -2.4, 21);
  for (const d of [-11, -16]) { const [px, pz] = Q(f, b - 2.4, d); k.use(paint('#c0beba', { glow: 0.1, glowColor: LAMPW })).cyl(px, pz, 0.4, y, DH, 14, 0.4, false); }
  // freestanding name letters on a rail over the hedge before the drive
  const { u0: nx, u1: nx1, v: nd } = SIGN, ny = floorAt(nx + 3) + SIGN.h;
  k.use(M.soil).box(f, nx - 0.5, -1, nd - 1.0, nx1 + 0.6, floorAt(nx + 3) + 0.05, nd + 1.2, 29);
  k.use(paint('#4e4844', { fill: 0.2, rough: 0.8 })).box(f, nx - 0.2, floorAt(nx + 3), nd - 0.3, nx1 + 0.2, ny, nd + 0.2, 29);
  letters(k, f, nx, ny, nd, (nx1 - nx) / LETTERS_W);
}

/** Extruded stainless letters. */
function letters(k: Kit, f: HeroFrame, s: number, h: number, d: number, sc: number) {
  const ring = (r: number[]): Vec2[] => { const o: Vec2[] = []; for (let i = 0; i < r.length; i += 2) o.push([s + r[i] * sc, h + r[i + 1] * sc]); return o; };
  const face3 = paint('#d4d6d6', { rough: 0.4, metal: 0.3, detail: 0, glow: 0.18, glowColor: '#fff2e2' }), side = paint('#8a8e90', { rough: 0.45, metal: 0.3, detail: 0, glow: 0.08, glowColor: '#fff2e2' });
  const n = N3(f), pos: Vec3[] = [], idx: number[] = [];
  k.use(side);
  for (const g of LETTERS) {
    const [outer, ...holes] = g.map(ring), t = triangulate(outer, holes), o = pos.length;
    for (const [x, y] of t.pts) pos.push(k.p(f, x, y, d));
    for (let i = 0; i < t.idx.length; i += 3) {
      const [A, B, C] = [t.pts[t.idx[i]], t.pts[t.idx[i + 1]], t.pts[t.idx[i + 2]]];
      const ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
      idx.push(o + t.idx[i], o + t.idx[i + (ccw ? 1 : 2)], o + t.idx[i + (ccw ? 2 : 1)]);
    }
    for (const r of [outer, ...holes]) for (let i = 0; i < r.length; i++) {
      const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length];
      k.quad(k.p(f, x0, y0, d - 0.1), k.p(f, x1, y1, d - 0.1), k.p(f, x1, y1, d), k.p(f, x0, y0, d));
    }
  }
  k.use(face3);
  k.m.raw(pos, pos.map(() => n), pos.map(() => [0, 0] as Vec2), idx);
}

function front(k: Kit, M: Mats, f: HeroFrame, wid: number) {
  fascias(k, M, f, k.near ? [DRIVE0, DRIVE1, DH] : undefined);
  tiers(k, M, f, 0, DRIVE0, 5, GD + DEEP, 0.5);
  const c0 = PLEN - 2.2;
  k.use(M.stone2).rect(f, DRIVE0, TIER0, c0, TIER1);
  tiers(k, M, f, c0, PLEN, 6, 0.5, GD + DEEP, 0.6);
  if (!k.near) {
    k.pane(f, 0, 0, SPLIT, SOF, -1.5, lobby(3, 0.6, { cell: [BAY, SOF], litShare: 1, frame: [0.17, 0.15], frameColor: GREY }));
    k.use(M.ceil).flat(f, 0, SPLIT, -1.5, 0, SOF, true);
    k.use(M.stone).rect(f, SPLIT, -1, DRIVE0, SOF); k.rect(f, DRIVE1, -1, PLEN, SOF);
    k.pane(f, DRIVE0, 0, DRIVE1, SOF, -1.5, lobby(4, 0.5));
    return;
  }
  colonnade(k, M, f); drive(k, M, f, wid);
}

function northwest(k: Kit, M: Mats, f: HeroFrame) {
  const W = f.len;
  fascias(k, M, f);
  tiers(k, M, f, 0, W, 7, 0, GD + DEEP);
  if (!k.near) { k.pane(f, 0, 0, W, SOF, 0, lobby(8, 0.6, { frame: [0.2, 0.15], frameColor: GREY })); return; }
  const a = 2.2, b = W - DEPTH, y = floorAt(0), mid = 7.4;
  k.use(M.pier).rect(f, 0, -1, a, SOF);
  k.use(M.pierIn).jamb(f, a, -1, SOF, -NWD, 0, 1);
  wallArt(k, M, F(Q(f, a, 0), Q(f, a, -NWD)), 'c6', 0, NWD, 0.02, 1.1);
  pier(k, M, f, mid, mid + PIERW);
  k.use(M.darkF).rect(f, a, SOF, mid, SOF + 0.12, 0.01); k.rect(f, mid + PIERW, SOF, W - CORNER, SOF + 0.12, 0.01);
  k.use(M.pierIn).jamb(f, 0, -1, SOF, -NWD, 0, -1);
  k.use(M.floor).flat(f, a, b + 0.1, -NWD, 1.2, y - 0.005);
  k.use(M.skirt).rect(f, a, -1, W + APRON, y, 1.2);
  for (let i = 1; i <= 3; i++) k.use(M.pave).box(f, a + 1, -1, 1.2, W - 2, y - i * 0.16, 1.2 + i * 0.34);
  const n = 3;
  for (let i = 0; i < n; i++) soffit(k, f, a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n, -NWD, 0);
  room(k, M, f, a, b, -NWD, y - 0.02, { back: 'cafe', left: 'cafe', open: [false, true], fit: 'cafe' });
  // the same room opens onto the front
  const g = F(Q(f, b, -NWD), Q(f, b, -SPLITR));
  k.use(M.clear).rect(g, 0, y - 0.02, g.len, SOF - 0.35, 0);
  framing(k, M, g, 0, g.len, 0, y - 0.02, SOF - 0.35, SOF);
}

function others(k: Kit, M: Mats, wid: number) {
  const se = face(S1, F1, S1, BACK), rear = face(S1, BACK, S0, BACK);
  k.use(M.stone).rect(se, 0, SOF, wid, TOP);
  if (k.near) {
    k.use(M.bladesFar).rect(se, 0, TIER0, 2.2, TIER1, 0.3); k.rect(se, wid - 3, TIER0, wid - 1, TIER1, 0.2);
    k.use(art('gallery', 0.3, { tint: '#348084' })).rect(se, 6.5, 10.6, 14.5, 13.1, 0.08);
  } else k.use(M.stone).rect(se, 0, -1, wid, SOF);
  k.use(M.stone).rect(rear, 0, -1, rear.len, TOP);
}

/** Glazed link between tower and podium. */
function link(k: Kit, M: Mats) {
  const a = 8, b = 61, top = TIER1;
  k.use(M.roof).cap(boxR(a, 0, b, BACK), top);
  const f = face(a, 0, a, BACK);
  if (!k.near) { k.pane(f, 0, -1, BACK, top, 0, teal(70, 0.5, { cell: [BACK, 3.6], litShare: 0.4 })); return; }
  TIERS.forEach(([y0, y1], i) => {
    k.pane(f, 0, y0, BACK, y1, 0, teal(72 + i, [0.4, 0.3, NIGHT.dusk][i], { bars: [4, 1], kelvin: 4800 }));
    if (i < 2) k.use(M.spandrel).rect(f, 0, y1, BACK, TIERS[i + 1][0], 0);
  });
  k.use(M.cast).rect(f, 0, TIER0, BACK, TIER1, 0.04);
  k.use(M.stone).box(f, 0, SOF, -1.2, BACK, TIER0, 0, 33);
  glazed(k, M, f, 0, BACK, -1.2, 0.6, 75, 0.5);
  k.use(M.pave).quad(k.wp(P(S0 - 1.2, 0), 0.6), k.wp(P(S0 - 1.2, BACK + 2.2), 0.5), k.wp(P(a + 1.2, BACK + 2.2), 0.62), k.wp(P(a + 1.2, 0), 0.75));
  k.use(M.pierIn).quad(k.wp(P(S0 - 1.2, 0), -1), k.wp(P(S0 - 1.2, BACK + 2.2), -1), k.wp(P(S0 - 1.2, BACK + 2.2), 0.5), k.wp(P(S0 - 1.2, 0), 0.6));
  pair(k, f, BACK / 2, -0.6, SOF);
  k.light(k.p(f, BACK / 2, SOF - 0.6, -0.4), LAMPW, 0.6, 7);
  k.use(M.stone).rect(face(b, BACK, b, 0), 0, -1, BACK, top);
}

/** Open slatted canopy rising toward the street over a dark clerestory. */
function canopy(k: Kit, M: Mats, f: HeroFrame, e0: number, e1: number, c0: number, c1: number, seed: number) {
  const a = -e0, b = f.len + e1, o = 1.8, i = -4.4, set = 3.2;
  const y = (d: number) => CANOPY - ((o - d) / (o - i)) * 1.1;
  const yc = y(-set);
  k.use(M.band).box(f, a, y(o) - 0.34, o - 0.25, b, y(o), o, 61);
  if (k.far) { k.use(M.dark).rect(f, c0, TOP, c1, yc - 0.3, -set); return; }
  const r = new Rng(seed), m = Math.max(1, Math.round((c1 - c0) / 8.6)), w = (c1 - c0) / m;
  for (let j = 0; j < m; j++) k.pane(f, c0 + j * w, TOP, c0 + (j + 1) * w, yc - 0.3, -set, teal(seed * 20 + j, r.chance(0.15) ? 0.25 : NIGHT.dusk * 0.7, { bars: [6, 1], kelvin: 5000 }));
  k.use(M.blade).box(f, c0, yc - 0.4, -set - 0.2, c1, yc - 0.05, -set + 0.1, 33);
  const slope = (d0: number, d1: number, off: number, up: boolean) => k.quadT(k.p(f, a, y(d0) + off, d0), k.p(f, b, y(d0) + off, d0), k.p(f, b, y(d1) + off, d1), k.p(f, a, y(d1) + off, d1), [0, up ? 1 : -1, 0]);
  if (!k.near) { k.use(M.bladeU); slope(i, o, -0.15, false); slope(i, o, -0.1, true); return; }
  for (let d = i; d < o - 0.5; d += 0.55) {
    const e = d + 0.28;
    k.use(M.postS); slope(d, e, -0.14, false);
    k.use(M.blade); slope(d, e, -0.07, true);
    k.rect(f, a, y(e) - 0.14, b, y(e) - 0.07, e);
  }
  for (let s = a + 0.2; s < b; s += 2.15) {
    for (const [q, dir] of [[s - 0.06, -1], [s + 0.06, 1]] as const) k.use(M.postS).quadT(k.p(f, q, y(i) - 0.4, i), k.p(f, q, y(o) - 0.34, o - 0.2), k.p(f, q, y(o) - 0.12, o - 0.2), k.p(f, q, y(i) - 0.14, i), T3(f, dir));
    k.use(M.bladeU).quadT(k.p(f, s - 0.06, y(i) - 0.4, i), k.p(f, s + 0.06, y(i) - 0.4, i), k.p(f, s + 0.06, y(o) - 0.34, o - 0.2), k.p(f, s - 0.06, y(o) - 0.34, o - 0.2), [0, -1, 0]);
    if (Math.round(s / 2.15) % 2 === 0 && s > c0 && s < c1) k.use(M.post).box(f, s - 0.08, TOP, -set + 0.05, s + 0.08, yc - 0.35, -set + 0.2, 13);
  }
}

export function podium(k: Kit, M: Mats) {
  const fr = face(S0, F0, S1, F1), nw = face(S0, BACK, S0, F0), wid = F1 - BACK;
  front(k, M, fr, wid); northwest(k, M, nw); others(k, M, wid); link(k, M);
  const ring: Vec2[] = [P(S0, F0), P(S1, F1), P(S1, BACK), P(S0, BACK)];
  k.use(M.roof).cap(ring, TOP);
  canopy(k, M, fr, 1.8, 1.8, 3.2, PLEN - 3.2, 3); canopy(k, M, nw, 0.5, -4.4, 0.5, nw.len - 3.2, 4);
}
