// Detailed pedestrian bridges: Read Bridge and the crossings seen from the race routes.
import { fixture, litFixtures, spread } from '../kit/fixture';
import { frameAt, hash, segDist } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import { runs, SG, thin, type Build } from './decks';
import { P, stations, type Sta } from './model';
import { beam, block, card, column, mound, quad, ribbon, strut, taper } from './shape';
import type { Crossing, Pier, Span } from './spans';
import { AMBER, BARS, CAST, CLAD, DOWN_M, DOWNLIT, IXORA, LAMP, LED, lit, PLAIN, PLATE, SEAM, SHED, TIDE, unwashed, WARM, WASH_CHANNEL } from './wash';

/** Sweep a profile of [offset, height] along a run. Points run so the outside lies to the right of travel when sg = 1. */
export function sweep(m: MeshBuilder, r: Sta[], sg: number, prof: [number, number][], ao0 = 1, ao1 = 1) {
  let v = 0;
  for (let k = 0; k + 1 < prof.length; k++) {
    const [a0, y0] = prof[k], [a1, y1] = prof[k + 1];
    ribbon(m, r, (i) => [P(r[i], sg * a0, y0), P(r[i], sg * a1, y1)], sg * (y1 - y0), a0 - a1, ao0, ao1, v);
    v += Math.hypot(a1 - a0, y1 - y0);
  }
}
/** Rectangular section, open underneath, between offsets a..b and heights y0..y1. */
export const bar = (m: MeshBuilder, r: Sta[], sg: number, a: number, b: number, y0: number, y1: number, ao = 1) => sweep(m, r, sg, [[b, y0], [b, y1], [a, y1], [a, y0]], ao, ao);
const face = (m: MeshBuilder, r: Sta[], sg: number, o: number, y0: number, y1: number, ao0 = 1, ao1 = 1) => ribbon(m, r, (i) => [P(r[i], sg * o, y0), P(r[i], sg * o, y1)], sg, 0, ao0, ao1);
const inner = (m: MeshBuilder, r: Sta[], sg: number, o: number, y0: number, y1: number) => ribbon(m, r, (i) => [P(r[i], sg * o, y0), P(r[i], sg * o, y1)], -sg, 0);
const both = (m: MeshBuilder, r: Sta[], sg: number, o: number, y0: number, y1: number) => { face(m, r, sg, o, y0, y1); inner(m, r, sg, o, y0, y1); };
const flat = (m: MeshBuilder, r: Sta[], a: number, b: number, y: number, up = 1, ao = 1) => ribbon(m, r, (i) => [P(r[i], a, y), P(r[i], b, y)], 0, up, ao, ao);

const upper = (b: Build) => b.ctx.quality === 'high' || b.ctx.quality === 'ultra';
const rich = (b: Build) => b.lod === 0 && upper(b);
/** Below high, generic crossings share the uber mesh; named ones keep their weathering and night wash. */
const shared = (b: Build, C: Crossing) => !upper(b) && (C.look === 'boardwalk' || C.look === 'overhead' || C.look === 'link');
const channel = (b: Build, C: Crossing) => (shared(b, C) ? unwashed(b.m) : b.ctx.mesh(WASH_CHANNEL));
const plate = (w: MeshBuilder, tint = 0xffffff, light = WARM, g = 0.12, gain = 1.25) => lit(w, 'paintedMetal', light, PLATE, tint, g, gain);
const paint = (w: MeshBuilder, tint = 0xffffff, light = WARM, g = 0.12, gain = 1.25) => lit(w, 'paintedMetal', light, PLAIN, tint, g, gain);
const lamp = (w: MeshBuilder, light = WARM, g = 1.5) => lit(w, 'paint', light, LAMP, 0xffffff, g);
const cast = (w: MeshBuilder, finish = CAST, light = WARM, g = 0, gain = 1.3) => lit(w, 'concrete', light, finish, 0xffffff, g, gain);

/** Stations every `step` metres along the span that this tile owns. */
function every(b: Build, sp: Span, step: number, each: (f: ReturnType<typeof frameAt>, k: number, n: number) => void, margin = 0) {
  const L = sp.cum[sp.cum.length - 1] - 2 * margin, n = Math.max(1, Math.round(L / step));
  for (let k = 0; k <= n; k++) {
    const f = frameAt(sp.pts, sp.cum, margin + (L * k) / n);
    if (b.ctx.owns(f.x, f.z)) each(f, k, n);
  }
}
const at = (f: { x: number; y: number; z: number; dx: number; dz: number }, l: number, dy = 0, a = 0): number[] => [f.x + f.dz * l + f.dx * a, f.y + dy, f.z - f.dx * l + f.dz * a];
const post = (m: MeshBuilder, f: ReturnType<typeof frameAt>, l: number, la: number, lw: number, y0: number, y1: number, caps = 0) => { const p = at(f, l); block(m, p[0], p[2], f.dx, f.dz, la, lw, f.y + y0, f.y + y1, caps); };

/** Vertical balusters on high tiers, a painted infill otherwise. */
function infill(b: Build, w: MeshBuilder, r: Sta[], sg: number, o: number, y0: number, y1: number, tint: number, light: number, pitch = 0.2) {
  if (!rich(b)) { lit(w, 'paintedMetal', light, BARS, tint, 0.1, 1.2); both(w, r, sg, o, y0, y1); return; }
  paint(w, tint, light);
  for (let i = 0; i + 1 < r.length; i++) {
    const A = P(r[i], sg * o, y0), B = P(r[i + 1], sg * o, y0), L = Math.hypot(B[0] - A[0], B[2] - A[2]), n = Math.max(1, Math.round(L / pitch));
    const ux = ((B[0] - A[0]) / (L || 1)) * 0.025, uz = ((B[2] - A[2]) / (L || 1)) * 0.025;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, z = A[2] + (B[2] - A[2]) * t;
      card(w, [x - ux, y, z - uz], [x + ux, y, z + uz], y1 - y0);
    }
  }
}

