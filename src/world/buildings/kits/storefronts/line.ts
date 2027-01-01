// The tenant's shop line in front of its pre-rendered room.
import { clamp, mixHex, pointInPoly, shadeHex } from '../../core/geom';
import type { Scan } from '../../core/scans';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP } from '../../core/sink';
import type { Hex, Material, Vec2 } from '../../core/types';
import { backdrop, backdropPane, bayJoins, closeBay, liveRooms } from './backdrop';
import type { Backdrop } from './backdrop';
import { nearestRoute } from './budget';
import { bayDepth, furnish, niche } from './furnish';
import { tonesOf } from './tones';
import type { Pen } from './draw';
import { Kit, clothesRail, goodsStand, menuFace, oncoming, pendant, tableAt } from './props';

const CORNER = 3, DEEP_CORNER = 3.6, DEEP_CORNER_HIGH = 4.4;
const cornerOf = (P: Pen) => (P.tier > 1 ? DEEP_CORNER_HIGH : DEEP_CORNER);
/** Whether front `o` keeps the corner it shares with `f`: beside a route the one clearly nearer to it, otherwise the earlier. */
function yields(P: Pen, o: Pen['f']) {
  const f = P.f;
  if (P.deep && P.route) {
    const d = nearestRoute(o.center[0], o.center[2])[0] - nearestRoute(f.center[0], f.center[2])[0];
    if (Math.abs(d) > 8) return d < 0;
  }
  return o.index < f.index;
}
/** Usable depth behind the line: inside the footprint and short of another front around a corner. */
export function roomDepth(P: Pen, want: number, s0 = P.s0, s1 = P.s1) {
  const { f, part, ctx } = P;
  if (P.q === 0 || P.w < 2.2 || P.h < 2.2) return 0;
  let d = Math.min(want, f.maxDepth - 0.6);
  const dot = (o: typeof f) => o.normal[0] * f.normal[0] + o.normal[1] * f.normal[1];
  const others = ctx.frontages.filter((o) => o.edge !== f.edge && o.part === f.part && o.kind !== 'service' && dot(o) <= 0.8
    && Math.hypot(o.center[0] - f.center[0], o.center[2] - f.center[2]) < d * 2 + o.width + f.width);
  const hit = (k: number) => [s0, s1].some((s) => {
    const q = P.at(s, 0, -k - 0.4);
    if (!pointInPoly(q[0], q[2], part.poly, part.holes)) return true;
    return others.some((o) => {
      const dx = q[0] - o.center[0], dz = q[2] - o.center[2], behind = -(dx * o.normal[0] + dz * o.normal[1]) - o.recess;
      const reach = dot(o) < -0.7 ? k : yields(P, o) ? Math.min(P.deep ? cornerOf(P) : CORNER, o.maxDepth - 0.6) : -1;
      return behind > -0.5 && behind < reach && Math.abs(dx * o.t[0] + dz * o.t[1]) < o.width / 2;
    });
  });
  const lim = P.deep ? cornerOf(P) : CORNER;
  if (P.deep && d > lim && others.some((o) => !yields(P, o) && dot(o) >= -0.7 && Math.hypot(o.center[0] - f.center[0], o.center[2] - f.center[2]) < (o.width + f.width) / 2 + 6)) d = lim;
  while (d >= 0.8 && hit(d)) d -= 0.6;
  return d >= 0.8 ? d : 0;
}

/** Whether this tenant's front stands open, and how deep its real vestibule runs. */
export function vestibule(P: Pen) {
  const T = P.L.tenant;
  if ((T.line !== 'open' && T.line !== 'counter') || !P.L.on) return 0;
  if (liveRooms()) {
    // near the player a furnished bay stands in front of the room
    if (P.deep) { const D = roomDepth(P, bayDepth(P)); if (D >= 1.8) return D; }
    // elsewhere real rooms carry the depth themselves; counters stay shallow
    if (T.line === 'counter') return roomDepth(P, P.tier > 1 ? 1.8 : 1.4);
    return roomDepth(P, P.tier > 2 ? 3.0 : P.tier > 1 ? 2.6 : P.route ? 2.0 : 1.6);
  }
  return roomDepth(P, P.tier > 2 ? 3.2 : P.tier > 1 ? 2.6 : T.line === 'counter' ? 1.4 : 1.5);
}

