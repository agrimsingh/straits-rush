import { roofMaterial } from '../../core/facade';
import { clamp, distToRing, mixHex, obbCorners, obbPoint, pointInPoly, safeInset, shadeHex } from '../../core/geom';
import { pitchedRoof, roofCap } from '../../core/shapes';
import type { Surf } from '../../core/sink';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { OBB, Part, Vec2, Vec3 } from '../../core/types';
import { FOLIAGE, hash, num, str } from './common';
import type { Look } from './common';
import { TOWER_CROWNS, towerCrown } from './tower';
import { panelRing, panelWall, ventRect } from './walls';

/** Tall contemporary towers draw one crown at every LOD. */
export const sharedCrown = (L: { p: Look['p']; st: string; part: Part; skin: string }, kind: string) =>
  TOWER_CROWNS.includes(kind) || (kind === 'frame' && !L.part.holes.length && L.part.top > 80 && (L.st === 'luxury' || num(L.p, 'setback', 0) > 0 || L.skin !== 'stack'));

const V = (q: Vec2, y: number): Vec3 => [q[0], y, q[1]];

/** Crown kind and height for a part. */
export function crownOf(part: Part, avail: number): { kind: string; rh: number } {
  const p = part.p, c = str(p, 'crown', 'auto'), rl = p.roofline;
  const cap = (v: number) => Math.min(v, avail * 0.3, part.top > 150 ? 24 : 16);
  if (part.covered.length || avail < 6 || c === 'none') return { kind: 'flat', rh: 0 };
  if (c === 'tiled') return { kind: 'tiled', rh: cap(p.roofH || clamp(part.obb.hv * 0.45, 2.2, 5.5)) };
  const odd = /slanted|stepped|curved|spire|dome|sawtooth/.test(rl);
  if (!odd && /^(frame|pergola|stepped|lantern|blade|lattice)$/.test(c)) return part.obb.hv < 4 ? { kind: 'flat', rh: 0 } : { kind: c, rh: cap(p.roofH || 4.5) };
  switch (rl) {
    case 'flat': case 'parapet': case 'pediment': return { kind: 'flat', rh: 0 };
    case 'hip': case 'gable': case 'mansard': case 'pyramidal': return { kind: 'tiled', rh: cap(clamp(p.roofH ? Math.max(p.roofH, Math.min(part.obb.hv * 0.42, 7)) : part.obb.hv * 0.5, 1.6, Math.max(3, Math.min(9, part.obb.hv * 0.6)))) };
    case 'crown': return { kind: 'frame', rh: cap(p.roofH || 5) };
    case 'slanted': return { kind: part.top > 50 && !part.holes.length ? 'slanted' : 'generic', rh: cap(p.roofH || 6) };
    default: return { kind: 'generic', rh: cap(p.roofH || 6) };
  }
}

function deck(L: Look, y: number, kind?: typeof L.p.top, blocked: Vec2[][] = [], dress = true) {
  const { g } = L.ctx, { part, p } = L;
  const odd = p.roofMat === 'clay' || p.roofMat === 'green' || p.roofMat === 'glass';
  g.surf(odd ? 'membrane' : roofMaterial(p.roofMat), shadeHex(p.roofMat === 'clay' ? '#85827b' : p.roof, 0.85));
  g.cap(part.poly, y, part.holes);
  if (dress && p.top !== 'none' && L.lod < 2) L.ctx.addRoof({ poly: part.poly, holes: part.holes, y, parapet: 1, part, blocked: [...part.covered, ...blocked], kind: p.top === 'auto' ? kind : p.top });
}

function parapet(L: Look, y: number, h = 1.1) {
  const { g } = L.ctx, { part, p } = L;
  if (L.lod && part.poly.length > 24) return;
  g.surf(L.trimM, L.st === 'lowrise' ? p.wall : p.trim);
  g.sweep(part.poly, y, L.lod ? [[0, 0], [0, h]] : [[0.06, 0], [0.06, h], [-0.3, h], [-0.3, 0]]);
  if (!L.lod) for (const r of part.holes) g.sweep(r, y, [[0, 0], [0, h], [-0.3, h], [-0.3, 0]]);
}

