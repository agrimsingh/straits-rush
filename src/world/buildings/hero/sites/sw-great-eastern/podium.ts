// The granite podium: tall gridded slots, bossed courses, an attic of open bays and pergolas, and the emblem on the chamfer.
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame } from '../../api';
import { storey } from './ground';
import type { Bay } from './ground';
import type { Hole, Kit } from './kit';
import { M, slotGlass, sunk, vary } from './look';
import { boss, logo, LOGO_ASPECT, louvres, rnd, splay, surround, xz } from './parts';
import { A0, CHAMFER, CHAMFER2, COURSE, DECK, EAST, EASTWING, PODIUM, REAR, ring, S0, S1, OPEN, TOP, WEST, WESTWING } from './plan';

const HW = 0.75, DEP = 0.6, H = S1 - S0, SPL = 0.2, ROWS = 10, RP = H / ROWS;
const B0 = OPEN + 1.0, B1 = (COURSE + A0) / 2 + 0.1; // boss heights

/** White gridded frame of one slot, centred on s = 0. */
function grid(k: Kit, rich: boolean) {
  return k.mod(rich ? 'slot' : 'slot2', (q) => {
    const L = LOCAL, g = -DEP, e = g + 0.12, V = rich ? 13 : 1, T = rich ? 33 : 1, ix = 0.4;
    if (rich) { q.use(M.trim); splay(q, L, [-HW, 0, HW, H], 0, SPL, SPL); }
    q.use(sunk(M.trim, 0.7)); q.reveal(L, -HW, 0, HW, H, g, rich ? -SPL : 0);
    q.use(M.white);
    q.box(L, -HW, 0, g, -HW + 0.1, H, e, 9); q.box(L, HW - 0.1, 0, g, HW, H, e, 5);
    for (const x of [-ix, ix]) q.box(L, x - 0.05, 0, g, x + 0.05, H, e + 0.02, V);
    for (let i = 0; i <= ROWS; i++) {
      const y = Math.min(H - 0.06, Math.max(0.06, i * RP));
      q.box(L, -HW, y - 0.05, g, HW, y + 0.05, e, T);
      if (i < ROWS && rich) for (const [a, b] of [[-HW, -ix], [ix, HW]]) q.box(L, a, i * RP + RP / 2 - 0.03, g, b, i * RP + RP / 2 + 0.03, e - 0.01, 33);
    }
    if (rich) {
      // Pale spandrel between the two storeys behind the slot.
      q.use(M.spandrel); q.rect(L, -HW, 2 * RP, HW, 4 * RP, g + 0.02);
      q.use(M.trim); q.box(L, -HW - SPL - 0.05, -SPL - 0.14, 0, HW + SPL + 0.05, -SPL, 0.14, 61);
    } else { q.use(M.trim); surround(q, L, [-HW, 0, HW, H], 0, 0.14, 0.08, true); }
  });
}

function slot(k: Kit, f: HeroFrame, c: number, rich: boolean) {
  const r = rnd(), lit = r.range(0.5, 0.8);
  if (!k.near) {
    k.use(sunk(M.trim)); k.reveal(f, c - HW, S0, c + HW, S1, -DEP, 0);
    k.pane(f, c - HW, S0, c + HW, S1, -DEP, slotGlass(r.int(1, 900), lit, { bars: [3, ROWS], frame: [0.02, 0.02], frameColor: '#a8a8a6', grade: { gain: 0.9, chroma: 0.3, bar: 0.1, recess: [0.5, 0.5] } }));
    return;
  }
  k.put(grid(k, rich), f, c, S0, 0);
  const seed = r.int(1, 9000);
  k.pane(f, c - HW, S0, c + HW, S0 + (rich ? 2 : 4) * RP, -DEP, slotGlass(seed, lit * 0.8, { room: 'office' }));
  k.pane(f, c - HW, S0 + 4 * RP, c + HW, S1, -DEP, slotGlass(seed + 1, lit, { room: 'meeting' }));
}

