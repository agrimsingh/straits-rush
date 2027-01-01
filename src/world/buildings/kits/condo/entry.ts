// Near-tier ground storey: deep drop-off entrances, coffered canopies, dressed columns and modelled base walls.
import { frontageFrame } from '../../core/build';
import { bevelBox, closeOnly, louvres, revealBox, trimBox } from '../../core/detail';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import { groundRing, infillGlazing, isSetBack, wallWithHoles } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Frame, Surf } from '../../core/sink';
import type { Edge, Frontage, Vec2 } from '../../core/types';
import { WARM, hash } from './common';
import type { Look } from './common';
import { flatQ, shrub, sideQ } from './relief';
import { bandRect, panelWall, ventRect } from './walls';

const TV = F_FRONT | F_LEFT | F_RIGHT, TH = F_FRONT | F_TOP | F_BOTTOM, ALL = TV | F_BACK;

export interface Base { stone: Surf; plinth: Surf; col: Surf; portal: Surf; lining: Surf; soffit: Surf; metal: Surf; canopy: Surf; floor: Surf }

export function baseOf(L: Look): Base {
  const { p, st } = L;
  const modern = st === 'modern' || st === 'luxury', lux = st === 'luxury';
  const stone: Surf = lux ? { mat: 'granite', color: mixHex(p.accent, '#6d6a66', 0.5), scan: 'granite' }
    : st === 'modern' ? { mat: 'stone', color: mixHex(p.accent, '#77736c', 0.6), scan: 'limestone' }
    : st === 'classic' ? { mat: 'stone', color: mixHex(p.wall, '#a89c88', 0.5), scan: 'limestone' }
    : { mat: 'stone', color: mixHex(p.wall, '#8f877a', 0.45) };
  const metal: Surf = { mat: 'metal', color: lux || st === 'classic' ? '#8a6e4c' : '#3b3d40', scan: lux || st === 'classic' ? 'bronze' : 'steel-dark', rough: -0.2 };
  return {
    stone, metal,
    plinth: { mat: 'granite', color: '#4e4d4b', scan: 'granite-polished' },
    col: lux ? { mat: 'metal', color: mixHex(p.trim, '#9a9a98', 0.4), scan: 'steel-brushed' } : st === 'modern' ? { mat: 'concrete', color: '#a5a39d', scan: 'concrete-board' } : st === 'classic' ? { mat: 'plaster', color: p.wall } : { mat: 'stone', color: mixHex(p.wall, '#b0a898', 0.4), scan: 'limestone' },
    portal: lux ? { mat: 'granite', color: '#3e3c3a', scan: 'granite-polished' } : st === 'modern' ? { mat: 'metal', color: '#45484b', scan: 'panel' } : { mat: 'stone', color: mixHex(p.trim, '#b8ae9c', 0.4), scan: 'marble' },
    lining: { mat: 'timber', color: modern ? '#8c6848' : '#7a5a40', scan: 'timber' },
    soffit: { mat: 'timber', color: '#a8825c', scan: 'timber', glow: 0.12 },
    canopy: lux ? { mat: 'metal', color: mixHex(p.trim, '#55585a', 0.5), scan: 'aluminium' } : st === 'modern' ? { mat: 'metal', color: '#4a4c4e', scan: 'panel' } : { mat: 'concrete', color: p.trim },
    floor: { mat: 'granite', color: '#8a857c', scan: 'granite-polished' },
  };
}

const lobbySlot = (L: Look) => L.ctx.spec(L.p, { interior: 'lobby', rooms: 'lobby', lit: 0.85, emit: 0.5, warm: 0.8, blinds: 0, split: [1, 1], group: 1, glowMode: 'none', depth: 10, glass: '#5d6460', autoRelief: false });

