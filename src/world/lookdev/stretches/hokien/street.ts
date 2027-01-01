import type { CrowdPath } from '../../../crowds/api';
import type { Corner } from '../../mm/furama-corner/corner';
import { M, Rng, S, Xf, type G, type V } from '../../stretch/dress/geo';
import { turnEdge, turnSign, type Turn } from '../../../trackside/it/southbridge-crest/turn';
import { car, carton, roadLight } from '../../stretch/dress/props';
import type { Site } from '../../stretch/dress/site';
import { AT, S0, S1, fitHook } from './plan';
import { TREES } from './plants';
import { beacon, bigBin, bike, blockBarrier, chevron, cornerBarrier, crowdBarrier, flagPole, globeLamp, grandstand, marshalPost, moduleAt, postSign } from './props';
import { WALK } from './road';

export interface Ground {
  /** Metres of open ground outside the corridor. */
  free(s: number, side: number): number;
  /** Depth of the footway drawn here. */
  walk(s: number, side: number): number;
  plant(k: string, p: V, scale: number, rot?: number): void;
  /** True when the hotel's own model and its hedges stand on the right. */
  hotel: boolean;
  /** Takes over the race dressing before the first turn. */
  turn?: Turn | null;
}

const inR = (s: number, r: readonly [number, number], pad = 0) => s > r[0] - pad && s < r[1] + pad;
const alongX = (f: Xf) => Math.atan2(-f.x[2], f.x[0]);