/** Draws the detailed body of a crossing. Returns false for spans left to the generic builder. */
export function drawLook(b: Build, C: Crossing, sp: Span, tint: number): boolean {
  if (!C.look || sp.stairs || b.lod === 2 || !b.fine) return false;
  const sta = stations(b.ctx.city, sp.pts, sp.cum, C.look === 'read' ? 3 : 6);
  if (sta.length < 2) return false;
  if (sp.framed) { framed(b, b.ctx.mesh(WASH_CHANNEL), C, sp, sta); return true; }
  const gone = !b.ctx.clear.empty && b.ctx.clear.isReplaced(`span/${sp.w.geo}`); // one span drawn by another layer keeps its lights
  const w = channel(b, C), cheap = shared(b, C);
  const each = (f: (r: Sta[]) => void) => runs(b.ctx, sta, () => true, (r0) => f(thin(r0, b.lod ? (upper(b) ? 24 : 40) : cheap ? 16 : 10, b.lod ? (upper(b) ? 0.15 : 0.3) : cheap ? 0.08 : 0.04)));
  if (!gone) switch (C.look) {
    case 'read': each((r) => readBody(b, w, sp, r)); readDetail(b, w, C, sp, sta); break;
    case 'gardenBay': each((r) => bayBody(b, w, sp, r)); bayDetail(b, w, sp); break;
    case 'boardwalk': each((r) => walkBody(b, w, sp, r)); walkDetail(b, w, C, sp); break;
    case 'overhead':
      each((r) => pohBody(b, w, C, sp, r, tint)); pohDetail(b, w, C, sp, tint);
      if (shentonArm(sp)) runs(b.ctx, sta, (s, t) => outsideRobinson(s) && outsideRobinson(t), (r) => { for (const sg of SG) darkRail(b, w, r, sg, sp.hw, 1.1, 1.6); });
      break;
    case 'link': each((r) => linkBody(b, w, sp, r, tint)); linkDetail(b, w, sp, tint); break;
  }
  if (C.look !== 'read' && !gone) ends(b, w, C, sp, sta);
  const L = sp.cum[sp.cum.length - 1];
  // every span with a glowing fitting emits; Read Bridge lights each lantern
  if (C.look === 'overhead' && C.roof && L > 6 && litFixtures(b.ctx)) {
    for (const t of spread(L, 14)) {
      const f = frameAt(sp.pts, sp.cum, t * L);
      if (b.ctx.owns(f.x, f.z)) fixture(b.ctx, f.x, f.y + 2.6, f.z, 0xfff0dc, 13);
    }
  } else if (C.look !== 'read' && (L > 20 || (C.look === 'overhead' && C.roof && L > 6) || (C.look === 'boardwalk' && rich(b)))) {
    const n = Math.max(1, Math.round(L / (upper(b) ? 30 : 60)));
    for (let i = 0; i < n; i++) {
      const f = frameAt(sp.pts, sp.cum, ((i + 0.5) * L) / n);
      if (b.ctx.owns(f.x, f.z)) b.ctx.light({ x: f.x, y: f.y + 2.4, z: f.z, color: 0xffe2bc, intensity: 0.8, radius: 12, kind: C.roof ? 'arcade' : 'street' });
    }
  }
  return true;
}

function ends(b: Build, w: MeshBuilder, C: Crossing, sp: Span, sta: Sta[]) {
  const hw = sp.hw;
  for (const k of [0, 1]) {
    const s = sta[k ? sta.length - 1 : 0], dir = k ? 1 : -1;
    if (!b.ctx.owns(s.x, s.z)) continue;
    cast(w);
    if (sp.joined[k] || sp.attached & (1 << k)) {
      block(w, s.x, s.z, s.dx, s.dz, hw, hw, s.y - 0.5, s.y - 0.04, 3, 0.7);
      if (C.roof && !sp.joined[k]) { lit(w, 'roofing', LED, SEAM); block(w, s.x, s.z, s.dx, s.dz, hw + 0.3, hw + 0.3, s.y + 2.7, s.y + 2.9, 3); }
    } else if (s.y - s.g < 1.5) {
      block(w, s.x, s.z, s.dx, s.dz, 0.3, hw, s.g - 0.5, s.y - 0.02, 1, 0.7);
      if (s.y - s.g > 0.15) {
        const o = (l: number) => [s.x + s.dx * dir * 2.5 + s.lx * l, s.g - 0.1, s.z + s.dz * dir * 2.5 + s.lz * l];
        quad(w, P(s, -hw), P(s, hw), o(hw), o(-hw), 0, 1, 0);
      }
    } else {
      quad(w, P(s, -hw, -0.6), P(s, hw, -0.6), P(s, hw, 0), P(s, -hw, 0), s.dx * dir, 0, s.dz * dir);
      if (C.look !== 'boardwalk' && !b.ctx.city.buildingAt(s.x + s.dx * dir * 1.5, s.z + s.dz * dir * 1.5)) { paint(w); beam(w, P(s, -hw, 1.1), P(s, hw, 1.1), 0.08, 0.08); }
    }
  }
}