type Finish = [wall: Hex, wallMat: Material, floor: Hex, floorScan: Scan];
function finishOf(P: Pen): Finish {
  const r = P.L.tenant.room;
  if (/kopi|zichar|noodle|indian|provisions|dried|tcm/.test(r)) return ['#cfc6b2', 'plaster', '#9a6a54', 'terracotta-floor'];
  if (/minimart|fast-food|drinks|pharmacy/.test(r)) return ['#d0d0cc', 'tile', '#a8a6a0', 'tile'];
  if (/bar|pub|lounge|trattoria|korean/.test(r)) return ['#7a5444', 'brick', '#6a4c38', 'timber'];
  if (/sushi|cafe|bakery|book|homeware|craft|tea/.test(r)) return ['#c8bca8', 'plaster', '#8a6c50', 'timber'];
  return ['#cfcac0', 'plaster', '#9a968e', 'concrete'];
}

/** A shallow real bay holding a few pieces, closed by the pre-rendered room. */
export function openBay(P: Pen, D: number) {
  P.bay = D;
  if (liveRooms() && P.deep && D >= 1.8) {
    const a = P.s0 + 0.012, c = P.s1 - 0.012, B = backdrop(P.ctx, P.part, P.L, a, P.h0, c, P.h1, true);
    closeBay(B, D, a, c);
    P.infill('door', () => { backdropPane(P.g, P.fr, B, a, P.h0, c, P.h1, 0); furnish(P, 0, D, true, P.s0, P.s1, bayJoins(B)); });
    return;
  }
  if (liveRooms()) { liveBay(P, D); return; }
  const T = P.L.tenant, K = new Kit(P, true), [wall, wm, floor, fs] = finishOf(P);
  const a = P.s0 + 0.012, c = P.s1 - 0.012, H = P.h, z = -D, g = P.g;
  const B = backdrop(P.ctx, P.part, P.L, a, P.h0, c, P.h1, true);
  P.infill('door', () => {
    backdropPane(g, P.fr, B, a, P.h0, c, P.h1, z);
    K.m('paving', floor, 1.1, fs).quad([a, 0.01, 0], [c, 0.01, 0], [c, 0.01, z], [a, 0.01, z]);
    K.m(wm, wall, 1, wm === 'brick' ? 'brick' : undefined);
    K.quad([a, 0, 0], [a, 0, z], [a, H, z], [a, H, 0]); K.quad([c, 0, z], [c, 0, 0], [c, H, 0], [c, H, z]);
    K.m('plaster', mixHex(wall, '#d8d4cc', 0.5), 0.8).quad([a, H - 0.005, z], [c, H - 0.005, z], [c, H - 0.005, 0], [a, H - 0.005, 0]);
    // a beam and cheeks frame the room beyond and hide the seam
    K.m(wm === 'brick' ? 'timber' : 'plaster', shadeHex(wall, 0.75), 0.8);
    K.box(a, H - 0.4, z, c, H, z + 0.25, F_FRONT | F_BOTTOM);
    for (let i = 0; i <= B.cells; i++) {
      const x = a + ((c - a) * i) / B.cells, hw = i && i < B.cells ? 0.1 : 0.25;
      K.box(Math.max(a, x - hw), 0, z, Math.min(c, x + hw), H - 0.4, z + 0.25, F_FRONT | F_LEFT | F_RIGHT);
    }
    // dress the wall that faces oncoming traffic
    const face = oncoming(P) || T.side;
    for (const s of [1, -1]) K.in(s > 0 ? a + 0.02 : c - 0.02, z / 2 + 0.1, (s * Math.PI) / 2, () => {
      const hw = D / 2 - 0.2;
      K.m('timber', mixHex(T.accent, '#4a3a30', 0.5), 0.9).rect(-hw - 0.2, 0, hw + 0.2, 1.0, 0);
      if (P.L.food) { if (s === face || K.fine || P.route) menuFace(K, -0.38, 1.15, 0.38, Math.min(2.15, H - 0.2), 0.01, false); }
      else if (s === face || K.fine) wallShelf(K, hw);
    });
    const spans: [number, number][] = [];
    P.sides((u, v) => { if (v - u > 1.1) spans.push([u, v]); });
    spans.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
    if (T.line === 'counter') { counter(K, spans[0] ?? [P.s0, P.s1], H); return; }
    const n = clamp(Math.round(P.w / 2.4), 1, K.fine ? 5 : 3);
    for (let i = 0; i < n; i++) pendant(K, a + ((c - a) * (i + 0.5)) / n, Math.min(2.35, H - 0.5), z * 0.5, H);
    if (D < 1.3) return;
    for (const [u, v] of spans.slice(0, K.fine || P.route ? 2 : 1)) {
      const w = v - u, x = (u + v) / 2, zz = z * 0.55;
      if (P.L.food) { if (w > 1.9) tableAt(K, x, zz); }
      else if (/clothes|tailor/.test(P.L.cat)) K.in(x, zz, 0, () => clothesRail(K, Math.min(1.5, w - 0.2)));
      else K.in(x, zz, 0, () => goodsStand(K, Math.min(1.5, w - 0.2), 2));
    }
  });
}

