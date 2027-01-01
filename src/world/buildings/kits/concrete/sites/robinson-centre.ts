// Podium of 61 Robinson, formerly Robinson Centre (w1567018852): paired, chamfered stone piers on black granite
// feet, folded copper-toned screens with angled slats over triangular heads, and an amber-lit lobby up three steps.
import { closeSwap, moulding } from '../../../core/detail';
import { shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameOf } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Part, Vec2, Vec3 } from '../../../core/types';
import type { RoomId } from '../../../rooms/catalog';
import { BOX, O, Pen, S, TH, TV, noise } from './pen';
import type { Grade } from './pen';
import { facetV, folds, graze } from './relief';

const TOP = 18, BASE = 4.4, HEAD = 14.6, SCREEN = 12.6, IN = -1.0, STEP = 0.45, BACK = -1.1;
const STONE = '#a89c8a', TRIM = '#b6aa98', COPPER = '#9a6650';
// shading of the pier facets and the light on them at dusk
const FORM = { side: 0.22, turn: 0.3, deep: 0.4, glow: 0.21 };
// grazing light on the piers and the warm light behind the copper screens, after the 2022 lighting scheme
const LIGHT = { up: 0.5, down: 0.42, warm: '#d8a878', back: '#a87a54', backGlow: 0.32, sign: 1.1 };
const stone = S('granite', STONE, 'granite');
const trim = S('granite', TRIM, 'limestone');
const foot = S('granite', '#2e2e30', 'granite-polished', { rough: -0.2 });
const copper = S('paint', COPPER, 'paint', { rough: -0.15, glow: 0.12 });
const bronze = S('metal', '#6a5040', 'bronze');
const AMBER: Grade = { tint: '#ff9440', day: 5, night: 0.3 };

export function buildRobinsonCentre(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.2), g = P.g;
  for (const e of part.edges) {
    const f = frameOf(e, P.y);
    if (e.i === 3) front(P, f);
    else if (e.i === 1) rear(P, f);
    else if (e.i === 0 && !P.far) corner(P, f);
    else side(P, f, e.ctx.abut);
  }
  P.use(S('concrete', '#7c7872', 'concrete')); g.cap(part.poly, P.y + TOP);
  if (!P.far) { P.use(trim); g.sweep(part.poly, P.y + TOP, [[0.1, 0], [0.1, 0.7], [-0.35, 0.7], [-0.35, 0]]); }
}

const ROOMS: RoomId[] = ['cafe-roastery', 'lobby-sandstone', 'lobby-concierge', 'lobby-sandstone', 'lobby-cream'];

/** Plan of a pier from its left return to its right: two shafts with cut corners either side of a recessed notch. */
function pierPlan(a: number, b: number, back: number, paired: boolean): Vec2[] {
  const c = 0.38, m = (a + b) / 2, k = 0.32, n = -0.6;
  const left: Vec2[] = [[a, back], [a, -c], [a + c, 0]], right: Vec2[] = [[b - c, 0], [b, -c], [b, back]];
  return paired ? [...left, [m - k - 0.2, 0], [m - k, -0.2], [m - k, n], [m + k, n], [m + k, -0.2], [m + k + 0.2, 0], ...right] : [...left, ...right];
}

