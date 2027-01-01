// The ground floor: a grey clad canopy over the Cecil Street entrance and an open coffee shop under maroon awnings on McCallum Street.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import * as L from './look';

const { FLOOR: Y, SOF, CAN0, CAN1 } = L;
const DM = 5.5, DC = 3.2, OUTC = 1.8;

const inner = (tint: Hex, glow = 0.05): HeroSurface => ({ mat: 'plaster', tint, rough: 0.8, detail: 0.15, indoor: 0.5, glow, glowColor: '#ffd8b0', wear: 0 });

/** Round coffee-shop table with four plastic stools. */
function table(k: Kit, col: Hex) {
  k.use(L.paint('#cfcac0', { rough: 0.4 })).cyl(0, 0, 0.55, 0.72, 0.77, 12);
  k.cap(Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785) * 0.55, Math.sin(i * 0.785) * 0.55] as [number, number]), 0.72, true);
  k.use(L.DARKF).cyl(0, 0, 0.05, 0, 0.72, 6, 0.05, false); k.cyl(0, 0, 0.25, 0, 0.04, 8);
  k.use(L.paint(col, { rough: 0.45 }));
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.6; k.cyl(Math.cos(a) * 0.85, Math.sin(a) * 0.85, 0.19, 0, 0.45, 7, 0.15); }
}
function seat(k: Kit, f: HeroFrame, s: number, d: number, i: number) {
  const col: Hex = i % 3 === 2 ? '#c86a2a' : '#a8302a';
  k.inst('table' + col, f, s, Y, d, (q) => table(q, col));
  k.contact(f, s, d, Y, 1.3, 1.3, 0.45);
}

/** Market umbrella of alternating gores. */
function umbrella(k: Kit, f: HeroFrame, s: number, d: number, cols: Hex[], r = 1.5) {
  const c = k.p(f, s, Y + 2.75, d), n = 8;
  k.use(L.FRAME).rod(k.p(f, s, Y, d), c, 0.03);
  for (let i = 0; i < n; i++) {
    const e = (j: number, h: number, q = r): Vec3 => { const a = (j / n) * Math.PI * 2; return k.p(f, s + Math.cos(a) * q, Y + h, d + Math.sin(a) * q); };
    const m0 = e(i, 2.55, r * 0.6), m1 = e(i + 1, 2.55, r * 0.6), o0 = e(i, 2.2), o1 = e(i + 1, 2.2);
    k.use(L.paint(cols[i % cols.length], { mat: 'fabric', rough: 0.9, bounce: 0.5 }));
    for (const t of [[0, 1, 0], [0, -1, 0]] as Vec3[]) { k.polyT([c, m0, m1], t); k.quadT(m0, m1, o1, o0, t); }
  }
}

/** Sloping canvas awning with a valance. */
function awning(k: Kit, f: HeroFrame, a: number, b: number, o = 3.2, sign = false) {
  const h0 = SOF + 0.85, h1 = 2.85, v = sign ? 0.6 : 0.4, n = k.near ? Math.max(1, Math.round((b - a) / 1.5)) : 1;
  const P = (i: number, t: number): Vec3 => k.p(f, a + ((b - a) * i) / n, h0 + (h1 - h0) * t - (k.near ? 0.06 * Math.sin(t * Math.PI) : 0), o * t);
  const steps = k.near ? 3 : 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < steps; j++) {
    const t0 = j / steps, t1 = (j + 1) / steps, u0 = a + ((b - a) * i) / n, u1 = a + ((b - a) * (i + 1)) / n;
    k.use(L.AWNING).uvq(P(i, t1), P(i + 1, t1), P(i + 1, t0), P(i, t0), [u0, 1 - t1, u1, 1 - t0]);
    k.use(L.AWNING_U).quad(P(i, t0), P(i + 1, t0), P(i + 1, t1), P(i, t1));
  }
  if (sign) k.use(L.art('signs', 0.5)).cell(f, a, h1 - v, b, h1, o, L.SIGN.valance);
  else k.use(L.AWNING).uvq(k.p(f, a, h1 - v, o), k.p(f, b, h1 - v, o), k.p(f, b, h1, o), k.p(f, a, h1, o), [a, 0, b, 0.15]);
  k.use(L.AWNING_U).quad(k.p(f, b, h1 - v, o), k.p(f, a, h1 - v, o), k.p(f, a, h1, o), k.p(f, b, h1, o));
  if (!k.near) return;
  k.use(L.DARKF);
  for (const x of [a + 0.05, b - 0.05]) k.rod(k.p(f, x, h0 - 0.05, 0), k.p(f, x, h1 - 0.05, o - 0.05), 0.03, 4);
  k.rod(k.p(f, a, h1 - 0.02, o), k.p(f, b, h1 - 0.02, o), 0.03, 4);
}

