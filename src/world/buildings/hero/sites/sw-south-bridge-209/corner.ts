// 209 South Bridge Road: three-storey Late-style corner house, Beijing Tong Ren Tang.
import type { HeroFrame, HeroWindow } from '../../api';
import { F, OUTB, flip, ROW, ring, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, Fab, G, M, P, PT, T } from './look';
import { ARC, BACK, C0, C1, CH, H209 } from './plan';
import { WALK, ac, blade, counter, fanlight, glazing, gable, picture, plant, shelves, shell, shutters } from './props';

const FAN = C('#34383a', { rough: 0.08 });
const GOLD = '#d8b25a';
const STOREYS = [H209.f2, H209.f3];

/** Plaster festoon with a central rosette. */
function scroll(k: Kit, f: HeroFrame, s: number, h: number, w: number) {
  k.use(M.t209);
  const hw = w / 2;
  k.arch(f, s, h + 0.12, hw, 0.2, 0.06, 0, 0.05, 8, Math.PI, Math.PI * 2);
  k.slab(f, k.oval(s, h + 0.04, 0.08, 0.08, 8), 0, 0.07);
  for (const e of [-1, 1]) { k.slab(f, k.oval(s + e * (hw + 0.03), h + 0.13, 0.07, 0.07, 6), 0, 0.07); k.bar(f, s + e * (hw + 0.03), h + 0.1, s + e * (hw + 0.03), h - 0.12, 0.05, 0, 0.04); }
}

function smallPilaster(k: Kit, f: HeroFrame, s: number, h0: number, h1: number) {
  k.use(M.t209);
  k.box(f, s - 0.1, h0, 0, s + 0.1, h1, 0.08, 13);
  k.box(f, s - 0.13, h0, 0, s + 0.13, h0 + 0.14, 0.11);
  k.box(f, s - 0.14, h1 - 0.16, 0, s + 0.14, h1, 0.13, OUTB);
}

