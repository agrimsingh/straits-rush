import * as THREE from 'three';
import { sign } from './barriers';
import type { Spectators } from '../../sim/track/types';
import { Ctx, lateral, on, type PathInfo, type Person } from './ctx';
import { P, add, len, lin, mat, mul, rng, shade, sub, UP, v3, type Geo, type Mat, type V3 } from './geo';
import { isLocal } from './scenery';
import { alu, lampM, railing, type Kit } from './props';
import { fenceQuad } from './surface';

const V = (p: V3) => ({ x: p[0], y: p[1], z: p[2] });

const CLOTHES = [0xd8d6d0, 0xe4e0d8, 0x2a2a2e, 0xb04030, 0x34508a, 0x7a90aa, 0xc89a40, 0x7d7f80, 0x4a6a50, 0xc08a94, 0x7a3430, 0xb8aa90, 0x3a4252, 0x9aa0a6].map(lin);

/** Temporary scaffold grandstand. Frame +z faces the track; origin at the front centre. */
export function stand(k: Kit, pi: PathInfo, s: number, side: 1 | -1, length: number, rows: number, setback: number, roof: boolean) {
  const { ctx, g, d, t } = k;
  const o = ctx.outside(pi, s, side, setback);
  const f = o.child(0, 0, 0, Math.PI);
  const run = 0.85, rise = 0.45, y0 = 1.6, half = length / 2, depth = rows * run, top = y0 + rows * rise;
  const heading = Math.atan2(-f.z[0], -f.z[2]);
  const area = ctx.area('stand', pi.p.id, s - half, s + half, side, [f.p(-half, 0, 0), f.p(half, 0, 0), f.p(half, 0, -depth), f.p(-half, 0, -depth)], roof);
  const local = isLocal(t.id), frameM = standFrame(k);
  const deck = local ? mat(0x8a8478, { pat: P.wood, rough: 0.8 }) : mat(0x8c8f92, { pat: P.grating, metal: 0.5, rough: 0.5 });
  const seat = mat(t.seat, { rough: 0.45 }), seat2 = mat(t.id === 'night-circuit' ? 0xa88a3c : t.cloth[2]!, { rough: 0.45 });
  const skirt = mat(t.trim, { pat: local ? P.planks : P.cloth, rough: 0.9 });
  const bays = Math.max(1, Math.round(length / 12)), bw = length / bays;
  g.box(f, 0, y0 / 2 - 0.3, 0, length, y0 + 0.6, 0.15, skirt);
  const nb = Math.max(1, Math.floor(length / 9)), quiet = t.id === 'night-circuit';
  for (let i = 0; i < (local ? 0 : nb); i++) {
    const x = -half + (i + 0.5) * (length / nb);
    if (quiet) {
      if (i % 2) continue;
      sign(k.s, f.p(x - 2.9, 0.4, 0.1), f.p(x + 2.9, 0.4, 0.1), f.p(x + 2.9, 1.3, 0.1), f.p(x - 2.9, 1.3, 0.1), i % 4 ? ctx.atlas.brand : ctx.atlas.sponsors[(i + Math.floor(s)) % ctx.atlas.sponsors.length]!, 0.06, 0, { age: 0.4 + 0.1 * (i % 4) });
      continue;
    }
    sign(k.s, f.p(x - 4, 0.2, 0.1), f.p(x + 4, 0.2, 0.1), f.p(x + 4, 1.45, 0.1), f.p(x - 4, 1.45, 0.1), i % 3 === 1 ? ctx.atlas.brand : ctx.atlas.sponsors[(i + Math.floor(s)) % ctx.atlas.sponsors.length]!, 0.15);
  }
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rise, z = -r * run;
    g.quad(f.p(-half, y, z), f.p(half, y, z), f.p(half, y, z - run), f.p(-half, y, z - run), deck);
    if (r < rows - 1) g.quad(f.p(-half, y, z - run), f.p(half, y, z - run), f.p(half, y + rise, z - run), f.p(-half, y + rise, z - run), shade(deck, 0.6), undefined, 0.6);
    for (let b = 0; b < bays; b++) {
      const xa = -half + b * bw + 0.7, xb = xa + bw - 1.4, n = Math.floor((xb - xa) / 0.55);
      const m = local ? seat : (Math.floor(r / 2) + (b % 3 === 1 ? 2 : 0)) % 4 < 1 ? seat2 : seat;
      const zs = z - run + 0.2;
      g.quad(f.p(xa, y + 0.42, zs + 0.35), f.p(xb, y + 0.42, zs + 0.35), f.p(xb, y + 0.42, zs), f.p(xa, y + 0.42, zs), m);
      if (!local) g.quad2(f.p(xa, y + 0.4, zs), f.p(xb, y + 0.4, zs), f.p(xb, y + 0.8, zs - 0.08), f.p(xa, y + 0.8, zs - 0.08), m);
      else d.quad2(f.p(xa, y, zs + 0.3), f.p(xb, y, zs + 0.3), f.p(xb, y + 0.42, zs + 0.3), f.p(xa, y + 0.42, zs + 0.3), shade(m, 0.7));
      ctx.addRow(area, { points: [V(f.p(xa, y, zs + 0.2)), V(f.p(xb, y, zs + 0.2))], heading, count: n, pose: 'sit', seatHeight: 0.42 });
    }
  }
  const gf = ctx.geo(k.ms, 'fence');
  g.box(f, 0, top + 0.6, -depth, length, 0.08, 0.08, frameM);
  fenceQuad(gf, f.p(-half, top - 0.45, -depth), f.p(half, top - 0.45, -depth), f.p(half, top + 0.6, -depth), f.p(-half, top + 0.6, -depth), 2, [0.4, 0.4, 0.4], 0.1);
  g.quad2(f.p(-half, y0 - 0.1, 0), f.p(half, y0 - 0.1, 0), f.p(half, top - 0.7, -depth), f.p(-half, top - 0.7, -depth), shade(deck, 0.5));
  // Open braced back with dim netting behind the scaffold.
  const posts = Math.max(2, Math.round(length / 5));
  fenceQuad(gf, f.p(-half, 0, -depth + 1.5), f.p(half, 0, -depth + 1.5), f.p(half, top - 1.4, -depth + 1.5), f.p(-half, top - 1.4, -depth + 1.5), 2, [0.08, 0.08, 0.09], 0.55);
  for (let i = 0; i <= posts; i++) {
    const x = -half + (i * length) / posts, x2 = x + length / posts, H = top - 0.7;
    g.beam(f, [x, -0.5, -depth], [x, H, -depth], 0.08, frameM, 3);
    if (i === posts) break;
    for (let y = 1.8, l = 0; y < H; y += 2.2, l++) {
      (l % 2 ? d : g).beam(f, [x, y, -depth], [x2, y, -depth], 0.05, frameM, 3);
      if ((i + l) % 2 === 0) d.beam(f, [x, y - 1.8, -depth], [x2, Math.min(H, y + 0.2), -depth], 0.04, frameM, 3);
    }
    if (i % 2) d.beam(f, [x, 0, -depth / 2], [x, (y0 + H) / 2, -depth / 2], 0.07, frameM, 3);
  }
  // Scaffold underneath the ends.
  for (const x of [-half, half]) {
    g.quad2(f.p(x, y0 - 0.4, 0), f.p(x, top - 0.8, -depth), f.p(x, top - 0.4, -depth), f.p(x, y0, 0), frameM);
    fenceQuad(ctx.geo(k.ms, 'fence'), f.p(x, y0, 0), f.p(x, top - 0.4, -depth), f.p(x, top + 0.6, -depth), f.p(x, y0 + 1, 0), 2, [0.4, 0.4, 0.4], 0.1);
    for (let z = 2; z <= depth; z += 2.5) {
      const h = y0 + (z / depth) * (top - y0) - 0.4;
      g.beam(f, [x, -0.5, -z], [x, h, -z], 0.07, frameM, 3);
      d.beam(f, [x, 0.3, -z + 2.5], [x, h * 0.8, -z], 0.05, frameM, 3);
      d.beam(f, [x, h * 0.5, -z + 2.5], [x, h * 0.5, -z], 0.05, frameM, 3);
    }
  }
  for (let b = 0; b <= bays; b++) d.beam(f, [-half + b * bw, y0 + 0.9, 0], [-half + b * bw, top + 0.45, -depth], 0.03, frameM, 3);
  fenceQuad(ctx.geo(k.ms, 'fence'), f.p(-half, y0, 0), f.p(half, y0, 0), f.p(half, y0 + 1, 0), f.p(-half, y0 + 1, 0), 2, [0.4, 0.4, 0.4], 0.05);
  g.box(f, 0, y0 + 1, 0, length, 0.06, 0.06, frameM);
  if (roof && t.id === 'river') {
    // Tensioned sails, one per bay.
    for (let b = 0; b < bays; b++) {
      const x = -half + b * bw + 0.4, x2 = x + bw - 0.8, sm = mat(b % 2 ? 0xd8d0bc : 0xc9ccc8, { pat: P.cloth, rough: 0.9 });
      const A = f.p(x, top + 3, -depth), B = f.p(x2, top + 6, -depth), C = f.p(x2, top + 3, -0.5), D = f.p(x, top + 6, -0.5);
      g.tri3(A, D, B, sm); g.tri3(A, B, D, sm); g.tri3(B, D, C, sm); g.tri3(B, C, D, sm);
      for (const [px, pz, h] of [[x, -depth, 3], [x2, -depth, 6], [x, -0.5, 6]] as const) g.beam(f, [px, 0, pz], [px, top + h, pz], 0.14, frameM, 4);
      g.box(f, x + bw / 2, top + 3.5, -depth / 2, 2.5, 0.1, 0.3, lampM(t.light, 2.5), true);
    }
  } else if (roof && local) {
    const cv = t.id === 'garden' ? mat(0xd8cbb0, { pat: P.cloth, rough: 0.9 }) : mat(t.accent, { pat: P.canvas, c2: 0xe8dcc0 });
    for (let b = 0; b <= bays; b++) g.box(f, -half + b * bw, (top + 3.5) / 2, -depth, 0.3, top + 3.5, 0.3, frameM);
    g.quad2(f.p(-half, top + 4.2, -1), f.p(half, top + 4.2, -1), f.p(half, top + 3.4, -depth - 0.5), f.p(-half, top + 3.4, -depth - 0.5), cv);
    for (let b = 0; b <= bays; b++) g.beam(f, [-half + b * bw, top + 3.3, -depth], [-half + b * bw, top + 4.1, -1], 0.12, frameM);
  } else if (roof) {
    const rf = shade(mat(t.roof, { pat: P.cloth, rough: 0.8, ao: 0.9 }), 0.9);
    for (let b = 0; b <= bays; b++) {
      const x = -half + b * bw;
      g.beam(f, [x, -0.5, -depth - 0.3], [x, top + 6, -depth - 0.3], 0.18, alu, 6);
      g.beam(f, [x, top + 2.9, -depth - 0.3], [x, top + 3.5, -1], 0.12, alu, 4);
      g.beam(f, [x, top + 6, -depth - 0.3], [x, top + 3.6, -2], 0.04, alu, 3);
      if (b < bays) {
        const N = 4;
        for (let i = 0; i < N; i++) for (const side2 of [0, 1]) {
          const u0 = i / N, u1 = (i + 1) / N;
          const sag = (u: number) => -Math.sin(u * Math.PI) * 0.8;
          const z0 = side2 ? -depth / 2 : -depth - 0.5, z1 = side2 ? -0.6 : -depth / 2;
          const h0 = side2 ? top + 3.4 : top + 3.1, h1 = side2 ? top + 3.7 : top + 3.4;
          g.quad2(f.p(x + u0 * bw, h1 + sag(u0), z1), f.p(x + u1 * bw, h1 + sag(u1), z1), f.p(x + u1 * bw, h0 + sag(u1), z0), f.p(x + u0 * bw, h0 + sag(u0), z0), rf);
        }
        g.box(f, x + bw / 2, top + 2.6, -depth / 2 - 1, 3, 0.1, 0.3, lampM(t.light, 3), true);
      }
    }
  }
  for (let x = -half + 10; x < half; x += 20) ctx.lamp(f.p(x, top + 6, 6), 32, 0.8);
  ctx.claim(pi, side, s - half - 3, s + half + 3);
  if (ctx.opts.inCity) ctx.clearings.push({ corridor: [f.p(-half, 0, -depth / 2), f.p(half, 0, -depth / 2)], halfWidth: depth / 2, headroom: 16 });
  for (let x = -half + 4; x < half; x += 8) { const c = f.p(x, 0, -depth / 2); ctx.take(c[0], c[2], depth / 2); }
  ctx.count('stands');
}