// ---------------------------------------------------------------- Read Bridge (1931): two spans on one concrete pier

const GIRDER = 1.6; // inset of the main girders from the deck edge
const WHITE = 0xe8e6e0, ROSE = 0xc8a49c;
const white = (w: MeshBuilder, g = 0.2) => lit(w, 'paint', WARM, PLAIN, WHITE, g, 1.15);

function readBody(b: Build, w: MeshBuilder, sp: Span, r: Sta[]) {
  const hw = sp.hw, g = hw - GIRDER;
  // open grey paving
  lit(w, 'granite', WARM, PLAIN, 0xd8d8d6, 0.1);
  flat(w, r, -hw, hw, 0);
  cast(w, CAST, WARM, 0.15);
  flat(w, r, -hw, hw, -0.3, -1, 0.6);
  for (const sg of SG) {
    // white edge beam with a projecting lip
    white(w, 0.2);
    if (b.lod) face(w, r, sg, hw + 0.1, -0.5, 0.2);
    else sweep(w, r, sg, [[hw - 0.3, -0.5], [hw + 0.1, -0.5], [hw + 0.1, 0.1], [hw + 0.18, 0.12], [hw + 0.18, 0.22], [hw - 0.2, 0.22], [hw - 0.2, 0]], 0.85, 1);
    // concrete-encased main beam set back under the deck
    white(w, 0.2);
    if (b.lod) face(w, r, sg, g, -1.1, -0.3, 0.7, 0.6);
    else sweep(w, r, sg, [[g - 0.25, -0.3], [g - 0.25, -1.1], [g + 0.25, -1.1], [g + 0.25, -0.3]], 0.7, 0.7);
    // outer parapet of close white slats between heavy rails
    white(w, 0.15);
    const o = hw - 0.05;
    if (b.lod) both(w, r, sg, o, 1.1, 1.25);
    else { bar(w, r, sg, o - 0.1, o + 0.1, 1.12, 1.25); bar(w, r, sg, o - 0.06, o + 0.06, 0.3, 0.42); }
    infill(b, w, r, sg, o, b.lod ? 0.2 : 0.42, 1.12, WHITE, WARM, 0.11);
    if (!b.lod) { lit(w, 'graniteDark', WARM, PLAIN, 0xffffff, 0.05); flat(w, r, sg * (hw - 1.0), sg * (hw - 0.8), 0.01); }
  }
}