/** One upper storey of a bay: arched centre window, flanking windows when wide. */
function storey(k: Kit, f: HeroFrame, y: number, y1: number, seed: number, lit: number) {
  const L = f.len, c = L / 2, wide = L > 4.2, sill = y + 0.75, spring = y + 2.45, dep = -0.22;
  const rx = wide ? 0.62 : 0.6, ry = 0.55;
  const holes: Hole[] = [[c - rx, sill, c + rx, spring + ry + 0.02]];
  const sw = 0.78, off = 1.4, sideTop = spring - 0.2;
  if (wide) for (const e of [-1, 1]) holes.push([c + e * off - sw / 2, sill, c + e * off + sw / 2, sideTop]);
  k.use(M.w209);
  k.wall(f, 0.3, y + 0.1, L - 0.3, y1 - 0.1, 0, holes, [sill - 0.16, sill]);
  k.wall(f, 0, y, L, y1, 0, [[0.3, y + 0.1, L - 0.3, y1 - 0.1]]);
  k.jambs(f, c - rx, sill, c + rx, spring, dep, 0);
  k.spandrel(f, c, spring, rx, ry, spring + ry + 0.02, dep, 0);
  const win: HeroWindow = { room: 'home', lit, kelvin: 2900, blind: 0.3, seed, reflect: 0.5 };
  const oL = seed % 5 === 1 ? 0.55 : 0, oR = seed % 5 === 1 ? 0.35 : seed % 7 === 3 ? 0.5 : 0;
  if (oL || oR) k.pane(f, c - rx, sill, c + rx, spring, dep, win);
  shutters(k, f, c - rx, sill, c + rx, spring, oL || oR ? -0.02 : dep + 0.08, M.sh209, oL, oR);
  fanlight(k, f, c, spring, rx, ry, dep + 0.04, lit ? G('#8a6a48', 0.5 * lit, { glowColor: '#ffb870' }) : FAN, M.sh209);
  // archivolt
  k.use(M.t209);
  k.arch(f, c, spring, rx, ry, 0.12, 0, 0.07, 10);
  k.arch(f, c, spring, rx + 0.12, ry + 0.12, 0.08, 0, 0.11, 10);
  k.slab(f, [[c - 0.07, spring + ry - 0.02], [c + 0.07, spring + ry - 0.02], [c + 0.1, spring + ry + 0.24], [c - 0.1, spring + ry + 0.24]], 0, 0.16);
  for (const e of [-1, 1]) smallPilaster(k, f, c + e * (rx + 0.13), sill, spring);
  const edge = wide ? off + sw / 2 + 0.2 : L / 2 - 0.3;
  for (const e of [-1, 1]) {
    const a = Math.min(c + e * (rx + 0.1), c + e * edge), b = Math.max(c + e * (rx + 0.1), c + e * edge);
    k.use(M.t209);
    k.mould(f, a, b, [[0, spring - 0.12], [0.1, spring - 0.12], [0.1, spring], [0.18, spring + 0.06], [0.18, spring + 0.14], [0, spring + 0.14]]);
    if (wide) {
      const m = c + e * off, s0 = m - sw / 2, s1 = m + sw / 2;
      k.use(M.w209); k.reveal(f, s0, sill, s1, sideTop, dep, 0);
      const op = (seed + e) % 4 === 0 ? 0.6 : 0;
      if (op) k.pane(f, s0, sill, s1, sideTop, dep, { ...win, seed: seed + 50 + e });
      shutters(k, f, s0, sill, s1, sideTop, op ? -0.02 : dep + 0.08, M.sh209, op, 0);
      smallPilaster(k, f, c + e * (off + sw / 2 + 0.12), sill, spring - 0.12);
      scroll(k, f, m, spring + 0.48, 0.8);
    } else {
      const m = c + e * (rx + 0.42);
      k.use(M.g209); k.rect(f, m - 0.1, sill + 0.25, m + 0.1, sideTop - 0.15, 0.01);
    }
  }
  // sill course and apron
  k.use(M.t209);
  k.mould(f, 0, L, [[0, sill - 0.16], [0.08, sill - 0.16], [0.14, sill - 0.08], [0.14, sill], [0, sill]]);
  k.use(M.g209); k.rect(f, 0.45, y + 0.2, L - 0.45, sill - 0.24, 0.01);
}

/** Giant fluted pilaster with pedestal, capital and finial. */
function pilaster(k: Kit, f: HeroFrame, s: number, w = 0.62) {
  const a = s - w / 2, b = s + w / 2, y0 = H209.open + 0.5, y1 = H209.eave;
  k.use(M.t209);
  k.bevel(f, a - 0.06, y0, -0.3, b + 0.06, H209.f2 + 0.6, 0.2, 0.04, OUTB);
  k.box(f, a - 0.1, H209.f2 + 0.6, -0.1, b + 0.1, H209.f2 + 0.75, 0.25, OUTB);
  k.use(M.g209); k.rect(f, a + 0.12, y0 + 0.4, b - 0.12, H209.f2 + 0.3, 0.205);
  k.use(M.t209);
  k.box(f, a - 0.04, H209.f2 + 0.75, 0, b + 0.04, H209.f2 + 0.95, 0.2);
  k.box(f, a, H209.f2 + 0.95, -0.3, b, y1 - 0.9, 0.12, 13);
  for (let i = 0; i < 5; i++) { const x = a + 0.04 + (i * (w - 0.08)) / 5; k.box(f, x + 0.015, H209.f2 + 1.05, 0.12, x + (w - 0.08) / 5 - 0.015, y1 - 1.0, 0.16, 13); }
  k.box(f, a - 0.03, y1 - 0.95, 0, b + 0.03, y1 - 0.85, 0.2, OUTB);
  k.bevel(f, a - 0.06, y1 - 0.85, -0.3, b + 0.06, y1 - 0.55, 0.24, 0.08, OUTB);
  for (const e of [-1, 1]) k.slab(f, k.oval(s + e * (w / 2 - 0.06), y1 - 0.66, 0.1, 0.1, 8), 0.2, 0.29);
  k.box(f, a - 0.12, y1 - 0.55, 0, b + 0.12, y1 - 0.42, 0.3, OUTB);
  k.box(f, a - 0.04, y1 - 0.42, -0.3, b + 0.04, y1 + 0.02, 0.22, 13);
  // parapet pier and finial
  k.box(f, a - 0.02, y1, -0.3, b + 0.02, H209.top + 0.1, 0.1, 31);
  k.box(f, a - 0.07, H209.top + 0.1, -0.35, b + 0.07, H209.top + 0.2, 0.15, 61);
  k.turn(f, s, -0.1, [[0.16, H209.top + 0.2], [0.1, H209.top + 0.3], [0.15, H209.top + 0.42], [0.1, H209.top + 0.55], [0.02, H209.top + 0.75]], 8);
}

