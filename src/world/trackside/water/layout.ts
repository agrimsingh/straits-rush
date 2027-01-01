// Where the water dressing goes: markers along each lane and pontoons beside it.
import type { TrackSample } from '../contract';
import { Ctx, on, type PathInfo } from '../ctx';
import { Frame, UP, add, clamp, lin, sub, type V3 } from '../geo';
import { glow, pool } from '../props';
import { craft } from './boats';
import { courseBuoy, floatLight, laneFloat, type BuoyKind } from './buoys';
import { M, afloat, cable, contact, hash, hull, trail, type Level, type Look } from './parts';
import { PONTOON, pontoon } from './pontoons';

export const lookOf = (ctx: Ctx): Look => (ctx.theme.id === 'night-circuit' ? 'night' : ctx.theme.id === 'river' || ctx.theme.id === 'heritage' ? 'river' : 'bay');
export const levelOf = (ctx: Ctx): Level => (ctx.tier >= 2 ? 2 : ctx.tier === 1 ? 1 : 0);

const fwd = (q: TrackSample): V3 => [-Math.sin(q.heading), 0, -Math.cos(q.heading)];

/** Markers down both sides of one stretch of water. Buoy spacing and colours follow the earlier kit. */
export function waterLane(ctx: Ctx, pi: PathInfo, kind: 'buoy' | 'lane' | 'lantern', run: number[]) {
  const q0 = pi.p.samples[run[0]!]!, L = (run.length - 1) * pi.p.spacing;
  const g = ctx.geo(q0.mainS, 'feature'), fx = ctx.geo(q0.mainS, 'fx'), dec = ctx.geo(q0.mainS, 'decal');
  const look = lookOf(ctx), l = levelOf(ctx);
  const blocked = (q: TrackSample, p: V3) => ctx.onTrack(p[0], p[1], p[2], -0.5, q);
  for (const side of [1, -1]) {
    if (kind === 'buoy' && look === 'night') {
      // Low floating markers, spaced widely enough to keep the bay open.
      const tint = side > 0 ? 0xb0453a : 0xc9a040;
      for (let s = 4; s < L; s += 16) {
        const q = ctx.frameAt(pi, q0.s + s), p = Ctx.pt(q, side * q.halfWidth);
        if (blocked(q, p)) continue;
        glow(fx, add(p, UP, courseBuoy(g, dec, p, tint, 1, 'drum', l)), lin(tint), 1.1, 0.6);
      }
      continue;
    }
    const col = side > 0 ? 0xa85048 : 0xc4a65a;
    const lane = ctx.geo(q0.mainS, 'detail'), dense = kind === 'lane', span = dense ? 16 : 10;
    const white = hull(0xd6d3cc), tint = hull(col);
    /** Point on the cable, which bows outward between buoys. */
    const on1 = (s: number) => {
      const q = ctx.frameAt(pi, q0.s + s), ph = ((((s - 2) % span) + span) % span) / span;
      const bow = Math.sin(ph * Math.PI) * (dense ? 0.45 : 0.7) + 0.12 * Math.sin(s * 0.37) * Math.sin(ph * Math.PI);
      return { q, p: Ctx.pt(q, side * (q.halfWidth + bow)) };
    };
    // Cable and froth, broken where another path crosses.
    let line: V3[] = [];
    const flush = () => {
      cable(dense ? g : lane, line.map((p) => add(p, UP, 0.06)), 0.035, M.rope);
      trail(dec, line, dense ? 0.18 : 0.1, dense ? 0.5 : 0.35, dense ? 0.9 : 0.7);
      line = [];
    };
    const n = Math.max(1, Math.ceil(L / 4));
    for (let i = 0; i <= n; i++) {
      const { q, p } = on1((L * i) / n);
      if (blocked(q, p)) flush(); else line.push(p);
    }
    flush();

    if (dense) {
      for (let i = 0, s = 2; s < L; s += 1.6, i++) {
        const { q, p } = on1(s);
        if (blocked(q, p)) continue;
        if (i % 10 === 0) { glow(fx, add(p, UP, courseBuoy(g, dec, p, col, 0.75, 'cone', l)), lin(col), 1.2, 0.6); continue; }
        const pale = Math.floor(i / 3) % 2 === 1, r = hash(p[0], p[2]);
        const dir = sub(on1(s + 0.5).p, on1(s - 0.5).p);
        afloat(lane, p[1], () => laneFloat(lane, p, dir, 0.46 + r * 0.06, 0.27, pale ? white : tint, l));
        if (i % 3 === 1) floatLight(lane, p, 0.18, pale ? 0xd6d3cc : col);
      }
    } else {
      const shape: BuoyKind = kind === 'lantern' ? 'lantern' : look === 'bay' ? 'pillar' : 'cone';
      for (let s = 2; s < L; s += 10) {
        const { q, p } = on1(s);
        if (blocked(q, p)) continue;
        glow(fx, add(p, UP, courseBuoy(g, dec, p, col, 0.8, shape, l)), lin(kind === 'lantern' ? 0xe0a068 : col), 1.3, 0.6);
        pool(fx, p, 2.5, lin(col), 0.06);
      }
      for (let i = 0, s = 4; s < L; s += 2.5, i++) {
        if ((s - 2) % 10 === 0) continue;
        const { q, p } = on1(s);
        if (blocked(q, p)) continue;
        afloat(lane, p[1], () => laneFloat(lane, p, fwd(q), 0.45, 0.2, i % 3 ? white : tint, 0));
      }
    }
  }
}