function readDetail(b: Build, w: MeshBuilder, C: Crossing, sp: Span, sta: Sta[]) {
  const { ctx, lod } = b, hw = sp.hw, g = hw - GIRDER, L = sp.cum[sp.cum.length - 1];
  // cross-beams cantilevering out to the edge on curved brackets
  every(b, sp, lod ? 5 : 2.5, (f) => {
    if (Math.abs(f.s - L / 2) < 1) return;
    cast(w, CAST, WARM, 0.2, 1.3);
    if (!lod) post(w, f, 0, 0.15, g, -0.9, -0.3, 2);
    for (const sg of SG) {
      white(w, 0.25);
      const A = (l: number, y: number, a: number) => at(f, sg * l, y, a);
      const prof: [number, number][] = lod ? [[g, -1.1], [hw + 0.08, -0.85]] : [[g, -1.1], [g + 0.8, -1.08], [hw - 0.4, -1.05], [hw - 0.12, -0.98], [hw + 0.04, -0.82], [hw + 0.1, -0.6]];
      const t = 0.18;
      for (let i = 0; i + 1 < prof.length; i++) {
        const [l0, y0] = prof[i], [l1, y1] = prof[i + 1];
        for (const s of [-1, 1]) quad(w, A(l0, y0, s * t), A(l1, y1, s * t), A(l1, -0.3, s * t), A(l0, -0.3, s * t), f.dx * s, 0, f.dz * s, undefined, [0.9, 0.9, 0.6, 0.6]);
        quad(w, A(l0, y0, -t), A(l1, y1, -t), A(l1, y1, t), A(l0, y0, t), 0, -1, 0);
      }
      // parapet post
      white(w, 0.15);
      post(w, f, sg * (hw - 0.05), 0.1, 0.1, 0.2, 1.3, 1);
    }
  }, 6);

  // hedged planters between the side walks and the open middle, faced in white with rose coping
  const a0 = hw - 2.3, a1 = hw - 1.4;
  const mid = sta.filter((s) => s.s > 8 && s.s < L - 8);
  runs(ctx, mid, () => true, (r) => {
    for (const sg of SG) {
      white(w, 0.15);
      inner(w, r, sg, a0, 0, 0.9); face(w, r, sg, a1, 0, 0.9);
      lit(w, 'paint', WARM, PLAIN, ROSE, 0.12);
      if (lod) both(w, r, sg, a0 - 0.01, 0.85, 1.0);
      else {
        bar(w, r, sg, a0 - 0.04, a0 + 0.2, 0.88, 1.02); bar(w, r, sg, a1 - 0.2, a1 + 0.04, 0.88, 1.02);
        inner(w, r, sg, a0 - 0.01, 0, 0.16);
      }
      // clipped hedge
      lit(w, 'hedge', WARM, IXORA, 0xffffff, 0.2);
      sweep(w, r, sg, [[a1 - 0.05, 0.95], [a1 + 0.05, 1.1], [a1 + 0.05, 1.65], [a1 - 0.1, 1.8], [a0 + 0.1, 1.8], [a0 - 0.05, 1.65], [a0 - 0.05, 1.1], [a0 + 0.05, 0.95]], 0.75, 0.75);
    }
  });
  for (const s of [mid[0], mid[mid.length - 1]]) if (s && ctx.owns(s.x, s.z)) for (const sg of SG) {
    const p = P(s, sg * (a0 + a1) / 2);
    white(w, 0.15); block(w, p[0], p[2], s.dx, s.dz, 0.1, (a1 - a0) / 2, s.y, s.y + 1.0, 1);
    lit(w, 'hedge', WARM, IXORA, 0xffffff, 0.2); block(w, p[0], p[2], s.dx, s.dz, 0.05, (a1 - a0) / 2 - 0.03, s.y + 1.0, s.y + 1.75, 1);
  }

  // black lantern posts standing clear of the planters
  every(b, sp, 12, (f) => {
    for (const sg of SG) {
      const p = at(f, sg * (a0 - 0.9)), n = lod ? 4 : 8;
      if (ctx.clear.picked('lamps', p[0], p[2], 0.3, f.y, f.y + 3.7)) continue;
      ctx.note?.({ target: 'lamps', kind: 'bridgeLamp', x: p[0], y: f.y, z: p[2], heading: Math.atan2(-f.dx, -f.dz), height: 3.7 });
      paint(w, 0x26282a, WARM, 0.05, 1);
      column(w, p[0], p[2], 0.07, f.y, f.y + 3.0, n, 0.05);
      if (!lod) column(w, p[0], p[2], 0.16, f.y, f.y + 0.8, n, 0.09, 1, true);
      column(w, p[0], p[2], 0.26, f.y + 3.45, f.y + 3.7, 6, 0.03);
      lamp(w, WARM, 1.8);
      column(w, p[0], p[2], 0.12, f.y + 3.0, f.y + 3.45, 6, 0.21);
      // below high, one wider light between each pair of lanterns
      if (upper(b)) ctx.light({ x: p[0], y: f.y + 3.2, z: p[2], color: 0xffe2bc, intensity: 0.8, radius: 10, kind: 'arcade' });
      else if (sg === SG[0] || ctx.clear.picked('lamps', at(f, -sg * (a0 - 0.9))[0], at(f, -sg * (a0 - 0.9))[2], 0.3, f.y, f.y + 3.7)) ctx.light({ x: f.x, y: f.y + 3.2, z: f.z, color: 0xffe2bc, intensity: 1.1, radius: 13, kind: 'arcade' });
    }
  }, 12);

  // broad central pier
  for (const p of C.piers) {
    if (!ctx.owns(p.x, p.z)) continue;
    const top = p.y1;
    cast(w, TIDE, WARM, 0, 1.35);
    strut(w, [p.x, p.y0, p.z], [p.x, top - 0.3, p.z], p.dx, p.dz, 1.7, g + 0.1, 1.55, g, 0.5, 0.15, 0.75, 0.9);
    cast(w, CAST, WARM, 0.15, 1.4);
    block(w, p.x, p.z, p.dx, p.dz, 1.7, g + 0.15, top - 0.35, top, 3, 0.8);
    block(w, p.x, p.z, p.dx, p.dz, 0.5, g, top, p.y1 + 0.8, 0);
  }
  // abutments with white end piers
  for (const k of [0, 1]) {
    const s = sta[k ? sta.length - 1 : 0], dir = k ? -1 : 1;
    if (!ctx.owns(s.x, s.z)) continue;
    cast(w, TIDE, WARM, 0.1, 1.2);
    block(w, s.x + s.dx * dir * 3, s.z + s.dz * dir * 3, s.dx, s.dz, 3.2, hw - 0.2, ctx.city.data.waterY - 1.5, s.y - 0.05, 1, 0.7);
    const e = frameAt(sp.pts, sp.cum, k ? L - 6 : 6);
    for (const sg of SG) {
      const p = at(e, sg * (hw + 0.2));
      if (!ctx.clear.empty && ctx.clear.blocked('props', p[0], p[2], 0.6, e.y, e.y + 2)) continue;
      white(w, 0.2);
      block(w, p[0], p[2], e.dx, e.dz, 0.4, 0.4, ctx.city.data.waterY - 1, e.y + 0.6, 0, 0.8);
      block(w, p[0], p[2], e.dx, e.dz, 0.48, 0.48, e.y + 0.6, e.y + 0.75, 3);
    }
  }
}

// ---------------------------------------------------------------- Garden Bay Bridge: deep pale slab on single columns

const pale = (w: MeshBuilder, g = 0.2, finish = SHED, gain = 1.7) => lit(w, 'concrete', WARM, finish, 0xfffaf2, g, gain);