/** Column with a plinth and a capital. */
export function column(L: Look, B: Base, f: Frame, s: number, d: number, w: number, h: number) {
  const g = L.ctx.g, r = w / 2;
  if (L.st === 'classic') {
    const q = at(f, s, 0, d);
    g.surf(B.plinth); g.block(q[0], f.y - 0.5, q[2], w * 1.25, 1.2, w * 1.25, f.tx, f.tz);
    g.surf(B.col); g.cyl(q[0], f.y + 0.7, q[2], r, h - 0.7, 12, r * 0.92, false);
    g.cyl(q[0], f.y + h - 0.45, q[2], r * 0.95, 0.25, 12, r * 1.3, false);
    g.block(q[0], f.y + h - 0.2, q[2], w * 1.35, 0.2, w * 1.35, f.tx, f.tz, ALL | F_BOTTOM);
    return;
  }
  g.surf(B.plinth); g.box(f, s - r - 0.06, -0.5, d - r - 0.06, s + r + 0.06, 0.6, d + r + 0.06, ALL | F_TOP, 0.9);
  g.surf(B.col); bevelBox(g, f, s - r, 0.6, d - r, s + r, h, d + r, { bevel: 0.06, faces: ALL, aoIn: 0.8 });
  g.surf(B.metal); g.box(f, s - r - 0.05, h - 0.35, d - r - 0.05, s + r + 0.05, h, d + r + 0.05, ALL | F_BOTTOM, 0.8);
  // wall light
  if (h > 3.5) { g.surf(B.metal); trimBox(g, f, s - 0.08, 2.4, d + r, s + 0.08, 2.9, d + r + 0.1, TV | F_TOP | F_BOTTOM); g.light(WARM, 2); g.rect(f, s - 0.05, 2.46, s + 0.05, 2.84, d + r + 0.11); }
}

/** Dress the walls that close the ends of an arcade. */
export function arcadeEnds(L: Look, S: Surf) {
  const { ctx, part } = L, { b, plan } = ctx;
  if (plan.recess < 1.5 || plan.walkable) return;
  const inner = groundRing(ctx, part), n = part.edges.length;
  for (const e of part.edges) {
    if (!isSetBack(ctx, e) || e.ctx.abut >= plan.height) continue;
    for (const [nb, q, r, flip] of [[part.edges[(e.i + n - 1) % n], e.a, inner[e.i], false], [part.edges[(e.i + 1) % n], e.b, inner[(e.i + 1) % n], true]] as [Edge, Vec2, Vec2, boolean][]) {
      if (isSetBack(ctx, nb)) continue;
      const convex = flip ? e.t[0] * nb.n[0] + e.t[1] * nb.n[1] > 0.3 : nb.t[0] * e.n[0] + nb.t[1] * e.n[1] < -0.3;
      if (convex && nb.ctx.abut < 2) continue;
      const sf = flip ? frameBetween(r, q, b.groundY) : frameBetween(q, r, b.groundY);
      if (sf.len < 1.5) continue;
      if (L.rich) panelWall(ctx, sf, 0, 0, sf.len, plan.height, S, 0.01, { out: 0.08, fixtures: true, budget: 80 });
      else ventRect(ctx, L.p, sf, 0, 0, sf.len, plan.height, S.color!, 0.04, 0.7, 0.6);
    }
  }
}

/** Columns, downstand beams and paving under each recessed edge. */
export function arcade(L: Look, B: Base, spacing: number, w: number, skip?: { e: number; s0: number; s1: number }) {
  const { ctx, part } = L, { g, b, plan } = ctx, H = plan.height, R = plan.recess;
  if (R < 0.8) return;
  const inner = groundRing(ctx, part), n = part.edges.length;
  let count = 0;
  for (const e of part.edges) {
    if (!isSetBack(ctx, e) || e.ctx.abut >= H) continue;
    const f = frameOf(e, b.groundY), k = Math.max(1, Math.round(e.len / spacing));
    const a = inner[e.i], c = inner[(e.i + 1) % n];
    g.surf('paving', '#8c8880'); g.quad(at(f, 0, 0.04), at(f, e.len, 0.04), [c[0], b.groundY + 0.04, c[1]], [a[0], b.groundY + 0.04, a[1]], [1, 1, 0.7, 0.7]);
    // downstand along the outer edge
    g.surf(B.col); g.box(f, 0, H - 0.5, -0.4, e.len, H, 0, F_FRONT | F_BACK | F_BOTTOM, 0.8);
    const shared = isSetBack(ctx, part.edges[(e.i + 1) % n]);
    for (let i = 0; i <= k && count < 60; i++) {
      if (i === k && shared) continue;
      const s = clamp((i * e.len) / k, w / 2 + 0.1, e.len - w / 2 - 0.1);
      if (R > 1.8) { g.surf(B.col); g.box(f, s - 0.2, H - 0.4, -R, s + 0.2, H, -0.4, F_LEFT | F_RIGHT | F_BOTTOM, 0.6); }
      if (skip && skip.e === e.i && s > skip.s0 && s < skip.s1 && i > 0 && i < k) continue;
      column(L, B, f, s, -w / 2 - 0.1, w, H - 0.5); count++;
    }
  }
}