const standFrame = (k: Kit): Mat => (k.t.id === 'river' ? mat(0x30353a, { pat: P.metal, metal: 0.6, rough: 0.5 }) : isLocal(k.t.id) ? mat(0x6e4c32, { pat: P.wood, rough: 0.85 }) : alu);

/** Canopies and porte-cochères reach this far beyond a building's footprint. */
const CANOPY = 6;

/** Split authored rows into the stretches that stay clear of buildings and exclusions. */
function clearRows(ctx: Ctx, rows: Spectators[]): Spectators[][] {
  const site = ctx.opts.site?.inBuilding, ok = ctx.opts.canPlace;
  if (!site && !ok) return [rows];
  const hit = (x: number, z: number) => !!site?.(x, z, rows.length > 1 ? CANOPY : 1) || (!!ok && !ok(x, z, 1));
  const n = rows[0]!.points.length;
  const same = rows.every((r) => r.points.length === n);
  const group = (rs: Spectators[]) => {
    const m = rs[0]!.points.length, bad: boolean[] = [];
    for (let i = 0; i < m - 1; i++) {
      bad[i] = rs.some((r) => {
        const a = r.points[i]!, b = r.points[i + 1]!, steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 3));
        for (let j = 0; j <= steps; j++) if (hit(a.x + ((b.x - a.x) * j) / steps, a.z + ((b.z - a.z) * j) / steps)) return true;
        return false;
      });
    }
    if (!bad.includes(true)) return [rs];
    const out: Spectators[][] = [];
    for (let i = 0; i < m - 1; i++) {
      if (bad[i]) continue;
      let j = i; while (j < m - 1 && !bad[j]) j++;
      const A = rs[0]!.points[i]!, B = rs[0]!.points[j]!;
      if (Math.hypot(B.x - A.x, B.z - A.z) >= 6) out.push(rs.map((r) => ({ ...r, points: r.points.slice(i, j + 1), headings: r.headings.length >= m ? r.headings.slice(i, j + 1) : r.headings })));
      i = j;
    }
    return out;
  };
  return same ? group(rows) : rows.flatMap((r) => group([r]));
}