function front(P: Pen, f: Frame) {
  const g = P.g, L = f.len, n = 5, w = L / n, pw = 2.7;
  const end = 2.3;
  const edge = (i: number) => (i === 0 ? end / 2 : i === n ? L - end / 2 : i * w);
  const half = (i: number) => (i === 0 || i === n ? end / 2 : pw / 2);
  if (P.far) {
    g.facade(P.spec({ pattern: 'vertical', mat: 'granite', wall: STONE, trim: STONE, glass: COPPER, frame: COPPER, bay: w, floor: 4.5, win: [0.62, 0.95], sill: 0, lit: 0.3 }));
    g.rect(f, 0, BASE, L, TOP, 0, [0, 0]);
    P.use(foot); P.rect(f, 0, -3, L, BASE);
    return;
  }
  // piers
  for (let i = 0; i <= n; i++) {
    const c = edge(i), a = c - half(i), b = c + half(i), paired = i > 0 && i < n, plan = pierPlan(a, b, IN, paired);
    P.use(foot); folds(P, f, plan, -3, BASE + 0.5, '#34363a', { side: 0.3, turn: 0.1, deep: 0.3, glow: 0.03 });
    P.use(stone); folds(P, f, pierPlan(a, b, BACK, paired), BASE + 0.5, TOP, STONE, { ...FORM, top: 0.94 });
    // each shaft is grazed from its foot and from under the cornice
    for (const [x0, x1] of paired ? [[a + 0.38, c - 0.52], [c + 0.52, b - 0.38]] : [[a + 0.38, b - 0.38]]) {
      const x = (x0 + x1) / 2, hw = (x1 - x0) / 2;
      graze(P, f, x, BASE + 0.55, 0.012, hw, 3.6, STONE, LIGHT.warm, FORM.glow, LIGHT.up);
      graze(P, f, x, HEAD - 0.05, 0.012, hw, -3.2, STONE, LIGHT.warm, FORM.glow, LIGHT.down, 0.96);
      if (P.near) { g.light('#ffd8a8', 1.2); P.rect(f, x - 0.1, BASE + 0.5, x + 0.1, BASE + 0.56, 0.03); P.use(stone); }
    }
    // plinth closing the notch
    const out = (k: number): Vec2[] => [[a - k, -0.4], [a + 0.38 - k, k], [b - 0.38 + k, k], [b + k, -0.4]];
    P.use(foot); P.fold(f, [[a, -0.4], [a + 0.38, 0.06], [b - 0.38, 0.06], [b, -0.4]], -3, 0.6);
    P.floor(f, a + 0.38, -0.6, b - 0.38, 0.06, 0.6, 0.8, 1);
    if (P.near) {
      P.use(S('paint', shadeHex(STONE, 0.7), 'paint', { glow: 0.2 }));
      const seam = plan.map(([s, d]) => [s < c ? s - 0.006 : s + 0.006, d + 0.018] as Vec2);
      for (let y = BASE + 1.8; y < TOP - 0.2; y += 1.3) P.fold(f, seam.slice(1, -1), y, y + 0.025);
      g.glow(0); g.color('#4a4b4e');
      for (let y = 1.6; y < BASE; y += 1.1) P.fold(f, seam.slice(1, -1), y, y + 0.025);
    }
    // paired cornices stepping round each pier
    P.use(trim);
    for (const y of [HEAD, HEAD + 0.9]) {
      if (P.near) for (const [x0, x1] of paired ? [[a + 0.3, c - 0.45], [c + 0.45, b - 0.3]] : [[a + 0.3, b - 0.3]]) moulding(g, f, x0, x1, y, [[0, 0], [0.12, 0.05], [0.14, 0.2], [0.3, 0.28], [0.3, 0.45], [0, 0.5]]);
      else P.fold(f, out(0.2), y, y + 0.45);
    }
  }
  P.use(trim); P.trim(f, 0, TOP - 0.5, 0, L, TOP, 0.25, TH);
  // three steps up to the lobby
  P.use(S('granite', '#8c8c8a', 'granite'));
  for (let i = 0; i < 3; i++) {
    const d = -0.1 - i * 0.36, h = (STEP / 3) * (i + 1);
    P.rect(f, 0, i ? h - STEP / 3 : -3, L, h, d, 0.8, 0.9);
    P.floor(f, 0, i < 2 ? d - 0.36 : IN, L, d, h, 0.8, 1);
  }
  P.use(S('plaster', '#8a6446', 'plaster', { glow: 0.2 })); P.ceil(f, 0, IN, L, -0.1, BASE);

  for (let i = 0; i < n; i++) {
    const a = edge(i) + half(i), b = edge(i + 1) - half(i + 1), m = (a + b) / 2;
    P.room(f, ROOMS[i], a, STEP, b, BASE, IN, 50 + i * 9, { grade: i === 2 ? { ...AMBER, night: AMBER.night * 1.15 } : AMBER, warm: 0.9, reflect: 0.55 });
    // frameless glass under a dark transom
    P.use(S('metal', '#2a2420', 'steel-dark'));
    P.trim(f, a, 3.3, IN, b, 3.4, IN + 0.08, TH);
    if (P.near) for (const x of [m - 0.9, m + 0.9]) P.trim(f, x - 0.02, STEP, IN, x + 0.02, BASE, IN + 0.04, F_FRONT);
    P.spill(f, m, 3.2, -0.6, '#ffa860', 8, 10);
    // recessed bay behind the screen
    P.use(S('paint', '#241c1a', 'paint', { glow: 0.04 })); P.rect(f, a, BASE, b, SCREEN, BACK, 0.6, 0.5);
    P.use(bronze); P.box(f, a, BASE, BACK, b, BASE + 0.12, 0.05, TH);
    screen(P, f, a, b, BASE + 0.12, SCREEN, i);
    // open clerestory over the screen
    P.use(bronze); P.box(f, a, SCREEN, BACK, b, SCREEN + 0.3, -0.1, TH);
    P.room(f, i % 2 ? 'open-corporate' : 'dark-office', a, SCREEN + 0.3, b, HEAD, -0.8, 70 + i, { emit: 0.6 });
    P.use(copper);
    for (const x of [a + (b - a) / 3, a + (2 * (b - a)) / 3]) P.trim(f, x - 0.12, SCREEN + 0.3, -0.8, x + 0.12, HEAD, -0.2, TV);
    // attic
    P.use(trim);
    for (const y of [HEAD, HEAD + 0.9]) P.box(f, a, y, -0.9, b, y + 0.45, 0.05, TH);
    P.use(stone); P.rect(f, a, HEAD + 0.45, b, TOP, -0.6, 0.8, 0.9);
    P.room(f, 'office-team', m - 1.3, HEAD + 1.6, m + 1.3, TOP - 0.6, -0.55, 80 + i, { emit: 0.6 });
    P.frame(f, m - 1.3, HEAD + 1.6, m + 1.3, TOP - 0.6, -0.55, '#4a3c34', 1.3);
    if (i === 2) {
      P.use(bronze); P.trim(f, a, 3.4, -0.2, b, 3.5, 0, BOX);
      P.letters(f, m, 3.95, b - a - 0.2, 0.75, 0.02, '61 ROBINSON', '#f0e8dc', 'sans', LIGHT.sign, 0.82);
    }
  }
}