/** Lobby behind a deep lined vestibule with a projecting portal. */
export function lobby(L: Look, B: Base, fr: Frontage, named = false) {
  const { ctx } = L, g = ctx.g, f = frontageFrame(fr), o = fr.opening, d = fr.doors[0];
  ctx.ownFrontage(fr);
  const slot = lobbySlot(L);
  if (!d) { g.pane(f, slot, o.from, 0, o.to, o.top, 0.02); return; }
  const W = o.to - o.from, D = W > 5 ? clamp(fr.maxDepth * 0.3, 0.6, 2.2) : 0.4;
  const O: Opening = { s0: o.from, s1: o.to, h0: 0, h1: o.top };
  g.surf(B.lining); revealBox(g, f, O, D, { sill: false, head: false, ao: 0.65 });
  g.surf(B.soffit); flatQ(g, f, o.from, o.to, o.top, -D, 0, false, 0.7, 0.9);
  g.surf(B.floor); flatQ(g, f, o.from, o.to, 0.01, -D, 0, true, 0.75, 1);
  // timber battens on the lining
  if (D > 1) closeOnly(ctx, () => {
    g.surf({ ...B.lining, color: shadeHex(B.lining.color!, 0.8) });
    for (let z = -0.25; z > -D + 0.1; z -= 0.3) { trimBox(g, f, o.from, 0, z - 0.08, o.from + 0.08, o.top, z, TV, 0.7); trimBox(g, f, o.to - 0.08, 0, z - 0.08, o.to, o.top, z, TV, 0.7); }
  }, { frontage: fr.id });
  // portal
  const t = W > 5 ? 0.45 : 0.2, out = W > 5 ? 0.5 : 0.15, head = Math.min(ctx.plan.height - (fr.floorY - ctx.b.groundY) - 0.05, o.top + (W > 5 ? 0.7 : 0.3));
  g.surf(B.portal);
  bevelBox(g, f, o.from - t, -0.3, 0, o.from, head, out, { bevel: 0.04, faces: TV });
  bevelBox(g, f, o.to, -0.3, 0, o.to + t, head, out, { bevel: 0.04, faces: TV });
  bevelBox(g, f, o.from, o.top, 0, o.to, head, out, { bevel: 0.04, faces: TH });

  infillGlazing(ctx, fr, f, slot, D);
  g.beginInfill(fr.id, 'glass'); g.surf(B.metal);
  const n = Math.max(2, Math.round(W / 1.6)), a = d.along - d.width / 2, c = d.along + d.width / 2;
  for (let i = 1; i < n; i++) { const s = o.from + (W * i) / n; if (s < a - 0.2 || s > c + 0.2) trimBox(g, f, s - 0.05, 0, -D, s + 0.05, o.top, -D + 0.18, TV); }
  if (o.top > d.height + 0.3) trimBox(g, f, o.from, d.height, -D, o.to, d.height + 0.16, -D + 0.16, TH);
  g.endInfill();
  g.beginInfill(fr.id, 'door'); g.surf(B.metal);
  for (const s of [a, d.along, c]) trimBox(g, f, s - 0.06, 0, -D, s + 0.06, d.height, -D + 0.12, TV);
  for (const s of [d.along - 0.18, d.along + 0.18]) trimBox(g, f, s - 0.02, 0.8, -D + 0.1, s + 0.02, 1.8, -D + 0.16, TV);
  g.endInfill();

  if (D > 1) {
    g.light(WARM, 2.5);
    for (let s = o.from + 1; s < o.to - 0.5; s += 2) flatQ(g, f, s - 0.1, s + 0.1, o.top - 0.02, -D / 2 - 0.1, -D / 2 + 0.1, false);
    // planters flanking the door, clear of the doorway
    if (a - o.from > 1.6) for (const s of [o.from + 0.6, o.to - 0.6]) {
      g.surf(B.plinth); g.box(f, s - 0.35, 0, -D + 0.3, s + 0.35, 0.6, -D + 1, ALL | F_TOP);
      shrub(g, f, s, 0.55, -D + 0.65, 0.45, Math.round(s));
    }
  }
  const name = fr.name || L.p.label || '';
  if (name && !named && head - o.top > 0.4) {
    const sh = head - o.top - 0.16, w = Math.min(W / 2 - 0.2, Math.max(1.5, name.length * sh * 0.36)), m = (o.from + o.to) / 2;
    g.sign(f, m - w, o.top + 0.08, m + w, head - 0.08, out + 0.02, { text: name, face: L.st === 'classic' || L.st === 'luxury' ? 'serif' : 'sans', fg: '#e0d2b0', cutout: true, glow: 1.1 });
  }
}