/** Open bay in front of a real room. Its lining takes the colours at the edges of that room. */
function liveBay(P: Pen, D: number) {
  const T = P.L.tenant, K = new Kit(P, true), [, wm, , fs] = finishOf(P), tone = tonesOf(T.room, T.flip);
  const a = P.s0 + 0.012, c = P.s1 - 0.012, H = P.h, z = -D, g = P.g;
  const B = backdrop(P.ctx, P.part, P.L, a, P.h0, c, P.h1, true);
  closeBay(B, D, a, c);
  const four = (h: Hex) => [h, h, h, h], joins = [0, ...bayJoins(B), 1];
  P.infill('door', () => {
    backdropPane(g, P.fr, B, a, P.h0, c, P.h1, 0);
    // lining fades from the room's own light at the back toward the opening
    K.m('paving', tone.floor, 1, fs).graded([[a, 0.01, 0], [c, 0.01, 0], [c, 0.01, z], [a, 0.01, z]], four(tone.floor), [0.8, 0.8, 1, 1]);
    K.m(wm, tone.left, 1, wm === 'brick' ? 'brick' : undefined).graded([[a, 0, 0], [a, 0, z], [a, H, z], [a, H, 0]], four(tone.left), [0.7, 0.85, 0.75, 0.55]);
    K.graded([[c, 0, z], [c, 0, 0], [c, H, 0], [c, H, z]], four(tone.right), [0.85, 0.7, 0.55, 0.75]);
    K.m('plaster', tone.ceil, 0.9).graded([[a, H - 0.005, z], [c, H - 0.005, z], [c, H - 0.005, 0], [a, H - 0.005, 0]], four(tone.ceil), [0.85, 0.85, 0.6, 0.6]);
    // a slim beam and pilasters cover the join with the image
    const trim = mixHex(mixHex(tone.left, tone.right, 0.5), '#3a3028', 0.55);
    K.m('timber', trim, 0.8);
    K.box(a, H - 0.22, z, c, H, z + 0.18, F_FRONT | F_BOTTOM);
    for (const j of joins) {
      const x = a + (c - a) * j, hw = 0.14;
      K.box(Math.max(a, x - hw), 0, z, Math.min(c, x + hw), H - 0.22, z + 0.18, F_FRONT | F_LEFT | F_RIGHT);
    }
    // cross beams give the ceiling depth along the street
    if (D > 1.6) K.box(a, H - 0.18, z * 0.5 - 0.08, c, H, z * 0.5 + 0.08, F_FRONT | F_BOTTOM);
    const face = oncoming(P) || T.side;
    for (const s of [1, -1]) K.in(s > 0 ? a + 0.02 : c - 0.02, z / 2, (s * Math.PI) / 2, () => {
      const hw = D / 2 - 0.25, wall = s > 0 ? tone.left : tone.right;
      // panelled dado with a capping rail
      K.m('timber', mixHex(T.accent, wall, 0.45), 0.9).rect(-hw - 0.25, 0, hw + 0.25, 0.95, 0);
      K.m('timber', trim, 1).box(-hw - 0.25, 0.95, 0, hw + 0.25, 1.01, 0.05, F_FRONT | F_TOP);
      if (s !== face && !K.fine) return;
      if (P.L.food) {
        const top = Math.min(2.2, H - 0.3);
        K.m('timber', trim).box(-0.42, 1.16, 0, 0.42, top + 0.04, 0.04, F_LEFT | F_RIGHT | F_BOTTOM); menuFace(K, -0.38, 1.2, 0.38, top, 0.04, false);
      } else wallShelf(K, hw);
    });
    const spans: [number, number][] = [];
    P.sides((u, v) => { if (v - u > 1.1) spans.push([u, v]); });
    spans.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
    if (T.line === 'counter') { counter(K, spans[0] ?? [P.s0, P.s1], H); return; }
    const n = clamp(Math.round(P.w / 2.6), 1, K.fine ? 4 : 2);
    for (let i = 0; i < n; i++) pendant(K, a + ((c - a) * (i + 0.5)) / n, Math.min(2.35, H - 0.5), z * 0.5 + 0.3, H);
    if (D < 1.3) return;
    for (const [u, v] of spans.slice(0, K.fine || P.route ? 2 : 1)) {
      const w = v - u, x = (u + v) / 2, zz = z * 0.55;
      if (P.L.food) { if (w > 1.9) tableAt(K, x, zz); }
      else if (/clothes|tailor/.test(P.L.cat)) K.in(x, zz, 0, () => clothesRail(K, Math.min(1.5, w - 0.2)));
      else K.in(x, zz, 0, () => goodsStand(K, Math.min(1.5, w - 0.2), 2));
    }
  });
}

