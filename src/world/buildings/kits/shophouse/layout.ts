import { clamp, orient, signedArea } from '../../core/geom';
import type { Edge, GroundPlan, Override, Part, SrcBuilding, Vec2 } from '../../core/types';
import { QUAY_EAVE, isQuay, isStyle, knob, nearQuay, stack } from './styles';
import { SHELTER, hasShelter, houseOf, loweredEave, rowOf } from './survey';

export interface Lot {
  front: Edge;
  /** edges carrying the ground-floor openings */
  active: Set<number>;
  /** edges with decorated street facades */
  dressed: Set<number>;
  /** quad corners: front-left, front-right, back-right, back-left */
  q: Vec2[] | null;
  W: number; D: number;
  units: number;
  /** neighbour height on each side: front, right, back, left */
  abut: number[];
  /** sides whose neighbour was removed at runtime */
  exposed: boolean[];
  /** height up to which a neighbour surely hides a wall whose baked abutment is `v` */
  cover: (v: number) => number;
  /** on the re-stacked Boat Quay row */
  quay: boolean;
  floors: number; gf: number; floor: number; eave: number; rh: number;
  recess: number;
}

const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const CLASS = [0, 1.2, 2, 4, 4.6, 3.6];

export const unitCount = (len: number, u: number) => (len < u * 1.6 ? 1 : clamp(Math.round(len / u), 2, 24));

function chooseFront(part: Part, src: SrcBuilding, o?: Override): Edge {
  const core = part.edges.find((e) => e.front) ?? part.edges[0];
  const ob = part.obb, narrow = ob.hv < 5 && ob.hu > ob.hv * 1.5;
  if (o?.front !== undefined) {
    let best = core, bs = -1e9;
    for (const e of part.edges) {
      if (e.len < 2) continue;
      const sc = -Math.abs(((e.bearing - o.front + 540) % 360) - 180) + Math.min(e.len, 10);
      if (sc > bs) { bs = sc; best = e; }
    }
    return best;
  }
  const maxLen = narrow ? ob.hu * 2 : Math.max(...part.edges.map((e) => e.len));
  let best = core, bs = -1e9;
  for (const e of part.edges) {
    if (e.len < 2.2) continue;
    const c = e.ctx;
    let sc = (CLASS[c.roadClass] ?? 0) - Math.min(c.road, 60) / 15 + 1.5 * Math.sqrt(e.len / maxLen);
    if (c.abut >= 2) sc -= 8;
    if (src.street && c.street === src.street) sc += 2.5;
    if (narrow && Math.abs(dot(e.t, ob.u)) < 0.6) sc += 3;
    if (!narrow && part.p.style !== 'godown' && ob.hv < 7 && Math.abs(dot(e.t, ob.u)) < 0.6) sc += 0.6;
    if (e === core) sc += 0.3;
    if (sc > bs) { bs = sc; best = e; }
  }
  return best;
}

function quadOf(part: Part, f: Edge): Vec2[] | null {
  if (part.holes.length || part.poly.length < 4) return null;
  const fillR = part.area / (4 * part.obb.hu * part.obb.hv);
  if (part.poly.length === 4) {
    const q = [0, 1, 2, 3].map((k) => part.poly[(f.i + k) % 4]);
    const back = part.edges[(f.i + 2) % 4];
    return fillR > 0.65 && signedArea(q) > 0 && dot(back.t, f.t) < -0.75 && Math.min(f.len, back.len) > 2.2 && Math.min(...[1, 3].map((k) => part.edges[(f.i + k) % 4].len)) > 3 ? q : null;
  }
  // notched or chamfered rectangles: fit a rectangle behind the single front edge
  if (fillR < 0.8 || part.poly.length > 12 || part.p.style === 'godown') return null;
  const S = (v: Vec2) => (v[0] - f.a[0]) * f.t[0] + (v[1] - f.a[1]) * f.t[1], K = (v: Vec2) => -((v[0] - f.a[0]) * f.n[0] + (v[1] - f.a[1]) * f.n[1]);
  const ss = part.poly.map(S), ks = part.poly.map(K), kMax = Math.max(...ks);
  const extra = Math.max(...ss) - Math.min(...ss) - f.len;
  if (extra > Math.min(5, f.len * 0.3) || Math.min(...ks) < -0.5 || kMax < 6) return null;
  const D = Math.min(kMax, (part.area / f.len) * 1.02);
  if (kMax - D > 5) return null;
  const back = (v: Vec2): Vec2 => [v[0] - f.n[0] * D, v[1] - f.n[1] * D];
  return [f.a, f.b, back(f.b), back(f.a)];
}