/** Largest clear oriented rectangle on the deck, or null. */
export function freeBox(part: Part, hu: number, hv: number, blocked: Vec2[][], margin = 1.2, salt = 0): OBB | null {
  const o = part.obb, tries = 24;
  const order = Array.from({ length: tries }, (_, i) => i).sort((a, b) => hash(salt, a) - hash(salt, b));
  for (const sc of [1, 0.7, 0.5]) {
    const a = Math.min(hu * sc, o.hu - margin), b = Math.min(hv * sc, o.hv - margin);
    if (a < 1.5 || b < 1.2) return null;
    for (const t of order) {
      const u = ((t % 6) / 5 - 0.5) * 1.7 * (o.hu - a), v = (Math.floor(t / 6) / 3 - 0.5) * 1.6 * (o.hv - b);
      const B: OBB = { c: obbPoint(o, u, v), u: o.u, v: o.v, hu: a, hv: b };
      const C = obbCorners(B, margin);
      if (!C.every((c) => pointInPoly(c[0], c[1], part.poly, part.holes))) continue;
      if (blocked.some((r) => C.some((c) => pointInPoly(c[0], c[1], r)) || pointInPoly(B.c[0], B.c[1], r) || r.some((c) => { const du = (c[0] - B.c[0]) * B.u[0] + (c[1] - B.c[1]) * B.u[1], dv = (c[0] - B.c[0]) * B.v[0] + (c[1] - B.c[1]) * B.v[1]; return Math.abs(du) < a + margin && Math.abs(dv) < b + margin; }))) continue;
      if (part.holes.some((r) => r.some((c) => pointInPoly(c[0], c[1], C)))) continue;
      return B;
    }
  }
  return null;
}

function pool(L: Look, y: number, B: OBB) {
  const g = L.ctx.g;
  g.surf('timber', '#8a7258'); g.prism(obbCorners(B, 1.2), y, y + 0.12);
  g.surf('stone', '#b9b5ab'); g.prism(obbCorners(B, 0.35), y, y + 0.2);
  g.surf('water', '#4f9aa8'); g.cap(obbCorners(B), y + 0.24);
  if (!L.lod) for (let i = 0; i < 4; i++) {
    const c = obbPoint(B, -B.hu * 0.7 + (i * B.hu * 1.4) / 3, B.hv + 0.8);
    g.surf('fabric', '#cfcabd'); g.block(c[0], y + 0.12, c[1], 0.7, 0.3, 0.8, B.u[0], B.u[1]);
  }
}

function shrub(L: Look, x: number, y: number, z: number, s: number, i: number) {
  const g = L.ctx.g;
  g.surf('foliage', FOLIAGE[i % 4]); g.blob(x, y + s * 0.6, z, s, s * 0.75, s, 6, 0.25, i + 1, true);
}
function tree(L: Look, x: number, y: number, z: number, s: number, i: number) {
  const g = L.ctx.g;
  if (!L.lod) { g.surf('timber', '#5a4a3c'); g.cyl(x, y, z, 0.14 * s * 0.6, s * 1.3, 5, 0.1, false); }
  g.surf('foliage', FOLIAGE[i % 4]); g.blob(x, y + s * 1.5, z, s, s * 0.8, s, L.lod ? 5 : 7, 0.3, i + 3);
}

