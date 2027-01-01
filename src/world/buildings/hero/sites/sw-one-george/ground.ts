// Open ground floor: round columns, three curved glass drums, the curtain wall behind them, the core and the drop-off.
import { frameOn } from '../../api';
import { spare } from './calibrate';
import type { HeroFrame } from '../../api';
import type { Vec2 } from '../../../core/types';
import { Batch, W, WEST, arc, edges, facing, hash, rectPts } from './kit';
import type { K } from './kit';
import { CE0, COOL, CR, CU0, E0, EP, M, N, SIGN, SOF, U0, U1, V, WALK, drumSkin } from './look';
import { OPEN, northEnd } from './north';
import { hedge, roundTree } from './plants';

interface Drum { cu: number; ce: number; ru: number; re: number; a0: number; a1: number; h: number; tile: string; sq: number; off: number }
const LOBBY = E0 + 7.5;
/** The glass of the drums runs just behind the columns. */
const FRONT = CE0 + CR + 0.15;
const TALL = SOF - WALK - 0.15, LOW = 7.2;
const A_RU = (41.5 - V.drumN) / 2;
const DRUMS: Drum[] = [
  { cu: V.drumN + A_RU, ce: FRONT + 7, ru: A_RU, re: 7, a0: N.end, a1: 100, h: TALL, tile: 'drumA', sq: 4, off: 10.15 },
  { cu: 50.5, ce: FRONT + 5.5, ru: 5.5, re: 5.5, a0: -100, a1: 100, h: TALL, tile: 'drumA', sq: 3.6, off: 17 },
  { cu: V.lowU, ce: FRONT + 5.1, ru: V.lowR, re: 5.0, a0: -100, a1: 170, h: LOW, tile: 'drumC', sq: 3.6, off: 0 },
  // the same drum's rounded end toward South Canal Road
  { cu: V.drumN + A_RU, ce: FRONT + 7, ru: A_RU, re: 7, a0: -178, a1: N.end, h: TALL, tile: 'drumN', sq: 4, off: 2 },
];
const CLEAR = 2.6, SEG = 40;
const path = (d: Drum, inset = 0, n = SEG, a0 = d.a0, a1 = d.a1) => arc(d.cu, d.ce, d.ru - inset, d.re - inset, a0, a1, n, d.sq);
/** Frame tangent to a drum at angle `a`, facing out. */
function on(d: Drum, a: number, inset = 0): HeroFrame {
  const [p, q] = path(d, inset, 1, a - 1, a + 1), f = frameOn(W(p[0], p[1]), W(q[0], q[1]));
  return { ...f, o: [f.o[0] + f.t[0] * f.len / 2, f.o[1] + f.t[1] * f.len / 2] };
}

function drum(k: K, d: Drum) {
  const y = WALK, top = y + d.h, skin = drumSkin(d.tile), low = d.h < 9;
  if (!k.near) {
    const p = path(d, 0, k.far ? 8 : 20);
    if (k.far) for (let i = 0; i < 8; i++) { const f = frameOn(W(...p[i]), W(...p[i + 1])); k.pane(f, 0, y, f.len, top, 0, { room: 'lobby', tint: '#3e6a62', lit: 0.6, kelvin: 5000, reflect: 0.4 }); }
    else { k.use(skin).sweep(p, y, top, { v: [0, 1], u0: d.off }); k.use(M.trim).cap(p, top); }
    return;
  }
  const p = path(d), off = d.off;
  k.use(skin).sweep(p, y, top, { v: [0, 1], u0: off, rows: 2 });
  // head and sill
  k.use(M.trim).sweep(path(d, -0.05), top - (low ? 0.16 : 0.1), low ? top + 0.06 : SOF);
  k.use(low ? M.soffitFar : M.trim).cap(p, top + 0.06);
  k.use(M.dark).sweep(path(d, -0.04), y, y + 0.1);
  // slim mullions on every panel joint, carried on from the north end, and a transom over the clear glazing
  const fins = new Batch();
  let acc = off;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]), next = (Math.floor(acc / 1.5) + 1) * 1.5;
    if (next <= acc + seg) {
      const t = (next - acc) / seg, du = (b[0] - a[0]) / seg, de = (b[1] - a[1]) / seg;
      const f = facing(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, de, -du);
      const P = (s: number, h: number, o: number) => k.A(f, s, h, o), w = 0.035, h0 = y + 0.1, h1 = top - 0.1;
      fins.q(P(-w, h0, 0.07), P(w, h0, 0.07), P(w, h1, 0.07), P(-w, h1, 0.07), [f.n[0], 0, f.n[1]]);
      fins.q(P(-w, h0, 0), P(-w, h0, 0.07), P(-w, h1, 0.07), P(-w, h1, 0), [-f.t[0], 0, -f.t[1]]);
      fins.q(P(w, h0, 0.07), P(w, h0, 0), P(w, h1, 0), P(w, h1, 0.07), [f.t[0], 0, f.t[1]]);
    }
    acc += seg;
  }
  k.use(M.joint); fins.out(k.m);
  k.sweep(path(d, -0.05), y + CLEAR - 0.04, y + CLEAR + 0.04);
}