interface Keep { x: number; z: number; r: number }

/** Things other systems stand in the water, read from the track data. */
function keepOut(ctx: Ctx): Keep[] {
  const t = ctx.track, out: Keep[] = [];
  const put = (p: V3, r: number) => out.push({ x: p[0], z: p[2], r });
  const river = t.meta?.river as { boats?: [number, number, number][]; bridges?: { c: [number, number]; d: [number, number]; half: number; width: number }[] } | undefined;
  for (const [x, z, h] of river?.boats ?? []) for (const k of [-6, 0, 6]) out.push({ x: x - Math.sin(h) * k, z: z - Math.cos(h) * k, r: 5 });
  for (const b of river?.bridges ?? []) for (let k = -b.half; k <= b.half; k += 8) out.push({ x: b.c[0] + b.d[0] * k, z: b.c[1] + b.d[1] * k, r: b.width / 2 + 12 });
  for (const r of t.ramps ?? []) { const pi = ctx.path(r.path); put(ctx.pt(pi, r.s - r.length / 2, r.offset), Math.max(r.width, r.length) / 2 + 14); }
  for (const h of t.hazards ?? []) put([h.pos.x, h.pos.y, h.pos.z], (h.motion?.sweep ?? 0) + h.radius + 20);
  for (const r of t.rails ?? []) for (let i = 0; i < r.points.length; i += 4) { const p = r.points[i]!; put([p.x, p.y, p.z], 10); }
  for (const k of ctx.taken) out.push(k);
  for (const k of ctx.marks) out.push({ x: k.x, z: k.z, r: k.r + 3 });
  // Bay marks stand outside the landing and the bends.
  const main = ctx.paths[0], gl = t.glides?.[0];
  if (main && gl && ctx.theme.id === 'skyline') {
    const mark = (s: number, side: number) => put(ctx.pt(main, s, side * (ctx.sample(main, s).halfWidth + 8)), 14);
    for (const side of [1, -1]) mark(gl.s1 + 70, side);
    for (const c of t.corners ?? []) if (!c.path && c.s0 > gl.s1 + 150) mark(c.apex, -c.dir);
  }
  return out;
}