/** Back wall of the coffee shop: generated interiors between piers, with a modelled counter in front. */
function stalls(k: Kit, f: HeroFrame, a: number, b: number, d: number, order: number[], boards: number[]) {
  const n = order.length, w = (b - a) / n;
  order.forEach((i, j) => {
    const x = a + j * w, c = x + w / 2;
    k.use(L.art('rooms', [1.5, 1.4, 1.4, 1.8][i], { indoor: 0.6, bounce: 0 })).cell(f, x, Y, x + w, SOF, d, L.roomUV(i));
    k.use(inner('#6e5a4c', 0.06)).box(f, x - 0.2, Y, d, x + 0.2, SOF, d + 0.5, 13);
    if (boards[j] >= 0) {
      k.use(L.DARKF).box(f, c - 1.1, 2.7, d, c + 1.1, 3.3, d + 0.15, 60);
      k.use(L.art('signs', 0.7)).cell(f, c - 1.05, 2.73, c + 1.05, 3.27, d + 0.15, L.SIGN.stall(boards[j]));
    }
    k.light(k.p(f, c, SOF - 0.5, d + 2.2), L.LAMPW, 0.7, 6);
  });
}

function mccallum(k: Kit, f: HeroFrame) {
  const E = f.len;
  if (!k.near) {
    k.pane(f, 0, -1, E, SOF, 0, { room: 'kopitiam', lit: 0.6, kelvin: 3200, cell: [E / 4, SOF + 1], litShare: 1, frame: [0.1, 0.05], frameColor: '#4a3a36' });
    if (!k.far) { awning(k, f, 0.6, 6.6); awning(k, f, 7.1, 13.2); awning(k, f, 17.6, 25.4, 3.2, true); }
    return;
  }
  k.use(inner('#4e4842', 0.05)).flat(f, 0, E, -DM, 0, SOF, true);
  k.use(inner('#5a4a40')).jamb(f, E, -1, SOF, -DM, 0, -1);
  k.use(L.art('rooms', 0.9, { indoor: 0.6, bounce: 0 })).cell(L.face(E, -DM, E, 0), 0.2, Y, DM - 0.6, SOF, 0.03, L.roomUV(3));
  k.use(L.CONC_IN).box(f, 0, SOF - 0.3, -0.4, E, SOF, 0, 35);
  stalls(k, f, DC + 0.4, E, -DM, [1, 0, 3, 2], [0, 1, 2, -1]);
  k.use(inner('#5a4a40')).rect(f, DC, Y, DC + 0.4, SOF, -DM);
  // columns on the building line
  for (const x of [0, 8.3, 17.5, E - 0.3]) {
    const a = Math.max(0, x - 0.3), b = Math.min(E, x + 0.3);
    k.use(L.paint('#6e6862', { mat: 'plaster', detail: 0.3 })).box(f, a, -1, -0.6, b, SOF, 0, 15);
    k.contact(f, (a + b) / 2, -0.35, Y, 0.9, 0.9);
  }
  k.use(L.LAMP);
  for (let x = 2; x < E - 1; x += 3.2) for (const d of [-1.4, -3.6]) k.flat(f, x - 0.5, x + 0.5, d - 0.06, d + 0.06, SOF - 0.03, true);
  let i = 0;
  for (const x of [2.6, 5.8, 10.8, 14.4, 20.2, 23.4]) { seat(k, f, x, -1.3, i++); if (i % 2) seat(k, f, x + 0.6, -3.4, i); }
  // the gap at s 14 leaves room for the street tree
  awning(k, f, 0.6, 6.6); awning(k, f, 7.1, 13.2); awning(k, f, 17.6, 25.4, 3.2, true);
  umbrella(k, f, 16.1, 0.9, ['#3a9ab8', '#4aa8c0'], 1.2);
  umbrella(k, f, 27.4, 0.9, ['#c83a30', '#d8b030'], 1.4);
  seat(k, f, 27.4, 0.9, 0);
}