/** Landscaped deck with a pool, for podiums. */
export function gardenDeck(L: Look, y: number) {
  const { g } = L.ctx, { part, p } = L;
  deck(L, y, undefined, [], false);
  parapet(L, y);
  if (p.top === 'none') return;
  const blocked: Vec2[][] = [...part.covered];
  const wantPool = p.top === 'auto' || p.top === 'pool';
  let did = false;
  if (wantPool && part.area > 500) {
    const B = freeBox(part, clamp(part.obb.hu * 0.4, 6, 14), clamp(part.obb.hv * 0.25, 2.5, 4.5), blocked, 1.6, L.seed);
    if (B && B.hu > 4) { pool(L, y, B); blocked.push(obbCorners(B, 1.5)); did = true; }
  }
  // perimeter planting
  if (L.green > 0.1 && (!L.lod || part.poly.length < 24)) {
    const inner = safeInset(part.poly, 1.4);
    g.surf('foliage', FOLIAGE[1]); g.loft(safeInset(part.poly, 0.3), y + 1.25, inner, y + 0.5);
  }
  const n = Math.min(L.lod ? (L.left() < 300 ? 0 : 3) : 20, Math.floor((part.area / 110) * (0.5 + L.green)));
  for (let i = 0, k = 0; i < n * 2 && k < n; i++) {
    const c = obbPoint(part.obb, (hash(L.seed, i, 1) * 2 - 1) * part.obb.hu * 0.95, (hash(L.seed, i, 2) * 2 - 1) * part.obb.hv * 0.95);
    if (!pointInPoly(c[0], c[1], part.poly, part.holes) || distToRing(c[0], c[1], part.poly) < 2) continue;
    if (blocked.some((r) => pointInPoly(c[0], c[1], r) || distToRing(c[0], c[1], r) < 2.5)) continue;
    if (k % 2 === 1 && distToRing(c[0], c[1], part.poly) > 4.5 && !blocked.some((r) => distToRing(c[0], c[1], r) < 4.5)) { g.surf('grass', '#5f7040'); g.prism(obbCorners({ c, u: part.obb.u, v: part.obb.v, hu: 3, hv: 2.5 }), y, y + 0.25); if (!L.lod) shrub(L, c[0], y + 0.25, c[1], 1.3, i); }
    else tree(L, c[0], y, c[1], 1.6 + hash(L.seed, i, 3) * 0.8, i);
    k++; did = true;
  }
  if (!did || (p.top !== 'auto' && p.top !== 'pool' && p.top !== 'garden')) L.ctx.addRoof({ poly: part.poly, holes: part.holes, y, parapet: 1, part, blocked, kind: p.top === 'auto' ? 'garden' : p.top });
}

