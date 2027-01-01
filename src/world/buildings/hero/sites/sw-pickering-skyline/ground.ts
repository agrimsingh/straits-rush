// The base: a deep loading portal on the east end, a block-walled ground floor, an open rear colonnade and the vaulted walkway.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { SIDES } from './body';
import { OUTB } from './kit';
import type { Hole, Kit } from './kit';
import * as L from './look';

const { D3, DEP, LEN, P, ring } = L;
let G = 0;
const W = (s: number, h: number, d: number): Vec3 => { const q = P(s, d); return [q[0], G + h, q[1]]; };

const { SOF, END, R, PORTAL, PORTAL_D } = L;
const [FRONT, WEST, REAR, EAST] = SIDES;
const BACK = -2.6, DEEP = -7;

function door(k: Kit, f: HeroFrame, o: Hole, d: number, kind: 'glass' | 'shutter' | 'steel', seed: number) {
  const [a, y0, b, y1] = o, i = d - 0.35;
  k.use(L.CONC).reveal(f, o, i, d);
  if (kind === 'glass') k.pane(f, a, y0, b, y1, i, L.lobby(seed));
  else k.use(kind === 'shutter' ? L.SHUTTER : L.paint('#6d7276', { metal: 0.3 })).rect(f, a, y0, b, y1, i);
  if (!k.near) return;
  k.use(L.FRAME);
  const n = Math.max(1, Math.round((b - a) / 1.2));
  if (kind !== 'shutter') for (let j = 0; j <= n; j++) { const x = a + ((b - a) * j) / n; k.box(f, x - 0.05, y0, i, x + 0.05, y1, i + 0.08, 13); }
  k.box(f, a, y1 - 0.1, i, b, y1, i + (kind === 'shutter' ? 0.25 : 0.08), 33);
}

/** Ground wall with openings and a louvred band above. */
function baseWall(k: Kit, f: HeroFrame, a: number, b: number, d: number, n: number, kinds: ('glass' | 'shutter' | 'steel')[]) {
  const w = (b - a) / n, mid = 3.8;
  if (k.far) { k.use(L.CONC).rect(f, a, -1, b, SOF, d); return; }
  for (let j = 0; j < n; j++) {
    const s = a + j * w, o: Hole = [s + 1.2, 0.1, s + w - 1.2, 2.9];
    k.use(L.BLOCK);
    k.rect(f, s, -1, o[0], mid, d); k.rect(f, o[2], -1, s + w, mid, d); k.rect(f, o[0], o[3], o[2], mid, d);
    k.use(L.STONE).rect(f, o[0], -1, o[2], o[1], d);
    door(k, f, o, d, kinds[j % kinds.length], 20 + j);
    if (k.near) {
      k.use(L.STONE).box(f, s, -1, d, o[0], 0.4, d + 0.05, 17); k.box(f, o[2], -1, d, s + w, 0.4, d + 0.05, 17);
      k.use(L.CONC).box(f, s - 0.35, -1, d, s + 0.35, SOF, d + 0.4, 13);
    }
  }
  k.use(L.LOUVRE).rect(f, a, mid, b, SOF, d - 0.15);
  k.use(L.CONC).box(f, a, mid - 0.15, d - 0.15, b, mid + 0.25, d + 0.2, 49);
  if (k.near) { k.use(L.POST); for (let x = a + 1.5; x < b - 0.5; x += 1.5) k.box(f, x - 0.05, mid + 0.25, d - 0.15, x + 0.05, SOF, d - 0.02, 13); }
}