/** Projecting string courses and the coping. `e` mitres the ends. */
function courses(k: Kit, f: HeroFrame, e0: number, e1: number) {
  if (k.far) return;
  k.use(M.trim);
  const L = f.len;
  if (k.near) {
    k.mould(f, 0, L, [[0, COURSE - 0.2], [0.14, COURSE - 0.2], [0.14, COURSE - 0.08], [0.3, COURSE], [0.3, COURSE + 0.22], [0, COURSE + 0.3]], e0, e1);
    k.mould(f, 0, L, [[0, A0 - 0.25], [0.16, A0 - 0.25], [0.16, A0 - 0.1], [0.36, A0], [0.36, A0 + 0.26], [0, A0 + 0.34]], e0, e1);
    k.mould(f, 0, L, [[0, TOP - 0.45], [0.22, TOP - 0.38], [0.22, TOP], [-0.6, TOP]], e0, e1);
    // Shadow line under each course.
    k.use(sunk(M.band, 0.55)); k.rect(f, 0, COURSE - 0.32, L, COURSE - 0.2, 0.01); k.rect(f, 0, A0 - 0.37, L, A0 - 0.25, 0.01);
  } else {
    k.mould(f, 0, L, [[0, COURSE - 0.15], [0.3, COURSE - 0.15], [0.3, COURSE + 0.22], [0, COURSE + 0.22]], e0, e1);
    k.mould(f, 0, L, [[0, A0 - 0.2], [0.36, A0 - 0.2], [0.36, A0 + 0.26], [0, A0 + 0.26]], e0, e1);
    k.mould(f, 0, L, [[0, TOP - 0.4], [0.22, TOP - 0.4], [0.22, TOP], [-0.6, TOP]], e0, e1);
  }
}

type Attic = 'louvre' | 'open' | 'pergola' | 'solid';

function attic(k: Kit, f: HeroFrame, s0: number, s1: number, n: number, kind: Attic, rich: boolean) {
  if (kind === 'solid' || !n) { k.use(M.stone); k.rect(f, s0, A0, s1, TOP); return; }
  const p = (s1 - s0) / n, y0 = A0 + 0.5, y1 = TOP - 0.5, pw = kind === 'pergola' ? 0.7 : 0.55;
  if (k.far) {
    k.use(M.stone); k.rect(f, s0, A0, s1, y0); k.rect(f, s0, y1, s1, TOP);
    k.use(vary(M.stone, kind === 'louvre' ? 0.6 : 0.75)); k.rect(f, s0, y0, s1, y1); return;
  }
  const holes: Hole[] = Array.from({ length: n }, (_, i) => [s0 + i * p + pw, y0, s0 + (i + 1) * p - pw, y1]);
  k.use(M.stone); k.wall(f, s0, A0, s1, TOP, 0, holes);
  if (kind === 'louvre') {
    for (const o of holes) { k.use(sunk(M.trim, 0.8)); k.reveal(f, ...o, -0.8, 0); louvres(k, f, o, -0.5, 0.5); }
    return;
  }
  // Open bays over the roof terrace with plant rooms behind.
  const dep = kind === 'pergola' ? 5 : 2.3, th = 0.7;
  for (const [a, , b] of holes) {
    k.use(sunk(M.trim, 0.8)); k.reveal(f, a, y0, b, y1, -th, 0);
    if (!k.near) continue;
    k.use(M.alu); k.box(f, a, y0 + 0.8, -0.4, b, y0 + 0.85, -0.35, 49);
    for (let x = a + 1.2; x < b - 0.5; x += 1.4) k.bar(f, x, y0, x, y0 + 0.8, 0.05, -0.4, -0.35);
    if (kind === 'open' && rich) for (let z = -0.9; z > -dep + 0.3; z -= 0.4) k.box(f, a - pw, y1 + 0.1, z - 0.05, b + pw, y1 + 0.25, z + 0.05, 35);
  }
  const inner = frameOn(xz(f, s1, -th), xz(f, s0, -th));
  k.use(M.trim); k.wall(inner, 0, A0, s1 - s0, TOP, 0, holes.map(([a, b, c, e]) => [s1 - c, b, s1 - a, e]));
  k.use(M.plant); k.rect(f, s0, DECK, s1, TOP + 0.3, -dep);
  k.side(f, s0, -dep, -th, DECK, TOP, 1); k.side(f, s1, -dep, -th, DECK, TOP, -1);
  if (kind === 'pergola') {
    k.use(M.soffit); k.floor(f, s0, -dep, s1, -2.2, TOP + 0.3, true);
    k.use(M.plant); k.rect(f, s0, TOP + 0.3, s1, TOP + 0.7, -2.2); k.floor(f, s0, -dep, s1, -2.2, TOP + 0.7);
  }
  for (const [a, , b] of holes) {
    k.use(sunk(M.plant, 0.65)); k.rect(f, a + 0.5, DECK + 0.6, b - 0.5, DECK + 1.5, -dep + 0.03);
    if (k.near) { k.use(M.plant); k.box(f, (a + b) / 2 - 0.15, DECK, -dep, (a + b) / 2 + 0.15, TOP + 0.3, -dep + 0.4, 13); }
  }
}