/** Ground pier with recessed panels. */
function pier(k: Kit, f: HeroFrame, s: number, couplet?: string) {
  const w = 0.34;
  k.use({ ...M.g209, wear: 0.5 }); k.bevel(f, s - w - 0.07, -0.3, -0.75, s + w + 0.07, 0.55, 0.2, 0.04, 31);
  k.use(M.t209);
  k.box(f, s - w - 0.03, 0.55, -0.72, s + w + 0.03, 0.68, 0.16, 31);
  k.bevel(f, s - w, 0.68, -0.68, s + w, H209.open + 0.5, 0.12, 0.04, 15);
  k.box(f, s - w - 0.05, H209.open + 0.38, -0.7, s + w + 0.05, H209.open + 0.52, 0.2, OUTB);
  if (couplet) {
    k.use(M.lacquer); k.box(f, s - 0.2, 0.85, 0.12, s + 0.2, 3.45, 0.16, OUTB);
    k.stack(f, s - 0.15, 0.95, s + 0.15, 3.35, 0.175, couplet, GOLD, 0.5);
  } else {
    k.use(P('#c4c3bf')); k.rect(f, s - 0.2, 0.95, s + 0.2, H209.open + 0.1, 0.125);
  }
}

function upper(k: Kit, f: HeroFrame, i: number, solid: boolean) {
  const L = f.len, { open, f2, f3, eave, top } = H209;
  // beam with haunched corners
  k.use(M.t209);
  k.box(f, 0, open, -0.5, L, open + 0.5, 0.02, 35);
  for (const e of [0, 1]) {
    const s = e ? L - 0.3 : 0.3, g = e ? -1 : 1;
    k.slab(f, [[s, open - 0.4], [s + g * 0.4, open], [s, open]], -0.45, 0);
    k.quadT(k.p(f, s, open - 0.4, -0.45), k.p(f, s + g * 0.4, open, -0.45), k.p(f, s, open, -0.45), k.p(f, s, open - 0.01, -0.45), [-f.n[0], 0, -f.n[1]]);
  }
  k.use(M.g209); k.arch(f, L / 2, open + 0.22, 0.16, 0.1, 0.04, 0.02, 0.05, 12, 0, Math.PI * 2 - 1e-3);
  k.use(M.t209); k.mould(f, 0, L, [[0, open + 0.45], [0.1, open + 0.5], [0.16, open + 0.6], [0.16, open + 0.68], [0, open + 0.68]]);
  k.use(M.g209); k.rect(f, 0.3, open + 0.68, L - 0.3, f2 + 0.1); k.use(M.w209); k.wall(f, 0, open + 0.5, L, f2 + 0.1, 0, [[0.3, open + 0.68, L - 0.3, f2 + 0.1]]);
  storey(k, f, f2, f3, i * 2 + 1, i === 3 ? 0.5 : 0);
  k.use(M.t209); k.mould(f, 0, L, [[0, f3 - 0.12], [0.1, f3 - 0.08], [0.16, f3 + 0.02], [0.16, f3 + 0.1], [0, f3 + 0.1]]);
  storey(k, f, f3, eave, i * 2 + 2, i === 1 ? 0.35 : 0);
  // dentilled cornice
  k.use(M.t209);
  k.mould(f, 0, L, [[0, eave - 0.5], [0.05, eave - 0.5], [0.05, eave - 0.3], [0.1, eave - 0.3], [0.1, eave - 0.22], [0.24, eave - 0.12], [0.28, eave - 0.12], [0.28, eave + 0.02], [-0.3, eave + 0.02]]);
  for (let s = 0.45; s < L - 0.4; s += 0.2) k.box(f, s, eave - 0.42, 0.05, s + 0.1, eave - 0.3, 0.1, 45);
  // parapet
  k.box(f, 0, eave, -0.28, L, eave + 0.25, 0, 19);
  k.box(f, 0, top - 0.2, -0.32, L, top, 0.05, 63);
  if (solid) {
    k.use(M.w209); k.box(f, 0, eave + 0.25, -0.25, L, top - 0.2, -0.03, 3);
    k.use(M.t209); for (let s = 0.4; s < L - 0.4; s += 0.3) k.box(f, s, top - 0.32, -0.03, s + 0.14, top - 0.2, 0.03, 45);
  } else {
    k.use(C('#2f4a3c', { rough: 0.4 }));
    const n = Math.floor((L - 0.7) / 0.3), x0 = (L - n * 0.3) / 2 + 0.15;
    for (let j = 0; j < n; j++) {
      const s = x0 + j * 0.3, m = (eave + 0.25 + top - 0.2) / 2;
      k.use(C('#2f4a3c', { rough: 0.4 })); k.arch(f, s, m, 0.07, 0.2, 0.07, -0.2, -0.08, 8, 0, Math.PI * 2 - 1e-3);
      k.use(C('#b0564a')); k.shape(f, k.oval(s, m, 0.08, 0.21, 6), -0.14);
    }
  }
}