function bayBody(b: Build, w: MeshBuilder, sp: Span, r: Sta[]) {
  const hw = sp.hw, o = hw + 0.5, knee = hw * 0.55;
  lit(w, 'concreteSlab', WARM, PLAIN, 0xffffff, 0.1, 1.2); flat(w, r, -hw, hw, 0);
  for (const sg of SG) {
    const F = (a0: number, y0: number, a1: number, y1: number, c0: number, c1: number, vv?: () => [number, number]) =>
      ribbon(w, r, (i) => [P(r[i], sg * a0, y0), P(r[i], sg * a1, y1)], sg * (y1 - y0), a0 - a1, c0, c1, 0, undefined, vv ?? (() => [0.45 - y0 + 0.4, 0.45 - y1 + 0.4]));
    pale(w, 0.2, SHED, 1.6);
    // faceted soffit rising toward the edge
    F(0, -0.95, knee, -0.95, 0.6, 0.7);
    F(knee, -0.95, o - 0.1, -0.7, 0.8, 0.95);
    if (b.lod) F(o, -0.7, o, 0.45, 1, 1);
    else {
      F(o - 0.1, -0.7, o, -0.6, 0.95, 1);
      // shadow groove between the deck slab and the planter wall
      F(o, -0.6, o, -0.2, 1, 1);
      F(o, -0.2, o - 0.1, -0.16, 0.6, 0.3);
      F(o - 0.1, -0.16, o - 0.1, -0.06, 0.3, 0.3);
      F(o - 0.1, -0.06, o, -0.02, 0.3, 0.6);
      // coping over the planter wall
      F(o, 0.3, o + 0.08, 0.3, 0.4, 0.6);
      F(o + 0.08, 0.3, o + 0.08, 0.45, 1, 1);
      pale(w, 0.2, SHED);
      F(o, -0.02, o, 0.3, 1, 0.7, () => [0.32, 0]);
      pale(w, 0.2, SHED, 1.6);
    }
    sweep(w, r, sg, [[b.lod ? o : o + 0.08, 0.45], [hw + 0.35, 0.45], [hw + 0.35, 0.3]], 1, 0.8);
    inner(w, r, sg, hw - 0.2, 0, 0.45);
    lit(w, 'hedge', WARM, PLAIN, 0xffffff, 0.15);
    sweep(w, r, sg, [[hw + 0.4, 0.35], [hw + 0.25, 0.65], [hw - 0.05, 0.65], [hw - 0.2, 0.4]], 0.7, 0.7);
    paint(w, 0xb8b8b4, WARM, 0.15);
    if (b.lod) both(w, r, sg, hw - 0.2, 1.08, 1.14); else bar(w, r, sg, hw - 0.23, hw - 0.17, 1.08, 1.14);
    infill(b, w, r, sg, hw - 0.2, 0.45, 1.08, 0xb8b8b4, WARM, 0.25);
  }
}
function bayDetail(b: Build, w: MeshBuilder, sp: Span) {
  if (b.lod) return;
  every(b, sp, 3, (f, k, n) => {
    for (const sg of SG) {
      paint(w, 0xb8b8b4, WARM, 0.15); post(w, f, sg * (sp.hw - 0.2), 0.03, 0.03, 0.45, 1.1);
      // movement joint between precast planter units
      if (k > 0 && k < n && k % 2 === 0) {
        lit(w, 'concrete', WARM, PLAIN, 0x6a6864, 0.05);
        const o = sg * (sp.hw + 0.505);
        quad(w, at(f, o, -0.6, -0.03), at(f, o, -0.6, 0.03), at(f, o, -0.2, 0.03), at(f, o, -0.2, -0.03), f.dz * sg, 0, -f.dx * sg);
      }
      const j = hash(k, sg + 3);
      if (j < 0.5) { const p = at(f, sg * (sp.hw + 0.1), 0.5); lit(w, 'hedge', WARM, PLAIN, 0xffffff, 0.15); mound(w, p[0], p[1], p[2], f.dx, f.dz, 0.9, 0.35, 0.3 + 0.6 * j, 6, k, 0.1, 0.2); }
    }
  });
}

// ---------------------------------------------------------------- open timber boardwalks of Gardens by the Bay

function walkBody(b: Build, w: MeshBuilder, sp: Span, r: Sta[]) {
  const hw = sp.hw;
  lit(w, 'timber', WARM, PLAIN, 0xb8b0b4, 0.12, 1.0); flat(w, r, -hw, hw, 0);
  lit(w, 'timber', WARM, PLAIN, 0x9a8c84, 0.1);
  flat(w, r, -hw, hw, -0.25, -1, 0.6);
  for (const sg of SG) {
    lit(w, 'timber', WARM, PLAIN, 0xb0a098, 0.1);
    face(w, r, sg, hw, -0.3, 0, 0.7);
    if (rich(b)) { lamp(w, AMBER, 0.8); face(w, r, sg, hw + 0.01, -0.2, -0.16); }
  }
}
function walkDetail(b: Build, w: MeshBuilder, C: Crossing, sp: Span) {
  if (b.lod) return;
  const hw = sp.hw;
  if (shared(b, C)) w = b.near;
  // short piles under the deck
  every(b, sp, 3, (f) => {
    const g = Math.min(b.ctx.city.ground(f.x, f.z), f.y - 0.3) - 0.3;
    lit(w, 'timber', WARM, PLAIN, 0x8a7c74, 0.05);
    if (rich(b)) post(w, f, 0, 0.08, hw - 0.05, -0.42, -0.25, 2);
    for (const sg of SG) post(w, f, sg * (hw - 0.25), 0.1, 0.1, g - f.y, -0.25);
  }, 1.5);
}

// ---------------------------------------------------------------- overhead bridges: solid concrete parapet under a near-flat roof

const grey = (w: MeshBuilder, g = 0.2) => lit(w, 'concrete', LED, CAST, 0xf0f0ec, g, 1.4);
const ROOF = 2.75;