export interface DropOff { e: Edge; c: number; w: number; y: number; out: number; name: string; drive: boolean }

/** Where the drop-off canopy goes. */
export function dropOffAt(L: Look, fronts: Frontage[]): DropOff | null {
  const { ctx, part } = L, H = ctx.plan.height;
  const fr = fronts.find((q) => q.kind === 'lobby');
  const e = fr ? part.edges[fr.edge] : part.edges.find((q) => q.front);
  if (!e || e.len < 10 || H < 3.4 || e.ctx.abut > 0) return null;
  if (!fr && (ctx.plan.recess < 0.8 || !isSetBack(ctx, e))) return null;
  const alone = fronts.filter((q) => q.edge === e.i).length <= 1;
  const w = fr ? (alone ? Math.min(e.len * 0.4, fr.width / 2 + 1.5) : fr.width / 2) : Math.min(e.len * 0.4, 7);
  const c = clamp(fr ? fr.s + fr.width / 2 : e.len / 2, w, e.len - w);
  const road = e.ctx.road >= 99 ? 8 : e.ctx.road;
  // among shops, or hard against a main road, the canopy cantilevers over the pavement
  const drive = alone && !(e.ctx.roadClass === 4 && road < 6);
  const out = clamp(road - 0.8, 1.2, !drive ? 2.6 : L.st === 'luxury' ? 7 : 5.5);
  return { e, c, w, name: fr?.name || L.p.label || '', y: clamp(H - 0.7, 3.1, 5), out, drive: drive && out > 3 };
}