/** Shelving of stock on a side wall. */
function wallShelf(K: Kit, hw: number) {
  const cols = ['#8a4a3e', '#a88a58', '#4e6074', '#b8b0a0', '#5e6e54'], book = K.P.L.cat === 'books';
  K.m('timber', '#5a4030').rect(-hw, 0, hw, 2.2, 0.01);
  const n = clamp(Math.round((hw * 2) / (book ? 0.08 : 0.16)), 4, K.fine ? 14 : 8), s = (hw * 2) / n;
  for (let j = 0; j < 4; j++) {
    const y = 0.3 + j * 0.46;
    K.m('timber', '#7a5a40').box(-hw, y - 0.04, 0, hw, y, 0.3, F_FRONT | F_TOP);
    if (K.live) {
      const r = K.P.L.tenant.room, kind = book ? 'books' : r === 'optician' ? 'eyewear' : r === 'bak-kwa' ? 'gifts' : 'stock';
      K.goods(kind, r === 'bak-kwa' ? '#b02a20' : cols[(j * 2 + K.P.L.tenant.seed) % 5], [[-hw, y, 0.24], [hw, y, 0.24], [hw, y + 0.36, 0.24], [-hw, y + 0.36, 0.24]]);
      continue;
    }
    for (let i = 0; i < n; i++) K.m('paint', cols[((book ? i : i >> 1) + j * 2 + K.P.L.tenant.seed) % 5]).box(-hw + i * s + 0.015, y, 0.02, -hw + (i + 1) * s - 0.015, y + (book ? 0.3 : 0.24) + ((i + j) % 3) * 0.04, 0.26, F_FRONT | F_TOP);
  }
}