function pohBody(b: Build, w: MeshBuilder, C: Crossing, sp: Span, r: Sta[], tint: number) {
  const hw = sp.hw, D = C.depth, cheap = shared(b, C);
  lit(w, 'tile', LED, PLAIN, 0xd0ccc6, 0.15); flat(w, r, -hw, hw, 0);
  grey(w); flat(w, r, -hw + 0.2, hw - 0.2, -D, -1, 0.6);
  for (const sg of SG) {
    grey(w);
    if (b.lod) both(w, r, sg, hw + 0.1, -D, 1.1);
    else sweep(w, r, sg, [[hw - 0.2, -D], [hw + 0.1, -D + 0.25], [hw + 0.1, 1.1], [hw - 0.1, 1.1], [hw - 0.1, 0]], 0.75, 1);
    // recessed band between girder and parapet
    if (!b.lod) { lit(w, 'concrete', LED, CAST, 0xa8a8a4, 0.1); face(w, r, sg, hw + 0.11, -0.08, 0.04); }
  }
  if (!C.roof) return;
  const W = hw + 0.35, rise = 0.15;
  const prof: [number, number][] = [[W, ROOF], [0, ROOF + rise], [-W, ROOF]];
  lit(w, 'roofing', LED, SEAM, 0xd8dadc, 0, 1.2);
  sweep(w, r, 1, prof);
  paint(w, 0xe0e0dc, LED, 0.4, 1.1);
  sweep(w, r, 1, prof.map(([a, h]) => [a, h - 0.1] as [number, number]).reverse(), 0.9, 0.9);
  if (!(cheap && b.lod)) for (const sg of SG) gutter(w, r, sg, W, ROOF, tint, !rich(b));
  if (sp.cum[sp.cum.length - 1] > 6) { lamp(w, LED, 2); flat(w, r, -0.1, 0.1, ROOF + rise - 0.14, -1); }
}
function pohDetail(b: Build, w: MeshBuilder, C: Crossing, sp: Span, tint: number) {
  const hw = sp.hw, D = C.depth, fine = rich(b);
  every(b, sp, b.lod ? 8 : 4, (f, k) => {
    for (const sg of SG) {
      paint(w, tint, LED, 0.2);
      if (C.roof) post(w, f, sg * hw, 0.07, 0.07, 1.1, ROOF);
      if (fine) { grey(w); post(w, f, sg * (hw + 0.11), 0.08, 0.03, -D + 0.25, 1.1); }
    }
    if (b.lod) return;
    if (fine || k % 2) { grey(w); post(w, f, 0, 0.15, hw - 0.25, -D - 0.15, -D, 2); }
    if (C.roof) { paint(w, tint, LED, 0.3); beam(w, at(f, -hw, ROOF - 0.05), at(f, hw, ROOF - 0.05), 0.08, 0.1, 3); }
  });
}

/** Box gutter hung outside the eave at offset o. */
function gutter(w: MeshBuilder, r: Sta[], sg: number, o: number, y: number, tint: number, simple: boolean) {
  paint(w, tint, LED, 0.15, 1.15);
  if (simple) { face(w, r, sg, o + 0.1, y - 0.22, y + 0.02, 0.8); return; }
  sweep(w, r, sg, [[o - 0.05, y - 0.08], [o - 0.05, y - 0.24], [o + 0.16, y - 0.24], [o + 0.22, y - 0.16], [o + 0.22, y + 0.03], [o + 0.17, y + 0.03]], 0.8, 1);
  paint(w, 0x404448, LED, 0, 1); flat(w, r, sg * o, sg * (o + 0.18), y - 0.04);
}

// ---------------------------------------------------------------- enclosed links

function linkBody(b: Build, w: MeshBuilder, sp: Span, r: Sta[], tint: number) {
  const hw = sp.hw;
  cast(w, CAST, WARM, 0.3); flat(w, r, -hw, hw, -0.8, -1, 0.6);
  lit(w, 'roofing', WARM, SEAM); flat(w, r, -hw, hw, 3.6);
  for (const sg of SG) {
    plate(w, tint, WARM, 0.25); face(w, r, sg, hw, -0.8, 0.7, 0.8); face(w, r, sg, hw, 3.1, 3.6);
    lit(w, 'glassOpaque', WARM, PLAIN, 0xffffff, 0.5, 1.6); face(w, r, sg, hw - 0.08, 0.7, 3.1);
    if (!b.lod) { paint(w, tint); flat(w, r, sg * (hw - 0.08), sg * hw, 0.7); flat(w, r, sg * (hw - 0.08), sg * hw, 3.1, -1); }
  }
}
function linkDetail(b: Build, w: MeshBuilder, sp: Span, tint: number) {
  if (b.lod) return;
  every(b, sp, 2, (f) => { paint(w, tint, WARM, 0.2); for (const sg of SG) post(w, f, sg * (sp.hw - 0.03), 0.05, 0.08, 0.7, 3.1); });
}

// ---------------------------------------------------------------- Shenton Way: clad deck and flat roof on splayed frames

const SILL = 0.85, EAVE = 2.85, LID = 3.4, RAIL = 1.45;
const clad = (w: MeshBuilder, g = 0.12, gain = 0.9) => lit(w, 'paint', WARM, CLAD, 0xc2c6ca, g, gain);
const frame = (w: MeshBuilder, g = 0.15) => lit(w, 'paint', WARM, PLAIN, 0x6c7278, g, 0.9);
/** Cladding that catches light only around each downlight. */
const downlit = (w: MeshBuilder, g: number) => lit(w, 'paint', WARM, DOWNLIT, 0xc0c2c4, g, 0.9);