/** Folded screen: a zigzag of leaves between dark uprights. Each leaf carries slats parallel to its sloping foot,
 *  and the feet meet over faceted triangular heads. */
function screen(P: Pen, f: Frame, a: number, b: number, h0: number, h1: number, seed: number) {
  const g = P.g, n = Math.max(4, 2 * Math.round((b - a) / 2.1)), w = (b - a) / n;
  const dOut = -0.12, dIn = -0.8, rise = 0.85, low = 0.2, st = 0.27;
  const tone = (k: number) => g.color(shadeHex(COPPER, k));
  // even nodes stand forward and low, odd nodes sit back and high
  const X = (i: number) => a + i * w, D = (i: number) => (i % 2 ? dIn : dOut), H = (i: number) => h0 + (i % 2 ? rise : low);
  P.use(copper);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(b - 0.06, Math.max(a + 0.06, X(i)));
    tone(i % 2 ? 0.55 : 1.25); P.trim(f, x - 0.06, H(i), D(i) - 0.05, x + 0.06, h1, D(i) + 0.14, TV, 0.6);
  }
  // triangular heads: a pale face under each high node and darker cheeks under each low one
  for (let i = 0; i < n; i++) {
    const up = i % 2 === 0, hi = up ? i + 1 : i, lo = up ? i : i + 1;
    const apex: Vec3 = [X(hi), H(hi), D(hi)], foot0: Vec3 = [X(lo), H(lo), D(lo)];
    const p0: Vec3 = [X(lo), h0, dOut + 0.06], p1: Vec3 = [X(hi), h0, dOut + 0.06], pm: Vec3 = [X(lo) + (X(hi) - X(lo)) * 0.12, h0, dOut + 0.06];
    const T = (p: Vec3, q: Vec3, r: Vec3) => (up ? P.tri(f, p, q, r) : P.tri(f, q, p, r));
    g.color(shadeHex('#c89a80', up ? 1.05 : 0.82)); T(pm, p1, apex);
    tone(up ? 0.8 : 1.15); T(p0, pm, apex); T(p0, apex, foot0);
  }
  const flat = () => {
    P.use(copper);
    for (let i = 0; i < n; i++) {
      const k = i % 2;
      g.glow(0.12); tone(k ? 1.05 : 0.62);
      P.quad(f, [X(i), H(i), D(i)], [X(i + 1), H(i + 1), D(i + 1)], [X(i + 1), h1, D(i + 1)], [X(i), h1, D(i)], [1, 1, 0.85, 0.85]);
      g.glow(LIGHT.backGlow); g.color(shadeHex(LIGHT.back, k ? 0.5 : 0.42));
      for (let y = 0.5; H(i) + y < h1 - 0.8 && H(i + 1) + y < h1 - 0.8; y += P.near ? 0.54 : 1.08)
        P.quad(f, [X(i), H(i) + y, D(i) + 0.03], [X(i + 1), H(i + 1) + y, D(i + 1) + 0.03], [X(i + 1), H(i + 1) + y + 0.12, D(i + 1) + 0.03], [X(i), H(i) + y + 0.12, D(i) + 0.03]);
    }
  };
  if (!P.near) { flat(); return; }
  closeSwap(P.ctx, flat, () => {
    P.use(copper);
    const Y = (v: number) => Math.min(h1, v);
    for (let i = 0; i < n; i++) {
      const k = i % 2, u0 = X(i), u1 = X(i + 1), e0 = D(i), e1 = D(i + 1), r0 = H(i), r1 = H(i + 1);
      // warm light of the floors behind, strongest over each slab
      const lv = [h0 + rise, h0 + 3.9, h1], on = 0.9 + 0.2 * noise(seed, 3, 9);
      g.glow(LIGHT.backGlow * on); g.color(shadeHex(LIGHT.back, 0.42));
      P.quad(f, [u0, r0, e0 - 0.1], [u1, r1, e1 - 0.1], [u1, lv[0], e1 - 0.1], [u0, lv[0], e0 - 0.1]);
      for (let j = 0; j < 2; j++) facetV(P, f, [u0, e0 - 0.1], [u1, e1 - 0.1], lv[j], lv[j + 1], LIGHT.back, [0.42, LIGHT.backGlow * on], [0.5, LIGHT.backGlow * on * 1.3]);
      g.glow(0.12);
      for (let j = 0, y = 0.06; Math.min(r0, r1) + y < h1 - 0.05; j++, y += st) {
        const q = noise(j >> 1, seed * 13 + i, 5);
        if (q > 0.92) g.color(shadeHex('#8c98a4', k ? 1.05 : 0.75));
        else tone((k ? 1.3 : 0.95) * (0.88 + noise(j, i, seed) * 0.24));
        // tilted blade: its underside catches the light
        P.quad(f, [u0, Y(r0 + y), e0 + 0.1], [u1, Y(r1 + y), e1 + 0.1], [u1, Y(r1 + y + 0.19), e1 - 0.08], [u0, Y(r0 + y + 0.19), e0 - 0.08], [1, 1, 0.75, 0.75]);
      }
    }
  }, { shadow: 'keep' });
}