/** Porte-cochère: a deep canopy with a coffered underside, columns, a kerbed landing and the name on its fascia. */
export function dropOff(L: Look, B: Base, P: DropOff) {
  const { ctx, st } = L, g = ctx.g, f = frameOf(P.e, ctx.b.groundY), { c, w, y, out } = P;
  const back = isSetBack(ctx, P.e) ? -ctx.plan.recess : 0, a = c - w, b = c + w, T = ctx.plan.height < 5 ? 0.5 : 0.7, lip = T / 2;
  g.surf(B.canopy);
  bevelBox(g, f, a, y, out - 0.4, b, y + T, out, { bevel: 0.05, faces: F_FRONT | F_LEFT | F_RIGHT | F_TOP | F_BOTTOM });
  g.box(f, a, y, back, a + 0.4, y + T, out - 0.4, F_LEFT | F_RIGHT | F_TOP | F_BOTTOM);
  g.box(f, b - 0.4, y, back, b, y + T, out - 0.4, F_LEFT | F_RIGHT | F_TOP | F_BOTTOM);
  g.box(f, a, y, out - 0.4, b, y + lip, out - 0.4, F_BACK);
  flatQ(g, f, a + 0.4, b - 0.4, y + T, back, out - 0.4, true, 1, 1);
  g.surf(B.soffit); flatQ(g, f, a + 0.4, b - 0.4, y + lip, back, out - 0.4, false, 0.7, 0.9);
  // coffer ribs
  const n = Math.max(2, Math.round((2 * w) / 2.4)), m = Math.max(1, Math.round((out - back) / 2.6));
  g.surf({ ...B.lining, glow: 0.08 });
  for (let i = 1; i < n; i++) { const s = a + ((2 * w) * i) / n; g.box(f, s - 0.1, y + 0.08, back, s + 0.1, y + lip, out - 0.4, F_LEFT | F_RIGHT | F_BOTTOM, 0.7); }
  for (let j = 1; j < m; j++) { const z = back + ((out - back) * j) / m; g.box(f, a + 0.4, y + 0.1, z - 0.1, b - 0.4, y + lip, z + 0.1, F_FRONT | F_BACK | F_BOTTOM, 0.7); }
  g.light(WARM, 2.5);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const s = a + ((2 * w) * (i + 0.5)) / n, z = back + ((out - back) * (j + 0.5)) / m;
    flatQ(g, f, s - 0.12, s + 0.12, y + lip - 0.02, z - 0.12, z + 0.12, false);
  }
  // fascia band
  g.surf(B.metal); trimBox(g, f, a, y + T - 0.1, out, b, y + T - 0.04, out + 0.04, TH);
  if (P.name) {
    const sw = Math.min(w - 0.5, Math.max(1.5, P.name.length * T * 0.32));
    g.sign(f, c - sw, y + 0.06, c + sw, y + T - 0.12, out + 0.02, { text: P.name, face: st === 'classic' || st === 'luxury' ? 'serif' : 'sans', fg: st === 'modern' || st === 'luxury' ? '#e0d2b0' : '#4a3e30', cutout: true, glow: 0.9 });
  }
  if (P.drive) for (const s of [a + 0.7, b - 0.7]) column(L, B, f, s, out - 0.9, 0.6, y + lip);
  else if (back === 0) { g.surf(B.metal); for (const s of [a + 0.2, b - 0.2]) g.beam(at(f, s, y + 0.05, Math.min(out - 0.3, 1.2)), at(f, s, y - 0.9, 0), 0.05); }
  if (st === 'classic' && ctx.plan.height >= 5) {
    g.surf('clay', '#9c5c4a'); const Q = (s: number, u: number, dd: number) => at(f, c + s * (w + 0.3), y + T + u, dd), mid = (out + back) / 2;
    g.quad(Q(-1, 0, out + 0.3), Q(1, 0, out + 0.3), Q(0.7, 0.9, mid), Q(-0.7, 0.9, mid)); g.quad(Q(1, 0, back), Q(-1, 0, back), Q(-0.7, 0.9, mid), Q(0.7, 0.9, mid));
    g.face3(Q(1, 0, out + 0.3), Q(1, 0, back), Q(0.7, 0.9, mid)); g.face3(Q(-1, 0, back), Q(-1, 0, out + 0.3), Q(-0.7, 0.9, mid));
  }
  // drive and raised landing
  g.surf('paving', '#6e6c68'); flatQ(g, f, a, b, 0.06, back, P.drive ? out + 0.8 : Math.min(out, 0.5), true, 0.75, 1);
  const land = Math.min(1.6, (out - back) * 0.4);
  g.surf(B.floor); g.box(f, a + 0.3, -0.2, back, b - 0.3, 0.15, back + land, TV | F_TOP, 0.8);
  g.surf('paint', '#b8a060'); flatQ(g, f, a + 0.3, b - 0.3, 0.155, back + land - 0.12, back + land - 0.02, true, 1, 1);
  g.spill.push({ pos: at(f, c, y - 0.3, (out + back) / 2), dir: [0, -1, 0], color: '#ffcf9a', intensity: 6, range: 12 });
}