/** Build terraces under rows of spectators authored in the track. Returns whether any seating was built. */
export function authoredCrowd(kitAt: (s: number) => Kit, ctx: Ctx, pi: PathInfo, rows: Spectators[]): boolean {
  const parts = clearRows(ctx, rows);
  if (parts.length === 1 && parts[0] === rows) return crowdRows(kitAt, ctx, pi, rows);
  const a = rows[0]!.points[0]!, b = rows[0]!.points[rows[0]!.points.length - 1]!;
  const s0 = ctx.loc(pi, [a.x, a.z]), s1 = s0 + ctx.wrap(pi, ctx.loc(pi, [b.x, b.z]) - s0);
  const side: 1 | -1 = lateral(ctx.sample(pi, s0), v3(a)) > 0 ? 1 : -1;
  if ((ctx.meta.stands?.length ?? 0) > 0 && ctx.busy(pi, side, s0, s1)) return false;
  let built = false;
  for (const part of parts) if (crowdRows(kitAt, ctx, pi, part)) built = true;
  return built;
}

function crowdRows(kitAt: (s: number) => Kit, ctx: Ctx, pi: PathInfo, rows: Spectators[]): boolean {
  const first = rows[0]!, p0 = v3(first.points[0]!), pl = v3(first.points[first.points.length - 1]!);
  const s0 = ctx.loc(pi, [p0[0], p0[2]]), s1 = s0 + ctx.wrap(pi, ctx.loc(pi, [pl[0], pl[2]]) - s0);
  const mid = (s0 + s1) / 2, q0 = ctx.sample(pi, s0);
  const side: 1 | -1 = lateral(q0, p0) > 0 ? 1 : -1;
  const k = kitAt(s0), { g, d, t } = k;
  // A hand-placed stand already fills this spot.
  if ((ctx.meta.stands?.length ?? 0) > 0 && ctx.busy(pi, side, s0, s1)) return false;
  const tiers = rows.length > 1 || first.pose === 'sit', st = ctx.style(pi, mid);
  if (!on(st, 'crowd', side) && tiers && !on(st, 'stands', side)) return false;
  const back = rows[rows.length - 1]!;
  const area = ctx.area(tiers ? 'stand' : 'line', pi.p.id, s0, s1, side, [...first.points.map(v3), ...(tiers ? [...back.points].reverse().map(v3) : [])]);
  const deck = isLocal(t.id) ? mat(0x8a7a66, { pat: P.wood, rough: 0.8 }) : mat(0x8c8f92, { pat: P.grating, metal: 0.5, rough: 0.5 });
  const seat = mat(t.seat, { rough: 0.5 }), alt = mat(t.id === 'night-circuit' ? 0xa88a3c : t.seat, { rough: 0.5 });
  const frameM = standFrame(k), front = mat(t.trim, { pat: isLocal(t.id) ? P.planks : P.cloth, rough: 0.9 });
  const ribbon = (G: Geo, A: V3[], B: V3[], m: Mat) => { for (let i = 0; i < A.length - 1; i++) if (len(sub(A[i]!, A[i + 1]!)) < 12) G.quad2(A[i]!, A[i + 1]!, B[i + 1]!, B[i]!, m); };
  for (let r = 0; r < rows.length; r++) {
    const sp = rows[r]!, P0 = sp.points.map(v3), out: V3[] = sp.headings.map((h) => [Math.sin(h), 0, Math.cos(h)]);
    const off = (o: number, h: number) => P0.map((p, i) => add(add(p, out[i] ?? out[0]!, o), UP, h));
    const sit = sp.pose === 'sit';
    if (tiers) {
      const f0 = off(-0.55, 0), b0 = off(0.65, 0);
      ribbon(g, f0, b0, deck);
      ribbon(g, off(-0.55, r ? -0.62 : -1.5), f0, r ? shade(deck, 0.6) : front);
      if (sit) { ribbon(g, off(-0.15, 0.42), off(0.3, 0.42), Math.floor(r / 2) % 2 ? alt : seat); ribbon(d, off(-0.15, 0), off(-0.15, 0.42), shade(seat, 0.6)); }
      if (r === rows.length - 1) {
        const top = off(0.65, 1.05), low = off(0.65, -0.3);
        ribbon(g, low, off(0.65, 0.3), front);
        g.sweepTube(top, 0.05, frameM, 3);
        for (let i = 0; i < P0.length; i++) {
          const p = b0[i]!, foot: V3 = [p[0], ctx.base(p[0], p[2], p[1] - 0.5, 'deck') - 0.3, p[2]];
          g.tube(foot, top[i]!, 0.07, 0.07, frameM, 3);
          if (i + 1 < P0.length) d.tube(foot, add(b0[i + 1]!, UP, -0.3), 0.05, 0.05, frameM, 3);
        }
        ribbon(g, off(-0.55 - r * 1.2, -r * 0.6 - 0.2), low, shade(deck, 0.45));
      }
    } else ribbon(k.d, off(-0.6, 0.95), off(-0.6, 1.05), frameM);
    for (let i = 0; i < P0.length - 1; i++) {
      const L = len(sub(P0[i + 1]!, P0[i]!));
      if (L > 12) continue;
      ctx.addRow(area, { points: [sp.points[i]!, sp.points[i + 1]!], heading: sp.headings[i] ?? sp.headings[0]!, count: Math.max(1, Math.round(L / (sit ? 0.6 : 0.75))), pose: sit ? 'sit' : sp.pose === 'work' ? 'work' : 'stand', seatHeight: sit ? 0.42 : undefined });
    }
  }
  if (tiers) ctx.lamp(add(v3(first.points[first.points.length >> 1]!), UP, 10), 40, 0.8);
  if (tiers && ctx.opts.inCity) {
    const mid2 = rows[rows.length >> 1]!.points.map(v3), b0 = v3(back.points[0]!);
    ctx.clearings.push({ corridor: mid2.map((p, i): V3 => [p[0], first.points[Math.min(i, first.points.length - 1)]!.y, p[2]]), halfWidth: Math.hypot(b0[0] - p0[0], b0[2] - p0[2]) / 2, headroom: 16 });
  }
  ctx.claim(pi, side, s0 - 2, s1 + 2);
  for (let i = 0; i < back.points.length; i += 2) { const p = back.points[i]!; ctx.take(p.x, p.z, 4); }
  if (tiers) ctx.count('stands'); else ctx.count('spectatorLines');
  return tiers;
}