function rear(P: Pen, f: Frame) {
  const g = P.g, L = f.len, n = 5, w = L / n;
  if (P.far) { P.use(stone); P.rect(f, 0, -3, L, TOP); return; }
  const holes = Array.from({ length: n }, (_, i) => O(i * w + 1.4, BASE + 0.6, (i + 1) * w - 1.4, HEAD - 0.4));
  P.use(foot); P.rect(f, 0, -3, L, BASE, 0, 0.7, 1);
  P.use(stone); P.wall(f, 0, BASE, L, TOP, holes);
  for (const o of holes) {
    P.reveal(f, o, 0, 0.5);
    P.louvre(f, o, 0, 0.4, COPPER, 0.3);
  }
  P.use(trim); P.trim(f, 0, HEAD, 0, L, HEAD + 0.5, 0.25, TH); P.trim(f, 0, TOP - 0.5, 0, L, TOP, 0.25, TH);
  // car park mouth
  const c = L / 2;
  P.use(S('concrete', '#1e1e1e')); P.rect(f, c - 3.5, 0, c + 3.5, 3.2, 0.03);
  P.use(bronze); P.trim(f, c - 3.8, 3.2, 0, c + 3.8, 3.9, 0.3, BOX);
  P.text(f, c, 3.55, 4, 0.45, 0.33, 'CAR PARK', '#e8e0d0');
  if (P.near) { g.light('#e8eeff', 1.6, true); P.rect(f, c - 2.5, 2.7, c + 2.5, 2.8, 0.05); }
}