/** Serving counter across the line, with a lit display and menu screens above. */
function counter(K: Kit, [u, v]: [number, number], H: number) {
  const P = K.P, T = P.L.tenant, w = Math.min(v - u - 0.1, 4.5), a = u < P.da ? u + 0.05 : v - 0.05 - w, c = a + w, z = -0.25;
  if (w < 1) return;
  const body = mixHex(T.accent, '#8a8070', 0.3);
  K.m(T.seed % 2 ? 'tile' : 'timber', body).box(a, 0, z - 0.6, c, 0.95, z, F_FRONT | F_LEFT | F_RIGHT);
  K.m('stone', '#d4cec2', 1.2).box(a - 0.03, 0.95, z - 0.65, c + 0.03, 1.0, z + 0.05);
  if (K.fine) { K.m('timber', shadeHex(body, 0.7)); for (let x = a + 0.15; x < c - 0.1; x += 0.2) K.rect(x, 0.1, x + 0.06, 0.9, z + 0.01); }
  // display case of bakes or cups
  const da = a + 0.15, dc = Math.min(c - 0.15, a + Math.max(1.2, w * 0.6)), drinks = P.L.cat === 'drinks';
  K.lit('#d8ccb4', 0.22).rect(da, 1.0, dc, 1.5, z - 0.5);
  K.m('metal', '#8a8c8c').box(da, 1.5, z - 0.5, dc, 1.53, z - 0.05, F_FRONT | F_TOP).box(da, 1.24, z - 0.5, dc, 1.26, z - 0.08, F_FRONT | F_TOP);
  for (const x of [da, dc]) K.rect(x - 0.015, 1.0, x + 0.015, 1.5, z - 0.05);
  const n = clamp(Math.floor((dc - da) / 0.24), 2, K.fine ? 10 : 5);
  const cols = drinks ? ['#b08860', '#8aa070', '#c88a90'] : P.L.cat === 'dessert' ? ['#d8b0a0', '#c8b070', '#8a5a40'] : ['#b87a3a', '#c8984a', '#a0602e'];
  for (let j = 0; j < 2; j++) {
    if (K.live && !drinks) { const y = 1.01 + j * 0.26; K.goods('trays', cols[j], [[da, y, z - 0.1], [dc, y, z - 0.1], [dc, y + 0.18, z - 0.4], [da, y + 0.18, z - 0.4]], 1.5); continue; }
    K.m('paint', cols[j], 1.4);
    for (let i = 0; i < n; i++) {
      const x = da + ((dc - da) * (i + 0.5)) / n, y = 1.0 + j * 0.26;
      if (drinks) K.post(x, y, z - 0.25, 0.04, 0.15, 0.055, 6);
      else { const q = K.at(x, y, z - 0.25); K.g.blob(q[0], q[1], q[2], 0.09, 0.08, 0.08, K.fine ? 8 : 5, 0, i, true); }
    }
  }
  // menu screens
  const k = clamp(Math.floor(w / 0.9), 1, 4), sw = Math.min(0.85, w / k - 0.06), top = Math.min(H - 0.1, 2.75);
  if (top - 0.55 > 1.9) for (let i = 0; i < k; i++) {
    const x = a + (w * (i + 0.5)) / k;
    K.m('metal', '#222224').box(x - sw / 2 - 0.02, top - 0.52, z - 0.75, x + sw / 2 + 0.02, top + 0.02, z - 0.7, F_FRONT | F_BOTTOM);
    if (K.live) { K.goods('board', mixHex(T.accent, '#a85a3a', 0.5), [[x - sw / 2, top - 0.5, z - 0.695], [x + sw / 2, top - 0.5, z - 0.695], [x + sw / 2, top, z - 0.695], [x - sw / 2, top, z - 0.695]], 1.6); continue; }
    K.lit(T.seed % 2 ? '#2a3038' : '#e4dcc8', T.seed % 2 ? 0.05 : 0.25).rect(x - sw / 2, top - 0.5, x + sw / 2, top, z - 0.695);
    K.lit(['#c8843a', '#a85a3a', '#8a9a58', '#c8a060'][(i + T.seed) % 4], 0.25).disc(x - sw * 0.2, top - 0.25, z - 0.69, 0.16, 0.14, 7);
    K.lit(T.seed % 2 ? '#d8d4c8' : '#4a4440', 0.15);
    for (let j = 0; j < 3; j++) K.rect(x + 0.05, top - 0.38 + j * 0.11, x + sw / 2 - 0.08, top - 0.34 + j * 0.11, z - 0.69);
  }
}

/** Height of the solid base under the side lights. */
export const kickOf = (P: Pen) => (P.L.tenant.line === 'riser' ? (P.L.type === 'timber' ? 0.6 : 0.45) : P.L.tenant.line === 'grid' && P.L.type === 'timber' ? 0.5 : 0);