/** Tall recessed loading bay with a roller shutter. */
function portal(k: Kit) {
  const f = EAST, a = 4.2, b = DEP - 4.2, i = END - PORTAL_D;
  k.use(L.SOFFIT).flat(f, a, b, i, END, PORTAL, true);
  k.use(L.CONC).jamb(f, a, -1, PORTAL, i, END, 1); k.jamb(f, b, -1, PORTAL, i, END, -1);
  if (k.far) { k.use(L.SHUTTER).rect(f, a, -1, b, PORTAL, i); return; }
  const o: Hole = [a + 1.3, 0.9, b - 1.3, 6.2];
  k.use(L.CONC);
  k.rect(f, a, -1, o[0], PORTAL, i); k.rect(f, o[2], -1, b, PORTAL, i); k.rect(f, o[0], o[3], o[2], PORTAL, i);
  k.reveal(f, o, i - 0.4, i);
  k.use(L.SHUTTER).rect(f, ...o, i - 0.4);
  // loading dock
  k.use(L.STONE).box(f, a, -1, i, b, 0.9, i + 2.2, 17);
  if (!k.near) return;
  k.use(L.CONC);
  for (const d of [END - 1.2, END - 3.2]) k.box(f, a, PORTAL - 0.6, d - 0.3, b, PORTAL, d + 0.3, 35);
  k.use(L.FRAME);
  k.box(f, o[0] - 0.15, o[1], i - 0.4, o[0], o[3], i + 0.05, 9); k.box(f, o[2], o[1], i - 0.4, o[2] + 0.15, o[3], i + 0.05, 5);
  k.box(f, o[0] - 0.2, o[3], i - 0.4, o[2] + 0.2, o[3] + 0.6, i + 0.3, OUTB);
  for (let x = a + 2; x < b - 1; x += 2.6) {
    k.use(L.DARK).box(f, x, 0.35, i + 2.2, x + 0.4, 0.85, i + 2.35);
    k.use(L.paint('#c9a227', { wear: 0.4 })).box(f, x + 1.2, -0.5, i + 2.6, x + 1.4, 1.1, i + 2.8);
  }
  k.use(L.paint('#c9a227', { wear: 0.4 })).rect(f, a, 0.78, b, 0.9, i + 2.21);
  k.use(L.LAMP);
  for (const x of [a + 3.5, b - 3.5]) k.flat(f, x - 0.7, x + 0.7, END - 2.4, END - 2.0, PORTAL - 0.03, true);
  // service door and notices on the jamb wall
  k.use(L.paint('#5d6266', { metal: 0.3 })).jamb(f, b - 0.03, 0, 2.3, i + 2.6, i + 3.8, -1);
  k.use(L.paint('#a33a32')).jamb(f, a + 0.03, 1.3, 2.1, i + 2.8, i + 4, 1);
}

function colonnade(k: Kit) {
  const f = REAR, a = R, b = LEN - R;
  baseWall(k, f, a, b, DEEP, 5, ['shutter', 'steel', 'glass']);
  if (k.far) return;
  k.use(L.CONC);
  for (let j = 1; j < 5; j++) { const x = a + ((b - a) * j) / 5; k.box(f, x - 0.45, -1, -2.4, x + 0.45, SOF, -1.5, 15); }
  k.box(f, a, SOF - 0.8, -2.3, b, SOF, -1.6, 35);
}

function base(k: Kit) {
  // soffit notched around the taller portal
  const e = -END, w = LEN + END, n = L.FACE, so = -DEP - L.FACE, c = 3, x = e + PORTAL_D;
  k.use(L.SOFFIT).cap(ring([[e + c, n], [w - c, n], [w, n - c], [w, so + c], [w - c, so], [e + c, so], [e, so + c], [e, -DEP + 4.2], [x, -DEP + 4.2], [x, -4.2], [e, -4.2], [e, n - c]]), SOF, true);
  portal(k);
  baseWall(k, FRONT, R, LEN - R, BACK, 5, ['shutter', 'steel', 'glass', 'shutter', 'steel']);
  baseWall(k, WEST, R, DEP - R, BACK, 2, ['glass', 'steel']);
  colonnade(k);
  if (k.near) {
    k.use(L.LAMP);
    for (let x = 8; x < LEN - 6; x += 6.5) k.flat(FRONT, x - 0.6, x + 0.6, -1.9, -1.6, SOF - 0.03, true);
  }
}

interface St { s: number; d: number; ns: number; nd: number; u: number }
const OFF = 1.7, HW = 1.4, EAVE = 2.8, RISE = 1.0;

/** Centreline of the walkway: up the east end, round the corner and along the front. */
function path(seg: number): St[] {
  const out: St[] = [], rc = OFF + 1.2, c = 1.2;
  const push = (s: number, d: number, ns: number, nd: number) => { const q = out[out.length - 1]; out.push({ s, d, ns, nd, u: q ? q.u + Math.hypot(s - q.s, d - q.d) : 0 }); };
  push(-OFF, -DEP + 1.5, -1, 0);
  for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI / 2, ns = -Math.cos(a), nd = Math.sin(a); push(c + ns * rc, -c + nd * rc, ns, nd); }
  push(LEN + 0.5, OFF, 0, 1);
  return out;
}
function along(p: St[], u: number): St {
  let j = 0; while (j < p.length - 2 && p[j + 1].u < u) j++;
  const A = p[j], B = p[j + 1], t = (u - A.u) / (B.u - A.u), l = (x: number, y: number) => x + (y - x) * t;
  const ns = l(A.ns, B.ns), nd = l(A.nd, B.nd), m = Math.hypot(ns, nd);
  return { s: l(A.s, B.s), d: l(A.d, B.d), ns: ns / m, nd: nd / m, u };
}
const pt = (q: St, o: number, h: number): Vec3 => W(q.s + q.ns * o, h, q.d + q.nd * o);

