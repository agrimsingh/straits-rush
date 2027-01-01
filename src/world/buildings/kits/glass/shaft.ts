// Tower shaft: tenant zones, louvre floors, sky terraces and relief.
import { Rng, clamp, mixHex, pointInPoly, rayRing, shadeHex } from '../../core/geom';
import { altFace, articulate, stroke, led, podiumFace, ribs, showFaces, solidSurf } from './form';
import { signed } from './signs';
import { baseTop, channels, drawChannel, drawFrames, drawSkin, drawVolumes, volumes } from './massing';
import { podiumNear, podiumSpec } from './podium';
import { featureSkin } from './observed';
import { SKIN_DEPTH, skin, skinSpec } from './skins';
import { ownsSkin, trackPodium, trackPodiumSpec } from './trackside';
import { midDetail, recessDetail, shaftDetail } from './detail';
import { patchesFor } from './finish';
import type { Channel } from './massing';
import { nearRelief, post, rail } from './relief';
import { F_ALL, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import { wallWithHoles } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import type { Edge, Vec2 } from '../../core/types';
import { GREEN, SHELL, SLAB, fwall, left, num, shrub } from './common';
import type { T } from './common';

interface Band { y0: number; y1: number; slot: number; plant: boolean }
/** open 0: both ends closed; -1 / 1: wraps round the corner at the start / end of the edge */
interface Notch extends Opening { e: number; depth: number; open: number; lens?: [number, number]; channel?: boolean }

const smooth = (e: Edge, bay: number) => (e.curved && e.len < bay * 2) || e.len < bay * 1.5;

/** Horizontal zoning shared by all parts of a building and by every LOD. */
export function bands(t: T, y0: number, y1: number): Band[] {
  const { b } = t.ctx, fl = t.floor, out: Band[] = [];
  const nPlant = t.podium ? 0 : Math.round(num(t.p, 'plant', 0, 3));
  const total = Math.floor((b.groundY + b.h - t.v0) / fl);
  const plants = new Set<number>(), r = new Rng(t.seed + 101);
  if (nPlant >= 1 && total > 8) plants.add(0);
  if (nPlant >= 2 && total > 20) plants.add(Math.round(total * r.range(0.42, 0.55)));
  if (nPlant >= 3 && total > 30) plants.add(Math.round(total * r.range(0.68, 0.75)));
  const belt = t.form.belt;
  if (belt) for (let k = 0; k < belt[1]; k++) plants.add(Math.round(total * belt[0]) + k);
  const plinth = t.form.plinth, cut = plinth ? b.groundY + plinth[0] : -1e9, ps = plinth && y0 < cut ? t.spec(plinth[1]) : -1;
  // tenant blocks of several floors, fewer of them at a distance
  const block = t.lod > 1 ? Math.max(8, Math.ceil(total / 3)) : t.lod ? Math.max(10, Math.ceil(total / 3)) : 8, shift = t.seed % 5;
  const i0 = Math.floor((y0 - t.v0) / fl + 1e-3), i1 = Math.ceil((y1 - t.v0) / fl - 1e-3);
  let cur: Band | null = null;
  for (let i = i0; i < i1; i++) {
    const a = Math.max(y0, t.v0 + i * fl), c = Math.min(y1, t.v0 + (i + 1) * fl); if (c - a < 1e-3) continue;
    const low = ps >= 0 && a < cut - fl * 0.5, plant = !low && plants.has(i) && c - a > fl * 0.6, u = (a - y0) / (y1 - y0), dim = t.form.dim;
    const slot = plant ? -1 : low ? ps : dim && u >= dim[0] && u < dim[1] ? t.dark : Math.floor((i + shift) / block) % 2 ? t.alt : t.main;
    if (cur && !plant && !cur.plant && cur.slot === slot) cur.y1 = c; else { cur = { y0: a, y1: c, slot, plant }; out.push(cur); }
  }
  if (out.length) { out[0].y0 = y0; out[out.length - 1].y1 = y1; } else out.push({ y0, y1, slot: t.main, plant: false });
  return out;
}

function notches(t: T, y0: number, y1: number, bs: Band[]): Notch[] {
  const count = Math.round(num(t.p, 'terrace', 0, 4)), out: Notch[] = [], kind = t.form.notch;
  if (!count || !(t.hero || (t.rich && y1 - y0 > 70)) || t.part.holes.length || y1 - y0 < t.floor * 12 || t.part.obb.hv < 10) return out;
  const all = t.part.edges, ok = (e: Edge) => e.len >= 16 && e.ctx.abut < 20;
  const next = (e: Edge) => all[(e.i + 1) % all.length], turn = (e: Edge) => e.t[0] * next(e).n[0] + e.t[1] * next(e).n[1];
  const ok2 = (e: Edge) => (t.rich ? e.len >= 16 && e.ctx.abut < y0 - t.ctx.b.groundY + (t.ch ? 40 : 20) : ok(e));
  const es = t.rich ? showFaces(t, 4).filter(ok2) : all.filter(ok).sort((a, c) => c.rank * c.len - a.rank * a.len).slice(0, 4);
  const corners = (t.style === 'sky-garden' && !kind) || kind === 'corner' ? all.filter((e) => ok(e) && ok(next(e)) && turn(e) > 0.94) : [];
  if (!es.length) return out;
  if (kind === 'leaf') return leafGroups(t, es, y0, y1, count);
  const r = new Rng(t.seed + 7), hF = kind === 'low' ? 2 : r.int(3, 4), span = y1 - y0;
  const order = (corners.length ? corners : es).map((e, i) => [t.rich && !corners.length ? i : r.next() + (e.front ? -0.4 : 0), e] as const).sort((a, c) => a[0] - c[0]).map((q) => q[1]);
  const i0 = Math.ceil((y0 - t.v0) / t.floor), P = (e: Edge, s: number, d: number): Vec2 => [e.a[0] + e.t[0] * s - e.n[0] * d, e.a[1] + e.t[1] * s - e.n[1] * d];
  for (let k = 0; k < count; k++) {
    const e = order[(kind === 'low' ? 0 : k) % order.length], bw = e.len / Math.max(1, Math.round(e.len / t.p.bay)), nb = Math.round(e.len / bw);
    let i = kind === 'low' ? i0 + 1 : kind === 'high' ? Math.floor((y1 - t.v0) / t.floor) - hF - 1 : i0 + Math.round(((k + 0.35 + r.range(0, 0.3)) / count) * ((y1 - (t.v0 + i0 * t.floor)) / t.floor - hF - 2));
    i = Math.max(i0 + 1, t.ch ? Math.ceil((t.ctx.b.groundY + e.ctx.abut - t.v0) / t.floor) + 1 : 0, i);
    for (let tries = 0; tries < 6 && bs.some((q) => q.plant && q.y1 > t.v0 + i * t.floor && q.y0 < t.v0 + (i + hF) * t.floor); tries++) i++;
    const h0 = t.v0 + i * t.floor, h1 = h0 + hF * t.floor;
    if (h1 > y1 - t.floor - (t.rich && signed(t) ? 10 : 0) || (count > 1 && span < 60 && k > 1) || out.some((o) => o.e === e.i && o.h0 < h1 && o.h1 > h0) || (!t.rich && out.some((o) => o.h0 < h1 && o.h1 > h0))) continue;
    if (corners.length) {
      const n = next(e), depth = clamp(Math.min(e.len, n.len) * 0.4, 7, 12);
      const wa = Math.min(e.len - 3, depth + clamp(e.len * 0.2, 3, 8)), q = P(e, e.len - wa - 1, depth + 1);
      if (!pointInPoly(q[0], q[1], t.part.poly) || depth / turn(e) > n.len - 2) continue;
      out.push({ e: e.i, s0: e.len - wa, s1: e.len, h0, h1, depth, open: 1 }, { e: n.i, s0: 0, s1: depth / turn(e), h0, h1, depth: wa, open: -1 });
      continue;
    }
    const wB = clamp(Math.round(nb * (kind === 'low' ? 0.45 : kind === 'high' ? 0.8 : kind === 'slot' ? 0.65 : r.range(0.35, 0.55))), 1, Math.max(1, nb - 2)), pos = [0, 1, 2, 0][k] ?? r.int(0, 2);
    // terraces stay one bay inside the corners so neighbouring faces remain closed
    const st = [1, nb - 1 - wB, Math.floor((nb - wB) / 2)][pos], s0 = st * bw, s1 = (st + wB) * bw;
    if (s1 - s0 < 7 || nb < 3) continue;
    let free = Infinity;
    for (const s of [s0 + 0.5, (s0 + s1) / 2, s1 - 0.5]) { const q = P(e, s, 0.05); free = Math.min(free, rayRing(q[0], q[1], -e.n[0], -e.n[1], t.part.poly)); }
    const depth = Math.min(clamp(free * 0.22, t.rich ? 7 : 5, 11), free * 0.35);
    if (!(depth >= 3) || ![s0, s1].every((s) => { const q = P(e, s, depth + 0.5); return pointInPoly(q[0], q[1], t.part.poly); })) continue;
    out.push({ e: e.i, s0, s1, h0, h1, depth, open: 0 });
  }
  return out;
}

/** An upper corner cut away, leaving a planted shoulder that changes the outline. */
function bite(t: T, y0: number, y1: number): Notch[] {
  const all = t.part.edges, fl = t.floor;
  if (!t.hero || t.part.holes.length || y1 - y0 < fl * 10 || t.part.obb.hv < 8 || signed(t)) return [];
  for (const e of showFaces(t, 4)) {
    const n = all[(e.i + 1) % all.length], turn = e.t[0] * n.n[0] + e.t[1] * n.n[1];
    if (e.len < 16 || n.len < 16 || turn < 0.94 || n.ctx.abut > t.part.top - 30) continue;
    const depth = clamp(Math.min(e.len, n.len) * 0.3, 5, 9), wa = clamp(e.len * 0.4, depth, 16);
    const floors = clamp(Math.round(((y1 - y0) / fl) * 0.3), 3, 10), h0 = t.v0 + (Math.floor((y1 - t.v0) / fl) - floors) * fl;
    const q: Vec2 = [e.b[0] - e.t[0] * (wa + 1) - e.n[0] * (depth + 1), e.b[1] - e.t[1] * (wa + 1) - e.n[1] * (depth + 1)];
    if (h0 < y0 + fl * 3 || !pointInPoly(q[0], q[1], t.part.poly) || depth / turn > n.len - 3) continue;
    return [{ e: e.i, s0: e.len - wa, s1: e.len, h0, h1: y1, depth, open: 1 }, { e: n.i, s0: 0, s1: depth / turn, h0, h1: y1, depth: wa, open: -1 }];
  }
  return [];
}

/** Rows of narrow, uneven openings sharing the same levels on several faces. */
function leafGroups(t: T, es: Edge[], y0: number, y1: number, count: number): Notch[] {
  const out: Notch[] = [], r = new Rng(t.seed + 7), fl = t.floor, n = Math.floor((y1 - y0) / fl), levels = Math.min(count, 2), i0 = Math.ceil((y0 - t.v0) / fl);
  for (let k = 0; k < levels; k++) {
    const mid = i0 + Math.round(n * (levels === 1 ? 0.4 : [0.22, 0.62][k]));
    for (const e of es.slice(0, 3)) {
      const m = clamp(Math.floor((e.len - 6) / 8), 2, 4), pitch = (e.len - 6) / m;
      for (let j = 0; j < m; j++) {
        const w = pitch * r.range(0.55, 0.8), c = 3 + pitch * (j + 0.5) + r.range(-0.08, 0.08) * pitch, hF = r.int(6, 8) - (j === 0 || j === m - 1 ? 1 : 0), lift = r.int(0, 8 - hF);
        const h0 = t.v0 + (mid - 4) * fl;
        // one shared opening height per row; each lens fills its own part of it
        if (h0 > y0 + fl && h0 + 8 * fl < y1 - fl) out.push({ e: e.i, s0: c - w / 2, s1: c + w / 2, h0, h1: h0 + 8 * fl, depth: 4, open: 0, lens: [lift * fl, (lift + hF) * fl] });
      }
    }
  }
  return out;
}

const POST = F_ALL & ~F_TOP & ~F_BOTTOM;
function terrace(t: T, e: Edge, q: Notch, slot: number) {
  const { g, p, lod } = t, f = frameOf(e, q.h0), H = q.h1 - q.h0, d = -q.depth, P = (s: number, h: number, k: number) => at(f, s, h, k);
  const w = q.s1 - q.s0;
  if (q.open < 0) return; // the partner face draws the whole corner room
  if (q.channel) return drawChannel(t, e, q as Channel);
  if (t.form.notch === 'leaf') return leaf(t, f, q, H, slot);
  const loggia = t.form.notch === 'low' || t.form.notch === 'slot' || t.form.notch === 'high', timber = t.cladding === 'metal' && !loggia, sideMat = timber ? 'timber' : t.cladding === 'metal' ? 'paint' : t.cladding;
  const sideCol = timber ? '#a08060' : shadeHex(t.cladding === 'metal' ? t.p.trim : p.wall, 0.9);
  g.surf({ mat: 'paving', color: '#8a8176' }); g.quad(P(q.s0, 0, 0), P(q.s1, 0, 0), P(q.s1, 0, d), P(q.s0, 0, d), [0.95, 0.95, 0.6, 0.6]);
  g.surf({ mat: sideMat, color: sideCol, glow: 0.45 }); g.quad(P(q.s0, H, d), P(q.s1, H, d), P(q.s1, H, 0), P(q.s0, H, 0), [0.45, 0.45, 0.7, 0.7]);
  g.surf({ mat: sideMat, color: sideCol, glow: 0.15 });
  g.quad(P(q.s0, 0, 0), P(q.s0, 0, d), P(q.s0, H, d), P(q.s0, H, 0), [0.8, 0.55, 0.45, 0.75]);
  if (!q.open) g.quad(P(q.s1, 0, d), P(q.s1, 0, 0), P(q.s1, H, 0), P(q.s1, H, d), [0.55, 0.8, 0.75, 0.45]);
  g.facade(slot); g.rect(f, q.s0, 0, q.s1, H, d, [0, 0], 0.75, 0.6);
  const kind = t.form.notch, green = !loggia || t.p.top === 'garden';
  if (lod) {
    g.surf('paint', mixHex(p.trim, '#d0d2d0', 0.4));
    const m = q.open ? q.s1 - 1.5 : q.s0 + w / 2; g.rect(f, m - 0.6, 0, m + 0.6, H, -0.8); g.rect(f, q.s0, H - 1, q.s1, H, -0.1);
    if (green) { g.surf('foliage', GREEN[1], 0.9); g.box(f, q.s0 + 0.5, 0, d * 0.6, q.s1 - 0.5, 2.5, -1, SHELL | F_TOP); for (let i = 0; i < 3; i++) { const a = q.s0 + (w * i) / 3; g.color(GREEN[i + 1]); g.box(f, a + w / 12, 2.5, d * 0.55, a + w / 4, H * (0.5 + 0.12 * (i % 2)), d * 0.25, i % 2 ? F_FRONT | F_RIGHT : F_FRONT | F_LEFT); } }
    return;
  }
  g.light('#ffd9a6', 2.5); for (let s = q.s0 + 1.5; s < q.s1 - 2; s += 4) g.box(f, s, H - 0.03, d * 0.6 - 0.2, s + 1.5, H, d * 0.6 + 0.2, F_BOTTOM, 1);
  // columns and slab lip carrying the floors above
  g.surf('paint', mixHex(p.trim, '#d0d2d0', 0.5));
  const nc = Math.max(q.open ? 1 : 2, Math.round(w / 9));
  for (let i = 1; i < nc + (q.open ? 1 : 0); i++) { const s = Math.min(q.s1 - 1, q.s0 + (w * i) / nc); g.box(f, s - 0.55, 0, -1.6, s + 0.55, H, -0.5, POST, 1); }
  g.box(f, q.s0, H - 0.9, -1.7, q.s1, H, 0, SLAB);
  if (q.open) { g.box(f, q.s1 - 1.6, 0, d * 0.6 - 0.5, q.s1 - 0.5, H, d * 0.6 + 0.6, POST, 1); g.box(f, q.s1 - 1.7, H - 0.9, d, q.s1, H, -1.7, F_RIGHT | F_BOTTOM); }
  if (t.high) recessDetail(t, f, q.s0, q.s1, H, d, sideCol, green, new Rng(t.seed + e.i + Math.round(q.h0)));
  if (!green) { // balustrade for unplanted loggias
    g.surf('paint', p.trim); g.box(f, q.s0, 0, -0.5, q.s1, 1.1, 0, SLAB); return;
  }
  // layered planting: low bed at the edge, trees behind, green flank wall
  const bed = (s0: number, s1: number, a: number, b: number) => {
    g.surf('concrete', '#6e6b66'); g.box(f, s0, 0, a, s1, 0.7, b, F_ALL & ~F_BOTTOM, 0.9);
    g.surf('gravel', '#3a3028', 0.8); g.box(f, s0 + 0.1, 0.7, a + 0.1, s1 - 0.1, 0.75, b - 0.1, F_TOP, 0.8);
  };
  const bd = Math.min(3.2, q.depth * 0.6);
  bed(q.s0 + 0.1, q.s1 - 0.3, -bd, -0.4);
  if (q.open) bed(q.s1 - bd, q.s1 - 0.4, d + 0.2, -bd);
  g.surf('foliage', GREEN[0], 0.8); g.box(f, q.s0, 0.7, d + 0.4, q.s0 + 0.3, H * 0.7, -bd - 0.2, F_RIGHT);
  for (let s = q.s0 + 1.2; s < q.s1 - 0.8; s += 2.6) { const pt = P(s, 1.0, -bd * t.r.range(0.45, 0.7)); shrub(t, pt[0], pt[1], pt[2], t.r.range(0.9, 1.5), t.r.range(0.7, 1.8)); }
  if (q.open) for (let k = d + 1.5; k < -bd; k += 3) { const pt = P(q.s1 - bd * 0.6, 1.1, k); shrub(t, pt[0], pt[1], pt[2], 1.2, 1); }
  const nT = clamp(Math.round(w / 6.5), 2, 3);
  for (let i = 0; i < nT; i++) {
    const rr = Math.min(t.r.range(2.2, 3), q.depth * 0.36), pt = P(q.s0 + (w * (i + t.r.range(0.4, 0.6))) / nT, 0, -Math.min(q.depth - rr * 0.8, rr + t.r.range(0.5, 2.5)));
    shrub(t, pt[0], pt[1], pt[2], rr, clamp((H * 0.5 - rr * 0.3) / rr, 1.55, 2.3));
  }
}

/** Fins part around a narrow lens-shaped opening with a dim planted interior. */
function leaf(t: T, f: Frame, q: Notch, H: number, slot: number) {
  const g = t.g, w = q.s1 - q.s0, c = q.s0 + w / 2, N = t.lod ? 4 : 10, d = t.lod ? -1.5 : -q.depth, P = (s: number, h: number, k = 0) => at(f, s, h, k), [l0h, l1h] = q.lens!;
  g.surf({ mat: 'paint', color: '#2a2c2c', glow: 0.12 });
  if (!t.lod) { g.quad(P(q.s0, 0, 0), P(q.s1, 0, 0), P(q.s1, 0, d), P(q.s0, 0, d)); g.quad(P(q.s0, H, d), P(q.s1, H, d), P(q.s1, H, 0), P(q.s0, H, 0)); }
  g.quad(P(q.s0, 0, 0), P(q.s0, 0, d), P(q.s0, H, d), P(q.s0, H, 0)); g.quad(P(q.s1, 0, d), P(q.s1, 0, 0), P(q.s1, H, 0), P(q.s1, H, d));
  g.facade(slot); g.rect(f, q.s0, 0, q.s1, H, d, [q.s0 * 3, 0], 0.6, 0.5);
  g.surf({ mat: 'foliage', color: GREEN[2], glow: 0.08 });
  for (let h = l0h + 5; h < l1h - 5; h += t.floor * 2) g.rect(f, q.s0, h, q.s1, h + 2.2, d * 0.6);
  const half = (i: number) => (w / 2) * Math.pow(Math.sin((Math.PI * i) / N), 0.9), y = (i: number) => l0h + ((l1h - l0h) * i) / N;
  g.facade(t.main);
  const uv = (s: number, h: number) => [s, f.y + h - t.v0];
  if (l0h > 0.1) g.rect(f, q.s0, 0, q.s1, l0h, 0, [0, f.y - t.v0]);
  if (l1h < H - 0.1) g.rect(f, q.s0, l1h, q.s1, H, 0, [0, f.y - t.v0]);
  for (let i = 0; i < N; i++) {
    const a = half(i), b = half(i + 1), y0 = y(i), y1 = y(i + 1);
    for (const [l0, r0, r1, l1] of [[q.s0, c - a, c - b, q.s0], [c + a, q.s1, q.s1, c + b]]) g.quad(P(l0, y0), P(r0, y0), P(r1, y1), P(l1, y1), undefined, [...uv(l0, y0), ...uv(r0, y0), ...uv(r1, y1), ...uv(l1, y1)]);
  }
  g.surf('paint', t.p.frame);
  const bw = t.lod ? 0.22 : 0.14;
  for (const side of [-1, 1]) for (const k of t.lod ? [1] : [1, 1.25]) for (let i = 0; i < N; i++) {
    const x0 = clamp(c + side * half(i) * k, q.s0 + bw, q.s1 - bw), x1 = clamp(c + side * half(i + 1) * k, q.s0 + bw, q.s1 - bw);
    g.quad(P(x0 - bw, y(i), 0.7), P(x0 + bw, y(i), 0.7), P(x1 + bw, y(i + 1), 0.7), P(x1 - bw, y(i + 1), 0.7));
  }
}

/** Which way the secondary facade faces. */
function sideDir(t: T): Vec2 {
  const k = t.seed, a = ((k % 360) * Math.PI) / 180;
  // Singapore's low sun is east-west, so shading favours those faces
  return k % 3 === 0 ? [Math.cos(a), Math.sin(a)] : [k % 2 ? 1 : -1, 0];
}

export function buildShaft(t: T, y0: number, yTop: number, edges: Edge[], poly: Vec2[], flat: boolean) {
  const { g, p, lod, ctx, part } = t, gy = ctx.b.groundY;
  if (yTop - y0 < 0.05) return;
  const y1 = articulate(t, poly, y0, yTop, flat, edges);
  const bs0 = bands(t, y0, y1), same = edges.length === part.edges.length, ns0 = edges.length === part.edges.length ? notches(t, y0, y1, bs0).filter((m) => !t.form.spine || m.open || t.form.spine.every((s) => s[0] === 0 || s[0] === 1) || !showFaces(t, t.form.spine.length > 1 ? 2 : 1).some((e) => e.i === m.e)) : [];
  const skinned = !!t.sv?.skin;
  const bt = t.form.plinth || t.podium || skinned ? y0 : baseTop(t, y0, y1), m0 = Math.max(y0, bt);
  const low = !skinned && !t.form.plinth && (t.podium || (part.top < 45 && part.onGround));
  let bs = bs0;
  const ss = skinned ? skinSpec(t) : null;
  if (ss) bs = [{ y0, y1, slot: t.spec(ss), plant: false }];
  if (t.ch && (low ? y1 - y0 > 2.5 : bt > y0)) {
    const ps = t.spec(trackPodiumSpec(t) ?? podiumSpec(t)), cut = low ? y1 : bt;
    if (!lod && t.tier > 0 && g.quality !== undefined && !t.patches.has(ps)) { const q = patchesFor(g, p, ps, ctx.b.seed + 5, 2, t.high ? 1500 : 700); if (q) t.patches.set(ps, q); }
    bs = [{ y0, y1: cut, slot: ps, plant: false }, ...bs0.filter((q) => q.y1 > cut + 0.01).map((q) => ({ ...q, y0: Math.max(q.y0, cut) }))];
  }
  const kept = ns0.filter((m) => m.h0 >= bt);
  if (same && t.form.mass === 'bite') { const q = bite(t, m0, y1); if (q.length && !kept.some((m) => q.some((n) => n.e === m.e && n.h0 < m.h1 + 4))) kept.push(...q); }
  const ns: Notch[] = same ? [...kept, ...(skinned ? [] : channels(t, m0, y1, kept))] : [];
  const vs = same && !skinned ? volumes(t, m0, y1, ns) : [];
  const gs = num(p, 'glassSide', 0, 1), sd = sideDir(t), thr = 1 - 2 * gs;
  const louvreCol = t.form.belt?.[2] ?? (t.cladding !== 'metal' ? shadeHex(p.wall, 0.85) : mixHex(p.glass, p.trim, 0.25));
  const fr: Face[] = [];
  let tslot: number | undefined;
  for (const e of edges.concat(part.holeEdges)) {
    const lo = Math.max(y0, e.ctx.abut > 0 ? gy + e.ctx.abut - 0.5 : -1e9);
    if (lo >= y1 - 0.05 || e.len < 0.02) continue;
    const f = frameOf(e, y0), side = t.form.alt || t.form.end || t.form.ends ? !e.hole && altFace(t, e.bearing, e.len) : t.side !== t.main && !e.hole && gs > 0 && e.n[0] * sd[0] + e.n[1] * sd[1] > (gs >= 0.99 ? -2 : thr);
    const mine = e.hole ? [] : ns.filter((q) => q.e === e.i), sm = smooth(e, p.bay), bay = side ? t.sideBay : p.bay;
    const run = t.form.run, dimEnd = !!run && Math.abs(((e.bearing - run[0] + 540) % 360) - 180) >= run[1];
    const off = e.s0 * 1.2 + part.index * 600 + 30 + (e.hole ? 400 : 0);
    for (const q of bs) {
      const a = Math.max(q.y0, lo); if (q.y1 - a < 0.02) continue;
      const cut = mine.filter((m) => m.h0 < q.y1 && m.h1 > a);
      const emit = (s0: number, h0: number, s1: number, h1: number) => {
        if (q.plant) {
          const back = !lod && !t.form.belt && e.len > 3 && !e.hole ? -0.5 : 0;
          g.surf({ mat: t.form.belt ? 'paint' : 'louvre', color: louvreCol, ao: 0.9 }); g.rect(f, s0, h0, s1, h1, back, [e.s0, y0 - gy], 0.6, 0.85);
          if (back) {
            g.surf('paint', shadeHex(louvreCol, 0.8));
            const P = (s: number, h: number, d: number) => at(f, s, h, d);
            g.quad(P(s0, h0, 0), P(s1, h0, 0), P(s1, h0, back), P(s0, h0, back)); g.quad(P(s0, h1, back), P(s1, h1, back), P(s1, h1, 0), P(s0, h1, 0));
            g.quad(P(s0, h0, 0), P(s0, h0, back), P(s0, h1, back), P(s0, h1, 0)); g.quad(P(s1, h0, back), P(s1, h0, 0), P(s1, h1, 0), P(s1, h1, back));
            if (left(t) > 3000) { g.surf('paint', shadeHex(louvreCol, 1.25)); for (let h = h0 + 0.6; h < h1 - 0.3; h += 0.6) rail(g, f, s0, s1, [[h, back], [h + 0.05, -0.2], [h + 0.3, back]]); }
          }
        }
        else if (bs !== bs0 && q === bs[0]) fwall(t, q.slot, f, p.bay, e.len, h0, h1, s0, s1, off, sm, 0, e.hole ? 0.6 : 1, e.hole ? 0.85 : 1);
        else fwall(t, side ? t.side : dimEnd ? t.dark : q.slot, f, bay, e.len, h0, h1, s0, s1, off, sm, 0, e.hole ? 0.6 : 1, e.hole ? 0.85 : 1);
      };
      const hs = cut.map((m) => ({ s0: m.s0, s1: m.s1, h0: m.h0 - y0, h1: m.h1 - y0 })).sort((u, v) => u.s0 - v.s0);
      // notches sharing an s range are split vertically
      const split = [...new Set([a - y0, q.y1 - y0, ...hs.flatMap((m) => [m.h0, m.h1])])].filter((v) => v >= a - y0 && v <= q.y1 - y0).sort((u, v) => u - v);
      if (!hs.length) emit(0, a - y0, e.len, q.y1 - y0);
      else for (let i = 0; i + 1 < split.length; i++) wallWithHoles(ctx, f, 0, split[i], e.len, split[i + 1], hs.filter((m) => m.h0 <= split[i] + 1e-6 && m.h1 >= split[i + 1] - 1e-6).map((m) => ({ ...m, h0: split[i], h1: split[i + 1] })), 0, emit);
      if (q.plant && !lod && e.len > 3) {
        g.surf(t.cladding, t.cladding === 'metal' ? shadeHex(p.trim, 0.9) : p.trim);
        g.box(f, 0, a - y0 - 0.15, 0, e.len, a - y0 + 0.3, 0.35, SLAB); g.box(f, 0, q.y1 - y0 - 0.3, 0, e.len, q.y1 - y0 + 0.15, 0.35, SLAB);
        if (e.len > 12 && left(t) > 1500) for (let s = 9; s < e.len - 3; s += 9) g.box(f, s - 0.4, a - y0, -0.5, s + 0.4, q.y1 - y0, 0.25, SHELL);
      }
    }
    for (const m of mine) terrace(t, e, m, (tslot ??= t.spec({ lit: t.form.notch === 'leaf' ? 0.35 : 0.8, emit: t.form.notch === 'leaf' ? 0.45 : 1, warm: 0.7, reflect: 0.9, blinds: 0.1, glowMode: 'none', pattern: 'grid', mat: 'metal', wall: '#5c6064', win: [0.94, 0.8], sill: 0.05, group: 1, split: [2, 1], bay: 3, recess: 0.05, frit: 0 })));
    if (!e.hole) fr.push({ e, f, lo, side, ns: mine, fits: !sm, slot: side ? t.side : t.main, bay, off });
  }
  if (skinned) {
    skin(t, fr, y0, y1);
    if (t.form.lines && !low && part.top > 45) ribs(t, fr.filter((q) => q.e.len > 2).map((q) => ({ f: q.f, len: q.e.len, lo: q.lo, e: q.e.i })), y0, y1, 0, Math.max(60, left(t) * 0.6), undefined, lod ? 0.4 : SKIN_DEPTH);
    return;
  }
  if (!ownsSkin(t)) corners(t, edges, y0, y1, lod ? [] : ns);
  const occ: Face[] = vs.length || bt > y0 ? fr.map((q) => ({ ...q, lo: Math.max(q.lo, bt), ns: [...q.ns, ...vs.filter((v) => v.e.i === q.e.i).map((v) => ({ ...v, e: q.e.i, open: 0, depth: 0 }))] })).filter((q) => q.lo < y1 - 1) : fr;
  drawVolumes(t, vs, Math.max(0, left(t)) * 0.2);
  drawFrames(t, occ, y0, y1);
  if (!low) { drawSkin(t, occ, y0, y1); featureSkin(t, occ, y0, y1); }
  if (t.form.plinth) plinthFace(t, edges, y0, y1);
  else if (low) {
    if (trackPodium(t, fr, y0, y1)) { /* drawn by its own feature */ }
    else if (t.ch || (!lod && !t.form.lines && !t.form.gen)) podiumNear(t, fr, y0, y1, t.budget * (lod ? 0.6 : 0.8), true);
    else podiumFace(t, edges, y0, y1, t.budget * 0.8);
  } else {
    if (bt > y0) podiumNear(t, fr, y0, bt, t.budget * 0.25, false);
    const d = Math.max(Math.min(p.ledge, 1.5), t.form.ledge ?? 0, t.style === 'framed' && lod ? 0.3 : 0);
    const cut = (i: number, y: number): [number, number][] => { const q = occ.find((c) => c.e.i === i); if (!q) return []; let r: [number, number][] = [[0, q.e.len]]; for (const m of q.ns) if (y > m.h0 - 0.5 && y < m.h1 + 0.5) r = r.flatMap(([u, v]) => (m.s1 <= u || m.s0 >= v ? [[u, v]] : [[u, m.s0], [m.s1, v]]) as [number, number][]); return r; };
    if (ownsSkin(t)) return;
    const share = occ.filter((q) => q.e.len > 2).map((q) => ({ f: q.f, len: q.e.len, lo: q.lo, e: q.e.i })), any = occ.some((q) => q.ns.length);
    if (lod) { ribs(t, t.form.ledge || p.ledge > 0.05 || t.form.lines || p.glowMode === 'bands' ? share : [], y0, y1, d, Math.max(60, t.budget * (p.glowMode === 'bands' || t.form.lines ? 1 : 0.75)), any ? cut : undefined); finsFar(t, occ, y0, y1); if (t.tier >= 2 && (t.hero || part.area > 600)) midDetail(t, occ, bs, y0, y1); }
    else {
      const lit = !!t.form.lines || p.glowMode === 'bands', room = Math.max(0, left(t) - 600);
      const own = nearRelief(t, occ, bs, y0, y1, room * (lit ? 0.7 : d > 0.05 ? 0.7 : 0.95), d);
      ribs(t, share, y0, y1, own || (t.ch?.rhythm === 'shelves' && t.cladding === 'metal' && p.pattern === 'mullion') ? 0 : d, t.form.vary ? 1200 : Math.max(0, left(t) - 300) * (t.form.lines ? 0.6 : 0.9), any ? cut : undefined, 0.5);
      if (t.high && !t.ch?.vines) shaftDetail(t, occ, bs, y0, y1, d);
    }
  }
  if (t.form.run && t.glow && !t.form.lineCol) { // outline strip climbing beside the lit run
    const run = t.form.run, lit = (e: Edge) => Math.abs(((e.bearing - run[0] + 540) % 360) - 180) < run[1];
    for (const fc of fr) if (lit(fc.e) && lit(edges[(fc.e.i + 1) % edges.length]) !== lit(edges[(fc.e.i + edges.length - 1) % edges.length])) {
      const s = lit(edges[(fc.e.i + 1) % edges.length]) ? 1 : fc.e.len - 1, o = Math.min(p.ledge, 1.5) + 0.5;
      g.light(p.glow, 1.8); stroke(t, fc.f, [s, fc.lo - y0], [s, yTop - y0], lod ? 0.7 : o);
    }
  }
  if (t.style === 'sky-garden' && !t.ch?.brace && !t.ch?.vines) hedges(t, occ, bs, y0, y1);
}

/** Cornice and a plain frieze closing the solid podium. */
function plinthFace(t: T, edges: Edge[], y0: number, y1: number) {
  const [h, s] = t.form.plinth!, gy = t.ctx.b.groundY, top = Math.min(y1, gy + h);
  if (top - y0 < 4) return;
  t.g.surf('stone', s.wall!);
  for (const e of edges) {
    if (e.len < 1 || gy + e.ctx.abut > top - 2) continue;
    const f = frameOf(e, top), frieze = Math.min(5, (top - y0) * 0.3);
    t.g.rect(f, 0, -frieze, e.len, 0.5, 0.12);
    if (top - y0 > 20) t.g.rect(f, 0, y0 - top, e.len, y0 - top + 3, 0.12);
    t.g.box(f, 0, 0, 0, e.len, 0.9, 0.6, t.lod ? F_FRONT : SLAB);
  }
}

interface Face { e: Edge; f: Frame; lo: number; side: boolean; ns: Notch[]; fits: boolean; slot: number; bay: number; off: number }

/** Split [a,b] around notches crossing s. */
const spans = (fc: { ns: Notch[] }, s: number, a: number, b: number, y0: number): [number, number][] => {
  let r: [number, number][] = [[a, b]];
  for (const m of fc.ns) if (s > m.s0 - 0.2 && s < m.s1 + 0.2) { const lo = m.h0 - y0, hi = m.h1 - y0; r = r.flatMap(([u, v]) => (hi <= u || lo >= v ? [[u, v]] : [[u, lo], [hi, v]].filter(([i, j]) => j - i > 0.5)) as [number, number][]); }
  return r;
};

/** Distant vertical relief: fins or piers as strips. */
function finsFar(t: T, faces: Face[], y0: number, y1: number) {
  const { g, p } = t, fins = p.fins[1] > 0.28, piers = t.style === 'framed' && p.pattern !== 'ribbon' && p.pattern !== 'bands';
  if (!fins && !piers || (p.glowMode === 'bands')) return;
  const H = y1 - y0, use = faces.filter((q) => q.e.len > 3 && !(fins && q.side)), per = use.reduce((s, q) => s + q.e.len, 0);
  const step = Math.max(p.fins[0] || (fins ? 3 : 9), (per * 2) / Math.max(20, t.budget * (t.form.notch === 'leaf' ? 0.25 : 0.5))), w = fins ? clamp(step * 0.16, 0.4, 1.2) : clamp(step * 0.12, 0.8, 1.5);
  if (fins) g.surf('paint', p.frame); else solidSurf(t);
  let acc = step / 2;
  for (const fc of use) {
    for (; acc < fc.e.len - w; acc += step) for (const [u, v] of spans(fc, acc, fc.lo - y0, H, y0)) g.rect(fc.f, acc - w / 2, u, acc + w / 2, v, Math.max(0.3, Math.min(p.fins[1], 1)));
    acc -= fc.e.len;
  }
}

/** Chamfered corner pier wrapping an outside corner. */
function cornerPier(t: T, f: Frame, fa: Frame, la: number, H: number, w: number, d: number) {
  post(t.g, f, 0, H, [[-d * 0.6, d], [w - 0.1, d], [w, d - 0.1], [w, 0]]);
  post(t.g, fa, 0, H, [[la - w, 0], [la - w, d - 0.1], [la - w + 0.1, d], [la + d * 0.6, d]]);
  t.g.quad(at(fa, la + d * 0.6, 0, d), at(f, -d * 0.6, 0, d), at(f, -d * 0.6, H, d), at(fa, la + d * 0.6, H, d));
}

/** Corner posts and lit edges. */
function corners(t: T, edges: Edge[], y0: number, y1: number, ns: Notch[]) {
  const { g, p, lod } = t, n = edges.length, gy = t.ctx.b.groundY;
  if (y1 - y0 < 8) return;
  const lit = t.glow && p.glowMode === 'edges';
  let strips = 0;
  for (let i = 0; i < n; i++) {
    const a = edges[(i + n - 1) % n], e = edges[i];
    const dot = a.t[0] * e.t[0] + a.t[1] * e.t[1], convex = a.t[0] * e.n[0] + a.t[1] * e.n[1] > 0;
    if (dot > 0.85 || !convex || e.len < 6 || a.len < 6) continue;
    const lo = Math.max(y0, gy + Math.min(e.ctx.abut, a.ctx.abut)), f = frameOf(e, lo), fa = frameOf(a, lo), H = y1 - lo;
    if (H < 4) continue;
    if (t.style === 'framed' && !lod) {
      const w = clamp(Math.min(e.len, a.len) * 0.06, 0.6, 1.8);
      g.surf(t.cladding, p.wall);
      if (!ns.some((m) => (m.e === e.i && m.s0 < w) || (m.e === a.i && m.s1 > a.len - w))) cornerPier(t, f, fa, a.len, H, w, 0.6);
    } else if (!lod && !ns.some((m) => (m.e === e.i && m.s0 < 1) || (m.e === a.i && m.s1 > a.len - 1))) {
      g.surf('paint', p.trim); cornerPier(t, f, fa, a.len, H, t.style === 'flush' ? 0.25 : 0.45, t.style === 'flush' ? 0.18 : 0.5);
    }
    if (lit && strips++ < (lod ? 5 : 14)) {
      led(t, p.glow, 1.3);
      const h0 = p.glowMode === 'edges' ? (t.seed % 2 || t.ctx.b.override?.glowMode ? 0 : H * 0.6) : Math.max(0, H - Math.min(30, H * 0.2)), w = lod ? 0.6 : 0.3, o = lod ? 0.2 : t.style === 'framed' ? 0.8 : 0.55;
      for (const [u, v] of spans({ ns: ns.filter((m) => m.e === e.i) }, 0, h0, H, lo)) g.rect(f, 0, u, w, v, o);
      for (const [u, v] of spans({ ns: ns.filter((m) => m.e === a.i) }, a.len, h0, H, lo)) g.rect(fa, a.len - w, u, a.len, v, o);
    }
  }
}

/** Garden towers carry strips of planting between their two skins. */
function hedges(t: T, faces: Face[], bs: Band[], y0: number, y1: number) {
  const { g, lod } = t, r = new Rng(t.seed + 31), fl = t.floor;
  if (lod && left(t) < 80) return;
  for (const fc of faces) {
    if (!fc.fits || fc.e.len < 14) continue;
    const nb = Math.max(1, Math.round(fc.e.len / t.p.bay)), bw = fc.e.len / nb;
    for (let h = Math.ceil((fc.lo - t.v0) / fl) * fl + t.v0 + fl * r.int(2, 4); h < y1 - fl; h += fl * r.int(3, 6)) {
      const n = Math.min(nb, r.int(2, 4)), w = n * bw, s = r.int(0, nb - n) * bw;
      if (bs.some((q) => q.plant && h > q.y0 - 1.2 && h < q.y1 + 1) || fc.ns.some((m) => h > m.h0 - 2 && h < m.h1 + 1 && s + w > m.s0 && s < m.s1)) continue;
      g.surf('foliage', GREEN[r.int(0, 3)]); g.box(fc.f, s, h - y0, 0, s + w, h - y0 + 1.1, 0.5, lod ? F_FRONT : SHELL | F_TOP, 1);
    }
  }
}