/** Close-set dark balusters above a parapet. */
function darkRail(b: Build, w: MeshBuilder, r: Sta[], sg: number, o: number, y0: number, y1: number) {
  lit(w, 'paint', WARM, PLAIN, 0x2c2f33, 0.1);
  bar(w, r, sg, o - 0.04, o + 0.04, y1 - 0.06, y1);
  if (b.lod) return;
  const pitch = rich(b) ? 0.14 : 0.22, t = rich(b) ? 0.02 : 0.03;
  for (let i = 0; i + 1 < r.length; i++) {
    const A = P(r[i], sg * o, y0), B = P(r[i + 1], sg * o, y0), L = Math.hypot(B[0] - A[0], B[2] - A[2]), n = Math.max(1, Math.round(L / pitch));
    const ux = ((B[0] - A[0]) / (L || 1)) * t, uz = ((B[2] - A[2]) / (L || 1)) * t;
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, x = A[0] + (B[0] - A[0]) * f, y = A[1] + (B[1] - A[1]) * f, z = A[2] + (B[2] - A[2]) * f;
      card(w, [x - ux, y, z - uz], [x + ux, y, z + uz], y1 - y0);
    }
  }
}

function framed(b: Build, w: MeshBuilder, C: Crossing, sp: Span, sta: Sta[]) {
  const hw = sp.hw, D = C.depth, W = hw + 0.3, row = hw * 0.5;
  // a level face whose v runs out from the nearer row of downlights
  const pooled = (r: Sta[], a: number, c: number, y: number, up: number, ao: number) => {
    const d = (o: number) => Math.abs(Math.abs(o) - row);
    ribbon(w, r, (i) => [P(r[i], a, y), P(r[i], c, y)], 0, up, ao, ao, 0, undefined, () => [d(a), d(c)]);
  };
  runs(b.ctx, sta, () => true, (r0) => {
    const r = thin(r0, b.lod ? 30 : 15, 0.05);
    lit(w, 'roofing', LED, SEAM); flat(w, r, -W, W, LID);
    for (const sg of SG) {
      const F = (a0: number, y0: number, a1: number, y1: number, c0: number, c1: number) =>
        ribbon(w, r, (i) => [P(r[i], sg * a0, y0), P(r[i], sg * a1, y1)], sg * (y1 - y0), a0 - a1, c0, c1, 0, undefined, () => [y0 + a0, y1 + a1]);
      clad(w, 0.03, 1.05);
      if (b.lod) flat(w, r, 0, sg * hw, -D, -1, 0.9);
      else {
        // paler soffit set up between the edge beams
        F(0, -D + 0.12, hw - 0.45, -D + 0.12, 0.95, 0.7);
        clad(w, 0.06, 0.8);
        F(hw - 0.45, -D + 0.12, hw - 0.45, -D, 0.5, 0.7);
        F(hw - 0.45, -D, hw, -D, 0.85, 0.9);
      }
      const cuts = [0, row, hw - 0.2];
      downlit(w, 0.8);
      for (let k = 0; k < 2; k++) pooled(r, sg * cuts[k], sg * cuts[k + 1], 0, 1, 0.9);
      downlit(w, 0.55);
      for (const [a, c] of [[0, row], [row, W]]) pooled(r, sg * a, sg * c, EAVE, -1, 0.75);
      clad(w, 0.12, 0.88);
      if (b.lod) { face(w, r, sg, hw, -D, SILL, 0.95, 1); face(w, r, sg, W, EAVE, LID); }
      else {
        // two courses of panels split by a shadow gap, under a projecting cap
        const gap = 0.02, in_ = hw - 0.07;
        face(w, r, sg, hw, -D, gap - 0.05, 0.95, 1);
        F(hw, gap - 0.05, in_, gap - 0.03, 0.6, 0.2);
        face(w, r, sg, in_, gap - 0.03, gap + 0.03, 0.2, 0.2);
        F(in_, gap + 0.03, hw, gap + 0.05, 0.2, 0.5);
        face(w, r, sg, hw, gap + 0.05, SILL - 0.12, 1, 0.75);
        frame(w, 0.15);
        F(hw, SILL - 0.12, hw + 0.06, SILL - 0.12, 0.4, 0.6);
        face(w, r, sg, hw + 0.06, SILL - 0.12, SILL);
        // recessed band under the roof fascia
        clad(w, 0.1, 0.88);
        F(W - 0.12, EAVE, W - 0.12, EAVE + 0.16, 0.55, 0.3);
        F(W - 0.12, EAVE + 0.16, W, EAVE + 0.16, 0.3, 0.5);
        face(w, r, sg, W, EAVE + 0.16, LID, 0.95, 1);
      }
      downlit(w, 0.6);
      ribbon(w, r, (i) => [P(r[i], sg * (hw - 0.2), 0), P(r[i], sg * (hw - 0.2), SILL)], -sg, 0, 0.8, 1, 0, undefined, () => [1.1, 0.5]);
      if (!b.lod) { frame(w, 0.25); flat(w, r, sg * (hw - 0.2), sg * (hw + 0.06), SILL); }
      darkRail(b, w, r, sg, hw - 0.1, SILL, RAIL);
    }
  });
  // separate recessed downlights in two rows
  const L = sp.cum[sp.cum.length - 1];
  for (let u = DOWN_M / 2; u < L; u += DOWN_M) {
    const f = frameAt(sp.pts, sp.cum, u);
    if (!b.ctx.owns(f.x, f.z)) continue;
    for (const sg of SG) {
      if (rich(b)) { lit(w, 'paint', WARM, PLAIN, 0x505458); post(w, f, sg * row, 0.2, 0.2, EAVE - 0.05, EAVE, 2); }
      lamp(w, WARM, 4);
      const e = b.lod ? 0.3 : 0.14, y = EAVE - 0.07;
      quad(w, at(f, sg * row - e, y, -e), at(f, sg * row + e, y, -e), at(f, sg * row + e, y, e), at(f, sg * row - e, y, e), 0, -1, 0);
    }
  }
  // each bay hangs from a pair of splayed struts that run down the parapet face to the underside
  const n = Math.max(1, Math.round(L / 10)), step = L / n;
  for (let i = 0; i < n; i++) {
    const f = frameAt(sp.pts, sp.cum, (i + 0.5) * step);
    if (!b.ctx.owns(f.x, f.z)) continue;
    const lo = step * 0.17, hi = step * 0.24, tie = RAIL + 0.2;
    frame(w);
    for (const sg of SG) {
      const o = sg * (hw + 0.18);
      for (const s of SG) {
        beam(w, at(f, o, -D, s * (lo + 0.7)), at(f, o, tie, s * lo), 0.4, 0.34);
        beam(w, at(f, o, tie, s * lo), at(f, o, EAVE + 0.05, s * hi), 0.4, 0.34);
      }
      beam(w, at(f, o, tie, -lo), at(f, o, tie, lo), 0.32, 0.26);
    }
    if (!b.lod) { frame(w, 0.2); beam(w, at(f, -hw, EAVE - 0.1, hi), at(f, hw, EAVE - 0.1, hi), 0.18, 0.2, 3); }
    if (i % (upper(b) ? 2 : 4) === 1 || (n === 1)) b.ctx.light({ x: f.x, y: f.y + 1.8, z: f.z, color: 0xffe6c4, intensity: 0.5, radius: 8, kind: 'arcade' });
  }
  for (const k of [0, 1]) {
    const s = sta[k ? sta.length - 1 : 0], dir = k ? 1 : -1;
    if (!b.ctx.owns(s.x, s.z)) continue;
    clad(w);
    quad(w, P(s, -hw, -D), P(s, hw, -D), P(s, hw, 0), P(s, -hw, 0), s.dx * dir, 0, s.dz * dir);
    quad(w, P(s, -W, EAVE), P(s, W, EAVE), P(s, W, LID), P(s, -W, LID), s.dx * dir, 0, s.dz * dir);
  }
}