function plaque(k: Kit, f: HeroFrame, s: number, h: number, d: number, w = 1.5) {
  k.use(M.gold); k.slab(f, k.oval(s, h, w / 2 + 0.06, 0.36, 16), d, d + 0.06);
  k.use(M.lacquer); k.shape(f, k.oval(s, h, w / 2, 0.3, 16), d + 0.07);
  k.sign(f, s - w * 0.36, h - 0.15, s + w * 0.36, h + 0.15, d + 0.085, '北京同仁堂', GOLD, 0.6, 'serif');
}

function couplet(k: Kit, f: HeroFrame, s: number, d: number, text: string) {
  k.use(M.lacquer); k.box(f, s - 0.13, 0.9, d, s + 0.13, 2.6, d + 0.04, OUTB);
  k.stack(f, s - 0.1, 0.98, s + 0.1, 2.52, d + 0.055, text, GOLD, 0.4);
}

export const LEFT = '品味虽贵必不敢减物力', RIGHT = '炮制虽繁必不敢省人工';

export function cornerSigns(k: Kit) {
  blade(k, ROW, C1 + 0.05, 8.3, 10.9, 0.62, G('#d0b650', 0.6), M.alu, (g, w) => k.stack(g, 0.1, 8.45, w - 0.1, 10.75, 0.02, '北京同仁堂', '#b3261e', 1.2), 0.25);
}