function vault(k: Kit, run: St[], seg: number, grow: number, under: boolean) {
  // one smooth strip per span, running across the arch
  const sg = under ? -1 : 1;
  for (let j = 0; j + 1 < run.length; j++) {
    const A: Vec3[] = [], B: Vec3[] = [], N: Vec3[] = [], ua: Vec2[] = [], ub: Vec2[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI, o = -Math.cos(t) * (HW + grow), h = EAVE + Math.sin(t) * (RISE + grow);
      const q = run[j], r = run[j + 1], no = -Math.cos(t) * RISE, nh = Math.sin(t) * HW, m = Math.hypot(no, nh) * sg;
      A.push(pt(q, o, h)); B.push(pt(r, o, h)); N.push(D3(((q.ns + r.ns) / 2) * no / m, nh / m, ((q.nd + r.nd) / 2) * no / m));
      ua.push([q.u, t * HW]); ub.push([r.u, t * HW]);
    }
    k.strip(A, B, N, ua, ub);
  }
}

function walkway(k: Kit) {
  if (k.far) return;
  const p = path(k.near ? 8 : 3), seg = k.near ? 12 : 5, len = p[p.length - 1].u;
  k.use(L.BRONZE); vault(k, p, seg, 0, false);
  k.use(L.UNDER); vault(k, p, seg, -0.05, true);
  const n = Math.round(len / 3.4), step = len / n;
  k.use(L.STEEL);
  for (let i = 0; i <= n; i++) {
    const u = Math.min(len - 0.06, Math.max(0.06, i * step)), q = along(p, u);
    if (k.near) vault(k, [along(p, u - 0.06), along(p, u + 0.06)], seg, 0.035, false);
    for (const o of k.near ? [HW - 0.12, -HW + 0.12] : [HW - 0.12]) k.rod(pt(q, o, -0.5), pt(q, o, EAVE + 0.15), 0.07, k.near ? 8 : 4);
    if (k.near && i < n) {
      const u2 = u + step / 2; vault(k, [along(p, u2 - 0.03), along(p, u2 + 0.03)], seg, 0.02, false);
      k.rod(pt(q, -HW + 0.1, EAVE), pt(q, HW - 0.1, EAVE), 0.05, 4);
    }
  }
  if (!k.near) return;
  // edge beams, fascia ends and handrails
  for (let j = 0; j + 1 < p.length; j++) for (const o of [HW - 0.08, -HW + 0.08]) {
    k.use(L.STEEL).rod(pt(p[j], o, EAVE), pt(p[j + 1], o, EAVE), 0.09, 6);
  }
  for (const [q, dir] of [[p[0], -1], [p[p.length - 1], 1]] as const) {
    const arc: Vec3[] = Array.from({ length: seg + 1 }, (_, i) => { const t = (i / seg) * Math.PI; return pt(q, -Math.cos(t) * HW, EAVE + Math.sin(t) * RISE); });
    k.use(L.BRONZE).polyT(arc, D3(q.nd * dir, 0, -q.ns * dir));
  }
  k.use(L.STEEL);
  for (let i = 0; i < n; i++) {
    if (i % 6 === 3) continue;
    const q = along(p, i * step), r = along(p, (i + 1) * step), o = HW - 0.12;
    for (const h of [0.55, 1.0]) k.rod(pt(q, o, h), pt(r, o, h), 0.035, 5);
    k.rod(pt(along(p, (i + 0.5) * step), o, -0.3), pt(along(p, (i + 0.5) * step), o, 1.0), 0.03, 4);
  }
  k.use(L.LAMP);
  for (let i = 1; i < n; i += 2) { const q = along(p, (i + 0.5) * step); k.rod(pt(q, -0.4, EAVE + RISE - 0.15), pt(q, 0.4, EAVE + RISE - 0.15), 0.06, 4); }
}

export function ground(k: Kit) {
  G = k.g;
  base(k); walkway(k);
  k.light(W(-3.5, 3.2, -DEP / 2), L.LAMPW, 0.6, 12);
  k.light(W(LEN / 2, 3.0, 3.4), L.LAMPW, 0.5, 11);
  k.light(W(2.5, 5.5, -DEP / 2), L.LAMPW, 0.6, 9);
  k.light(W(LEN / 2, 5, -DEP + 4), L.LAMPW, 0.5, 12);
}