export function dressStreet(site: Site, G0: Ground, calm: Corner | null = null) {
  const R = site.route, r = site.rng, paths: CrowdPath[] = [];
  const at = (s: number, layer: Parameters<Site['g']>[0] = 'props') => { site.at(s); return site.g(layer); };
  const lift = (s: number, side: number) => (G0.walk(s, side) > 0 ? WALK : 0);
  const face = (s: number, side: number, e: number) => R.face(s, side, e, lift(s, side));
  /** Frame facing oncoming drivers. */
  const toward = (s: number, side: number, e: number) => { const p = R.out(s, side, e, lift(s, side)), q = R.out(s - 5, side, e); return Xf.facing(p, q[0] - p[0], q[2] - p[2]); };
  const taken: [number, number][] = [];
  const clear = (s: number, side: number, d: number) => !taken.some(([t, sd]) => sd === side && Math.abs(t - s) < d);
  const take = (s: number, side: number) => taken.push([s, side]);

  // ---- fixed features first
  for (const [s, side] of [[AT.entryZebra - 2, 1], [AT.entryZebra - 2, -1], [AT.zebra - 2.2, 1], [AT.zebra - 2.2, -1]] as const) {
    const g = at(s); g.f = toward(s, side, 0.9); if (!fitHook.on || s < 400) beacon(site, g); take(s, side);
  }
  // Mapped lamp columns on the right.
  for (const s of [304, 335, 371, 414, 454, 494]) { const g = at(s); g.f = face(s, -1, 0.75); roadLight(site, g, 9.5); take(s, -1); }
  for (const [s, side] of [[322, 1], [398, 1], [346, -1], [404, -1]] as const) { const g = at(s); g.f = toward(s, side, 0.8); postSign(site, g, 'park', 0.5, 1.0, 1.9); take(s, side); }
  { const g = at(306); g.f = toward(306, -1, 1.2); postSign(site, g, 'name', 1.3, 0.33, 2.5); take(306, -1); }
  { const g = at(318); g.f = toward(318, -1, 0.9); postSign(site, g, 'noentry', 0.6, 0.6, 2.2); take(318, -1); }
  { const g = at(492); g.f = toward(492, -1, 1.3); postSign(site, g, 'name', 1.3, 0.33, 2.5); take(492, -1); }

  // ---- race cues
  const boards = [273, 280, 287, 294, 497, 504, 511, 518, 525, 532];
  for (const [s, side] of [[262, 1], [318, -1], [392, -1], [441, 1], [475, 1]] as const) { const g = at(s); g.f = face(s, side, 0.9); marshalPost(site, g); take(s, side); }
  let fi = 0;
  for (const [s, side] of [[252, -1], [262, -1], [272, -1], [312, -1], [356, -1], [390, -1], [424, -1], [444, 1], [460, 1], [500, -1], [508, -1], [334, 1], [358, 1], [432, 1], [475, -1]] as const) {
    const g = G0.turn?.owns(s) ? G0.turn.old : at(s); g.f = toward(s, side, 0.9); const k = fi++ % 3; if (!calm?.has(s)) flagPole(site, g, k); take(s, side);
  }
  // Scaffold stands on the outside of the last corner, where the closed junction leaves room.
  const stands: [number, number][] = [];
  for (const [a, b] of [[500, 512], [516, 528]]) {
    let room = 10; for (let s = a; s <= b; s += 2) room = Math.min(room, G0.free(s, 1));
    if (room < 8) continue;
    const g = at(a, 'barrier'), [f, w] = moduleAt(site, a, b, 1, 3.4); g.f = f;
    if (calm) calm.stand(g, w - 1, 4); else grandstand(site, g, w - 1, 4, a); stands.push([a - 1, b + 1]);
  }
  // Boards stand above the heads of a standing crowd, and low on the barrier in front of a stand.
  const low = (s: number) => stands.some((r) => inR(s, r));
  for (const s of boards) { if (calm?.has(s)) continue; if (G0.turn?.owns(s)) { chevron(site, G0.turn.old, s, 1.3, lift(s, 1)); turnSign(site, G0.turn, s, lift(s, 1)); continue; } const g = at(s, 'barrier'); if (low(s)) chevron(site, g, s, 1.0, 0, 1.05); else chevron(site, g, s, 1.3, lift(s, 1)); }

  // ---- edge barriers
  for (const side of [1, -1]) {
    const corner = (s: number) => side > 0 && ((s > 268 && s < 298) || s > 492);
    for (let s = S0 + 1, i = 0; s < S1 - 3; i++) {
      const L = corner(s) ? 3 : 2.5, T = G0.turn?.owns(s) ? G0.turn : null, g = T ? T.old : at(s, 'barrier');
      const [f, w] = moduleAt(site, s, s + L, side, corner(s) ? 0.35 : 0.3, lift(s + 1, side)); g.f = f;
      if (T) { T.aside(s, () => (corner(s) ? cornerBarrier(site, g, w, i) : blockBarrier(site, g, w, i))); turnEdge(site, T, s, L, side, lift(s + 1, side)); }
      else if (calm?.has(s)) {
        // The earlier barriers drew from the shared stream; keep what follows in place.
        if (corner(s) || (s > 470 && side > 0) || s > 494) r.next();
        calm.edge(g, s, side, w);
      } else if (corner(s)) cornerBarrier(site, g, w, i);
      else if (s < 300 || (s > 470 && side > 0) || s > 494) blockBarrier(site, g, w, i);
      else crowdBarrier(site, g, w, Math.floor(i / 2) % 4 < 2 && !(side > 0 && s > 442 && s < 462) && !(side < 0 && s > 308 && s < 430 && Math.floor(i / 8) % 2 === 1) ? Math.floor(i / 8) * 2 + (Math.floor(i / 2) % 4) + (side > 0 ? 0 : 3) : -1);
      s += L;
    }
  }

  calm?.dress();

  // ---- trees
  const tree = (s: number, side: number, e: number, k = r.r(0.92, 1.08)) => {
    if (!clear(s, side, 2.2)) s += 2.6;
    G0.plant(r.pick(TREES), face(s, side, e).o, k); take(s, side);
  };
  // Joined crowns on both sides at the spacing the tree survey records.
  for (let s = 303; s < 352; s += r.r(6.2, 7.2)) tree(s, 1, 1.1);
  for (let s = 371; s < 431; s += r.r(6.5, 7.5)) tree(s, 1, 1.2);
  // The right row breaks only at the two service aprons.
  for (const s of [302, 309, 321, 332]) tree(s, -1, 1.6, r.r(0.95, 1.05));
  for (let s = 338; s < 374; s += r.r(5.8, 6.6)) tree(s, -1, 1.6);
  for (let s = 386.5; s < 436; s += r.r(5.8, 6.6)) tree(s, -1, 1.6);
  for (let s = 448; s < 481; s += r.r(6, 7)) tree(s, -1, 1.4);
  tree(506, -1, 5); tree(513, -1, 7);
  tree(361, 1, 9, 1.0);

  // ---- beds
  const beds: [number, number, number, number, number][] = [];
  const bed = (a: number, b: number, side: number, e: number, k: string, back?: string) => {
    beds.push([a - 0.5, b + 0.5, side, e - 0.9, e + (back ? 2.3 : 0.9)]);
    for (let s = a + 1.2; s < b - 1; s += 2.4) {
      const f = face(s, side, e);
      if (k === 'hedge') G0.plant(k, f.o, 1, alongX(f));
      else for (let j = -1; j <= 1; j++) G0.plant(k, f.p(j * 0.8 + r.r(-0.15, 0.15), 0, r.r(-0.15, 0.15)), r.r(1.0, 1.25));
      if (back) for (let j = -1; j <= 1; j += 2) G0.plant(back, f.p(j * 0.6 + r.r(-0.2, 0.2), 0, -1.1 - r.r(0, 0.2)), r.r(1.2, 1.4));
    }
  };
  // Along the hotel, runs of shrubs alternate with pockets of spectators.
  const runs: [number, number][] = [[332, 337], [352, 357], [366, 371], [387, 392], [408, 413]];
  for (const [a, b] of runs) {
    beds.push([a - 0.2, b + 0.2, -1, 0, 9]);
    for (let s = a + 1.2; s < b - 0.8; s += 2.4) { const f = face(s, -1, 1.15); G0.plant('hedge', f.o, 1.3, alongX(f)); }
    for (let s = a + 1.2; s < b - 1; s += 1.4) G0.plant(r.p(0.6) ? 'broad' : 'ixora', face(s, -1, 1.8).o, r.r(0.9, 1.1));
  }
  bed(250, 270, -1, 3.6, 'hedge', 'fern');
  bed(276, 296, -1, 3.6, 'hedge');
  if (!G0.hotel) { bed(306, 322, -1, 2.5, 'hedge'); bed(326, 374, -1, 2.5, 'hedge'); bed(385, 418, -1, 2.5, 'hedge'); }
  bed(443, 453, 1, 1.2, 'ti', 'ti'); bed(453, 462, 1, 1.3, 'hedge', 'ti');
  bed(481, 494, 1, 1.2, 'ti', 'ti');
  bed(458, 472, -1, 2.6, 'hedge');
  bed(486, 511, -1, 1.2, 'hedge', 'fern');
  for (const s of [448, 458, 489]) { const g = at(s); g.f = face(s, 1, 2.6); if (!fitHook.on) globeLamp(site, g); }

  // Side lane between Fook Hai and Hong Lim: motorbikes, bins and cartons.
  {
    const g = at(359);
    for (let i = 0; i < 9; i++) { g.f = face(355.5, 1, 3.2 + i * 1.15); bike(site, g, 0, 0, r.r(-0.15, 0.15) + 0.3); }
    for (let i = 0; i < (site.hi ? 7 : 4); i++) { g.f = face(363.6, 1, 6 + i * 1.2); bike(site, g, 0, 0, Math.PI + r.r(-0.15, 0.15)); }
    g.f = face(363.4, 1, 3.6).at(0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) bigBin(site, g, i * 1.5, -0.2, r.r(-0.1, 0.1));
    for (let i = 0; i < 5; i++) carton(site, g, 4.6 + (i % 3) * 0.55, i > 2 ? 0.45 : 0, -0.3, 1.2);
    g.f = face(359.5, 1, 5); site.person(g.f, 0, 0, 0.4, 'phone', { style: 'hawker' }); site.person(g.f, 1.2, -3, 2, 'talk', { style: 'hawker' }); site.person(g.f, 0.5, -3.6, -1, 'talk', { style: 'seniors' });
  }
  // Service lane beside Chinatown Point.
  {
    const g = at(438);
    for (let i = 0; i < 3; i++) { g.f = face(440.5, 1, 9 + i * 6).at(0, 0, 0, Math.PI / 2); car(site, g, [0xc8c8c4, 0x2a2c30, 0x8a8c90][i], i === 1); }
    g.f = face(435.5, 1, 8).at(0, 0, 0, Math.PI / 2); car(site, g, 0xd0d0cc, true);
  }

  // ---- covered linkway over the crossing
  linkway(site, at(AT.link, 'overhead'), G0, !calm);

  // ---- spectators: loose rows behind the barriers. The crowd system thins them into groups.
  const q = new Rng(4242);
  const rows = (a: number, b: number, side: number, e0: number, depth = 2, fill = 0.8, gap = 0.75) => {
    for (let k = 0; k < depth; k++) for (let s = a + k * 0.35; s < b; s += gap) {
      // Groups of friends with gaps between them.
      const clump = 0.55 + 0.9 * (0.5 + 0.5 * Math.sin(s * 0.9 + side * 2 + Math.sin(s * 0.31) * 3));
      if (!q.p(fill * clump * (1 - k * 0.25))) continue;
      const ss = s + q.r(-0.15, 0.15), e = e0 + k * gap + q.r(0, 0.2 * gap / 0.75);
      if (e > G0.free(ss, side) - 0.35) continue;
      if (beds.some(([b0, b1, bs, e0, e1]) => bs === side && ss > b0 && ss < b1 && e > e0 && e < e1)) continue;
      if (!clear(ss, side, 0.6)) continue;
      if (side > 0 && low(ss)) continue;
      if (side > 0 && e < 2.4 && boards.some((c) => Math.abs(c - ss) < 1.8) && e > 0.8) continue;
      site.person(face(ss, side, e), 0, 0, q.r(-0.3, 0.3), 'watch', { style: 'spectator' });
    }
  };
  rows(248, 269, 1, 0.9, 3, 1.3);
  rows(270, 297, 1, 2.5, 5, 1.3);
  rows(248, 299, -1, 1.0, 3, 1.4);
  rows(300, 353, 1, 0.8, 3, 2.5);
  rows(354, 366, 1, 1.0, 3, 1.0);
  rows(367, 430, 1, 0.9, 2, 1.0);
  rows(431, 443, 1, 1.0, 3, 3);
  rows(444, 462, 1, 3.9, 3, 1.2); rows(462, 470, 1, 1.0, 3, 1.2);
  rows(471, 480, 1, 1.0, 1, 1.2); rows(481, 493, 1, 3.8, 2, 1.2);
  rows(494, 538, 1, 2.6, 2, 1);
  rows(300, 374, -1, 0.75, 2, 3, 0.62); rows(385, 420, -1, 0.75, 2, 3, 0.68);
  rows(421, 458, -1, 1.0, 3, 3, 0.7); rows(470, 486, -1, 2.5, 1, 1);
  rows(470, 486, -1, 1.0, 2, 0.9); rows(500, 516, -1, 3.8, 2, 1.2);
  rows(481, 493, 1, 5.3, 1, 1.5); rows(495.5, 499, 1, 1.1, 2, 2, 0.65); rows(494, 499, 1, 4.1, 2, 1.5);
  // A few people on foot behind the beds.
  const walkway = (a: number, b: number, side: number, e: number) => {
    const points = []; for (let s = a; s <= b; s += 6) { const p = R.out(s, side, e, WALK); points.push({ x: p[0], y: p[1], z: p[2] }); }
    paths.push({ points, width: 1, both: true });
  };
  walkway(446, 460, 1, 6.5);
  return paths;
}