/** Frameless glass doors: slim stiles and a pair of pulls. */
function doors(k: K, f: HeroFrame, w = 2.2) {
  const y = WALK;
  k.use(M.trim);
  for (const s of [-w / 2, 0, w / 2]) k.box(f, s - 0.025, y, -0.05, s + 0.025, y + 2.5, 0.08, 13);
  k.box(f, -w / 2, y + 2.5, -0.05, w / 2, y + 2.58, 0.1, 45);
  k.use(M.steel);
  for (const s of [-0.12, 0.12]) k.box(f, s - 0.02, y + 0.8, 0.08, s + 0.02, y + 1.7, 0.14, 13);
}

function totem(k: K, u: number, e: number, uv: [number, number, number, number]) {
  const f = facing(u, e, -0.7, -0.7);
  k.use(M.dark).box(f, -0.45, WALK, -0.12, 0.45, WALK + 2.6, 0.12, 31);
  k.use(M.signs).tile(f, -0.42, WALK + 0.9, 0.42, WALK + 2.58, 0.13, uv);
}

function lobby(k: K) {
  const y = WALK, [A, B, C] = DRUMS;
  // full-height curtain wall behind the drums, carried on toward the south corner
  // beyond the lower drum the wall steps back to open the colonnade at the corner
  const plan: Vec2[] = [[U0 + 16, LOBBY], [C.cu + 3, LOBBY], [C.cu + 3, LOBBY + 3], [U1 - 4, LOBBY + 3], [U1 - 4, E0 + 24], [U0 + 16, E0 + 24]];
  for (const e of edges(plan)) {
    if (e.side === 'e') continue;
    if (k.far) { k.pane(e.f, 0, y, e.f.len, SOF, 0, { room: 'lobby', tint: '#3c6a62', lit: 0.6, kelvin: 5000, reflect: 0.4 }); continue; }
    // the corner inside the modelled north hall is left open
    const cut = !k.near ? 0 : e.side === 'n' ? OPEN.e - LOBBY : e.side === 'w' && e.a[1] === LOBBY ? OPEN.u - (U0 + 16) : 0;
    const atStart = e.a[0] === U0 + 16 && e.a[1] === LOBBY;
    const s0 = atStart ? cut : 0, s1 = atStart ? e.f.len : e.f.len - cut;
    k.use(M.lobby).tile(e.f, s0, y, s1, SOF, 0, [s0, 0, s1, 1]);
    if (!k.near) continue;
    k.use(M.trim);
    for (let s = 0; s <= e.f.len + 0.01; s += 3) if (s >= s0 && s <= s1 + 0.01) k.box(e.f, s - 0.04, y, 0, s + 0.04, SOF, 0.15, 13);
    for (let h = 2.6; h < SOF - 1; h += 2.6) k.box(e.f, s0, y + h - 0.04, 0, s1, y + h + 0.04, 0.12, 49);
  }
  // the deep passage between the two tall drums
  const g0 = A.cu + A.ru, g1 = B.cu - B.ru, gm = (g0 + g1) / 2;
  if (!k.far) {
    const f = facing(gm - 6, LOBBY - 0.05, 0, -1);
    k.use(M.gap).tile(f, 0, y, 12, SOF, 0, [0, 0, 6, 1]);
  }
  if (!k.near) return;
  doors(k, facing(gm, LOBBY - 0.05, 0, -1), 2.6);
  totem(k, gm + 0.6, E0 + 4.2, SIGN.seven);

  doors(k, on(A, 40)); doors(k, on(B, 30)); doors(k, on(C, 20)); doors(k, on(C, 120));
  k.use(M.signs);
  k.tile(on(C, 125), -0.9, y + 2.75, 0.9, y + 3.2, 0.15, SIGN.salad);
}