export function analyse(part: Part, src: SrcBuilding, o?: Override): Lot {
  const p = part.p, style = isStyle(p.style) ? p.style : 'late';
  const ov = o?.parts?.[part.id] ? { ...o, ...o.parts[part.id] } : o;
  const fe = chooseFront(part, src, ov);
  const q = quadOf(part, fe);
  const along = Math.abs(dot(fe.t, part.obb.u)) > 0.7;
  let W = along ? part.obb.hu * 2 : part.obb.hv * 2, D = along ? part.obb.hv * 2 : part.obb.hu * 2;
  if (q) {
    W = fe.len;
    const dep = (v: Vec2) => -((v[0] - fe.a[0]) * fe.n[0] + (v[1] - fe.a[1]) * fe.n[1]);
    D = Math.min(dep(q[2]), dep(q[3]));
  }
  // vertical stack
  const body = part.top - (part.onGround ? 0 : part.base);
  const st = stack(src.parts.length > 1 ? { ...src, levels: part.src.levels ?? (part.top > src.h * 0.8 ? src.levels : undefined) } : src, body, style, ov ?? {});
  let { floors, gf, floor } = st;
  let rh = /^(flat|parapet|crown)$/.test(p.roofline) || p.roofline === 'stepped' && p.roofMat !== 'clay' ? 0 : clamp((p.roofline === 'stepped' ? 0 : p.roofH) || st.rh || 2.4, 0.8, 8);
  if (!part.onGround) { floors = Math.max(1, Math.round((body - rh) / p.floor)); floor = Math.max(2, body - rh) / floors; gf = 0; rh = Math.min(rh, body * 0.4); }
  const eave = floors > 1 || !part.onGround ? gf + floor * (part.onGround ? floors - 1 : floors) : gf;
  rh = Math.min(rh, Math.max(1, D * 0.35));

  const u = knob(p, 'unit');
  const units = unitCount(q ? W : fe.len, u);
  const abut = [0, 0, 0, 0], wAcc = [0, 0, 0, 0], exposed = [false, false, false, false];
  const sideOf = (e: Edge) => { const a = dot(e.n, fe.n), b = dot(e.n, fe.t); return a > 0.7 ? 0 : a < -0.7 ? 2 : b > 0 ? 1 : 3; };
  for (const e of part.edges) { const i = q && part.poly.length === 4 ? (e.i - fe.i + 4) % 4 : sideOf(e); abut[i] += e.ctx.abut * e.len; wAcc[i] += e.len; if (e.ctx.exposed) exposed[i] = true; }
  for (let i = 0; i < 4; i++) abut[i] = wAcc[i] ? abut[i] / wAcc[i] : 0;

  const active = new Set<number>(), dressed = new Set<number>([fe.i]);
  active.add(fe.i);
  for (const e of part.edges) {
    if (e === fe || (q && part.poly.length > 4)) continue;
    const al = dot(e.n, fe.n), street = e.ctx.abut < 2 && e.ctx.roadClass >= 3 && e.ctx.road < 25 && e.len > 3;
    if (al > 0.94 && e.ctx.abut < 2 && e.len > 1.5 && Math.abs((e.a[0] - fe.a[0]) * fe.n[0] + (e.a[1] - fe.a[1]) * fe.n[1]) < 1.2) { active.add(e.i); dressed.add(e.i); continue; }
    if (style === 'godown') { if (e.ctx.abut < 2 && e.len > 5 && (e.ctx.roadClass >= 2 || (e.ctx.roadClass === 0 && part.area > 600))) { active.add(e.i); dressed.add(e.i); } continue; }
    if (street && houseOf(src)?.blank) continue;
    if (street) {
      dressed.add(e.i);
      const side = Math.abs(al) < 0.6;
      if (side ? W >= 6.2 && e.len > 6 && (e.ctx.roadClass >= 4 || units > 1 || e.ctx.road < 6) : units > 1 || !q && e.len > 8) active.add(e.i);
    } else if (!q && e.len >= 8 && e.ctx.abut < 2 && al > 0.5 && e.ctx.roadClass >= 2) { active.add(e.i); dressed.add(e.i); }
  }
  let recess = clamp(p.arcade, 0, 8);
  if (D < recess + 3.5) recess = D > 5.5 ? Math.min(recess, D - 3.5) : 0;
  if (recess < 0.8 && ov?.arcade === undefined) recess = 0;
  // baked abutment predates the lower storeys around Boat Quay and on surveyed houses
  const low = nearQuay(src) ? QUAY_EAVE : loweredEave(src);
  const cover = low < 18 ? (v: number) => (v < 18 ? Math.min(v, low) : v) : (v: number) => v;
  return { front: fe, active, dressed, q, W, D, units, abut, exposed, cover, quay: isQuay(src), floors, gf, floor, eave, rh, recess };
}