function tiled(L: Look, y: number, rh: number) {
  const { g } = L.ctx, { part, p } = L, o = part.obb;
  const roof: Surf = { mat: p.roofMat === 'membrane' || p.roofMat === 'gravel' || p.roofMat === 'green' || p.roofMat === 'metal' && p.roofline === 'crown' ? 'clay' : roofMaterial(p.roofMat), color: p.roof === '#7d7b76' ? '#a05e48' : p.roof };
  const wall: Surf = { mat: L.wallM, color: p.wall };
  const fill = part.area / (4 * o.hu * o.hv), eave = L.lod ? 0.4 : L.st === 'lowrise' ? 0.5 : 0.9;
  if (fill > 0.93 && !part.holes.length) {
    const shared = part.edges.some((e) => e.ctx.abut > 3);
    pitchedRoof(L.ctx, o, y, rh, p.roofline !== 'gable', roof, wall, shared ? 0.1 : eave);
    if (!L.lod) { g.surf(roof.mat!, shadeHex(roof.color!, 0.8)); const r = Math.max(0, o.hu - o.hv); if (p.roofline !== 'gable' && r > 0.2) g.beam(V(obbPoint(o, -r, 0), y + rh + 0.05), V(obbPoint(o, r, 0), y + rh + 0.05), 0.14); }
    if (L.st === 'classic' && part.area > 450) cupola(L, { ...o, hu: Math.min(5, o.hv * 0.5), hv: Math.min(5, o.hv * 0.5) }, y + rh * 0.45, rh * 0.5, roof);
    return;
  }
  if (part.holes.length) {
    deck(L, y, 'auto');
    g.surf(roof); g.sweep(part.poly, y, [[eave * 0.5, -0.2], [-3.5, rh * 0.7], [-7, 0]]);
    if (!L.lod) for (const h of part.holes) g.sweep(h, y, [[0.3, -0.2], [-3, rh * 0.6], [-6, 0]]);
    return;
  }
  // Articulated plans: one hip cap over the main mass, steep tiled flanks around it, lesser caps on the wings.
  const k = Math.min(0.95, fill + 0.15), used: Vec2[][] = [];
  let M: OBB | null = null;
  if (fill > 0.6 && pointInPoly(o.c[0], o.c[1], part.poly)) M = { ...o, hu: o.hu * k * 0.95, hv: o.hv * k * 0.95 };
  else M = freeBox(part, o.hu * 0.65, o.hv * 0.85, [], -1.5, L.seed);
  deck(L, y, 'auto', [], !M && !L.lod && part.area > 600);
  const d = clamp(o.hv * 0.45, 1.5, part.poly.length > 16 ? 3.5 : 5), h = Math.min(rh, d * 0.75);
  const mid = safeInset(part.poly, d), out = L.lod ? part.poly : safeInset(part.poly, -eave * 0.6);
  g.surf(roof); g.loft(out, y - 0.1, mid, y + h);
  if (M || (L.lod && part.poly.length > 20)) g.cap(mid, y + h); else g.loft(mid, y + h, safeInset(part.poly, d * 1.8), y);
  if (!L.lod) { g.surf({ mat: L.trimM, color: p.trim, ao: 0.7 }); g.loft(part.poly, y - 0.4, out, y - 0.1); }
  if (!M) return;
  if (M.hv > M.hu) M = { c: M.c, u: M.v, v: M.u, hu: M.hv, hv: M.hu };
  pitchedRoof(L.ctx, M, y + 0.2, rh, true, roof, wall, eave * 0.7);
  used.push(obbCorners(M));
  if (fill <= 0.6 && !L.lod) for (let i = 0; i < 2; i++) {
    const W = freeBox(part, o.hu * 0.4, o.hv * 0.6, used, -1, L.seed + i);
    if (W) { used.push(obbCorners(W)); pitchedRoof(L.ctx, W, y + 0.2, Math.min(rh, W.hv * 0.7), true, roof, wall, 0.3); }
  }
  if (part.area > 400 && L.st === 'classic') { const c = clamp(M.hv * 0.4, 2, 4.5); cupola(L, { ...M, hu: c, hv: c }, y + rh * 0.6, rh * 0.35, roof); }
}
function cupola(L: Look, B: OBB, y: number, h: number, roof: Surf) {
  const g = L.ctx.g, c = obbCorners(B);
  if (L.lod) { g.facade(L.S.win); g.walls(c, y - 1, y + h, L.bay, 1, 1, y + h - L.fh * 0.95); }
  else { g.facade(L.S.win); g.walls(c, y - 1.5, y + h, L.bay, 0.8, 1, y + h - L.fh * 0.95); }
  pitchedRoof(L.ctx, B, y + h, B.hv * 0.8, true, roof, roof, L.lod ? 0.3 : 0.7);
}

function coreBox(L: Look, y: number, rh: number): Vec2[][] {
  const { g } = L.ctx, { part, p } = L;
  if (L.lod && L.left() < 150) return [];
  const B = freeBox(part, Math.min(7, part.obb.hu * 0.4), Math.min(4.5, part.obb.hv * 0.4), [], 2, L.seed);
  if (!B) return [];
  const c = obbCorners(B);
  g.surf('louvre', mixHex(p.frame, '#8a8c8c', 0.5)); g.walls(c, y, y + rh * 0.7);
  g.surf('concrete', '#8a8884'); g.cap(c, y + rh * 0.7);
  return [c];
}
const frames = (ring: Vec2[], y: number): Frame[] => ring.map((a, i) => frameBetween(a, ring[(i + 1) % ring.length], y));