/** Steel and polycarbonate canopy across the road at Chinatown Point. */
function linkway(site: Site, g: G, G0: Ground, banner: boolean) {
  const R = site.route, s = AT.link, H = 6.2, D = 2.6;
  const f = R.across(s); g.f = f;
  // In this frame +x points to the right of travel.
  const xr = R.hw(s) + 0.9, xl = -(R.hw(s) + 1.2);
  const steel = () => g.metal(0x8e9296, 0.5);
  if (fitHook.on) {
    if (banner) {
      g.m(M['steel-dark'], 0x2a3040).bx(-2.7, H - 0.15, D + 0.12, 2.7, H + 1.25, D + 0.24, 0);
      g.img(site.img('race', 0), 0.2, S.atlas, 0xc8c8c8).panel(-2.6, H - 0.1, 2.6, H + 1.2, D + 0.25);
      // With the live switch the fitted linkway leaves these out.
      if (fitHook.bare) { g.m(M['steel-dark'], 0x3a3e44); for (const x of [-2, 2]) g.bx(x - 0.05, H + 0.2, 2.15, x + 0.05, H + 0.3, 2.74, 0); }
    }
    for (const x of [-4, 0, 4]) site.lamp(f.p(x, H - 1.5, 0), 0xfff4e8, 14, 10);
    return;
  }
  steel();
  for (const x of [xl, xr]) for (const z of [-D + 0.4, D - 0.4]) { g.cyl(x, 0, z, 0.13, H, 10, 0.13, false); g.m(M.concrete, 0x8a8a88).cyl(x, 0, z, 0.25, 0.6, 10); steel(); }
  for (const z of [-D + 0.4, D - 0.4]) g.bx(xl - 1.5, H, z - 0.1, xr + 1.2, H + 0.35, z + 0.1, 0);
  for (let x = xl - 1.5; x <= xr + 1.21; x += (xr - xl + 2.7) / 10) g.bx(x - 0.05, H + 0.35, -D, x + 0.05, H + 0.5, D, 0);
  g.m(S.cloth, 0x8c9094).grid(8, 2, (u, v) => [xl - 1.6 + u * (xr - xl + 2.9), H + 0.52 + Math.sin(v * Math.PI) * 0.35, D + 0.1 - v * (2 * D + 0.2)], 18, 5, true);
  // The sign hangs clear in front of the beams.
  if (banner) {
    g.m(M['steel-dark'], 0x2a3040).bx(-2.7, H - 0.15, D + 0.12, 2.7, H + 1.25, D + 0.24, 0);
    g.img(site.img('race', 0), 0.2, S.atlas, 0xc8c8c8).panel(-2.6, H - 0.1, 2.6, H + 1.2, D + 0.25);
    steel(); for (const x of [-2, 2]) g.bx(x - 0.05, H + 0.1, D - 0.4, x + 0.05, H + 0.2, D + 0.12, 0);
  }
  for (const x of [-4, 0, 4]) { g.glow(0xfff4e8, 5).bx(x - 0.6, H + 0.3, -0.08, x + 0.6, H + 0.34, 0.08, 4); site.lamp(f.p(x, H - 1.5, 0), 0xfff4e8, 14, 10); }
  // Roofed walkway along the left footway.
  const e = Math.min(2.6, G0.free(474, 1) - 0.6);
  for (let a = 462; a < 479; a += 3.4) {
    const [m, w] = moduleAt(site, a, a + 3.4, 1, e, WALK); g.f = m;
    const h = w / 2;
    steel(); g.cyl(-h, 0, 0.9, 0.08, 3.0, 8, 0.08, false); g.cyl(-h, 0, -0.9, 0.08, 3.2, 8, 0.08, false);
    g.bar([-h, 2.95, 1.2], [-h, 3.2, -1.2], 0.08, 0.14);
    g.bx(-h, 2.9, 0.85, h, 3.05, 0.95, 0); g.bx(-h, 3.1, -0.95, h, 3.25, -0.85, 0);
    g.m(M.corrugated, 0x8c9094).quad([-h, 3.12, 1.3], [h, 3.12, 1.3], [h, 3.42, -1.3], [-h, 3.42, -1.3]);
    g.m(M.panel, 0x9a9c9e).quad([-h, 3.36, -1.3], [h, 3.36, -1.3], [h, 3.06, 1.3], [-h, 3.06, 1.3], 0.6, 0.8);
    g.m(M.aluminium, 0x6e7276).bx(-h, 2.98, 1.28, h, 3.16, 1.34, 3);
    g.glow(0xfff4e8, 4).bx(-0.5, 3.14, -0.05, 0.5, 3.18, 0.05, 4);
  }
}