interface Run { n: number; s0?: number; s1?: number; attic: Attic; groups?: number; rich?: boolean; e0?: number; e1?: number; solid?: [number, number] }

const back = (k: Kit, f: HeroFrame, a: number, b: number) => { k.use(M.trim); k.quad(k.p(f, b, DECK, -0.6), k.p(f, a, DECK, -0.6), k.p(f, a, TOP, -0.6), k.p(f, b, TOP, -0.6)); };

/** Upper storeys of one slotted face. */
function run(k: Kit, f: HeroFrame, o: Run) {
  const s0 = o.s0 ?? 0, s1 = o.s1 ?? f.len, p = (s1 - s0) / o.n, rich = o.rich ?? true, L = f.len;
  const cs = Array.from({ length: o.n }, (_, i) => s0 + (i + 0.5) * p);
  const w = k.near && rich ? SPL : 0, hw = HW + w;
  k.use(M.band); k.rect(f, 0, OPEN, L, S0 - w);
  k.use(M.stone); k.rect(f, 0, S1 + w, L, A0);
  if (k.far) {
    k.rect(f, 0, S0, s0, S1); k.rect(f, s1, S0, L, S1);
    k.pane(f, s0, S0, s1, S1, 0, slotGlass(4, 0.5, { cell: [p, H], litShare: 0.8, frame: [1 - (2 * HW) / p, 0.02], frameColor: '#b3a396' }));
  } else {
    k.rect(f, 0, S0 - w, cs[0] - hw, S1 + w); k.rect(f, cs[o.n - 1] + hw, S0 - w, L, S1 + w);
    k.use(w ? M.pier : M.stone); for (let i = 1; i < o.n; i++) k.rect(f, cs[i - 1] + hw, S0 - w, cs[i] - hw, S1 + w);
    for (const c of cs) slot(k, f, c, rich);
  }
  if (rich) for (let i = 1; i < o.n; i++) { boss(k, f, s0 + i * p, B0); boss(k, f, s0 + i * p, B1); }
  courses(k, f, o.e0 ?? 0, o.e1 ?? 0);
  k.use(M.stone); k.rect(f, 0, A0, s0, TOP); k.rect(f, s1, A0, L, TOP);
  const [g0, g1] = o.solid ?? [0, o.n], a = s0 + g0 * p, b = s0 + g1 * p;
  attic(k, f, s0, a, 0, 'solid', rich); attic(k, f, b, s1, 0, 'solid', rich);
  if (g1 > g0) attic(k, f, a, b, o.groups ?? g1 - g0, o.attic, rich);
  if (k.far) return;
  if (o.attic === 'open' || o.attic === 'pergola') { if (a > 0.1) back(k, f, 0, a); if (b < L - 0.1) back(k, f, b, L); } else back(k, f, 0, L);
}