function frameCrown(L: Look, y: number, rh: number) {
  const { g } = L.ctx, { part, p } = L;
  deck(L, y, 'tanks', coreBox(L, y, rh), part.area > 500);
  parapet(L, y, 1.1);
  const o = part.obb, lux = L.st === 'luxury';
  const t = clamp(rh * 0.12, 0.45, 1.0), bh = clamp(rh * 0.16, 0.6, 1.6);
  const fill = part.area / (4 * o.hu * o.hv);
  // Whole-perimeter frame when the plan is simple, else a rectangular portal over part of the deck.
  let ring: Vec2[] = part.poly;
  if (part.poly.length > (L.lod ? 6 : 8) || part.holes.length) {
    const B = fill > 0.7 ? freeBox(part, o.hu * 0.8, o.hv * 0.85, [], 0, L.seed) ?? freeBox(part, o.hu * 0.6, o.hv * 0.6, [], 0.3, L.seed) : freeBox(part, o.hu * 0.65, o.hv * 0.7, [], 0.3, L.seed);
    if (B) ring = obbCorners(B); else if (L.lod) return;
  }
  const lit = p.glowMode === 'crown' || p.glowMode === 'soffit' || (p.glowMode !== 'none' && lux);
  const mat = lux ? 'metal' : L.trimM, col = lux ? mixHex(p.trim, '#c8c8c4', 0.3) : p.trim;
  const surf = () => g.surf({ mat, color: col, glow: p.glowMode === 'crown' ? 0.25 : 0 });
  surf();
  for (const f of frames(ring, y - 0.2)) {
    const k = clamp(Math.round(f.len / (lux ? 7 : 9)), 1, 8);
    g.box(f, 0, rh - bh, -t, f.len, rh, 0, L.lod ? F_FRONT | F_BACK : F_FRONT | F_BACK | F_TOP | F_BOTTOM, 1);
    for (let i = 0; i < k; i++) {
      const s = (i * f.len) / k;
      if (!L.lod || i === 0 || (lux && L.left() > 150)) g.box(f, s, 0, -t, s + t, rh - bh, 0, L.lod ? F_FRONT | F_LEFT : F_FRONT | F_BACK | F_LEFT | F_RIGHT, 1);
    }
  }
  if (lit) { g.light(p.glow, lux ? 1.3 : 0.8); g.sweep(ring, y + rh - bh - 0.3, [[0.08, 0], [0.08, 0.22]]); }
  // cross beams
  if (!L.lod && ring.length === 4) {
    const F = frames(ring, y - 0.2), i = F[0].len >= F[1].len ? 0 : 1, f = F[i], span = F[(i + 1) % 4].len;
    const k = Math.min(lux ? 10 : 4, Math.floor(f.len / (lux ? 4 : 7)));
    surf();
    for (let j = 1; j < k; j++) { const s = (j * f.len) / k; g.box(f, s - t * 0.35, rh - bh * 0.8, -span + t, s + t * 0.35, rh - 0.05, -t, F_LEFT | F_RIGHT | F_TOP | F_BOTTOM, 1); }
  }
}

function pergola(L: Look, y: number, rh: number) {
  const { g } = L.ctx, { part, p } = L, o = part.obb;
  const B = freeBox(part, o.hu * 0.7, o.hv * 0.7, [], 0.8, L.seed);
  if (!B) return frameCrown(L, y, rh);
  deck(L, y, 'auto', [], false);
  parapet(L, y);
  const c = obbCorners(B, 0.8), inner = obbCorners(B);
  const col = L.st === 'modern' ? mixHex(p.accent, '#3c3e40', 0.4) : p.trim;
  inner.forEach((q) => { const m = [q[0] + (B.c[0] - q[0]) * 0.08, q[1] + (B.c[1] - q[1]) * 0.08]; g.surf('metal', col); g.block(m[0], y, m[1], 0.5, rh - 0.4, 0.5, B.u[0], B.u[1], F_FRONT | F_BACK | F_LEFT | F_RIGHT); });
  g.surf('metal', col); g.walls(c, y + rh - 0.6, y + rh);
  g.surf({ mat: 'metal', color: col, ao: 0.7, glow: p.glowMode !== 'none' ? 0.15 : 0 }); g.cap(c, y + rh - 0.6, [], true);
  g.surf('louvre', shadeHex(col, 0.95)); g.cap(c, y + rh);
  g.facade(L.S.door); const club = obbCorners({ ...B, hu: B.hu * 0.6, hv: B.hv * 0.55 }); g.walls(club, y, y + Math.min(3.4, rh - 0.8), L.bay);
  g.surf('membrane', '#7a7874'); g.cap(club, y + Math.min(3.4, rh - 0.8));
  if (p.glowMode === 'crown' || p.glowMode === 'soffit') { g.light(p.glow, 0.8); g.sweep(c, y + rh - 0.7, [[0.08, 0], [0.08, 0.2]]); }
  if (!L.lod) { g.surf('foliage', FOLIAGE[0]); for (const f of frames(inner, y)) if (f.len > 4) g.box(f, 1, 0, -1.2, f.len * 0.6, 0.9, -0.6); }
}