/** Clip a hand-placed stand to the room available, trading rows and setback for length. */
export function fitStand(ctx: Ctx, pi: PathInfo, s: number, side: 1 | -1, length: number, rows: number, setback: number, gap = CANOPY) {
  const want = { s, length, rows, setback };
  const site = ctx.opts.site?.inBuilding, allow = ctx.opts.canPlace;
  if (!site && !allow) return want;
  const hit = (p: V3) => !!site?.(p[0], p[2], gap) || (!!allow && !allow(p[0], p[2], 1));
  // Samples follow the stand's own straight footprint. `at` is its centre relative to `s`.
  const room = (f: ReturnType<Ctx['outside']>, flip: number, d: number, r: number) => {
    const depth = r * 0.85, nz = Math.ceil(depth / 3);
    for (let k = 0; k <= nz; k++) if (hit(f.p(d * flip, 0, (depth * k) / nz))) return false;
    return true;
  };
  const frameOn = (at: number, b: number): [ReturnType<Ctx['outside']>, number] => {
    const f = ctx.outside(pi, s + at, side, b), q = ctx.frameAt(pi, s + at);
    return [f, -f.x[0] * Math.sin(q.heading) - f.x[2] * Math.cos(q.heading) > 0 ? 1 : -1];
  };
  let best: typeof want | null = null, score = 0;
  const N = Math.max(1, Math.ceil(length / 3)), step = length / N;
  for (const b of setback > 3 ? [setback, 3] : [setback]) {
    const [f0, flip] = frameOn(0, b);
    for (let r = rows; r >= Math.min(rows, 5); r--) {
      let run = 0, long = 0, end = 0;
      for (let i = 0; i <= N; i++) {
        if (room(f0, flip, i * step - length / 2, r)) { if (++run > long) { long = run; end = i; } } else run = 0;
      }
      if (long === N + 1 && r === rows && b === setback) return want;
      // Re-centring can turn the frame slightly, so leave a margin at clipped ends.
      const trim = long === N + 1 ? 0 : 1.5, L = (long - 1) * step - 2 * trim, c = (end - (long - 1) / 2) * step - length / 2;
      if (L < Math.min(12, length) || L * r - (setback - b) * 10 <= score) continue;
      const [f1, flip1] = frameOn(c, b), M = Math.ceil(L / 3);
      let clean = true;
      for (let i = 0; i <= M && clean; i++) clean = room(f1, flip1, (i / M - 0.5) * L, r);
      if (clean) { score = L * r - (setback - b) * 10; best = { s: s + c, length: L, rows: r, setback: b }; }
    }
  }
  return best;
}

