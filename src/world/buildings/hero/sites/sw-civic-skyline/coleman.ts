// Peninsula Plaza, the two Peninsula hotels, Capitol and Pullman Hill Street.
import { bearingOf, cleanRing, orient, safeInset } from '../../../core/geom';
import type { Building, Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { cells, clad, edges, paint, Plan, ROOF, shift, skin, TUNE } from './kit';
import type { Kit, Skin } from './kit';

const WASH: Hex = '#f8e6cc', ROOM: Hex = '#f6e4cc', SIGN: Hex = '#c0ccff';
const G = 0.26;

const louvre: HeroSurface = { mat: 'louvre', tint: '#8d9094', sculpt: 'louvre', bounce: 0.4 };

/** Plan with u pointing roughly north-east or south-east. */
function planOf(b: Building, toward: Vec2) {
  const o = b.parts[0].obb, s = o.u[0] * toward[0] + o.u[1] * toward[1] < 0 ? -1 : 1;
  return { P: new Plan(o.c, [o.u[0] * s, o.u[1] * s]), hu: o.hu, hv: o.hv };
}

function board(k: Kit, f: HeroFrame, s: Skin, w: number, h0: number, h1: number, d: number, text: string, c = f.len / 2) {
  if (k.far) { k.m.sign(f, c - w / 2, k.g + h0, c + w / 2, k.g + h1, d, { text, color: '#c8d0e8', glow: 0.8 }); return; }
  k.use(s); k.rect(f, c - w / 2, h0, c + w / 2, h1, d);
}

// ---------------------------------------------------------------- Peninsula Plaza
function plaza(k: Kit, b: Building) {
  const C: Hex = '#d8d7d1', W = G * TUNE.wash;
  const far = cells({ cell: [1.62, 3.65], frame: [0.4, 0.3], frameColor: C, tint: '#4a4644', litShare: 0.42, kelvin: 4200 });
  const wall = skin('ppwall', C, W, WASH, undefined, 0.6);
  const faces = ['ppa', 'ppb', 'ppc'].map((t) => skin(t, '#a8a7a2', W, WASH, far, 0.6));
  const pier = { ...wall, glow: W * 1.7 };
  const crown = skin('ppcrown', '#8a8a88', W, WASH, cells({ cell: [1.62, 7], frame: [0.4, 0.15], frameColor: C, tint: '#3c3e42', lit: 0.1 }), 0.6);
  const corner = skin('ppcorner', C, W, WASH, undefined, 0.6);
  const flute = skin('ppflute', C, W, WASH, undefined, 0.6);
  const back = skin('ppback', C, W, WASH, undefined, 0.6);
  const pod = skin('pppod', '#a09e98', G, WASH, cells({ cell: [1.5, 4], frame: [0.3, 0.2], frameColor: C, litShare: 0.6 }), 0.5);
  const sign = skin('ppsign', C, 0.7, SIGN, undefined, 0.55), cjk = skin('ppcjk', C, 0.7, SIGN, undefined, 0.55);

  for (const p of b.parts) {
    if (p.top > 60) continue;
    const r = orient(cleanRing(p.poly, 0.8));
    for (const f of edges(r)) {
      if (p.base > 1 || f.len < 6) { k.use(wall); k.tex(f, 0, p.base, f.len, p.top); continue; }
      k.pane(f, 0, 0, f.len, 5, 0, cells({ room: 'shop', cell: [6, 5], litShare: 0.9, frame: [0.1, 0.1], frameColor: '#8a8884', kelvin: 3600 }));
      k.use(pod); k.fit(f, 0, 5, f.len, p.top, 1.5);
    }
    k.use(ROOF); k.cap(r, p.top);
  }

  const t = b.parts.find((p) => p.top > 60)!;
  // regular octagon about the mapped centre
  const o = t.obb, P = new Plan(o.c, o.u), H = 17.8, ch = 3.7;
  const ring = P.ring(-H, -H, H, H, ch);
  const F = 3.65, h0 = 25, h1 = h0 + 20 * F, h2 = h1 + 8.2, top = 110.6, PIER = 1.4;   // 98, 106.2
  const inset = k.far ? 0 : 0.5;
  // grazing light under the crown band and the parapet
  const line: HeroSurface = paint(C, { bounce: 0.6, glow: 0.12 * TUNE.wash, glowColor: WASH });
  let n = 0;
  for (const f of edges(ring)) {
    const L = f.len, br = bearingOf(f.n[0], f.n[1]);
    // parapet set back behind the crown
    const pf = shift(f, -inset);
    k.use(wall); k.tex(pf, -inset, h2, L + inset, top);
    if (!k.far) k.slab(f, -0.3, L + 0.3, -inset - 0.2, 0, h2);
    if (L < 10) {
      k.use(wall); k.tex(f, 0, 18, L, h0);
      k.use(corner); k.tex(f, 0, h0, L, h1 + 0.6);
      k.use(flute); k.rect(f, 0, h1 + 0.6, L, h2);
      continue;
    }
    const dep = k.far ? 0 : 0.6, m = 0.6, w = (L - 2 * m - 2 * PIER) / 3;
    k.use(wall); k.tex(f, 0, 18, L, h0);
    k.tex(f, 0, h0, m, h2); k.tex(f, L - m, h0, L, h2);
    k.tex(f, m, h1 + 0.4, L - m, h1 + 1.0);
    k.tex(f, m, h2 - 0.3, L - m, h2);
    k.use(k.far ? wall : line); k.rect(f, m, h1, L - m, h1 + 0.4); k.rect(f, m, h2 - 0.7, L - m, h2 - 0.3);
    const inner = shift(f, -dep);
    const core = br > 270 && br < 340, river = br > 180 && br < 240;
    // the river face is only raced past by day, so filtered mullions keep its fine fins unbroken
    const striped = river && k.lod === 1 && TUNE.stripe > 0;
    if (core) { k.use(back); k.fit(inner, m, h0, L - m, h1, 8.1, F); }
    else if (!striped) { k.use(faces[n++ % 3]); k.rect(inner, m, h0, L - m, h1); }
    for (let i = 0; i < 3; i++) {
      const s = m + i * (w + PIER);
      if (striped) {
        const fin: HeroWindow = { room: 'office', tint: '#4a4644', lit: 0.6, kelvin: 4200, depth: 6, reflect: 0.25, blind: 0, bars: [5, 1], frameColor: '#e4e4e0', grade: { gain: 0.6, chroma: 0.1, steady: 0.9, bar: TUNE.stripe } };
        for (let j = 8; j < 20; j++) k.pane(inner, s, h0 + j * F, s + w, h0 + (j + 1) * F, 0, { ...fin, seed: 20 * i + j, frame: [0, 0.2] });
        k.pane(inner, s, h0, s + w, h0 + 8 * F, 0, { ...fin, seed: i, cell: [w / 6, F], bars: [1, 1], frame: [0.4, 0.3], litShare: 0.3 });
        k.pane(inner, s, h1 + 1.0, s + w, h2 - 0.7, 0, { ...fin, seed: 90 + i, tint: '#3c4048', blind: 0, frame: [0, 0.05] });
      } else { k.use(crown); k.rect(inner, s, h1 + 1.0, s + w, h2 - 0.7); }
      if (i < 2) {
        k.use(pier);
        if (k.far) k.rect(f, s + w, h1 + 1.0, s + w + PIER, h2 - 0.7);
        else k.box(f, s + w, core ? h1 + 1.0 : h0, -dep, s + w + PIER, h2 - 0.7, 0, 1 | 4 | 8);
      }
    }
    if (!k.far) {
      k.use(wall); k.reveal(f, m, h0, L - m, h1, -dep, 0); k.reveal(f, m, h1 + 1.0, L - m, h2 - 0.7, -dep, 0);
      if (k.near && !core) for (let i = 0; i < 3; i++) for (let j = 1; j < TUNE.cols; j++) {
        const s = m + i * (w + PIER) + j * w / TUNE.cols;
        k.box(f, s - 0.28, h0, -dep, s + 0.28, h1, -dep + 0.4, 1 | 4 | 8);
      }
    }
    if (river) board(k, pf, cjk, 13, h2 + 0.7, h2 + 3.7, 0.08, 'PENINSULA PLAZA');
    else if (!core) board(k, pf, sign, 22, h2 + 0.7, h2 + 3.7, 0.08, 'PENINSULA PLAZA');
  }
  k.use(ROOF); k.cap(P.ring(-H + inset, -H + inset, H - inset, H - inset, ch), top);
  k.block(P.ring(-7, -7, 7, 7), top, top + 2.5, louvre);
}

// ---------------------------------------------------------------- Excelsior
function excelsior(k: Kit, b: Building) {
  const { P, hu, hv } = planOf(b, [0.5, -0.87]);
  const C: Hex = '#deded8', B = 4.0, F = 3.3;
  const far = cells({ room: 'hotel', cell: [B, F], frame: [0.5, 0.35], frameColor: C, tint: '#4c5c60', litShare: 0.5, kelvin: 3400 });
  const body = ['exa', 'exb'].map((t) => skin(t, '#a8a8a4', G, ROOM, far, 0.6));
  const upper = skin('extop', '#b0b0ac', G, ROOM, far, 0.6);
  const white = clad('wall', C, { bounce: 0.6, glow: 0.016, glowColor: ROOM });
  const green = paint('#a9c2b6', { bounce: 0.5, rough: 0.5, glow: 0.012, glowColor: ROOM });
  const h0 = 23.4, h1 = h0 + 16 * F, h2 = h1 + 2 * F, h3 = h2 + 3.0;   // 76.2, 82.8, 85.8
  const U = hu - 0.6, V = hv - 0.6;
  const bays = (l: number) => (l > 25 ? 9 : 4);
  k.use(white); k.prism(P.ring(-U, -V, U, V), 0, h0, false);
  P.faces(-U, -V, U, V).forEach((f, i) => {
    const nb = bays(f.len), m = 0.5, w = (f.len - 2 * m) / nb;
    k.use(white); k.rect(f, 0, h0, m, h1); k.rect(f, f.len - m, h0, f.len, h1);
    k.use(body[i % 2]); k.fit(f, m, h0, f.len - m, h1, B, F, (i >> 1) * B * 2, (i % 2) * F * 3);
    if (!k.far) { k.use(white); for (let j = 0; j <= nb; j++) { const s = m + j * w; k.box(f, s - 0.3, h0, 0, s + 0.3, h1, 0.35, 13); } }
  });
  // projecting framed boxes on the top two floors
  const o = 0.8;
  P.faces(-U - o, -V - o, U + o, V + o).forEach((f) => {
    k.use(upper); k.fit(f, 0, h1, f.len, h2, B);
    if (!k.far) {
      k.use(white); k.box(f, -0.1, h1 - 0.3, -o, f.len + 0.1, h1 + 0.3, 0.2, 1 | 16 | 32);
      k.box(f, -0.1, h1 + F - 0.25, -o, f.len + 0.1, h1 + F + 0.25, 0.2, 1 | 16 | 32);
      k.box(f, -0.1, h2 - 0.3, -o, f.len + 0.1, h2 + 0.3, 0.25, 1 | 16 | 32);
    }
  });
  const r2 = P.ring(-U - o, -V - o, U + o, V + o);
  k.use(white); k.cap(r2, h1, true);
  const r3 = P.ring(-U + 0.6, -V + 0.6, U - 0.6, V - 0.6);
  k.use(white); k.prism(r3, h2, h3 - 1.0, false);
  k.use(green); k.prism(r3, h3 - 1.0, h3, false);
  k.use(ROOF); k.cap(r3, h3); k.cap(r2, h2);
  // sign box
  const box = P.faces(-12, -4.5, 4, 4.5);
  k.block(P.ring(-12, -4.5, 4, 4.5), h3, h3 + 4, white);
  const sg = skin('exsign', C, 0.4, SIGN, undefined, 0.55);
  board(k, box[0], sg, 14, h3 + 0.9, h3 + 3.3, 0.08, 'EXCELSIOR');
  board(k, box[2], sg, 14, h3 + 0.9, h3 + 3.3, 0.08, 'EXCELSIOR');
  if (!k.far) { k.use(white); k.m.cyl(...P.p(-11, 3), 0.3, k.g + h3 + 4, k.g + h3 + 8, 6); }
}

// ---------------------------------------------------------------- Peninsula Hotel
function peninsula(k: Kit, b: Building) {
  const { P, hu, hv } = planOf(b, [0.48, -0.88]);
  const C: Hex = '#dadad4', B = 7.0, F = 3.3;
  const far = cells({ room: 'hotel', cell: [3.5, F], frame: [0.1, 0.38], frameColor: C, tint: '#46525a', litShare: 0.5, kelvin: 3400 });
  const body = ['pha', 'phb'].map((t) => skin(t, '#a4a4a0', G, ROOM, far, 0.6));
  const upper = skin('phtop', '#a8a8a4', G, ROOM, far, 0.6);
  const notchS = skin('phnotch', C, G, ROOM, undefined, 0.6);
  const roof = skin('phroof', '#5e8482', G, ROOM, undefined, 0.45);
  const white = clad('wall', C, { bounce: 0.6, glow: 0.016, glowColor: ROOM });
  const h0 = 22, nf = 15, h1 = h0 + nf * F, h2 = h1 + 2 * F, h3 = h2 + 5.4;   // 71.5, 78.1, 83.5
  const U = hu, V = hv, notch = 1.8, back = 3.6;
  // notched corners
  const ring = orient([P.p(-U + notch, -V), P.p(U - notch, -V), P.p(U - notch, -V + notch), P.p(U, -V + notch), P.p(U, V - notch), P.p(U - notch, V - notch), P.p(U - notch, V), P.p(-U + notch, V), P.p(-U + notch, V - notch), P.p(-U, V - notch), P.p(-U, -V + notch), P.p(-U + notch, -V + notch)]);
  k.use(white); k.prism(ring, 0, h0, false);
  edges(ring).forEach((f, i) => {
    if (f.len < 5) {
      k.use(notchS); k.tex(f, 0, h0, f.len, h2);
      return;
    }
    const dep = k.far ? 0 : 0.7, long = f.len > 25;
    // five equal bays on the long faces; narrow, wide, narrow on the ends
    const cuts = (long ? [0, 0.2, 0.4, 0.6, 0.8, 1] : [0, 0.27, 0.73, 1]).map((t) => t * f.len), nb = cuts.length - 1;
    k.use(body[i % 2]); k.fit(f, 0, h0, f.len, h1, B, F, (i % 3) * B, (i % 4) * F, -dep);
    if (!k.far) {
      k.use(white);
      for (let j = 0; j < nf; j++) { const h = h0 + j * F; k.box(f, 0, h, -dep, f.len, h + 1.15, 0, 1 | 16 | 32 | 12); }
      for (let j = 0; j <= nb; j++) { const s = Math.min(f.len - 0.3, Math.max(0.3, cuts[j])); k.box(f, s - 0.25, h0, -dep, s + 0.25, h1, 0.05, 13); }
      if (!long) { k.use(paint('#3a4248', { bounce: 0.3 })); k.rect(f, f.len / 2 - 0.35, h0, f.len / 2 + 0.35, h1, 0.03); }
    }
    // framed bays of the top two floors between paired posts that run up the mansard
    for (let j = 0; j < nb; j++) {
      const s0 = cuts[j] + 0.3, s1 = cuts[j + 1] - 0.3;
      k.use(upper); k.fit(f, s0, h1, s1, h2, B / 2, 0, (j % 3) * B, 0, 0.6);
      k.use(white);
      if (!k.far) {
        k.box(f, s0, h1, -dep, s1, h2, 0.6, 12 | 32);
        k.box(f, s0, h2 - 0.2, -dep, s1, h2 + 0.4, 0.8, 61);
        k.rect(f, s1, h1, s1 + 0.6, h2, -dep);
        for (const s of [s0, s1 - 0.6]) k.box(f, s, h1 - 0.3, 0.5, s + 0.6, h2 + 0.4, 0.95, 13);
        rib(k, f, cuts[j] + 0.1, h2 + 0.3, 0.7, h3 + 0.1, -back);
        if (j === nb - 1) rib(k, f, cuts[nb] - 0.1, h2 + 0.3, 0.7, h3 + 0.1, -back);
      } else k.rect(f, s1, h1, s1 + 0.6, h2);
    }
  });
  // shallow mansard
  const a = P.ring(-U + 0.2, -V + 0.2, U - 0.2, V - 0.2, notch), c = P.ring(-U + back, -V + back, U - back, V - back, 0.8);
  k.use(roof); k.skirt(a, h2, c, h3);
  k.use(ROOF); k.cap(c, h3); k.cap(ring, h2);
  // rooftop sign on a long white box
  const sg = skin('phsign', C, 0.7, SIGN, undefined, 0.55);
  k.block(P.ring(-11.5, -3, 11.5, 3), h3, h3 + 5, white);
  const fs = P.faces(-11.5, -3, 11.5, 3);
  board(k, fs[0], sg, 20, h3 + 0.5, h3 + 4.5, 0.08, 'PENINSULA');
  board(k, fs[2], sg, 20, h3 + 0.5, h3 + 4.5, 0.08, 'PENINSULA');
}

/** White rib climbing a sloped roof. */
function rib(k: Kit, f: HeroFrame, s: number, h0: number, d0: number, h1: number, d1: number) {
  const w = 0.42, t = 0.35;
  const q = (x: number, h: number, d: number): Vec3 => k.p(f, s + x, h, d);
  k.m.quad(q(-w, h0 + t, d0), q(w, h0 + t, d0), q(w, h1 + t, d1), q(-w, h1 + t, d1));
  k.m.quad(q(-w, h0 - t, d0), q(-w, h0 + t, d0), q(-w, h1 + t, d1), q(-w, h1 - t, d1));
  k.m.quad(q(w, h0 + t, d0), q(w, h0 - t, d0), q(w, h1 - t, d1), q(w, h1 + t, d1));
}

// ---------------------------------------------------------------- Capitol
function capitol(k: Kit, b: Building) {
  const C: Hex = '#e2e3e0';
  const body = skin('cap', '#b8bcbc', G, ROOM, cells({ room: 'hotel', cell: [4.5, 3.6], frame: [0.15, 0.33], frameColor: C, tint: '#56707e', litShare: 0.45 }), 0.5);
  const pod = skin('cappod', '#8a9aa2', G, ROOM, cells({ cell: [4, 4.6], frame: [0.15, 0.1], frameColor: C, tint: '#4e6a78', litShare: 0.7 }), 0.5);
  const white = clad('wall', C, { bounce: 0.5, glow: 0.012, glowColor: ROOM });
  const r = orient(cleanRing(b.parts[0].poly, 1));
  let u = 0;
  for (const f of edges(r)) { k.use(pod); k.fit(f, 0, 0, f.len, 16, 4, 0, u); u += f.len; }
  k.use(ROOF); k.cap(r, 16);
  // residential bar along the south-west side and a wing to the north-west
  const { P, hu, hv } = planOf(b, [-0.85, -0.53]);   // u north-west, v north-east
  const bars = [P.ring(-hu + 4, -hv + 3, hu - 4, -hv + 21, 3), P.ring(hu - 22, -hv + 21, hu - 4, hv - 6)];
  bars.forEach((q, i) => {
    const top = 16 + (i ? 9 : 10) * 3.6;
    for (const f of edges(q)) {
      if (f.len < 6) { k.use(white); k.rect(f, 0, 16, f.len, top); continue; }
      k.use(body); k.fit(f, 0, 16, f.len, top, 7, 3.8, i * 7);
      if (!k.far) { k.use(white); for (let h = 16; h < top - 1; h += 3.6) k.box(f, 0, h, 0, f.len, h + 0.6, 0.8, 1 | 16 | 32); }
    }
    k.use(white); k.prism(safeInset(q, 1.5), top, top + 2.5);
    k.use(ROOF); k.cap(q, top);
  });
}

// ---------------------------------------------------------------- Pullman
function pullman(k: Kit, b: Building) {
  const { P, hu, hv } = planOf(b, [0.89, 0.46]);   // u south-east, away from Hill Street
  const C: Hex = '#3a3e44';
  const far = cells({ room: 'hotel', cell: [2.5, 3.6], frame: [0.28, 0.14], frameColor: C, tint: '#4e6078', litShare: 0.55, reflect: 0.7 });
  const body = ['pula', 'pulb'].map((t) => skin(t, '#46505e', G, ROOM, far, 0.6));
  const crown = skin('pulcrown', C, G, ROOM, undefined, 0.5);
  const terra = skin('terra', '#a8543a', G, ROOM, undefined, 0.5);
  const steel = paint('#4a4e54', { metal: 0.3, rough: 0.45, bounce: 0.5, glow: 0.025, glowColor: ROOM });
  const pier = paint('#3e4248', { rough: 0.5, bounce: 0.5, glow: 0.06, glowColor: ROOM });
  for (const f of P.faces(-hu, -hv, hu, hv)) {
    k.pane(f, 0, 0, f.len, 6, 0, cells({ room: 'lobby', cell: [6, 6], litShare: 0.9, frame: [0.1, 0.1], frameColor: C }));
    k.use(terra); k.tex(f, 0, 6, f.len, 20);
  }
  k.use(ROOF); k.cap(P.ring(-hu, -hv, hu, hv), 20);
  const logo = skin('pulsign', C, 0.32, '#e8ecf4', undefined, 0.5);
  // main slab on the Hill Street side
  const h0 = 20, h1 = h0 + 13 * 3.6, top = 72, u0 = -hu + 2, u1 = u0 + 26, V = hv - 3;
  P.faces(u0, -V, u1, V).forEach((f, i) => {
    const L = f.len, pw = 5, nb = L > 35 ? 4 : 2, w = (L - pw) / nb;
    k.use(pier); k.box(f, 0, h0, -1, pw, top + 1.5, 0.6, 29);
    if (!k.far) { k.use(logo); k.rect(f, 0.3, top - 15.5, pw - 0.3, top + 0.5, 0.68); }
    for (let j = 0; j < nb; j++) {
      const s = pw + j * w;
      k.use(body[(i + j) % 2]); k.fit(f, s, h0, s + w, h1, 2.5, 3.6, (i + j) * 5, j * 3.6);
      if (!k.far) { k.use(steel); k.box(f, s + w - 0.6, h0, -0.4, s + w + 0.4, top + 0.6, 1.0, 29); }
    }
    k.use(crown); k.tex(f, pw, h1, L, top);
  });
  k.use(ROOF); k.cap(P.ring(u0, -V, u1, V), top);
  // lower wing behind, under open steel frames
  const wt = h0 + 4 * 3.6, v0 = -V + 6, v1 = V - 8, e = hu - 4;
  P.faces(u1, v0, e, v1).forEach((f, i) => {
    k.use(body[i % 2]); k.fit(f, 0, h0, f.len, wt, 2.5, 3.6, i * 5);
    if (k.far) return;
    k.use(steel);
    const n = Math.max(1, Math.round(f.len / 8));
    for (let j = 0; j <= n; j++) { const s = j * f.len / n; k.box(f, s - 0.35, h0, -0.3, s + 0.35, wt + 4, 0.6, 13); }
    k.box(f, 0, wt + 3.6, -0.3, f.len, wt + 4.2, 0.6, 1 | 16 | 32);
  });
  k.use(ROOF); k.cap(P.ring(u1, v0, e, v1), wt);
}

export function coleman(k: Kit) {
  const [pp, ph, ex, cap, pul] = k.b;
  plaza(k, pp); peninsula(k, ph); excelsior(k, ex); capitol(k, cap); pullman(k, pul);
}