export function buildRoof(L: Look, y: number, kind: string, rh: number) {
  const { part, p } = L, g = L.ctx.g;
  if (sharedCrown(L, kind)) return towerCrown(L, kind, part.poly, y, rh, L.lod ? 260 : 900);
  if (kind === 'tiled') return tiled(L, y, rh);
  if (kind === 'frame') return frameCrown(L, y, rh);
  if (kind === 'pergola') return pergola(L, y, rh);
  if (kind === 'generic') {
    roofCap(L.ctx, part, y, rh, L.S.win);
    if (p.glowMode === 'crown') { g.light(p.glow, 1.8); g.sweep(part.poly, y - 0.5, [[0.1, 0], [0.1, 0.35]]); }
    return;
  }
  if (L.lod && L.left() < 80) return deck(L, y, 'auto', [], false);
  if (part.covered.length || p.top === 'pool' || (L.st === 'modern' && p.top === 'auto' && part.top < 70 && part.area > 400 && L.green > 0.6)) return gardenDeck(L, y);
  if (L.st === 'lowrise' && part.area < 260) {
    deck(L, y, p.top, [], p.top !== 'auto');
    parapet(L, y, 0.9);
    if (p.top === 'auto' && part.obb.hv > 2.2) {
      const o = part.obb, c = obbPoint(o, o.hu * (hash(L.seed, part.index, L.ctx.b.seed) < 0.5 ? -0.4 : 0.4), 0);
      if (pointInPoly(c[0], c[1], part.poly)) { const r = obbCorners({ ...o, c, hu: 1.5, hv: Math.min(3, o.hv * 1.2) / 2 }); panelRing(L.ctx, p, r, y, y + 2.6, { mat: L.wallM, color: p.wall }, { budget: 60, trim: p.trim }); g.surf(L.wallM, p.wall); g.cap(r, y + 2.6); }
    }
    return;
  }
  deck(L, y);
  parapet(L, y, p.roofline === 'flat' ? 0.6 : 1.1);
  if (L.st === 'classic' && !L.lod) { g.surf('plaster', p.trim); g.sweep(part.poly, y - 0.6, [[0, 0], [0.45, 0.2], [0.45, 0.6], [0, 0.6]]); }
  // stepped 1990s pediment over the main face
  const e = part.edges.find((q) => q.front);
  if (L.st === 'classic' && e && e.len > 8) {
    const f = frameOf(e, y), w = Math.min(6, e.len * 0.3), c = e.len / 2;
    g.surf(L.wallM, p.wall); g.box(f, c - w, 0, -0.6, c + w, 2.8, 0.02, F_LEFT | F_RIGHT | F_TOP, 1);
    const bk = frameBetween([f.x + f.tx * (c + w) - f.nx * 0.6, f.z + f.tz * (c + w) - f.nz * 0.6], [f.x + f.tx * (c - w) - f.nx * 0.6, f.z + f.tz * (c - w) - f.nz * 0.6], y);
    ventRect(L.ctx, p, bk, 0, 0, bk.len, 2.8, p.wall);
    if (L.rich) panelWall(L.ctx, f, c - w, 0, c + w, 2.8, { mat: L.wallM, color: p.wall }, 0.02, { trim: p.trim, budget: 80 });
    else ventRect(L.ctx, p, f, c - w, 0, c + w, 2.8, p.wall, 0.02);
    g.surf('plaster', p.trim); g.box(f, c - w - 0.2, 2.8, -0.8, c + w + 0.2, 3.2, 0.25, 63, 1);
  }
}