/** Stand the room back from the glazing behind a furnished bay. Call before the panes are emitted. */
export function foreBay(P: Pen, B: Backdrop) {
  if (!P.deep || !P.L.on || P.w < 2.6 || P.p.kit === 'hdb') return;
  const want = bayDepth(P) - P.d;
  const full = roomDepth(P, want);
  let D = full ? full + P.d : 0, a = P.s0, c = P.s1;
  if (D < 2.2) {
    // at a corner, keep the bay clear of the neighbouring front's bay
    search: for (let cut = 0.8; cut <= P.w - 2.2; cut += 0.6) for (const [u, v] of [[P.s0 + cut, P.s1], [P.s0, P.s1 - cut]]) {
      const d = roomDepth(P, want, u, v);
      if (d && d + P.d >= 2.2) { D = d + P.d; a = u; c = v; break search; }
    }
    if (D < 1.8) return;
  }
  closeBay(B, D, a, c);
  if (a > P.s0 || c < P.s1) {
    B.span = [a, c];
    const x = a > P.s0 ? a : c, st = P.g.save();
    P.infill('glass', () => { P.surf(P.L.frameMat, P.L.frame, 0.03); P.g.box(P.fr, x - 0.08, P.h0, P.d, x + 0.08, P.h1, P.d + 0.12, F_FRONT | F_LEFT | F_RIGHT); });
    P.g.restore(st);
  }
  P.infill('door', () => { furnish(P, P.d, D, false, a, c, bayJoins(B)); if (a > P.s0) niche(P, P.d, P.s0, a); if (c < P.s1) niche(P, P.d, c, P.s1); });
}

/** Glazing onto the tenant's room. */
export function glaze(P: Pen, kick = kickOf(P)) {
  const T = P.L.tenant;
  P.back = backdrop(P.ctx, P.part, P.L, P.s0, P.h0, P.s1, P.h1);
  P.kick = kick;
  foreBay(P, P.back);
  P.glazing(P.back.slot, { kick: kick || undefined, kickMat: T.clad[0], kickCol: T.clad[1], bars: P.q === 0 });
  // a pier where one room meets the next
  const n = P.back.cells;
  if (n > 1 && P.q) P.infill('glass', () => {
    P.surf(T.clad[0], T.clad[1], 0.03);
    for (let i = 1; i < n; i++) { const x = P.s0 + (P.w * i) / n; if (x < P.da - 0.2 || x > P.db + 0.2) P.g.box(P.fr, x - 0.12, P.h0, P.d, x + 0.12, P.h1, P.d + 0.14, F_FRONT | F_LEFT | F_RIGHT); }
  });
}