export function standFits(ctx: Ctx, pi: PathInfo, s: number, side: 1 | -1, length: number, rows: number, setback: number) {
  const q = ctx.sample(pi, s);
  if (q.kind !== 'road' || ctx.raised(q) || Math.abs(q.curvature) > 1 / 150 || ctx.busy(pi, side, s - length / 2, s + length / 2)) return false;
  const f = ctx.outside(pi, s, side, setback), depth = rows * 0.85, n = Math.ceil(length / 6);
  for (let i = 0; i <= n; i++) for (const z of [1, depth / 2, depth]) {
    const x = (i / n - 0.5) * length;
    const p = f.p(x, 0, z);
    if (!ctx.free(p[0], p[1], p[2], 2.5) || ctx.opts.site?.inBuilding?.(p[0], p[2], CANOPY)) return false;
    if (Math.abs(ctx.ground(p[0], p[2], p[1]) - f.o[1]) > 3) return false;
  }
  return true;
}

export function spectatorLine(k: Kit, pi: PathInfo, a: number, b: number, side: 1 | -1, density = 1, setback = 3, force = false) {
  const { ctx } = k;
  const step = 8;
  let area: ReturnType<Ctx['area']> | null = null;
  for (let s = a; s + step <= b + 0.01; s += step) {
    const q0 = ctx.frameAt(pi, s), q1 = ctx.frameAt(pi, s + step);
    if (!force && (q0.kind !== 'road' || ctx.raised(q0) || !q0.solid || ctx.busy(pi, side, s, s + step))) continue;
    const e = (q: typeof q0, o: number): V3 => { const p = Ctx.pt(q, side * (Ctx.edge(q, side) + setback + o)); p[1] = ctx.ground(p[0], p[2], p[1]); return p; };
    const m = e(ctx.frameAt(pi, s + 4), 1);
    if (force ? !!ctx.opts.site?.inBuilding?.(m[0], m[2], 1) : !ctx.free(m[0], m[1], m[2], 1)) continue;
    if (!area) area = ctx.area('line', pi.p.id, a, b, side, [e(q0, -0.5), e(ctx.frameAt(pi, a + (b - a) / 2), -0.5), e(ctx.frameAt(pi, b), -0.5), e(ctx.frameAt(pi, b), 3), e(ctx.frameAt(pi, a + (b - a) / 2), 3), e(q0, 3)]);
    railing(k, [e(q0, -0.6), e(ctx.frameAt(pi, s + 4), -0.6), e(q1, -0.6)]);
    for (let r = 0; r < 3; r++) {
      const n = Math.round(10 * Math.min(1.2, density) * (1 - r * 0.3));
      if (n < 1) continue;
      ctx.addRow(area, { points: [V(e(q0, r * 0.9)), V(e(q1, r * 0.9))], heading: q0.heading - side * Math.PI / 2, count: n, pose: 'stand' }, 0.8);
    }
  }
  if (area) { ctx.claim(pi, side, a, b); ctx.count('spectatorLines'); }
}