function core(k: K) {
  const y = WALK, n = k.near ? 40 : 12;
  const p = arc(U0 + 42, E0 + 33, 20, 11, 0, 360, n, 3).slice(0, n);
  const loop = [...p, p[0]];
  k.use(k.near ? M.core : M.paveFar).sweep(loop, y, SOF, { rows: k.near ? 3 : 1 });
  if (!k.near) return;
  // bronze reveals and lift lobby doors facing the drop-off
  const f = facing(U0 + 62, E0 + 33, 1, 0);
  k.use({ mat: 'bronze', tint: '#7a6448', rough: 0.4, metal: 0.6, bounce: 0.6 });
  for (let h = 1.5; h < SOF - 0.5; h += 1.5) k.box(f, -5, y + h, -0.6, 5, y + h + 0.06, 0.12, 1 | 32 | 16);
  for (let s = -5; s <= 5; s += 1.25) k.box(f, s - 0.03, y + 3, -0.6, s + 0.03, SOF, 0.12, 13);
  k.use({ mat: 'paint', tint: '#b8b0a0', rough: 0.7, detail: 0, indoor: 0.6, glow: 0.4, glowColor: '#f0e8dc' }).rect(f, -3, y, 3, y + 3, 0.15);
  doors(k, { ...f, o: [f.o[0] + f.n[0] * 0.2, f.o[1] + f.n[1] * 0.2] }, 3);
}

function columns(k: K) {
  const col = (u: number, e: number, r = CR) => {
    if (k.far) { k.use(M.columnFar).gbox(u - r, e - r, WALK, u + r, e + r, SOF, 15); return; }
    if (!k.near) { k.use(M.columnFar).cyl(u, e, r, WALK, SOF, 8); return; }
    const rear = e > E0 + 30, seg = e < E0 + 5 ? 24 : rear ? 8 : 10, b = new Batch(), c = k.P(u, 0, e), H = SOF - WALK;
    const rows = rear ? [0, 5, H] : [0, 0.5, 3.2, 6.8, H - 0.6, H];
    // the middle of the tile faces the street
    const a0 = Math.atan2(-WEST[1], WEST[0]) - Math.PI;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2 + a0, nx = Math.cos(a), nz = -Math.sin(a);
      for (const h of rows) b.v([c[0] + nx * r, c[1] + WALK + h, c[2] + nz * r], [nx, 0, nz], (i / seg) * 4.6, h / H);
      if (i) for (let j = 0; j < rows.length - 1; j++) { const p = (i - 1) * rows.length + j, q = i * rows.length + j; b.i.push(p, q, q + 1, p, q + 1, p + 1); }
    }
    k.use(M.column); b.out(k.m);
    // soft contact shadow on the paving
    const R = r * 1.9, yy = k.g + WALK + 0.015;
    k.use({ mat: 'glass-clear', contact: [0.55, 0.5] }).m.quad([c[0] - R, yy, c[2] + R], [c[0] + R, yy, c[2] + R], [c[0] + R, yy, c[2] - R], [c[0] - R, yy, c[2] - R]);
  };
  for (let i = 0; i <= 8; i++) {
    col(CU0 + i * 9, CE0);
    col(CU0 + i * 9, EP - 1.6);
  }
  for (let j = 1; j <= 4; j++) { col(CU0, CE0 + j * 9.85); col(CU0 + 72, CE0 + j * 9.85); }
  if (k.far) return;
  for (const u of [11, 19]) for (const e of [36, 47]) col(U0 + u, E0 + e, 0.65);
}