/** The arms leaving the Shenton span carry its railing until they enter the Robinson stretch. */
const shentonArm = (sp: Span) => sp.w.geo === 'w448084972:1' || sp.w.geo === 'w501386525:0';
const outsideRobinson = (s: Sta) => segDist(s.x, s.z, -453, 438, -432, 404) > 62;

// ---------------------------------------------------------------- piers

export function drawLookPier(b: Build, C: Crossing, p: Pier): boolean {
  if (!C.look || b.lod === 2 || !b.fine) return false;
  if (C.look === 'read') return true;
  const w = channel(b, C), wet = !b.ctx.city.isLandFast(p.x, p.z), fin = wet ? TIDE : CAST;
  const o = (l: number, y: number) => [p.x + p.dz * l, y, p.z - p.dx * l];
  if (C.kind === 'foot') {
    cast(w, fin, WARM, 0.15);
    const l = Math.max(0.3, p.hw - 0.5);
    if (l > 1 && !b.lod) for (const sg of SG) { const q = o(sg * l, 0); column(w, q[0], q[2], 0.28, p.y0, p.y1 - 0.3, rich(b) ? 8 : 5, 0.28, 0.7); }
    else block(w, p.x, p.z, p.dx, p.dz, 0.25, l, p.y0, p.y1 - 0.3, 0, 0.7);
    block(w, p.x, p.z, p.dx, p.dz, 0.32, p.hw * 0.95, p.y1 - 0.4, p.y1 + 0.1, 2, 0.7);
    return true;
  }
  if (C.look === 'gardenBay') {
    lit(w, 'concrete', WARM, CAST, 0xfffaf2, 0.2, 1.7);
    const n = b.lod ? 6 : rich(b) ? 16 : 10;
    const shaft = (r: number, y0: number, y1: number, r1: number, ao: number) => column(w, p.x, p.z, r, y0, y1, n, r1, ao);
    if (b.lod) { shaft(0.65, p.y0, p.y1, 0.65, 0.7); return true; }
    // shaded where the shaft meets the ground and the soffit, with a recessed neck
    const neck = p.y1 - 0.4;
    shaft(0.65, p.y0, p.y0 + 1.4, 0.65, 0.55);
    shaft(0.65, p.y0 + 1.4, neck - 1, 0.65, 1);
    w.ao = 0.7; shaft(0.65, neck - 1, neck, 0.65, 1);
    w.ao = 0.9; shaft(0.65, neck, neck + 0.04, 0.55, 0.9);
    w.ao = 0.3; shaft(0.55, neck + 0.04, p.y1 + 0.1, 0.55, 0.5);
    w.ao = 1;
    return true;
  }
  cast(w, fin, LED, 0.2, 1.35);
  if (b.lod) block(w, p.x, p.z, p.dx, p.dz, 0.45, 0.55, p.y0, p.y1, 0, 0.6);
  else {
    const n = rich(b) ? 12 : 8;
    column(w, p.x, p.z, 0.5, p.y0, p.y1 - 0.9, n, 0.45, 0.65);
    if (rich(b)) column(w, p.x, p.z, 0.7, p.y0, p.y0 + 0.8, n, 0.65, 0.6, true);
  }
  taper(w, p.x, p.z, p.dx, p.dz, 0.4, 0.45, p.y1 - 1.1, 0.5, p.hw * 0.85, p.y1 - 0.4, 2);
  block(w, p.x, p.z, p.dx, p.dz, 0.5, p.hw * 0.85, p.y1 - 0.4, p.y1 - 0.1, 1);
  return true;
}