/** Modelled base wall between s0 and s1, in a frame at skirt level. */
export function baseWall(L: Look, B: Base, f: Frame, s0: number, s1: number, base: number, h1: number, sheltered: boolean, budget: { left: number }) {
  const { ctx } = L, g = ctx.g, len = s1 - s0, H = h1 - base;
  const slot = lobbySlot(L);
  const n = Math.max(1, Math.round(len / (sheltered ? 5 : 6))), w = len / n;
  const top = Math.min(H - 0.9, sheltered ? 5.5 : 6);
  const holes: Opening[] = [], kinds: number[] = [];
  const key = Math.round(f.x * 3 + f.z * 7);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, pier = sheltered ? 0.5 : Math.min(0.8, w * 0.18);
    const kind = sheltered ? (i % 4 === 3 ? 2 : 0) : H > 5.5 ? (i % 4 === 3 ? 1 : 0) : Math.floor(hash(L.seed, key, Math.floor(i / 2)) * 3);
    holes.push({ s0: a + pier, s1: a + w - pier, h0: base + (sheltered ? 0.3 : 0.7), h1: base + top }); kinds.push(kind);
  }
  const D = sheltered ? 0.45 : 0.4;
  g.surf(B.stone);
  wallWithHoles(ctx, f, s0, base, s1, h1, holes, 0, (a, c, d, e) => {
    if (e - c > 1.8 && d - a > 2.5 && c > base + 1) { panelWall(ctx, f, a, c, d, e, B.stone, 0, { out: 0.06, budget: 40 }); g.surf(B.stone); }
    else g.rect(f, a, c, d, e, 0, undefined, sheltered ? 0.8 : 0.9, sheltered ? 0.7 : 0.95);
  });
  for (const o of holes) revealBox(g, f, o, D, { ao: 0.6 });
  holes.forEach((o, i) => {
    if (kinds[i] === 0) {
      g.pane(f, slot, o.s0, o.h0, o.s1, o.h1, -D, { seed: key + i * 13 });
      g.surf(B.metal);
      const k = Math.max(1, Math.round((o.s1 - o.s0) / 1.5));
      for (let j = 1; j < k; j++) { const s = o.s0 + ((o.s1 - o.s0) * j) / k; trimBox(g, f, s - 0.04, o.h0, -D, s + 0.04, o.h1, -D + 0.12, TV); }
      trimBox(g, f, o.s0, o.h1 - 0.75, -D, o.s1, o.h1 - 0.67, -D + 0.1, TH);
    } else if (kinds[i] === 1) {
      g.surf('louvre', '#2e3032', 0.5); g.rect(f, o.s0, o.h0, o.s1, o.h1, -D);
      g.surf(B.metal); louvres(g, f, o, -0.12, Math.max(0.3, (o.h1 - o.h0) / 12), 0.14, false, true);
    } else {
      g.surf('louvre', '#3a3632', 0.6); g.rect(f, o.s0, o.h0, o.s1, o.h1, -D);
      g.surf(B.lining); louvres(g, f, o, -0.1, 0.4, 0.2, true, true);
    }
  });
  // plinth and pilasters
  g.surf(B.plinth); trimBox(g, f, s0, base - 0.5, 0, s1, base + 0.3, 0.08, F_FRONT | F_TOP);
  if (!sheltered) {
    g.surf(B.col);
    for (let i = 0; i <= n; i++) { const s = clamp(s0 + i * w, s0 + 0.3, s1 - 0.3); trimBox(g, f, s - 0.3, base, 0, s + 0.3, h1, 0.3, TV, 0.7); }
    g.surf(B.stone); trimBox(g, f, s0, base + top + 0.15, 0, s1, base + top + 0.4, 0.35, TH, 0.6);
  }
  budget.left -= n * 70;
}