/** Whether a freestanding dining shelter stands across the promenade from this lot. */
export const shelterOn = (L: Lot, src: SrcBuilding, part: Part) =>
  L.quay && part.onGround && L.recess >= 0.9 && L.front.len >= 3.5 && L.front.ctx.street === 'Boat Quay' && knob(part.p, 'awning') > 0 && part.p.base !== 'blank' && part.p.base !== 'void' && hasShelter(src);

export function makePlan(part: Part, src: SrcBuilding, o?: Override): GroundPlan {
  const L = analyse(part, src, o), p = part.p;
  const u = knob(p, 'unit'), fe = L.front;
  const n = unitCount(fe.len, u);
  const home = /house|residential/.test((src.use ?? '') + src.type) || /Blair|Everton|Spottiswoode/.test(src.street ?? '');
  const row = rowOf(src), seen = houseOf(src);
  const food = p.style === 'riverside' || p.style === 'godown' || row === 'circular' || row === 'quay';
  const shelter = shelterOn(L, src, part);
  const P = (s: number, d: number): Vec2 => [fe.a[0] + fe.t[0] * s + fe.n[0] * d, fe.a[1] + fe.t[1] * s + fe.n[1] * d];
  return {
    ...(shelter ? { posts: [{ ring: orient([P(0.3, SHELTER.from + 0.6), P(fe.len - 0.3, SHELTER.from + 0.6), P(fe.len - 0.3, SHELTER.to - 0.2), P(0.3, SHELTER.to - 0.2)]), top: SHELTER.eave }] } : {}),
    height: L.gf, recess: L.recess, maxRecess: Math.max(0, Math.min(8, L.D - 3.5)), step: 0.1,
    unit: n === 1 ? Math.max(fe.len * 0.8, u) : fe.len / n,
    pier: 0.3, openingTop: row ? clamp(L.gf - 0.75, 2.6, 3.4) : clamp(L.gf - 1.15, 2.4, 3.2), depth: 9,
    kind: p.base === 'plain' ? 'lobby' : food ? 'food' : home && !row && !seen ? 'residence' : 'shop',
    edges: p.base === 'blank' || p.base === 'void' ? 'none' : (e: Edge) => !e.hole && L.active.has(e.i) && e.len >= 2,
    walkable: p.base === 'void',
  };
}