// ---------- instanced people ----------
type Ring5 = [number, number, number, number, number];
function body(near: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], part: number[] = [], idx: number[] = [];
  // Tube limb through elliptical rings [x, y, z, rx, rz]. Facings: -z is forward.
  const limb = (id: number, rings: Ring5[], seg: number, phase = 0) => {
    const base = pos.length / 3;
    rings.forEach(([x, y, z, rx, rz], r) => {
      const o = rings[Math.min(r + 1, rings.length - 1)]!, p = rings[Math.max(r - 1, 0)]!;
      const tilt = ((p[3] - o[3]) / Math.max(0.05, Math.abs(o[1] - p[1]))) * 0.8;
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2 + phase, c = Math.cos(a), s = -Math.sin(a);
        pos.push(x + c * rx, y, z + s * rz); nrm.push(c, Math.max(-0.9, Math.min(1.5, tilt)) + 0.15, s); part.push(id);
      }
    });
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < seg; i++) {
      const a = base + r * seg + i, b = base + r * seg + ((i + 1) % seg);
      idx.push(a, b, b + seg, a, b + seg, a + seg);
    }
  };
  if (near) {
    for (const x of [-1, 1]) {
      limb(1, [[x * 0.1, 0, 0, 0.06, 0.07], [x * 0.1, 0.5, -0.01, 0.07, 0.075], [x * 0.09, 0.92, 0, 0.09, 0.1]], 3);
      limb(4, [[x * 0.24, 0.84, -0.05, 0.04, 0.045], [x * 0.25, 1.13, 0, 0.05, 0.055], [x * 0.2, 1.39, 0, 0.065, 0.07]], 4, Math.PI / 4);
    }
    limb(0, [[0, 0.85, 0, 0.17, 0.11], [0, 1.08, 0, 0.16, 0.105], [0, 1.3, -0.01, 0.2, 0.125], [0, 1.42, 0, 0.19, 0.1], [0, 1.48, 0, 0.07, 0.07]], 6);
    limb(2, [[0, 1.47, 0, 0.05, 0.05], [0, 1.54, -0.025, 0.065, 0.08], [0, 1.62, -0.01, 0.088, 0.102], [0, 1.7, 0, 0.085, 0.098], [0, 1.76, 0.005, 0.03, 0.035]], 6, Math.PI / 6 + 0.52);
  } else {
    limb(5, [[0, 0.3, 0, 0.2, 0.15], [0, 1.42, 0, 0.24, 0.16]], 4, Math.PI / 4);
    limb(6, [[0, 1.48, 0, 0.13, 0.12], [0, 1.73, 0, 0.11, 0.11]], 3, 0.52);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

/** Two shared instanced meshes; people near the camera are compacted into them. */
export class Crowd {
  readonly group = new THREE.Group();
  private meshes: { m: THREE.InstancedMesh; inst: THREE.InstancedBufferAttribute; cap: number; max: number }[] = [];
  private data: Float32Array; private cols: Float32Array;
  private last = new THREE.Vector3(Infinity, 0, 0);
  tris = 0;

  constructor(people: Person[], material: THREE.Material, light: (p: V3) => number, tint: number[], nearCap: number, farCap: number, range: number) {
    const r = rng(5), n = people.length;
    this.data = new Float32Array(n * 9); this.cols = new Float32Array(n * 3);
    const cache = new Map<object, number>();
    people.forEach((p, i) => {
      let l = cache.get(p.row); if (l === undefined) cache.set(p.row, (l = Math.max(0.25, light(add([p.x, p.y, p.z], UP, 1.4)))));
      this.data.set([p.x, p.y, p.z, p.yaw, 0.9 + r() * 0.18, r(), r(), l, p.seated ? 2 : 1], i * 9);
      const c = p.c ?? mul(r() < 0.15 ? lin(tint[i % tint.length]!) : CLOTHES[Math.floor(r() * CLOTHES.length)]!, 0.7 + r() * 0.3);
      this.cols.set(c, i * 3);
    });
    for (const [near, cap, max] of [[true, nearCap, 45], [false, farCap, range]] as const) {
      const c = Math.max(1, Math.min(cap, n)), g = body(near);
      const inst = new THREE.InstancedBufferAttribute(new Float32Array(c * 4), 4); inst.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aInst', inst);
      const m = new THREE.InstancedMesh(g, material, c);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(c * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; m.count = 0; m.name = near ? 'crowd-near' : 'crowd-far';
      this.group.add(m); this.meshes.push({ m, inst, cap: c, max });
    }
  }

  update(cam: { x: number; y: number; z: number }, scale = 1) {
    if (Math.hypot(cam.x - this.last.x, cam.y - this.last.y, cam.z - this.last.z) < 10) return;
    this.last.set(cam.x, cam.y, cam.z);
    const D = this.data, counts = [0, 0];
    // Spread overflow evenly.
    const farR = this.meshes[1]!.max * scale;
    let inFar = 0, inNear = 0;
    const n = D.length / 9, nearR = this.meshes[0]!.max;
    for (let i = 0; i < n; i++) { const dx = D[i * 9]! - cam.x, dz = D[i * 9 + 2]! - cam.z, dd = dx * dx + dz * dz; if (dd < farR * farR) inFar++; if (dd < nearR * nearR) inNear++; }
    const stride = Math.max(1, inFar / this.meshes[1]!.cap);
    // Shrink the detailed radius so the closest people get the budget.
    const r2 = Math.max(144, (nearR * nearR * Math.min(1, this.meshes[0]!.cap / Math.max(1, inNear))));
    for (let i = 0; i < n; i++) {
      const o = i * 9, dx = D[o]! - cam.x, dy = D[o + 1]! - cam.y, dz = D[o + 2]! - cam.z, d2 = dx * dx + dy * dy + dz * dz;
      const w = d2 < r2 && counts[0]! < this.meshes[0]!.cap ? 0 : 1;
      if (w && (d2 > farR * farR || counts[1]! >= this.meshes[1]!.cap || (stride > 1 && D[o + 5]! * stride > 1))) continue;
      const { m, inst } = this.meshes[w]!, j = counts[w]!++;
      const M = m.instanceMatrix.array as Float32Array, sc = D[o + 4]!, c = Math.cos(D[o + 3]!) * sc, s = Math.sin(D[o + 3]!) * sc, b = j * 16;
      M[b] = c; M[b + 2] = -s; M[b + 5] = sc; M[b + 8] = s; M[b + 10] = c; M[b + 12] = D[o]!; M[b + 13] = D[o + 1]!; M[b + 14] = D[o + 2]!;
      const A = inst.array as Float32Array; A[j * 4] = D[o + 5]!; A[j * 4 + 1] = D[o + 6]!; A[j * 4 + 2] = D[o + 7]!; A[j * 4 + 3] = D[o + 8]!;
      (m.instanceColor!.array as Float32Array).set(this.cols.subarray(i * 3, i * 3 + 3), j * 3);
    }
    this.tris = 0;
    this.meshes.forEach(({ m, inst }, w) => {
      m.count = counts[w]!; m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = inst.needsUpdate = true;
      this.tris += (m.count * m.geometry.index!.count) / 3;
    });
  }
  dispose() { for (const { m } of this.meshes) { m.geometry.dispose(); m.dispose(); } }
}