/** Marshal pontoons on open water beside the course. Runs last, so nothing else moves for them. */
export function placePontoons(ctx: Ctx) {
  const t = ctx.track, pi = ctx.paths[0];
  if (!pi || !ctx.auto('pontoons') || ctx.opts.propDensity === 0) return;
  const look = lookOf(ctx), l = levelOf(ctx), site = ctx.opts.site;
  const spans = (t.water ?? []).filter((w) => w.path === 0 && w.s1 - w.s0 > 150 && w.marker !== 'none');
  if (!spans.length) return;
  const keep = keepOut(ctx), { hw, hl } = PONTOON;
  const open = (p: V3, y: number, r: number) => {
    if (site?.waterAt) { const w = site.waterAt(p[0], p[2]); if (w === null || Math.abs(w - y) > 0.5) return false; }
    if (site?.inBuilding?.(p[0], p[2], r) || (ctx.opts.canPlace && !ctx.opts.canPlace(p[0], p[2], r))) return false;
    if (site?.deckAt && [3, 6, 10].some((h) => site.deckAt!(p[0], p[2], y + h) !== null)) return false;
    if ((ctx.meta.exclude ?? []).some((e) => Math.hypot(e[0] - p[0], e[1] - p[2]) < e[2] + r)) return false;
    return !keep.some((k) => Math.hypot(k.x - p[0], k.z - p[2]) < k.r + r) && !ctx.onTrack(p[0], y, p[2], r, undefined, 12, true);
  };
  const fits = (f: Frame, a: number, b: number) => [-1, 0, 1].every((i) => [-1, 1].every((j) => open(f.p(j * a, 0, i * b), f.o[1], 1.2)));
  let side = 1, tender = false;
  for (const w of spans) {
    const L = w.s1 - w.s0, n = clamp(Math.round(L / 220), 1, l ? 4 : 2);
    for (let i = 0; i < n; i++) {
      const want = w.s0 + (L * (i + 0.5)) / n;
      let done = false;
      for (let k = 0; k < 24 && !done; k++) for (const sd of [side, -side]) {
        if (done) break;
        const s = want + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 8;
        if (s < w.s0 + 50 || s > w.s1 - 40) continue;
        const q = ctx.frameAt(pi, s), st = ctx.style(pi, s);
        if (q.kind !== 'water' || !on(st, 'markers', sd) || !on(st, 'features', sd) || Math.abs(q.curvature) > 0.012) continue;
        if (![-8, 0, 8].every((o) => { const m = ctx.sample(pi, s + o); return m.kind === 'water' && (sd > 0 ? m.wallL : m.wallR); })) continue;
        const c = Ctx.pt(q, sd * (q.halfWidth + 3 + hw));
        // The course lies on the frame's -x side.
        const f = Frame.at([c[0], w.y, c[2]], q.heading + (sd > 0 ? Math.PI : 0));
        if (!fits(f, hw + 0.6, hl + 1)) continue;
        const g = ctx.geo(q.mainS, 'feature'), dec = ctx.geo(q.mainS, 'decal'), fx = ctx.geo(q.mainS, 'fx');
        const have = ctx.chunks.get(clamp(Math.floor(q.mainS / ctx.chunkLen), 0, ctx.nChunks - 1))?.detail;
        const lampAt = pontoon(g, have?.idx.length ? have : g, dec, f, look, l, hash(c[0], c[2]));
        glow(fx, lampAt, lin(0xffc070), 1.2, 0.6);
        glow(fx, f.p(0, 2.5, 0), lin(0xffd0a0), 1.6, 0.3);
        ctx.lamp(f.p(-1, 3.5, 0), 12, look === 'night' ? 1.1 : 1);
        ctx.take(c[0], c[2], hl); keep.push({ x: c[0], z: c[2], r: 60 });
        ctx.count('pontoons');
        // A tender lies alongside one pontoon of an open bay.
        if (!tender && look !== 'river' && l) for (const b of [f.child(hw + 1.6, 0, 0.4, 0.06), f.child(0.4, 0, hl + 3.8, -0.06)]) {
          const own = keep.pop()!, ok = fits(b, 1.3, 3.2);
          keep.push(own);
          if (!ok) continue;
          const m = craft(g, b, look, 3, l === 2 ? 1 : 0);
          contact(dec, b, m.hw * 0.9, m.hl * 0.9, 1.1, 1, 0.8);
          ctx.lamp(b.p(0, 3.5, 0), 10, look === 'night' ? 1.2 : 0.8);
          ctx.take(b.o[0], b.o[2], 3); tender = true; ctx.count('tenders');
          break;
        }
        side = -sd; done = true;
      }
    }
  }
}