/** Stone trough with a coping and separate shrubs. */
export function trough(L: Look, B: Base, f: Frame, s0: number, s1: number, d: number, i: number) {
  const g = L.ctx.g; if (s1 - s0 < 1) return;
  g.surf(B.stone); g.box(f, s0, -0.3, d - 0.8, s1, 0.55, d, TV | F_TOP);
  g.surf(B.plinth); trimBox(g, f, s0 - 0.04, 0.55, d - 0.84, s1 + 0.04, 0.63, d + 0.04, TV | TH);
  const n = Math.max(1, Math.min(7, Math.round((s1 - s0) / 1.5)));
  for (let k = 0; k < n; k++) shrub(g, f, s0 + ((s1 - s0) * (k + 0.5)) / n, 0.55, d - 0.4, 0.6 + 0.15 * hash(i, k), i + k);
}

/** Open car-park decks: deep slots behind upstands and piers, or a fin screen. */
export function decks(L: Look, B: Base, f: Frame, slot: number, lo: number, H: number, screened: boolean, budget: { left: number }) {
  const g = L.ctx.g, { p } = L, len = f.len, fh = 3.2, D = 1.6;
  const n = Math.max(1, Math.floor((H - lo) / fh)), y0 = H - n * fh;
  const k = Math.max(1, Math.round(len / 8)), w = len / k;
  const wall: Surf = { mat: 'concrete', color: screened ? mixHex(p.accent, '#8a8884', 0.5) : mixHex(p.wall, p.trim, 0.4) };
  if (y0 - lo >= 1.1) bandRect(L.ctx, p, f, 0, lo, len, y0, wall, true);
  else { g.surf(wall); g.rect(f, 0, lo, len, y0); }
  for (let i = 0; i < n; i++) {
    const h = y0 + i * fh, sill = h + 1.1, head = h + fh - 0.45;
    g.surf(wall);
    g.rect(f, 0, h, len, sill, 0.15, undefined, 0.9, 1); g.rect(f, 0, head, len, h + fh, 0.15);
    flatQ(g, f, 0, len, sill, -D, 0.15, true, 0.4, 1); flatQ(g, f, 0, len, head, -D, 0.15, false, 0.35, 0.8);
    flatQ(g, f, 0, len, h, 0, 0.15, false, 0.7, 0.8);
    sideQ(g, f, 0, sill, head, -D, 0.15, 1, 0.4); sideQ(g, f, len, sill, head, -D, 0.15, -1, 0.4);
    g.facade(slot); g.rect(f, 0, sill, len, head, -D, [0, -y0, (k * 8) / len], 0.7, 0.5);
    if (!screened && L.green > 0.25 && i % 2) {
      g.surf('foliage', i % 4 === 1 ? '#4a5e36' : '#566a3c');
      g.quad(at(f, 0.4, sill, 0.2), at(f, len - 0.4, sill, 0.2), at(f, len - 0.4, sill + 0.45, -0.1), at(f, 0.4, sill + 0.45, -0.1), [0.6, 0.6, 1, 1]);
    }
  }
  g.surf(wall);
  for (let i = 0; i <= k; i++) { const s = clamp(i * w, 0.35, len - 0.35); trimBox(g, f, s - 0.35, y0, -D, s + 0.35, H, 0.4, TV, 0.4); }
  sideQ(g, f, 0, y0, H, 0, 0.15, -1); sideQ(g, f, len, y0, H, 0, 0.15, 1);
  flatQ(g, f, 0, len, H, 0, 0.15, true);
  budget.left -= n * 16 + k * 6;
  if (screened) {
    const fin: Surf = L.st === 'luxury' ? { mat: 'metal', color: mixHex(p.frame, p.trim, 0.5), scan: 'aluminium' } : { ...B.lining };
    g.surf(fin);
    const m = Math.min(60, Math.floor(len / 0.9), Math.floor(Math.max(0, budget.left) / 12));
    for (let i = 1; i < m; i++) { const s = (i * len) / m; trimBox(g, f, s - 0.06, y0, 0.2, s + 0.06, H, 0.65, TV, 0.6); }
    budget.left -= m * 6;
  }
}