export function corner(k: Kit) {
  const front = F(C0 + CH, 0, C1, 0), cham = F(C0, -CH, C0 + CH, 0), flank = F(C0, BACK, C0, -CH);
  const nb = 5, bw = flank.len / nb, A = 2.0, { open, eave } = H209;
  upper(k, front, 0, true);
  upper(k, cham, 1, true);
  for (let i = 0; i < nb; i++) upper(k, shift(flank, i * bw, 0, bw), i + 2, i === nb - 1);
  // corner piers straddle each chamfer joint on the bisector
  const bis = (u: number, v: number, du: number, dv: number) => { const l = Math.hypot(du, dv); return F(u - (du / l) * 0.5, v - (dv / l) * 0.5, u + (du / l) * 0.5, v + (dv / l) * 0.5); };
  const j1 = bis(C0, -CH, 0.38, 0.92), j2 = bis(C0 + CH, 0, 0.92, 0.38);
  pilaster(k, front, front.len - 0.3, 0.56); pier(k, front, front.len - 0.36, RIGHT);
  pilaster(k, j1, 0.5, 0.6); pier(k, j1, 0.5);
  pilaster(k, j2, 0.5, 0.6); pier(k, front, 0.12, LEFT);
  for (let i = 0; i < nb; i++) { pilaster(k, flank, Math.max(0.32, i * bw)); pier(k, flank, Math.max(0.4, i * bw)); }
  cornerSigns(k);

  // arcade floor and ceiling
  const outer: [number, number][] = [[C0 - 0.05, BACK], [C0 - 0.05, -CH], [C0 + CH, 0.05], [C1, 0.05], [C1, -A], [C0 + A, -A], [C0 + A, BACK]];
  k.use(M.walkGrey); k.cap(ring(outer), WALK);
  k.use(M.kerb); for (const f of [front, cham, flank]) k.rect(f, 0, -0.4, f.len, WALK, 0.05);
  k.use(M.soffit); k.cap(ring(outer), open + 0.25, true);
  for (let i = 0; i < nb; i++) { const p = k.p(flank, (i + 0.5) * bw, open + 0.23, -1.1); k.use(M.lamp); k.cyl(p[0], p[2], 0.1, open + 0.2, open + 0.25, 6); k.light(k.p(flank, (i + 0.5) * bw, open - 0.2, -1.1), '#ffd8a8', 0.8, 6); }
  k.light(k.p(front, 2.4, open - 0.2, -1.0), '#ffd8a8', 0.8, 7);
  k.spill(front, 2.4, 3.2, '#ffd8a8', 1.0); k.spill(flank, 12, 3.2, '#ffd8a8', 0.9);

  // shopfront on the inner L
  const sf = F(C0 + A, -A, C1 - 0.25, -A), sl = F(C0 + A, BACK, C0 + A, -A);
  const inner = P('#cfccc6', 0.1);
  // front: glazed timber front with a solid door at the right
  const g0 = 0.3, g1 = sf.len - 1.2, gt = 2.75;
  k.use(inner); k.wall(sf, 0, 0, sf.len, open + 0.25, 0, [[g0, 0, g1, gt]]);
  k.reveal(sf, g0, WALK, g1, gt, -0.15, 0);
  glazing(k, sf, g0, WALK, g1, gt, -0.15, M.darkWood, 3, 2.35, true);
  k.use(PT('#3a2a22')); k.box(sf, g1 + 0.15, WALK, 0, g1 + 1.05, 2.6, 0.05);
  k.use(M.darkWood); for (const y of [0.4, 1.5]) k.box(sf, g1 + 0.3, y, 0.05, g1 + 0.9, y + 0.85, 0.08);
  k.use(M.darkWood); k.box(sf, g0, gt, 0, g1, gt + 0.75, 0.04, OUTB);
  plaque(k, sf, (g0 + g1) / 2, gt + 0.4, 0.04);

  // flank shopfront
  const holes: Hole[] = [];
  for (let i = 1; i < nb; i++) { const c = (i + 0.5) * bw; holes.push([c - 1.3, 0, c + 1.3, gt]); }
  k.use(inner); k.wall(sl, 0, 0, sl.len, open + 0.25, 0, holes);
  k.wall(flip(sl, -0.15), 0, 0, sl.len, open + 0.25, 0, holes.map(([a, y, b, t]): Hole => [sl.len - b, y, sl.len - a, t]));
  holes.forEach(([a, , b], i) => {
    k.use(inner); k.reveal(sl, a, WALK, b, gt, -0.15, 0);
    glazing(k, sl, a, WALK, b, gt, -0.15, M.darkWood, 3, 2.35, true);
    k.use(M.darkWood); k.box(sl, a - 0.1, gt, 0, b + 0.1, gt + 0.12, 0.08, OUTB);
    if (i === 3 || i === 1) plaque(k, sl, (a + b) / 2, gt + 0.5, 0, 1.3);
    picture(k, sl, a - 1.0, 1.8, 0.8, 1.3, '#2a1c16', i % 2 ? '#b89a60' : '#8a4a3a');
    if (i === 3) { couplet(k, sl, a - 0.25, 0, LEFT); couplet(k, sl, b + 0.25, 0, RIGHT); }
  });
  k.use(PT('#4a3a30')); k.box(sl, 1.2, WALK, 0, 3.0, 2.7, 0.05);

  // interior: one long hall behind both fronts
  const back = shell(k, sf, 0.15, sf.len - 0.1, -0.15, 3.4, { openLeft: true, wall: '#d9c7a8', floor: '#8a7a68', depth: 17.5, light: '#ffd6a0', power: 1.0 });
  const goods = ['#9a3e34', '#bfa060', '#e0d6c0', '#6a3428', '#4a6a56'];
  const right = k.side(sf, sf.len - 0.1, back, -0.15, -1);
  for (let z = 1; z < 16; z += 3.2) shelves(k, right, z, z + 2.8, 0.3, 5, T('#5a3020'), goods);
  counter(k, sf, 1.0, 1.7, back + 2, -4, T('#5a3020'), C('#d8d0c0'), 0.95);
  counter(k, sf, 1.2, sf.len - 1.2, -2.6, -2.0, T('#5a3020'), C('#d8d0c0'), 0.9);
  for (let z = 5; z < 14; z += 4) k.light(k.p(sf, 2, 2.9, -z), '#ffd6a0', 1.1, 7);
  k.use(Fab('#8a2a22')); k.rect(sf, 0.6, 1.0, sf.len - 0.6, 2.8, back + 0.02);
  picture(k, shift(sf, 0, back + 0.02), sf.len / 2, 1.9, 1.6, 1.0, '#c9a04e', '#e8dcc0');
  k.indoor = 0;

  // planters along the flank
  for (let i = 0; i < 9; i++) plant(k, flank, 6 + i * 1.5 + (i % 2) * 0.3, -0.45 - (i % 3) * 0.15, i % 3 === 0 ? 'bush' : 'palm', i % 4 === 3 ? 2 : 0, WALK, 1.1);

  // party wall above 211, rear wall and roof
  const party = F(C1, 0, C1, BACK), f0 = ROW;
  k.use(M.party); k.rect(party, 1.3, -0.3, party.len, eave);
  k.rect(party, 0, open, 1.3, eave);
  const ret = F(C1 - 0.25, -ARC, C1 - 0.25, -1.3); k.use(inner); k.rect(ret, 0, 0, ret.len, open + 0.25); k.rect(f0, C1 - 0.25, 0, C1, open + 0.25, -1.3);
  const rear = F(C1, BACK, C0, BACK);
  k.use(M.rear); k.rect(rear, 0, 0.6, rear.len, eave); k.use(M.foot); k.rect(rear, 0, -0.3, rear.len, 0.6);
  k.use(M.roof); k.cap(ring([[C0, BACK], [C0, -CH], [C0 + CH, 0], [C1, 0], [C1, BACK]]), eave - 0.2);
  gable(k, ROW, C0 + 0.5, C1 - 0.1, -3, -15, eave - 0.2, eave + 1.3, M.party, '#8c5442', true);
  ac(k, rear, 1.5, 5); ac(k, rear, 1.5, 9);
  for (const y of [5.6, 9.6]) k.pane(rear, 3, y, 4.6, y + 1.5, 0.02, { room: 'home', lit: 0, seed: y * 10, bars: [2, 2] });
}