/** Joinery and dressing over the side lights. Returns false when the caller should add its usual mullions. */
export function lineDress(P: Pen, kick = kickOf(P)): boolean {
  const L = P.L, T = L.tenant, g = P.g, z = P.d, b = P.h0 + kick, top = P.h1;
  if (!P.q) return false;
  const frame = () => P.surf(L.frameMat, L.frame, 0.03);
  let done = true;
  P.infill('glass', () => {
    switch (T.line) {
      case 'grid':
        frame();
        P.sides((a, c) => {
          const n = clamp(Math.round((c - a) / 0.95), 1, P.rich ? 7 : 4), m = clamp(Math.round((top - b) / 1.0), 2, P.rich ? 4 : 3);
          for (let i = 1; i < n; i++) P.post(a + ((c - a) * i) / n, b, top, 0.05, 0.06);
          for (let j = 1; j < m; j++) P.rail(a, c, b + ((top - b) * j) / m, 0.05, 0.06);
        });
        break;
      case 'screen': {
        // slatted timber or metal screen over the outer part of each light
        const wood = T.seed % 3 !== 0, col = wood ? (T.seed % 2 ? '#7a5a40' : '#4e3a2c') : '#8a7458';
        P.surf(wood ? 'timber' : 'metal', col, 0.04);
        const out = P.deep ? 0.22 : 0.12;
        P.sides((a, c, s) => {
          const w = P.back?.back ? Math.min((c - a) * 0.3, 1.2) : Math.min((c - a) * 0.55, 2.6); if (w < 0.5) return;
          const u = s < 0 ? a : c - w, n = clamp(Math.round(w / (P.back?.back ? 0.22 : 0.16)), 3, P.rich ? 16 : 9);
          for (let i = 0; i < n; i++) { const x = u + (w * (i + 0.5)) / n; g.box(P.fr, x - 0.03, b, z + 0.02, x + 0.03, top, z + out, F_FRONT | F_LEFT | F_RIGHT, P.deep ? 0.5 : 0.7); }
          P.rail(u, u + w, b + 0.05, 0.08, out + 0.01); P.rail(u, u + w, top - 0.05, 0.08, out + 0.01);
        });
        break;
      }
      case 'arch':
        P.surf(T.clad[0], T.clad[1], 0.04);
        const out = P.deep ? 0.24 : 0.06;
        P.sides((a, c) => {
          const n = clamp(Math.round((c - a) / 2.2), 1, 4), w = (c - a) / n;
          for (let i = 0; i < n; i++) archHead(P, a + i * w, a + (i + 1) * w, top, z + out);
          for (let i = 0; i <= n; i++) { const x = clamp(a + i * w, a + 0.08, c - 0.08); g.box(P.fr, x - 0.08, b, z, x + 0.08, top, z + out, F_FRONT | F_LEFT | F_RIGHT, P.deep ? 0.5 : 0.75); }
        });
        break;
      case 'riser':
        frame();
        P.sides((a, c) => {
          P.sweepAcross([b - 0.06, z, b - 0.03, z + 0.14, b + 0.03, z + 0.14, b + 0.04, z - 0.05], a, c);
          P.bays(a, c, L.urban ? 2 : 1.3, b, top, 0.08, 5);
          if (P.dh < top - 0.3) P.rail(a, c, P.dh, 0.08, 0.08);
        });
        break;
      default: done = false;
    }
    // a printed board in the window of eateries and services
    const board = (L.food || /spa|beauty|fitness|travel|hairdresser/.test(L.cat)) && T.line !== 'screen' && T.line !== 'grid' && T.seed % 3 !== 0;
    if (board && L.on && P.q > 1 && !P.back?.back) {
      const left = P.da - P.s0 > P.s1 - P.db, w = left ? P.da - P.s0 : P.s1 - P.db;
      if (w > 1.6) {
        const K = new Kit(P), x = left ? P.s0 + 0.6 : P.s1 - 0.6, y = Math.max(kick + 0.15, 0.5);
        K.m('metal', '#2a2a2a').rect(x - 0.43, y - 0.03, x + 0.43, y + 1.33, z + 0.012);
        menuFace(K, x - 0.4, y, x + 0.4, y + 1.3, z + 0.018, P.route || P.tier > 1);
      }
    }
    if (/clinic|dentist|bank|beauty|spa|services/.test(L.cat) && T.line !== 'screen' && !P.back?.back) {
      g.surf({ mat: 'paint', color: '#d8dcd8', ao: P.ao, glow: L.on ? 0.12 * L.spill : 0 });
      P.sides((a, c) => { P.rect(a, P.h0 + 0.9, c, P.h0 + 1.4, z + 0.01); P.rect(a, P.h0 + 1.47, c, P.h0 + 1.53, z + 0.01); });
    }
  });
  return done;
}

function archHead(P: Pen, a: number, c: number, top: number, z: number) {
  const r = (c - a) / 2 - 0.08, rise = Math.min(r, 0.9), cx = (a + c) / 2, y = top - 0.15 - rise, n = P.rich ? 10 : 6;
  if (r < 0.3) return;
  const pts: Vec2[] = [[a, top]];
  pts.push([a, y]);
  for (let i = 0; i <= n; i++) { const t = Math.PI - (i / n) * Math.PI; pts.push([cx + Math.cos(t) * r, y + Math.sin(t) * rise]); }
  pts.push([c, y], [c, top]);
  P.g.shape(P.fr, pts, z);
  for (let i = 2; i < 2 + n; i++) { const p = pts[i], q = pts[i + 1]; P.quad([p[0], p[1], P.d], [q[0], q[1], P.d], [q[0], q[1], z], [p[0], p[1], z], [0.6, 0.6, 0.85, 0.85]); }
}