/** Ribbed glass canopy over the drop-off, cantilevered out to the south. */
function dropOff(k: K) {
  if (k.far) return;
  const h = 9.2, u1 = U1 + 8, e0 = E0 + 3.2, e1 = E0 + 44, ew = E0 + 0.4;
  const deck = (a: number, b: number, c: number, d: number) => {
    k.use(M.roofGlass); k.flat(a, b, c, d, h + 0.2, true); k.flat(a, b, c, d, h + 0.22);
    k.use(M.rib);
    k.gbox(a, b - 0.1, h + 0.04, c, b, h + 0.24, 63);
    k.gbox(c, b, h + 0.04, c + 0.1, d, h + 0.24, 63);
    k.gbox(a - 0.1, b, h + 0.04, a, d, h + 0.24, 63);
    if (!k.near) return;
    for (let u = a + 1.2; u < c - 0.3; u += 2.4) k.gbox(u - 0.05, b, h, u + 0.05, d, h + 0.2, 4 | 8 | 32);
    for (let e = b + 1.5; e < d - 0.3; e += 3) k.gbox(a, e - 0.05, h, c, e + 0.05, h + 0.2, 1 | 2 | 32);
  };
  deck(U1 - 1, ew, u1, e1);
  if (!k.near) return;
  const b = new Batch();
  for (let e = ew + 0.5; e <= e1; e += 6) k.beam(b, k.P(u1 - 1.5, h + 0.25, e), k.P(U1 - 0.4, SOF - 0.05, e), 0.035, 3);
  b.out(k.m);
  k.use(M.lamp);
  for (let u = U1; u < u1; u += 2.4) k.flat(u, e0 + 2, u + 0.2, e0 + 2.2, h - 0.02, true);
}

function forecourt(k: K) {
  if (k.far) return;
  // shallow reflecting basin on the north forecourt
  const p = arc(U0 - 6, E0 + 26, 3.2, 8, 0, 360, k.near ? 32 : 12).slice(0, -1);
  k.use(M.kerb).sweep([...p, p[0]], -0.3, WALK + 0.2);
  k.use(M.water).cap(p, WALK + 0.2);
}

function lights(k: K) {
  if (!k.near) return;
  k.use(M.lamp);
  for (let u = U0 + 3; u < U1 - 1; u += 4.5) for (const e of [E0 + 4.5, E0 + 9]) if (u < U0 + 11) k.flat(u, e, u + 0.25, e + 0.25, SOF - 0.03, true);
  for (let e = E0 + 13; e < EP - 2; e += 4.5) for (const u of [U0 + 4, U0 + 8.5, U1 - 4]) k.flat(u, e, u + 0.25, e + 0.25, SOF - 0.03, true);
  k.m.light({ pos: k.P(U0 + 6, 6, E0 + 18), color: COOL, intensity: 0.6, range: 14 });
  k.m.light({ pos: k.P(U1 - 6, 6, E0 + 25), color: '#f0e8dc', intensity: 0.6, range: 14 });
}

export function ground(k: K) {
  k.use(k.near ? M.pave : M.paveFar);
  k.flat(0.2, 0.2, 79.4, 57.6, WALK);
  if (k.near) for (const e of edges(rectPts(0.2, 0.2, 79.4, 57.6))) k.use(M.kerb).rect(e.f, 0, -0.5, e.f.len, WALK);
  DRUMS.forEach((d) => (d.tile === 'drumN' ? spare(k.m, () => northEnd(k, d)) : drum(k, d)));
  lobby(k); core(k); columns(k); dropOff(k); forecourt(k); lights(k);
  if (!k.far) {
    // one continuous hedge in front of the columns, behind the spectators along the barrier;
    // the northern bay stays open so the crowd there is in view from the approach
    hedge(k, CU0 + 1, U1 - 1, E0 - 0.5, E0 + 0.9, WALK - 0.1, V.hedge, 16);
    V.trees.forEach(([u, s], i) => roundTree(k, u + (hash(i, 1) - 0.5), E0 + 0.3, WALK, s, i + 40));
  }
}