function chamfer(k: Kit, f: HeroFrame, hero: boolean) {
  const L = f.len, m = 1.35, o: Hole = [m, S0, L - m, S1], dep = 0.75, st = 0.18;
  const Hh = 2.8, lx = L / 2 - (Hh * LOGO_ASPECT) / 2, ly = 8.8;
  if (k.far) {
    k.use(M.stone); k.rect(f, 0, OPEN, L, TOP);
    k.use(vary(M.stone, 0.85)); k.rect(f, ...o, 0.03);
    logo(k, f, lx, ly, Hh, 0.06);
  } else if (k.near && hero) {
    k.use(M.band); k.rect(f, 0, OPEN, L, S0);
    k.use(M.stone); k.wall(f, 0, S0, L, TOP, 0, [o]);
    // Raised architrave and a stepped reveal into the emblem panel.
    k.use(M.trim); surround(k, f, o, 0, 0.3, 0.16);
    k.use(sunk(M.band, 0.6)); k.rect(f, m - 0.3, S0 - 0.42, L - m + 0.3, S0 - 0.3, 0.01);
    const i: Hole = [m + st, S0 + st, L - m - st, S1 - st];
    k.use(sunk(M.trim, 0.85)); k.reveal(f, ...o, -0.3, 0.16);
    k.use(sunk(M.trim, 0.92)); k.wall(f, ...o, -0.3, [i]);
    k.use(sunk(M.trim, 0.75)); k.reveal(f, ...i, -dep, -0.3);
    k.use(M.panel); k.rect(f, ...i, -dep);
    logo(k, f, lx, ly, Hh, -dep);
  } else {
    k.use(M.band); k.rect(f, 0, OPEN, L, S0);
    k.use(M.stone); k.wall(f, 0, S0, L, TOP, 0, [o]);
    k.use(sunk(M.trim, 0.8)); k.reveal(f, ...o, -dep, 0);
    k.use(k.near ? M.panel : { ...vary(M.stone, 0.95), ao: 0.92 }); k.rect(f, ...o, -dep);
    logo(k, f, lx, ly, Hh, -dep);
  }
  courses(k, f, 0.414, 0.414);
  for (const s of [0.68, L - 0.68]) { boss(k, f, s, B0); boss(k, f, s, B1); }
  if (!k.far) back(k, f, 0, L);
  storey(k, f, [{ s0: m, s1: L - m, kind: 'lobby', depth: 2.8 }], { dep: 2.8, apron: 1.5 });
}

/** Openings spanning `per` bays each. */
function bays(f: HeroFrame, n: number, per: number, s0 = 0, s1 = f.len, pw = 0.9): Bay[] {
  const p = (s1 - s0) / n, r: Bay[] = [];
  for (let i = 0; i < n; i += per) r.push({ s0: s0 + i * p + pw, s1: s0 + Math.min(n, i + per) * p - pw });
  return r;
}

export function podium(k: Kit) {
  const M45 = 0.414;
  // West wing on Pickering Street, from the portico toward South Bridge Road.
  run(k, WESTWING, { n: 10, attic: 'open', e1: M45 });
  const w = bays(WESTWING, 10, 2);
  Object.assign(w[0], { kind: 'shop', room: 'shop' });
  Object.assign(w[1], { kind: 'room', sign: 'acai', room: 'cafe' });
  Object.assign(w[2], { kind: 'room', room: 'restaurant', sign: 'vegan' });
  Object.assign(w[3], { kind: 'room', sign: 'soula', room: 'cafe' });
  Object.assign(w[4], { kind: 'room', room: 'lobby', lit: 0.5, depth: 1.8, deep: 3.4 });
  storey(k, WESTWING, w);

  run(k, EASTWING, { n: 10, attic: 'open', e0: M45, solid: [0, 6] });
  const e = bays(EASTWING, 10, 2);
  Object.assign(e[0], { kind: 'wall' }); Object.assign(e[2], { room: 'restaurant' }); Object.assign(e[4], { room: 'shop' });
  storey(k, EASTWING, e);

  chamfer(k, CHAMFER, true); chamfer(k, CHAMFER2, false);

  // South Bridge Road: three wide bays and a solid end.
  const we = 21;
  run(k, WEST, { n: 3, s1: we, attic: 'pergola', e0: M45, e1: 1 });
  const wb = bays(WEST, 3, 1, 0, we, 0.9);
  Object.assign(wb[0], { kind: 'shop', room: 'lobby', lit: 0.5 });
  Object.assign(wb[1], { kind: 'hoard' });
  Object.assign(wb[2], { kind: 'shop', room: 'shop', sign: 'mexxis' });
  storey(k, WEST, wb, { dep: 3 });

  run(k, EAST, { n: 4, attic: 'solid', rich: false, e0: 1, e1: M45 });
  storey(k, EAST, [{ s0: 1.5, s1: 12, kind: 'ramp', depth: 8 }, { s0: 14, s1: 23, kind: 'wall' }], { rich: false, dep: 2 });

  run(k, REAR, { n: 30, attic: 'louvre', groups: 15, rich: false, e0: 1, e1: 1 });
  storey(k, REAR, bays(REAR, 15, 1).map((b, i) => ({ ...b, kind: i % 3 === 1 ? 'shop' : 'wall', lit: 0.4 })), { rich: false, dep: 1.5, apron: 0 });

  k.use(M.deck); k.cap(ring(PODIUM), k.far ? TOP : DECK);
}