function cecil(k: Kit, f: HeroFrame) {
  const E = f.len;
  // clad canopy
  k.use(L.CLAD).box(f, -0.4, CAN0, 0, E + 0.6, CAN1, OUTC, 61);
  if (!k.far) {
    k.use(L.art('signs', 0.6)).cell(f, 3.6, CAN0 + 0.1, 11.07, CAN1 - 0.1, OUTC + 0.02, L.SIGN.name);
    k.cell(f, 17.6, CAN0 + 0.1, 21.33, CAN1 - 0.1, OUTC + 0.02, L.SIGN.num);
  }
  if (!k.near) { k.pane(f, 0, -1, E, SOF, 0, L.lobby(3, 0.5, { cell: [E / 4, SOF + 1], litShare: 0.6, frame: [0.2, 0.05], frameColor: '#4a3a36' })); return; }
  k.use(L.CEIL).flat(f, 0, E - DM, -DC, 0, SOF, true);
  k.use(L.GRANITE).jamb(f, 0, -1, SOF, -DC, 0, 1);
  // entrance bays in dark granite
  const bays = [0, 4.6, 9.4, 13.6, E - DM];
  for (let i = 0; i < 4; i++) {
    const a = bays[i], b = bays[i + 1], c = (a + b) / 2;
    k.use(L.GRANITE).box(f, a, -1, -DC, a + 0.9, SOF, -DC + 0.6, 13);
    if (i === 3) {
      k.use(L.GRANITE).rect(f, a + 0.9, -1, b, SOF, -DC);
      k.use(L.art('signs', 0.8)).cell(f, c - 1.0, 1.9, c + 1.9, 2.99, -DC + 0.03, L.SIGN.logo);
    } else {
      const x0 = a + 0.9, back = -DC - 3;
      k.use(inner('#5a4c44', 0.07)).rect(f, x0, Y, b, SOF, back);
      k.jamb(f, x0, Y, SOF, back, -DC, 1); k.jamb(f, b, Y, SOF, back, -DC, -1);
      k.use(inner('#4a4440', 0.05)).flat(f, x0, b, back, -DC, SOF, true);
      k.use({ mat: 'marble', tint: '#8a8078', rough: 0.3, indoor: 0.5, glow: 0.05, glowColor: '#ffd8b0' }).flat(f, x0, b, back, -DC, Y);
      if (i === 1) for (const o of [-0.9, 0.9]) k.use({ mat: 'steel-brushed', tint: '#b0a898', rough: 0.35, metal: 0.6, indoor: 0.5, glow: 0.12, glowColor: '#ffd8b0' }).rect(f, c + 0.45 + o - 0.6, Y, c + 0.45 + o + 0.6, 2.5, back + 0.03);
      else if (i === 2) k.use({ mat: 'timber', tint: '#8a6444', rough: 0.6, indoor: 0.5, glow: 0.1, glowColor: '#ffd8b0' }).box(f, c - 1, Y, back + 0.8, c + 1.6, 1.3, back + 1.4, 29);
      else k.use(L.art('rooms', 0.9, { indoor: 0.5, bounce: 0 })).cell(f, x0 + 0.3, 0.8, b - 0.3, 2.6, back + 0.03, L.roomUV(3));
      k.use({ ...L.LAMP, indoor: 1, glow: 1.2 }).flat(f, x0 + 0.5, b - 0.5, -DC - 1.6, -DC - 1.4, SOF - 0.02, true);
      k.use(L.DARKF);
      for (let j = 0; j <= 3; j++) { const x = x0 + ((b - x0) * j) / 3; k.box(f, x - 0.05, Y, -DC - 0.05, x + 0.05, SOF, -DC + 0.05, 13); }
      k.box(f, x0, 2.8, -DC - 0.05, b, 2.9, -DC + 0.05, 49);
      k.use({ mat: 'glass-clear', rough: 0.05, transmit: '#b8a8a0' }).rect(f, x0, Y, b, SOF, -DC);
    }
    k.use(L.LAMP).flat(f, c - 0.15, c + 0.15, -1.6, -1.3, SOF - 0.02, true);
    k.flat(f, c - 0.15, c + 0.15, 0.8, 1.1, CAN0 - 0.02, true);
    k.light(k.p(f, c, SOF - 0.5, -0.8), L.LAMPW, 0.4, 5);
  }
  k.use(L.GRANITE).box(f, E - DM - 0.5, -1, -DC - 0.4, E - DM, SOF, -DC + 0.6, 15);
  // food stall at the corner
  k.use(L.DARKF).box(f, 18.4, 2.8, -1.2, 21.6, 3.4, -1.05, 62);
  k.use(L.art('signs', 0.7)).cell(f, 18.45, 2.83, 21.55, 3.37, -1.05, L.SIGN.stall(3));
  umbrella(k, f, 21.2, 1.0, ['#3a9ab8', '#58b0c8'], 1.5);
  seat(k, f, 21.2, 1.0, 0);
  umbrella(k, f, 18.0, 1.2, ['#3a8a5a', '#d8b030', '#c83a30'], 1.4);
  seat(k, f, 18.0, 1.2, 2);
}

export function ground(k: Kit) {
  const { LEN_M: M, LEN_C: C, CHAMF: H } = L;
  mccallum(k, L.face(0, 0, M - H, 0));
  cecil(k, L.face(0, -C, 0, 0));
  if (!k.near) return;
  k.use(L.TILEF).prism(L.boxR(0, -DM, M - H, 0), -1, Y);
  k.use(L.PAVE).prism(L.boxR(-3, -C, 0, 1.6), -1, Y);
  k.prism(L.boxR(0, 0, M + 0.5, 2.0), -1, Y);
  k.prism(L.boxR(0, -C, DC, -DM), -1, Y);
}