function side(P: Pen, f: Frame, abut: number) {
  P.use(stone); P.rect(f, 0, Math.max(-3, abut - 1), f.len, TOP);
  if (P.near) { P.use(trim); P.trim(f, 0, TOP - 0.5, 0, f.len, TOP, 0.2, F_FRONT | F_TOP | F_BOTTOM | F_LEFT | F_RIGHT); }
}

/** South-west flank. The podium of 63 Robinson is set back about 6.5 m from this corner, so the front's
 *  piers, screen and cornices turn round onto the exposed stretch. */
function corner(P: Pen, f: Frame) {
  const g = P.g, L = f.len, R = 7, a = 1.6, b = 5.6;
  const lit = S('granite', STONE, 'granite', { glow: FORM.glow });
  P.use(stone); P.rect(f, R, -3, L, TOP);
  // black granite foot
  P.use(foot); P.rect(f, 0, -3, R, BASE + 0.5);
  P.box(f, 0, -3, 0, R, 0.6, 0.06, TH);
  // piers either side of a recessed screen
  P.use(lit);
  P.rect(f, 0, BASE + 0.5, a, TOP, 0, 1, 0.95); P.rect(f, b, BASE + 0.5, R, TOP, 0, 0.9, 0.85);
  P.rect(f, a, BASE + 0.5, b, BASE + 0.7); P.rect(f, a, SCREEN + 0.3, b, TOP, 0, 1, 0.95);
  for (const x of [a / 2, (b + R) / 2]) graze(P, f, x, BASE + 0.55, 0.005, 0.6, 4.2, STONE, LIGHT.warm, FORM.glow, LIGHT.up);
  P.use(stone); P.reveal(f, O(a, BASE + 0.7, b, SCREEN + 0.3), 0, -BACK, 0.6);
  P.use(S('paint', '#241c1a', 'paint', { glow: 0.04 })); P.rect(f, a, BASE + 0.7, b, SCREEN + 0.3, BACK, 0.6, 0.5);
  P.use(bronze); P.box(f, a, SCREEN, BACK, b, SCREEN + 0.3, -0.1, TH);
  screen(P, f, a, b, BASE + 0.7, SCREEN, 7);
  // cornices and coping wrap round from the front
  P.use(trim);
  for (const y of [HEAD, HEAD + 0.9]) {
    if (P.near) moulding(g, f, 0, R, y, [[0, 0], [0.12, 0.05], [0.14, 0.2], [0.3, 0.28], [0.3, 0.45], [0, 0.5]]);
    else P.trim(f, 0, y, 0, R, y + 0.45, 0.2, TH);
  }
  P.trim(f, 0, TOP - 0.5, 0, L, TOP, 0.25, TH);
  // pilasters and attic openings above the neighbour's roof
  const n = 3, w = (L - R) / n;
  for (let i = 0; i < n; i++) {
    const x = R + i * w, c = x + w / 2;
    P.use(trim); P.trim(f, x, 13, 0, x + 1.2, TOP - 0.5, 0.15, TV);
    P.use(bronze); P.rect(f, c - 1.5, HEAD + 1.5, c + 1.5, TOP - 0.7, 0.02);
    P.use(S('louvre', COPPER, 'louvre')); P.rect(f, c - 1.4, HEAD + 1.6, c + 1.4, TOP - 0.8, 0.04);
  }
  // a pair of wall lamps on the granite foot
  for (const x of [0.8, 6.3]) {
    P.use(bronze); P.trim(f, x - 0.1, 3.0, 0, x + 0.1, 3.4, 0.14, BOX);
    g.light('#ffc890', 1.4); P.rect(f, x - 0.06, 3.05, x + 0.06, 3.35, 0.15);
  }
  P.spill(f, 3.5, 3.2, 1.2, '#ffa860', 6, 9);
  if (!P.near) return;
  P.use(S('paint', shadeHex(STONE, 0.66)));
  for (let y = BASE + 1.8; y < TOP - 0.2; y += 1.3) { P.rect(f, 0, y, a, y + 0.03, 0.01); P.rect(f, b, y, R, y + 0.03, 0.01); }
  g.color('#4a4b4e');
  for (let y = 1.6; y < BASE; y += 1.1) P.rect(f, 0, y, R, y + 0.025, 0.01);
}
